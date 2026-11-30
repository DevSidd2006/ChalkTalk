import { describe, expect, it } from 'vitest';
import { freeFallEngine, pendulumEngine, uniformMotionEngine, waveEngine } from '../kinematics';
import { reflectionEngine, refractionEngine } from '../optics';

describe('deterministic kinematics engines', () => {
  it('computes uniform motion without model-generated numbers', () => {
    const run = uniformMotionEngine.compute({ initial_position_m: 2, velocity_mps: 3, duration_s: 4, samples: 5 });
    expect(run.metrics.final_position_m).toBe(14);
    expect(run.points?.[2]).toMatchObject({ t: 2, x: 8 });
  });

  it('computes free fall with bounded samples and validation', () => {
    const run = freeFallEngine.compute({ height_m: 10, gravity_mps2: 10, duration_s: 1, samples: 3 });
    expect(run.points?.[1]).toMatchObject({ t: 0.5, height_m: 8.75 });
    expect(freeFallEngine.validate({ gravity_mps2: 0 }).valid).toBe(false);
  });

  it('computes the small-angle pendulum period', () => {
    const run = pendulumEngine.compute({ length_m: 1, gravity_mps2: 9.8, amplitude_deg: 10, duration_s: 2, samples: 21 });
    expect(run.metrics.period_s as number).toBeCloseTo(2 * Math.PI / Math.sqrt(9.8));
    expect(run.points).toHaveLength(21);
  });

  it('computes sinusoidal wave speed', () => {
    const run = waveEngine.compute({ amplitude_m: 2, wavelength_m: 4, frequency_hz: 3, duration_s: 1, samples: 11 });
    expect(run.metrics.wave_speed_mps).toBe(12);
    expect(run.points).toHaveLength(11);
  });

  it('computes reflection with equal angles', () => {
    const run = reflectionEngine.compute({ incident_angle_deg: 40 });
    expect(run.metrics.reflected_angle_deg).toBe(40);
  });

  it('computes refraction with Snell law and rejects invalid domains', () => {
    const run = refractionEngine.compute({ incident_angle_deg: 30, n1: 1, n2: 1.5 });
    expect(run.metrics.refracted_angle_deg as number).toBeCloseTo(19.47, 1);
    expect(refractionEngine.validate({ incident_angle_deg: 90, n1: 1.5, n2: 1 }).valid).toBe(false);
  });
});
