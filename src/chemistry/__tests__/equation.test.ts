import { describe, expect, it } from 'vitest';
import { countAtoms, isBalancedEquation } from '../equation';

describe('deterministic chemistry checks', () => {
  it('counts atoms in formulas and groups', () => {
    expect(countAtoms('H2O')).toEqual({ H: 2, O: 1 });
    expect(countAtoms('Ca(OH)2')).toEqual({ Ca: 1, O: 2, H: 2 });
  });

  it('checks conservation without pretending to balance equations', () => {
    expect(isBalancedEquation('2H2 + O2', '2H2O')).toBe(true);
    expect(isBalancedEquation('H2 + O2', 'H2O')).toBe(false);
  });
});
