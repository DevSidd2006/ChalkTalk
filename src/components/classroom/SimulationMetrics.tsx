import type { LearningLevel, SimulationDelta, SimulationRun } from '../../contracts/chalktalk';

interface SimulationMetricsProps {
  baselineRun: SimulationRun | null;
  comparisonRun: SimulationRun | null;
  deltas: SimulationDelta | null;
  learningLevel: LearningLevel;
}

export function SimulationMetrics({
  baselineRun,
  comparisonRun,
  deltas,
  learningLevel,
}: SimulationMetricsProps) {
  if (!baselineRun) return null;

  const isJunior = learningLevel === '4_7';

  return (
    <div className="metrics-grid" aria-label="Simulation measurements">
      <div className="metric-box">
        <div className="metric-box-label">
          <span className="sim-dot baseline" aria-hidden="true" />
          Original (g = {baselineRun.params.gravity_mps2.toFixed(1)} m/s²)
        </div>
        <div className="metric-box-value">
          {isJunior ? (
            <span>
              Speed {baselineRun.params.speed_mps} · Angle {baselineRun.params.angle_deg}°
            </span>
          ) : (
            <>
              <span>R = {baselineRun.range_m.toFixed(1)} m</span>
              <span>H = {baselineRun.max_height_m.toFixed(1)} m</span>
              <span>T = {baselineRun.flight_time_s.toFixed(2)} s</span>
            </>
          )}
        </div>
      </div>

      {comparisonRun && (
        <div className="metric-box">
          <div className="metric-box-label">
            <span className="sim-dot comparison" aria-hidden="true" />
            Modified (g = {comparisonRun.params.gravity_mps2.toFixed(1)} m/s²)
          </div>
          <div className="metric-box-value">
            {isJunior && deltas ? (
              <span>
                {deltas.max_height_diff_m > 0 ? 'Higher' : deltas.max_height_diff_m < 0 ? 'Lower' : 'Same height'}
                {' · '}
                {deltas.range_diff_m > 0 ? 'Farther' : deltas.range_diff_m < 0 ? 'Closer' : 'Same distance'}
              </span>
            ) : (
              <>
                <span>R = {comparisonRun.range_m.toFixed(1)} m</span>
                <span>H = {comparisonRun.max_height_m.toFixed(1)} m</span>
                <span>T = {comparisonRun.flight_time_s.toFixed(2)} s</span>
              </>
            )}
          </div>
        </div>
      )}

      {!isJunior && deltas && (
        <div className="metric-box">
          <div className="metric-box-label">Comparison Delta (Δ)</div>
          <div className="metric-box-value" style={{ color: 'var(--amber)' }}>
            <span>{deltas.range_diff_m >= 0 ? '+' : ''}{deltas.range_diff_m.toFixed(1)} m</span>
            <span>{deltas.max_height_diff_m >= 0 ? '+' : ''}{deltas.max_height_diff_m.toFixed(1)} m</span>
            <span>{deltas.flight_time_diff_s >= 0 ? '+' : ''}{deltas.flight_time_diff_s.toFixed(2)} s</span>
          </div>
        </div>
      )}
    </div>
  );
}
