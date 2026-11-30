import { describe, expect, it } from 'vitest';
import { SceneGraph } from '../sceneGraph';
import { canApplySegment } from '../segmentValidation';

describe('canApplySegment', () => {
  it('accepts references created earlier in the same segment', () => {
    const graph = new SceneGraph();
    const accepted = canApplySegment(graph, [
      { type: 'object.create', object: { id: 'curve', kind: 'polyline', geometry: { points: [{ x: 0, y: 0 }, { x: 50, y: 50 }] } } },
      { type: 'object.trace', target: 'curve', durationMs: 500 },
    ]);
    expect(accepted).toBe(true);
    expect(graph.size).toBe(0);
  });

  it('accepts playback waits and an initial clear on an empty board', () => {
    const graph = new SceneGraph();
    expect(canApplySegment(graph, [
      { type: 'board.clear' },
      { type: 'object.create', object: { id: 'label', kind: 'text', geometry: { text: 'Start' } } },
      { type: 'animation.wait', durationMs: 250 },
    ])).toBe(true);
  });

  it('rejects dangling references without partially mutating the live graph', () => {
    const graph = new SceneGraph();
    graph.apply({ type: 'object.create', object: { id: 'existing', kind: 'circle', geometry: { radius: 10 } } });
    const accepted = canApplySegment(graph, [
      { type: 'object.create', object: { id: 'new-object', kind: 'circle', geometry: { radius: 12 } } },
      { type: 'object.highlight', target: 'missing-object' },
    ]);
    expect(accepted).toBe(false);
    expect(graph.all().map((object) => object.id)).toEqual(['existing']);
  });
});
