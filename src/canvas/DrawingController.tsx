/**
 * ChalkTalk — Legacy DrawingController compatibility shim
 *
 * The active lesson path uses LessonPlaybackController and ChalkScriptSvgLayer.
 * This module remains available for older integrations, but it must stay visual-only
 * so legacy mounting cannot create a second narration owner.
 *
 * FeynmanAI-style: coordinates tldraw shape creation with TTS speech.
 * Each drawing frame's shapes are created on tldraw, then its spokenPart is
 * spoken via TTS. Barge-in stops both drawing and speech.
 */

import { useEffect, useRef, useCallback } from 'react';
import type { DrawingFrame } from './DrawingTypes';

interface DrawingControllerProps {
  frames: DrawingFrame[];
  language: 'hinglish' | 'hi' | 'en';
  apiKey?: string;
  autoPlay: boolean;
  muteAudio?: boolean;
  onComplete: () => void;
  onFrameStart?: (frameIndex: number) => void;
}

export function DrawingController({
  frames,
  autoPlay,
  onComplete,
  onFrameStart,
}: DrawingControllerProps) {
  const generationRef = useRef(0);

  const startSession = useCallback(
    (frs: DrawingFrame[]) => {
      const gen = ++generationRef.current;

      // This legacy adapter schedules visual callbacks only. Narration belongs
      // exclusively to LessonPlaybackController to prevent duplicate audio.
      let delay = 0;
      frs.forEach((frame, index) => {
        setTimeout(() => {
          if (gen !== generationRef.current) return; // session cancelled
          onFrameStart?.(index);
        }, delay);
        delay += frame.delayMs ?? 800;
      });

      // Auto-complete after all frames
      setTimeout(() => {
        if (gen !== generationRef.current) return;
        onComplete();
      }, delay + 500);
    },
    [onFrameStart, onComplete]
  );

  // Start when frames change
  useEffect(() => {
    if (autoPlay && frames.length > 0) {
      startSession(frames);
    }
    return () => {
      generationRef.current += 1; // invalidate pending timeouts
    };
  }, [frames, autoPlay, startSession]);

  return null; // DrawingController is headless; TldrawDrawingLayer renders visuals
}
