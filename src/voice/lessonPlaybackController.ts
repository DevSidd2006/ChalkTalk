import type { DrawingFrame, LessonVisualSegment } from '../canvas/DrawingTypes';
import type { ChalkScriptSegment } from '../contracts/chalkScript';
import type { LanguagePreference } from '../contracts/chalktalk';
import { playBase64Audio, speak, stopTTS } from '../services/ttsService';

export interface PlaybackLesson {
  drawingFrames: DrawingFrame[];
  chalkScriptSegments?: ChalkScriptSegment[];
  spokenReply: string;
  audioBase64?: string;
  audioMime?: string;
  language: LanguagePreference;
  apiKey?: string;
  visualsPreplayed?: boolean;
}

export interface PlaybackCallbacks {
  onCaption: (caption: string) => void;
  onDrawingFrames: (frames: LessonVisualSegment[]) => void;
  onSpokenReply: (reply: string) => void;
  onSpeaking: (speaking: boolean) => void;
}

/** Single owner for lesson narration plus the visual batch handed to the board. */
export class LessonPlaybackController {
  private generation = 0;

  constructor(private readonly callbacks: PlaybackCallbacks) {}

  stop(): void {
    this.generation += 1;
    stopTTS();
    this.callbacks.onSpeaking(false);
  }

  private async playVisuals(frames: DrawingFrame[], segments: ChalkScriptSegment[] | undefined, generation: number): Promise<void> {
    const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (segments?.length) {
      for (const segment of segments.slice(0, 20)) {
        if (generation !== this.generation) return;
        this.callbacks.onDrawingFrames([segment]);
        // Yield so the SVG layer can start this segment before the next one is appended.
        if (!reducedMotion) await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      return;
    }
    for (const frame of frames.slice(0, 20)) {
      if (generation !== this.generation) return;
      // Timing is owned here; the renderer receives no duplicate frame wait.
      this.callbacks.onDrawingFrames([{ ...frame, delayMs: 0 }]);
      const delay = reducedMotion ? 0 : Math.max(0, Math.min(8000, Number(frame.delayMs ?? 0)));
      if (delay > 0) await new Promise<void>((resolve) => setTimeout(resolve, delay));
    }
  }

  async play(lesson: PlaybackLesson): Promise<void> {
    this.stop();
    const generation = this.generation;
    this.callbacks.onCaption(lesson.spokenReply);
    this.callbacks.onSpokenReply(lesson.spokenReply);
    const visuals = lesson.visualsPreplayed
      ? Promise.resolve()
      : this.playVisuals(lesson.drawingFrames, lesson.chalkScriptSegments, generation);
    if (!lesson.spokenReply.trim()) {
      await visuals;
      return;
    }

    this.callbacks.onSpeaking(true);
    const narration = async (): Promise<void> => {
      if (lesson.audioBase64) {
        try {
          await playBase64Audio(lesson.audioBase64, lesson.audioMime ?? 'audio/wav');
        } catch {
          if (generation !== this.generation) return;
          await speak(lesson.spokenReply, lesson.language, lesson.apiKey, true);
        }
      } else {
        await speak(lesson.spokenReply, lesson.language, lesson.apiKey, true);
      }
    };
    try {
      await Promise.all([visuals, narration()]);
    } finally {
      if (generation === this.generation) this.callbacks.onSpeaking(false);
    }
  }
}
