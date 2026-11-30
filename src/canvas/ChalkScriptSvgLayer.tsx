import { useEffect, useRef, useState } from 'react';
import type {
  ChalkScriptAction,
  ChalkScriptSegment,
  Point2D,
  PrimitiveObject,
} from '../contracts/chalkScript';
import { validateChalkScriptAction } from '../contracts/chalkScript';
import { SceneGraph } from '../scene/sceneGraph';
import { formatEquationForDisplay } from '../mathematics/equationDisplay';
import { SegmentPlaybackCursor } from './segmentQueue';
import { canApplySegment } from '../scene/segmentValidation';

interface ChalkScriptSvgLayerProps {
  segments: ChalkScriptSegment[];
  active: boolean;
  onComplete?: () => void;
}

const DEFAULT_STROKE = '#fbbf24';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pointsOf(object: PrimitiveObject): Point2D[] {
  const geometry = object.geometry ?? {};
  const raw = geometry.points ?? geometry.vertices ?? geometry.path;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((point): Point2D[] => {
    if (Array.isArray(point) && point.length >= 2 && typeof point[0] === 'number' && typeof point[1] === 'number') {
      return [{ x: point[0], y: point[1] }];
    }
    if (point && typeof point === 'object') {
      const p = point as { x?: unknown; y?: unknown };
      if (typeof p.x === 'number' && typeof p.y === 'number') return [{ x: p.x, y: p.y }];
    }
    return [];
  });
}

function numberField(object: PrimitiveObject, key: string, fallback: number): number {
  const value = object.geometry?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function strokeFor(object: PrimitiveObject): string {
  return object.style?.stroke ?? object.style?.fill ?? DEFAULT_STROKE;
}

function fillFor(object: PrimitiveObject): string {
  const fill = object.style?.fill;
  return !fill || fill === 'none' ? 'none' : fill === 'semi' ? strokeFor(object) : fill;
}

function opacityFor(object: PrimitiveObject): number {
  return object.style?.visible === false ? 0 : object.style?.opacity ?? 1;
}

function pathLength(points: Point2D[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
  }
  return Math.max(1, total);
}

function pointAlongPath(points: Point2D[], progress: number): Point2D {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y));
  const total = lengths.reduce((sum, value) => sum + value, 0);
  let distance = Math.max(0, Math.min(1, progress)) * total;
  for (let index = 0; index < lengths.length; index += 1) {
    const segment = lengths[index];
    if (distance <= segment || segment === 0) {
      const ratio = segment === 0 ? 0 : distance / segment;
      return {
        x: points[index].x + (points[index + 1].x - points[index].x) * ratio,
        y: points[index].y + (points[index + 1].y - points[index].y) * ratio,
      };
    }
    distance -= segment;
  }
  return points[points.length - 1];
}

function objectTransform(object: PrimitiveObject): string | undefined {
  const rotation = object.transform?.rotation ?? 0;
  const scale = object.transform?.scale ?? 1;
  if (!rotation && scale === 1) return undefined;
  const x = object.position?.x ?? 0;
  const y = object.position?.y ?? 0;
  return `translate(${x} ${y}) rotate(${rotation}) scale(${scale}) translate(${-x} ${-y})`;
}

function renderObject(object: PrimitiveObject): React.ReactNode {
  const key = object.id;
  const stroke = strokeFor(object);
  const fill = fillFor(object);
  const opacity = opacityFor(object);
  const strokeWidth = object.style?.strokeWidth ?? 3;
  const position = object.position ?? { x: 0, y: 0 };
  const transform = objectTransform(object);
  const points = pointsOf(object);
  const progress = object.style?.pathProgress;
  const revealLength = pathLength(points);
  const reveal = progress !== undefined && progress < 1
    ? { strokeDasharray: `${revealLength} ${revealLength}`, strokeDashoffset: revealLength * (1 - progress) }
    : {};
  const common = { key, opacity, stroke, strokeWidth, transform, ...reveal };
  const pointString = points.map((point) => `${point.x},${point.y}`).join(' ');

  switch (object.kind) {
    case 'point':
    case 'particle':
      return <circle {...common} cx={position.x} cy={position.y} r={numberField(object, 'radius', 7)} fill={fill === 'none' ? stroke : fill} />;
    case 'circle':
      return <circle {...common} cx={position.x} cy={position.y} r={numberField(object, 'radius', 30)} fill={fill} />;
    case 'ellipse':
      return <ellipse {...common} cx={position.x} cy={position.y} rx={object.size?.width ? object.size.width / 2 : 40} ry={object.size?.height ? object.size.height / 2 : 25} fill={fill} />;
    case 'rectangle':
    case 'region':
      return <rect {...common} x={position.x} y={position.y} width={object.size?.width ?? numberField(object, 'width', 100)} height={object.size?.height ?? numberField(object, 'height', 60)} fill={fill} rx={6} />;
    case 'line':
      return points.length >= 2 ? <line {...common} x1={points[0].x} y1={points[0].y} x2={points[1].x} y2={points[1].y} fill="none" /> : null;
    case 'arrow':
    case 'vector':
      return points.length >= 2 ? <line {...common} x1={points[0].x} y1={points[0].y} x2={points[1].x} y2={points[1].y} markerEnd="url(#chalk-arrow)" fill="none" /> : null;
    case 'polygon':
      return <polygon {...common} points={pointString} fill={fill} />;
    case 'polyline':
    case 'freeform':
    case 'dashed':
    case 'bezier':
    case 'brace':
      return <polyline {...common} points={pointString} fill="none" strokeDasharray={object.kind === 'dashed' ? '10 8' : undefined} />;
    case 'arc': {
      const radius = numberField(object, 'radius', 0);
      const start = object.geometry.startAngle;
      const end = object.geometry.endAngle;
      if (radius <= 0 || typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end)) {
        return points.length >= 2 ? <polyline {...common} points={pointString} fill="none" /> : null;
      }
      const radians = Math.PI / 180;
      const from = { x: position.x + radius * Math.cos(start * radians), y: position.y + radius * Math.sin(start * radians) };
      const delta = Math.max(-359.99, Math.min(359.99, end - start));
      const to = { x: position.x + radius * Math.cos((start + delta) * radians), y: position.y + radius * Math.sin((start + delta) * radians) };
      const path = `M ${from.x} ${from.y} A ${radius} ${radius} 0 ${Math.abs(delta) > 180 ? 1 : 0} ${delta >= 0 ? 1 : 0} ${to.x} ${to.y}`;
      const length = Math.max(1, radius * Math.abs(delta) * radians);
      const arcReveal = progress !== undefined && progress < 1
        ? { strokeDasharray: `${length} ${length}`, strokeDashoffset: length * (1 - progress) }
        : {};
      return <path {...common} {...arcReveal} d={path} fill="none" />;
    }
    case 'text':
    case 'equation': {
      const rawText = typeof object.geometry.text === 'string' ? object.geometry.text : typeof object.geometry.latex === 'string' ? object.geometry.latex : object.label ?? '';
      const text = object.kind === 'equation' ? formatEquationForDisplay(rawText) : rawText;
      return <text {...common} x={position.x} y={position.y} fill={stroke} stroke="none" fontSize={numberField(object, 'fontSize', 24)} fontFamily="system-ui, sans-serif" fontWeight={700}>{text}</text>;
    }
    case 'graph': {
      const series = Array.isArray(object.geometry.series) ? object.geometry.series as Array<{ points?: Point2D[] }> : [];
      return <g key={key} opacity={opacity}>{series.map((item, index) => {
        const graphPoints = item.points ?? [];
        return <polyline key={`${key}-${index}`} points={graphPoints.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke={index === 0 ? '#60a5fa' : '#fbbf24'} strokeWidth={strokeWidth} />;
      })}</g>;
    }
    case 'axes':
      return <g key={key} opacity={opacity}><line x1={position.x} y1={position.y} x2={position.x + 700} y2={position.y} stroke={stroke} strokeWidth={strokeWidth} /><line x1={position.x} y1={position.y} x2={position.x} y2={position.y - 500} stroke={stroke} strokeWidth={strokeWidth} /></g>;
    case 'grid':
      return <g key={key} opacity={opacity}><line x1={position.x} y1={position.y} x2={position.x + 700} y2={position.y} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray="4 8" /><line x1={position.x} y1={position.y} x2={position.x} y2={position.y - 500} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray="4 8" /></g>;
    case 'angle':
      return points.length >= 2 ? <polyline {...common} points={pointString} fill="none" /> : null;
    case 'table':
    case 'matrix': {
      const rawRows = object.geometry.rows ?? object.geometry.values;
      const rows = Array.isArray(rawRows) ? rawRows : [];
      return <g key={key} opacity={opacity}>{rows.map((row, rowIndex) => {
        const cells = Array.isArray(row) ? row : [row];
        return cells.map((cell, columnIndex) => (
          <text key={`${key}-${rowIndex}-${columnIndex}`} x={position.x + columnIndex * 110} y={position.y + rowIndex * 34} fill={stroke} fontSize={numberField(object, 'fontSize', 22)} fontFamily="system-ui, sans-serif">{String(cell)}</text>
        ));
      })}</g>;
    }
    case 'group':
      return null;
    default:
      return null;
  }
}

export function ChalkScriptSvgLayer({ segments, active, onComplete }: ChalkScriptSvgLayerProps) {
  const graphRef = useRef(new SceneGraph());
  const generationRef = useRef(0);
  const cursorRef = useRef(new SegmentPlaybackCursor());
  const [objects, setObjects] = useState<PrimitiveObject[]>([]);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    if (!active || segments.length === 0) {
      if (!active) {
        generationRef.current += 1;
        graphRef.current = new SceneGraph();
        cursorRef.current.reset();
        setObjects([]);
      }
      return;
    }
    const isAppendOnly = cursorRef.current.reconcile(segments);
    if (!isAppendOnly) {
      graphRef.current = new SceneGraph();
    }
    const generation = ++generationRef.current;
    const graph = graphRef.current;
    const tracedIds = new Set(segments.flatMap((segment) => segment.actions.flatMap((action) =>
      action.type === 'object.trace' || action.type === 'path.draw' ? [action.target] : []
    )));
    setObjects(graph.all());

    const run = async (action: ChalkScriptAction): Promise<void> => {
      if (generation !== generationRef.current) return;
      const validation = validateChalkScriptAction(action);
      if (!validation.valid) return;
      if (action.type === 'animation.wait') {
        await sleep(reducedMotion ? 0 : Math.max(0, Math.min(8000, action.durationMs)));
        return;
      }
      if (action.type === 'animation.sequence') {
        for (const nested of action.actions) await run(nested);
        return;
      }
      if (action.type === 'animation.parallel') {
        await Promise.all(action.actions.map((nested) => run(nested)));
        return;
      }
      if (action.type === 'object.trace' || action.type === 'path.draw') {
        const durationMs = Math.max(0, Math.min(8000, action.durationMs));
        const steps = reducedMotion ? 1 : Math.max(1, Math.min(24, Math.ceil(durationMs / 50)));
        for (let step = 1; step <= steps; step += 1) {
          if (generation !== generationRef.current) return;
          const result = graph.applyBatch([{
            type: 'object.update',
            target: action.target,
            patches: { style: { pathProgress: step / steps } },
          }], graph.getRevision());
          if (!result.accepted) return;
          setObjects(graph.all());
          if (step < steps && durationMs > 0) await sleep(reducedMotion ? 0 : durationMs / steps);
        }
        return;
      }
      if (action.type === 'object.followPath') {
        const target = graph.get(action.target);
        const path = graph.get(action.pathId);
        const points = path ? pointsOf(path) : [];
        if (!target || points.length < 2) return;
        const durationMs = Math.max(0, Math.min(8000, action.durationMs));
        const steps = reducedMotion ? 1 : Math.max(1, Math.min(24, Math.ceil(durationMs / 50)));
        for (let step = 1; step <= steps; step += 1) {
          if (generation !== generationRef.current) return;
          const result = graph.applyBatch([{
            type: 'object.move',
            target: action.target,
            to: pointAlongPath(points, step / steps),
          }], graph.getRevision());
          if (!result.accepted) return;
          setObjects(graph.all());
          if (step < steps && durationMs > 0) await sleep(reducedMotion ? 0 : durationMs / steps);
        }
        return;
      }
      if (action.type === 'tutor.speak' || action.type === 'tutor.ask' || action.type.startsWith('camera.') || action.type.startsWith('interaction.') || action.type.startsWith('simulation.') || action.type === 'board.snapshot') return;
      const sceneAction = action.type === 'object.create' && tracedIds.has(action.object.id)
        ? { ...action, object: { ...action.object, style: { ...action.object.style, pathProgress: 0 } } }
        : action;
      const result = graph.applyBatch([sceneAction], graph.getRevision());
      if (!result.accepted) return;
      setObjects(graph.all());
      const timing = 'timing' in action ? action.timing : undefined;
      if (timing?.durationMs) await sleep(reducedMotion ? 0 : Math.max(0, Math.min(8000, timing.durationMs)));
    };

    void (async () => {
      const start = cursorRef.current.position();
      for (let segmentIndex = start.segmentIndex; segmentIndex < segments.length; segmentIndex += 1) {
        const segment = segments[segmentIndex];
        if (cursorRef.current.beginSegment(segmentIndex) && !canApplySegment(graph, segment.actions)) {
          cursorRef.current.completeSegment(segmentIndex);
          continue;
        }
        const firstAction = segmentIndex === start.segmentIndex ? start.actionIndex : 0;
        for (let actionIndex = firstAction; actionIndex < segment.actions.length; actionIndex += 1) {
          await run(segment.actions[actionIndex]);
          if (generation !== generationRef.current) return;
          cursorRef.current.completeAction(actionIndex);
        }
        if (generation !== generationRef.current) return;
        cursorRef.current.completeSegment(segmentIndex);
      }
      if (generation === generationRef.current) onComplete?.();
    })();

    return () => { generationRef.current += 1; };
  }, [active, onComplete, reducedMotion, segments]);

  if (!active || segments.length === 0) return null;
  return (
    <svg className="drawing-overlay" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="Generated lesson diagram">
      <defs>
        <marker id="chalk-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 Z" fill={DEFAULT_STROKE} /></marker>
      </defs>
      {objects.map(renderObject)}
    </svg>
  );
}
