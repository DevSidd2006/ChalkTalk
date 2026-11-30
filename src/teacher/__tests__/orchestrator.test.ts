import { describe, expect, it } from 'vitest';
import { buildLessonPlan, classifyTeachingIntent } from '../orchestrator';

describe('teacher orchestrator', () => {
  it('classifies simulation and graph intents', () => {
    expect(classifyTeachingIntent('Ball ko launch karke trajectory dikhao')).toBe('create_simulation');
    expect(classifyTeachingIntent('Show graph of y = ax²')).toBe('plot_graph');
  });

  it('builds curriculum-aware plans with deterministic model flags', () => {
    const plan = buildLessonPlan('Pythagoras theorem visually samjhao', 'pythagorean_theorem');
    expect(plan.subject).toBe('mathematics');
    expect(plan.concept).toBe('pythagorean_theorem');
    expect(plan.deterministicModel).toBe(false);
    expect(plan.visualStrategies.length).toBeGreaterThan(0);
  });

  it('keeps a follow-up tied to the current concept', () => {
    const plan = buildLessonPlan('Why does this happen?', 'photosynthesis');
    expect(plan.intent).toBe('answer_socratic');
    expect(plan.concept).toBe('photosynthesis');
  });

  it('lets an explicitly named new topic replace the previous lesson topic', () => {
    const plan = buildLessonPlan('And what is gravitation?', 'photosynthesis');
    expect(plan.intent).toBe('explain_concept');
    expect(plan.concept).toBe('gravitation');
    expect(plan.subject).toBe('physics');
  });
});
