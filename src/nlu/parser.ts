import type {
  ActionType,
  AmbiguityInfo,
  LearningLevel,
  ParameterDelta,
  ProjectileParams,
  SocraticBucket,
  SocraticResult,
  StructuredAction,
} from '../contracts/chalktalk.ts';
import { validateChalkScriptAction, type ChalkScriptAction } from '../contracts/chalkScript.ts';

const VALID_ACTIONS: ReadonlySet<ActionType> = new Set([
  'create_simulation',
  'modify_parameter',
  'create_concept_simulation',
  'modify_concept_parameter',
  'clarify',
  'answer_socratic',
  'unsupported',
]);

const VALID_PARAMS: ReadonlySet<keyof ProjectileParams> = new Set([
  'speed_mps',
  'angle_deg',
  'gravity_mps2',
]);

const VALID_OPS: ReadonlySet<ParameterDelta['operation']> = new Set([
  'set',
  'multiply',
  'add',
]);

const VALID_BUCKETS: ReadonlySet<SocraticBucket> = new Set([
  'causal_mechanism',
  'circular_restatement',
  'known_misconception',
  'unclear_audio',
]);

/**
 * Ensures spoken_reply is non-empty and strictly fewer than 10 words (<= 9 words).
 */
export function enforceShortReply(reply: string, fallback = 'Samajh nahi aaya, phir se boliye.'): string {
  const cleaned = reply.replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  const words = cleaned.split(' ');
  if (words.length < 10) return cleaned;
  return words.slice(0, 9).join(' ').replace(/[,;:-]+$/, '');
}

export function stripCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function isFinitePositive(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

function makeClarifyAction(
  learningLevel: LearningLevel,
  field: keyof ProjectileParams | 'unclear_speech',
  question: string,
  candidates: number[] = []
): StructuredAction {
  const shortQuestion = enforceShortReply(question);
  return {
    action_type: 'clarify',
    concept: 'general',
    learning_level: learningLevel,
    parameters: null,
    delta: null,
    ambiguity: {
      is_ambiguous: true,
      field,
      candidates,
      question: shortQuestion,
    },
    socratic: null,
    spoken_reply: shortQuestion,
  };
}

function validateParameters(
  raw: unknown,
  learningLevel: LearningLevel
): { params: Partial<ProjectileParams> | null; errorAction: StructuredAction | null } {
  if (raw == null || typeof raw !== 'object') {
    return { params: null, errorAction: null };
  }
  const obj = raw as Record<string, unknown>;
  const out: Partial<ProjectileParams> = {};

  if (obj.speed_mps !== undefined && obj.speed_mps !== null) {
    if (!isFinitePositive(obj.speed_mps)) {
      return {
        params: null,
        errorAction: makeClarifyAction(learningLevel, 'speed_mps', 'Speed zero se zyada honi chahiye.'),
      };
    }
    out.speed_mps = obj.speed_mps;
  }

  if (obj.angle_deg !== undefined && obj.angle_deg !== null) {
    if (typeof obj.angle_deg !== 'number' || !Number.isFinite(obj.angle_deg) || obj.angle_deg <= 0 || obj.angle_deg > 90) {
      return {
        params: null,
        errorAction: makeClarifyAction(learningLevel, 'angle_deg', 'Angle 1 se 90 degree ke beech batao.'),
      };
    }
    out.angle_deg = obj.angle_deg;
  }

  if (obj.gravity_mps2 !== undefined && obj.gravity_mps2 !== null) {
    if (!isFinitePositive(obj.gravity_mps2)) {
      return {
        params: null,
        errorAction: makeClarifyAction(learningLevel, 'gravity_mps2', 'Gravity zero se zyada honi chahiye.'),
      };
    }
    out.gravity_mps2 = obj.gravity_mps2;
  }

  return { params: Object.keys(out).length > 0 ? out : null, errorAction: null };
}

function validateDelta(
  raw: unknown,
  learningLevel: LearningLevel
): { delta: ParameterDelta | null; errorAction: StructuredAction | null } {
  if (raw == null || typeof raw !== 'object') {
    return { delta: null, errorAction: null };
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.param !== 'string' ||
    !VALID_PARAMS.has(obj.param as keyof ProjectileParams) ||
    typeof obj.operation !== 'string' ||
    !VALID_OPS.has(obj.operation as ParameterDelta['operation']) ||
    typeof obj.value !== 'number' ||
    !Number.isFinite(obj.value)
  ) {
    return { delta: null, errorAction: null };
  }

  const param = obj.param as keyof ProjectileParams;
  const operation = obj.operation as ParameterDelta['operation'];
  const value = obj.value;

  if ((operation === 'set' || operation === 'multiply') && value <= 0) {
    return {
      delta: null,
      errorAction: makeClarifyAction(learningLevel, param, `${param === 'angle_deg' ? 'Angle' : param === 'gravity_mps2' ? 'Gravity' : 'Speed'} positive honi chahiye.`),
    };
  }
  if (param === 'angle_deg' && operation === 'set' && (value <= 0 || value > 90)) {
    return {
      delta: null,
      errorAction: makeClarifyAction(learningLevel, 'angle_deg', 'Angle 1 se 90 degree ke beech batao.'),
    };
  }

  return { delta: { param, operation, value }, errorAction: null };
}

function parseAmbiguity(raw: unknown): AmbiguityInfo {
  if (raw == null || typeof raw !== 'object') {
    return { is_ambiguous: false, field: null, candidates: [], question: null };
  }
  const obj = raw as Record<string, unknown>;
  const isAmbiguous = Boolean(obj.is_ambiguous);
  const field =
    obj.field === 'unclear_speech' || (typeof obj.field === 'string' && VALID_PARAMS.has(obj.field as keyof ProjectileParams))
      ? (obj.field as AmbiguityInfo['field'])
      : null;
  const candidates = Array.isArray(obj.candidates)
    ? obj.candidates.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
    : [];
  const question = typeof obj.question === 'string' && obj.question.trim() ? obj.question.trim() : null;

  return { is_ambiguous: isAmbiguous, field, candidates, question };
}

function parseSocratic(raw: unknown): SocraticResult | null {
  if (raw == null || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const bucket =
    typeof obj.bucket === 'string' && VALID_BUCKETS.has(obj.bucket as SocraticBucket)
      ? (obj.bucket as SocraticBucket)
      : 'unclear_audio';
  const feedback = typeof obj.feedback === 'string' ? obj.feedback.trim() : '';
  const nextQuestion =
    typeof obj.next_question === 'string' && obj.next_question.trim()
      ? obj.next_question.trim()
      : null;
  return {
    bucket,
    feedback,
    next_question: nextQuestion,
    is_resolved: Boolean(obj.is_resolved),
  };
}

function parseConceptParameters(raw: unknown): Record<string, number> | undefined {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>).slice(0, 20)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(key)) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1_000_000) continue;
    result[key] = value;
  }
  return Object.keys(result).length ? result : undefined;
}

function parseConceptDelta(raw: unknown): StructuredAction['conceptDelta'] {
  if (raw == null || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(String(obj.param ?? ''))) return null;
  if (obj.operation !== 'set' && obj.operation !== 'multiply' && obj.operation !== 'add') return null;
  if (typeof obj.value !== 'number' || !Number.isFinite(obj.value) || Math.abs(obj.value) > 1_000_000) return null;
  return { param: String(obj.param), operation: obj.operation, value: obj.value };
}

function parseBoardActions(raw: unknown): ChalkScriptAction[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const actions = raw.slice(0, 20).flatMap((candidate): ChalkScriptAction[] => {
    const validation = validateChalkScriptAction(candidate);
    return validation.valid ? [candidate as ChalkScriptAction] : [];
  });
  return actions.length ? actions : undefined;
}

function parseVisual(raw: unknown): StructuredAction['visual'] | undefined {
  if (raw == null || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  if (obj.kind !== 'function_graph' || typeof obj.expression !== 'string') return undefined;
  const expression = obj.expression.trim().slice(0, 120);
  const minX = typeof obj.minX === 'number' && Number.isFinite(obj.minX) ? obj.minX : -6;
  const maxX = typeof obj.maxX === 'number' && Number.isFinite(obj.maxX) ? obj.maxX : 6;
  if (!expression || maxX <= minX || maxX - minX > 40) return undefined;
  return { kind: 'function_graph', expression, minX, maxX };
}

/**
 * Validates and normalizes raw LLM output (JSON string or object) into a safe StructuredAction.
 */
export function parseStructuredAction(
  rawInput: unknown,
  learningLevel: LearningLevel
): StructuredAction {
  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(stripCodeFences(rawInput));
    } catch {
      return makeClarifyAction(learningLevel, 'unclear_speech', 'Samajh nahi aaya, phir se boliye.');
    }
  }

  if (parsed == null || typeof parsed !== 'object') {
    return makeClarifyAction(learningLevel, 'unclear_speech', 'Samajh nahi aaya, phir se boliye.');
  }

  const obj = parsed as Record<string, unknown>;
  const actionType: ActionType =
    typeof obj.action_type === 'string' && VALID_ACTIONS.has(obj.action_type as ActionType)
      ? (obj.action_type as ActionType)
      : 'clarify';

  const resolvedLevel: LearningLevel =
    obj.learning_level === '4_7' || obj.learning_level === '8_12'
      ? obj.learning_level
      : learningLevel;

  const ambiguity = parseAmbiguity(obj.ambiguity);
  const isProjectileAction = actionType === 'create_simulation' || actionType === 'modify_parameter';

  let params: Partial<ProjectileParams> | null = null;
  let delta: ParameterDelta | null = null;
  if (isProjectileAction) {
    const paramResult = validateParameters(obj.parameters, resolvedLevel);
    if (paramResult.errorAction) return paramResult.errorAction;
    params = paramResult.params;

    const deltaResult = validateDelta(obj.delta, resolvedLevel);
    if (deltaResult.errorAction) return deltaResult.errorAction;
    delta = deltaResult.delta;
  }

  const socratic = parseSocratic(obj.socratic);
  const rawReply = typeof obj.spoken_reply === 'string' ? obj.spoken_reply : '';
  const spokenReply = enforceShortReply(
    rawReply,
    ambiguity.question ?? 'Theek hai, aage badhte hain.'
  );

  // Guardrail: never allow ambiguity + simulation mutation together
  const safeActionType: ActionType = ambiguity.is_ambiguous ? 'clarify' : actionType;

  const concept =
    typeof obj.concept === 'string' && obj.concept.trim()
      ? obj.concept.trim().slice(0, 80)
      : 'general';
  const visual = parseVisual(obj.visual);
  const conceptParameters = parseConceptParameters(obj.concept_parameters);
  const conceptDelta = parseConceptDelta(obj.concept_delta);
  const boardActions = parseBoardActions(obj.board_actions);

  return {
    action_type: safeActionType,
    concept,
    learning_level: resolvedLevel,
    parameters: safeActionType === 'clarify' ? null : params,
    delta: safeActionType === 'clarify' ? null : delta,
    ambiguity,
    socratic,
    spoken_reply: spokenReply,
    ...(visual ? { visual } : {}),
    ...(conceptParameters ? { conceptParameters } : {}),
    ...(conceptDelta ? { conceptDelta } : {}),
    ...(boardActions ? { boardActions } : {}),
  };
}
