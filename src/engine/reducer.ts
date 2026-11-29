import {
  SimulationState,
  StructuredAction,
  LearningLevel,
  LanguagePreference,
  ProjectileParams,
  CoreSubject,
  PlateParams,
  TrigParams,
  AtomParams,
} from '../contracts/chalktalk';
import {
  calculateTrajectory,
  calculateDeltas,
  normalizeParams,
  validateProjectileParams,
  formatRunSummary,
} from './projectile';
import {
  calculatePlateCollision,
  formatPlateSummary,
  getPlateSocraticQuestion,
} from './plateTectonics';
import {
  calculateTrigCircle,
  formatTrigSummary,
  getTrigSocraticQuestion,
} from './trigonometry';
import {
  calculateAtomStructure,
  formatAtomSummary,
  getAtomSocraticQuestion,
} from './bohrAtom';

export const INITIAL_SIMULATION_STATE: SimulationState = {
  activeSubject: 'physics',
  learningLevel: '8_12',
  language: 'hinglish',
  baselineRun: null,
  comparisonRun: null,
  plateRun: null,
  trigRun: null,
  atomRun: null,
  deltas: null,
  pendingClarification: null,
  socraticStage: 'none',
  activeQuestion: null,
  transcript: '',
  caption: '',
  errorNotice: null,
};

export type SimulationAction =
  | { type: 'APPLY_STRUCTURED_ACTION'; payload: StructuredAction }
  | { type: 'SET_SUBJECT'; payload: CoreSubject }
  | { type: 'CREATE_SIMULATION'; payload: Partial<ProjectileParams> }
  | { type: 'CREATE_PLATE_SIMULATION'; payload?: Partial<PlateParams> }
  | { type: 'CREATE_TRIG_SIMULATION'; payload?: Partial<TrigParams> }
  | { type: 'CREATE_ATOM_SIMULATION'; payload?: Partial<AtomParams> }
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
 * Pure state reducer for ChalkTalk multi-subject simulation state.
 */
export function simulationReducer(
  state: SimulationState = INITIAL_SIMULATION_STATE,
  action: SimulationAction
): SimulationState {
  switch (action.type) {
    case 'CLEAR_SESSION': {
      return {
        ...INITIAL_SIMULATION_STATE,
        activeSubject: state.activeSubject,
        learningLevel: state.learningLevel,
        language: state.language,
      };
    }

    case 'SET_SUBJECT': {
      return {
        ...state,
        activeSubject: action.payload,
        errorNotice: null,
      };
    }

    case 'SET_LEARNING_LEVEL': {
      const nextLevel = action.payload;
      let nextQuestion = state.activeQuestion;

      if (state.activeQuestion) {
        if (state.activeSubject === 'physics' && state.comparisonRun) {
          nextQuestion = getGravitySocraticQuestion(nextLevel);
        } else if (state.activeSubject === 'geography' && state.plateRun) {
          nextQuestion = getPlateSocraticQuestion(nextLevel);
        } else if (state.activeSubject === 'mathematics' && state.trigRun) {
          nextQuestion = getTrigSocraticQuestion(nextLevel);
        } else if (state.activeSubject === 'chemistry' && state.atomRun) {
          nextQuestion = getAtomSocraticQuestion(nextLevel);
        }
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

    // 1. Physics: Projectile Motion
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
        activeSubject: 'physics',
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

    // 2. Geography: Himalayan Plate Collision (idea.md)
    case 'CREATE_PLATE_SIMULATION': {
      const plateRun = calculatePlateCollision(action.payload);
      const summary = formatPlateSummary(plateRun, state.learningLevel);
      const socratic = getPlateSocraticQuestion(state.learningLevel);

      return {
        ...state,
        activeSubject: 'geography',
        plateRun,
        pendingClarification: null,
        socraticStage: 'awaiting_answer',
        activeQuestion: socratic,
        errorNotice: null,
        caption: summary,
      };
    }

    // 3. Mathematics: Trigonometry Unit Circle & Sine Wave
    case 'CREATE_TRIG_SIMULATION': {
      const trigRun = calculateTrigCircle(action.payload);
      const summary = formatTrigSummary(trigRun, state.learningLevel);
      const socratic = getTrigSocraticQuestion(state.learningLevel);

      return {
        ...state,
        activeSubject: 'mathematics',
        trigRun,
        pendingClarification: null,
        socraticStage: 'awaiting_answer',
        activeQuestion: socratic,
        errorNotice: null,
        caption: summary,
      };
    }

    // 4. Chemistry: Bohr Atomic Model & Electron Configuration
    case 'CREATE_ATOM_SIMULATION': {
      const atomRun = calculateAtomStructure(action.payload);
      const summary = formatAtomSummary(atomRun, state.learningLevel);
      const socratic = getAtomSocraticQuestion(state.learningLevel);

      return {
        ...state,
        activeSubject: 'chemistry',
        atomRun,
        pendingClarification: null,
        socraticStage: 'awaiting_answer',
        activeQuestion: socratic,
        errorNotice: null,
        caption: summary,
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

      const baseParams = state.baselineRun.params;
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
      const activeQuestion = getGravitySocraticQuestion(state.learningLevel);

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
          if (struct.concept === 'plate_collision') {
            const plateRun = calculatePlateCollision(struct.parameters as any);
            return {
              ...state,
              activeSubject: 'geography',
              plateRun,
              pendingClarification: null,
              socraticStage: 'awaiting_answer',
              activeQuestion: getPlateSocraticQuestion(state.learningLevel),
              errorNotice: null,
              caption: struct.spoken_reply || formatPlateSummary(plateRun, state.learningLevel),
            };
          }

          if (struct.concept === 'trig_unit_circle') {
            const trigRun = calculateTrigCircle(struct.parameters as any);
            return {
              ...state,
              activeSubject: 'mathematics',
              trigRun,
              pendingClarification: null,
              socraticStage: 'awaiting_answer',
              activeQuestion: getTrigSocraticQuestion(state.learningLevel),
              errorNotice: null,
              caption: struct.spoken_reply || formatTrigSummary(trigRun, state.learningLevel),
            };
          }

          if (struct.concept === 'bohr_atom') {
            const atomRun = calculateAtomStructure(struct.parameters as any);
            return {
              ...state,
              activeSubject: 'chemistry',
              atomRun,
              pendingClarification: null,
              socraticStage: 'awaiting_answer',
              activeQuestion: getAtomSocraticQuestion(state.learningLevel),
              errorNotice: null,
              caption: struct.spoken_reply || formatAtomSummary(atomRun, state.learningLevel),
            };
          }

          // Default: Projectile motion
          const params = normalizeParams((struct.parameters as Partial<ProjectileParams>) || {});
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
            activeSubject: 'physics',
            baselineRun,
            comparisonRun: null,
            deltas: null,
            pendingClarification: null,
            socraticStage: 'none',
            activeQuestion: null,
            errorNotice: null,
            caption: struct.spoken_reply,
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

          let nextParams: ProjectileParams;
          if (struct.delta) {
            nextParams = applyDeltaToParams(
              state.baselineRun.params,
              struct.delta.param,
              struct.delta.operation,
              struct.delta.value
            );
          } else if (struct.parameters) {
            nextParams = {
              ...state.baselineRun.params,
              ...(struct.parameters as Partial<ProjectileParams>),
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
          const activeQuestion = getGravitySocraticQuestion(state.learningLevel);

          return {
            ...state,
            comparisonRun,
            deltas,
            pendingClarification: null,
            socraticStage: 'awaiting_answer',
            activeQuestion,
            errorNotice: null,
            caption: struct.spoken_reply,
          };
        }

        case 'clarify': {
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
