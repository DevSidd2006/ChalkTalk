import {
  ProjectileParams,
  SimulationRun,
  SimulationDelta,
  TrajectoryPoint,
  LearningLevel,
} from '../contracts/chalktalk';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export const DEFAULT_GRAVITY = 9.8;
export const DEFAULT_SPEED = 20;
export const DEFAULT_ANGLE = 45;

/**
 * Validates projectile parameters against physical constraints.
 * Guardrails:
 * - speed_mps > 0 (must have forward/upward motion)
 * - 0 < angle_deg <= 90 (valid launch angle above horizontal)
 * - gravity_mps2 > 0 (gravity pulling downward)
 */
export function validateProjectileParams(
  params: Partial<ProjectileParams>
): ValidationResult {
  const errors: string[] = [];

  if (params.speed_mps !== undefined) {
    if (typeof params.speed_mps !== 'number' || !Number.isFinite(params.speed_mps)) {
      errors.push('Speed must be a valid number.');
    } else if (params.speed_mps <= 0) {
      errors.push('Speed must be greater than 0 m/s.');
    } else if (params.speed_mps > 1000) {
      errors.push('Speed cannot exceed 1000 m/s for this simulation.');
    }
  }

  if (params.angle_deg !== undefined) {
    if (typeof params.angle_deg !== 'number' || !Number.isFinite(params.angle_deg)) {
      errors.push('Angle must be a valid number.');
    } else if (params.angle_deg <= 0 || params.angle_deg > 90) {
      errors.push('Angle must be greater than 0° and at most 90°.');
    }
  }

  if (params.gravity_mps2 !== undefined) {
    if (typeof params.gravity_mps2 !== 'number' || !Number.isFinite(params.gravity_mps2)) {
      errors.push('Gravity must be a valid number.');
    } else if (params.gravity_mps2 <= 0) {
      errors.push('Gravity must be greater than 0 m/s².');
    } else if (params.gravity_mps2 > 200) {
      errors.push('Gravity exceeds realistic planetary bounds.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Ensures all parameters are set and valid.
 * Defaults gravity to 9.8 if omitted.
 */
export function normalizeParams(
  params: Partial<ProjectileParams>,
  fallback?: ProjectileParams
): ProjectileParams {
  const speed = params.speed_mps ?? fallback?.speed_mps ?? DEFAULT_SPEED;
  const angle = params.angle_deg ?? fallback?.angle_deg ?? DEFAULT_ANGLE;
  const gravity = params.gravity_mps2 ?? fallback?.gravity_mps2 ?? DEFAULT_GRAVITY;

  return {
    speed_mps: Number(speed),
    angle_deg: Number(angle),
    gravity_mps2: Number(gravity),
  };
}

/**
 * Calculates complete deterministic trajectory for ideal 2D projectile motion.
 * Uses exact analytical formulas:
 *   vx0 = u * cos(theta)
 *   vy0 = u * sin(theta)
 *   T   = 2 * vy0 / g
 *   H   = vy0^2 / (2 * g)
 *   R   = vx0 * T
 */
export function calculateTrajectory(
  params: ProjectileParams,
  id: 'baseline' | 'comparison' = 'baseline',
  numSteps: number = 100
): SimulationRun {
  const validation = validateProjectileParams(params);
  if (!validation.valid) {
    throw new Error(`Invalid projectile parameters: ${validation.errors.join('; ')}`);
  }

  const u = params.speed_mps;
  const thetaRad = (params.angle_deg * Math.PI) / 180;
  const g = params.gravity_mps2;

  const vx0 = u * Math.cos(thetaRad);
  const vy0 = u * Math.sin(thetaRad);

  // Total flight time T = 2 * vy0 / g
  const flightTime = (2 * vy0) / g;
  // Maximum height H = vy0^2 / (2 * g)
  const maxHeight = (vy0 * vy0) / (2 * g);
  // Total range R = vx0 * T
  const range = vx0 * flightTime;

  // Generate uniformly spaced sample points (plus exact peak and landing)
  const steps = Math.max(80, numSteps);
  const points: TrajectoryPoint[] = [];

  const tPeak = flightTime / 2;
  let peakInserted = false;

  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * flightTime;

    // Ensure peak is captured with high precision
    if (!peakInserted && t >= tPeak) {
      if (Math.abs(t - tPeak) > 1e-4) {
        points.push({
          t: tPeak,
          x: vx0 * tPeak,
          y: maxHeight,
          vx: vx0,
          vy: 0,
        });
      }
      peakInserted = true;
    }

    const x = vx0 * t;
    const y = Math.max(0, vy0 * t - 0.5 * g * t * t);
    const vx = vx0;
    const vy = vy0 - g * t;

    points.push({ t, x, y, vx, vy });
  }

  return {
    id,
    params: { ...params },
    range_m: range,
    max_height_m: maxHeight,
    flight_time_s: flightTime,
    points,
  };
}

/**
 * Computes deltas between modified comparison run and baseline run.
 */
export function calculateDeltas(
  baseline: SimulationRun,
  comparison: SimulationRun
): SimulationDelta {
  return {
    range_diff_m: comparison.range_m - baseline.range_m,
    max_height_diff_m: comparison.max_height_m - baseline.max_height_m,
    flight_time_diff_s: comparison.flight_time_s - baseline.flight_time_s,
  };
}

/**
 * Format rounded values for reporting (1 decimal for range/height, 2 decimals for time).
 */
export function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

/**
 * Generates grade-adapted metric descriptions for display.
 */
export function formatRunSummary(
  run: SimulationRun,
  level: LearningLevel
): {
  rangeDisplay: string;
  maxHeightDisplay: string;
  flightTimeDisplay: string;
  summaryText: string;
} {
  const r = roundTo(run.range_m, 1);
  const h = roundTo(run.max_height_m, 1);
  const t = roundTo(run.flight_time_s, 2);

  if (level === '4_7') {
    return {
      rangeDisplay: `${r} m`,
      maxHeightDisplay: `${h} m`,
      flightTimeDisplay: `${t} s`,
      summaryText: `Ball ${run.params.angle_deg}° par feki. Dekho kitni door aur upar gayi!`,
    };
  }

  return {
    rangeDisplay: `${r} m`,
    maxHeightDisplay: `${h} m`,
    flightTimeDisplay: `${t} s`,
    summaryText: `${run.params.angle_deg}° par launch kiya. Range ${r} metres hai.`,
  };
}

/**
 * Qualitative comparison badges for Classes 4–7.
 */
export function getQualitativeComparison(
  baseline: SimulationRun,
  comparison: SimulationRun
): {
  heightBadge: 'Higher' | 'Lower' | 'Same Height';
  rangeBadge: 'Farther' | 'Closer' | 'Same Distance';
  timeBadge: 'Slower Fall' | 'Faster Fall' | 'Same Time';
} {
  const hDiff = comparison.max_height_m - baseline.max_height_m;
  const rDiff = comparison.range_m - baseline.range_m;
  const tDiff = comparison.flight_time_s - baseline.flight_time_s;

  const heightBadge =
    Math.abs(hDiff) < 0.05
      ? 'Same Height'
      : hDiff > 0
      ? 'Higher'
      : 'Lower';

  const rangeBadge =
    Math.abs(rDiff) < 0.05
      ? 'Same Distance'
      : rDiff > 0
      ? 'Farther'
      : 'Closer';

  const timeBadge =
    Math.abs(tDiff) < 0.05
      ? 'Same Time'
      : tDiff > 0
      ? 'Slower Fall'
      : 'Faster Fall';

  return { heightBadge, rangeBadge, timeBadge };
}
