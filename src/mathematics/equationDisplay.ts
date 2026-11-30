/**
 * Converts the small, safe LaTeX subset used by ChalkScript into readable
 * Unicode chalkboard text. This is a display helper, not a symbolic parser.
 */
const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  n: 'ⁿ', i: 'ⁱ',
};

const SUBSCRIPTS: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ',
  m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
};

function scriptText(value: string, table: Record<string, string>): string {
  return [...value].map((char) => table[char] ?? char).join('');
}

function replaceScript(source: string, marker: '^' | '_', table: Record<string, string>): string {
  const group = new RegExp(`\\${marker === '^' ? '^' : '_'}\\{([^{}]{1,24})\\}|\\${marker}([A-Za-z0-9()+=-])`, 'g');
  return source.replace(group, (_match, braced: string | undefined, single: string | undefined) => scriptText(braced ?? single ?? '', table));
}

export function formatEquationForDisplay(input: string): string {
  const bounded = input.slice(0, 500);
  let output = bounded
    .replace(/\\frac\{([^{}]{1,40})\}\{([^{}]{1,40})\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^{}]{1,80})\}/g, '√($1)')
    .replace(/\\(left|right)\b/g, '')
    .replace(/\\(cdot|times)\b/g, '×')
    .replace(/\\(leq|le)\b/g, '≤')
    .replace(/\\(geq|ge)\b/g, '≥')
    .replace(/\\neq\b/g, '≠')
    .replace(/\\(pi|theta|alpha|beta|gamma)\b/g, (_match, name: string) => ({ pi: 'π', theta: 'θ', alpha: 'α', beta: 'β', gamma: 'γ' }[name] ?? name))
    .replace(/\\(sin|cos|tan|log|ln|lim)\b/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\\/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  output = replaceScript(output, '^', SUPERSCRIPTS);
  output = replaceScript(output, '_', SUBSCRIPTS);
  return output;
}
