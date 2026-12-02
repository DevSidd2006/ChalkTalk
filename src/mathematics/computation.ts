import { compileExpression } from './expression.js';

function finite(value: number, name: string): number {
  if (!Number.isFinite(value)) throw new Error(`${name} must be finite`);
  return value;
}

export interface QuadraticRootResult {
  kind: 'quadratic' | 'linear' | 'constant';
  discriminant: number | null;
  roots: number[];
}

/** Deterministically solves ax² + bx + c = 0 for real roots only. */
export function solveQuadratic(a: number, b: number, c: number): QuadraticRootResult {
  finite(a, 'a'); finite(b, 'b'); finite(c, 'c');
  if (a === 0) {
    if (b === 0) return { kind: 'constant', discriminant: null, roots: [] };
    const root = -c / b;
    if (!Number.isFinite(root)) throw new Error('root is not finite');
    return { kind: 'linear', discriminant: null, roots: [root] };
  }
  // Scale coefficients first to avoid overflow in b² and 4ac.
  const scale = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  const scaledA = a / scale;
  const scaledB = b / scale;
  const scaledC = c / scale;
  const discriminant = scaledB * scaledB - 4 * scaledA * scaledC;
  if (!Number.isFinite(discriminant)) throw new Error('discriminant is not finite');
  if (discriminant < 0) return { kind: 'quadratic', discriminant, roots: [] };
  if (discriminant === 0) {
    const repeatedRoot = -scaledB / (2 * scaledA);
    if (!Number.isFinite(repeatedRoot)) throw new Error('root is not finite');
    return { kind: 'quadratic', discriminant, roots: [repeatedRoot] };
  }
  const root = Math.sqrt(discriminant);
  // The q-form avoids cancellation for roots with very different magnitudes.
  const q = -0.5 * (scaledB + (scaledB >= 0 ? root : -root));
  const stableRoot = q / scaledA;
  // Recover the second root by Vieta's product, avoiding cancellation.
  const otherRoot = scaledC / q;
  const roots = [stableRoot, otherRoot].sort((left, right) => left - right);
  if (roots.some((value) => !Number.isFinite(value))) throw new Error('root is not finite');
  return { kind: 'quadratic', discriminant, roots };
}

export interface NumericalIntegrationResult {
  value: number;
  subintervals: number;
  width: number;
}

/** Midpoint Riemann sum for a safe expression such as x^2 or sin(x). */
export function integrateExpression(
  expression: string,
  minX: number,
  maxX: number,
  subintervals = 100
): NumericalIntegrationResult {
  finite(minX, 'minX'); finite(maxX, 'maxX');
  if (maxX <= minX) throw new Error('maxX must be greater than minX');
  if (!Number.isInteger(subintervals) || subintervals < 1 || subintervals > 10_000) throw new Error('subintervals must be an integer from 1 to 10000');
  const width = (maxX - minX) / subintervals;
  if (!Number.isFinite(width) || width <= 0) throw new Error('integration interval is too small or too large');
  const evaluate = compileExpression(expression);
  let value = 0;
  let compensation = 0;
  for (let index = 0; index < subintervals; index += 1) {
    const x = minX + (index + 0.5) * width;
    const contribution = evaluate({ x }) * width;
    if (!Number.isFinite(contribution)) throw new Error('integrand is not finite');
    const adjusted = contribution - compensation;
    const next = value + adjusted;
    compensation = (next - value) - adjusted;
    value = next;
  }
  if (!Number.isFinite(value)) throw new Error('integral is not finite');
  return { value, subintervals, width };
}
