/**
 * ChalkTalk — Pluggable Simulation Platform Types
 *
 * Every concept (projectile motion, optics, circuits, geometry, etc.)
 * registers an Engine (math) and a Renderer (visuals) behind this contract.
 * The voice/NLU layer never touches a canvas directly — it only says:
 * "concept = X, params = Y" and the platform swaps in the right engine + renderer.
 */

export type LearningLevel = '4_7' | '8_12';
export type LanguagePreference = 'hinglish' | 'hi' | 'en';

export interface SimParams {
  [key: string]: number | string | boolean;
}

export interface SimResult {
  id: string;
  concept: string;
  params: SimParams;
  metrics: Record<string, number | string>;
  durationSeconds: number; // animation length
  points?: Array<{ t: number; [k: string]: number }>;
  baseline?: SimResult;
  comparison?: SimResult;
  deltas?: Record<string, number>;
  timestamp: number;
}

export interface SimDelta {
  [key: string]: number;
}

export interface ConceptEngine<P extends SimParams = SimParams> {
  concept: string;
  defaultParams?: P;
  validate(p: Partial<P>): { valid: boolean; errors: string[] };
  compute(p: P): SimResult;
  diff(baseline: SimResult, comparison: SimResult): SimDelta;
  socraticPrompt(level: LearningLevel, changedParam: keyof P): string;
  summaryText(run: SimResult, level: LearningLevel, language: LanguagePreference): string;
}

export interface SimRendererProps {
  concept: string;
  baseline: SimResult | null;
  comparison: SimResult | null;
  level: LearningLevel;
  language: LanguagePreference;
  animateTrigger: number;
  onReplay?: () => void;
}

export interface SimRenderer {
  concept: string;
  mount(container: HTMLElement): void;
  unmount(): void;
  render(props: SimRendererProps): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

/**
 * Chat message model — Claude/ChatGPT style transcript layer.
 */
export type ChatRole = 'user' | 'assistant' | 'system';

export type ChatMessageType =
  | 'text'
  | 'transcript'
  | 'caption'
  | 'simulation'
  | 'socratic'
  | 'error';

export interface ChatMessage {
  id: string;
  role: ChatRole;
  type: ChatMessageType;
  content: string;
  simulation?: {
    baseline: SimResult | null;
    comparison: SimResult | null;
    deltas: SimDelta | null;
  };
  socratic?: {
    question: string;
    stage: 'awaiting_answer' | 'hint_given' | 'mastered';
    onAnswer: (text: string) => void;
  };
  createdAt: number;
}

/**
 * Structured action flowing from voice/NLU into the platform.
 */
export interface PlatformAction {
  action_type: 'create_simulation' | 'modify_parameter' | 'clarify' | 'answer_socratic' | 'unsupported';
  concept: string;
  learning_level: LearningLevel;
  parameters: SimParams | null;
  delta: { param: string; operation: 'set' | 'multiply' | 'add'; value: number } | null;
  ambiguity: { is_ambiguous: boolean; field: string | null; candidates: number[]; question: string | null };
  socratic: { bucket: string; feedback: string; next_question: string | null; is_resolved: boolean } | null;
  spoken_reply: string;
}
