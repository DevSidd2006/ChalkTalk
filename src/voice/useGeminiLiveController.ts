import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguagePreference, LearningLevel, PendingClarification, ProjectileParams, StructuredAction, VoiceController } from '../contracts/chalktalk.ts';
import { parseStructuredAction } from '../nlu/parser.ts';
import { runLocalFallback } from '../nlu/localFallback.ts';

interface UseVoiceControllerOptions {
  learningLevel: LearningLevel;
  language: LanguagePreference;
  currentParams: ProjectileParams | null;
  pendingClarification: PendingClarification | null;
  activeQuestion: string | null;
  onTranscript: (transcript: string) => void;
  onAction: (action: StructuredAction) => void;
  onError?: (message: string | null) => void;
}

const LIVE_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';
const MODEL = 'models/gemini-3.8-live';

function pcmBase64(samples: Float32Array, inputRate: number): string {
  const length = Math.ceil(samples.length * 16000 / inputRate);
  const bytes = new Uint8Array(length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[Math.min(samples.length - 1, Math.floor(i * inputRate / 16000))]));
    view.setInt16(i * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function decodePcm(base64: string): Float32Array {
  const binary = atob(base64);
  const count = Math.floor(binary.length / 2);
  const bytes = new Uint8Array(count * 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i += 1) samples[i] = view.getInt16(i * 2, true) / 32768;
  return samples;
}

export function useGeminiLiveController(options: UseVoiceControllerOptions): VoiceController {
  const [micState, setMicState] = useState<VoiceController['micState']>('Idle');
  const [micPermission, setMicPermission] = useState<VoiceController['micPermission']>('unknown');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const latest = useRef(options);
  latest.current = options;
  const socket = useRef<WebSocket | null>(null);
  const setupReady = useRef(false);
  const capture = useRef<{ stream: MediaStream; context: AudioContext; source: MediaStreamAudioSourceNode; processor: ScriptProcessorNode; sink: GainNode } | null>(null);
  const playback = useRef<AudioContext | null>(null);
  const sources = useRef<AudioBufferSourceNode[]>([]);
  const nextPlayTime = useRef(0);
  const suppressAudio = useRef(false);
  const generation = useRef(0);
  const pendingTranscript = useRef('');

  const send = useCallback((value: object) => {
    if (socket.current?.readyState === WebSocket.OPEN && setupReady.current) {
      socket.current.send(JSON.stringify(value));
    }
  }, []);

  const stopNarration = useCallback(() => {
    suppressAudio.current = true;
    for (const source of sources.current) {
      try { source.stop(); } catch { /* already stopped */ }
    }
    sources.current = [];
    nextPlayTime.current = 0;
    setIsSpeaking(false);
  }, []);

  const stopCapture = useCallback((flush: boolean) => {
    const active = capture.current;
    capture.current = null;
    if (active) {
      active.processor.disconnect();
      active.source.disconnect();
      active.sink.disconnect();
      active.stream.getTracks().forEach((track) => track.stop());
      void active.context.close();
    }
    if (flush) send({ realtimeInput: { audioStreamEnd: true } });
  }, [send]);

  const cancelPending = useCallback(() => {
    generation.current += 1;
    stopCapture(false);
    stopNarration();
    socket.current?.close();
    socket.current = null;
    setupReady.current = false;
    pendingTranscript.current = '';
    setMicState('Idle');
  }, [stopCapture, stopNarration]);

  const playChunk = useCallback(async (base64: string) => {
    if (suppressAudio.current) return;
    if (!playback.current || playback.current.state === 'closed') playback.current = new AudioContext();
    const context = playback.current;
    await context.resume();
    if (suppressAudio.current) return;
    const samples = decodePcm(base64);
    if (!samples.length) return;
    const buffer = context.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(new Float32Array(samples), 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    const start = Math.max(context.currentTime, nextPlayTime.current);
    source.start(start);
    nextPlayTime.current = start + buffer.duration;
    sources.current.push(source);
    setIsSpeaking(true);
    source.onended = () => {
      sources.current = sources.current.filter((item) => item !== source);
      if (!sources.current.length) setIsSpeaking(false);
    };
  }, []);

  const connect = useCallback(async (): Promise<WebSocket> => {
    if (socket.current?.readyState === WebSocket.OPEN && setupReady.current) return socket.current;
    const response = await fetch('/api/live-token', { method: 'POST' });
    if (!response.ok) throw new Error('Gemini Live is unavailable. Check the server API key.');
    const payload = (await response.json()) as { token?: string };
    if (!payload.token) throw new Error('Gemini Live token was missing.');
    const ws = new WebSocket(`${LIVE_URL}?access_token=${encodeURIComponent(payload.token)}`);
    socket.current = ws;
    setupReady.current = false;
    const connected = new Promise<WebSocket>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Gemini Live connection timed out.')), 10000);
      ws.onerror = () => { window.clearTimeout(timer); reject(new Error('Gemini Live connection failed.')); };
      ws.onclose = () => {
        window.clearTimeout(timer);
        if (socket.current === ws) {
          socket.current = null;
          setupReady.current = false;
          stopCapture(false);
          setMicState('Idle');
        }
      };
      ws.onopen = () => {
        const ctx = latest.current;
        ws.send(JSON.stringify({ setup: {
          model: MODEL,
          responseModalities: ['AUDIO'],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: { parts: [{ text: `You are ChalkTalk, a concise physics tutor. Respond in ${ctx.language}. The student is in classes ${ctx.learningLevel === '4_7' ? '4-7' : '8-12'}. Current projectile parameters: ${JSON.stringify(ctx.currentParams)}. Pending clarification: ${JSON.stringify(ctx.pendingClarification)}. Active question: ${JSON.stringify(ctx.activeQuestion)}. For every student command or answer, call apply_lesson_action exactly once with a JSON string matching StructuredAction: action_type (create_simulation, modify_parameter, clarify, answer_socratic, unsupported), concept projectile_motion, learning_level, parameters or null, delta or null, ambiguity {is_ambiguous,field,candidates,question}, socratic or null, spoken_reply under 10 words. Never invent a missing number. When the tool confirms, speak its spoken_reply briefly.` }] },
          tools: [{ functionDeclarations: [{
            name: 'apply_lesson_action',
            description: 'Apply one validated lesson action before speaking the reply.',
            parameters: { type: 'OBJECT', properties: { json: { type: 'STRING', description: 'Complete StructuredAction JSON' } }, required: ['json'] },
          }] }],
        } }));
      };
      ws.onmessage = (event: MessageEvent<string>) => {
        if (socket.current !== ws) return;
        let message: Record<string, unknown>;
        try { message = JSON.parse(event.data) as Record<string, unknown>; } catch { return; }
        if (message.setupComplete) {
          window.clearTimeout(timer);
          setupReady.current = true;
          resolve(ws);
          return;
        }
        const content = message.serverContent as { inputTranscription?: { text?: string }; outputTranscription?: { text?: string }; modelTurn?: { parts?: Array<{ inlineData?: { data?: string } }> }; interrupted?: boolean; turnComplete?: boolean } | undefined;
        if (content?.interrupted) stopNarration();
        if (content?.inputTranscription?.text) {
          pendingTranscript.current += content.inputTranscription.text;
          latest.current.onTranscript(pendingTranscript.current);
        }
        if (content?.outputTranscription?.text) setMicState('Asking');
        for (const part of content?.modelTurn?.parts ?? []) {
          if (part.inlineData?.data && !suppressAudio.current) void playChunk(part.inlineData.data);
        }
        const calls = (message.toolCall as { functionCalls?: Array<{ id?: string; name?: string; args?: { json?: string } }> } | undefined)?.functionCalls ?? [];
        if (calls.length) {
          const responses = calls.map((call) => {
            if (call.name !== 'apply_lesson_action') return { id: call.id, name: call.name, response: { error: 'Unknown tool' } };
            const action = parseStructuredAction(call.args?.json ?? '', latest.current.learningLevel);
            latest.current.onAction(action);
            setMicState(action.action_type === 'clarify' ? 'Asking' : 'Updating');
            return { id: call.id, name: call.name, response: { result: 'Applied', spoken_reply: action.spoken_reply } };
          });
          send({ toolResponse: { functionResponses: responses } });
        }
        if (content?.turnComplete) {
          pendingTranscript.current = '';
          setMicState(capture.current ? 'Listening' : 'Idle');
        }
      };
    });
    try { return await connected; } catch (error) { ws.close(); throw error; }
  }, [playChunk, send, stopCapture, stopNarration]);

  const startListening = useCallback(async () => {
    stopNarration();
    stopCapture(false);
    suppressAudio.current = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      latest.current.onError?.('Microphone unavailable. Type your command instead.');
      return;
    }
    const id = ++generation.current;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (id !== generation.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      setMicPermission('granted');
      const ws = await connect();
      if (id !== generation.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      const context = new AudioContext();
      await context.resume();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      const sink = context.createGain();
      sink.gain.value = 0;
      processor.onaudioprocess = (event) => {
        if (id !== generation.current || ws.readyState !== WebSocket.OPEN) return;
        send({ realtimeInput: { audio: { data: pcmBase64(event.inputBuffer.getChannelData(0), context.sampleRate), mimeType: 'audio/pcm;rate=16000' } } });
      };
      source.connect(processor);
      processor.connect(sink);
      sink.connect(context.destination);
      capture.current = { stream, context, source, processor, sink };
      setMicState('Listening');
      latest.current.onError?.(null);
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      if (id !== generation.current) return;
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      if (denied) setMicPermission('denied');
      setMicState('Idle');
      latest.current.onError?.(denied ? 'Microphone denied. Type your command instead.' : error instanceof Error ? error.message : 'Voice unavailable. Type your command instead.');
    }
  }, [connect, send, stopCapture, stopNarration]);

  const stopListening = useCallback(() => { stopCapture(true); setMicState('Processing'); }, [stopCapture]);
  const submitTextCommand = useCallback(async (text: string) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    stopNarration();
    suppressAudio.current = false;
    latest.current.onTranscript(cleaned);
    try {
      await connect();
      send({ clientContent: { turns: [{ role: 'user', parts: [{ text: cleaned }] }], turnComplete: true } });
      setMicState('Processing');
      latest.current.onError?.(null);
    } catch {
      const ctx = latest.current;
      ctx.onAction(runLocalFallback({ transcript: cleaned, learningLevel: ctx.learningLevel, language: ctx.language, currentParams: ctx.currentParams, pendingClarification: ctx.pendingClarification, activeQuestion: ctx.activeQuestion }));
      ctx.onError?.('Live voice unavailable; using local text commands.');
      setMicState('Idle');
    }
  }, [connect, send, stopNarration]);

  useEffect(() => () => {
    generation.current += 1;
    stopCapture(false);
    socket.current?.close();
    stopNarration();
    if (playback.current) void playback.current.close();
  }, [stopCapture, stopNarration]);

  return { micState, micPermission, isSpeaking, startListening, stopListening, retrySpeech: startListening, stopNarration, cancelPending, submitTextCommand };
}
