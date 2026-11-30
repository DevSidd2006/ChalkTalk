import type { ConceptSimulationRun } from '../../contracts/chalktalk';

interface ConceptSimulationCardProps {
  concept: string;
  baseline: ConceptSimulationRun | null;
  comparison: ConceptSimulationRun | null;
  deltas: Record<string, number> | null;
  onReplay: () => void;
}

function formatValue(value: number | string): string {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric.toFixed(3).replace(/\.?(0+)$/, '') : String(value);
}

function metrics(run: ConceptSimulationRun | null): Array<[string, string]> {
  return run ? Object.entries(run.metrics).map(([key, value]) => [key, formatValue(value)]) : [];
}

export function ConceptSimulationCard({ concept, baseline, comparison, deltas, onReplay }: ConceptSimulationCardProps) {
  return (
    <section className="chat-simulation-card concept-simulation-card" aria-label={`${concept} deterministic model`}>
      <div className="sim-header">
        <span className="sim-dot baseline" /> {concept.replace(/_/g, ' ')} model
        {comparison && <><span className="sim-dot comparison" /> Modified</>}
      </div>
      {baseline && (
        <div className="concept-metric-grid">
          <strong>Original</strong>
          {metrics(baseline).map(([key, value]) => <span key={`baseline-${key}`}>{key}={value}</span>)}
        </div>
      )}
      {comparison && (
        <div className="concept-metric-grid comparison-row">
          <strong>Modified</strong>
          {metrics(comparison).map(([key, value]) => <span key={`comparison-${key}`}>{key}={value}</span>)}
        </div>
      )}
      {deltas && (
        <div className="concept-metric-grid delta-row">
          <strong>Change</strong>
          {Object.entries(deltas).map(([key, value]) => <span key={`delta-${key}`}>{key}={value >= 0 ? '+' : ''}{formatValue(value)}</span>)}
        </div>
      )}
      <button className="button button-primary sim-replay" onClick={onReplay} aria-label="Replay animation">
        ▶ Replay animation
      </button>
    </section>
  );
}
