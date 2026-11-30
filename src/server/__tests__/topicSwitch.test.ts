import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateTutorResponse } from '../geminiVoice';
import { canApplySegment } from '../../scene/segmentValidation';
import { SceneGraph } from '../../scene/sceneGraph';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('explicit topic changes', () => {
  it('replaces an irrelevant previous-topic model answer with the gravitation lesson', async () => {
    vi.stubEnv('NVIDIA_NIM_API_KEY', '');
    const modelAnswer = {
      action_type: 'create_concept_simulation',
      concept: 'photosynthesis',
      learning_level: '8_12',
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Plants make glucose using light.',
      explanation: 'Photosynthesis uses light, water and carbon dioxide to make glucose.',
      drawingFrames: [],
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(modelAnswer) }] } }],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await generateTutorResponse({
      transcript: 'And what is gravitation?',
      learningLevel: '8_12',
      language: 'en',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
      currentConcept: 'photosynthesis',
    }, 'test-gemini-key');

    expect(result.action.concept).toBe('gravitation');
    expect(result.replyText).toMatch(/could not produce a reliable explanation/i);
    expect(result.chalkScriptSegments?.some((segment) => segment.actions.some((action) => action.type === 'board.clear'))).toBe(true);
    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as { systemInstruction: { parts: Array<{ text: string }> } };
    expect(requestBody.systemInstruction.parts[0]?.text).toContain('An explicitly named topic ALWAYS replaces the prior topic');
  });

  it('generates a labeled two-mass diagram for offline gravitation questions', async () => {
    vi.stubEnv('NVIDIA_NIM_API_KEY', '');
    const result = await generateTutorResponse({
      transcript: 'What is gravity?',
      learningLevel: '8_12',
      language: 'en',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
      currentConcept: 'photosynthesis',
    }, undefined);

    expect(result.model).toBe('local_fallback');
    expect(result.action.concept).toBe('gravitation');
    const objectIds = result.chalkScriptSegments?.flatMap((segment) => segment.actions.flatMap((action) => action.type === 'object.create' ? [action.object.id] : []));
    expect(objectIds).toContain('mass-a');
    expect(objectIds).toContain('mass-b');
  });

  it('replaces a generic model sketch with the gravitation scene while keeping a correct explanation', async () => {
    vi.stubEnv('NVIDIA_NIM_API_KEY', '');
    const modelAnswer = {
      action_type: 'create_concept_simulation',
      concept: 'gravitation',
      learning_level: '8_12',
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Masses attract each other.',
      explanation: 'Gravitation is the attractive force between objects that have mass.',
      drawingFrames: [{ actions: [
        { type: 'drawCircle', x: 300, y: 400, radius: 55, color: 'white' },
        { type: 'drawArrow', x: 360, y: 400, x2: 650, y2: 400, color: 'white' },
      ], spokenPart: 'Masses attract.' }],
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(modelAnswer) }] } }],
    }), { status: 200 })));

    const result = await generateTutorResponse({
      transcript: 'What is gravitation? Explain with a diagram.',
      learningLevel: '8_12',
      language: 'en',
      currentParams: null,
      pendingClarification: null,
      activeQuestion: null,
      currentConcept: 'photosynthesis',
    }, 'test-gemini-key');

    expect(result.replyText).toBe(modelAnswer.explanation);
    expect(result.action.action_type).toBe('unsupported');
    const objectIds = result.chalkScriptSegments?.flatMap((segment) => segment.actions.flatMap((action) => action.type === 'object.create' ? [action.object.id] : []));
    expect(objectIds).toEqual(['diagram-error']);
    expect(result.chalkScriptSegments?.every((segment) => canApplySegment(new SceneGraph(), segment.actions))).toBe(true);
  });

  it('draws a particle comparison when a states-of-matter answer has no usable visual', async () => {
    vi.stubEnv('NVIDIA_NIM_API_KEY', '');
    const modelAnswer = {
      action_type: 'unsupported', concept: 'states_of_matter', learning_level: '8_12',
      parameters: null, delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null, spoken_reply: 'Compare particle spacing.',
      explanation: 'Solids have tightly packed particles. Liquids flow. Gases spread out.',
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(modelAnswer) }] } }],
    }), { status: 200 })));

    const result = await generateTutorResponse({
      transcript: 'How do solids, liquids and gases differ? Explain via diagram.',
      learningLevel: '8_12', language: 'en', currentParams: null,
      pendingClarification: null, activeQuestion: null,
    }, 'test-gemini-key');

    const actions = result.chalkScriptSegments.flatMap((segment) => segment.actions);
    expect(actions[0]?.type).toBe('board.clear');
    expect(actions.filter((action) => action.type === 'object.create' && action.object.kind === 'particle')).toHaveLength(0);
    expect(actions.some((action) => action.type === 'object.create' && action.object.id === 'diagram-error')).toBe(true);
    expect(result.chalkScriptSegments.every((segment) => canApplySegment(new SceneGraph(), segment.actions))).toBe(true);
    expect(result.replyText).toBe(modelAnswer.explanation);
  });

  it('preserves a validated arc from an unfamiliar model-generated scene', async () => {
    vi.stubEnv('NVIDIA_NIM_API_KEY', '');
    const modelAnswer = {
      action_type: 'unsupported', concept: 'circular_motion', learning_level: '8_12',
      parameters: null, delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null, spoken_reply: 'Watch the curved path.',
      explanation: 'The point follows a semicircular path.',
      chalkScriptSegments: [{ id: 'arc-segment', actions: [
        { type: 'board.clear' },
        { type: 'object.create', object: { id: 'orbit-arc', kind: 'arc', geometry: { radius: 180, startAngle: 0, endAngle: 180 }, position: { x: 500, y: 500 }, style: { stroke: '#2563eb', strokeWidth: 4 } } },
        { type: 'object.trace', target: 'orbit-arc', durationMs: 900 },
      ] }],
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(modelAnswer) }] } }],
    }), { status: 200 })));
    const result = await generateTutorResponse({ transcript: 'Show a semicircular arc.', learningLevel: '8_12', language: 'en', currentParams: null, pendingClarification: null, activeQuestion: null }, 'test-gemini-key');
    expect(result.chalkScriptSegments[0]?.actions[1]).toMatchObject({ type: 'object.create', object: { id: 'orbit-arc', kind: 'arc' } });
    expect(canApplySegment(new SceneGraph(), result.chalkScriptSegments[0].actions)).toBe(true);
  });
});
