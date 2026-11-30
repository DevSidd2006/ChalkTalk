import { useMemo } from 'react';
import type { TrajectoryPoint } from '../../contracts/chalktalk';
import { calculateTrajectory } from '../../engine/projectile';

/**
 * Lightweight static preview of the ChalkTalk classroom on the landing page.
 * Uses the real deterministic projectile engine for scientifically accurate curves.
 */
export function InteractiveLessonPreview() {
  const { base, comp, basePath, compPath } = useMemo(() => {
    const b = calculateTrajectory({ speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 }, 'baseline');
    const c = calculateTrajectory({ speed_mps: 20, angle_deg: 45, gravity_mps2: 4.9 }, 'comparison');

    const toSvgPath = (points: TrajectoryPoint[]) => {
      const maxX = Math.max(c.range_m, 1);
      const maxY = Math.max(c.max_height_m * 1.15, 1);
      return points
        .map((pt, idx) => {
          const sx = 24 + (pt.x / maxX) * 252;
          const sy = 136 - (pt.y / maxY) * 112;
          return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
        })
        .join(' ');
    };

    return {
      base: b,
      comp: c,
      basePath: toSvgPath(b.points),
      compPath: toSvgPath(c.points),
    };
  }, []);

  return (
    <aside className="preview-card" aria-label="Static Lesson Preview">
      <div className="preview-topbar">
        <span className="preview-voice-pill">
          <span className="preview-dot" aria-hidden="true" />
          AI Teacher · Projectile Motion
        </span>
        <span className="preview-badge">Static Lesson Preview</span>
      </div>

      <div className="preview-body">
        <div className="preview-chat">
          <div className="preview-msg-user">Gravity aadhi kardo, baaki sab same rakho.</div>
          <div className="preview-msg-ai">
            Gravity half (4.9 m/s²) kar di! Dekho range aur height dono double ho gayi.
          </div>
          <div className="preview-socratic">
            <strong>Think &amp; Answer:</strong> Gravity half karne se maximum height double kyun hui?
          </div>
        </div>

        <div className="preview-board">
          <svg
            viewBox="0 0 300 156"
            width="100%"
            role="img"
            aria-label="Comparison of normal gravity blue trajectory and half gravity amber trajectory"
          >
            <line x1="24" y1="136" x2="284" y2="136" stroke="#64748b" strokeWidth="1.5" />
            <line x1="24" y1="16" x2="24" y2="136" stroke="#64748b" strokeWidth="1.5" />
            <path d={basePath} fill="none" stroke="#3b82f6" strokeWidth="2.5" />
            <path d={compPath} fill="none" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5 3" />
            <circle cx="90" cy="79" r="3.5" fill="#3b82f6" />
            <circle cx="150" cy="24" r="3.5" fill="#f59e0b" />
            <text x="96" y="74" fontSize="9" fontWeight="700" fill="#1d4ed8">g=9.8 (H={base.max_height_m.toFixed(1)}m)</text>
            <text x="156" y="24" fontSize="9" fontWeight="700" fill="#b45309">g=4.9 (H={comp.max_height_m.toFixed(1)}m)</text>
          </svg>

          <div className="preview-metrics-strip">
            <div className="preview-metric">
              <strong>Original:</strong> R={base.range_m.toFixed(1)} m · T={base.flight_time_s.toFixed(2)} s
            </div>
            <div className="preview-metric">
              <strong>Half g:</strong> R={comp.range_m.toFixed(1)} m · T={comp.flight_time_s.toFixed(2)} s
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
