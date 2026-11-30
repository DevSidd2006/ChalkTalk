import { describe, expect, it } from 'vitest';
import { plotLinear, plotQuadratic } from '../graph';
import { integrateExpression, solveQuadratic } from '../computation';

describe('deterministic graph sampling', () => {
  it('samples a quadratic with stable endpoints and vertex value', () => {
    const points = plotQuadratic({ a: 1, b: 0, c: 0 }, { minX: -2, maxX: 2, samples: 5 });
    expect(points).toEqual([
      { x: -2, y: 4 },
      { x: -1, y: 1 },
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 4 },
    ]);
  });

  it('bounds samples and rejects invalid domains', () => {
    expect(plotLinear(1, 2, { minX: 0, maxX: 1, samples: 999 })).toHaveLength(201);
    expect(() => plotQuadratic({ a: 1, b: 0, c: 0 }, { minX: 1, maxX: 1 })).toThrow();
  });

  it('solves real quadratic and linear roots deterministically', () => {
    const ordinary = solveQuadratic(1, -5, 6).roots;
    expect(ordinary[0]).toBeCloseTo(2, 12);
    expect(ordinary[1]).toBeCloseTo(3, 12);
    const separated = solveQuadratic(1, -1e8, 1).roots;
    expect(separated[0]).toBeCloseTo(1e-8, 14);
    expect(separated[1]).toBeCloseTo(1e8, 6);
    const scaled = solveQuadratic(1e200, -5e200, 6e200).roots;
    expect(scaled[0]).toBeCloseTo(2, 12);
    expect(scaled[1]).toBeCloseTo(3, 12);
    expect(solveQuadratic(1, 2, 1).roots).toEqual([-1]);
    expect(solveQuadratic(0, 2, -8)).toMatchObject({ kind: 'linear', roots: [4] });
    expect(solveQuadratic(1, 0, 1).roots).toEqual([]);
  });

  it('computes a bounded midpoint integral without dynamic evaluation', () => {
    expect(integrateExpression('x^2', 0, 1, 1000).value).toBeCloseTo(1 / 3, 4);
    expect(() => integrateExpression('1/(x-0.05)', 0, 1, 10)).toThrow();
    expect(() => integrateExpression('x', 0, 1, 10_001)).toThrow();
  });
});
