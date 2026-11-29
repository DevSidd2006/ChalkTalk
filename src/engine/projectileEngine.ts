/**
 * ChalkTalk — Projectile Motion Engine (ConceptEngine adapter)
 *
 * Wraps the existing deterministic physics in projectile.ts / reducer.ts
 * behind the pluggable ConceptEngine interface so it can be registered
 * alongside optics, circuits, geometry, etc.
 */

import type {
  ConceptEngine,
  SimParams,
  SimResult,
  SimDelta,
  LearningLevel,
  LanguagePreference,
} from '../simulations/types';
import {
  calculateTrajectory,
  calculateDeltas,
  validateProjectileParams,
  roundTo,
} from './projectile';
import type { ProjectileParams, SimulationRun } from '../contracts/chalktalk';

const CONCEPT = 'projectile_motion';

function toSimParams(p: ProjectileParams): SimParams {
  return {
    speed_mps: p.speed_mps,
    angle_deg: p.angle_deg,
    gravity_mps2: p.gravity_mps2,
  };
}

function toProjectileParams(p: SimParams): ProjectileParams {
  return {
    speed_mps: Number(p.speed_mps ?? 20),
    angle_deg: Number(p.angle_deg ?? 45),
    gravity_mps2: Number(p.gravity_mps2 ?? 9.8),
  };
}

function runToSimResult(run: SimulationRun, concept: string): SimResult {
  return {
    id: run.id,
    concept,
    params: toSimParams(run.params),
    metrics: {
      range_m: roundTo(run.range_m, 1),
      max_height_m: roundTo(run.max_height_m, 1),
      flight_time_s: roundTo(run.flight_time_s, 2),
    },
    durationSeconds: run.flight_time_s,
    points: run.points.map((pt) => ({
      t: pt.t,
      x: pt.x,
      y: pt.y,
      vx: pt.vx,
      vy: pt.vy,
    })),
    timestamp: Date.now(),
  };
}

export const projectileEngine: ConceptEngine = {
  concept: CONCEPT,

  validate(p: Partial<SimParams>) {
    const params = toProjectileParams(p as SimParams);
    const result = validateProjectileParams(params);
    return { valid: result.valid, errors: result.errors };
  },

  compute(p: SimParams): SimResult {
    const params = toProjectileParams(p);
    const validation = validateProjectileParams(params);
    if (!validation.valid) {
      throw new Error(`Invalid projectile parameters: ${validation.errors.join('; ')}`);
    }
    const run = calculateTrajectory(params, 'baseline');
    return runToSimResult(run, CONCEPT);
  },

  diff(baseline: SimResult, comparison: SimResult): SimDelta {
    const b = calculateTrajectory(toProjectileParams(baseline.params), 'baseline');
    const c = calculateTrajectory(toProjectileParams(comparison.params), 'comparison');
    const d = calculateDeltas(b, c);
    return {
      range_diff_m: roundTo(d.range_diff_m, 1),
      max_height_diff_m: roundTo(d.max_height_diff_m, 1),
      flight_time_diff_s: roundTo(d.flight_time_diff_s, 2),
    };
  },

  socraticPrompt(level: LearningLevel, changedParam: keyof SimParams): string {
    if (changedParam === 'gravity_mps2') {
      return level === '4_7'
        ? 'Gravity kam hui, toh ball aur upar kyun gayi?'
        : 'Gravity half karne se maximum height double kyun hui?';
    }
    if (changedParam === 'speed_mps') {
      return level === '4_7'
        ? 'Speed badli, toh ball kitni door jayegi?'
        : 'Speed badalne se range kaise badli?';
    }
    return level === '4_7'
      ? 'Angle badla, toh ball kitni door jayegi?'
      : 'Angle badalne se range kaise badli?';
  },

  summaryText(run: SimResult, level: LearningLevel, language: LanguagePreference): string {
    const r = run.metrics.range_m as number;
    const h = run.metrics.max_height_m as number;
    const t = run.metrics.flight_time_s as number;
    const angle = Number(run.params.angle_deg);

    if (level === '4_7') {
      if (language === 'en') {
        return `Launched at ${angle} degrees. Watch how far and high!`;
      }
      return `${angle} degree par launch ki. Dekho kitni door aur upar gayi!`;
    }
    if (language === 'en') {
      return `Launched at ${angle} degrees. Range ${r} metres. Height ${h} m. Time ${t} s.`;
    }
    return `${angle} degrees par launch kiya. Range ${r} metres hai.`;
  },
};
