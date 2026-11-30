export interface GraphPoint {
  x: number;
  y: number;
}

export interface QuadraticFunction {
  a: number;
  b: number;
  c: number;
}

export interface PlotOptions {
  minX: number;
  maxX: number;
  samples?: number;
  maxAbsY?: number;
}

function finite(value: number, name: string): number {
  if (!Number.isFinite(value)) throw new Error(`${name} must be finite`);
  return value;
}

/** Deterministically samples y = ax² + bx + c for ChalkScript graph.plot. */
export function plotQuadratic(fn: QuadraticFunction, options: PlotOptions): GraphPoint[] {
  const a = finite(fn.a, 'a');
  const b = finite(fn.b, 'b');
  const c = finite(fn.c, 'c');
  const minX = finite(options.minX, 'minX');
  const maxX = finite(options.maxX, 'maxX');
  if (maxX <= minX) throw new Error('maxX must be greater than minX');

  const samples = Math.max(2, Math.min(201, Math.floor(options.samples ?? 101)));
  const maxAbsY = Math.max(1, Math.min(1_000_000, options.maxAbsY ?? 1_000));
  const step = (maxX - minX) / (samples - 1);
  return Array.from({ length: samples }, (_, index) => {
    const x = minX + index * step;
    const rawY = a * x * x + b * x + c;
    return { x, y: Math.max(-maxAbsY, Math.min(maxAbsY, rawY)) };
  });
}

export function plotLinear(a: number, b: number, options: PlotOptions): GraphPoint[] {
  return plotQuadratic({ a: 0, b, c: a }, options);
}
