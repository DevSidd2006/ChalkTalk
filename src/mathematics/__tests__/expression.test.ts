import { describe, expect, it } from 'vitest';
import { evaluateExpression, plotExpression, plotExpressionSeries } from '../expression';

describe('safe mathematical expressions', () => {
  it('evaluates bounded arithmetic without dynamic code execution', () => {
    expect(evaluateExpression('2 + 3 * x', { x: 4 })).toBe(14);
    expect(evaluateExpression('sqrt(9) + sin(pi / 2)')).toBeCloseTo(4);
    expect(() => evaluateExpression('process.exit()')).toThrow();
  });

  it('does not connect samples across undefined values', () => {
    const samples = plotExpression('1 / x', { minX: -1, maxX: 1, samples: 5 });
    expect(samples.some((sample) => sample === null)).toBe(true);
  });

  it('splits discontinuous samples into drawable series', () => {
    const series = plotExpressionSeries('1 / x', { minX: -1, maxX: 1, samples: 5 });
    expect(series).toHaveLength(2);
    expect(series.every((points) => points.length >= 2)).toBe(true);
    expect(series.flat().some((point) => point.x === 0)).toBe(false);
  });
});
