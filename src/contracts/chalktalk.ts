export type LearningLevel = '4_7' | '8_12';
export type LanguagePreference = 'hinglish' | 'hi' | 'en';

export type MicState =
  | 'Idle'
  | 'Listening'
  | 'Processing'
  | 'Updating'
  | 'Asking';

export type CoreSubject =
  | 'physics'
  | 'geography'
  | 'mathematics'
  | 'chemistry';

export type SubjectConcept =
  | 'projectile_motion'
  | 'plate_collision'
  | 'trig_unit_circle'
  | 'bohr_atom';

export type ActionType =
  | 'create_simulation'
  | 'modify_parameter'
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
  concept: SubjectConcept | 'projectile_motion' | string;
  learning_level: LearningLevel;
  parameters: Partial<ProjectileParams> | Record<string, any> | null;
  delta: ParameterDelta | null;
  ambiguity: AmbiguityInfo;
  socratic: SocraticResult | null;
  spoken_reply: string; // Strictly < 10 words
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

// Geography: Plate Tectonics & Himalayan Mountain Formation (idea.md)
export interface PlateParams {
  convergence_speed_cm_yr: number; // e.g. 5 cm/year
  duration_myr: number;            // e.g. 50 million years
  crust_density_g_cm3: number;     // e.g. 2.7 g/cm3
}

export interface PlateSimulationRun {
  params: PlateParams;
  mountain_height_m: number;      // e.g. 8848 m (Mount Everest peak)
  shortening_km: number;          // Crustal shortening in km
  uplift_rate_mm_yr: number;      // mm / year
  subduction_depth_km: number;
}

// Mathematics: Trigonometry & Unit Circle / Sine Wave
export interface TrigParams {
  angle_deg: number;               // 0 to 360 degrees
  radius: number;                  // default 1 (unit circle)
}

export interface TrigSimulationRun {
  params: TrigParams;
  sin_val: number;
  cos_val: number;
  tan_val: number | null;
  wavePoints: { deg: number; sin: number; cos: number }[];
}

// Chemistry: Bohr Atomic Model & Electron Configuration
export interface AtomParams {
  atomic_number: number;           // Z (e.g. 6 for Carbon, 1 for Hydrogen, 8 for Oxygen)
  element_name: string;
  symbol: string;
}

export interface AtomSimulationRun {
  params: AtomParams;
  protons: number;
  neutrons: number;
  electrons: number;
  electronShells: number[];        // [K, L, M, N]
  valence_electrons: number;
}

export interface PendingClarification {
  field: keyof ProjectileParams | 'unclear_speech';
  candidates: number[];
  original_utterance: string;
  prompt: string;
}

export interface SimulationState {
  activeSubject: CoreSubject;
  learningLevel: LearningLevel;
  language: LanguagePreference;
  baselineRun: SimulationRun | null;
  comparisonRun: SimulationRun | null;
  plateRun: PlateSimulationRun | null;
  trigRun: TrigSimulationRun | null;
  atomRun: AtomSimulationRun | null;
  deltas: SimulationDelta | null;
  pendingClarification: PendingClarification | null;
  socraticStage: 'none' | 'awaiting_answer' | 'hint_given' | 'mastered';
  activeQuestion: string | null;
  transcript: string;
  caption: string;
  errorNotice: string | null;
}

export interface ChalkboardCanvasProps {
  activeSubject?: CoreSubject;
  baselineRun: SimulationRun | null;
  comparisonRun: SimulationRun | null;
  plateRun?: PlateSimulationRun | null;
  trigRun?: TrigSimulationRun | null;
  atomRun?: AtomSimulationRun | null;
  learningLevel: LearningLevel;
  animateTrigger: number;
}

export interface VoiceController {
  micState: MicState;
  micPermission: 'unknown' | 'granted' | 'denied' | 'unsupported';
  isSpeaking: boolean;
  startListening: () => Promise<void>;
  stopListening: () => void;
  retrySpeech: () => Promise<void>;
  stopNarration: () => void;
  submitTextCommand: (text: string) => Promise<void>;
}
