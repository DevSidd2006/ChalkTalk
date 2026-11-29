import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  LanguagePreference,
  LearningLevel,
  MicState,
  PendingClarification,
  ProjectileParams,
  StructuredAction,
  VoiceController,
} from '../contracts/chalktalk.ts';
import { runLocalFallback } from '../nlu/localFallback.ts';

interface UseVoiceControllerOptions {
  learningLevel: LearningLevel;
  language: LanguagePreference;
  currentParams: ProjectileParams | null;
  pendingClarification: PendingClarification | null;
  activeQuestion: string | null;
  onTranscript: (transcript: string) => void;
  onCaption?: (caption: string) => void;
  onAction: (action: StructuredAction) => void;
  onError?: (message: string | null) => void;
}

interface RespondApiPayload {
  action: StructuredAction;
  replyText?: string;
  audioBase64?: string | null;
  audioMime?: string | null;
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? '';
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mime: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function useGeminiLiveController(options: UseVoiceControllerOptions): VoiceController {
  const [micState, setMicState] = useState<MicState>('Idle');
  const [micPermission, setMicPermission] = useState<VoiceController['micPermission']>('unknown');
  const [isSpeaking, setIsSpeaking] = useState(false);

  const latest = useRef(options);
  latest.current = options;

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  const releaseStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const stopNarration = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setMicState((prev) => (prev === 'Asking' || prev === 'Updating' ? 'Idle' : prev));
  }, []);

  const cancelPending = useCallback(() => {
    requestIdRef.current += 1;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore already-stopped recorder
      }
    }
    recorderRef.current = null;
    releaseStream();
    stopNarration();
    setMicState('Idle');
  }, [releaseStream, stopNarration]);

  const speakResponse = useCallback(
    async (
      text: string,
      lang: LanguagePreference,
      audioBase64?: string | null,
      audioMime?: string | null,
      nextMicState: MicState = 'Asking'
    ) => {
      const requestId = requestIdRef.current;
      if (!text.trim() && !audioBase64) {
        setMicState('Idle');
        return;
      }

      stopNarration();
      if (requestId !== requestIdRef.current) return;
      setIsSpeaking(true);
      setMicState(nextMicState);

      if (audioBase64 && audioMime && typeof Audio !== 'undefined') {
        try {
          const blob = base64ToBlob(audioBase64, audioMime);
          const url = URL.createObjectURL(blob);
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audioRef.current = audio;

          const played = await new Promise<boolean>((resolve) => {
            audio.onended = () => resolve(true);
            audio.onerror = () => resolve(false);
            audio.play().catch(() => resolve(false));
          });

          if (audioRef.current === audio) {
            stopNarration();
          }
          if (played || requestId !== requestIdRef.current) return;
        } catch {
          // Fall through to browser speechSynthesis
        }
      }

      if (requestId !== requestIdRef.current) return;
      if (text.trim() && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        await new Promise<void>((resolve) => {
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = lang === 'en' ? 'en-IN' : 'hi-IN';
          utterance.rate = 1.0;
          utterance.onend = () => resolve();
          utterance.onerror = () => resolve();
          window.speechSynthesis.speak(utterance);
        });
      }

      if (requestId === requestIdRef.current) {
        setIsSpeaking(false);
        setMicState('Idle');
      }
    },
    [stopNarration]
  );

  const processTranscript = useCallback(
    async (transcript: string) => {
      const cleaned = transcript.trim();
      if (!cleaned) {
        setMicState('Idle');
        return;
      }

      const requestId = requestIdRef.current;
      const ctx = latest.current;
      ctx.onError?.(null);
      ctx.onTranscript(cleaned);
      setMicState('Processing');

      let payload: RespondApiPayload | null = null;
      try {
        const res = await fetch('/api/respond', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: cleaned,
            learningLevel: ctx.learningLevel,
            language: ctx.language,
            currentParams: ctx.currentParams,
            pendingClarification: ctx.pendingClarification,
            activeQuestion: ctx.activeQuestion,
          }),
        });
        if (requestId !== requestIdRef.current) return;
        if (res.ok) {
          payload = (await res.json()) as RespondApiPayload;
        }
      } catch {
        // Fall back locally below
      }

      if (requestId !== requestIdRef.current) return;

      const action =
        payload?.action ??
        runLocalFallback({
          transcript: cleaned,
          learningLevel: ctx.learningLevel,
          language: ctx.language,
          currentParams: ctx.currentParams,
          pendingClarification: ctx.pendingClarification,
          activeQuestion: ctx.activeQuestion,
        });

      const replyText = payload?.replyText?.trim() || action.spoken_reply;
      ctx.onAction(action);
      if (replyText && replyText !== action.spoken_reply) {
        ctx.onCaption?.(replyText);
      }

      const nextMicState: MicState =
        action.action_type === 'clarify' || action.action_type === 'modify_parameter'
          ? 'Asking'
          : 'Updating';

      const speechText =
        action.action_type === 'modify_parameter' && action.socratic?.next_question
          ? `${replyText} ${action.socratic.next_question}`
          : replyText;

      await speakResponse(speechText, ctx.language, payload?.audioBase64, payload?.audioMime, nextMicState);
    },
    [speakResponse]
  );

  const transcribeBlob = useCallback(
    async (blob: Blob, mimeType: string) => {
      const requestId = requestIdRef.current;
      const ctx = latest.current;
      setMicState('Processing');

      try {
        const audioBase64 = await blobToBase64(blob);
        if (requestId !== requestIdRef.current) return;

        const res = await fetch('/api/stt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64,
            mimeType,
            language: ctx.language,
          }),
        });
        if (requestId !== requestIdRef.current) return;

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          ctx.onError?.(
            errBody.error === 'GEMINI_NOT_CONFIGURED'
              ? 'Server API key not configured. Type your command below.'
              : 'Could not transcribe speech. Please try again or type below.'
          );
          setMicState('Idle');
          return;
        }

        const data = (await res.json()) as { transcript?: string };
        const transcript = data.transcript?.trim() ?? '';
        if (!transcript) {
          ctx.onError?.('Could not catch that clearly. Please speak again or type below.');
          setMicState('Idle');
          return;
        }

        await processTranscript(transcript);
      } catch {
        if (requestId !== requestIdRef.current) return;
        ctx.onError?.('Network error during transcription. Type your command below.');
        setMicState('Idle');
      }
    },
    [processTranscript]
  );

  const startListening = useCallback(async () => {
    cancelPending();
    const recordingId = requestIdRef.current;
    latest.current.onError?.(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicPermission('unsupported');
      setMicState('Idle');
      latest.current.onError?.('Microphone unavailable in this browser. Type your command instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (recordingId !== requestIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      setMicPermission('granted');
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const activeMime = recorder.mimeType || mimeType || 'audio/webm';
        const audioBlob = new Blob(chunksRef.current, { type: activeMime });
        chunksRef.current = [];
        recorderRef.current = null;
        releaseStream();

        if (recordingId !== requestIdRef.current) {
          setMicState('Idle');
          return;
        }
        if (audioBlob.size === 0) {
          latest.current.onError?.('No audio captured. Tap the orb and speak clearly.');
          setMicState('Idle');
          return;
        }
        void transcribeBlob(audioBlob, activeMime);
      };

      recorder.start();
      setMicState('Listening');
    } catch (error) {
      if (recordingId !== requestIdRef.current) return;
      releaseStream();
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      if (denied) setMicPermission('denied');
      setMicState('Idle');
      latest.current.onError?.(
        denied
          ? 'Microphone permission denied. Type your command below instead.'
          : 'Could not access microphone. Type your command below.'
      );
    }
  }, [cancelPending, releaseStream, transcribeBlob]);

  const stopListening = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      setMicState('Processing');
      recorder.stop();
    } else {
      releaseStream();
      setMicState('Idle');
    }
  }, [releaseStream]);

  const submitTextCommand = useCallback(
    async (text: string) => {
      cancelPending();
      await processTranscript(text);
    },
    [cancelPending, processTranscript]
  );

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore already stopped
        }
      }
      releaseStream();
      stopNarration();
    };
  }, [releaseStream, stopNarration]);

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
