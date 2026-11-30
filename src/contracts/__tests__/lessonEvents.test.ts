import { describe, expect, it } from 'vitest';
import { LESSON_EVENT_VERSION, validateLessonEvent } from '../lessonEvents';

describe('lesson events', () => {
  it('accepts a complete event envelope', () => {
    expect(validateLessonEvent({
      version: LESSON_EVENT_VERSION,
      sessionId: 's1',
      turnId: 't1',
      sequence: 0,
      type: 'segment.ready',
      payload: { id: 'segment-1' },
    }).valid).toBe(true);
  });

  it('rejects stale-shaped or incomplete envelopes', () => {
    const result = validateLessonEvent({ version: '0.1', sequence: -1, type: 'unknown', payload: null });
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(1);
  });
});
