export type AtomCounts = Record<string, number>;

function merge(target: AtomCounts, source: AtomCounts, multiplier = 1): void {
  for (const [element, count] of Object.entries(source)) target[element] = (target[element] ?? 0) + count * multiplier;
}

function readNumber(formula: string, index: number): { value: number; next: number } {
  const match = formula.slice(index).match(/^\d+/);
  return match ? { value: Number(match[0]), next: index + match[0].length } : { value: 1, next: index };
}

/** Counts atoms in a bounded formula, including groups such as Ca(OH)2. */
export function countAtoms(formula: string): AtomCounts {
  if (typeof formula !== 'string' || formula.length === 0 || formula.length > 120) throw new Error('formula length is invalid');
  let index = 0;
  const parseGroup = (closing = false): AtomCounts => {
    const counts: AtomCounts = {};
    while (index < formula.length) {
      if (formula[index] === ')') {
        if (!closing) throw new Error('unexpected closing parenthesis');
        index += 1;
        return counts;
      }
      if (formula[index] === '(') {
        index += 1;
        const nested = parseGroup(true);
        const multiplier = readNumber(formula, index);
        index = multiplier.next;
        merge(counts, nested, multiplier.value);
        continue;
      }
      const element = formula.slice(index).match(/^[A-Z][a-z]?/);
      if (!element) throw new Error(`invalid formula near '${formula.slice(index)}'`);
      index += element[0].length;
      const multiplier = readNumber(formula, index);
      index = multiplier.next;
      counts[element[0]] = (counts[element[0]] ?? 0) + multiplier.value;
    }
    if (closing) throw new Error('unclosed parenthesis');
    return counts;
  };
  return parseGroup();
}

function countSide(side: string): AtomCounts {
  const total: AtomCounts = {};
  for (const term of side.split('+')) {
    const trimmed = term.trim();
    const coefficient = trimmed.match(/^(\d+)\s*/);
    const multiplier = coefficient ? Number(coefficient[1]) : 1;
    const formula = coefficient ? trimmed.slice(coefficient[0].length) : trimmed;
    merge(total, countAtoms(formula), multiplier);
  }
  return total;
}

/** Verifies conservation of every element; it does not claim reaction feasibility. */
export function isBalancedEquation(left: string, right: string): boolean {
  const lhs = countSide(left);
  const rhs = countSide(right);
  const elements = new Set([...Object.keys(lhs), ...Object.keys(rhs)]);
  return [...elements].every((element) => lhs[element] === rhs[element]);
}
