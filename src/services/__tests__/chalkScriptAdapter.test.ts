import { describe, it, expect } from 'vitest';
import { drawingActionToChalkScript, drawingFramesToChalkScript, normalizeDrawingPayload } from '../chalkScriptAdapter';
import type { DrawingFrame } from '../../canvas/DrawingTypes';

describe('drawingActionToChalkScript', () => {
  it('maps drawArrow to arrow object', () => {
    const acts = drawingActionToChalkScript({ type: 'drawArrow', x: 10, y: 20, x2: 110, y2: 120, color: 'red' });
    expect(acts).toHaveLength(1);
    expect(acts[0].type).toBe('object.create');
    if (acts[0].type === 'object.create') {
      expect(acts[0].object.kind).toBe('arrow');
      expect(acts[0].object.geometry.points).toHaveLength(2);
    }
  });

  it('maps drawCircle to circle with radius', () => {
    const acts = drawingActionToChalkScript({ type: 'drawCircle', x: 5, y: 5, radius: 30 });
    if (acts[0].type === 'object.create') {
      expect(acts[0].object.kind).toBe('circle');
      expect(acts[0].object.geometry.radius).toBe(30);
    }
  });

  it('maps drawText to text object', () => {
    const acts = drawingActionToChalkScript({ type: 'drawText', x: 0, y: 0, text: 'F=ma' });
    if (acts[0].type === 'object.create') {
      expect(acts[0].object.kind).toBe('text');
      expect(acts[0].object.geometry.text).toBe('F=ma');
    }
  });

  it('maps clear to board.clear and wait to animation.wait', () => {
    expect(drawingActionToChalkScript({ type: 'clear' })[0].type).toBe('board.clear');
    const wait = drawingActionToChalkScript({ type: 'wait', duration: 250 })[0];
    expect(wait).toEqual({ type: 'animation.wait', durationMs: 250 });
  });
});

describe('drawingFramesToChalkScript', () => {
  it('flattens frames and inserts waits for delays', () => {
    const frames: DrawingFrame[] = [
      { spokenPart: 'a', delayMs: 500, actions: [{ type: 'drawLine', x: 0, y: 0, x2: 10, y2: 10 }] },
      { spokenPart: 'b', delayMs: 0, actions: [{ type: 'drawCircle', x: 5, y: 5, radius: 10 }] },
    ];
    const acts = drawingFramesToChalkScript(frames);
    const types = acts.map((a) => a.type);
    expect(types).toEqual(['object.create', 'animation.wait', 'object.create']);
    expect(acts[1]).toEqual({ type: 'animation.wait', durationMs: 500 });
  });

  it('accepts validated generic ChalkScript primitives without reducing them to legacy actions', () => {
    const segments = normalizeDrawingPayload([{
      id: 'triangle-segment',
      narration: { text: 'Trace a right triangle.', language: 'en' },
      actions: [
        { type: 'object.create', object: { id: 'triangle', kind: 'polygon', geometry: { points: [{ x: 10, y: 10 }, { x: 10, y: 80 }, { x: 90, y: 80 }] }, style: { stroke: '#ffffff', fill: 'none' } } },
        { type: 'object.trace', target: 'triangle', durationMs: 500 },
      ],
    }]);
    expect(segments).toHaveLength(1);
    expect(segments[0].actions.map((action) => action.type)).toEqual(['object.create', 'object.trace']);
    expect(segments[0].narration?.text).toBe('Trace a right triangle.');
  });

  it('rejects an entire invalid native segment rather than applying its valid prefix', () => {
    const segments = normalizeDrawingPayload([{
      id: 'unsafe-segment',
      actions: [
        { type: 'object.create', object: { id: 'safe', kind: 'circle', geometry: { radius: 20 } } },
        { type: 'object.create', object: { id: 'unsafe', kind: 'circle', geometry: { radius: 20 }, style: { stroke: 'url(https://example.invalid)' } } },
      ],
    }]);
    expect(segments).toHaveLength(0);
  });
});
