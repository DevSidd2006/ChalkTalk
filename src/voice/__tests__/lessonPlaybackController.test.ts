import { describe, expect, it } from 'vitest';
import { LessonPlaybackController } from '../lessonPlaybackController';

describe('LessonPlaybackController', () => {
  it('dispatches captions and visual frames through one playback owner', async () => {
    const captions: string[] = [];
    const frames: unknown[] = [];
    const speaking: boolean[] = [];
    const controller = new LessonPlaybackController({
      onCaption: (caption) => captions.push(caption),
      onDrawingFrames: (value) => frames.push(value),
      onSpokenReply: () => undefined,
      onSpeaking: (value) => speaking.push(value),
    });
    await controller.play({ drawingFrames: [{ actions: [], spokenPart: '', delayMs: 0 }, { actions: [], spokenPart: '', delayMs: 0 }], spokenReply: '', language: 'en' });
    expect(captions).toEqual(['']);
    expect(frames).toHaveLength(2);
    expect(speaking.at(-1)).toBe(false);
  });

  it('does not replay segments already delivered by the stream', async () => {
    const frames: unknown[] = [];
    const controller = new LessonPlaybackController({
      onCaption: () => undefined,
      onDrawingFrames: (value) => frames.push(value),
      onSpokenReply: () => undefined,
      onSpeaking: () => undefined,
    });
    await controller.play({
      drawingFrames: [{ actions: [], spokenPart: 'already shown', delayMs: 0 }],
      spokenReply: '',
      language: 'en',
      visualsPreplayed: true,
    });
    expect(frames).toHaveLength(0);
  });

  it('plays canonical ChalkScript segments through the same board callback', async () => {
    const frames: unknown[] = [];
    const controller = new LessonPlaybackController({
      onCaption: () => undefined,
      onDrawingFrames: (value) => frames.push(value),
      onSpokenReply: () => undefined,
      onSpeaking: () => undefined,
    });
    const segment = { id: 'native', actions: [{ type: 'board.clear' as const }] };
    await controller.play({
      drawingFrames: [],
      chalkScriptSegments: [segment],
      spokenReply: '',
      language: 'en',
    });
    expect(frames).toEqual([[segment]]);
  });
});
