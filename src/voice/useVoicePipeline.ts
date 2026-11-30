/**
 * ChalkTalk — Voice Pipeline (FeynmanAI-style)
 *
 * Mic capture → STT (Sarvam / Gemini Live / Web Speech) → AI Tutor (LLM)
 * → StructuredAction + DrawingFrames + SpokenReply → TTS + DrawingLayer + Reducer
 *
 * This replaces the monolithic Gemini Live tool-calling approach with a split
 * pipeline so the LLM can return drawing actions that execute while it speaks.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  LearningLevel,
  LanguagePreference,
  ProjectileParams,
  StructuredAction,
  PendingClarification,
} from '../contracts/chalktalk';
import { generateFallbackDrawingFrames, getAITutorResponse } from '../services/aiTutorService';
import type { LessonVisualSegment } from '../canvas/DrawingTypes';
import { LessonPlaybackController } from './lessonPlaybackController';

interface UseVoicePipelineOptions {
  learningLevel: LearningLevel;
  language: LanguagePreference;
  currentParams: ProjectileParams | null;
  pendingClarification: PendingClarification | null;
  activeQuestion: string | null;
  currentConcept?: string | null;
  boardObjectIds?: string[];
  onTranscript: (transcript: string) => void;
  onCaption: (caption: string) => void;
  onAction: (action: StructuredAction) => void;
  onDrawingFrames: (frames: LessonVisualSegment[]) => void;
  onSpokenReply: (reply: string) => void;
  onError: (message: string | null) => void;
  apiKey?: string;
}

export function useVoicePipeline(options: UseVoicePipelineOptions) {
  const [micState, setMicState] = useState<
    'Idle' | 'Listening' | 'Processing' | 'Updating' | 'Asking'
  >('Idle');
  const [micPermission, setMicPermission] = useState<
    'unknown' | 'granted' | 'denied' | 'unsupported'
  >('unknown');
  const [isSpeaking, setIsSpeaking] = useState(false);

  const latest = useRef(options);
  latest.current = options;
  const playbackRef = useRef<LessonPlaybackController | null>(null);
  if (!playbackRef.current) {
    playbackRef.current = new LessonPlaybackController({
      onCaption: (caption) => latest.current.onCaption(caption),
      onDrawingFrames: (frames) => latest.current.onDrawingFrames(frames),
      onSpokenReply: (reply) => latest.current.onSpokenReply(reply),
      onSpeaking: setIsSpeaking,
    });
  }

  const capture = useRef<{
    stream: MediaStream;
    mediaRecorder: MediaRecorder;
    audioChunks: Blob[];
  } | null>(null);
  const generationRef = useRef(0);
  const requestRef = useRef<AbortController | null>(null);

  const stopNarration = useCallback(() => {
    playbackRef.current?.stop();
  }, []);

  const stopCapture = useCallback(() => {
    const active = capture.current;
    capture.current = null;
    if (active) {
      if (active.mediaRecorder.state !== 'inactive') active.mediaRecorder.stop();
      active.stream.getTracks().forEach((track) => track.stop());
    }
  }, []);

  const cancelPending = useCallback(() => {
    generationRef.current += 1;
    requestRef.current?.abort();
    requestRef.current = null;
    stopCapture();
    stopNarration();
    setMicState('Idle');
  }, [stopCapture, stopNarration]);

  const startListening = useCallback(async () => {
    stopNarration();
    stopCapture();
    const gen = ++generationRef.current;

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      latest.current.onError?.('Microphone unavailable. Type your command instead.');
      return;
    }

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (gen !== generationRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      setMicPermission('granted');
      const supportedMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) =>
              MediaRecorder.isTypeSupported(m)
            )
          : undefined;
      const mediaRecorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
      const audioChunks: Blob[] = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunks.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        if (gen !== generationRef.current) return;
        const mime = mediaRecorder.mimeType || supportedMime || 'audio/webm';
        const audioBlob = new Blob(audioChunks, { type: mime });

        setMicState('Processing');
        latest.current.onError?.(null);

        let transcript = '';
        const requestController = new AbortController();
        requestRef.current?.abort();
        requestRef.current = requestController;
        try {
          const query = new URLSearchParams({ language: latest.current.language, mimeType: mime });
          const sttResponse = await fetch(`/api/stt?${query.toString()}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: audioBlob,
            signal: requestController.signal,
          });

          if (sttResponse.ok) {
            const sttData = await sttResponse.json();
            transcript = sttData.transcript ?? '';
          } else {
            throw new Error('STT unavailable');
          }
        } catch (sttError) {
          if (requestController.signal.aborted) return;
          // Provider fallbacks belong on the server. Never call NVIDIA directly
          // from the browser because its endpoint does not permit client CORS.
          console.error('STT route failed:', sttError);
          setMicState('Idle');
          latest.current.onError?.('Speech recognition unavailable. Type your command instead.');
          return;
        }

        if (!transcript.trim()) {
          setMicState('Idle');
          latest.current.onError?.('Could not hear anything. Please try again.');
          return;
        }

        latest.current.onTranscript(transcript);
        setMicState('Processing');

        try {
          // AI Tutor: LLM returns StructuredAction + DrawingFrames + SpokenReply (+ optional audio)
          const result = await getAITutorResponse(
            {
              transcript,
              learningLevel: latest.current.learningLevel,
              language: latest.current.language,
              currentParams: latest.current.currentParams,
              pendingClarification: latest.current.pendingClarification,
              activeQuestion: latest.current.activeQuestion,
              currentConcept: latest.current.currentConcept,
              boardObjectIds: latest.current.boardObjectIds,
              signal: requestController.signal,
              onSegment: (frame) => {
                if (gen === generationRef.current && !requestController.signal.aborted) {
                  latest.current.onDrawingFrames([frame]);
                }
              },
            },
            options.apiKey
          );

          if (gen !== generationRef.current) return;

          latest.current.onAction(result.action);
          await playbackRef.current?.play({ ...result, language: latest.current.language, apiKey: options.apiKey });

          setMicState(
            result.action.action_type === 'clarify' ? 'Asking' : 'Updating'
          );

          if (gen !== generationRef.current) return;
          if (result.action.action_type === 'clarify') {
            setMicState('Asking');
          } else {
            setMicState('Idle');
          }
        } catch (error) {
          if (requestController.signal.aborted) return;
          console.error('Voice pipeline error:', error);
          if (!transcript.trim()) {
            setMicState('Idle');
            latest.current.onError?.('Voice pipeline failed. Type your command instead.');
            return;
          }
          // Fallback to local deterministic NLU (no API needed)
          try {
            const { runLocalFallback } = await import('../nlu/localFallback');
            const action = runLocalFallback({
              transcript,
              learningLevel: latest.current.learningLevel,
              language: latest.current.language,
              currentParams: latest.current.currentParams,
              pendingClarification: latest.current.pendingClarification,
              activeQuestion: latest.current.activeQuestion,
              currentConcept: latest.current.currentConcept,
            });
            latest.current.onAction(action);
            await playbackRef.current?.play({ drawingFrames: generateFallbackDrawingFrames(action, latest.current.language), spokenReply: action.spoken_reply, language: latest.current.language, apiKey: options.apiKey });
            setMicState('Idle');
          } catch {
            setMicState('Idle');
            latest.current.onError?.('Voice pipeline failed. Type your command instead.');
          }
        }
      };

      mediaRecorder.onerror = (e) => {
        console.error('MediaRecorder error:', e);
        if (gen !== generationRef.current) return;
        setMicState('Idle');
        latest.current.onError?.('Microphone recording failed.');
      };

      capture.current = { stream, mediaRecorder, audioChunks };
      mediaRecorder.start();
      setMicState('Listening');
    } catch (error) {
      stream?.getTracks?.().forEach((t) => t.stop());
      if (gen !== generationRef.current) return;
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      if (denied) setMicPermission('denied');
      setMicState('Idle');
      latest.current.onError?.(
        denied ? 'Microphone denied. Type your command instead.' : 'Voice unavailable.'
      );
    }
  }, [options.apiKey, stopCapture, stopNarration]);

  const stopListening = useCallback(() => {
    const active = capture.current;
    if (active && active.mediaRecorder.state !== 'inactive') {
      active.mediaRecorder.stop();
    }
    setMicState('Processing');
  }, []);

  const submitTextCommand = useCallback(
    async (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      stopNarration();
      setMicState('Processing');
      latest.current.onTranscript(cleaned);

      try {
        const requestController = new AbortController();
        requestRef.current?.abort();
        requestRef.current = requestController;
        const result = await getAITutorResponse(
          {
            transcript: cleaned,
            learningLevel: latest.current.learningLevel,
            language: latest.current.language,
            currentParams: latest.current.currentParams,
            pendingClarification: latest.current.pendingClarification,
            activeQuestion: latest.current.activeQuestion,
            currentConcept: latest.current.currentConcept,
            boardObjectIds: latest.current.boardObjectIds,
            signal: requestController.signal,
            onSegment: (frame) => {
              if (!requestController.signal.aborted) latest.current.onDrawingFrames([frame]);
            },
          },
          options.apiKey
        );

        latest.current.onAction(result.action);
        await playbackRef.current?.play({ ...result, language: latest.current.language, apiKey: options.apiKey });

        setMicState('Idle');
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setMicState('Idle');
        latest.current.onError?.('Text command failed.');
      }
    },
    [options.apiKey, stopNarration]
  );

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      requestRef.current?.abort();
      requestRef.current = null;
      stopCapture();
      stopNarration();
    };
  }, [stopCapture, stopNarration]);

  return {
    micState,
    micPermission,
    isSpeaking,
    startListening,
    stopListening,
    retrySpeech: startListening,
    stopNarration,
    cancelPending,
    submitTextCommand,
  };
}
