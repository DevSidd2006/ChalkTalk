import type { DrawingAction, DrawingFrame } from './DrawingTypes.js';

const ALLOWED_COLORS = new Set([
  'black', 'grey', 'light-violet', 'violet', 'blue', 'light-blue', 'yellow',
  'orange', 'green', 'light-green', 'light-red', 'red', 'white',
]);

const ALLOWED_TYPES = new Set<DrawingAction['type']>([
  'drawArrow', 'drawLine', 'drawCircle', 'drawRect', 'drawText',
  'highlight', 'clear', 'pause', 'wait',
]);

function finite(value: unknown, fallback: number, min = 0, max = 1000): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, n));
}

function color(value: unknown): string {
  const c = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return ALLOWED_COLORS.has(c) ? c : 'white';
}

export function sanitizeDrawingFrames(raw: unknown, maxFrames = 8): DrawingFrame[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, maxFrames).flatMap((frame): DrawingFrame[] => {
    if (!frame || typeof frame !== 'object') return [];
    const source = frame as Record<string, unknown>;
    const rawActions = Array.isArray(source.actions) ? source.actions : [];
    const actions = rawActions.slice(0, 20).flatMap((value): DrawingAction[] => {
      if (!value || typeof value !== 'object') return [];
      const a = value as Record<string, unknown>;
      if (!ALLOWED_TYPES.has(a.type as DrawingAction['type'])) return [];
      const type = a.type as DrawingAction['type'];
      const base: DrawingAction = {
        type,
        id: typeof a.id === 'string' ? a.id.slice(0, 80) : undefined,
        x: finite(a.x, 100),
        y: finite(a.y, 100),
        x2: finite(a.x2, 400),
        y2: finite(a.y2, 400),
        radius: finite(a.radius, 40, 1, 500),
        width: finite(a.width, 200, 1, 600),
        height: finite(a.height, 100, 1, 400),
        text: typeof a.text === 'string' ? a.text.slice(0, 160) : undefined,
        color: color(a.color),
        widthPx: finite(a.widthPx, 3, 1, 12),
        duration: finite(a.duration, 500, 0, 8000),
        label: typeof a.label === 'string' ? a.label.slice(0, 120) : undefined,
        fontSize: finite(a.fontSize, 20, 10, 64),
      };
      return [base];
    });
    if (!actions.length) return [];
    const spokenPart = typeof source.spokenPart === 'string' ? source.spokenPart.slice(0, 500) : '';
    const rawDelay = typeof source.delayMs === 'number' && Number.isFinite(source.delayMs) ? source.delayMs : 1200;
    return [{ actions, spokenPart, delayMs: Math.max(0, Math.min(8000, rawDelay)) }];
  });
}
