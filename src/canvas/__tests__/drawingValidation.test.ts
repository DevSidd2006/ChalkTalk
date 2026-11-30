import { describe, expect, it } from 'vitest';
import { sanitizeDrawingFrames } from '../drawingValidation';

describe('sanitizeDrawingFrames', () => {
  it('drops unknown actions and clamps unsafe values', () => {
    const [frame] = sanitizeDrawingFrames([{
      spokenPart: 'lesson',
      delayMs: 999999,
      actions: [
        { type: 'drawArrow', x: -10, y: 2000, x2: 50, y2: 60, color: '#fff', text: 'x'.repeat(300) },
        { type: 'object.create', object: {} },
      ],
    }]);

    expect(frame?.actions).toHaveLength(1);
    expect(frame?.actions[0]).toMatchObject({ x: 0, y: 1000, color: 'white' });
    expect(frame?.actions[0].text).toHaveLength(160);
    expect(frame?.delayMs).toBe(8000);
  });

  it('bounds frame and action counts', () => {
    const frames = sanitizeDrawingFrames(Array.from({ length: 20 }, () => ({
      actions: Array.from({ length: 30 }, () => ({ type: 'clear' })),
    })));
    expect(frames).toHaveLength(8);
    expect(frames[0]?.actions).toHaveLength(20);
  });
});
