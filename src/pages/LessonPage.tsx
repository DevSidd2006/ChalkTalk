/**
 * ChalkTalk — Lesson Page (FeynmanAI-inspired real-time tutor platform)
 *
 * Complete pipeline:
 *   Mic → STT → AI Tutor (LLM) → StructuredAction + DrawingFrames + SpokenReply
 *       → Physics Reducer (canvas animation) + TTS (speech) + TldrawDrawingLayer (chalkboard annotations)
 *       → Chat transcript (user bubbles, assistant captions, simulation cards, Socratic Q&A)
 *
 * The tutor draws on the chalkboard in real time while speaking — exactly like FeynmanAI.
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { ChalkboardCanvas } from '../canvas/ChalkboardCanvas';
import { DrawingLayer } from '../canvas/DrawingLayer';
import { ChatView } from '../components/chat/ChatView';
import { VoiceOrb } from '../components/VoiceOrb';
import {
  INITIAL_SIMULATION_STATE,
  simulationReducer,
} from '../engine/reducer';
import { useVoicePipeline } from '../voice/useVoicePipeline';
import { registerDefaultConcepts } from '../simulations';
import type { ChatMessage } from '../components/chat/types';
import type { StructuredAction } from '../contracts/chalktalk';
import type { DrawingFrame } from '../canvas/DrawingTypes';
import '../styles/chalkboard.css';

registerDefaultConcepts();

const nanoId = () => Math.random().toString(36).slice(2, 11);

function actionToChatMessage(
  action: StructuredAction,
  state: any
): ChatMessage | null {
  const { spoken_reply, action_type, socratic, ambiguity } = action;

  if (action_type === 'clarify') {
    return {
      id: nanoId(),
      role: 'assistant',
      type: 'caption',
      content: spoken_reply || ambiguity.question || 'One detail needed.',
      createdAt: Date.now(),
    };
  }

  if (action_type === 'answer_socratic') {
    if (!socratic) return null;
    const resolved = socratic.is_resolved
      ? 'mastered'
      : socratic.bucket === 'known_misconception'
        ? 'hint_given'
        : 'awaiting_answer';
    return {
      id: nanoId(),
      role: 'assistant',
      type: 'socratic',
      content: socratic.feedback || spoken_reply,
      socratic: {
        question: socratic.next_question || socratic.feedback || spoken_reply,
        stage: resolved as 'awaiting_answer' | 'hint_given' | 'mastered',
        onAnswer: () => {
          // Handled by parent
        },
      },
      createdAt: Date.now(),
    };
  }

  if (action_type === 'unsupported') {
    return {
      id: nanoId(),
      role: 'assistant',
      type: 'caption',
      content: spoken_reply || 'This topic is not available yet.',
      createdAt: Date.now(),
    };
  }

  // create_simulation or modify_parameter → simulation message
  return {
    id: nanoId(),
    role: 'assistant',
    type: 'simulation',
    content: spoken_reply,
    simulation: {
      baseline: state.baselineRun ?? null,
      comparison: state.comparisonRun ?? null,
      deltas: (state.deltas ?? null) as { [key: string]: number } | null,
    },
    createdAt: Date.now(),
  };
}

export default function LessonPage() {
  const [state, dispatch] = useReducer(simulationReducer, INITIAL_SIMULATION_STATE);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [animateTrigger, setAnimateTrigger] = useState(0);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [drawingSession, setDrawingSession] = useState<{
    frames: DrawingFrame[];
    language: 'hinglish' | 'hi' | 'en';
    autoPlay: boolean;
  } | null>(null);
  const commandRef = useRef<HTMLInputElement>(null);
  const conceptRef = useRef<string | null>(null);

  const level = state.learningLevel;
  const language = state.language;

  const apiKey = undefined;

  const voice = useVoicePipeline({
    learningLevel: level,
    language,
    currentParams: state.comparisonRun?.params ?? state.baselineRun?.params ?? null,
    pendingClarification: state.pendingClarification,
    activeQuestion: state.activeQuestion,
    currentConcept: conceptRef.current,
    apiKey,
    onTranscript: (transcript) => {
      dispatch({ type: 'SET_TRANSCRIPT', payload: transcript });
      setChatHistory((prev) => [
        ...prev,
        {
          id: nanoId(),
          role: 'user',
          type: 'transcript',
          content: transcript,
          createdAt: Date.now(),
        },
      ]);
    },
    onCaption: (caption) => {
      dispatch({ type: 'SET_CAPTION', payload: caption });
      setChatHistory((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === 'assistant' && (last.type === 'caption' || last.type === 'socratic')) {
          return [...prev.slice(0, -1), { ...last, content: caption }];
        }
        return [
          ...prev,
          {
            id: nanoId(),
            role: 'assistant',
            type: 'caption',
            content: caption,
            createdAt: Date.now(),
          },
        ];
      });
    },
    onAction: (action: StructuredAction) => {
      const nextState = simulationReducer(stateRef.current, {
        type: 'APPLY_STRUCTURED_ACTION',
        payload: action,
      });
      stateRef.current = nextState;
      dispatch({ type: 'APPLY_STRUCTURED_ACTION', payload: action });
      if (action.concept) conceptRef.current = action.concept;

      if (
        action.action_type === 'create_simulation' ||
        action.action_type === 'modify_parameter'
      ) {
        setAnimateTrigger((v) => v + 1);
      }

      const msg = actionToChatMessage(action, nextState);
      if (msg) {
        setChatHistory((prev) => [...prev, msg]);
      }
      // Add Socratic question when parameter is modified
      const activeQ = nextState.activeQuestion;
      if (action.action_type === 'modify_parameter' && activeQ) {
        setChatHistory((prev) => [
          ...prev,
          {
            id: nanoId(),
            role: 'assistant',
            type: 'socratic',
            content: activeQ,
            socratic: {
              question: activeQ,
              stage: 'awaiting_answer',
              onAnswer: () => {},
            },
            createdAt: Date.now(),
          },
        ]);
      }
    },
    onDrawingFrames: (frames: DrawingFrame[]) => {
      setDrawingSession({ frames, language, autoPlay: true });
    },
    onSpokenReply: () => {
      // Handled via onCaption
    },
    onError: (message) => {
      dispatch({ type: 'SET_ERROR', payload: message });
      if (!message) return;
      setChatHistory((prev) => [
        ...prev,
        {
          id: nanoId(),
          role: 'assistant',
          type: 'error',
          content: message,
          createdAt: Date.now(),
        },
      ]);
    },
  });

  const handleCommand = useCallback(
    async (text: string) => {
      await voice.submitTextCommand(text);
    },
    [voice]
  );

  const handleSocraticAnswer = useCallback(
    (text: string) => {
      void voice.submitTextCommand(text);
    },
    [voice]
  );

  const handleReplay = useCallback(() => {
    setAnimateTrigger((v) => v + 1);
  }, []);

  // When drawing session completes, clear it
  useEffect(() => {
    if (drawingSession && !drawingSession.autoPlay) {
      setDrawingSession(null);
    }
  }, [drawingSession]);

  // Focus typed input when mic is denied or an error is present
  useEffect(() => {
    if (
      voice.micPermission === 'denied' ||
      voice.micPermission === 'unsupported' ||
      state.errorNotice
    ) {
      commandRef.current?.focus();
      commandRef.current?.select();
    }
  }, [voice.micPermission, state.errorNotice]);

  return (
    <div className="app-shell lesson-shell">
      <div className="workspace workspace-clean">
        {/* ---------- Left: Chat (explanation transcript) ---------- */}
        <aside className="voice-panel chat-sidebar" aria-label="Voice tutor">
          <VoiceOrb
            voice={{
              micState: voice.micState,
              micPermission: voice.micPermission,
              isSpeaking: voice.isSpeaking,
              startListening: voice.startListening,
              stopListening: voice.stopListening,
              retrySpeech: voice.retrySpeech,
              stopNarration: voice.stopNarration,
              cancelPending: voice.cancelPending,
              submitTextCommand: voice.submitTextCommand,
            }}
          />
          <ChatView
            messages={chatHistory}
            level={level}
            language={language}
            onCommand={handleCommand}
            onSocraticAnswer={handleSocraticAnswer}
            onReplaySimulation={handleReplay}
          />
        </aside>

        {/* ---------- Right: Canvas + Tldraw DrawingLayer ---------- */}
        <main className="stage stage-clean" aria-label="Lesson board">
          <div
            className="canvas-container"
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <ChalkboardCanvas
              baselineRun={state.baselineRun}
              comparisonRun={state.comparisonRun}
              learningLevel={level}
              animateTrigger={animateTrigger}
              concept={conceptRef.current ?? null}
            />
            <DrawingLayer
              session={
                drawingSession
                  ? {
                      id: 'current',
                      frames: drawingSession.frames,
                      currentFrame: 0,
                      isPlaying: true,
                      isPaused: false,
                    }
                  : null
              }
              onFrameComplete={() => {}}
              onSessionComplete={() => {
                setDrawingSession((s) =>
                  s && s.autoPlay ? { ...s, autoPlay: false } : s
                );
              }}
              width={900}
              height={480}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
