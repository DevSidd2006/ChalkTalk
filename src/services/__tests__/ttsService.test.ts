import { afterEach, describe, expect, it } from 'vitest';
import { playBase64Audio, stopTTS } from '../ttsService';

class FakeAudio {
  onended: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  currentTime = 0;
  paused = false;
  constructor(public readonly source: string) {}
  pause(): void { this.paused = true; }
  play(): Promise<void> { return Promise.resolve(); }
}

describe('tts playback cancellation', () => {
  const originalAudio = globalThis.Audio;

  afterEach(() => {
    stopTTS();
    globalThis.Audio = originalAudio;
  });

  it('settles active base64 playback when narration is stopped', async () => {
    globalThis.Audio = FakeAudio as unknown as typeof Audio;
    const playback = playBase64Audio('ZmFrZQ==', 'audio/wav');
    stopTTS();
    await expect(playback).rejects.toMatchObject({ name: 'AbortError' });
  });
});
