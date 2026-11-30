export type MathVariables = Record<string, number>;

type Token = { kind: 'number' | 'name' | 'operator' | 'left' | 'right' | 'comma'; value: string };

const FUNCTIONS: Record<string, (value: number) => number> = {
  abs: Math.abs, cos: Math.cos, exp: Math.exp, log: Math.log, sin: Math.sin, sqrt: Math.sqrt, tan: Math.tan,
};
const PRECEDENCE: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 3, 'u-': 4 };

function tokenize(expression: string): Token[] {
  if (typeof expression !== 'string' || expression.length === 0 || expression.length > 200) throw new Error('expression length is invalid');
  const tokens: Token[] = [];
  let index = 0;
  while (index < expression.length) {
    const char = expression[index];
    if (/\s/.test(char)) { index += 1; continue; }
    const number = expression.slice(index).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i);
    if (number) { tokens.push({ kind: 'number', value: number[0] }); index += number[0].length; continue; }
    const name = expression.slice(index).match(/^[a-zA-Z_]\w*/);
    if (name) { tokens.push({ kind: 'name', value: name[0].toLowerCase() }); index += name[0].length; continue; }
    if ('+-*/^'.includes(char)) tokens.push({ kind: 'operator', value: char });
    else if (char === '(') tokens.push({ kind: 'left', value: char });
    else if (char === ')') tokens.push({ kind: 'right', value: char });
    else if (char === ',') tokens.push({ kind: 'comma', value: char });
    else throw new Error(`unsupported character '${char}'`);
    index += 1;
    if (tokens.length > 100) throw new Error('expression is too complex');
  }
  return tokens;
}

function toRpn(tokens: Token[]): Token[] {
  const output: Token[] = [];
  const operators: Token[] = [];
  let previous: Token | undefined;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind === 'number') output.push(token);
    else if (token.kind === 'name' && FUNCTIONS[token.value] && tokens[index + 1]?.kind === 'left') operators.push(token);
    else if (token.kind === 'name') output.push(token);
    else if (token.kind === 'operator') {
      const unary = token.value === '-' && (!previous || previous.kind === 'operator' || previous.kind === 'left' || previous.kind === 'comma');
      const op = { kind: 'operator' as const, value: unary ? 'u-' : token.value };
      while (operators.length) {
        const top = operators[operators.length - 1];
        if (top.kind !== 'operator') break;
        const leftAssociative = op.value !== '^' && op.value !== 'u-';
        if (PRECEDENCE[top.value] > PRECEDENCE[op.value] || (leftAssociative && PRECEDENCE[top.value] === PRECEDENCE[op.value])) output.push(operators.pop()!);
        else break;
      }
      operators.push(op);
    } else if (token.kind === 'left') operators.push(token);
    else if (token.kind === 'right') {
      while (operators.length && operators[operators.length - 1].kind !== 'left') output.push(operators.pop()!);
      if (!operators.length) throw new Error('unmatched parenthesis');
      operators.pop();
      if (operators[operators.length - 1]?.kind === 'name') output.push(operators.pop()!);
    } else if (token.kind === 'comma') throw new Error('function arguments must be unary');
    previous = token;
  }
  while (operators.length) {
    const operator = operators.pop()!;
    if (operator.kind === 'left') throw new Error('unmatched parenthesis');
    output.push(operator);
  }
  return output;
}

/** Safely evaluates a small arithmetic expression; never executes source code. */
export function evaluateExpression(expression: string, variables: MathVariables = {}): number {
  const stack: number[] = [];
  for (const token of toRpn(tokenize(expression))) {
    if (token.kind === 'number') stack.push(Number(token.value));
    else if (token.kind === 'name') {
      if (FUNCTIONS[token.value]) {
        const value = stack.pop();
        if (value === undefined) throw new Error('missing function operand');
        const result = FUNCTIONS[token.value](value);
        if (!Number.isFinite(result)) throw new Error('function result is not finite');
        stack.push(result);
      } else {
        const value = token.value === 'pi' ? Math.PI : token.value === 'e' ? Math.E : variables[token.value];
        if (value === undefined || !Number.isFinite(value)) throw new Error(`unknown variable '${token.value}'`);
        stack.push(value);
      }
    } else if (token.kind === 'operator') {
      if (token.value === 'u-') {
        const value = stack.pop();
        if (value === undefined) throw new Error('missing unary operand');
        stack.push(-value);
      } else {
        const right = stack.pop();
        const left = stack.pop();
        if (left === undefined || right === undefined) throw new Error('missing operand');
        if (token.value === '/' && right === 0) throw new Error('division by zero');
        const result = token.value === '+' ? left + right : token.value === '-' ? left - right : token.value === '*' ? left * right : token.value === '/' ? left / right : left ** right;
        if (!Number.isFinite(result)) throw new Error('result is not finite');
        stack.push(result);
      }
    }
    if (stack.length > 100) throw new Error('expression stack limit exceeded');
  }
  if (stack.length !== 1 || !Number.isFinite(stack[0])) throw new Error('invalid expression');
  return stack[0];
}

/** Parse and validate an expression once before repeated numerical sampling. */
export function compileExpression(expression: string): (variables?: MathVariables) => number {
  const tokens = toRpn(tokenize(expression));
  return (variables: MathVariables = {}) => {
    const stack: number[] = [];
    for (const token of tokens) {
      if (token.kind === 'number') stack.push(Number(token.value));
      else if (token.kind === 'name') {
        if (FUNCTIONS[token.value]) {
          const value = stack.pop();
          if (value === undefined) throw new Error('missing function operand');
          const result = FUNCTIONS[token.value](value);
          if (!Number.isFinite(result)) throw new Error('function result is not finite');
          stack.push(result);
        } else {
          const value = token.value === 'pi' ? Math.PI : token.value === 'e' ? Math.E : variables[token.value];
          if (value === undefined || !Number.isFinite(value)) throw new Error(`unknown variable '${token.value}'`);
          stack.push(value);
        }
      } else if (token.kind === 'operator') {
        if (token.value === 'u-') {
          const value = stack.pop();
          if (value === undefined) throw new Error('missing unary operand');
          stack.push(-value);
        } else {
          const right = stack.pop();
          const left = stack.pop();
          if (left === undefined || right === undefined) throw new Error('missing operand');
          if (token.value === '/' && right === 0) throw new Error('division by zero');
          const result = token.value === '+' ? left + right : token.value === '-' ? left - right : token.value === '*' ? left * right : token.value === '/' ? left / right : left ** right;
          if (!Number.isFinite(result)) throw new Error('result is not finite');
          stack.push(result);
        }
      }
    }
    if (stack.length !== 1 || !Number.isFinite(stack[0])) throw new Error('invalid expression');
    return stack[0];
  };
}

export interface ExpressionPlotOptions { minX: number; maxX: number; samples?: number; }

/** Samples an expression and leaves undefined points as null to avoid false lines across discontinuities. */
export function plotExpression(expression: string, options: ExpressionPlotOptions): Array<{ x: number; y: number } | null> {
  if (!Number.isFinite(options.minX) || !Number.isFinite(options.maxX) || options.maxX <= options.minX) throw new Error('invalid plot domain');
  const samples = Math.max(2, Math.min(201, Math.floor(options.samples ?? 101)));
  const step = (options.maxX - options.minX) / (samples - 1);
  return Array.from({ length: samples }, (_, index) => {
    const x = options.minX + index * step;
    try { return { x, y: evaluateExpression(expression, { x }) }; } catch { return null; }
  });
}

/** Converts discontinuity-separated samples into independent drawable series. */
export function plotExpressionSeries(expression: string, options: ExpressionPlotOptions): Array<Array<{ x: number; y: number }>> {
  const series: Array<Array<{ x: number; y: number }>> = [];
  let current: Array<{ x: number; y: number }> = [];
  for (const point of plotExpression(expression, options)) {
    if (point === null) {
      if (current.length >= 2) series.push(current);
      current = [];
      continue;
    }
    current.push(point);
  }
  if (current.length >= 2) series.push(current);
  return series;
}
