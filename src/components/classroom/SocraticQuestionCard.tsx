import type { SimulationState } from '../../contracts/chalktalk';

interface SocraticQuestionCardProps {
  question: string | null;
  stage: SimulationState['socraticStage'];
  clarification: string | null;
}

export function SocraticQuestionCard({
  question,
  stage,
  clarification,
}: SocraticQuestionCardProps) {
  if (!question && !clarification) return null;

  const label = clarification
    ? 'Clarification Needed'
    : stage === 'mastered'
      ? 'Mastered'
      : stage === 'hint_given'
        ? 'Guiding Hint'
        : 'Think & Answer';

  return (
    <div className="socratic-banner-card" role="status" aria-live="polite">
      <div className="socratic-banner-text">
        <div className="socratic-banner-tag">{label}</div>
        <p className="socratic-banner-q">{clarification ?? question}</p>
      </div>
    </div>
  );
}
