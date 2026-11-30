import {
  SimulationState,
  StructuredAction,
  LearningLevel,
  LanguagePreference,
  ProjectileParams,
  ConceptSimulationRun,
} from '../contracts/chalktalk';
import { getEngine } from '../simulations/registry';
import type { SimResult } from '../simulations/types';
import {
  calculateTrajectory,
  calculateDeltas,
  normalizeParams,
  validateProjectileParams,
  formatRunSummary,
} from './projectile';

export const INITIAL_SIMULATION_STATE: SimulationState = {
  learningLevel: '8_12',
  language: 'hinglish',
  baselineRun: null,
  comparisonRun: null,
  deltas: null,
  pendingClarification: null,
  socraticStage: 'none',
  activeQuestion: null,
  transcript: '',
  caption: '',
  errorNotice: null,
  conceptBaselineRun: null,
  conceptComparisonRun: null,
  conceptDeltas: null,
};

function toConceptRun(result: SimResult): ConceptSimulationRun {
  const params: Record<string, number> = {};
  for (const [key, value] of Object.entries(result.params)) {
    if (typeof value === 'number' && Number.isFinite(value)) params[key] = value;
  }
  const points = (result.points ?? []).map((point) => {
    const numeric: Record<string, number> = {};
    for (const [key, value] of Object.entries(point)) {
      if (typeof value === 'number' && Number.isFinite(value)) numeric[key] = value;
    }
    return numeric;
  });
  return {
    id: result.id,
    concept: result.concept,
    params,
    metrics: result.metrics,
    durationSeconds: result.durationSeconds,
    points,
    timestamp: result.timestamp,
  };
}

function computeConceptRun(
  concept: string,
  overrides: Record<string, number> = {}
): { run: ConceptSimulationRun | null; result: SimResult | null; error: string | null } {
  const engine = getEngine(concept);
  if (!engine) return { run: null, result: null, error: `No deterministic model is registered for ${concept}.` };
  const params = { ...(engine.defaultParams ?? {}), ...overrides };
  const validation = engine.validate(params);
  if (!validation.valid) return { run: null, result: null, error: validation.errors.join('; ') };
  try {
    const result = engine.compute(params);
    return { run: toConceptRun(result), result, error: null };
  } catch (error) {
    return { run: null, result: null, error: error instanceof Error ? error.message : 'Deterministic model failed.' };
  }
}

export type SimulationAction =
  | { type: 'APPLY_STRUCTURED_ACTION'; payload: StructuredAction }
  | { type: 'CREATE_SIMULATION'; payload: Partial<ProjectileParams> }
  | {
      type: 'MODIFY_PARAMETER';
      payload: {
        param: keyof ProjectileParams;
        operation: 'set' | 'multiply' | 'add';
        value: number;
      };
    }
  | { type: 'SET_LEARNING_LEVEL'; payload: LearningLevel }
  | { type: 'SET_LANGUAGE'; payload: LanguagePreference }
  | { type: 'SET_TRANSCRIPT'; payload: string }
  | { type: 'SET_CAPTION'; payload: string }
  | { type: 'SET_ERROR'; payload: string | null }
  | { type: 'CLEAR_CLARIFICATION' }
  | { type: 'CLEAR_SESSION' };

/**
 * Returns grade-appropriate Socratic question when gravity is modified.
 */
export function getGravitySocraticQuestion(level: LearningLevel): string {
  if (level === '4_7') {
    return 'Gravity kam hui, toh ball aur upar kyun gayi?';
  }
  return 'Gravity half karne se maximum height double kyun hui?';
}

function getParameterQuestion(
  param: keyof ProjectileParams,
  level: LearningLevel,
  language: LanguagePreference = 'hinglish'
): string {
  if (language === 'en') {
    if (param === 'gravity_mps2') {
      return level === '4_7'
        ? 'Gravity decreased, so why did the ball go higher?'
        : 'Why did maximum height double when gravity was halved?';
    }
    if (param === 'speed_mps') {
      return level === '4_7'
        ? 'Speed changed, so how far will the ball go?'
        : 'How did changing speed affect the range?';
    }
    return level === '4_7'
      ? 'Angle changed, so how far will the ball go?'
      : 'How did changing launch angle affect the range?';
  }
  if (param === 'gravity_mps2') return getGravitySocraticQuestion(level);
  if (param === 'speed_mps') return level === '4_7'
    ? 'Speed badli, toh ball kitni door jayegi?'
    : 'Speed badalne se range kaise badli?';
  return level === '4_7'
    ? 'Angle badla, toh ball kitni door jayegi?'
    : 'Angle badalne se range kaise badli?';
}

/**
 * Calculates modified parameters based on delta operation.
 */
export function applyDeltaToParams(
  currentParams: ProjectileParams,
  param: keyof ProjectileParams,
  operation: 'set' | 'multiply' | 'add',
  value: number
): ProjectileParams {
  const updated = { ...currentParams };
  if (operation === 'set') {
    updated[param] = value;
  } else if (operation === 'multiply') {
    updated[param] = updated[param] * value;
  } else if (operation === 'add') {
    updated[param] = updated[param] + value;
  }
  return updated;
}

/**
 * Pure state reducer for ChalkTalk simulation state.
 */
export function simulationReducer(
  state: SimulationState = INITIAL_SIMULATION_STATE,
  action: SimulationAction
): SimulationState {
  switch (action.type) {
    case 'CLEAR_SESSION': {
      return {
        ...INITIAL_SIMULATION_STATE,
        learningLevel: state.learningLevel,
        language: state.language,
      };
    }

    case 'SET_LEARNING_LEVEL': {
      const nextLevel = action.payload;
      let nextQuestion = state.activeQuestion;

      // Adapt active Socratic question if currently awaiting answer
      if (state.activeQuestion && state.comparisonRun) {
        const changedParam = state.baselineRun && state.comparisonRun
          ? (Object.keys(state.baselineRun.params) as Array<keyof ProjectileParams>).find(
              (param) => state.baselineRun!.params[param] !== state.comparisonRun!.params[param]
            )
          : null;
        nextQuestion = getParameterQuestion(changedParam ?? 'gravity_mps2', nextLevel, state.language);
      }

      return {
        ...state,
        learningLevel: nextLevel,
        activeQuestion: nextQuestion,
      };
    }

    case 'SET_LANGUAGE': {
      return {
        ...state,
        language: action.payload,
      };
    }

    case 'SET_TRANSCRIPT': {
      return {
        ...state,
        transcript: action.payload,
      };
    }

    case 'SET_CAPTION': {
      return {
        ...state,
        caption: action.payload,
      };
    }

    case 'SET_ERROR': {
      return {
        ...state,
        errorNotice: action.payload,
      };
    }

    case 'CLEAR_CLARIFICATION': {
      return {
        ...state,
        pendingClarification: null,
      };
    }

    case 'CREATE_SIMULATION': {
      const normalized = normalizeParams(action.payload);
      const validation = validateProjectileParams(normalized);

      if (!validation.valid) {
        return {
          ...state,
          errorNotice: validation.errors.join('; '),
          caption: validation.errors[0],
        };
      }

      const baselineRun = calculateTrajectory(normalized, 'baseline');
      const summary = formatRunSummary(baselineRun, state.learningLevel);

      return {
        ...state,
        baselineRun,
        comparisonRun: null,
        deltas: null,
        pendingClarification: null,
        socraticStage: 'none',
        activeQuestion: null,
        errorNotice: null,
        caption: summary.summaryText,
      };
    }

    case 'MODIFY_PARAMETER': {
      if (!state.baselineRun) {
        return {
          ...state,
          errorNotice: 'Cannot modify parameter before creating a baseline simulation.',
          caption: 'Pehle trajectory create karo.',
        };
      }

      const baseParams = state.comparisonRun?.params ?? state.baselineRun.params;
      const nextParams = applyDeltaToParams(
        baseParams,
        action.payload.param,
        action.payload.operation,
        action.payload.value
      );

      const validation = validateProjectileParams(nextParams);
      if (!validation.valid) {
        return {
          ...state,
          errorNotice: validation.errors.join('; '),
          caption: validation.errors[0],
        };
      }

      const comparisonRun = calculateTrajectory(nextParams, 'comparison');
      const deltas = calculateDeltas(state.baselineRun, comparisonRun);
      const activeQuestion = getParameterQuestion(action.payload.param, state.learningLevel, state.language);

      return {
        ...state,
        comparisonRun,
        deltas,
        pendingClarification: null,
        socraticStage: 'awaiting_answer',
        activeQuestion,
        errorNotice: null,
      };
    }

    case 'APPLY_STRUCTURED_ACTION': {
      const struct = action.payload;

      switch (struct.action_type) {
        case 'create_simulation': {
          const params = normalizeParams(struct.parameters || {});
          const validation = validateProjectileParams(params);

          if (!validation.valid) {
            return {
              ...state,
              pendingClarification: null,
              errorNotice: validation.errors.join('; '),
              caption: struct.spoken_reply || validation.errors[0],
            };
          }

          const baselineRun = calculateTrajectory(params, 'baseline');
          return {
            ...state,
            baselineRun,
            comparisonRun: null,
            deltas: null,
            pendingClarification: null,
            socraticStage: 'none',
            activeQuestion: null,
            errorNotice: null,
            caption: struct.spoken_reply,
            conceptBaselineRun: null,
            conceptComparisonRun: null,
            conceptDeltas: null,
          };
        }

        case 'modify_parameter': {
          if (!state.baselineRun) {
            return {
              ...state,
              pendingClarification: null,
              errorNotice: 'No baseline simulation exists to modify.',
              caption: struct.spoken_reply || 'Pehle launch command bolo.',
            };
          }

          const activeBaseParams = state.comparisonRun?.params ?? state.baselineRun.params;
          let nextParams: ProjectileParams;
          if (struct.delta) {
            nextParams = applyDeltaToParams(
              activeBaseParams,
              struct.delta.param,
              struct.delta.operation,
              struct.delta.value
            );
          } else if (struct.parameters) {
            nextParams = {
              ...activeBaseParams,
              ...struct.parameters,
            };
          } else {
            return state;
          }

          const validation = validateProjectileParams(nextParams);
          if (!validation.valid) {
            return {
              ...state,
              pendingClarification: null,
              errorNotice: validation.errors.join('; '),
              caption: struct.spoken_reply || validation.errors[0],
            };
          }

          const comparisonRun = calculateTrajectory(nextParams, 'comparison');
          const deltas = calculateDeltas(state.baselineRun, comparisonRun);
          const changedParam = struct.delta?.param ??
            (Object.keys(nextParams) as Array<keyof ProjectileParams>).find(
              (param) => nextParams[param] !== activeBaseParams[param]
            ) ?? 'gravity_mps2';
          const activeQuestion =
            struct.socratic?.next_question ??
            getParameterQuestion(changedParam, state.learningLevel, state.language);

          return {
            ...state,
            comparisonRun,
            deltas,
            pendingClarification: null,
            socraticStage: 'awaiting_answer',
            activeQuestion,
            errorNotice: null,
            caption: struct.spoken_reply,
            conceptBaselineRun: null,
            conceptComparisonRun: null,
            conceptDeltas: null,
          };
        }

        case 'create_concept_simulation': {
          const computed = computeConceptRun(struct.concept, struct.conceptParameters ?? {});
          if (!computed.run) {
            return { ...state, errorNotice: computed.error, caption: computed.error ?? struct.spoken_reply };
          }
          const engine = getEngine(struct.concept);
          return {
            ...state,
            conceptBaselineRun: computed.run,
            conceptComparisonRun: null,
            conceptDeltas: null,
            pendingClarification: null,
            socraticStage: 'none',
            activeQuestion: null,
            errorNotice: null,
            caption: engine?.summaryText(computed.result!, state.learningLevel, state.language) ?? struct.spoken_reply,
          };
        }

        case 'modify_concept_parameter': {
          if (!state.conceptBaselineRun) {
            return { ...state, errorNotice: 'No concept simulation exists to modify.', caption: struct.spoken_reply };
          }
          const baseParams = state.conceptComparisonRun?.params ?? state.conceptBaselineRun.params;
          const delta = struct.conceptDelta;
          if (!delta) return { ...state, caption: struct.spoken_reply };
          const nextParams = { ...baseParams };
          const current = nextParams[delta.param] ?? 0;
          nextParams[delta.param] = delta.operation === 'set'
            ? delta.value
            : delta.operation === 'multiply'
              ? current * delta.value
              : current + delta.value;
          const computed = computeConceptRun(struct.concept, nextParams);
          if (!computed.run || !computed.result) {
            return { ...state, errorNotice: computed.error, caption: computed.error ?? struct.spoken_reply };
          }
          const engine = getEngine(struct.concept);
          const baselineResult = {
            ...state.conceptBaselineRun,
            params: state.conceptBaselineRun.params,
            metrics: state.conceptBaselineRun.metrics,
            points: state.conceptBaselineRun.points,
          } as SimResult;
          const deltas = engine?.diff(baselineResult, computed.result) ?? null;
          return {
            ...state,
            conceptComparisonRun: computed.run,
            conceptDeltas: deltas,
            socraticStage: 'awaiting_answer',
            activeQuestion: struct.socratic?.next_question ?? engine?.socraticPrompt(state.learningLevel, delta.param) ?? null,
            errorNotice: null,
            caption: engine?.summaryText(computed.result, state.learningLevel, state.language) ?? struct.spoken_reply,
          };
        }

        case 'clarify': {
          // Never mutate baselineRun or comparisonRun!
          return {
            ...state,
            pendingClarification: {
              field: struct.ambiguity.field ?? 'unclear_speech',
              candidates: struct.ambiguity.candidates,
              original_utterance: state.transcript,
              prompt: struct.ambiguity.question ?? struct.spoken_reply,
            },
            caption: struct.spoken_reply,
          };
        }

        case 'answer_socratic': {
          if (!struct.socratic) {
            return {
              ...state,
              caption: struct.spoken_reply,
            };
          }

          const { bucket, feedback, next_question, is_resolved } = struct.socratic;

          if (bucket === 'unclear_audio') {
            // Preserve simulation state, only ask to repeat
            return {
              ...state,
              caption: feedback || struct.spoken_reply,
            };
          }

          let nextStage: SimulationState['socraticStage'] = state.socraticStage;
          if (is_resolved) {
            nextStage = 'mastered';
          } else if (bucket === 'known_misconception') {
            nextStage = 'hint_given';
          } else if (bucket === 'circular_restatement') {
            nextStage = 'awaiting_answer';
          }

          return {
            ...state,
            socraticStage: nextStage,
            activeQuestion: is_resolved ? null : (next_question ?? state.activeQuestion),
            caption: feedback || struct.spoken_reply,
            errorNotice: null,
          };
        }

        case 'unsupported': {
          return {
            ...state,
            caption: struct.spoken_reply,
          };
        }

        default:
          return state;
      }
    }

    default:
      return state;
  }
}
