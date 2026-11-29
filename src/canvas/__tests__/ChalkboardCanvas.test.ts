import { describe, it, expect } from 'vitest';
import { getInterpolatedPoint, getNiceTickInterval } from '../ChalkboardCanvas';
import { calculateTrajectory } from '../../engine/projectile';

describe('ChalkboardCanvas Helpers', () => {
  it('correctly interpolates trajectory points during animation', () => {
    const run = calculateTrajectory({
      speed_mps: 20,
      angle_deg: 45,
      gravity_mps2: 9.8,
    });

    // At t = 0
    const pt0 = getInterpolatedPoint(run.points, 0);
    expect(pt0).not.toBeNull();
    expect(pt0!.x).toBe(0);
    expect(pt0!.y).toBe(0);

    // At peak t = T / 2 (~1.44s)
    const tPeak = run.flight_time_s / 2;
    const ptPeak = getInterpolatedPoint(run.points, tPeak);
    expect(ptPeak).not.toBeNull();
    expect(Math.abs(ptPeak!.y - run.max_height_m)).toBeLessThan(0.01);

    // At t = T (landing)
    const ptEnd = getInterpolatedPoint(run.points, run.flight_time_s);
    expect(ptEnd).not.toBeNull();
    expect(Math.abs(ptEnd!.x - run.range_m)).toBeLessThan(0.01);
    expect(ptEnd!.y).toBeLessThan(0.01);

    // Beyond t = T clamps to last point
    const ptBeyond = getInterpolatedPoint(run.points, run.flight_time_s + 1);
    expect(ptBeyond).toEqual(run.points[run.points.length - 1]);
  });

  it('handles empty points gracefully', () => {
    expect(getInterpolatedPoint([], 1)).toBeNull();
  });

  it('calculates clean, human-readable tick intervals across zoom ranges', () => {
    // Zoomed in (domain ~ 15m)
    expect(getNiceTickInterval(15, 4)).toBe(5);
    // Baseline domain (~ 50m)
    expect(getNiceTickInterval(50, 5)).toBe(10);
    // Halved gravity domain (~ 100m)
    expect(getNiceTickInterval(100, 5)).toBe(20);
    // Large distance domain (~ 250m)
    expect(getNiceTickInterval(250, 5)).toBe(50);
  });
});
