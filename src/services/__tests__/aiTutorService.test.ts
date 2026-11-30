import { describe, it, expect } from 'vitest';
import { parseLLMResponse, generateFallbackDrawingFrames, getAITutorStreamResponse } from '../aiTutorService';
import { makeLessonEvent } from '../../server/streaming/lessonEventStream';
import type { LearningLevel, LanguagePreference } from '../../contracts/chalktalk';

const learningLevel: LearningLevel = '8_12';
const language: LanguagePreference = 'hinglish';

describe('parseLLMResponse', () => {
  it('reconstructs a tutor result from ordered SSE events', async () => {
    const action = {
      action_type: 'unsupported',
      concept: 'photosynthesis',
      learning_level: '8_12',
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Let us draw the process.',
    };
    const events = [
      makeLessonEvent('s', 't', 0, 'turn.started', {}),
      makeLessonEvent('s', 't', 1, 'transcript.ready', { transcript: 'photosynthesis' }),
      makeLessonEvent('s', 't', 2, 'lesson.plan', { concept: 'photosynthesis' }),
      makeLessonEvent('s', 't', 3, 'segment.ready', { id: 'segment-0', segment: { id: 'native-triangle', narration: { text: 'Draw the triangle.', language: 'en' }, actions: [{ type: 'object.create', object: { id: 'triangle', kind: 'polygon', geometry: { points: [{ x: 100, y: 100 }, { x: 100, y: 400 }, { x: 500, y: 400 }] }, style: { stroke: 'white', fill: 'none' } } }] } }),
      makeLessonEvent('s', 't', 4, 'narration.ready', { text: 'Photosynthesis explained.' }),
      makeLessonEvent('s', 't', 5, 'lesson.completed', { action, replyText: 'Photosynthesis explained.', drawingFrames: [{ actions: [{ type: 'drawText', x: 100, y: 100, text: 'Draw' }], spokenPart: 'Draw' }], chalkScriptSegments: [] }),
    ];
    const previousFetch = globalThis.fetch;
    const previousWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {};
    globalThis.fetch = async () => new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    try {
      const streamed: unknown[] = [];
      const result = await getAITutorStreamResponse({ transcript: 'photosynthesis', learningLevel, language, currentParams: null, pendingClarification: null, activeQuestion: null, onSegment: (frame) => streamed.push(frame) });
      expect(result.action.concept).toBe('photosynthesis');
      expect(result.spokenReply).toBe('Photosynthesis explained.');
      expect(result.drawingFrames).toHaveLength(1);
      expect(result.chalkScriptSegments?.[0].actions[0]?.type).toBe('object.create');
      expect(streamed).toHaveLength(1);
      expect((streamed[0] as { actions?: Array<{ type: string }> }).actions?.[0]?.type).toBe('object.create');
      expect(result.visualsPreplayed).toBe(true);
    } finally {
      globalThis.fetch = previousFetch;
      (globalThis as { window?: unknown }).window = previousWindow;
    }
  });

  it('accepts the Vite JSON response from the stream-preferred request without retrying', async () => {
    const action = {
      action_type: 'unsupported',
      concept: 'photosynthesis',
      learning_level: '8_12',
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Let us trace the process.',
    };
    const responseData = {
      action,
      replyText: 'Plants use light energy to make glucose.',
      source: 'local_fallback',
      drawingFrames: [],
      chalkScriptSegments: [{ id: 'photosynthesis', actions: [{ type: 'object.create', object: { id: 'leaf', kind: 'ellipse', geometry: { radiusX: 100, radiusY: 50 } } }] }],
    };
    const previousFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify(responseData), { status: 200, headers: { 'Content-Type': 'application/json' } });
    try {
      const result = await getAITutorStreamResponse({ transcript: 'photosynthesis', learningLevel, language, currentParams: null, pendingClarification: null, activeQuestion: null });
      expect(result.spokenReply).toBe('Plants use light energy to make glucose.');
      expect(result.chalkScriptSegments?.[0]?.actions[0]?.type).toBe('object.create');
      expect(result.visualsPreplayed).toBeUndefined();
    } finally {
      globalThis.fetch = previousFetch;
    }
  });

  it('parses a valid LLM response with drawing frames', () => {
    const raw = JSON.stringify({
      action: {
        action_type: 'create_simulation',
        concept: 'projectile_motion',
        learning_level: '8_12',
        parameters: { speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 },
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: '45 degrees par launch kiya. Range 40.8 metres hai.',
      },
      drawingFrames: [
        {
          actions: [
            {
              type: 'object.create',
              object: {
                id: 'label-1',
                kind: 'text',
                geometry: { text: 'Launch simulation', x: 150, y: 80 },
                style: { fill: 'white' },
                label: 'Launch simulation',
              },
            },
          ],
          spokenPart: 'Launch simulation',
          delayMs: 800,
        },
      ],
      spokenReply: '45 degrees par launch kiya. Range 40.8 metres hai.',
    });

    const result = parseLLMResponse(raw, learningLevel, language);

    expect(result.action.action_type).toBe('create_simulation');
    expect(result.action.concept).toBe('projectile_motion');
    expect(result.drawingFrames.length).toBeGreaterThan(0);
    expect(result.spokenReply).toContain('Range 40.8 metres');
  });

  it('falls back to local on invalid JSON', () => {
    const result = parseLLMResponse('not json at all', learningLevel, language);
    expect(result.action.action_type).toBe('clarify');
    expect(result.drawingFrames.length).toBeGreaterThan(0);
    expect(result.source).toBe('local_fallback');
  });

  it('produces at least one frame when LLM gives none', () => {
    const raw = JSON.stringify({
      action: {
        action_type: 'clarify',
        concept: 'general',
        learning_level: '8_12',
        parameters: null,
        delta: null,
        ambiguity: { is_ambiguous: true, field: 'speed_mps', candidates: [], question: 'Speed kya hai?' },
        socratic: null,
        spoken_reply: 'Speed kya hai?',
      },
      drawingFrames: [],
      spokenReply: 'Speed kya hai?',
    });

    const result = parseLLMResponse(raw, learningLevel, language);
    expect(result.drawingFrames.length).toBeGreaterThan(0);
  });

  it('allows bounded teaching explanations while keeping quick commands concise', () => {
    const explanation = 'Photosynthesis converts light energy into chemical energy. The leaf uses water and carbon dioxide to make glucose, while oxygen is released. This is a conceptual school-level model.';
    const result = parseLLMResponse(JSON.stringify({
      action: {
        action_type: 'unsupported',
        concept: 'photosynthesis',
        learning_level: '8_12',
        parameters: null,
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: 'Let us explore it.',
      },
      explanation,
      drawingFrames: [],
    }), learningLevel, language);
    expect(result.spokenReply).toBe(explanation);
    expect(result.spokenReply.split(/\s+/).length).toBeGreaterThan(9);
    expect(result.spokenReply.split(/\s+/).length).toBeLessThanOrEqual(120);
  });
});

describe('generateFallbackDrawingFrames', () => {
  it('creates a create_simulation frame', () => {
    const action = {
      action_type: 'create_simulation',
      concept: 'projectile_motion',
      learning_level: '8_12',
      parameters: { speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 },
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Launch simulation',
    } as any;

    const frames = generateFallbackDrawingFrames(action, language);
    const frame = frames[0];
    expect(frames.length).toBe(1);
    expect(frame!.actions.some((a) => a.type === 'object.create')).toBe(true);
    expect(frame!.narration?.text).toBe('Launch simulation');
  });

  it('creates a clarify frame', () => {
    const action = {
      action_type: 'clarify',
      concept: 'general',
      learning_level: '8_12',
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: true, field: 'speed_mps', candidates: [], question: 'Speed kya hai?' },
      socratic: null,
      spoken_reply: 'Speed kya hai?',
    } as any;

    const frames = generateFallbackDrawingFrames(action, language);
    const frame = frames[0];
    expect(frames.length).toBe(1);
    expect(frame!.actions.some((a) => a.type === 'object.create')).toBe(true);
    expect(frame!.narration?.text).toBe('Speed kya hai?');
  });

  it('creates an unsupported frame', () => {
    const action = {
      action_type: 'unsupported',
      concept: 'gravitation',
      learning_level: '8_12',
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Abhi sirf projectile motion available hai.',
    } as any;

    const frames = generateFallbackDrawingFrames(action, language);
    const frame = frames[0];
    expect(frames.length).toBe(1);
    expect(frame!.actions.some((a) => a.type === 'object.create')).toBe(true);
    expect(frame!.narration?.text).toBe('Abhi sirf projectile motion available hai.');
  });

  it('creates compositional primitives for an offline conceptual lesson', () => {
    const frames = generateFallbackDrawingFrames({
      action_type: 'unsupported',
      concept: 'photosynthesis',
      spoken_reply: 'Plant mein light, water aur carbon dioxide trace karte hain.',
    } as any, language);
    const actionTypes = frames.flatMap((item) => item.actions.map((action) => action.type));
    expect(actionTypes).toContain('object.create');
    expect(actionTypes).toContain('drawText');
    expect(frames.some((item) => item.actions.some((action) => action.object?.id === 'leaf'))).toBe(true);
  });

  it('uses registered deterministic models for offline motion visuals', () => {
    const frames = generateFallbackDrawingFrames({ action_type: 'unsupported', concept: 'free_fall', spoken_reply: 'Free fall samajhte hain.' } as any, language);
    const graph = frames.flatMap((item) => item.actions).find((action) => action.object?.id === 'free-fall-curve');
    expect(graph?.object?.geometry?.series?.[0]?.points?.length).toBe(31);
  });

  it('uses deterministic wave samples for a wave lesson', () => {
    const frames = generateFallbackDrawingFrames({ action_type: 'unsupported', concept: 'sinusoidal_wave', spoken_reply: 'Wave samajhte hain.' } as any, language);
    const graph = frames.flatMap((item) => item.actions).find((action) => action.object?.id === 'sinusoidal-wave-curve');
    expect(graph?.object?.geometry?.series?.[0]?.points?.length).toBe(61);
  });

  it('plots a bounded arbitrary function and preserves discontinuity gaps', () => {
    const frames = generateFallbackDrawingFrames({
      action_type: 'unsupported',
      concept: 'function_graph',
      visual: { kind: 'function_graph', expression: '1/x', minX: -6, maxX: 6 },
      spoken_reply: 'Plotting the function.',
    } as any, language);
    const graph = frames.flatMap((item) => item.actions).find((action) => action.object?.id === 'function-curve');
    const series = graph?.object?.geometry?.series as Array<{ points: unknown[] }> | undefined;
    expect(series).toHaveLength(2);
    expect(series?.every((item) => item.points.length >= 2)).toBe(true);
  });

  it('draws integration samples as separate series across undefined graph points', () => {
    const frames = generateFallbackDrawingFrames({
      action_type: 'unsupported',
      concept: 'integration',
      visual: { kind: 'function_graph', expression: '1/(x-3)', minX: 0, maxX: 6 },
      spoken_reply: 'We can estimate the area with rectangles.',
    } as any, language);
    const actions = frames.flatMap((frame) => frame.actions);
    const graph = actions.find((action) => action.object?.id === 'integration-curve');
    const series = graph?.object?.geometry?.series as Array<{ points: unknown[] }> | undefined;
    expect(series?.length).toBeGreaterThan(1);
    expect(actions.filter((action) => action.object?.semanticRole === 'riemann_rectangle')).toHaveLength(0);
    expect(actions.some((action) => action.type === 'drawText' && String(action.text).includes('estimate unavailable'))).toBe(true);
  });

  it('uses a bounded increasing domain when an integration graph request is entirely negative', () => {
    const frames = generateFallbackDrawingFrames({
      action_type: 'unsupported',
      concept: 'integration',
      visual: { kind: 'function_graph', expression: 'x^2', minX: -6, maxX: -1 },
      spoken_reply: 'Estimate the area.',
    } as any, language);
    const actions = frames.flatMap((frame) => frame.actions);
    expect(actions.some((action) => action.type === 'drawText' && String(action.text).includes('[0.0, 6.0]'))).toBe(true);
  });

  it('falls back safely when an integration expression is invalid', () => {
    const frames = generateFallbackDrawingFrames({
      action_type: 'unsupported',
      concept: 'integration',
      visual: { kind: 'function_graph', expression: '<script>', minX: 0, maxX: 6 },
      spoken_reply: 'We can still discuss the idea.',
    } as any, language);
    const actions = frames.flatMap((frame) => frame.actions);
    expect(actions.some((action) => action.type === 'object.create' && action.object?.id === 'integration-curve')).toBe(false);
    expect(actions.some((action) => action.type === 'drawText' && String(action.text).includes('estimate unavailable'))).toBe(true);
  });

  it('defaults to clear for unknown action type', () => {
    const action = { action_type: 'answer_socratic' as any } as any;
    const frames = generateFallbackDrawingFrames(action, language);
    const frame = frames[0];
    expect(frames.length).toBe(1);
    expect(frame!.actions.some((a) => a.type === 'board.clear')).toBe(true);
  });
});
