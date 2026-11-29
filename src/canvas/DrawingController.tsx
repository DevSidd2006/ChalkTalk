/**
 * ChalkTalk — DrawingController
 *
 * FeynmanAI-style: coordinates tldraw shape creation with TTS speech.
 * Each drawing frame's shapes are created on tldraw, then its spokenPart is
 * spoken via TTS. Barge-in stops both drawing and speech.
 */

import { useEffect, useRef, useCallback } from 'react';
import type { DrawingFrame } from './DrawingTypes';
import { speak, stopTTS } from '../services/ttsService';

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
  language,
  apiKey,
  autoPlay,
  muteAudio = false,
  onComplete,
  onFrameStart,
}: DrawingControllerProps) {
  const generationRef = useRef(0);

  const startSession = useCallback(
    (frs: DrawingFrame[]) => {
      const gen = ++generationRef.current;

      // Play each frame's spoken part via TTS while tldraw creates shapes
      let delay = 0;
      frs.forEach((frame, index) => {
        setTimeout(() => {
          if (gen !== generationRef.current) return; // session cancelled
          onFrameStart?.(index);
          if (!muteAudio && frame.spokenPart.trim()) {
            void speak(frame.spokenPart, language, apiKey, true);
          }
        }, delay);
        delay += frame.delayMs ?? 800;
      });

      // Auto-complete after all frames
      setTimeout(() => {
        if (gen !== generationRef.current) return;
        onComplete();
      }, delay + 500);
    },
    [language, apiKey, muteAudio, onFrameStart, onComplete]
  );

  // Start when frames change
  useEffect(() => {
    if (autoPlay && frames.length > 0) {
      if (!muteAudio) stopTTS();
      startSession(frames);
    }
    return () => {
      generationRef.current += 1; // invalidate pending timeouts
      if (!muteAudio) stopTTS();
    };
  }, [frames, autoPlay, muteAudio, startSession]);

  // Stop TTS on unmount
  useEffect(() => {
    return () => {
      if (!muteAudio) stopTTS();
    };
  }, [muteAudio]);

  return null; // DrawingController is headless; TldrawDrawingLayer renders visuals
}
