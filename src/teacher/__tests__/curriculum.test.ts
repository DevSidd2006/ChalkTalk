import { describe, expect, it } from 'vitest';
import { curriculumContext, findCurriculumTopic } from '../curriculum';

describe('curriculum metadata', () => {
  it('finds normalized topic metadata', () => {
    expect(findCurriculumTopic('Pythagorean theorem')?.subject).toBe('mathematics');
    expect(findCurriculumTopic('photosynthesis')?.visualStrategies).toContain('plant diagram');
  });

  it('returns a safe generic context for unknown concepts', () => {
    expect(curriculumContext('new_topic')).toContain('No fixed curriculum metadata');
  });
});
