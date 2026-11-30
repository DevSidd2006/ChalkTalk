/**
 * Inline simulation card inside chat — shows baseline vs comparison metrics
 * with a Replay button that re-triggers the canvas animation.
 */
import { useCallback } from 'react';
import type { SimulationDelta, SimulationRun } from '../../contracts/chalktalk';

interface SimulationCardProps {
  baseline: SimulationRun | null;
  comparison: SimulationRun | null;
  deltas: SimulationDelta | null;
  onReplay: () => void;
}

export function SimulationCard({
  baseline,
  comparison,
  deltas,
  onReplay,
}: SimulationCardProps) {
  const handleReplay = useCallback(() => {
    onReplay();
  }, [onReplay]);

  const num = (v: number | string | undefined, fallback = '—') => {
    if (v === undefined || v === null) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(1) : fallback;
  };

  const signed = (v: number | string | undefined, fallback = '—') => {
    if (v === undefined || v === null) return fallback;
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return `${n >= 0 ? '+' : ''}${n.toFixed(1)}`;
  };

  const getMetric = (run: SimulationRun, key: 'range_m' | 'max_height_m' | 'flight_time_s') => run[key];

  return (
    <section className="chat-simulation-card">
      <div className="sim-header">
        <span className="sim-dot baseline"></span> Original
        {comparison && (
          <>
            <span className="sim-dot comparison"></span> Modified
          </>
        )}
      </div>

      <div className="sim-metrics">
        {baseline && (
          <div className="sim-row baseline-row">
            <strong>Original:</strong>
            <span>R={num(getMetric(baseline, 'range_m'))} m</span>
            <span>H={num(getMetric(baseline, 'max_height_m'))} m</span>
            <span>T={num(getMetric(baseline, 'flight_time_s'))} s</span>
          </div>
        )}
        {comparison && (
          <div className="sim-row comparison-row">
            <strong>Modified:</strong>
            <span>R={num(getMetric(comparison, 'range_m'))} m</span>
            <span>H={num(getMetric(comparison, 'max_height_m'))} m</span>
            <span>T={num(getMetric(comparison, 'flight_time_s'))} s</span>
          </div>
        )}
        {deltas && (
          <div className="sim-row delta-row">
            <strong>Δ:</strong>
            <span>R {signed(deltas.range_diff_m)} m</span>
            <span>H {signed(deltas.max_height_diff_m)} m</span>
            <span>T {signed(deltas.flight_time_diff_s)} s</span>
          </div>
        )}
      </div>

      <button
        className="button button-primary sim-replay"
        onClick={handleReplay}
        aria-label="Replay animation"
      >
        ▶ Replay animation
      </button>
    </section>
  );
}
