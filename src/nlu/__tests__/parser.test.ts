import { describe, expect, it } from 'vitest';
import type { ProjectileParams } from '../../contracts/chalktalk.ts';
import { runLocalFallback } from '../localFallback.ts';
import { enforceShortReply, parseStructuredAction } from '../parser.ts';

const BASELINE_PARAMS: ProjectileParams = {
  speed_mps: 20,
  angle_deg: 45,
  gravity_mps2: 9.8,
};

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

describe('parser.ts — StructuredAction validation', () => {
  it('recognizes conceptual topics in the zero-key fallback', () => {
    const pythagoras = runLocalFallback({
      transcript: 'Pythagoras theorem visually samjhao',
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
    });
    expect(pythagoras.action_type).toBe('unsupported');
    expect(pythagoras.concept).toBe('pythagorean_theorem');

    const photosynthesis = runLocalFallback({
      transcript: 'Photosynthesis ka animation dikhao',
      learningLevel: '4_7',
      language: 'hinglish',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
    });
    expect(photosynthesis.action_type).toBe('unsupported');
    expect(photosynthesis.concept).toBe('photosynthesis');
  });

  it('keeps conceptual follow-ups on the current topic offline', () => {
    const action = runLocalFallback({
      transcript: 'Why does this happen?',
      learningLevel: '8_12',
      language: 'en',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
      currentConcept: 'photosynthesis',
    });
    expect(action.action_type).toBe('unsupported');
    expect(action.concept).toBe('photosynthesis');
  });

  it('routes pendulum and wave requests to distinct concepts', () => {
    const pendulum = runLocalFallback({ transcript: 'Explain a pendulum', learningLevel: '8_12', language: 'en', currentParams: null, pendingClarification: null, activeQuestion: null });
    const wave = runLocalFallback({ transcript: 'Show a sinusoidal wave', learningLevel: '8_12', language: 'en', currentParams: null, pendingClarification: null, activeQuestion: null });
    expect(pendulum.concept).toBe('simple_pendulum');
    expect(wave.concept).toBe('sinusoidal_wave');
  });

  it('creates a bounded deterministic visual spec for arbitrary function graphs', () => {
    const action = runLocalFallback({
      transcript: 'Plot y = 1 / x and show the graph',
      learningLevel: '8_12',
      language: 'en',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
    });
    expect(action.concept).toBe('function_graph');
    expect(action.visual).toEqual({ kind: 'function_graph', expression: '1/x', minX: -6, maxX: 6 });
  });

  it('routes a numeric follow-up to a registered concept parameter', () => {
    const action = runLocalFallback({
      transcript: 'Set frequency to 2',
      learningLevel: '8_12',
      language: 'en',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
      currentConcept: 'sinusoidal_wave',
    });
    expect(action.action_type).toBe('modify_concept_parameter');
    expect(action.conceptDelta).toEqual({ param: 'frequency_hz', operation: 'set', value: 2 });
  });

  it('preserves only bounded function-graph visual metadata from model output', () => {
    const action = parseStructuredAction({
      action_type: 'unsupported',
      concept: 'function_graph',
      visual: { kind: 'function_graph', expression: 'sin(x)', minX: -4, maxX: 4 },
      spoken_reply: 'Plotting the function',
    }, '8_12');
    expect(action.visual?.expression).toBe('sin(x)');
    expect(action.visual?.minX).toBe(-4);
  });

  it('keeps validated board actions while rejecting malformed ones', () => {
    const action = parseStructuredAction({
      action_type: 'unsupported',
      concept: 'reflection',
      board_actions: [
        { type: 'object.highlight', target: 'incident-ray', color: '#fbbf24' },
        { type: 'object.update', target: 'incident-ray', patches: { style: { opacity: 0.8 } } },
        { type: 'object.update', target: '', patches: {} },
      ],
      spoken_reply: 'I will highlight that ray.',
    }, '8_12');
    expect(action.boardActions).toHaveLength(2);
  });

  it('parses valid fenced JSON and enforces < 10 words on spoken_reply', () => {
    const raw = `\`\`\`json
    {
      "action_type": "create_simulation",
      "concept": "projectile_motion",
      "learning_level": "8_12",
      "parameters": { "speed_mps": 20, "angle_deg": 45, "gravity_mps2": 9.8 },
      "delta": null,
      "ambiguity": { "is_ambiguous": false, "field": null, "candidates": [], "question": null },
      "socratic": null,
      "spoken_reply": "45 degrees par ball ko launch kar diya hai aur range 40.8 metres hai"
    }
    \`\`\``;

    const action = parseStructuredAction(raw, '8_12');
    expect(action.action_type).toBe('create_simulation');
    expect(action.parameters).toEqual(BASELINE_PARAMS);
    expect(wordCount(action.spoken_reply)).toBeLessThan(10);
  });

  it('rejects invalid physics bounds (gravity <= 0, angle > 90) into clarify', () => {
    const zeroGravity = parseStructuredAction(
      {
        action_type: 'modify_parameter',
        learning_level: '8_12',
        delta: { param: 'gravity_mps2', operation: 'set', value: 0 },
        spoken_reply: 'Gravity zero kar raha hoon.',
      },
      '8_12'
    );
    expect(zeroGravity.action_type).toBe('clarify');
    expect(zeroGravity.delta).toBeNull();
    expect(zeroGravity.ambiguity.is_ambiguous).toBe(true);

    const invalidAngle = parseStructuredAction(
      {
        action_type: 'create_simulation',
        learning_level: '8_12',
        parameters: { speed_mps: 20, angle_deg: 120, gravity_mps2: 9.8 },
        spoken_reply: 'Launching at 120 degrees.',
      },
      '8_12'
    );
    expect(invalidAngle.action_type).toBe('clarify');
    expect(invalidAngle.parameters).toBeNull();
  });

  it('never mutates simulation when ambiguity.is_ambiguous is true', () => {
    const action = parseStructuredAction(
      {
        action_type: 'modify_parameter',
        learning_level: '8_12',
        parameters: { speed_mps: 25 },
        delta: { param: 'angle_deg', operation: 'set', value: 50 },
        ambiguity: {
          is_ambiguous: true,
          field: 'angle_deg',
          candidates: [15, 50],
          question: '15 degree ya 50 degree?',
        },
        spoken_reply: '15 degree ya 50 degree?',
      },
      '8_12'
    );
    expect(action.action_type).toBe('clarify');
    expect(action.parameters).toBeNull();
    expect(action.delta).toBeNull();
  });

  it('handles malformed JSON gracefully', () => {
    const action = parseStructuredAction('{invalid json', '4_7');
    expect(action.action_type).toBe('clarify');
    expect(action.learning_level).toBe('4_7');
    expect(wordCount(action.spoken_reply)).toBeLessThan(10);
  });

  it('enforceShortReply caps long text to < 10 words', () => {
    const out = enforceShortReply('one two three four five six seven eight nine ten eleven');
    expect(wordCount(out)).toBeLessThan(10);
  });
});

describe('localFallback.ts — Hinglish NLU & Socratic scenarios', () => {
  it('parses primary Hinglish launch command for Classes 8-12 and 4-7', () => {
    const transcript = 'Ball ko 45 degree par 20 meter per second se throw karke trajectory dikhao';

    const senior = runLocalFallback({
      transcript,
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
    });
    expect(senior.action_type).toBe('create_simulation');
    expect(senior.parameters).toEqual(BASELINE_PARAMS);
    expect(senior.spoken_reply).toContain('40.8');
    expect(wordCount(senior.spoken_reply)).toBeLessThan(10);

    const junior = runLocalFallback({
      transcript,
      learningLevel: '4_7',
      language: 'hinglish',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
    });
    expect(junior.action_type).toBe('create_simulation');
    expect(junior.spoken_reply).not.toContain('40.8');
    expect(wordCount(junior.spoken_reply)).toBeLessThan(10);
  });

  it('recognizes Hinglish launch synonyms like fekna and maro', () => {
    const action = runLocalFallback({
      transcript: '30 degree par 15 m/s se ball fekna',
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
    });
    expect(action.action_type).toBe('create_simulation');
    expect(action.parameters).toEqual({
      speed_mps: 15,
      angle_deg: 30,
      gravity_mps2: 9.8,
    });
  });

  it('parses "Gravity aadhi kardo, baaki sab same rakho" and triggers Socratic question', () => {
    const action = runLocalFallback({
      transcript: 'Gravity aadhi kardo, baaki sab same rakho',
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: BASELINE_PARAMS,
      pendingClarification: null,
      activeQuestion: null,
    });
    expect(action.action_type).toBe('modify_parameter');
    expect(action.delta).toEqual({
      param: 'gravity_mps2',
      operation: 'multiply',
      value: 0.5,
    });
    expect(action.spoken_reply).toBe('Gravity half kar raha hoon.');
    expect(action.socratic?.next_question).toContain('maximum height double');

    const junior = runLocalFallback({
      transcript: 'Gravity half kardo',
      learningLevel: '4_7',
      language: 'hinglish',
      currentParams: BASELINE_PARAMS,
      pendingClarification: null,
      activeQuestion: null,
    });
    expect(junior.socratic?.next_question).toContain('ball aur upar kyun gayi');
  });

  it('requests clarification on ambiguous numbers (15 vs 50) and resolves follow-up', () => {
    const clarify = runLocalFallback({
      transcript: 'Ball ko 15 ya 50 degree par throw karo',
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
    });
    expect(clarify.action_type).toBe('clarify');
    expect(clarify.ambiguity.is_ambiguous).toBe(true);
    expect(clarify.ambiguity.candidates).toEqual([15, 50]);

    const resolved = runLocalFallback({
      transcript: '50 degree',
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: null,
      pendingClarification: {
        field: 'angle_deg',
        candidates: [15, 50],
        original_utterance: 'Ball ko 15 ya 50 degree par throw karo',
        prompt: clarify.spoken_reply,
      },
      activeQuestion: null,
    });
    expect(resolved.action_type).toBe('create_simulation');
    expect(resolved.parameters?.angle_deg).toBe(50);
  });

  it('asks for amount on "Speed badhao" without inventing a number', () => {
    const action = runLocalFallback({
      transcript: 'Speed badhao',
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: BASELINE_PARAMS,
      pendingClarification: null,
      activeQuestion: null,
    });
    expect(action.action_type).toBe('clarify');
    expect(action.spoken_reply).toBe('Speed kitni badhani hai?');
    expect(action.delta).toBeNull();
  });

  it('evaluates Socratic answers across all 4 buckets', () => {
    const activeQ = 'Gravity half karne se maximum height double kyun hui?';

    const causal = runLocalFallback({
      transcript: 'Kyunki downward pull kam ho gaya',
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: BASELINE_PARAMS,
      pendingClarification: null,
      activeQuestion: activeQ,
    });
    expect(causal.action_type).toBe('answer_socratic');
    expect(causal.socratic?.bucket).toBe('causal_mechanism');
    expect(causal.socratic?.is_resolved).toBe(true);

    const misconception = runLocalFallback({
      transcript: 'Ball halki ho gayi',
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: BASELINE_PARAMS,
      pendingClarification: null,
      activeQuestion: activeQ,
    });
    expect(misconception.socratic?.bucket).toBe('known_misconception');
    expect(misconception.socratic?.is_resolved).toBe(false);
    expect(misconception.socratic?.feedback).toContain('mass wahi hai');

    const circular = runLocalFallback({
      transcript: 'Kyunki gravity aadhi kar di',
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: BASELINE_PARAMS,
      pendingClarification: null,
      activeQuestion: activeQ,
    });
    expect(circular.socratic?.bucket).toBe('circular_restatement');
    expect(circular.socratic?.is_resolved).toBe(false);

    const unclear = runLocalFallback({
      transcript: 'blabla random noise',
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: BASELINE_PARAMS,
      pendingClarification: null,
      activeQuestion: activeQ,
    });
    expect(unclear.socratic?.bucket).toBe('unclear_audio');
    expect(unclear.socratic?.is_resolved).toBe(false);
  });

  it('marks non-projectile subjects as unsupported', () => {
    const action = runLocalFallback({
      transcript: 'Himalayas kaise bante hain, plate collision dikhao',
      learningLevel: '8_12',
      language: 'hinglish',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
    });
    expect(action.action_type).toBe('unsupported');
    expect(wordCount(action.spoken_reply)).toBeLessThan(10);
  });
});
