import React, { useEffect, useRef, useState } from 'react';
import { ChalkboardCanvasProps, TrajectoryPoint, SimulationRun } from '../contracts/chalktalk';
import { roundTo } from '../engine/projectile';

export const ChalkboardCanvas: React.FC<ChalkboardCanvasProps> = ({
  baselineRun,
  comparisonRun,
  learningLevel,
  animateTrigger,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Animation state
  const [animProgress, setAnimProgress] = useState<number>(1); // 0 to 1
  const animRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);

  // Determine active run for animation
  const activeRun = comparisonRun || baselineRun;

  // Trigger animation whenever animateTrigger or activeRun changes
  useEffect(() => {
    if (!activeRun) {
      setAnimProgress(1);
      return;
    }

    setAnimProgress(0);
    startTimeRef.current = null;

    const durationMs = Math.min(Math.max(activeRun.flight_time_s * 700, 1500), 4000);

    const step = (timestamp: number) => {
      if (!startTimeRef.current) startTimeRef.current = timestamp;
      const elapsed = timestamp - startTimeRef.current;
      const progress = Math.min(elapsed / durationMs, 1);

      setAnimProgress(progress);

      if (progress < 1) {
        animRef.current = requestAnimationFrame(step);
      }
    };

    animRef.current = requestAnimationFrame(step);

    return () => {
      if (animRef.current) {
        cancelAnimationFrame(animRef.current);
      }
    };
  }, [animateTrigger, activeRun?.id, activeRun?.params.gravity_mps2, activeRun?.params.speed_mps, activeRun?.params.angle_deg]);

  // Main canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Handle high-DPI displays
    const dpr = window.devicePixelRatio || 1;
    const rect = container.getBoundingClientRect();
    const width = rect.width || 600;
    const height = Math.min(Math.max(width * 0.56, 320), 520);

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Draw Chalkboard Background
    ctx.fillStyle = '#16241d'; // deep slate blackboard green
    ctx.fillRect(0, 0, width, height);

    // Chalk dust & subtle texture
    ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
    for (let i = 0; i < 20; i++) {
      ctx.fillRect((i * 47) % width, (i * 31) % height, 60, 40);
    }

    // Border chalk frame
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, width - 16, height - 16);

    // If no simulation yet, draw empty blackboard state
    if (!baselineRun && !comparisonRun) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.font = '16px "Comic Sans MS", "Chalkboard SE", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        'Tap the microphone or say: "Ball ko 45 degree par throw karke trajectory dikhao"',
        width / 2,
        height / 2
      );
      ctx.restore();
      return;
    }

    // 2. Compute Viewport Coordinates & Scale
    const maxDataX = Math.max(
      baselineRun?.range_m ?? 0,
      comparisonRun?.range_m ?? 0,
      45
    );
    const maxDataY = Math.max(
      baselineRun?.max_height_m ?? 0,
      comparisonRun?.max_height_m ?? 0,
      12
    );

    const paddingLeft = 55;
    const paddingRight = 45;
    const paddingTop = 45;
    const paddingBottom = 45;

    const plotWidth = width - paddingLeft - paddingRight;
    const plotHeight = height - paddingTop - paddingBottom;

    // Add 15% headroom above max height and 10% right margin
    const domainX = maxDataX * 1.12;
    const domainY = maxDataY * 1.25;

    const toCanvasX = (x: number) => paddingLeft + (x / domainX) * plotWidth;
    const toCanvasY = (y: number) => height - paddingBottom - (y / domainY) * plotHeight;

    const originX = toCanvasX(0);
    const originY = toCanvasY(0);

    // 3. Draw Grid Lines & Chalk Axes
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;

    // Horizontal grid lines
    const yTickCount = 4;
    for (let i = 1; i <= yTickCount; i++) {
      const yVal = (domainY / yTickCount) * i;
      const cy = toCanvasY(yVal);
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.moveTo(paddingLeft, cy);
      ctx.lineTo(width - paddingRight, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.font = '11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${roundTo(yVal, 0)}m`, paddingLeft - 8, cy + 3);
    }

    // Vertical grid lines
    const xTickCount = 5;
    for (let i = 1; i <= xTickCount; i++) {
      const xVal = (domainX / xTickCount) * i;
      const cx = toCanvasX(xVal);
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.moveTo(cx, paddingTop);
      ctx.lineTo(cx, height - paddingBottom);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.font = '11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${roundTo(xVal, 0)}m`, cx, height - paddingBottom + 16);
    }

    // Solid X & Y Axes
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    // Y-axis
    ctx.moveTo(originX, paddingTop - 10);
    ctx.lineTo(originX, originY);
    // X-axis (ground)
    ctx.lineTo(width - paddingRight + 15, originY);
    ctx.stroke();

    // Axis Arrows
    drawArrowHead(ctx, originX, paddingTop - 10, -Math.PI / 2);
    drawArrowHead(ctx, width - paddingRight + 15, originY, 0);

    // Axis Labels
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.font = '12px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(learningLevel === '4_7' ? 'Height / Uunchai' : 'Height (m)', originX - 10, paddingTop - 2);

    ctx.textAlign = 'left';
    ctx.fillText(
      learningLevel === '4_7' ? 'Distance / Doori →' : 'Range X (m) →',
      width - paddingRight - 40,
      originY + 30
    );

    // Helper to draw a trajectory curve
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
      ctx.strokeStyle = color.replace('1)', '0.5)').replace(')', ', 0.5)');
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
        // Numeric callout
        ctx.fillText(`H=${roundTo(run.max_height_m, 1)}m`, peakX, peakY - 8);
        ctx.fillText(`R=${roundTo(run.range_m, 1)}m`, landX, originY + 16);
      } else {
        // Qualitative callout
        if (isComparison) {
          ctx.fillText('Higher!', peakX, peakY - 8);
          ctx.fillText('Farther!', landX, originY + 16);
        } else {
          ctx.fillText('Peak', peakX, peakY - 8);
          ctx.fillText('Landing', landX, originY + 16);
        }
      }

      ctx.restore();
    };

    // 4. Draw Baseline Trajectory (Muted Blue)
    if (baselineRun) {
      const isBaselineAnimating = !comparisonRun;
      const drawUpTo = isBaselineAnimating
        ? animProgress * baselineRun.flight_time_s
        : undefined;

      // Color: #60a5fa (Chalk blue)
      drawTrajectoryCurve(
        baselineRun,
        '#60a5fa',
        false,
        drawUpTo
      );
    }

    // 5. Draw Comparison Trajectory (Amber)
    if (comparisonRun) {
      const drawUpTo = animProgress * comparisonRun.flight_time_s;
      // Color: #fbbf24 (Chalk amber)
      drawTrajectoryCurve(
        comparisonRun,
        '#fbbf24',
        true,
        drawUpTo
      );
    }

    // 6. Draw Animated Ball & Velocity Vector
    if (activeRun && animProgress < 1.02) {
      const currentT = animProgress * activeRun.flight_time_s;
      const currentPt = getInterpolatedPoint(activeRun.points, currentT);

      if (currentPt) {
        const ballX = toCanvasX(currentPt.x);
        const ballY = toCanvasY(currentPt.y);
        const ballColor = comparisonRun ? '#fbbf24' : '#60a5fa';

        // Outer glow
        ctx.fillStyle = ballColor.replace(')', ', 0.35)');
        ctx.beginPath();
        ctx.arc(ballX, ballY, 9, 0, Math.PI * 2);
        ctx.fill();

        // Inner solid ball
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ballX, ballY, 5, 0, Math.PI * 2);
        ctx.fill();

        // Velocity vector arrow
        const vScale = 1.2;
        const arrowEndX = ballX + currentPt.vx * vScale;
        const arrowEndY = ballY - currentPt.vy * vScale;

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(ballX, ballY);
        ctx.lineTo(arrowEndX, arrowEndY);
        ctx.stroke();

        const vAngle = Math.atan2(-currentPt.vy, currentPt.vx);
        drawArrowHead(ctx, arrowEndX, arrowEndY, vAngle, 5);

        // Instantaneous speed readout for 8-12
        if (learningLevel === '8_12') {
          const speed = Math.sqrt(currentPt.vx * currentPt.vx + currentPt.vy * currentPt.vy);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.font = '10px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`v=${roundTo(speed, 1)} m/s`, ballX + 10, ballY - 10);
        }
      }
    }

    // 7. Dynamic Canvas Overlay Legend (Upper Right Corner)
    const legendX = width - paddingRight - 150;
    const legendY = paddingTop;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(legendX - 10, legendY - 10, 150, comparisonRun ? 68 : 42, 6);
    ctx.fill();
    ctx.stroke();

    if (baselineRun) {
      // Baseline legend item
      ctx.fillStyle = '#60a5fa';
      ctx.beginPath();
      ctx.arc(legendX, legendY + 5, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        comparisonRun ? 'Original (g=9.8)' : `Original: ${baselineRun.params.speed_mps}m/s, ${baselineRun.params.angle_deg}°`,
        legendX + 10,
        legendY + 8
      );
    }

    if (comparisonRun) {
      // Comparison legend item
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(legendX, legendY + 28, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`Modified (g=${comparisonRun.params.gravity_mps2})`, legendX + 10, legendY + 31);
    }

    ctx.restore();
  }, [baselineRun, comparisonRun, learningLevel, animProgress]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: '8px',
        overflow: 'hidden',
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.4)',
        border: '3px solid #334155',
        backgroundColor: '#16241d',
        position: 'relative',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          display: 'block',
          width: '100%',
          touchAction: 'none',
        }}
        title="ChalkTalk Trajectory Simulation Canvas"
      />
    </div>
  );
};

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
