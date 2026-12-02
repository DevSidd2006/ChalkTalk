/**
 * ChalkTalk — backward-compatible adapter
 *
 * Converts the legacy DrawingFrame/DrawingAction payload (what
 * generateFallbackDrawingFrames and parseLLMResponse currently produce)
 * into ChalkScriptAction[] so the new runtime can play old responses
 * unchanged while /api/respond migrates to emitting ChalkScript natively.
 */

import type { DrawingAction, DrawingFrame } from '../canvas/DrawingTypes.js';
import type {
  ChalkScriptAction,
  ChalkScriptSegment,
  ObjectId,
  PrimitiveObject,
} from '../contracts/chalkScript.js';
import { validateChalkScriptAction } from '../contracts/chalkScript.js';

let counter = 0;
function nextId(prefix: string): ObjectId {
  counter += 1;
  return `${prefix}-${counter}`;
}

/** Converts one legacy DrawingAction into zero or more ChalkScript actions. */
export function drawingActionToChalkScript(
  action: DrawingAction,
  objectId?: ObjectId
): ChalkScriptAction[] {
  const id = objectId ?? nextId('legacy');
  switch (action.type) {
    case 'drawArrow':
    case 'drawLine': {
      const obj: PrimitiveObject = {
        id,
        kind: action.type === 'drawArrow' ? 'arrow' : 'line',
        geometry: {
          points: [
            { x: action.x ?? 0, y: action.y ?? 0 },
            { x: action.x2 ?? (action.x ?? 0) + 100, y: action.y2 ?? (action.y ?? 0) + 100 },
          ],
        },
        style: action.color ? { stroke: action.color } : undefined,
      };
      return [{ type: 'object.create', object: obj }];
    }
    case 'drawCircle': {
      const obj: PrimitiveObject = {
        id,
        kind: 'circle',
        geometry: { radius: action.radius ?? 20 },
        position: { x: action.x ?? 0, y: action.y ?? 0 },
        style: action.color ? { stroke: action.color } : undefined,
      };
      return [{ type: 'object.create', object: obj }];
    }
    case 'drawRect':
    case 'highlight': {
      const obj: PrimitiveObject = {
        id,
        kind: 'rectangle',
        geometry: {},
        position: { x: action.x ?? 0, y: action.y ?? 0 },
        size: {
          width: action.width ?? (action.type === 'highlight' ? 200 : 100),
          height: action.height ?? (action.type === 'highlight' ? 80 : 60),
        },
        style: {
          stroke: action.type === 'highlight' ? 'yellow' : action.color,
          fill: action.type === 'highlight' ? 'semi' : 'none',
        },
      };
      return [{ type: 'object.create', object: obj }];
    }
    case 'drawText': {
      const obj: PrimitiveObject = {
        id,
        kind: 'text',
        geometry: { text: action.text ?? action.label ?? '' },
        position: { x: action.x ?? 0, y: action.y ?? 0 },
      };
      return [{ type: 'object.create', object: obj }];
    }
    case 'clear':
      return [{ type: 'board.clear' }];
    case 'pause':
    case 'wait':
      return [{ type: 'animation.wait', durationMs: action.duration ?? 500 }];
    default:
      return [];
  }
}

/** Converts a legacy DrawingFrame[] into a flat ChalkScriptAction list. */
export function drawingFramesToChalkScript(frames: DrawingFrame[]): ChalkScriptAction[] {
  const actions: ChalkScriptAction[] = [];
  frames.forEach((frame) => {
    frame.actions.forEach((action) => {
      actions.push(...drawingActionToChalkScript(action));
    });
    const delay = frame.delayMs ?? 800;
    if (delay > 0) actions.push({ type: 'animation.wait', durationMs: delay });
  });
  return actions;
}

/**
 * Normalizes an arbitrary drawingFrames payload (legacy DrawingFrame[] from
 * /api/respond, or ChalkScriptSegment[] from the LLM path) into validated
 * ChalkScriptSegment[]. Legacy actions are converted through
 * drawingActionToChalkScript so old server responses still render.
 */
export function normalizeDrawingPayload(payload: unknown): ChalkScriptSegment[] {
  if (!Array.isArray(payload) || payload.length > 20) return [];
  try {
    if (JSON.stringify(payload).length > 300_000) return [];
  } catch {
    return [];
  }
  const segments: ChalkScriptSegment[] = [];
  payload.slice(0, 20).forEach((item, i) => {
    const raw = item as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return;
    if (Array.isArray(raw.actions) && raw.actions.length > 100) return;
    const acts = Array.isArray(raw.actions) ? raw.actions as Array<Record<string, unknown>> : [];
    let actions: ChalkScriptAction[] = acts.flatMap((action, actionIndex) => {
      if (typeof action?.type === 'string' && action.type.includes('.')) {
        return [action as unknown as ChalkScriptAction];
      }
      return drawingActionToChalkScript(
        action as unknown as DrawingAction,
        `${typeof raw.id === 'string' ? raw.id.slice(0, 80) : `legacy-${i}`}-object-${actionIndex}`,
      );
    });
    const delay = Number(raw.delayMs);
    if (Number.isFinite(delay) && delay > 0) {
      actions = [...actions, { type: 'animation.wait', durationMs: delay }];
    }
    // Keep each segment atomic. One malformed action rejects that segment
    // rather than allowing a partial mutation of the visible board.
    if (actions.some((action) => !validateChalkScriptAction(action).valid)) return;

    const rawNarration = raw.narration && typeof raw.narration === 'object'
      ? raw.narration as { text?: unknown; language?: unknown }
      : undefined;
    if (rawNarration?.language !== undefined && !['en', 'hi', 'hinglish'].includes(String(rawNarration.language))) return;
    const narrationText = typeof rawNarration?.text === 'string'
      ? rawNarration.text
      : typeof raw.spokenPart === 'string' ? raw.spokenPart.slice(0, 500) : '';

    if (narrationText.length > 4000 || (actions.length === 0 && !narrationText)) return;
    if (typeof raw.id === 'string' && (raw.id.length === 0 || raw.id.length > 120)) return;
    segments.push({
      id: typeof raw.id === 'string' ? raw.id : `seg-${i}`,
      ...(narrationText ? { narration: { text: narrationText, ...(rawNarration?.language ? { language: rawNarration.language as 'en' | 'hi' | 'hinglish' } : {}) } } : {}),
      actions,
    });
  });
  return segments;
}
