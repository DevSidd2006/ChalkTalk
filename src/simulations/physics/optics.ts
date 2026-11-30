import type { ConceptEngine, SimParams, SimResult, SimDelta, LearningLevel, LanguagePreference } from '../types';

function value(params: SimParams, key: string, fallback: number): number {
  const result = Number(params[key] ?? fallback);
  if (!Number.isFinite(result)) throw new Error(`${key} must be finite`);
  return result;
}

function summary(run: SimResult, level: LearningLevel, language: LanguagePreference): string {
  const text = Object.entries(run.metrics).map(([key, item]) => `${key}=${item}`).join(', ');
  if (level === '4_7') return language === 'en' ? `The ray model shows ${text}.` : `Ray model mein ${text} hai.`;
  return language === 'en' ? `Ideal ray model: ${text}.` : `Ideal ray model: ${text}.`;
}

function diff(baseline: SimResult, comparison: SimResult): SimDelta {
  const result: SimDelta = {};
  for (const [key, item] of Object.entries(comparison.metrics)) {
    const before = Number(baseline.metrics[key]);
    const after = Number(item);
    if (Number.isFinite(before) && Number.isFinite(after)) result[key] = after - before;
  }
  return result;
}

export const reflectionEngine: ConceptEngine = {
  concept: 'reflection',
  defaultParams: { incident_angle_deg: 30 },
  validate(params) {
    const angle = Number(params.incident_angle_deg ?? 30);
    const errors = !Number.isFinite(angle) || angle < 0 || angle > 90 ? ['incident_angle_deg must be between 0 and 90'] : [];
    return { valid: errors.length === 0, errors };
  },
  compute(params) {
    const incident = value(params, 'incident_angle_deg', 30);
    if (incident < 0 || incident > 90) throw new Error('Invalid reflection angle');
    return { id: `reflection-${Date.now()}`, concept: 'reflection', params: { incident_angle_deg: incident }, metrics: { incident_angle_deg: incident, reflected_angle_deg: incident }, durationSeconds: 1, points: [{ t: 0, incident_angle_deg: incident, reflected_angle_deg: incident }], timestamp: Date.now() };
  },
  diff,
  socraticPrompt: () => 'How does the reflected angle compare with the incident angle?',
  summaryText: summary,
};

export const refractionEngine: ConceptEngine = {
  concept: 'refraction',
  defaultParams: { incident_angle_deg: 30, n1: 1, n2: 1.5 },
  validate(params) {
    const angle = Number(params.incident_angle_deg ?? 30);
    const n1 = Number(params.n1 ?? 1);
    const n2 = Number(params.n2 ?? 1.5);
    const errors: string[] = [];
    if (!Number.isFinite(angle) || angle < 0 || angle > 90) errors.push('incident_angle_deg must be between 0 and 90');
    if (!Number.isFinite(n1) || n1 <= 0 || !Number.isFinite(n2) || n2 <= 0) errors.push('refractive indices must be positive');
    if (Number.isFinite(angle) && Number.isFinite(n1) && Number.isFinite(n2) && n1 > 0 && n2 > 0 && n1 * Math.sin(angle * Math.PI / 180) / n2 > 1) errors.push('total internal reflection: no real refracted angle');
    return { valid: errors.length === 0, errors };
  },
  compute(params) {
    const incident = value(params, 'incident_angle_deg', 30);
    const n1 = value(params, 'n1', 1);
    const n2 = value(params, 'n2', 1.5);
    const sinRefracted = n1 * Math.sin(incident * Math.PI / 180) / n2;
    if (incident < 0 || incident > 90 || n1 <= 0 || n2 <= 0 || sinRefracted > 1) throw new Error('No real refracted angle for these parameters');
    const refracted = Math.asin(sinRefracted) * 180 / Math.PI;
    return { id: `refraction-${Date.now()}`, concept: 'refraction', params: { incident_angle_deg: incident, n1, n2 }, metrics: { incident_angle_deg: incident, refracted_angle_deg: refracted, n1, n2 }, durationSeconds: 1, points: [{ t: 0, incident_angle_deg: incident, refracted_angle_deg: refracted }], timestamp: Date.now() };
  },
  diff,
  socraticPrompt: () => 'When light enters a denser medium, does it bend toward or away from the normal?',
  summaryText: summary,
};
