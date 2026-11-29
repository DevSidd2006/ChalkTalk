import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ChalkboardCanvasProps, TrajectoryPoint, SimulationRun } from '../contracts/chalktalk';
import { roundTo } from '../engine/projectile';

const SHOW_BOARD_LABELS = false;

export function getNiceTickInterval(maxVal: number, targetTicks: number = 5): number {
  if (maxVal <= 0) return 10;
  const roughInterval = maxVal / targetTicks;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughInterval)));
  const normalized = roughInterval / magnitude;

  let niceStep: number;
  if (normalized < 1.5) niceStep = 1;
  else if (normalized < 3) niceStep = 2;
  else if (normalized < 7) niceStep = 5;
  else niceStep = 10;

  return Math.max(1, niceStep * magnitude);
}

/**
 * Interpolates trajectory points for smooth continuous ball motion.
 */
export function getInterpolatedPoint(
  points: TrajectoryPoint[],
  targetT: number
): TrajectoryPoint | null {
  if (!points || points.length === 0) return null;
  if (targetT <= points[0].t) return points[0];
  if (targetT >= points[points.length - 1].t) return points[points.length - 1];

  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    if (targetT >= p1.t && targetT <= p2.t) {
      const dt = p2.t - p1.t;
      if (dt <= 0) return p1;
      const ratio = (targetT - p1.t) / dt;
      return {
        t: targetT,
        x: p1.x + (p2.x - p1.x) * ratio,
        y: p1.y + (p2.y - p1.y) * ratio,
        vx: p1.vx + (p2.vx - p1.vx) * ratio,
        vy: p1.vy + (p2.vy - p1.vy) * ratio,
      };
    }
  }

  return points[points.length - 1];
}

/**
 * Draws arrow head for vectors and axes.
 */
function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number = 6
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = ctx.strokeStyle;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size / 2);
  ctx.lineTo(-size, size / 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export const ChalkboardCanvas: React.FC<ChalkboardCanvasProps> = ({
  baselineRun,
  comparisonRun,
  learningLevel,
  animateTrigger,
  concept,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Canvas size state tracked via ResizeObserver
  const [canvasDimensions, setCanvasDimensions] = useState<{
    width: number;
    height: number;
  }>({ width: 700, height: 380 });

  // Camera zoom coordinates (smooth lerp)
  const currentDomainRef = useRef<{ x: number; y: number }>({ x: 50, y: 15 });
  const animProgressRef = useRef<number>(1);
  const startTimeRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  // Active run for animation
  const activeRun = comparisonRun || baselineRun;

  // 1. ResizeObserver: Measures container width without mutating inline styles
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.floor(rect.width);
      if (w > 0) {
        const h = Math.floor(Math.max(280, rect.height || w * 0.52));
        setCanvasDimensions({ width: w, height: h });
      }
    };

    updateSize();

    const observer = new ResizeObserver(() => {
      updateSize();
    });
    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  // 2. Trigger ball animation
  useEffect(() => {
    if (!activeRun) {
      animProgressRef.current = 1;
      return;
    }

    animProgressRef.current = 0;
    startTimeRef.current = null;
  }, [
    animateTrigger,
    activeRun?.id,
    activeRun?.params.gravity_mps2,
    activeRun?.params.speed_mps,
    activeRun?.params.angle_deg,
  ]);

  // 3. Render frame logic
  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvasDimensions;
    const dpr = window.devicePixelRatio || 1;

    // Synchronize internal pixel buffer if needed
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Draw Chalkboard Background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    // Subtle chalk dust specks
    ctx.fillStyle = 'rgba(255, 255, 255, 0.015)';
    for (let i = 0; i < 15; i++) {
      ctx.fillRect((i * 61) % width, (i * 41) % height, 40, 25);
    }

    // Border chalk frame
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(6, 6, width - 12, height - 12);

    // Keep the board blank until a visual lesson starts.
    if (!baselineRun && !comparisonRun) {
      ctx.restore();
      return;
    }

    // 2. Compute Target Viewport Domain (Zoom Out if ball goes far!)
    const maxDataX = Math.max(
      baselineRun?.range_m ?? 0,
      comparisonRun?.range_m ?? 0,
      40
    );
    const maxDataY = Math.max(
      baselineRun?.max_height_m ?? 0,
      comparisonRun?.max_height_m ?? 0,
      10
    );

    // Add 16% margin on right and 25% on top so trajectory peaks and labels never touch borders
    const targetDomainX = maxDataX * 1.16;
    const targetDomainY = maxDataY * 1.25;

    // Smooth camera zoom lerp towards target domain
    const camera = currentDomainRef.current;
    camera.x += (targetDomainX - camera.x) * 0.12;
    camera.y += (targetDomainY - camera.y) * 0.12;

    if (Math.abs(camera.x - targetDomainX) < 0.05) camera.x = targetDomainX;
    if (Math.abs(camera.y - targetDomainY) < 0.05) camera.y = targetDomainY;

    const domainX = camera.x;
    const domainY = camera.y;

    const paddingLeft = 52;
    const paddingRight = 36;
    const paddingTop = 40;
    const paddingBottom = 42;

    const plotWidth = Math.max(10, width - paddingLeft - paddingRight);
    const plotHeight = Math.max(10, height - paddingTop - paddingBottom);

    const toCanvasX = (x: number) => paddingLeft + (x / domainX) * plotWidth;
    const toCanvasY = (y: number) => height - paddingBottom - (y / domainY) * plotHeight;

    const originX = toCanvasX(0);
    const originY = toCanvasY(0);

    // 3. Adaptive Chalk Grid Lines
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.09)';
    ctx.lineWidth = 1;

    // Y ticks (height)
    const yTickStep = getNiceTickInterval(domainY, 4);
    for (let yVal = yTickStep; yVal <= domainY; yVal += yTickStep) {
      const cy = toCanvasY(yVal);
      if (cy >= paddingTop - 5 && cy <= originY) {
        ctx.beginPath();
        ctx.setLineDash([4, 4]);
        ctx.moveTo(paddingLeft, cy);
        ctx.lineTo(width - paddingRight, cy);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.font = '11px monospace';
        ctx.textAlign = 'right';
        if (SHOW_BOARD_LABELS) ctx.fillText(`${yVal}m`, paddingLeft - 8, cy + 3);
      }
    }

    // X ticks (distance)
    const xTickStep = getNiceTickInterval(domainX, 5);
    for (let xVal = xTickStep; xVal <= domainX; xVal += xTickStep) {
      const cx = toCanvasX(xVal);
      if (cx <= width - paddingRight) {
        ctx.beginPath();
        ctx.setLineDash([4, 4]);
        ctx.moveTo(cx, paddingTop);
        ctx.lineTo(cx, originY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.font = '11px monospace';
        ctx.textAlign = 'center';
        if (SHOW_BOARD_LABELS) ctx.fillText(`${xVal}m`, cx, originY + 16);
      }
    }

    // Solid X & Y Chalk Axes
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    // Y-axis
    ctx.moveTo(originX, paddingTop - 10);
    ctx.lineTo(originX, originY);
    // X-axis (ground)
    ctx.lineTo(width - paddingRight + 10, originY);
    ctx.stroke();

    // Axis Arrows
    drawArrowHead(ctx, originX, paddingTop - 10, -Math.PI / 2);
    drawArrowHead(ctx, width - paddingRight + 10, originY, 0);

    // Axis Labels
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.font = '12px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    if (SHOW_BOARD_LABELS) ctx.fillText(
      learningLevel === '4_7' ? 'Height / Uunchai' : 'Height (m)',
      originX - 10,
      paddingTop - 2
    );

    ctx.textAlign = 'right';
    if (SHOW_BOARD_LABELS) ctx.fillText(
      learningLevel === '4_7' ? 'Distance / Doori →' : 'Range X (m) →',
      width - paddingRight,
      originY + 32
    );

    const toRgba = (hex: string, alpha: number) => {
      const cleaned = hex.replace('#', '');
      const r = parseInt(cleaned.slice(0, 2), 16);
      const g = parseInt(cleaned.slice(2, 4), 16);
      const b = parseInt(cleaned.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };

    // Trajectory curve renderer
    const drawTrajectoryCurve = (
      run: SimulationRun,
      color: string,
      isComparison: boolean,
      drawUpToT?: number
    ) => {
      if (!run.points || run.points.length === 0) return;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = isComparison ? 3 : 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      let first = true;
      for (const pt of run.points) {
        if (drawUpToT !== undefined && pt.t > drawUpToT) break;
        const cx = toCanvasX(pt.x);
        const cy = toCanvasY(pt.y);
        if (first) {
          ctx.moveTo(cx, cy);
          first = false;
        } else {
          ctx.lineTo(cx, cy);
        }
      }
      ctx.stroke();

      // Peak highlight (H_max)
      const peakX = toCanvasX(run.range_m / 2);
      const peakY = toCanvasY(run.max_height_m);

      // Vertical dashed drop-line from peak
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = toRgba(color, 0.5);
      ctx.beginPath();
      ctx.moveTo(peakX, peakY);
      ctx.lineTo(peakX, originY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Peak dot
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(peakX, peakY, 4, 0, Math.PI * 2);
      ctx.fill();

      // Landing marker
      const landX = toCanvasX(run.range_m);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(landX, originY, 4, 0, Math.PI * 2);
      ctx.fill();

      // Peak & Range Text Callouts
      ctx.font = '11px "Segoe UI", monospace';
      ctx.textAlign = 'center';
      if (learningLevel === '8_12') {
        if (SHOW_BOARD_LABELS) ctx.fillText(`H=${roundTo(run.max_height_m, 1)}m`, peakX, peakY - 8);
        if (SHOW_BOARD_LABELS) ctx.fillText(`R=${roundTo(run.range_m, 1)}m`, landX, originY + 16);
      } else {
        if (isComparison && baselineRun) {
          const hDiff = run.max_height_m - baselineRun.max_height_m;
          const rDiff = run.range_m - baselineRun.range_m;
          if (SHOW_BOARD_LABELS) ctx.fillText(Math.abs(hDiff) < 0.05 ? 'Same' : hDiff > 0 ? 'Higher!' : 'Lower!', peakX, peakY - 8);
          if (SHOW_BOARD_LABELS) ctx.fillText(Math.abs(rDiff) < 0.05 ? 'Same' : rDiff > 0 ? 'Farther!' : 'Closer!', landX, originY + 16);
        } else {
          if (SHOW_BOARD_LABELS) ctx.fillText('Peak', peakX, peakY - 8);
          if (SHOW_BOARD_LABELS) ctx.fillText('Landing', landX, originY + 16);
        }
      }

      ctx.restore();
    };

    // 4. Draw Baseline Trajectory (Muted Blue)
    if (baselineRun) {
      const isBaselineAnimating = !comparisonRun;
      const drawUpTo = isBaselineAnimating
        ? animProgressRef.current * baselineRun.flight_time_s
        : undefined;

      drawTrajectoryCurve(baselineRun, '#60a5fa', false, drawUpTo);
    }

    // 5. Draw Comparison Trajectory (Amber)
    if (comparisonRun) {
      const drawUpTo = animProgressRef.current * comparisonRun.flight_time_s;
      drawTrajectoryCurve(comparisonRun, '#fbbf24', true, drawUpTo);
    }

    // 6. Draw Animated Ball & Velocity Vector
    if (activeRun && animProgressRef.current < 1.02) {
      const currentT = animProgressRef.current * activeRun.flight_time_s;
      const currentPt = getInterpolatedPoint(activeRun.points, currentT);

      if (currentPt) {
        const ballX = toCanvasX(currentPt.x);
        const ballY = toCanvasY(currentPt.y);
        const ballColor = comparisonRun ? '#fbbf24' : '#60a5fa';

        // Outer glow
        ctx.fillStyle = toRgba(ballColor, 0.35);
        ctx.beginPath();
        ctx.arc(ballX, ballY, 9, 0, Math.PI * 2);
        ctx.fill();

        // Inner solid ball
    ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(ballX, ballY, 5, 0, Math.PI * 2);
        ctx.fill();

        // Velocity vector arrow
        const vScale = 1.2;
        const arrowEndX = ballX + currentPt.vx * vScale;
        const arrowEndY = ballY - currentPt.vy * vScale;

        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(ballX, ballY);
        ctx.lineTo(arrowEndX, arrowEndY);
        ctx.stroke();

        const vAngle = Math.atan2(-currentPt.vy, currentPt.vx);
        drawArrowHead(ctx, arrowEndX, arrowEndY, vAngle, 5);

        // Instantaneous speed readout for 8-12
        if (learningLevel === '8_12') {
          const speed = Math.sqrt(
            currentPt.vx * currentPt.vx + currentPt.vy * currentPt.vy
          );
          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.font = '10px monospace';
          ctx.textAlign = 'left';
          if (SHOW_BOARD_LABELS) ctx.fillText(`v=${roundTo(speed, 1)} m/s`, ballX + 10, ballY - 10);
        }
      }
    }

    // 7. Dynamic Canvas Overlay Legend (Upper Right Corner)
    const legendX = width - paddingRight - 150;
    const legendY = paddingTop;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(legendX - 10, legendY - 10, 150, comparisonRun ? 68 : 42, 6);
    ctx.fill();
    ctx.stroke();

    if (baselineRun) {
      ctx.fillStyle = '#60a5fa';
      ctx.beginPath();
      ctx.arc(legendX, legendY + 5, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      if (SHOW_BOARD_LABELS) ctx.fillText(
        comparisonRun
          ? `Original (g=${roundTo(baselineRun.params.gravity_mps2, 1)})`
          : `Original: ${baselineRun.params.speed_mps}m/s, ${baselineRun.params.angle_deg}°`,
        legendX + 10,
        legendY + 8
      );
    }

    if (comparisonRun) {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(legendX, legendY + 28, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      const modLabel =
        baselineRun && comparisonRun.params.gravity_mps2 !== baselineRun.params.gravity_mps2
          ? `Modified (g=${roundTo(comparisonRun.params.gravity_mps2, 1)})`
          : baselineRun && comparisonRun.params.speed_mps !== baselineRun.params.speed_mps
            ? `Modified (${roundTo(comparisonRun.params.speed_mps, 1)}m/s)`
            : `Modified (${roundTo(comparisonRun.params.angle_deg, 1)}°)`;
      if (SHOW_BOARD_LABELS) ctx.fillText(
        modLabel,
        legendX + 10,
        legendY + 31
      );
    }

    ctx.restore();
  }, [canvasDimensions, baselineRun, comparisonRun, learningLevel, activeRun, concept]);

  // 4. Main Animation & Render Loop
  useEffect(() => {
    let isRunning = true;

    const loop = (timestamp: number) => {
      if (!isRunning) return;

      // Update ball animation progress
      if (activeRun && animProgressRef.current < 1) {
        if (!startTimeRef.current) startTimeRef.current = timestamp;
        const durationMs = Math.min(
          Math.max(activeRun.flight_time_s * 700, 1500),
          4000
        );
        const elapsed = timestamp - startTimeRef.current;
        animProgressRef.current = Math.min(elapsed / durationMs, 1);
      }

      // Check if camera zoom is still transitioning
      const targetMaxX = Math.max(
        baselineRun?.range_m ?? 0,
        comparisonRun?.range_m ?? 0,
        40
      );
      const targetMaxY = Math.max(
        baselineRun?.max_height_m ?? 0,
        comparisonRun?.max_height_m ?? 0,
        10
      );
      const targetDomainX = targetMaxX * 1.16;
      const targetDomainY = targetMaxY * 1.25;

      const camera = currentDomainRef.current;
      const cameraMoving =
        Math.abs(camera.x - targetDomainX) > 0.1 ||
        Math.abs(camera.y - targetDomainY) > 0.1;

      renderFrame();

      // Keep running if animation or camera lerp is in flight
      if (animProgressRef.current < 1 || cameraMoving) {
        rafRef.current = requestAnimationFrame(loop);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      isRunning = false;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [activeRun, animateTrigger, baselineRun, comparisonRun, renderFrame]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        maxWidth: '100%',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: '8px',
        overflow: 'hidden',
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.4)',
        border: '3px solid #334155',
        backgroundColor: '#ffffff',
        position: 'relative',
        boxSizing: 'border-box',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          display: 'block',
          width: '100%',
          maxWidth: '100%',
          touchAction: 'none',
          boxSizing: 'border-box',
        }}
        title="ChalkTalk Trajectory Simulation Canvas"
      />
    </div>
  );
};
