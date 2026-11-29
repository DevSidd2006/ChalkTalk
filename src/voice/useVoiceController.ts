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

export interface UseVoiceControllerOptions {
  learningLevel: LearningLevel;
  language: LanguagePreference;
  currentParams: ProjectileParams | null;
  pendingClarification: PendingClarification | null;
  activeQuestion: string | null;
  onTranscript: (transcript: string) => void;
  onAction: (action: StructuredAction) => void;
  onError?: (message: string | null) => void;
}

interface RespondApiPayload {
  action: StructuredAction;
  audioBase64?: string;
  audioMime?: string;
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? '';
}

function base64ToBlob(base64: string, mime: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function useVoiceController(options: UseVoiceControllerOptions): VoiceController {
  const {
    learningLevel,
    language,
    currentParams,
    pendingClarification,
    activeQuestion,
    onTranscript,
    onAction,
    onError,
  } = options;

  const [micState, setMicState] = useState<MicState>('Idle');
  const [micPermission, setMicPermission] = useState<VoiceController['micPermission']>('unknown');
  const [isSpeaking, setIsSpeaking] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const lastTranscriptRef = useRef<string>('');
  const requestIdRef = useRef(0);

  // Keep latest options in a ref so async callbacks never read stale state
  const latestRef = useRef({
    learningLevel,
    language,
    currentParams,
    pendingClarification,
    activeQuestion,
    onTranscript,
    onAction,
    onError,
  });
  latestRef.current = {
    learningLevel,
    language,
    currentParams,
    pendingClarification,
    activeQuestion,
    onTranscript,
    onAction,
    onError,
  };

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
    stopNarration();
  }, [stopNarration]);

  const speakText = useCallback(
    async (
      text: string,
      level: LearningLevel,
      lang: LanguagePreference,
      audioBase64?: string,
      audioMime?: string,
      nextMicState: MicState = 'Asking'
    ) => {
      if (!text.trim()) {
        setMicState('Idle');
        return;
      }

      stopNarration();
      setIsSpeaking(true);
      setMicState(nextMicState);

      if (audioBase64 && audioMime && typeof Audio !== 'undefined') {
        try {
          const blob = base64ToBlob(audioBase64, audioMime);
          const url = URL.createObjectURL(blob);
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audioRef.current = audio;

          await new Promise<void>((resolve) => {
            audio.onended = () => resolve();
            audio.onerror = () => resolve();
            audio.play().catch(() => resolve());
          });

          if (audioRef.current === audio) {
            stopNarration();
          }
          return;
        } catch {
          // Fall through to browser speechSynthesis
        }
      }

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        await new Promise<void>((resolve) => {
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = lang === 'en' ? 'en-IN' : 'hi-IN';
          utterance.rate = level === '4_7' ? 0.88 : 1.0;
          utterance.onend = () => resolve();
          utterance.onerror = () => resolve();
          window.speechSynthesis.speak(utterance);
        });
      }

      setIsSpeaking(false);
      setMicState((prev) => (prev === 'Asking' || prev === 'Updating' ? 'Idle' : prev));
    },
    [stopNarration]
  );

  const processTranscript = useCallback(
    async (transcript: string) => {
      const requestId = ++requestIdRef.current;
      const cleaned = transcript.trim();
      if (!cleaned) {
        setMicState('Idle');
        return;
      }

      lastTranscriptRef.current = cleaned;
      const ctx = latestRef.current;
      ctx.onTranscript(cleaned);
      ctx.onError?.(null);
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
        if (res.ok) {
          payload = (await res.json()) as RespondApiPayload;
        }
      } catch {
        payload = null;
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

      const isSimulationUpdate =
        action.action_type === 'create_simulation' || action.action_type === 'modify_parameter';

      if (isSimulationUpdate) {
        setMicState('Updating');
      }

      ctx.onAction(action);

      const narrationState: MicState =
        action.action_type === 'clarify' || action.socratic?.next_question ? 'Asking' : 'Updating';

      await speakText(
        action.spoken_reply,
        ctx.learningLevel,
        ctx.language,
        payload?.audioBase64,
        payload?.audioMime,
        narrationState
      );
    },
    [speakText]
  );

  const transcribeBlob = useCallback(
    async (blob: Blob, mimeType: string) => {
      const requestId = requestIdRef.current;
      const ctx = latestRef.current;
      setMicState('Processing');

      try {
        const formData = new FormData();
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
        formData.append('audio', blob, `recording.${ext}`);
        formData.append('language', ctx.language);

        const res = await fetch('/api/stt', {
          method: 'POST',
          body: formData,
        });
        if (requestId !== requestIdRef.current) return;

        if (!res.ok) {
          ctx.onError?.('Voice server unavailable. Use the typed command box below.');
          setMicState('Idle');
          return;
        }

        const data = (await res.json()) as { transcript?: string };
        const transcript = data.transcript?.trim() ?? '';
        if (!transcript) {
          ctx.onError?.('Could not catch that clearly. Please retry or type your command.');
          setMicState('Idle');
          return;
        }

        await processTranscript(transcript);
      } catch {
        ctx.onError?.('Network error during transcription. Use the typed command box below.');
        setMicState('Idle');
      }
    },
    [processTranscript]
  );

  const startListening = useCallback(async () => {
    // Barge-in: immediately halt any active narration before capturing mic
    cancelPending();
    const recordingId = requestIdRef.current;
    latestRef.current.onError?.(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicPermission('unsupported');
      setMicState('Idle');
      latestRef.current.onError?.('Microphone not supported in this browser. Please type your command.');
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
        releaseStream();

        if (recordingId !== requestIdRef.current) {
          setMicState('Idle');
          return;
        }

        if (audioBlob.size === 0) {
          setMicState('Idle');
          return;
        }
        void transcribeBlob(audioBlob, activeMime);
      };

      recorder.start();
      setMicState('Listening');
    } catch (err) {
      if (recordingId !== requestIdRef.current) return;
      releaseStream();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicPermission('denied');
        latestRef.current.onError?.('Microphone permission denied. Type your command below instead.');
      } else {
        latestRef.current.onError?.('Could not access microphone. Type your command below.');
      }
      setMicState('Idle');
    }
  }, [cancelPending, releaseStream, transcribeBlob]);

  const stopListening = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      releaseStream();
      setMicState('Idle');
    }
  }, [releaseStream]);

  const retrySpeech = useCallback(async () => {
    await startListening();
  }, [startListening]);

  const submitTextCommand = useCallback(
    async (text: string) => {
      cancelPending();
      await processTranscript(text);
    },
    [cancelPending, processTranscript]
  );

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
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
    retrySpeech,
    stopNarration,
    cancelPending,
    submitTextCommand,
  };
}
