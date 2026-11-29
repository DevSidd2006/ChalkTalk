import type { SimulationState } from '../contracts/chalktalk';
interface Props { question: string | null; stage: SimulationState['socraticStage']; clarification: string | null; error: string | null }
export function SocraticBanner({ question, stage, clarification, error }: Props) {
  if (!question && !clarification && !error && stage !== 'mastered') return null;
  return <section className={`socratic-banner ${stage === 'mastered' ? 'socratic-success' : ''}`} aria-label="Lesson feedback">{error && <p role="alert">{error}</p>}{clarification && <p><strong>One detail needed:</strong> {clarification}</p>}{stage === 'mastered' ? <p><strong>Nice reasoning!</strong> You explained what changed in the motion.</p> : question && <p><strong>{stage === 'hint_given' ? 'Think again:' : 'Think about it:'}</strong> {question}</p>}</section>;
}
