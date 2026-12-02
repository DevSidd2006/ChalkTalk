export type LearningLevel = '4_7' | '8_12';
export type LanguagePreference = 'hinglish' | 'hi' | 'en';
import type { ChalkScriptAction } from './chalkScript.js';

export type MicState =
  | 'Idle'
  | 'Listening'
  | 'Processing'
  | 'Updating'
  | 'Asking';

export type ActionType =
  | 'create_simulation'
  | 'modify_parameter'
  | 'create_concept_simulation'
  | 'modify_concept_parameter'
  | 'clarify'
  | 'answer_socratic'
  | 'unsupported';

export type SocraticBucket =
  | 'causal_mechanism'
  | 'circular_restatement'
  | 'known_misconception'
  | 'unclear_audio';

export interface ProjectileParams {
  speed_mps: number;     // > 0
  angle_deg: number;     // > 0 && <= 90
  gravity_mps2: number;  // > 0 (default 9.8)
}

export interface ParameterDelta {
  param: keyof ProjectileParams;
  operation: 'set' | 'multiply' | 'add';
  value: number;
}

export interface AmbiguityInfo {
  is_ambiguous: boolean;
  field: keyof ProjectileParams | 'unclear_speech' | null;
  candidates: number[];
  question: string | null;
}

export interface SocraticResult {
  bucket: SocraticBucket;
  feedback: string;
  next_question: string | null;
  is_resolved: boolean;
}

export interface StructuredAction {
  action_type: ActionType;
  concept: string; // e.g. 'projectile_motion', 'gravitation', or any student concept
  learning_level: LearningLevel;
  parameters: Partial<ProjectileParams> | null;
  delta: ParameterDelta | null;
  conceptParameters?: Record<string, number>;
  conceptDelta?: { param: string; operation: 'set' | 'multiply' | 'add'; value: number } | null;
  /** Bounded, validated operations against the current board context. */
  boardActions?: ChalkScriptAction[];
  ambiguity: AmbiguityInfo;
  socratic: SocraticResult | null;
  spoken_reply: string; // Strictly < 10 words
  /** Optional bounded visual input for deterministic, non-projectile lessons. */
  visual?: {
    kind: 'function_graph';
    expression: string;
    minX: number;
    maxX: number;
  };
}

export interface ConceptSimulationRun {
  id: string;
  concept: string;
  params: Record<string, number>;
  metrics: Record<string, number | string>;
  durationSeconds: number;
  points: Array<Record<string, number>>;
  timestamp: number;
}

export interface TrajectoryPoint {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface SimulationRun {
  id: 'baseline' | 'comparison';
  params: ProjectileParams;
  range_m: number;
  max_height_m: number;
  flight_time_s: number;
  points: TrajectoryPoint[];
}

export interface SimulationDelta {
  range_diff_m: number;
  max_height_diff_m: number;
  flight_time_diff_s: number;
}

export interface PendingClarification {
  field: keyof ProjectileParams | 'unclear_speech';
  candidates: number[];
  original_utterance: string;
  prompt: string;
}

export interface SimulationState {
  learningLevel: LearningLevel;
  language: LanguagePreference;
  baselineRun: SimulationRun | null;
  comparisonRun: SimulationRun | null;
  deltas: SimulationDelta | null;
  pendingClarification: PendingClarification | null;
  socraticStage: 'none' | 'awaiting_answer' | 'hint_given' | 'mastered';
  activeQuestion: string | null;
  transcript: string;
  caption: string;
  errorNotice: string | null;
  conceptBaselineRun: ConceptSimulationRun | null;
  conceptComparisonRun: ConceptSimulationRun | null;
  conceptDeltas: Record<string, number> | null;
}

export interface ChalkboardCanvasProps {
  baselineRun: SimulationRun | null;
  comparisonRun: SimulationRun | null;
  learningLevel: LearningLevel;
  animateTrigger: number;
  concept?: string | null;
}

export interface VoiceController {
  micState: MicState;
  micPermission: 'unknown' | 'granted' | 'denied' | 'unsupported';
  isSpeaking: boolean;
  startListening: () => Promise<void>;
  stopListening: () => void;
  retrySpeech: () => Promise<void>;
  stopNarration: () => void;
  cancelPending: () => void;
  submitTextCommand: (text: string) => Promise<void>;
}
