import { describe, it, expect } from 'vitest';
import { calculatePlateCollision, formatPlateSummary } from '../plateTectonics';
import { calculateTrigCircle, formatTrigSummary } from '../trigonometry';
import { calculateAtomStructure, formatAtomSummary } from '../bohrAtom';
import { simulationReducer, INITIAL_SIMULATION_STATE } from '../reducer';

describe('Multi-Subject Science & Math Engines', () => {
  it('calculates Geography Himalayan plate collision accurately (idea.md)', () => {
    // 5 cm/year convergence for 50 Myr
    const run = calculatePlateCollision({
      convergence_speed_cm_yr: 5.0,
      duration_myr: 50.0,
    });

    // Elevation should be around Mt. Everest ~8848m
    expect(run.mountain_height_m).toBe(8848);
    expect(run.shortening_km).toBe(2500);
    expect(run.uplift_rate_mm_yr).toBeGreaterThan(0);

    const summary = formatPlateSummary(run, '8_12');
    expect(summary).toContain('8848');
  });

  it('calculates Mathematics Trigonometric unit circle values accurately', () => {
    // 30 degrees: sin(30) = 0.5, cos(30) ~ 0.866
    const trig30 = calculateTrigCircle({ angle_deg: 30 });
    expect(trig30.sin_val).toBe(0.5);
    expect(trig30.cos_val).toBe(0.866);

    // 90 degrees: sin(90) = 1, cos(90) = 0
    const trig90 = calculateTrigCircle({ angle_deg: 90 });
    expect(trig90.sin_val).toBe(1);
    expect(trig90.cos_val).toBe(0);

    const summary = formatTrigSummary(trig30, '4_7');
    expect(summary).toContain('30°');
  });

  it('calculates Chemistry Bohr atomic electron configuration correctly', () => {
    // Carbon (Z = 6): 2 electrons in K shell, 4 in L shell
    const carbon = calculateAtomStructure({ atomic_number: 6 });
    expect(carbon.protons).toBe(6);
    expect(carbon.electronShells).toEqual([2, 4]);
    expect(carbon.valence_electrons).toBe(4);

    // Sodium (Z = 11): 2 in K, 8 in L, 1 in M
    const sodium = calculateAtomStructure({ atomic_number: 11 });
    expect(sodium.protons).toBe(11);
    expect(sodium.electronShells).toEqual([2, 8, 1]);
    expect(sodium.valence_electrons).toBe(1);

    const summary = formatAtomSummary(carbon, '8_12');
    expect(summary).toContain('Carbon');
  });

  it('handles multi-subject structured actions in simulationReducer', () => {
    // 1. Geography plate collision action
    const stateGeo = simulationReducer(INITIAL_SIMULATION_STATE, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'create_simulation',
        concept: 'plate_collision',
        learning_level: '8_12',
        parameters: { convergence_speed_cm_yr: 5.0, duration_myr: 50.0 },
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: 'Himalayas plate collision simulation ready.',
      },
    });

    expect(stateGeo.activeSubject).toBe('geography');
    expect(stateGeo.plateRun).not.toBeNull();
    expect(stateGeo.plateRun?.mountain_height_m).toBe(8848);
    expect(stateGeo.activeQuestion).toContain('Continental crust');

    // 2. Math unit circle action
    const stateMath = simulationReducer(stateGeo, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'create_simulation',
        concept: 'trig_unit_circle',
        learning_level: '8_12',
        parameters: { angle_deg: 45 },
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: 'Trig unit circle ready.',
      },
    });

    expect(stateMath.activeSubject).toBe('mathematics');
    expect(stateMath.trigRun).not.toBeNull();
    expect(stateMath.trigRun?.sin_val).toBe(0.707);

    // 3. Chemistry Bohr atom action
    const stateChem = simulationReducer(stateMath, {
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'create_simulation',
        concept: 'bohr_atom',
        learning_level: '8_12',
        parameters: { atomic_number: 6 },
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: 'Carbon atom structure ready.',
      },
    });

    expect(stateChem.activeSubject).toBe('chemistry');
    expect(stateChem.atomRun).not.toBeNull();
    expect(stateChem.atomRun?.electronShells).toEqual([2, 4]);
  });
});
