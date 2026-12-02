import { findCurriculumTopic, type CurriculumSubject } from './curriculum.js';

export type TeachingIntent =
  | 'explain_concept'
  | 'derive_or_solve'
  | 'plot_graph'
  | 'create_simulation'
  | 'modify_simulation'
  | 'answer_socratic'
  | 'clarify';

export type TeachingMode = 'conceptual_explanation' | 'mathematical_derivation' | 'scientific_process' | 'deterministic_simulation' | 'guided_problem_solving' | 'socratic_exploration';

export interface LessonPlan {
  intent: TeachingIntent;
  mode: TeachingMode;
  subject: CurriculumSubject | 'unknown';
  concept: string;
  objective: string;
  visualStrategies: string[];
  deterministicModel: boolean;
  segmentLimit: number;
}

const DETERMINISTIC_CONCEPTS = new Set([
  'projectile_motion', 'uniform_motion', 'free_fall', 'simple_pendulum', 'sinusoidal_wave',
  'reflection', 'refraction',
]);

export function hasDeterministicModel(concept: string): boolean {
  return DETERMINISTIC_CONCEPTS.has(concept);
}

function normalized(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, '_');
}

/** Resolve an explicitly named topic before consulting the previous lesson. */
export function detectExplicitTopic(transcript: string): string | null {
  const text = transcript.toLowerCase();
  const explicitGravityQuestion = /\b(what is|define|explain|meaning of|tell me about|how does .{0,30} work)\b/.test(text) || /गुरुत्वाकर्षण क्या है/u.test(text);
  if (explicitGravityQuestion && /\b(gravitation|gravity|gravitational force)\b|गुरुत्वाकर्षण/u.test(text)) return 'gravitation';
  const aliases: Array<[RegExp, string]> = [
    [/\bphotosynthesis\b|प्रकाश संश्लेषण/u, 'photosynthesis'],
    [/\b(py?thagoras|pythagorean theorem|right triangle)\b/u, 'pythagorean_theorem'],
    [/\b(quadratic|parabola)\b/u, 'quadratic_function'],
    [/\b(cell structure|plant cell|animal cell|cell membrane)\b/u, 'cell_structure'],
    [/\b(atom|atomic structure|electron|proton|neutron)\b/u, 'atomic_structure'],
    [/\b(refraction|snell(?:'s)? law)\b/u, 'refraction'],
    [/\b(reflection|mirror|ray diagram)\b/u, 'reflection'],
    [/\b(electric circuit|circuit|voltage|current|resistor)\b/u, 'electric_circuit'],
    [/\b(free fall|free-fall)\b/u, 'free_fall'],
    [/\b(uniform motion|constant velocity)\b/u, 'uniform_motion'],
    [/\bsimple pendulum\b/u, 'simple_pendulum'],
    [/\b(wave|oscillation)\b/u, 'sinusoidal_wave'],
    [/\b(integration|integral|area under (?:a )?curve)\b/u, 'integration'],
    [/\b(fraction|fractions)\b/u, 'fractions'],
    [/\b(chemical equation|balance (?:this )?equation)\b/u, 'chemical_equations'],
    [/\b(function graph|graph of|plot .*function)\b/u, 'function_graph'],
  ];
  return aliases.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

export function classifyTeachingIntent(transcript: string, currentConcept?: string | null): TeachingIntent {
  const text = transcript.trim().toLowerCase();
  if (!text) return 'clarify';
  const explicitTopic = detectExplicitTopic(text);
  if (currentConcept && !explicitTopic && /^(why|how|what|explain|samjha|kaise|kyun|kyon)\b/.test(text)) return 'answer_socratic';
  if (/\b(why|how|derive|prove|solve|calculate|find|difference|simplify)\b|\b(kyun|kaise|hal|sabit)\b/.test(text)) return 'derive_or_solve';
  if (/\b(graph|plot|curve|y\s*=|function)\b/.test(text)) return 'plot_graph';
  if (/\b(change|modify|half|double|aadha|aadhi|badhao|kam|same)\b/.test(text) && currentConcept) return 'modify_simulation';
  if (/\b(simulat|trajectory|throw|launch|motion|wave|pendulum|ray|circuit)\w*\b/.test(text)) return 'create_simulation';
  if (/\b(show|draw|animate|explain|samjhao|dikhao)\b/.test(text)) return 'explain_concept';
  if (explicitTopic) return 'explain_concept';
  return 'clarify';
}

export function buildLessonPlan(transcript: string, currentConcept?: string | null): LessonPlan {
  const concept = detectExplicitTopic(transcript) ?? (normalized(currentConcept) || normalized(transcript).slice(0, 80) || 'general');
  const topic = findCurriculumTopic(concept);
  const intent = classifyTeachingIntent(transcript, currentConcept);
  const mode: TeachingMode = intent === 'create_simulation' || intent === 'modify_simulation'
    ? 'deterministic_simulation'
    : intent === 'plot_graph' || intent === 'derive_or_solve'
      ? 'mathematical_derivation'
      : intent === 'answer_socratic'
        ? 'socratic_exploration'
        : topic?.subject === 'biology' || topic?.subject === 'chemistry' || topic?.subject === 'physics'
          ? 'scientific_process'
          : 'conceptual_explanation';
  return {
    intent,
    mode,
    subject: topic?.subject ?? 'unknown',
    concept: topic?.id ?? concept,
    objective: topic?.objective ?? 'Build an accurate, grade-appropriate conceptual explanation.',
    visualStrategies: topic?.visualStrategies ?? ['primitive composition', 'progressive labels', 'highlighted relationships'],
    deterministicModel: DETERMINISTIC_CONCEPTS.has(topic?.id ?? concept),
    segmentLimit: mode === 'deterministic_simulation' ? 4 : 8,
  };
}
