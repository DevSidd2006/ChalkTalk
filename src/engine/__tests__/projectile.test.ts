import { describe, it, expect } from 'vitest';
import {
  calculateTrajectory,
  calculateDeltas,
  validateProjectileParams,
  roundTo,
  formatRunSummary,
  getQualitativeComparison,
} from '../projectile';
import {
  simulationReducer,
  INITIAL_SIMULATION_STATE,
  getGravitySocraticQuestion,
} from '../reducer';
import { StructuredAction } from '../../contracts/chalktalk';

describe('Projectile Physics Kernel', () => {
  it('calculates exact baseline trajectory for u=20, θ=45°, g=9.8', () => {
    const baseline = calculateTrajectory({
      speed_mps: 20,
      angle_deg: 45,
      gravity_mps2: 9.8,
    });

    // Verification vectors from prompt.md and REPORT.md:
    // Range ~ 40.8 m, Max Height ~ 10.2 m, Flight Time ~ 2.89 s
    expect(roundTo(baseline.range_m, 1)).toBe(40.8);
    expect(roundTo(baseline.max_height_m, 1)).toBe(10.2);
    expect(roundTo(baseline.flight_time_s, 2)).toBe(2.89);

    // Number of points must be >= 80 for smooth animation
    expect(baseline.points.length).toBeGreaterThanOrEqual(80);

    // Verify initial and terminal conditions
    const firstPt = baseline.points[0];
    const lastPt = baseline.points[baseline.points.length - 1];

    expect(firstPt.x).toBe(0);
    expect(firstPt.y).toBe(0);
    expect(roundTo(lastPt.x, 1)).toBe(40.8);
    expect(roundTo(lastPt.y, 1)).toBe(0);
  });

  it('calculates exact modified trajectory for g=4.9 (half gravity)', () => {
    const baseline = calculateTrajectory({
      speed_mps: 20,
      angle_deg: 45,
      gravity_mps2: 9.8,
    });

    const modified = calculateTrajectory(
      {
        speed_mps: 20,
        angle_deg: 45,
        gravity_mps2: 4.9,
      },
      'comparison'
    );

    // When gravity is halved: Range doubles (~81.6m), Height doubles (~20.4m), Time doubles (~5.77s)
    expect(roundTo(modified.range_m, 1)).toBe(81.6);
    expect(roundTo(modified.max_height_m, 1)).toBe(20.4);
    expect(roundTo(modified.flight_time_s, 2)).toBe(5.77);

    // Verify deltas
    const deltas = calculateDeltas(baseline, modified);
    expect(roundTo(deltas.range_diff_m, 1)).toBe(40.8);
    expect(roundTo(deltas.max_height_diff_m, 1)).toBe(10.2);
    expect(roundTo(deltas.flight_time_diff_s, 2)).toBe(2.89);
  });

  it('validates domain guardrails and rejects invalid inputs', () => {
    expect(validateProjectileParams({ speed_mps: Infinity }).valid).toBe(false);
    expect(validateProjectileParams({ angle_deg: Infinity }).valid).toBe(false);
    expect(validateProjectileParams({ gravity_mps2: Infinity }).valid).toBe(false);
    // Speed <= 0
    expect(validateProjectileParams({ speed_mps: 0 }).valid).toBe(false);
    expect(validateProjectileParams({ speed_mps: -10 }).valid).toBe(false);

    // Angle <= 0 or > 90
    expect(validateProjectileParams({ angle_deg: 0 }).valid).toBe(false);
    expect(validateProjectileParams({ angle_deg: -5 }).valid).toBe(false);
    expect(validateProjectileParams({ angle_deg: 91 }).valid).toBe(false);
    expect(validateProjectileParams({ angle_deg: 90 }).valid).toBe(true);

    // Gravity <= 0
    expect(validateProjectileParams({ gravity_mps2: 0 }).valid).toBe(false);
    expect(validateProjectileParams({ gravity_mps2: -9.8 }).valid).toBe(false);

    // Valid parameters
    expect(
      validateProjectileParams({
        speed_mps: 25,
        angle_deg: 30,
        gravity_mps2: 9.8,
      }).valid
    ).toBe(true);
  });

  it('formats summaries for Classes 4–7 (qualitative) and 8–12 (quantitative)', () => {
    const run = calculateTrajectory({
      speed_mps: 20,
      angle_deg: 45,
      gravity_mps2: 9.8,
    });

    const summaryYounger = formatRunSummary(run, '4_7');
    const summaryOlder = formatRunSummary(run, '8_12');

    expect(summaryYounger.summaryText).toContain('Dekho kitni door');
    expect(summaryOlder.summaryText).toContain('Range 40.8 metres hai');
  });

  it('produces correct qualitative badges for comparison', () => {
    const baseline = calculateTrajectory({
      speed_mps: 20,
      angle_deg: 45,
      gravity_mps2: 9.8,
    });

    const modified = calculateTrajectory(
      {
        speed_mps: 20,
        angle_deg: 45,
        gravity_mps2: 4.9,
      },
      'comparison'
    );

    const badges = getQualitativeComparison(baseline, modified);
    expect(badges.heightBadge).toBe('Higher');
    expect(badges.rangeBadge).toBe('Farther');
    expect(badges.timeBadge).toBe('Slower Fall');
  });
});

describe('Simulation State Reducer', () => {
  it('handles create_simulation structured action cleanly', () => {
    const action: StructuredAction = {
      action_type: 'create_simulation',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: { speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 },
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: '45 degrees par launch kiya. Range 40.8 metres hai.',
    };

    const state = simulationReducer(INITIAL_SIMULATION_STATE, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: action,
    });

    expect(state.baselineRun).not.toBeNull();
    expect(state.comparisonRun).toBeNull();
    expect(state.deltas).toBeNull();
    expect(roundTo(state.baselineRun!.range_m, 1)).toBe(40.8);
    expect(state.caption).toBe('45 degrees par launch kiya. Range 40.8 metres hai.');
  });

  it('handles modify_parameter (gravity aadhi) and triggers Socratic question', () => {
    // 1. Establish baseline
    const baseAction: StructuredAction = {
      action_type: 'create_simulation',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: { speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 },
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Launch successful.',
    };
    const state1 = simulationReducer(INITIAL_SIMULATION_STATE, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: baseAction,
    });

    // 2. Modify parameter: gravity half
    const modifyAction: StructuredAction = {
      action_type: 'modify_parameter',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: null,
      delta: { param: 'gravity_mps2', operation: 'multiply', value: 0.5 },
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Gravity half kar raha hoon.',
    };
    const state2 = simulationReducer(state1, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: modifyAction,
    });

    // Baseline must be preserved!
    expect(state2.baselineRun).not.toBeNull();
    expect(roundTo(state2.baselineRun!.params.gravity_mps2, 1)).toBe(9.8);

    // Comparison run must be populated
    expect(state2.comparisonRun).not.toBeNull();
    expect(roundTo(state2.comparisonRun!.params.gravity_mps2, 1)).toBe(4.9);
    expect(roundTo(state2.comparisonRun!.range_m, 1)).toBe(81.6);
    expect(state2.deltas).not.toBeNull();
    expect(roundTo(state2.deltas!.range_diff_m, 1)).toBe(40.8);

    // Socratic question triggered for 8-12
    expect(state2.socraticStage).toBe('awaiting_answer');
    expect(state2.activeQuestion).toBe(getGravitySocraticQuestion('8_12'));
  });

  it('adapts Socratic question appropriately for learning level 4-7', () => {
    const state0 = {
      ...INITIAL_SIMULATION_STATE,
      learningLevel: '4_7' as const,
    };

    const baseAction: StructuredAction = {
      action_type: 'create_simulation',
      concept: 'projectile_motion',
      learning_level: '4_7',
      parameters: { speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 },
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Ball launch ki.',
    };
    const state1 = simulationReducer(state0, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: baseAction,
    });

    const modifyAction: StructuredAction = {
      action_type: 'modify_parameter',
      concept: 'projectile_motion',
      learning_level: '4_7',
      parameters: null,
      delta: { param: 'gravity_mps2', operation: 'multiply', value: 0.5 },
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Gravity kam kar di.',
    };
    const state2 = simulationReducer(state1, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: modifyAction,
    });

    expect(state2.activeQuestion).toBe('Gravity kam hui, toh ball aur upar kyun gayi?');
  });

  it('never mutates simulation runs on clarify action (ambiguity guardrail)', () => {
    const baseAction: StructuredAction = {
      action_type: 'create_simulation',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: { speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 },
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Launch successful.',
    };
    const state1 = simulationReducer(INITIAL_SIMULATION_STATE, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: baseAction,
    });

    const clarifyAction: StructuredAction = {
      action_type: 'clarify',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: null,
      delta: null,
      ambiguity: {
        is_ambiguous: true,
        field: 'speed_mps',
        candidates: [],
        question: 'Speed kitni badhani hai?',
      },
      socratic: null,
      spoken_reply: 'Speed kitni badhani hai?',
    };

    const state2 = simulationReducer(state1, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: clarifyAction,
    });

    // Verification: baseline is unchanged!
    expect(state2.baselineRun).toEqual(state1.baselineRun);
    expect(state2.comparisonRun).toBeNull();
    expect(state2.pendingClarification).not.toBeNull();
    expect(state2.pendingClarification?.prompt).toBe('Speed kitni badhani hai?');
    expect(state2.caption).toBe('Speed kitni badhani hai?');
  });

  it('handles Socratic response evaluation: misconception nudge vs mastery', () => {
    // 1. Initial awaiting state
    const readyState = {
      ...INITIAL_SIMULATION_STATE,
      socraticStage: 'awaiting_answer' as const,
      activeQuestion: 'Gravity half karne se maximum height double kyun hui?',
    };

    // 2. Misconception response ("Ball halki ho gayi")
    const misconceptionAction: StructuredAction = {
      action_type: 'answer_socratic',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: {
        bucket: 'known_misconception',
        feedback: 'Ball ka mass wahi hai. Gravity mein kya badla?',
        next_question: 'Gravity mein kya badla?',
        is_resolved: false,
      },
      spoken_reply: 'Ball ka mass wahi hai. Gravity mein kya badla?',
    };

    const stateMisconception = simulationReducer(readyState, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: misconceptionAction,
    });

    expect(stateMisconception.socraticStage).toBe('hint_given');
    expect(stateMisconception.caption).toBe('Ball ka mass wahi hai. Gravity mein kya badla?');

    // 3. Correct causal explanation ("Downward pull kam ho gaya")
    const correctAction: StructuredAction = {
      action_type: 'answer_socratic',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: {
        bucket: 'causal_mechanism',
        feedback: 'Bilkul sahi! Downward pull kam hua.',
        next_question: null,
        is_resolved: true,
      },
      spoken_reply: 'Bilkul sahi! Downward pull kam hua.',
    };

    const stateMastered = simulationReducer(stateMisconception, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: correctAction,
    });

    expect(stateMastered.socraticStage).toBe('mastered');
    expect(stateMastered.activeQuestion).toBeNull();
    expect(stateMastered.caption).toBe('Bilkul sahi! Downward pull kam hua.');
  });

  it('preserves simulation state on unclear_audio socratic bucket', () => {
    const readyState = {
      ...INITIAL_SIMULATION_STATE,
      baselineRun: calculateTrajectory({ speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 }),
      comparisonRun: calculateTrajectory({ speed_mps: 20, angle_deg: 45, gravity_mps2: 4.9 }, 'comparison'),
      socraticStage: 'awaiting_answer' as const,
      activeQuestion: 'Gravity half karne se maximum height double kyun hui?',
    };

    const unclearAction: StructuredAction = {
      action_type: 'answer_socratic',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: {
        bucket: 'unclear_audio',
        feedback: 'Aapki awaaz saaf nahi aayi. Dobara bolein?',
        next_question: null,
        is_resolved: false,
      },
      spoken_reply: 'Aapki awaaz saaf nahi aayi. Dobara bolein?',
    };

    const nextState = simulationReducer(readyState, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: unclearAction,
    });

    expect(nextState.baselineRun).toEqual(readyState.baselineRun);
    expect(nextState.comparisonRun).toEqual(readyState.comparisonRun);
    expect(nextState.socraticStage).toBe('awaiting_answer');
    expect(nextState.activeQuestion).toBe(readyState.activeQuestion);
    expect(nextState.caption).toBe('Aapki awaaz saaf nahi aayi. Dobara bolein?');
  });

  it('rejects invalid modification values (e.g. gravity <= 0) without breaking simulation state', () => {
    const baseAction: StructuredAction = {
      action_type: 'create_simulation',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: { speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 },
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Launch successful.',
    };
    const state1 = simulationReducer(INITIAL_SIMULATION_STATE, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: baseAction,
    });

    // Attempt invalid modification: gravity zero
    const invalidModifyAction: StructuredAction = {
      action_type: 'modify_parameter',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: { gravity_mps2: 0 },
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Gravity must be greater than 0.',
    };

    const state2 = simulationReducer(state1, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: invalidModifyAction,
    });

    // Baseline is preserved, comparison is not created with invalid data
    expect(state2.baselineRun).not.toBeNull();
    expect(state2.comparisonRun).toBeNull();
    expect(state2.errorNotice).toContain('Gravity must be greater than 0');
  });

  it('resets everything on clearSession action', () => {
    const baseAction: StructuredAction = {
      action_type: 'create_simulation',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: { speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 },
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Launch successful.',
    };
    const state1 = simulationReducer(INITIAL_SIMULATION_STATE, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: baseAction,
    });

    const cleared = simulationReducer(state1, { type: 'CLEAR_SESSION' });

    expect(cleared.baselineRun).toBeNull();
    expect(cleared.comparisonRun).toBeNull();
    expect(cleared.deltas).toBeNull();
    expect(cleared.caption).toBe('');
    expect(cleared.socraticStage).toBe('none');
  });
});
