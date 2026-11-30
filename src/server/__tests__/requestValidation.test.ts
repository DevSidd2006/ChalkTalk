import { describe, expect, it } from 'vitest';
import { parsePendingClarification, parseProjectileParams } from '../requestValidation';

describe('request validation', () => {
  it('accepts bounded clarification context', () => {
    expect(parsePendingClarification({
      field: 'angle_deg',
      candidates: [30, 45],
      original_utterance: 'use thirty or forty five',
      prompt: 'Which angle should I use?',
    })).toEqual({
      field: 'angle_deg',
      candidates: [30, 45],
      original_utterance: 'use thirty or forty five',
      prompt: 'Which angle should I use?',
    });
  });

  it('rejects malformed or oversized clarification context', () => {
    expect(parsePendingClarification({ field: 'angle_deg', candidates: [1], original_utterance: {}, prompt: 'x' })).toBeNull();
    expect(parsePendingClarification({ field: 'unknown', candidates: [], original_utterance: 'x', prompt: 'x' })).toBeNull();
    expect(parsePendingClarification({ field: 'angle_deg', candidates: Array(9).fill(1), original_utterance: 'x', prompt: 'x' })).toBeNull();
  });

  it('bounds projectile parameters and rejects invalid values', () => {
    expect(parseProjectileParams({ speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 })).toEqual({ speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 });
    expect(parseProjectileParams({ speed_mps: 0, angle_deg: 45, gravity_mps2: 9.8 })).toBeNull();
    expect(parseProjectileParams({ speed_mps: 20, angle_deg: 91, gravity_mps2: 9.8 })).toBeNull();
  });
});
