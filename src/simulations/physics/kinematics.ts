import type { ConceptEngine, SimParams, SimResult, SimDelta, LearningLevel, LanguagePreference } from '../types.js';

function numberParam(params: SimParams, key: string, fallback: number): number {
  const value = Number(params[key] ?? fallback);
  if (!Number.isFinite(value)) throw new Error(`${key} must be finite`);
  return value;
}

function validateCommon(params: Partial<SimParams>, keys: Array<{ key: string; min: number }>): string[] {
  const errors: string[] = [];
  for (const { key, min } of keys) {
    const value = Number(params[key]);
    if (!Number.isFinite(value) || value < min) errors.push(`${key} must be >= ${min}`);
  }
  return errors;
}

function sampleTimes(duration: number, samples: number): number[] {
  const count = Math.max(2, Math.min(201, Math.floor(samples)));
  return Array.from({ length: count }, (_, index) => duration * index / (count - 1));
}

function genericSummary(run: SimResult, level: LearningLevel, language: LanguagePreference): string {
  const metric = Object.entries(run.metrics).map(([key, value]) => `${key}=${value}`).join(', ');
  if (level === '4_7') return language === 'en' ? `Watch how the object moves over time: ${metric}.` : `Dekho object time ke saath kaise move karta hai: ${metric}.`;
  return language === 'en' ? `Deterministic model: ${metric}.` : `Deterministic model: ${metric}.`;
}

function difference(baseline: SimResult, comparison: SimResult): SimDelta {
  const result: SimDelta = {};
  for (const [key, value] of Object.entries(comparison.metrics)) {
    const before = Number(baseline.metrics[key]);
    const after = Number(value);
    if (Number.isFinite(before) && Number.isFinite(after)) result[key] = after - before;
  }
  return result;
}

export const uniformMotionEngine: ConceptEngine = {
  concept: 'uniform_motion',
  defaultParams: { initial_position_m: 0, velocity_mps: 2, duration_s: 10, samples: 51 },
  validate(params) {
    return { valid: validateCommon(params, [{ key: 'duration_s', min: 0 }, { key: 'samples', min: 2 }]).length === 0, errors: validateCommon(params, [{ key: 'duration_s', min: 0 }, { key: 'samples', min: 2 }]) };
  },
  compute(params) {
    const initialPosition = numberParam(params, 'initial_position_m', 0);
    const velocity = numberParam(params, 'velocity_mps', 1);
    const duration = numberParam(params, 'duration_s', 10);
    const samples = numberParam(params, 'samples', 51);
    if (duration < 0 || samples < 2) throw new Error('Invalid uniform motion parameters');
    const points = sampleTimes(duration, samples).map((t) => ({ t, x: initialPosition + velocity * t, velocity }));
    return { id: `uniform-${Date.now()}`, concept: 'uniform_motion', params: { initial_position_m: initialPosition, velocity_mps: velocity, duration_s: duration, samples }, metrics: { final_position_m: points.at(-1)!.x, velocity_mps: velocity }, durationSeconds: duration, points, timestamp: Date.now() };
  },
  diff: difference,
  socraticPrompt: () => 'If velocity stays constant, how does position change each second?',
  summaryText: genericSummary,
};

export const freeFallEngine: ConceptEngine = {
  concept: 'free_fall',
  defaultParams: { height_m: 10, initial_velocity_mps: 0, gravity_mps2: 9.8, duration_s: 1.43, samples: 51 },
  validate(params) {
    const errors = validateCommon(params, [{ key: 'height_m', min: 0 }, { key: 'gravity_mps2', min: 0.0001 }, { key: 'duration_s', min: 0 }, { key: 'samples', min: 2 }]);
    return { valid: errors.length === 0, errors };
  },
  compute(params) {
    const height = numberParam(params, 'height_m', 10);
    const initialVelocity = numberParam(params, 'initial_velocity_mps', 0);
    const gravity = numberParam(params, 'gravity_mps2', 9.8);
    const duration = numberParam(params, 'duration_s', Math.sqrt(2 * height / gravity));
    const samples = numberParam(params, 'samples', 51);
    if (height < 0 || gravity <= 0 || duration < 0 || samples < 2) throw new Error('Invalid free-fall parameters');
    const points = sampleTimes(duration, samples).map((t) => ({ t, height_m: Math.max(0, height + initialVelocity * t - 0.5 * gravity * t * t), velocity_mps: initialVelocity - gravity * t }));
    return { id: `fall-${Date.now()}`, concept: 'free_fall', params: { height_m: height, initial_velocity_mps: initialVelocity, gravity_mps2: gravity, duration_s: duration, samples }, metrics: { final_height_m: points.at(-1)!.height_m, final_velocity_mps: points.at(-1)!.velocity_mps, gravity_mps2: gravity }, durationSeconds: duration, points, timestamp: Date.now() };
  },
  diff: difference,
  socraticPrompt: () => 'What changes every second during free fall: position, velocity, or both?',
  summaryText: genericSummary,
};

export const pendulumEngine: ConceptEngine = {
  concept: 'simple_pendulum',
  defaultParams: { length_m: 1, gravity_mps2: 9.8, amplitude_deg: 10, duration_s: 4, samples: 101 },
  validate(params) {
    const errors = validateCommon(params, [{ key: 'length_m', min: 0.01 }, { key: 'gravity_mps2', min: 0.0001 }, { key: 'duration_s', min: 0 }, { key: 'samples', min: 2 }]);
    const amplitude = Number(params.amplitude_deg ?? 10);
    if (!Number.isFinite(amplitude) || amplitude <= 0 || amplitude > 30) errors.push('amplitude_deg must be > 0 and <= 30 for the small-angle model');
    return { valid: errors.length === 0, errors };
  },
  compute(params) {
    const length = numberParam(params, 'length_m', 1);
    const gravity = numberParam(params, 'gravity_mps2', 9.8);
    const amplitudeDeg = numberParam(params, 'amplitude_deg', 10);
    const duration = numberParam(params, 'duration_s', 10);
    const samples = numberParam(params, 'samples', 101);
    if (length <= 0 || gravity <= 0 || amplitudeDeg <= 0 || amplitudeDeg > 30 || duration < 0 || samples < 2) throw new Error('Invalid simple pendulum parameters');
    const period = 2 * Math.PI * Math.sqrt(length / gravity);
    const amplitude = amplitudeDeg * Math.PI / 180;
    const points = sampleTimes(duration, samples).map((t) => {
      const angle = amplitude * Math.cos((2 * Math.PI / period) * t);
      return { t, angle_rad: angle, bob_x_m: length * Math.sin(angle), bob_height_m: length * (1 - Math.cos(angle)) };
    });
    return { id: `pendulum-${Date.now()}`, concept: 'simple_pendulum', params: { length_m: length, gravity_mps2: gravity, amplitude_deg: amplitudeDeg, duration_s: duration, samples }, metrics: { period_s: period, length_m: length, gravity_mps2: gravity }, durationSeconds: duration, points, timestamp: Date.now() };
  },
  diff: difference,
  socraticPrompt: () => 'What changes the pendulum period: its length, its mass, or both?',
  summaryText: genericSummary,
};

export const waveEngine: ConceptEngine = {
  concept: 'sinusoidal_wave',
  defaultParams: { amplitude_m: 1, wavelength_m: 4, frequency_hz: 1, duration_s: 2, samples: 101 },
  validate(params) {
    const errors = validateCommon(params, [{ key: 'wavelength_m', min: 0.0001 }, { key: 'frequency_hz', min: 0.0001 }, { key: 'duration_s', min: 0 }, { key: 'samples', min: 2 }]);
    const amplitude = Number(params.amplitude_m ?? 1);
    if (!Number.isFinite(amplitude) || amplitude < 0) errors.push('amplitude_m must be non-negative');
    return { valid: errors.length === 0, errors };
  },
  compute(params) {
    const amplitude = numberParam(params, 'amplitude_m', 1);
    const wavelength = numberParam(params, 'wavelength_m', 2);
    const frequency = numberParam(params, 'frequency_hz', 1);
    const duration = numberParam(params, 'duration_s', 2);
    const samples = numberParam(params, 'samples', 101);
    if (amplitude < 0 || wavelength <= 0 || frequency <= 0 || duration < 0 || samples < 2) throw new Error('Invalid sinusoidal wave parameters');
    const speed = wavelength * frequency;
    const points = sampleTimes(duration, samples).map((t) => ({ t, displacement_m: amplitude * Math.sin(2 * Math.PI * frequency * t) }));
    return { id: `wave-${Date.now()}`, concept: 'sinusoidal_wave', params: { amplitude_m: amplitude, wavelength_m: wavelength, frequency_hz: frequency, duration_s: duration, samples }, metrics: { wave_speed_mps: speed, period_s: 1 / frequency, wavelength_m: wavelength }, durationSeconds: duration, points, timestamp: Date.now() };
  },
  diff: difference,
  socraticPrompt: () => 'If frequency increases while wavelength stays fixed, what happens to wave speed?',
  summaryText: genericSummary,
};
