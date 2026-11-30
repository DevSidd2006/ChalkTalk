import type { ConceptSimulationRun, SimulationDelta, SimulationRun } from '../../contracts/chalktalk';

export type ChatRole = 'user' | 'assistant' | 'system';

export type ChatMessageType =
  | 'text'
  | 'transcript'
  | 'caption'
  | 'simulation'
  | 'socratic'
  | 'error';

export interface ChatSimPayload {
  baseline: SimulationRun | null;
  comparison: SimulationRun | null;
  deltas: SimulationDelta | null;
}

export interface ChatConceptSimPayload {
  concept: string;
  baseline: ConceptSimulationRun | null;
  comparison: ConceptSimulationRun | null;
  deltas: Record<string, number> | null;
}

export interface ChatSocraticPayload {
  question: string;
  stage: 'awaiting_answer' | 'hint_given' | 'mastered';
  onAnswer: (text: string) => void;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  type: ChatMessageType;
  content: string;
  simulation?: ChatSimPayload;
  conceptSimulation?: ChatConceptSimPayload;
  socratic?: ChatSocraticPayload;
  createdAt: number;
}
