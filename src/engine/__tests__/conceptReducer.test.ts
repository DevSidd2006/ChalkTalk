import { describe, expect, it } from 'vitest';
import { INITIAL_SIMULATION_STATE, simulationReducer } from '../reducer';
import { registerDefaultConcepts } from '../../simulations';

registerDefaultConcepts();

describe('generic deterministic concept actions', () => {
  it('computes a registered wave model without using projectile parameters', () => {
    const state = simulationReducer(INITIAL_SIMULATION_STATE, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'create_concept_simulation',
        concept: 'sinusoidal_wave',
        learning_level: '8_12',
        parameters: null,
        conceptParameters: { frequency_hz: 2 },
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: 'Wave model ready.',
      },
    });

    expect(state.baselineRun).toBeNull();
    expect(state.conceptBaselineRun?.concept).toBe('sinusoidal_wave');
    expect(state.conceptBaselineRun?.params.frequency_hz).toBe(2);
    expect(state.conceptBaselineRun?.metrics.wave_speed_mps).toBe(8);
  });

  it('computes a comparison and metric delta for a concept parameter change', () => {
    const created = simulationReducer(INITIAL_SIMULATION_STATE, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'create_concept_simulation',
        concept: 'simple_pendulum',
        learning_level: '8_12',
        parameters: null,
        conceptParameters: {},
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: 'Pendulum ready.',
      },
    });
    const changed = simulationReducer(created, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'modify_concept_parameter',
        concept: 'simple_pendulum',
        learning_level: '8_12',
        parameters: null,
        conceptDelta: { param: 'length_m', operation: 'multiply', value: 2 },
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: 'Length doubled.',
      },
    });

    expect(changed.conceptComparisonRun?.params.length_m).toBe(2);
    expect(changed.conceptDeltas?.period_s).toBeGreaterThan(0);
    expect(changed.activeQuestion).toContain('period');
  });
});
