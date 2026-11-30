import { describe, it, expect } from 'vitest';
import { validateChalkScript, validateChalkScriptAction, CHALKSCRIPT_VERSION, isValidPrimitiveObject, isValidTiming } from '../chalkScript';

describe('individual ChalkScript actions', () => {
  it('rejects malformed or unbounded actions before rendering', () => {
    expect(validateChalkScriptAction({ type: 'animation.wait', durationMs: 100 }).valid).toBe(true);
    expect(validateChalkScriptAction({ type: 'animation.wait', durationMs: 9001 }).valid).toBe(false);
    expect(validateChalkScriptAction({ type: 'object.create', object: { id: 'bad', kind: 'unknown', geometry: {} } }).valid).toBe(false);
    expect(validateChalkScriptAction({ type: 'object.update', target: 'a', patches: { id: 'different' } }).valid).toBe(false);
    expect(validateChalkScriptAction({ type: 'camera.zoom', factor: 11 }).valid).toBe(false);
  });

  it('rejects external-resource and CSS-expression colors', () => {
    const result = validateChalkScriptAction({
      type: 'object.create',
      object: { id: 'unsafe', kind: 'circle', geometry: {}, style: { stroke: 'url(https://example.com/x)' } },
    });
    expect(result.valid).toBe(false);
  });

  it('bounds primitive transforms, positions and semantic metadata', () => {
    expect(validateChalkScriptAction({ type: 'object.create', object: { id: 'far', kind: 'circle', geometry: { radius: 10 }, position: { x: 1e100, y: 0 } } }).valid).toBe(false);
    expect(validateChalkScriptAction({ type: 'object.create', object: { id: 'scale', kind: 'circle', geometry: { radius: 10 }, transform: { scale: 1e6 } } }).valid).toBe(false);
    expect(validateChalkScriptAction({ type: 'object.create', object: { id: 'null-transform', kind: 'circle', geometry: { radius: 10 }, transform: null } }).valid).toBe(false);
    expect(validateChalkScriptAction({ type: 'object.create', object: { id: 'label', kind: 'text', geometry: { text: 'x' }, semanticRole: 'x'.repeat(121) } }).valid).toBe(false);
  });

  it('rejects deeply nested sequence actions before recursive validation can exhaust the stack', () => {
    let nested: unknown = { type: 'board.clear' };
    for (let index = 0; index < 8; index += 1) nested = { type: 'animation.sequence', actions: [nested] };
    expect(validateChalkScriptAction(nested).valid).toBe(false);
  });
});

const validLesson = {
  version: CHALKSCRIPT_VERSION,
  lessonId: 'lesson-1',
  sceneId: 'scene-1',
  turnId: 'turn-1',
  baseRevision: 0,
  subject: 'mathematics',
  concept: 'pythagorean_theorem',
  grade: 8,
  scenes: [
    {
      id: 'scene-1',
      segments: [
        {
          id: 'segment-1',
          narration: { text: 'Draw a triangle.', language: 'en' },
          actions: [
            {
              type: 'object.create',
              object: {
                id: 'triangle',
                kind: 'polygon',
                geometry: { points: [[200, 200], [200, 500], [600, 500]] },
                style: { fill: 'amber', stroke: 'black', strokeWidth: 2, opacity: 1, visible: true, layer: 0 },
                label: 'triangle',
                semanticRole: 'triangle_abc',
              },
            },
            {
              type: 'text.write',
              target: 'triangle',
              text: 'Right-angled triangle',
              timing: { durationMs: 1000, easing: 'ease-in-out' },
            },
            {
              type: 'tutor.speak',
              text: 'First, let us draw a triangle.',
            },
          ],
        },
      ],
    },
  ],
};

describe('validateChalkScript', () => {
  it('accepts a valid lesson', () => {
    const result = validateChalkScript(validLesson);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('rejects wrong version', () => {
    const result = validateChalkScript({ ...validLesson, version: '9.9' as const });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'version')).toBe(true);
  });

  it('rejects missing lessonId', () => {
    const result = validateChalkScript({ ...validLesson, lessonId: '' });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'lessonId')).toBe(true);
  });

  it('rejects invalid subject', () => {
    const result = validateChalkScript({ ...validLesson, subject: 'geography' as const });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'subject')).toBe(true);
  });

  it('rejects out-of-range grade', () => {
    const result = validateChalkScript({ ...validLesson, grade: 13 });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'grade')).toBe(true);
  });

  it('rejects unknown action type', () => {
    const bad = {
      ...validLesson,
      scenes: [
        {
          ...validLesson.scenes[0],
          segments: [
            {
              ...validLesson.scenes[0].segments[0],
              actions: [{ type: 'teleport.object' as const }],
            },
          ],
        },
      ],
    };
    const result = validateChalkScript(bad);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.message.includes('unknown action type'))).toBe(true);
  });

  it('rejects missing required field on action', () => {
    const bad = {
      ...validLesson,
      scenes: [
        {
          ...validLesson.scenes[0],
          segments: [
            {
              ...validLesson.scenes[0].segments[0],
              actions: [{ type: 'text.write' as const }],
            },
          ],
        },
      ],
    };
    const result = validateChalkScript(bad);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path.includes('target') || e.path.includes('text'))).toBe(true);
  });

  it('rejects duplicate scene identifiers and malformed graph updates', () => {
    const duplicateScenes = validateChalkScript({
      ...validLesson,
      scenes: [
        { id: 'scene-1', segments: [] },
        { id: 'scene-1', segments: [] },
      ],
    });
    expect(duplicateScenes.valid).toBe(false);
    expect(duplicateScenes.errors.some((error) => error.message.includes('scene id must be unique'))).toBe(true);

    const graphUpdate = validateChalkScriptAction({
      type: 'graph.update',
      target: 'graph',
      seriesIndex: 0,
      points: [{ x: Number.POSITIVE_INFINITY, y: 1 }],
    });
    expect(graphUpdate.valid).toBe(false);
  });

  it('rejects non-object input', () => {
    expect(validateChalkScript(null).valid).toBe(false);
    expect(validateChalkScript('not an object' as unknown).valid).toBe(false);
  });
});

describe('type guards', () => {
  it('isValidPrimitiveObject', () => {
    expect(isValidPrimitiveObject({ id: 'a', kind: 'circle', geometry: { radius: 10 } })).toBe(true);
    expect(isValidPrimitiveObject({ id: 'a', kind: 'not-a-kind' as const, geometry: {} })).toBe(false);
    expect(isValidPrimitiveObject(null)).toBe(false);
  });

  it('isValidTiming', () => {
    expect(isValidTiming({ durationMs: 1000, easing: 'ease-in-out' })).toBe(true);
    expect(isValidTiming({ durationMs: -1 })).toBe(false);
    expect(isValidTiming({ easing: 'boing' as const })).toBe(false);
    expect(isValidTiming(null)).toBe(false);
  });
});
