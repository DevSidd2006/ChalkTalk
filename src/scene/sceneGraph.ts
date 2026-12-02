/**
 * ChalkTalk — Universal scene graph
 *
 * Renderer-independent store for board objects: stable object identity,
 * board revisions, named snapshots, and undo/redo. Renderers (tldraw adapter,
 * ChalkboardCanvas, future engines) subscribe to mutations; the graph never
 * knows about pixels.
 */

import type {
  BoardRevision,
  ChalkScriptAction,
  ObjectId,
  PrimitiveObject,
} from '../contracts/chalkScript.js';
import { validateChalkScriptAction } from '../contracts/chalkScript.js';

export interface SceneSnapshot {
  revision: BoardRevision;
  label?: string;
  objects: Map<ObjectId, PrimitiveObject>;
  /** Style state hidden by a temporary highlight, kept for reversible replay. */
  highlightStyles?: Map<ObjectId, PrimitiveObject['style'] | undefined>;
}

export interface SceneGraphOptions {
  /** Max undo steps retained. Default 50. */
  maxHistory?: number;
  /** Max simultaneous generated objects. Default 500. */
  maxObjects?: number;
}

export interface SceneBatchResult {
  accepted: boolean;
  revision: BoardRevision;
  errors: string[];
}

export class SceneGraph {
  private objects = new Map<ObjectId, PrimitiveObject>();
  private revision: BoardRevision = 0;
  private snapshots = new Map<string, SceneSnapshot>();
  private undoStack: SceneSnapshot[] = [];
  private redoStack: SceneSnapshot[] = [];
  private highlightStyles = new Map<ObjectId, PrimitiveObject['style'] | undefined>();
  private readonly maxHistory: number;
  private readonly maxObjects: number;

  constructor(options: SceneGraphOptions = {}) {
    this.maxHistory = options.maxHistory ?? 50;
    this.maxObjects = options.maxObjects ?? 500;
  }

  getRevision(): BoardRevision {
    return this.revision;
  }

  get(id: ObjectId): PrimitiveObject | undefined {
    return this.objects.get(id);
  }

  has(id: ObjectId): boolean {
    return this.objects.has(id);
  }

  all(): PrimitiveObject[] {
    return [...this.objects.values()];
  }

  get size(): number {
    return this.objects.size;
  }

  private checkpoint(): void {
    this.undoStack.push(this.capture());
    if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
    this.redoStack = [];
  }

  private capture(): SceneSnapshot {
    return {
      revision: this.revision,
      objects: new Map([...this.objects].map(([k, v]) => [k, structuredClone(v)])),
      highlightStyles: new Map([...this.highlightStyles].map(([k, v]) => [k, structuredClone(v)])),
    };
  }

  private commit(): void {
    this.revision += 1;
  }

  /** Applies a single ChalkScript action to the graph. Returns true if it mutated state. */
  apply(action: ChalkScriptAction): boolean {
    switch (action.type) {
      case 'object.create':
        if (this.objects.has(action.object.id) || this.objects.size >= this.maxObjects) return false;
        this.checkpoint();
        this.objects.set(action.object.id, {
          ...action.object,
          createdRevision: this.revision,
          modifiedRevision: this.revision,
        });
        this.commit();
        return true;
      case 'object.update': {
        const cur = this.objects.get(action.target);
        if (!cur) return false;
        this.checkpoint();
        this.objects.set(action.target, {
          ...cur,
          ...action.patches,
          modifiedRevision: this.revision,
        });
        this.commit();
        return true;
      }
      case 'object.remove': {
        if (!this.objects.has(action.target)) return false;
        this.checkpoint();
        this.objects.delete(action.target);
        this.highlightStyles.delete(action.target);
        this.commit();
        return true;
      }
      case 'object.duplicate': {
        const src = this.objects.get(action.target);
        if (!src || this.objects.has(action.newId)) return false;
        this.checkpoint();
        this.objects.set(action.newId, { ...structuredClone(src), id: action.newId });
        this.commit();
        return true;
      }
      case 'object.group': {
        if (action.targets.length === 0 || action.targets.includes(action.groupId)) return false;
        if (action.targets.some((target) => !this.objects.has(target))) return false;
        const existingGroup = this.objects.get(action.groupId);
        if (existingGroup && existingGroup.kind !== 'group') return false;
        if (!existingGroup && this.objects.size >= this.maxObjects) return false;
        this.checkpoint();
        if (!existingGroup) {
          this.objects.set(action.groupId, {
            id: action.groupId,
            kind: 'group',
            geometry: {},
            createdRevision: this.revision,
            modifiedRevision: this.revision,
          });
        }
        for (const target of action.targets) {
          const object = this.objects.get(target)!;
          this.objects.set(target, { ...object, parentId: action.groupId, modifiedRevision: this.revision });
        }
        this.commit();
        return true;
      }
      case 'object.ungroup': {
        const group = this.objects.get(action.groupId);
        if (!group || group.kind !== 'group') return false;
        const children = [...this.objects.values()].filter((object) => object.parentId === action.groupId);
        if (children.length === 0) return false;
        this.checkpoint();
        for (const child of children) {
          const { parentId: _parentId, ...withoutParent } = child;
          this.objects.set(child.id, { ...withoutParent, modifiedRevision: this.revision });
        }
        this.commit();
        return true;
      }
      case 'object.move':
      case 'object.rotate':
      case 'object.scale':
      case 'object.fade':
      case 'object.morph':
      case 'object.setVisibility':
      case 'object.setLayer': {
        // Transform-style actions update geometry/position/style fields.
        const cur = this.objects.get(action.target);
        if (!cur) return false;
        this.checkpoint();
        const next: PrimitiveObject = { ...cur };
        if (action.type === 'object.move') next.position = action.to;
        else if (action.type === 'object.rotate') next.transform = { ...next.transform, rotation: action.rotation };
        else if (action.type === 'object.scale') next.transform = { ...next.transform, scale: action.scale };
        else if (action.type === 'object.fade') next.style = { ...next.style, opacity: action.opacity };
        else if (action.type === 'object.morph') next.geometry = action.toGeometry;
        else if (action.type === 'object.setVisibility') next.style = { ...next.style, visible: action.visible };
        else next.style = { ...next.style, layer: action.layer };
        next.modifiedRevision = this.revision;
        this.objects.set(action.target, next);
        this.commit();
        return true;
      }
      case 'object.recolor': {
        const cur = this.objects.get(action.target);
        if (!cur) return false;
        this.checkpoint();
        if (this.highlightStyles.has(action.target)) {
          const previous = this.highlightStyles.get(action.target);
          this.highlightStyles.set(action.target, { ...previous, stroke: action.color });
        }
        this.objects.set(action.target, {
          ...cur,
          style: { ...cur.style, stroke: action.color },
          modifiedRevision: this.revision,
        });
        this.commit();
        return true;
      }
      case 'object.highlight': {
        const cur = this.objects.get(action.target);
        if (!cur) return false;
        this.checkpoint();
        if (!this.highlightStyles.has(action.target)) {
          this.highlightStyles.set(action.target, structuredClone(cur.style));
        }
        this.objects.set(action.target, {
          ...cur,
          style: { ...cur.style, stroke: action.color ?? '#fde047', opacity: 1 },
          modifiedRevision: this.revision,
        });
        this.commit();
        return true;
      }
      case 'object.unhighlight': {
        const cur = this.objects.get(action.target);
        if (!cur) return false;
        if (!this.highlightStyles.has(action.target)) return false;
        this.checkpoint();
        const originalStyle = this.highlightStyles.get(action.target);
        this.highlightStyles.delete(action.target);
        this.objects.set(action.target, { ...cur, style: structuredClone(originalStyle), modifiedRevision: this.revision });
        this.commit();
        return true;
      }
      case 'object.trace':
      case 'path.draw': {
        const cur = this.objects.get(action.target);
        if (!cur) return false;
        this.checkpoint();
        this.objects.set(action.target, {
          ...cur,
          style: { ...cur.style, pathProgress: 1 },
          modifiedRevision: this.revision,
        });
        this.commit();
        return true;
      }
      case 'text.write':
      case 'equation.write': {
        const cur = this.objects.get(action.target);
        if (!cur) return false;
        this.checkpoint();
        const geometry = { ...cur.geometry };
        if (action.type === 'text.write') geometry.text = action.text;
        else geometry.latex = action.latex;
        this.objects.set(action.target, { ...cur, geometry, modifiedRevision: this.revision });
        this.commit();
        return true;
      }
      case 'graph.plot': {
        const cur = this.objects.get(action.target);
        if (!cur) return false;
        this.checkpoint();
        this.objects.set(action.target, {
          ...cur,
          kind: 'graph',
          geometry: { ...cur.geometry, series: structuredClone(action.series) },
          modifiedRevision: this.revision,
        });
        this.commit();
        return true;
      }
      case 'graph.update': {
        const cur = this.objects.get(action.target);
        if (!cur) return false;
        const geometry = { ...cur.geometry };
        const series = Array.isArray(geometry.series) ? [...geometry.series] as Array<{ label?: string; points: Array<{ x: number; y: number }> }> : [];
        if (!series[action.seriesIndex]) return false;
        this.checkpoint();
        series[action.seriesIndex] = { ...series[action.seriesIndex], points: structuredClone(action.points) };
        geometry.series = series;
        this.objects.set(action.target, { ...cur, geometry, modifiedRevision: this.revision });
        this.commit();
        return true;
      }
      case 'board.clear':
        if (this.objects.size === 0) return false;
        this.checkpoint();
        this.objects.clear();
        this.highlightStyles.clear();
        this.commit();
        return true;
      default:
        return false;
    }
  }

  /** Applies an ordered action list. */
  applyAll(actions: ChalkScriptAction[]): BoardRevision {
    for (const action of actions) this.apply(action);
    return this.revision;
  }

  /**
   * Applies a turn atomically. A stale base revision or missing object
   * reference rejects the complete batch and preserves the prior board.
   */
  applyBatch(actions: ChalkScriptAction[], baseRevision = this.revision): SceneBatchResult {
    if (baseRevision !== this.revision) {
      return { accepted: false, revision: this.revision, errors: [`stale base revision ${baseRevision}; current revision is ${this.revision}`] };
    }

    const expanded: ChalkScriptAction[] = [];
    const expand = (items: ChalkScriptAction[], depth = 0): void => {
      if (depth > 8) {
        expanded.push({ type: 'board.snapshot', label: '__invalid_depth__' });
        return;
      }
      for (const action of items) {
        const validation = validateChalkScriptAction(action);
        if (!validation.valid) {
          expanded.push(action);
          continue;
        }
        if (action.type === 'animation.parallel' || action.type === 'animation.sequence') {
          expand(action.actions, depth + 1);
        } else {
          expanded.push(action);
        }
      }
    };
    expand(actions);

    const known = new Set(this.objects.keys());
    const errors: string[] = [];
    actions.forEach((action, index) => {
      const validation = validateChalkScriptAction(action);
      if (!validation.valid) {
        validation.errors.forEach((error) => errors.push(`actions[${index}].${error.path}: ${error.message}`));
      }
    });
    if (expanded.some((action) => action.type === 'board.snapshot' && action.label === '__invalid_depth__')) {
      errors.push('nested animation depth exceeds the limit');
    }
    const reference = (id: string, path: string) => {
      if (!known.has(id)) errors.push(`${path} references unknown object '${id}'`);
    };
    expanded.forEach((action, index) => {
      const path = `actions[${index}]`;
      switch (action.type) {
        case 'object.create':
          if (known.has(action.object.id)) errors.push(`${path} duplicates object '${action.object.id}'`);
          if (known.size >= this.maxObjects) errors.push(`${path} exceeds the ${this.maxObjects}-object scene limit`);
          known.add(action.object.id);
          break;
        case 'object.remove':
        case 'object.update':
        case 'object.move':
        case 'object.rotate':
        case 'object.scale':
        case 'object.morph':
        case 'object.fade':
        case 'object.highlight':
        case 'object.unhighlight':
        case 'object.recolor':
        case 'object.trace':
        case 'object.setVisibility':
        case 'object.setLayer':
        case 'text.write':
        case 'equation.write':
        case 'graph.plot':
        case 'graph.update':
        case 'camera.focus':
        case 'interaction.create':
        case 'interaction.remove':
        case 'simulation.create':
        case 'simulation.update':
        case 'simulation.reset':
          reference(action.target, path);
          if (action.type === 'object.remove') known.delete(action.target);
          break;
        case 'object.followPath':
          reference(action.target, path);
          reference(action.pathId, `${path}.pathId`);
          break;
        case 'object.duplicate':
          reference(action.target, path);
          if (known.has(action.newId)) errors.push(`${path} duplicates object '${action.newId}'`);
          known.add(action.newId);
          break;
        case 'object.group':
          if (action.targets.includes(action.groupId)) errors.push(`${path} cannot group a group with itself`);
          action.targets.forEach((id) => reference(id, path));
          if (known.has(action.groupId)) {
            const group = this.objects.get(action.groupId);
            if (group?.kind !== 'group') errors.push(`${path} groupId '${action.groupId}' is not a group`);
          } else {
            if (known.size >= this.maxObjects) errors.push(`${path} exceeds the ${this.maxObjects}-object scene limit`);
            known.add(action.groupId);
          }
          break;
        case 'object.ungroup':
          reference(action.groupId, path);
          break;
        case 'simulation.compare':
          reference(action.baseline, path);
          reference(action.comparison, path);
          break;
        case 'path.draw':
          reference(action.target, path);
          break;
        case 'camera.pan':
        case 'camera.zoom':
        case 'board.snapshot':
        case 'animation.wait':
        case 'animation.parallel':
        case 'animation.sequence':
        case 'tutor.speak':
        case 'tutor.ask':
          break;
        case 'board.clear':
          known.clear();
          break;
      }
    });
    if (errors.length) return { accepted: false, revision: this.revision, errors };

    const before = this.capture();
    const undoDepth = this.undoStack.length;
    const redoDepth = this.redoStack.length;
    for (const action of expanded) {
      if (this.apply(action)) continue;
      this.objects = before.objects;
      this.highlightStyles = new Map([...before.highlightStyles ?? []].map(([k, v]) => [k, structuredClone(v)]));
      this.revision = before.revision;
      this.undoStack.length = undoDepth;
      this.redoStack.length = redoDepth;
      return { accepted: false, revision: this.revision, errors: ['batch rejected while applying an action'] };
    }
    return { accepted: true, revision: this.revision, errors: [] };
  }

  snapshot(label?: string): SceneSnapshot {
    const snap = this.capture();
    snap.label = label;
    const key = label ?? `rev-${this.revision}`;
    this.snapshots.set(key, snap);
    return snap;
  }

  getSnapshot(key: string): SceneSnapshot | undefined {
    return this.snapshots.get(key);
  }

  listSnapshots(): Array<{ key: string; revision: BoardRevision; label?: string }> {
    return [...this.snapshots.entries()].map(([key, s]) => ({
      key,
      revision: s.revision,
      label: s.label,
    }));
  }

  restore(snapshot: SceneSnapshot): void {
    this.checkpoint();
    this.objects = new Map([...snapshot.objects].map(([k, v]) => [k, structuredClone(v)]));
    this.highlightStyles = new Map([...snapshot.highlightStyles ?? []].map(([k, v]) => [k, structuredClone(v)]));
    this.revision = snapshot.revision;
    this.commit();
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(this.capture());
    this.objects = prev.objects;
    this.highlightStyles = new Map([...prev.highlightStyles ?? []].map(([k, v]) => [k, structuredClone(v)]));
    this.revision = prev.revision;
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(this.capture());
    this.objects = next.objects;
    this.highlightStyles = new Map([...next.highlightStyles ?? []].map(([k, v]) => [k, structuredClone(v)]));
    this.revision = next.revision;
    return true;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }
}
