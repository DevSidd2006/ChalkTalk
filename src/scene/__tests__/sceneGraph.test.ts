import { describe, it, expect } from 'vitest';
import { SceneGraph } from '../sceneGraph';
import type { PrimitiveObject } from '../../contracts/chalkScript';

function obj(id: string, kind: PrimitiveObject['kind'] = 'rectangle'): PrimitiveObject {
  return { id, kind, geometry: {} };
}

describe('SceneGraph', () => {
  it('enforces a bounded generated-object count', () => {
    const g = new SceneGraph({ maxObjects: 1 });
    expect(g.apply({ type: 'object.create', object: obj('a') })).toBe(true);
    expect(g.apply({ type: 'object.create', object: obj('b') })).toBe(false);
    expect(g.applyBatch([{ type: 'object.create', object: obj('b') }])).toMatchObject({ accepted: false });
  });

  it('creates and retrieves objects with revision tracking', () => {
    const g = new SceneGraph();
    expect(g.apply({ type: 'object.create', object: obj('a') })).toBe(true);
    expect(g.get('a')?.createdRevision).toBe(0);
    expect(g.getRevision()).toBe(1);
    expect(g.has('a')).toBe(true);
  });

  it('rejects duplicate create and missing-target ops', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: obj('a') });
    expect(g.apply({ type: 'object.create', object: obj('a') })).toBe(false);
    expect(g.apply({ type: 'object.remove', target: 'nope' })).toBe(false);
    expect(g.apply({ type: 'object.update', target: 'nope', patches: {} })).toBe(false);
  });

  it('update merges patches and bumps modifiedRevision', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: obj('a') });
    g.apply({ type: 'object.update', target: 'a', patches: { label: 'hello' } });
    expect(g.get('a')?.label).toBe('hello');
    expect(g.get('a')?.modifiedRevision).toBe(1);
  });

  it('supports move/rotate/scale/fade/morph/recolor/visibility/layer', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: obj('a') });
    g.apply({ type: 'object.move', target: 'a', to: { x: 5, y: 6 } });
    expect(g.get('a')?.position).toEqual({ x: 5, y: 6 });
    g.apply({ type: 'object.rotate', target: 'a', rotation: 45 });
    expect(g.get('a')?.transform?.rotation).toBe(45);
    g.apply({ type: 'object.scale', target: 'a', scale: 2 });
    expect(g.get('a')?.transform?.scale).toBe(2);
    g.apply({ type: 'object.fade', target: 'a', opacity: 0.5 });
    expect(g.get('a')?.style?.opacity).toBe(0.5);
    g.apply({ type: 'object.morph', target: 'a', toGeometry: { w: 10 } });
    expect(g.get('a')?.geometry).toEqual({ w: 10 });
    g.apply({ type: 'object.recolor', target: 'a', color: 'red' });
    expect(g.get('a')?.style?.stroke).toBe('red');
    g.apply({ type: 'object.setVisibility', target: 'a', visible: false });
    expect(g.get('a')?.style?.visible).toBe(false);
    g.apply({ type: 'object.setLayer', target: 'a', layer: 3 });
    expect(g.get('a')?.style?.layer).toBe(3);
  });

  it('applies highlight and unhighlight as reversible style transitions', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: { ...obj('a'), style: { stroke: 'blue', opacity: 0.4 } } });
    expect(g.apply({ type: 'object.highlight', target: 'a', color: 'yellow' })).toBe(true);
    expect(g.get('a')?.style).toMatchObject({ stroke: 'yellow', opacity: 1 });
    expect(g.apply({ type: 'object.unhighlight', target: 'a' })).toBe(true);
    expect(g.get('a')?.style).toEqual({ stroke: 'blue', opacity: 0.4 });
  });

  it('preserves highlight restoration state through undo and redo', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: { ...obj('a'), style: { stroke: 'blue', opacity: 0.4 } } });
    g.apply({ type: 'object.highlight', target: 'a', color: 'yellow' });
    expect(g.undo()).toBe(true);
    expect(g.get('a')?.style).toEqual({ stroke: 'blue', opacity: 0.4 });
    expect(g.redo()).toBe(true);
    expect(g.get('a')?.style).toMatchObject({ stroke: 'yellow', opacity: 1 });
    g.apply({ type: 'object.unhighlight', target: 'a' });
    expect(g.get('a')?.style).toEqual({ stroke: 'blue', opacity: 0.4 });
  });

  it('clears temporary highlight state when an atomic batch clears the board', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: { ...obj('a'), style: { stroke: 'blue' } } });
    g.apply({ type: 'object.highlight', target: 'a', color: 'yellow' });
    expect(g.applyBatch([
      { type: 'board.clear' },
      { type: 'object.create', object: { ...obj('b'), style: { stroke: 'green' } } },
    ]).accepted).toBe(true);
    expect(g.apply({ type: 'object.unhighlight', target: 'b' })).toBe(false);
    expect(g.get('b')?.style).toEqual({ stroke: 'green' });
  });

  it('marks traced paths as fully revealed in canonical state', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: { ...obj('path', 'polyline'), geometry: { points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] } } });
    expect(g.apply({ type: 'object.trace', target: 'path', durationMs: 500 })).toBe(true);
    expect(g.get('path')?.style?.pathProgress).toBe(1);
  });

  it('duplicate copies with new id', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: { ...obj('a'), label: 'orig' } });
    expect(g.apply({ type: 'object.duplicate', target: 'a', newId: 'b' })).toBe(true);
    expect(g.get('b')?.label).toBe('orig');
    expect(g.apply({ type: 'object.duplicate', target: 'a', newId: 'b' })).toBe(false);
  });

  it('groups and ungroups stable scene objects', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: obj('a') });
    g.apply({ type: 'object.create', object: obj('b') });
    expect(g.apply({ type: 'object.group', targets: ['a', 'b'], groupId: 'diagram' })).toBe(true);
    expect(g.get('diagram')?.kind).toBe('group');
    expect(g.get('a')?.parentId).toBe('diagram');
    expect(g.apply({ type: 'object.ungroup', groupId: 'diagram' })).toBe(true);
    expect(g.get('a')?.parentId).toBeUndefined();
    expect(g.get('b')?.parentId).toBeUndefined();
  });

  it('undo/redo restores object state and revision', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: obj('a') });
    g.apply({ type: 'object.create', object: obj('b') });
    expect(g.size).toBe(2);
    expect(g.undo()).toBe(true);
    expect(g.size).toBe(1);
    expect(g.has('b')).toBe(false);
    expect(g.redo()).toBe(true);
    expect(g.size).toBe(2);
    expect(g.undo()).toBe(true);
    expect(g.undo()).toBe(true);
    expect(g.undo()).toBe(false); // history exhausted
    expect(g.canUndo()).toBe(false);
  });

  it('snapshots capture and restore state', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: obj('a') });
    const snap = g.snapshot('after-a');
    g.apply({ type: 'object.create', object: obj('b') });
    expect(g.size).toBe(2);
    g.restore(snap);
    expect(g.size).toBe(1);
    expect(g.listSnapshots().some((s) => s.label === 'after-a')).toBe(true);
  });

  it('board.clear empties objects but stays undoable', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: obj('a') });
    g.apply({ type: 'board.clear' });
    expect(g.size).toBe(0);
    expect(g.undo()).toBe(true);
    expect(g.size).toBe(1);
  });

  it('non-mutating actions return false', () => {
    const g = new SceneGraph();
    expect(g.apply({ type: 'tutor.speak', text: 'hi' })).toBe(false);
    expect(g.apply({ type: 'animation.wait', durationMs: 10 })).toBe(false);
  });

  it('rejects stale or dangling batches atomically', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: obj('a') });
    const before = g.getRevision();
    expect(g.applyBatch([
      { type: 'object.move', target: 'missing', to: { x: 1, y: 1 } },
      { type: 'object.create', object: obj('b') },
    ], before)).toMatchObject({ accepted: false, revision: before });
    expect(g.has('b')).toBe(false);
    expect(g.applyBatch([{ type: 'object.create', object: obj('b') }], before).accepted).toBe(true);
    expect(g.applyBatch([{ type: 'object.create', object: obj('c') }], before).accepted).toBe(false);
    expect(g.has('c')).toBe(false);
  });

  it('rejects followPath batches with a missing path reference', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: obj('dot', 'point') });
    const result = g.applyBatch([{ type: 'object.followPath', target: 'dot', pathId: 'missing', durationMs: 200 }]);
    expect(result.accepted).toBe(false);
    expect(result.errors.some((error) => error.includes('pathId'))).toBe(true);
  });

  it('applies validated nested sequences atomically', () => {
    const g = new SceneGraph();
    const result = g.applyBatch([{
      type: 'animation.sequence',
      actions: [
        { type: 'object.create', object: obj('a') },
        { type: 'object.create', object: obj('b') },
      ],
    }]);
    expect(result.accepted).toBe(true);
    expect(g.size).toBe(2);
  });

  it('updates text and graph objects through declarative actions', () => {
    const g = new SceneGraph();
    g.apply({ type: 'object.create', object: { id: 'label', kind: 'text', geometry: { text: 'old' } } });
    g.apply({ type: 'text.write', target: 'label', text: 'new' });
    expect(g.get('label')?.geometry.text).toBe('new');

    g.apply({ type: 'object.create', object: { id: 'graph', kind: 'graph', geometry: {} } });
    g.apply({ type: 'graph.plot', target: 'graph', series: [{ points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }] });
    expect((g.get('graph')?.geometry.series as unknown[]).length).toBe(1);
  });
});
