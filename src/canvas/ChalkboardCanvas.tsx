import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ChalkboardCanvasProps,
  TrajectoryPoint,
  SimulationRun,
  PlateSimulationRun,
  TrigSimulationRun,
  AtomSimulationRun,
} from '../contracts/chalktalk';
import { roundTo } from '../engine/projectile';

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
  activeSubject = 'physics',
  baselineRun,
  comparisonRun,
  plateRun,
  trigRun,
  atomRun,
  learningLevel,
  animateTrigger,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [canvasDimensions, setCanvasDimensions] = useState<{
    width: number;
    height: number;
  }>({ width: 700, height: 380 });

  const currentDomainRef = useRef<{ x: number; y: number }>({ x: 50, y: 15 });
  const animProgressRef = useRef<number>(1);
  const startTimeRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  // ResizeObserver for clean responsive sizing
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.floor(rect.width);
      if (w > 0) {
        const h = Math.floor(Math.min(Math.max(w * 0.52, 280), 480));
        setCanvasDimensions({ width: w, height: h });
      }
    };

    updateSize();
    const observer = new ResizeObserver(() => updateSize());
    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  // Trigger animation
  useEffect(() => {
    animProgressRef.current = 0;
    startTimeRef.current = null;
  }, [
    animateTrigger,
    activeSubject,
    baselineRun?.params.speed_mps,
    comparisonRun?.params.gravity_mps2,
    plateRun?.mountain_height_m,
    trigRun?.params.angle_deg,
    atomRun?.protons,
  ]);

  // Main Render Routine
  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvasDimensions;
    const dpr = window.devicePixelRatio || 1;

    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Chalkboard Slate Background
    ctx.fillStyle = '#16241d';
    ctx.fillRect(0, 0, width, height);

    // Chalk dust & texture
    ctx.fillStyle = 'rgba(255, 255, 255, 0.015)';
    for (let i = 0; i < 15; i++) {
      ctx.fillRect((i * 61) % width, (i * 41) % height, 40, 25);
    }

    // Border frame
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(6, 6, width - 12, height - 12);

    // 2. Dispatch to Subject-Specific Renderers
    if (activeSubject === 'geography' && plateRun) {
      drawPlateCollision(ctx, width, height, plateRun, animProgressRef.current, learningLevel);
    } else if (activeSubject === 'mathematics' && trigRun) {
      drawTrigCircle(ctx, width, height, trigRun, animProgressRef.current, learningLevel);
    } else if (activeSubject === 'chemistry' && atomRun) {
      drawBohrAtom(ctx, width, height, atomRun, animProgressRef.current, learningLevel);
    } else {
      // Default: Physics Projectile Motion
      drawProjectileSimulation(
        ctx,
        width,
        height,
        baselineRun,
        comparisonRun,
        currentDomainRef.current,
        animProgressRef.current,
        learningLevel
      );
    }

    ctx.restore();
  }, [canvasDimensions, activeSubject, baselineRun, comparisonRun, plateRun, trigRun, atomRun, learningLevel]);

  // Animation Loop
  useEffect(() => {
    let isRunning = true;

    const loop = (timestamp: number) => {
      if (!isRunning) return;

      if (!startTimeRef.current) startTimeRef.current = timestamp;
      const elapsed = timestamp - startTimeRef.current;
      const durationMs = 2000;
      animProgressRef.current = Math.min(elapsed / durationMs, 1);

      renderFrame();

      // Continuous loop for physics animation or atom orbit, or finish single-shot
      if (animProgressRef.current < 1 || activeSubject === 'chemistry') {
        rafRef.current = requestAnimationFrame(loop);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      isRunning = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [activeSubject, animateTrigger, baselineRun, comparisonRun, plateRun, trigRun, atomRun, renderFrame]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        maxWidth: '100%',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: '8px',
        overflow: 'hidden',
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.4)',
        border: '3px solid #334155',
        backgroundColor: '#16241d',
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
        title="ChalkTalk Interactive Learning Canvas"
      />
    </div>
  );
};

// --------------------------------------------------------------------------
// 1. Physics: Projectile Renderer
// --------------------------------------------------------------------------
function drawProjectileSimulation(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  baselineRun: SimulationRun | null,
  comparisonRun: SimulationRun | null,
  camera: { x: number; y: number },
  animProgress: number,
  learningLevel: string
) {
  if (!baselineRun && !comparisonRun) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.font = '15px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Tap the microphone or say: "Ball ko 45 degree par throw karke trajectory dikhao"', width / 2, height / 2);
    return;
  }

  const maxDataX = Math.max(baselineRun?.range_m ?? 0, comparisonRun?.range_m ?? 0, 40);
  const maxDataY = Math.max(baselineRun?.max_height_m ?? 0, comparisonRun?.max_height_m ?? 0, 10);

  const targetDomainX = maxDataX * 1.16;
  const targetDomainY = maxDataY * 1.25;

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

  // Ticks
  const yTickStep = getNiceTickInterval(domainY, 4);
  for (let yVal = yTickStep; yVal <= domainY; yVal += yTickStep) {
    const cy = toCanvasY(yVal);
    if (cy >= paddingTop - 5 && cy <= originY) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(paddingLeft, cy);
      ctx.lineTo(width - paddingRight, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.font = '11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${yVal}m`, paddingLeft - 8, cy + 3);
    }
  }

  const xTickStep = getNiceTickInterval(domainX, 5);
  for (let xVal = xTickStep; xVal <= domainX; xVal += xTickStep) {
    const cx = toCanvasX(xVal);
    if (cx <= width - paddingRight) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, paddingTop);
      ctx.lineTo(cx, originY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.font = '11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${xVal}m`, cx, originY + 16);
    }
  }

  // Axes
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(originX, paddingTop - 10);
  ctx.lineTo(originX, originY);
  ctx.lineTo(width - paddingRight + 10, originY);
  ctx.stroke();

  drawArrowHead(ctx, originX, paddingTop - 10, -Math.PI / 2);
  drawArrowHead(ctx, width - paddingRight + 10, originY, 0);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.font = '12px "Segoe UI", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(learningLevel === '4_7' ? 'Height / Uunchai' : 'Height (m)', originX - 10, paddingTop - 2);

  ctx.textAlign = 'right';
  ctx.fillText(learningLevel === '4_7' ? 'Distance / Doori →' : 'Range X (m) →', width - paddingRight, originY + 32);

  const drawCurve = (run: SimulationRun, color: string, isComp: boolean, drawT?: number) => {
    if (!run.points || run.points.length === 0) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = isComp ? 3 : 2.5;
    ctx.beginPath();
    let first = true;
    for (const pt of run.points) {
      if (drawT !== undefined && pt.t > drawT) break;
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

    const peakX = toCanvasX(run.range_m / 2);
    const peakY = toCanvasY(run.max_height_m);
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = color.replace(')', ', 0.5)');
    ctx.beginPath();
    ctx.moveTo(peakX, peakY);
    ctx.lineTo(peakX, originY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(peakX, peakY, 4, 0, Math.PI * 2);
    ctx.fill();

    const landX = toCanvasX(run.range_m);
    ctx.beginPath();
    ctx.arc(landX, originY, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '11px monospace';
    ctx.textAlign = 'center';
    if (learningLevel === '8_12') {
      ctx.fillText(`H=${roundTo(run.max_height_m, 1)}m`, peakX, peakY - 8);
      ctx.fillText(`R=${roundTo(run.range_m, 1)}m`, landX, originY + 16);
    } else {
      ctx.fillText(isComp ? 'Higher!' : 'Peak', peakX, peakY - 8);
      ctx.fillText(isComp ? 'Farther!' : 'Landing', landX, originY + 16);
    }
    ctx.restore();
  };

  if (baselineRun) {
    const drawUpTo = !comparisonRun ? animProgress * baselineRun.flight_time_s : undefined;
    drawCurve(baselineRun, '#60a5fa', false, drawUpTo);
  }
  if (comparisonRun) {
    const drawUpTo = animProgress * comparisonRun.flight_time_s;
    drawCurve(comparisonRun, '#fbbf24', true, drawUpTo);
  }

  // Animated Ball
  const activeRun = comparisonRun || baselineRun;
  if (activeRun && animProgress < 1.02) {
    const curT = animProgress * activeRun.flight_time_s;
    const pt = getInterpolatedPoint(activeRun.points, curT);
    if (pt) {
      const bx = toCanvasX(pt.x);
      const by = toCanvasY(pt.y);
      const color = comparisonRun ? '#fbbf24' : '#60a5fa';

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(bx, by, 6, 0, Math.PI * 2);
      ctx.fill();

      // Velocity Arrow
      const vScale = 1.2;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + pt.vx * vScale, by - pt.vy * vScale);
      ctx.stroke();
    }
  }
}

// --------------------------------------------------------------------------
// 2. Geography: Plate Collision & Himalayan Mountain Formation (idea.md)
// --------------------------------------------------------------------------
function drawPlateCollision(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  plate: PlateSimulationRun,
  progress: number,
  learningLevel: string
) {
  const centerY = height * 0.65;
  const collisionX = width * 0.52;

  // Title Callout
  ctx.fillStyle = '#6ee7b7';
  ctx.font = 'bold 15px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('🌍 Geography: Indian & Eurasian Plate Collision (Himalayan Uplift)', 24, 32);

  // Subterranean Mantle
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(16, centerY + 20, width - 32, height - centerY - 28);

  ctx.fillStyle = '#44403c';
  ctx.font = '11px sans-serif';
  ctx.fillText('Semi-fluid Asthenosphere (Mantle) ↓', 30, height - 20);

  // Animate plates moving inward
  const indianPlateOffset = (1 - progress) * 40;
  const eurasianPlateOffset = (1 - progress) * 20;

  // 1. Indian Plate (Moving North/East)
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.moveTo(20, centerY);
  ctx.lineTo(collisionX - 10 - indianPlateOffset, centerY);
  // Subducting slab bending down
  ctx.lineTo(collisionX + 40, centerY + 80);
  ctx.lineTo(20, centerY + 80);
  ctx.closePath();
  ctx.fill();

  // Indian Plate Label & Arrow
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Indian Continental Plate (Rock)', width * 0.28, centerY + 45);
  ctx.fillText(`Speed: ${plate.params.convergence_speed_cm_yr} cm/year →`, width * 0.28, centerY + 65);

  // 2. Eurasian Plate (Resisting)
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.moveTo(collisionX + 10 + eurasianPlateOffset, centerY);
  ctx.lineTo(width - 20, centerY);
  ctx.lineTo(width - 20, centerY + 80);
  ctx.lineTo(collisionX - 10, centerY + 80);
  ctx.closePath();
  ctx.fill();

  // Eurasian Plate Label
  ctx.fillStyle = '#dcfce7';
  ctx.fillText('Eurasian Continental Plate', width * 0.78, centerY + 45);
  ctx.fillText('← Continental Crust', width * 0.78, centerY + 65);

  // 3. Collision Mountain Fold (The Himalayas & Mount Everest)
  const mountainPeakHeight = (plate.mountain_height_m / 8848) * 110 * progress;
  const peakY = centerY - mountainPeakHeight;

  // Draw Mountain Range
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(collisionX - 90, centerY);
  ctx.lineTo(collisionX - 45, centerY - mountainPeakHeight * 0.65);
  ctx.lineTo(collisionX, peakY); // Everest summit
  ctx.lineTo(collisionX + 50, centerY - mountainPeakHeight * 0.7);
  ctx.lineTo(collisionX + 90, centerY);
  ctx.closePath();
  ctx.fill();

  // Chalk Mountain Outline
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Summit Label
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 13px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`⛰️ Himalayas Peak: ${Math.round(plate.mountain_height_m * progress)}m`, collisionX, peakY - 14);

  if (learningLevel === '8_12') {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px monospace';
    ctx.fillText(`Crustal Shortening: ${plate.shortening_km} km | Uplift: ${plate.uplift_rate_mm_yr} mm/yr`, collisionX, peakY - 30);
  } else {
    ctx.fillStyle = '#67e8f9';
    ctx.font = '12px sans-serif';
    ctx.fillText('Dono plates takrayi, aur pahad upar uth gaya!', collisionX, peakY - 30);
  }
}

// --------------------------------------------------------------------------
// 3. Mathematics: Trigonometry Unit Circle & Sine Wave
// --------------------------------------------------------------------------
function drawTrigCircle(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  trig: TrigSimulationRun,
  progress: number,
  _learningLevel: string
) {
  const circleCenterX = width * 0.28;
  const centerY = height * 0.52;
  const radius = Math.min(width * 0.16, 95);

  // Title
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 15px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('📐 Mathematics: Trigonometry Unit Circle & Sine Wave Projection', 24, 32);

  // 1. Draw Unit Circle
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(circleCenterX, centerY, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Circle Axes
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.beginPath();
  ctx.moveTo(circleCenterX - radius - 20, centerY);
  ctx.lineTo(circleCenterX + radius + 20, centerY);
  ctx.moveTo(circleCenterX, centerY - radius - 20);
  ctx.lineTo(circleCenterX, centerY + radius + 20);
  ctx.stroke();

  // Angle vector
  const currentAngle = trig.params.angle_deg * progress;
  const rad = (currentAngle * Math.PI) / 180;
  const px = circleCenterX + radius * Math.cos(rad);
  const py = centerY - radius * Math.sin(rad);

  // Radius vector
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(circleCenterX, centerY);
  ctx.lineTo(px, py);
  ctx.stroke();

  // Sine vertical drop-line (Green)
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(px, centerY);
  ctx.lineTo(px, py);
  ctx.stroke();

  // Cosine horizontal line (Blue)
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(circleCenterX, centerY);
  ctx.lineTo(px, centerY);
  ctx.stroke();

  // Arc for angle
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(circleCenterX, centerY, 24, 0, -rad, true);
  ctx.stroke();

  ctx.fillStyle = '#fde047';
  ctx.font = '11px sans-serif';
  ctx.fillText(`θ = ${Math.round(currentAngle)}°`, circleCenterX + 35, centerY - 10);

  // 2. Sine Wave Unfolding (Right Side)
  const waveStartX = width * 0.52;
  const waveWidth = width * 0.42;

  // Wave axis
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.beginPath();
  ctx.moveTo(waveStartX, centerY);
  ctx.lineTo(waveStartX + waveWidth, centerY);
  ctx.stroke();

  // Wave curve
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  let first = true;
  for (const pt of trig.wavePoints) {
    if (pt.deg > currentAngle + 2) break;
    const wx = waveStartX + (pt.deg / 360) * waveWidth;
    const wy = centerY - pt.sin * radius;
    if (first) {
      ctx.moveTo(wx, wy);
      first = false;
    } else {
      ctx.lineTo(wx, wy);
    }
  }
  ctx.stroke();

  // Projection dotted line from circle to wave
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.6)';
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(waveStartX + (currentAngle / 360) * waveWidth, py);
  ctx.stroke();
  ctx.setLineDash([]);

  // Readouts
  ctx.fillStyle = '#ffffff';
  ctx.font = '13px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`sin(${Math.round(currentAngle)}°) = ${(Math.sin(rad)).toFixed(3)} (Green)`, waveStartX, height - 35);
  ctx.fillText(`cos(${Math.round(currentAngle)}°) = ${(Math.cos(rad)).toFixed(3)} (Blue)`, waveStartX, height - 16);
}

// --------------------------------------------------------------------------
// 4. Chemistry: Bohr Atomic Model & Electron Shells
// --------------------------------------------------------------------------
function drawBohrAtom(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  atom: AtomSimulationRun,
  _progress: number,
  _learningLevel: string
) {
  const cx = width * 0.5;
  const cy = height * 0.52;

  // Title
  ctx.fillStyle = '#f472b6';
  ctx.font = 'bold 15px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`🧪 Chemistry: ${atom.params.element_name} (${atom.params.symbol}) — Bohr Atomic Structure`, 24, 32);

  // 1. Central Nucleus
  const nucleusRadius = 24;
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(cx, cy, nucleusRadius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${atom.protons}p⁺`, cx, cy - 5);
  ctx.fillText(`${atom.neutrons}n⁰`, cx, cy + 6);

  // 2. Electron Shells (K, L, M, N)
  const shellBaseRadius = 45;
  const shellStep = 32;
  const shellNames = ['K', 'L', 'M', 'N'];

  const now = Date.now() * 0.002;

  atom.electronShells.forEach((electronCount, shellIdx) => {
    const r = shellBaseRadius + shellIdx * shellStep;

    // Shell ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Shell name
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.font = '10px monospace';
    ctx.fillText(`${shellNames[shellIdx]} (${electronCount}e⁻)`, cx + r + 14, cy);

    // Orbiting Electrons
    for (let e = 0; e < electronCount; e++) {
      const orbitSpeed = (shellIdx + 1) * 0.8;
      const angle = (e / electronCount) * Math.PI * 2 + now * orbitSpeed;
      const ex = cx + r * Math.cos(angle);
      const ey = cy + r * Math.sin(angle);

      // Electron halo & particle
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(ex, ey, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 8px monospace';
      ctx.fillText('-', ex, ey + 0.5);
    }
  });

  // Footer Info
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '12px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `Atomic Number Z = ${atom.protons} | Electrons = ${atom.electrons} | Valence Shell = ${atom.valence_electrons}e⁻`,
    cx,
    height - 18
  );
}
