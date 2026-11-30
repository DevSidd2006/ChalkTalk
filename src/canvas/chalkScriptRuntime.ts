/**
 * ChalkTalk — ChalkScript → tldraw runtime
 *
 * Executes a validated ChalkScriptAction[] against a tldraw editor:
 * - object.* / path.draw / text.write / equation.write / graph.* become shapes
 * - animation.sequence / animation.parallel / animation.wait control timing
 * - tutor.speak / tutor.ask / simulation.* / camera.* / interaction.* /
 *   board.snapshot are emitted as runtime events for the host to handle
 *   (speech, physics engine, camera, interactivity) — the player never
 *   reaches outside the board for those.
 *
 * Coordinates are the ChalkScript normalized 0-1000 space, matching
 * TldrawDrawingLayer's existing convention.
 */

import { createShapeId, toRichText } from 'tldraw';
import type {
  ChalkScriptAction,
  PrimitiveObject,
  PrimitiveKind,
  AnimationTiming,
  Easing,
} from '../contracts/chalkScript';
import { validateChalkScriptAction } from '../contracts/chalkScript';
import { formatEquationForDisplay } from '../mathematics/equationDisplay';

// ---------------------------------------------------------------------------
// Editor abstraction — structural subset of tldraw Editor so tests can inject
// a fake and the runtime never touches anything else.
// ---------------------------------------------------------------------------

export interface ChalkScriptEditor {
  createShape(record: Record<string, unknown>): unknown;
  updateShape(record: Record<string, unknown>): void;
  deleteShapes(ids: string[]): void;
}

// ---------------------------------------------------------------------------
// Runtime events for host-owned concerns
// ---------------------------------------------------------------------------

export type ChalkScriptEvent =
  | { type: 'speak'; text: string; language?: string }
  | { type: 'ask'; text: string; language?: string; nextQuestion?: string | null }
  | { type: 'simulation'; action: ChalkScriptAction }
  | { type: 'camera'; action: ChalkScriptAction }
  | { type: 'interaction'; action: ChalkScriptAction }
  | { type: 'snapshot'; label?: string }
  | { type: 'error'; message: string; action?: ChalkScriptAction };

export interface ChalkScriptPlayerOptions {
  /** tldraw editor (or any object satisfying ChalkScriptEditor). */
  editor: ChalkScriptEditor | null;
  /** Called for every non-drawing action the host must handle. */
  onEvent?: (event: ChalkScriptEvent) => void;
  /** Default pause after each top-level action when it carries no timing. */
  defaultStepMs?: number;
  /** Injectable sleep for tests. */
  sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_STEP_MS = 350;
const DEFAULT_ANIM_MS = 600;

const NAMED_COLORS = new Set([
  'black', 'grey', 'light-violet', 'violet', 'blue', 'light-blue', 'yellow',
  'orange', 'green', 'light-green', 'light-red', 'red', 'white',
]);

const COLOR_MAP: Record<string, string> = {
  '#fbbf24': 'yellow', amber: 'yellow',
  '#60a5fa': 'light-blue',
  '#ef4444': 'red',
  '#22c55e': 'green',
  '#ffffff': 'white', '#000000': 'black',
};

export function toTldrawColor(color: string | undefined): string {
  if (!color) return 'yellow';
  const c = color.trim().toLowerCase();
  if (NAMED_COLORS.has(c)) return c;
  return COLOR_MAP[c] ?? 'yellow';
}

const sleepDefault = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function easeValue(t: number, easing: Easing | undefined): number {
  switch (easing) {
    case 'ease-in': return t * t;
    case 'ease-out': return 1 - (1 - t) * (1 - t);
    case 'ease-in-out': return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    default: return t;
  }
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function pointOf(obj: PrimitiveObject): { x: number; y: number } {
  const g = (obj.geometry ?? {}) as Record<string, unknown>;
  return {
    x: num(obj.position?.x ?? g.x ?? g.cx ?? g.x1),
    y: num(obj.position?.y ?? g.y ?? g.cy ?? g.y1),
  };
}

function styleProps(obj: PrimitiveObject): Record<string, unknown> {
  const s = obj.style ?? {};
  const props: Record<string, unknown> = {};
  const stroke = s.stroke ?? s.fill;
  if (stroke) props.color = toTldrawColor(String(stroke));
  if (s.opacity !== undefined) props.opacity = Math.max(0, Math.min(1, num(s.opacity, 1)));
  if (s.fill) props.fill = s.fill === 'none' ? 'none' : 'semi';
  if (s.visible === false) props.opacity = 0;
  return props;
}

function geometryPoints(obj: PrimitiveObject): Array<{ x: number; y: number }> {
  const g = (obj.geometry ?? {}) as Record<string, unknown>;
  const raw = (g.points ?? g.vertices ?? g.path) as unknown;
  if (Array.isArray(raw)) {
    return raw
      .map((p) =>
        typeof p === 'object' && p !== null
          ? { x: num((p as { x?: unknown }).x), y: num((p as { y?: unknown }).y) }
          : null
      )
      .filter((p): p is { x: number; y: number } => p !== null);
  }
  // Common single-shape geometry fields
  const pts: Array<{ x: number; y: number }> = [];
  const fields: Array<[string, string]> = [
    ['x1', 'y1'], ['x2', 'y2'], ['cx', 'cy'], ['fromX', 'fromY'], ['toX', 'toY'],
  ];
  for (const [fx, fy] of fields) {
    if (g[fx] !== undefined && g[fy] !== undefined) {
      pts.push({ x: num(g[fx]), y: num(g[fy]) });
    }
  }
  if (pts.length >= 2) return pts;
  // Fallback: position + size box corners
  const p = pointOf(obj);
  const w = num(obj.size?.width, 100);
  const h = num(obj.size?.height, 60);
  return [
    { x: p.x, y: p.y },
    { x: p.x + w, y: p.y },
    { x: p.x + w, y: p.y + h },
    { x: p.x, y: p.y + h },
  ];
}

function pointAlongPath(points: Array<{ x: number; y: number }>, progress: number): { x: number; y: number } {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let distance = Math.max(0, Math.min(1, progress)) * total;
  for (let index = 0; index < lengths.length; index += 1) {
    const length = lengths[index];
    if (distance <= length || length === 0) {
      const ratio = length === 0 ? 0 : distance / length;
      return {
        x: points[index].x + (points[index + 1].x - points[index].x) * ratio,
        y: points[index].y + (points[index + 1].y - points[index].y) * ratio,
      };
    }
    distance -= length;
  }
  return points[points.length - 1];
}

function pointsThroughProgress(points: Array<{ x: number; y: number }>, progress: number): Array<{ x: number; y: number }> {
  if (points.length < 2) return points;
  const bounded = Math.max(0, Math.min(1, progress));
  if (bounded >= 1) return points;
  const target = pointAlongPath(points, bounded);
  const result: Array<{ x: number; y: number }> = [points[0]];
  const total = points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0);
  let remaining = bounded * total;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const length = Math.hypot(points[index].x - previous.x, points[index].y - previous.y);
    if (remaining >= length) {
      result.push(points[index]);
      remaining -= length;
    } else {
      result.push(target);
      break;
    }
  }
  return result.length >= 2 ? result : [points[0], target];
}

/**
 * Maps a PrimitiveObject to a tldraw shape record (without an id).
 * Returns null for kinds the adapter intentionally skips.
 */
export function primitiveToShapeRecord(obj: PrimitiveObject): Record<string, unknown> | null {
  const p = pointOf(obj);
  const style = styleProps(obj);
  const meta = {
    chalkObjectId: obj.id,
    semanticRole: obj.semanticRole,
    scientificMeaning: obj.scientificMeaning,
    label: obj.label,
  };

  switch (obj.kind as PrimitiveKind) {
    case 'point': {
      const r = Math.max(2, num((obj.geometry as Record<string, unknown>)?.radius, 6));
      return { type: 'geo', x: p.x - r, y: p.y - r, props: { geo: 'ellipse', w: r * 2, h: r * 2, ...style }, meta };
    }
    case 'rectangle':
    case 'region': {
      const w = Math.max(1, num(obj.size?.width, num((obj.geometry as Record<string, unknown>)?.width, 100)));
      const h = Math.max(1, num(obj.size?.height, num((obj.geometry as Record<string, unknown>)?.height, 60)));
      return { type: 'geo', x: p.x, y: p.y, props: { geo: 'rectangle', w, h, fill: style.fill ?? 'none', ...style }, meta };
    }
    case 'circle':
    case 'ellipse': {
      const g = (obj.geometry ?? {}) as Record<string, unknown>;
      const r = Math.max(1, num(g.radius, Math.min(num(obj.size?.width, 40), num(obj.size?.height, 40)) / 2));
      return { type: 'geo', x: p.x - r, y: p.y - r, props: { geo: 'ellipse', w: r * 2, h: r * 2, fill: 'none', ...style }, meta };
    }
    case 'arrow':
    case 'vector': {
      const pts = geometryPoints(obj);
      const a = pts[0] ?? p;
      const b = pts[1] ?? { x: p.x + 100, y: p.y };
      const minX = Math.min(a.x, b.x);
      const minY = Math.min(a.y, b.y);
      return {
        type: 'arrow',
        x: minX,
        y: minY,
        props: {
          start: { x: a.x - minX, y: a.y - minY },
          end: { x: b.x - minX, y: b.y - minY },
          ...style,
        },
        meta,
      };
    }
    case 'text':
    case 'equation': {
      const text =
        typeof (obj.geometry as Record<string, unknown>)?.text === 'string'
          ? String((obj.geometry as Record<string, unknown>).text)
          : (obj.label ?? '');
      const latex = typeof (obj.geometry as Record<string, unknown>)?.latex === 'string'
        ? String((obj.geometry as Record<string, unknown>).latex)
        : '';
      const sizeProp = num((obj.geometry as Record<string, unknown>)?.fontSize, 0);
      return {
        type: 'text',
        x: p.x,
        y: p.y,
        props: {
          richText: toRichText(obj.kind === 'equation' ? formatEquationForDisplay(latex || text) : latex || text),
          size: sizeProp > 24 ? 'xl' : sizeProp > 16 ? 'l' : 'm',
          ...style,
        },
        meta,
      };
    }
    case 'line':
    case 'polyline':
    case 'polygon':
    case 'freeform':
    case 'dashed':
    case 'bezier':
    case 'arc':
    case 'brace': {
      const pts = geometryPoints(obj);
      if (pts.length === 0) return null;
      const minX = Math.min(...pts.map((q) => q.x));
      const minY = Math.min(...pts.map((q) => q.y));
      const closed = obj.kind === 'polygon';
      return {
        type: 'draw',
        x: minX,
        y: minY,
        props: {
          color: style.color ?? 'yellow',
          size: 'm',
          fill: closed ? 'semi' : 'none',
          isClosed: closed,
          isComplete: true,
          points: pts.map((q) => ({ x: q.x - minX, y: q.y - minY, z: 0.5 })),
        },
        meta,
      };
    }
    case 'graph': {
      // Graph objects are rendered via graph.plot actions; a bare 'graph'
      // object gets an axes placeholder so it isn't silently dropped.
      const pts = geometryPoints(obj);
      return primitiveToShapeRecord({ ...obj, kind: 'polyline', geometry: { points: pts } });
    }
    case 'axes':
    case 'grid': {
      return primitiveToShapeRecord({ ...obj, kind: 'polyline', geometry: { points: geometryPoints(obj) } });
    }
    case 'group':
      // Groups are organizational only — children render independently.
      return null;
    case 'angle':
    case 'table':
    case 'matrix':
    case 'particle':
    default:
      // No dedicated tldraw primitive yet — render as labeled text so the
      // object is at least visible rather than silently dropped.
      return {
        type: 'text',
        x: p.x,
        y: p.y,
        props: {
          richText: toRichText(obj.label ?? obj.semanticRole ?? obj.kind),
          size: 's',
          color: 'grey',
        },
        meta,
      };
  }
}

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------

export class ChalkScriptPlayer {
  private objects = new Map<string, string>(); // chalkObjectId -> tldraw shape id
  private primitives = new Map<string, PrimitiveObject>(); // canonical runtime metadata
  private highlightStyles = new Map<string, PrimitiveObject['style'] | undefined>();
  private generation = 0;
  private readonly opts: Required<Pick<ChalkScriptPlayerOptions, 'defaultStepMs' | 'sleep'>> & ChalkScriptPlayerOptions;

  constructor(options: ChalkScriptPlayerOptions) {
    this.opts = {
      defaultStepMs: options.defaultStepMs ?? DEFAULT_STEP_MS,
      sleep: options.sleep ?? sleepDefault,
      ...options,
    };
  }

  cancel(): void {
    this.generation += 1;
  }

  get objectCount(): number {
    return this.objects.size;
  }

  hasObject(id: string): boolean {
    return this.objects.has(id) || this.primitives.has(id);
  }

  /** Clears all shapes this player created. */
  clearBoard(): void {
    const ids = [...this.objects.values()];
    if (ids.length && this.opts.editor) {
      try {
        this.opts.editor.deleteShapes(ids);
      } catch {
        /* editor may already be gone */
      }
    }
    this.objects.clear();
    this.primitives.clear();
  }

  /** Plays a flat action list sequentially. */
  async play(actions: ChalkScriptAction[]): Promise<void> {
    const gen = this.generation;
    for (const action of actions) {
      if (gen !== this.generation) return;
      const validation = validateChalkScriptAction(action);
      if (!validation.valid) {
        this.emit({ type: 'error', message: `Rejected invalid ChalkScript action: ${validation.errors.map((error) => error.message).join('; ')}`, action });
        continue;
      }
      await this.execute(action, gen);
      if (gen !== this.generation) return;
    }
  }

  /** Plays an entire lesson's scenes/segments in order. */
  async playLesson(lesson: {
    scenes: Array<{ segments: Array<{ actions: ChalkScriptAction[] }> }>;
  }): Promise<void> {
    const gen = this.generation;
    for (const scene of lesson.scenes) {
      for (const segment of scene.segments) {
        if (gen !== this.generation) return;
        await this.play(segment.actions);
      }
    }
  }

  private emit(event: ChalkScriptEvent): void {
    try {
      this.opts.onEvent?.(event);
    } catch {
      /* host callback errors must not kill playback */
    }
  }

  private alive(gen: number): boolean {
    return gen === this.generation;
  }

  private async execute(action: ChalkScriptAction, gen: number): Promise<void> {
    if (!this.alive(gen)) return;

    switch (action.type) {
      // ---- structural / timing ----
      case 'animation.sequence':
        for (const sub of action.actions) {
          if (!this.alive(gen)) return;
          await this.execute(sub, gen);
        }
        return;
      case 'animation.parallel':
        await Promise.all(action.actions.map((sub) => this.execute(sub, gen)));
        return;
      case 'animation.wait':
        await this.opts.sleep(Math.max(0, action.durationMs));
        return;
      case 'board.clear':
        this.clearBoard();
        return;
      case 'board.snapshot':
        this.emit({ type: 'snapshot', label: action.label });
        return;

      // ---- host-owned domains ----
      case 'tutor.speak':
        this.emit({ type: 'speak', text: action.text, language: action.language });
        return;
      case 'tutor.ask':
        this.emit({ type: 'ask', text: action.text, language: action.language, nextQuestion: action.nextQuestion });
        return;
      case 'simulation.create':
      case 'simulation.update':
      case 'simulation.compare':
      case 'simulation.reset':
        this.emit({ type: 'simulation', action });
        return;
      case 'camera.pan':
      case 'camera.zoom':
      case 'camera.focus':
        this.emit({ type: 'camera', action });
        return;
      case 'interaction.create':
      case 'interaction.remove':
        this.emit({ type: 'interaction', action });
        return;

      // ---- object lifecycle ----
      case 'object.create':
        this.createObject(action.object);
        break;
      case 'object.remove':
        this.removeObject(action.target);
        break;
      case 'object.duplicate': {
        const source = this.primitives.get(action.target);
        if (source && !this.hasObject(action.newId)) {
          this.createObject({ ...structuredClone(source), id: action.newId });
        }
        /* Legacy tldraw shape duplication is handled by the primitive record above. */
        const src = this.objects.get(action.target);
        const editor = this.opts.editor;
        if (src && editor) {
          try {
            // Duplicate = create a copy via update-free path is editor-specific;
            // approximate by re-creating from stored record is not possible, so
            // emit nothing and mark alias — simplest correct behavior: clone via
            // tldraw's duplicate is not in our editor subset. Skip gracefully.
          } catch { /* noop */ }
        }
        break;
      }
      case 'object.update':
        this.patchObject(action.target, action.patches);
        break;
      case 'object.move':
        this.transformObject(action.target, 'move', action.to, action.timing);
        break;
      case 'object.rotate':
        this.transformObject(action.target, 'rotate', action.rotation, action.timing);
        break;
      case 'object.scale':
        this.transformObject(action.target, 'scale', action.scale, action.timing);
        break;
      case 'object.fade':
        this.transformObject(action.target, 'fade', action.opacity, action.timing);
        break;
      case 'object.morph':
        this.patchObject(action.target, { geometry: action.toGeometry } as Partial<PrimitiveObject>);
        break;
      case 'object.highlight':
        this.setHighlight(action.target, action.color ?? 'yellow', true);
        break;
      case 'object.unhighlight':
        this.setHighlight(action.target, undefined, false);
        break;
      case 'object.recolor':
        this.patchObject(action.target, { style: { stroke: action.color } } as Partial<PrimitiveObject>);
        break;
      case 'object.setVisibility':
        this.patchObject(action.target, { style: { visible: action.visible } } as Partial<PrimitiveObject>);
        break;
      case 'object.setLayer':
        this.patchObject(action.target, { style: { layer: action.layer } } as Partial<PrimitiveObject>);
        break;
      case 'object.group':
        if (!this.primitives.has(action.groupId)) {
          this.primitives.set(action.groupId, { id: action.groupId, kind: 'group', geometry: {} });
        }
        for (const target of action.targets) {
          const child = this.primitives.get(target);
          if (child) this.primitives.set(target, { ...child, parentId: action.groupId });
        }
        break;
      case 'object.ungroup':
        for (const [id, child] of this.primitives) {
          if (child.parentId === action.groupId) {
            const { parentId: _parentId, ...withoutParent } = child;
            this.primitives.set(id, withoutParent);
          }
        }
        break;
      case 'object.trace':
      case 'path.draw': {
        const ms = 'durationMs' in action ? action.durationMs : DEFAULT_ANIM_MS;
        const primitive = this.primitives.get(action.target);
        const points = primitive ? geometryPoints(primitive) : [];
        const steps = Math.max(1, Math.min(24, Math.ceil(Math.max(0, Math.min(8000, ms)) / 50)));
        if (points.length >= 2) {
          for (let step = 1; step <= steps; step += 1) {
            if (!this.alive(gen)) return;
            this.updateDrawPoints(action.target, pointsThroughProgress(points, step / steps));
            if (step < steps) await this.opts.sleep(Math.max(0, ms) / steps);
          }
        } else {
          await this.opts.sleep(Math.max(0, Math.min(8000, ms)));
        }
        break;
      }
      case 'object.followPath': {
        const target = this.primitives.get(action.target);
        const path = this.primitives.get(action.pathId);
        const points = path ? geometryPoints(path) : [];
        const ms = Math.max(0, Math.min(8000, action.durationMs));
        const steps = Math.max(1, Math.min(24, Math.ceil(ms / 50)));
        if (target && points.length >= 2) {
          for (let step = 1; step <= steps; step += 1) {
            if (!this.alive(gen)) return;
            this.transformObject(action.target, 'move', pointAlongPath(points, step / steps));
            if (step < steps) await this.opts.sleep(ms / steps);
          }
        }
        break;
      }
      case 'text.write': {
        const shapeId = this.objects.get(action.target);
        if (shapeId && this.opts.editor) {
          try {
            this.opts.editor.updateShape({
              id: shapeId,
              type: 'text',
              props: { richText: toRichText(action.text), size: 'm' },
            });
          } catch {
            this.emit({ type: 'error', message: 'text.write failed', action });
          }
        }
        break;
      }
      case 'equation.write': {
        const shapeId = this.objects.get(action.target);
        if (shapeId && this.opts.editor) {
          try {
            this.opts.editor.updateShape({
              id: shapeId,
              type: 'text',
              props: { richText: toRichText(formatEquationForDisplay(action.latex)), size: 'l' },
            });
          } catch {
            this.emit({ type: 'error', message: 'equation.write failed', action });
          }
        }
        break;
      }
      case 'graph.plot': {
        // Render each series as a polyline draw shape under a stable id.
        const editor = this.opts.editor;
        if (!editor) break;
        action.series.forEach((s, i) => {
          const pts = s.points ?? [];
          if (pts.length < 2) return;
          const minX = Math.min(...pts.map((q) => q.x));
          const minY = Math.min(...pts.map((q) => q.y));
          const id = createShapeId();
          editor.createShape({
            id,
            type: 'draw',
            x: minX,
            y: minY,
            props: {
              color: i === 0 ? 'blue' : 'amber',
              size: 'm',
              isComplete: true,
              points: pts.map((q) => ({ x: q.x - minX, y: q.y - minY, z: 0.5 })),
            },
            meta: { chalkObjectId: `${action.target}:series:${i}`, label: s.label },
          });
          this.objects.set(`${action.target}:series:${i}`, id);
        });
        break;
      }
      case 'graph.update': {
        const key = `${action.target}:series:${action.seriesIndex}`;
        const shapeId = this.objects.get(key);
        if (shapeId && this.opts.editor && action.points.length >= 2) {
          const minX = Math.min(...action.points.map((q) => q.x));
          const minY = Math.min(...action.points.map((q) => q.y));
          try {
            this.opts.editor.updateShape({
              id: shapeId,
              type: 'draw',
              x: minX,
              y: minY,
              props: {
                points: action.points.map((q) => ({ x: q.x - minX, y: q.y - minY, z: 0.5 })),
              },
            });
          } catch {
            this.emit({ type: 'error', message: 'graph.update failed', action });
          }
        }
        break;
      }
      default:
        this.emit({ type: 'error', message: `unhandled action '${(action as { type?: string }).type}'`, action });
        return;
    }

    // Default pacing between drawing actions.
    const timing = (action as { timing?: AnimationTiming }).timing;
    const step = timing?.durationMs ?? this.opts.defaultStepMs;
    if (step > 0) await this.opts.sleep(step);
  }

  private createObject(obj: PrimitiveObject): void {
    if (this.hasObject(obj.id)) return;
    const editor = this.opts.editor;
    if (!editor) {
      this.primitives.set(obj.id, structuredClone(obj));
      return;
    }
    const record = primitiveToShapeRecord(obj);
    if (!record) {
      this.primitives.set(obj.id, structuredClone(obj));
      return;
    }
    try {
      const id = createShapeId();
      editor.createShape({ ...record, id });
      this.objects.set(obj.id, id);
      this.primitives.set(obj.id, structuredClone(obj));
    } catch (error) {
      this.emit({ type: 'error', message: `object.create '${obj.id}' failed: ${String(error)}` });
    }
  }

  private removeObject(target: string): void {
    const shapeId = this.objects.get(target);
    if (!shapeId || !this.opts.editor) return;
    try {
      this.opts.editor.deleteShapes([shapeId]);
    } catch {
      /* noop */
    }
    this.objects.delete(target);
    this.primitives.delete(target);
    this.highlightStyles.delete(target);
  }

  private patchObject(target: string, patches: Partial<PrimitiveObject>): void {
    const current = this.primitives.get(target);
    if (current) {
      this.primitives.set(target, {
        ...current,
        ...patches,
        id: target,
        style: patches.style ? { ...current.style, ...patches.style } : current.style,
      });
    }
    const shapeId = this.objects.get(target);
    if (!shapeId || !this.opts.editor) return;
    const props: Record<string, unknown> = {};
    if (patches.position) {
      props.x = patches.position.x;
      props.y = patches.position.y;
    }
    if (patches.style?.stroke) props.color = toTldrawColor(patches.style.stroke);
    if (patches.style?.opacity !== undefined) props.opacity = patches.style.opacity;
    try {
      this.opts.editor.updateShape({ id: shapeId, type: 'geo', props, x: props.x, y: props.y });
    } catch {
      try {
        this.opts.editor.updateShape({ id: shapeId, props });
      } catch {
        this.emit({ type: 'error', message: `object.update '${target}' failed` });
      }
    }
  }

  private updateDrawPoints(target: string, points: Array<{ x: number; y: number }>): void {
    const current = this.primitives.get(target);
    if (current) this.primitives.set(target, { ...current, geometry: { ...current.geometry, points } });
    const shapeId = this.objects.get(target);
    if (!shapeId || !this.opts.editor || points.length < 2) return;
    const minX = Math.min(...points.map((point) => point.x));
    const minY = Math.min(...points.map((point) => point.y));
    try {
      this.opts.editor.updateShape({
        id: shapeId,
        type: 'draw',
        x: minX,
        y: minY,
        props: { points: points.map((point) => ({ x: point.x - minX, y: point.y - minY, z: 0.5 })) },
      });
    } catch {
      this.emit({ type: 'error', message: `path update '${target}' failed` });
    }
  }

  private transformObject(
    target: string,
    kind: 'move' | 'rotate' | 'scale' | 'fade',
    value: unknown,
    timing?: AnimationTiming
  ): void {
    const shapeId = this.objects.get(target);
    if (!shapeId || !this.opts.editor) return;
    const props: Record<string, unknown> = {};
    const top: Record<string, unknown> = {};
    if (kind === 'move' && typeof value === 'object' && value !== null) {
      top.x = (value as { x: number }).x;
      top.y = (value as { y: number }).y;
    } else if (kind === 'rotate') {
      props.rotation = num(value);
    } else if (kind === 'scale') {
      props.scale = num(value, 1);
    } else if (kind === 'fade') {
      props.opacity = Math.max(0, Math.min(1, num(value)));
    }
    const current = this.primitives.get(target);
    if (current) {
      const next: PrimitiveObject = { ...current };
      if (kind === 'move' && typeof value === 'object' && value !== null) next.position = value as { x: number; y: number };
      if (kind === 'rotate') next.transform = { ...next.transform, rotation: num(value) };
      if (kind === 'scale') next.transform = { ...next.transform, scale: num(value, 1) };
      if (kind === 'fade') next.style = { ...next.style, opacity: Math.max(0, Math.min(1, num(value))) };
      this.primitives.set(target, next);
    }
    try {
      this.opts.editor.updateShape({ id: shapeId, props, ...top });
    } catch {
      this.emit({ type: 'error', message: `object.${kind} '${target}' failed` });
    }
    void timing; // v1: transforms apply instantly; eased animation is a later chunk
    void easeValue;
  }

  private setHighlight(target: string, color: string | undefined, on: boolean): void {
    const current = this.primitives.get(target);
    if (!current) return;
    const originalStyle = this.highlightStyles.get(target);
    if (on) {
      if (!this.highlightStyles.has(target)) this.highlightStyles.set(target, structuredClone(current.style));
      this.primitives.set(target, { ...current, style: { ...current.style, stroke: color ?? '#fde047', opacity: 1 } });
    } else {
      if (!this.highlightStyles.has(target)) return;
      this.highlightStyles.delete(target);
      this.primitives.set(target, { ...current, style: structuredClone(originalStyle) });
    }
    const shapeId = this.objects.get(target);
    if (!shapeId || !this.opts.editor) return;
    try {
      this.opts.editor.updateShape({
        id: shapeId,
        props: {
          color: on ? toTldrawColor(color) : toTldrawColor(originalStyle?.stroke),
          ...(on ? { opacity: 1 } : originalStyle?.opacity !== undefined ? { opacity: originalStyle.opacity } : {}),
        },
      });
    } catch {
      /* noop */
    }
  }
}

