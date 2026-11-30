import { describe, expect, it } from 'vitest';
import { visibleObjectIds } from '../visibleObjectIds';

describe('visibleObjectIds', () => {
  it('tracks nested creation, duplication and removal', () => {
    expect(visibleObjectIds([
      {
        id: 'one',
        actions: [
          { type: 'object.create', object: { id: 'ray', kind: 'line', geometry: {} } },
          { type: 'animation.sequence', actions: [
            { type: 'object.duplicate', target: 'ray', newId: 'ray-copy' },
            { type: 'object.remove', target: 'ray' },
          ] },
        ],
      },
      { id: 'two', actions: [{ type: 'object.create', object: { id: 'label', kind: 'text', geometry: {} } }] },
    ])).toEqual(['ray-copy', 'label']);
  });

  it('resets IDs at board clear and caps the result', () => {
    expect(visibleObjectIds([
      { id: 'one', actions: [{ type: 'object.create', object: { id: 'old', kind: 'circle', geometry: {} } }, { type: 'board.clear' }] },
      { id: 'two', actions: [{ type: 'object.create', object: { id: 'new', kind: 'circle', geometry: {} } }] },
    ], 1)).toEqual(['new']);
  });
});
