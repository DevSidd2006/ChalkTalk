import { describe, expect, it } from 'vitest';
import { formatEquationForDisplay } from '../equationDisplay';

describe('formatEquationForDisplay', () => {
  it('renders common educational notation as readable Unicode', () => {
    expect(formatEquationForDisplay('a^2+b^2=c^2')).toBe('a²+b²=c²');
    expect(formatEquationForDisplay('\\sqrt{x^2+y^2}')).toBe('√(x²+y²)');
    expect(formatEquationForDisplay('\\frac{1}{2} \\pi r^2')).toBe('(1)/(2) π r²');
  });

  it('bounds and strips unsupported markup without emitting HTML', () => {
    const result = formatEquationForDisplay('x_{i} \\leq y \\text{safe}');
    expect(result).toContain('xᵢ ≤ y');
    expect(result).not.toContain('<');
    expect(formatEquationForDisplay('x'.repeat(600)).length).toBe(500);
  });
});
