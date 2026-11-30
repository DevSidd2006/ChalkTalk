/**
 * ChalkTalk — Lesson Page (FeynmanAI-inspired real-time tutor platform)
 *
 * Complete pipeline:
 *   Mic → STT → AI Tutor (LLM) → StructuredAction + DrawingFrames + SpokenReply
 *       → Physics Reducer (canvas animation) + LessonPlaybackController (narration/timeline)
 *         + ChalkScriptSvgLayer (validated generative chalkboard annotations)
 *       → Chat transcript (user bubbles, assistant captions, simulation cards, Socratic Q&A)
 *
 * The tutor draws on the chalkboard in real time while speaking — exactly like FeynmanAI.
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { ChalkboardCanvas } from '../canvas/ChalkboardCanvas';
import { ChalkScriptSvgLayer } from '../canvas/ChalkScriptSvgLayer';
import { AppHeader } from '../components/AppHeader';
import { ChatView } from '../components/chat/ChatView';
import { BlackboardEmptyState } from '../components/classroom/BlackboardEmptyState';
import { BlackboardToolbar } from '../components/classroom/BlackboardToolbar';
import { SimulationMetrics } from '../components/classroom/SimulationMetrics';
import { SocraticQuestionCard } from '../components/classroom/SocraticQuestionCard';
import { VoiceOrb } from '../components/VoiceOrb';
import {
  INITIAL_SIMULATION_STATE,
  simulationReducer,
} from '../engine/reducer';
import { useVoicePipeline } from '../voice/useVoicePipeline';
import { registerDefaultConcepts } from '../simulations';
import type { ChatMessage } from '../components/chat/types';
import type { LanguagePreference, LearningLevel, SimulationState, StructuredAction } from '../contracts/chalktalk';
import type { LessonVisualSegment } from '../canvas/DrawingTypes';
import type { ChalkScriptSegment } from '../contracts/chalkScript';
import { normalizeDrawingPayload } from '../services/chalkScriptAdapter';
import { plotQuadratic } from '../mathematics/graph';
import { pendulumEngine, waveEngine } from '../simulations/physics/kinematics';
import { reflectionEngine, refractionEngine } from '../simulations/physics/optics';
import { visibleObjectIds } from '../scene/visibleObjectIds';
import '../styles/chalkboard.css';

registerDefaultConcepts();

const nanoId = () => Math.random().toString(36).slice(2, 11);

function quadraticLessonSegments(a: number): ChalkScriptSegment[] {
  const raw = plotQuadratic({ a, b: 0, c: 0 }, { minX: -4, maxX: 4, samples: 61, maxAbsY: 8 });
  const points = raw.map((point) => ({
    x: 120 + ((point.x + 4) / 8) * 760,
    y: 520 - ((point.y + 2) / 10) * 380,
  }));
  return normalizeDrawingPayload([{
    id: 'quadratic-control-scene',
    actions: [
      { type: 'board.clear' },
      { type: 'object.create', object: { id: 'quadratic-axes', kind: 'axes', geometry: {}, position: { x: 120, y: 520 }, style: { stroke: '#fbbf24', strokeWidth: 3 } } },
      { type: 'object.create', object: { id: 'quadratic-curve', kind: 'graph', geometry: {}, style: { stroke: '#60a5fa', strokeWidth: 4 } } },
      { type: 'graph.plot', target: 'quadratic-curve', series: [{ label: `y = ${a}x²`, points }] },
      { type: 'object.create', object: { id: 'quadratic-label', kind: 'equation', geometry: { latex: `y = ${a}x²` }, position: { x: 150, y: 90 }, style: { stroke: '#f8fafc', strokeWidth: 2 } } },
    ],
    narration: { text: `The coefficient a is ${a}.` },
    delayMs: 250,
  }]);
}

function opticsLessonSegments(concept: 'reflection' | 'refraction', angle: number, n2: number): ChalkScriptSegment[] {
  const radians = angle * Math.PI / 180;
  const refracted = concept === 'refraction'
    ? Number(refractionEngine.compute({ incident_angle_deg: angle, n1: 1, n2 }).metrics.refracted_angle_deg)
    : angle;
  const refractedRadians = refracted * Math.PI / 180;
  const incidentEnd = { x: 500 - Math.sin(radians) * 260, y: 500 - Math.cos(radians) * 260 };
  const outgoingEnd = concept === 'reflection'
    ? { x: 500 + Math.sin(radians) * 260, y: 500 - Math.cos(radians) * 260 }
    : { x: 500 + Math.sin(refractedRadians) * 260, y: 500 + Math.cos(refractedRadians) * 260 };
  const model = concept === 'reflection' ? reflectionEngine.compute({ incident_angle_deg: angle }) : refractionEngine.compute({ incident_angle_deg: angle, n1: 1, n2 });
  const outgoingLabel = concept === 'reflection' ? `reflected angle = ${Number(model.metrics.reflected_angle_deg).toFixed(1)}°` : `refracted angle = ${Number(model.metrics.refracted_angle_deg).toFixed(1)}°`;
  return normalizeDrawingPayload([{
    id: `${concept}-control-scene`,
    actions: [
      { type: 'board.clear' },
      { type: 'object.create', object: { id: 'optics-boundary', kind: 'line', geometry: { points: [{ x: 100, y: 500 }, { x: 900, y: 500 }] }, style: { stroke: '#f8fafc', strokeWidth: 5 } } },
      { type: 'object.create', object: { id: 'optics-normal', kind: 'dashed', geometry: { points: [{ x: 500, y: 120 }, { x: 500, y: 880 }] }, style: { stroke: '#94a3b8', strokeWidth: 3 } } },
      { type: 'object.create', object: { id: 'incident-ray', kind: 'arrow', geometry: { points: [incidentEnd, { x: 500, y: 500 }] }, style: { stroke: '#60a5fa', strokeWidth: 5 }, semanticRole: 'incident_ray' } },
      { type: 'object.create', object: { id: 'outgoing-ray', kind: 'arrow', geometry: { points: [{ x: 500, y: 500 }, outgoingEnd] }, style: { stroke: '#4ade80', strokeWidth: 5 }, semanticRole: concept === 'reflection' ? 'reflected_ray' : 'refracted_ray' } },
      { type: 'object.create', object: { id: 'optics-equation', kind: 'equation', geometry: { latex: concept === 'reflection' ? `i = r = ${angle}°` : `n_1 sin(i) = n_2 sin(r)` }, position: { x: 150, y: 100 }, style: { stroke: '#f8fafc' } } },
      { type: 'drawText', x: 150, y: 180, text: outgoingLabel, color: '#f8fafc', fontSize: 22 },
    ],
    delayMs: 200,
  }]);
}

function motionLessonSegments(concept: 'simple_pendulum' | 'sinusoidal_wave', parameter: number): ChalkScriptSegment[] {
  if (concept === 'sinusoidal_wave') {
    const run = waveEngine.compute({ amplitude_m: 1, wavelength_m: 4, frequency_hz: parameter, duration_s: 2, samples: 61 });
    const points = (run.points ?? []).map((point) => ({ x: 150 + Number(point.t) / 2 * 700, y: 360 - Number(point.displacement_m) * 130 }));
    return normalizeDrawingPayload([{ actions: [{ type: 'board.clear' }, { type: 'object.create', object: { id: 'wave-control-curve', kind: 'graph', geometry: { series: [{ label: 'wave', points }] }, style: { stroke: '#c084fc', strokeWidth: 4 } } }, { type: 'object.create', object: { id: 'wave-control-label', kind: 'equation', geometry: { latex: `v = fλ, f = ${parameter.toFixed(2)} Hz` }, position: { x: 180, y: 100 }, style: { stroke: '#f8fafc' } } }], delayMs: 150 }]);
  }
  const run = pendulumEngine.compute({ length_m: parameter, gravity_mps2: 9.8, amplitude_deg: 10, duration_s: 4, samples: 61 });
  const points = (run.points ?? []).map((point) => ({ x: 500 + Number(point.bob_x_m) * 140, y: 180 + Number(point.bob_height_m) * 140 }));
  return normalizeDrawingPayload([{ actions: [{ type: 'board.clear' }, { type: 'object.create', object: { id: 'pendulum-control-path', kind: 'polyline', geometry: { points }, style: { stroke: '#f87171', strokeWidth: 4 }, semanticRole: 'pendulum_motion' } }, { type: 'object.create', object: { id: 'pendulum-control-label', kind: 'equation', geometry: { latex: `T = 2π√(L/g), L = ${parameter.toFixed(2)} m` }, position: { x: 170, y: 100 }, style: { stroke: '#f8fafc' } } }], delayMs: 150 }]);
}

function actionToChatMessage(
  action: StructuredAction,
  state: SimulationState,
  onSocraticAnswer: (text: string) => void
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
        onAnswer: onSocraticAnswer,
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

  if (action_type === 'create_concept_simulation' || action_type === 'modify_concept_parameter') {
    return {
      id: nanoId(),
      role: 'assistant',
      type: 'simulation',
      content: spoken_reply,
      conceptSimulation: {
        concept: action.concept,
        baseline: state.conceptBaselineRun,
        comparison: state.conceptComparisonRun,
        deltas: state.conceptDeltas,
      },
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
      deltas: state.deltas,
    },
    createdAt: Date.now(),
  };
}

interface LessonPageProps {
  onHome?: () => void;
  initialPrompt?: string;
  initialLanguage?: LanguagePreference;
}

export default function LessonPage({
  onHome,
  initialPrompt,
  initialLanguage,
}: LessonPageProps) {
  const [state, dispatch] = useReducer(simulationReducer, {
    ...INITIAL_SIMULATION_STATE,
    ...(initialLanguage ? { language: initialLanguage } : {}),
  });
  const stateRef = useRef(state);
  stateRef.current = state;
  const [animateTrigger, setAnimateTrigger] = useState(0);
  const [boardMode, setBoardMode] = useState<'projectile' | 'diagram'>('projectile');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chalkScriptSegments, setChalkScriptSegments] = useState<ChalkScriptSegment[]>([]);
  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const boardWorkspaceRef = useRef<HTMLElement>(null);
  const commandRef = useRef<HTMLInputElement>(null);
  const initialPromptSentRef = useRef(false);
  const [currentConcept, setCurrentConcept] = useState<string | null>(null);
  const [quadraticA, setQuadraticA] = useState(1);
  const [opticsAngle, setOpticsAngle] = useState(30);
  const [refractionN2, setRefractionN2] = useState(1.5);
  const [waveFrequency, setWaveFrequency] = useState(1);
  const [pendulumLength, setPendulumLength] = useState(1);

  const level = state.learningLevel;
  const language = state.language;

  const apiKey = undefined;

  const voice = useVoicePipeline({
    learningLevel: level,
    language,
    currentParams: state.comparisonRun?.params ?? state.baselineRun?.params ?? null,
    pendingClarification: state.pendingClarification,
    activeQuestion: state.activeQuestion,
    currentConcept,
    boardObjectIds: visibleObjectIds(chalkScriptSegments),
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
      if (action.concept) setCurrentConcept(action.concept);
      if (action.boardActions?.length) {
        const boardSegment: ChalkScriptSegment = {
          id: `board-context-${nanoId()}`,
          actions: action.boardActions,
        };
        const clearsBoard = action.boardActions.some((boardAction) => boardAction.type === 'board.clear');
        setChalkScriptSegments((previous) => (clearsBoard ? [boardSegment] : [...previous, boardSegment]).slice(-100));
      }

      if (
        action.action_type === 'create_simulation' ||
        action.action_type === 'modify_parameter' ||
        action.action_type === 'create_concept_simulation' ||
        action.action_type === 'modify_concept_parameter'
      ) {
        setBoardMode('projectile');
        setChalkScriptSegments([]);
        setAnimateTrigger((v) => v + 1);
      } else if (action.action_type === 'unsupported') {
        setBoardMode('diagram');
      }

      const msg = actionToChatMessage(action, nextState, handleSocraticAnswer);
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
              onAnswer: handleSocraticAnswer,
            },
            createdAt: Date.now(),
          },
        ]);
      }
    },
    onDrawingFrames: (frames: LessonVisualSegment[]) => {
      const incoming = normalizeDrawingPayload(frames);
      if (incoming.length === 0) return;
      const clearsBoard = incoming.some((segment) => segment.actions.some((action) => action.type === 'board.clear'));
      setChalkScriptSegments((previous) => {
        const next = clearsBoard ? incoming : [...previous, ...incoming];
        return next.slice(-100);
      });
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

  const handleClearSession = useCallback(() => {
    voice.cancelPending();
    dispatch({ type: 'CLEAR_SESSION' });
    setChatHistory([]);
    setChalkScriptSegments([]);
    setCurrentConcept(null);
    setQuadraticA(1);
    setOpticsAngle(30);
    setRefractionN2(1.5);
    setWaveFrequency(1);
    setPendulumLength(1);
  }, [voice]);

  const applyConceptDelta = useCallback((concept: string, param: string, value: number) => {
    if (!stateRef.current.conceptBaselineRun) return;
    const action: StructuredAction = {
      action_type: 'modify_concept_parameter',
      concept,
      learning_level: level,
      parameters: null,
      conceptParameters: {},
      conceptDelta: { param, operation: 'set', value },
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: 'Parameter updated.',
    };
    const nextState = simulationReducer(stateRef.current, { type: 'APPLY_STRUCTURED_ACTION', payload: action });
    stateRef.current = nextState;
    dispatch({ type: 'APPLY_STRUCTURED_ACTION', payload: action });
    setAnimateTrigger((current) => current + 1);
    setChatHistory((previous) => {
      const payload = {
        concept,
        baseline: nextState.conceptBaselineRun,
        comparison: nextState.conceptComparisonRun,
        deltas: nextState.conceptDeltas,
      };
      const last = previous.at(-1);
      if (last?.type === 'simulation' && last.conceptSimulation?.concept === concept) {
        return [...previous.slice(0, -1), { ...last, content: nextState.caption, conceptSimulation: payload }];
      }
      return [...previous, {
        id: nanoId(),
        role: 'assistant',
        type: 'simulation',
        content: nextState.caption,
        conceptSimulation: payload,
        createdAt: Date.now(),
      }];
    });
  }, [level]);

  const handleQuadraticChange = useCallback((value: number) => {
    setQuadraticA(value);
    setChalkScriptSegments(quadraticLessonSegments(value));
  }, []);

  const handleOpticsChange = useCallback((angle: number, n2: number) => {
    setOpticsAngle(angle);
    setRefractionN2(n2);
    if (currentConcept === 'reflection' || currentConcept === 'refraction') {
      setChalkScriptSegments(opticsLessonSegments(currentConcept, angle, n2));
      if (angle !== opticsAngle) applyConceptDelta(currentConcept, 'incident_angle_deg', angle);
      if (currentConcept === 'refraction' && n2 !== refractionN2) applyConceptDelta(currentConcept, 'n2', n2);
    }
  }, [applyConceptDelta, currentConcept, opticsAngle, refractionN2]);

  const handleMotionChange = useCallback((value: number) => {
    if (currentConcept === 'sinusoidal_wave') {
      setWaveFrequency(value);
      setChalkScriptSegments(motionLessonSegments(currentConcept, value));
      applyConceptDelta(currentConcept, 'frequency_hz', value);
    } else if (currentConcept === 'simple_pendulum') {
      setPendulumLength(value);
      setChalkScriptSegments(motionLessonSegments(currentConcept, value));
      applyConceptDelta(currentConcept, 'length_m', value);
    }
  }, [applyConceptDelta, currentConcept]);

  const handleReplay = useCallback(() => {
    setAnimateTrigger((v) => v + 1);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const target = boardWorkspaceRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (typeof target.requestFullscreen === 'function') {
      void target.requestFullscreen();
    }
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    if (initialPrompt && !initialPromptSentRef.current) {
      initialPromptSentRef.current = true;
      void voice.submitTextCommand(initialPrompt);
    }
  }, [initialPrompt, voice]);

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

  const activeTopicLabel = currentConcept
    ? currentConcept.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : state.baselineRun
      ? 'Projectile Motion'
      : 'Interactive Blackboard';

  const hasBoardContent = Boolean(
    (boardMode !== 'diagram' && (state.baselineRun || state.comparisonRun)) ||
      state.conceptBaselineRun ||
      chalkScriptSegments.length > 0
  );

  return (
    <div className="classroom-shell">
      <AppHeader
        onHome={onHome}
        rightSlot={
          <div className="classroom-header-controls">
            <span className="topic-pill">{activeTopicLabel}</span>

            <div className="segmented-control" role="group" aria-label="Learning level">
              <button
                type="button"
                aria-pressed={level === '4_7'}
                onClick={() => dispatch({ type: 'SET_LEARNING_LEVEL', payload: '4_7' as LearningLevel })}
              >
                Classes 4–7
              </button>
              <button
                type="button"
                aria-pressed={level === '8_12'}
                onClick={() => dispatch({ type: 'SET_LEARNING_LEVEL', payload: '8_12' as LearningLevel })}
              >
                Classes 8–12
              </button>
            </div>

            <label htmlFor="classroom-language" className="sr-only">
              Language
            </label>
            <select
              id="classroom-language"
              className="select-control"
              value={language}
              onChange={(e) => dispatch({ type: 'SET_LANGUAGE', payload: e.target.value as LanguagePreference })}
            >
              <option value="hinglish">Hinglish</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="en">English</option>
            </select>

            <button type="button" className="btn btn-sm" onClick={handleClearSession}>
              Reset
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleToggleFullscreen}
              aria-pressed={isFullscreen}
            >
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </button>
          </div>
        }
      />

      <div className="classroom-workspace">
        {/* ---------- Left: AI Teacher Panel (~30%) ---------- */}
        <aside
          className={`teacher-panel${drawerCollapsed ? ' drawer-collapsed' : ''}`}
          aria-label="AI Teacher Panel"
        >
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
            errorNotice={state.errorNotice}
          />

          <button
            type="button"
            className="btn btn-sm btn-ghost mobile-drawer-toggle"
            onClick={() => setDrawerCollapsed((prev) => !prev)}
            aria-expanded={!drawerCollapsed}
          >
            {drawerCollapsed ? 'Show conversation' : 'Hide conversation'}
          </button>

          <ChatView
            ref={commandRef}
            messages={chatHistory}
            level={level}
            language={language}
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
            onCommand={handleCommand}
            onSocraticAnswer={handleSocraticAnswer}
            onReplaySimulation={handleReplay}
          />
        </aside>

        {/* ---------- Right: Interactive Learning Board (~70%) ---------- */}
        <main
          ref={boardWorkspaceRef}
          className="board-workspace"
          aria-label="Interactive learning board"
        >
          <BlackboardToolbar
            topicLabel={activeTopicLabel}
            hasSimulation={Boolean(state.baselineRun || state.conceptBaselineRun)}
            isFullscreen={isFullscreen}
            onReplay={handleReplay}
            onReset={handleClearSession}
            onToggleFullscreen={handleToggleFullscreen}
          />

          <div className="board-stage">
            {!hasBoardContent && (
              <BlackboardEmptyState onSelectPrompt={(prompt) => void handleCommand(prompt)} />
            )}

            <ChalkboardCanvas
              baselineRun={boardMode === 'diagram' ? null : state.baselineRun}
              comparisonRun={boardMode === 'diagram' ? null : state.comparisonRun}
              learningLevel={level}
              animateTrigger={animateTrigger}
              concept={currentConcept}
            />
            <ChalkScriptSvgLayer
              segments={chalkScriptSegments}
              active={chalkScriptSegments.length > 0}
            />

            {currentConcept === 'quadratic_function' && (
              <label className="quadratic-control" htmlFor="quadratic-a">
                <span>Adjust a in y = ax²</span>
                <input
                  id="quadratic-a"
                  type="range"
                  min="-2"
                  max="2"
                  step="0.25"
                  value={quadraticA}
                  onChange={(event) => handleQuadraticChange(Number(event.target.value))}
                />
                <output>{quadraticA}</output>
              </label>
            )}
            {(currentConcept === 'reflection' || currentConcept === 'refraction') && (
              <label className="optics-control" htmlFor="optics-angle">
                <span>Incident angle</span>
                <input id="optics-angle" type="range" min="0" max="85" step="1" value={opticsAngle} onChange={(event) => handleOpticsChange(Number(event.target.value), refractionN2)} />
                <output>{opticsAngle}°</output>
                {currentConcept === 'refraction' && <><span>n₂</span><input aria-label="Second medium refractive index" type="range" min="1" max="2.5" step="0.05" value={refractionN2} onChange={(event) => handleOpticsChange(opticsAngle, Number(event.target.value))} /><output>{refractionN2.toFixed(2)}</output></>}
              </label>
            )}
            {currentConcept === 'sinusoidal_wave' && (
              <label className="motion-control" htmlFor="wave-frequency">
                <span>Frequency</span><input id="wave-frequency" type="range" min="0.5" max="3" step="0.25" value={waveFrequency} onChange={(event) => handleMotionChange(Number(event.target.value))} /><output>{waveFrequency.toFixed(2)} Hz</output>
              </label>
            )}
            {currentConcept === 'simple_pendulum' && (
              <label className="motion-control" htmlFor="pendulum-length">
                <span>Length</span><input id="pendulum-length" type="range" min="0.5" max="2" step="0.1" value={pendulumLength} onChange={(event) => handleMotionChange(Number(event.target.value))} /><output>{pendulumLength.toFixed(1)} m</output>
              </label>
            )}
          </div>

          {(state.baselineRun || state.activeQuestion || state.pendingClarification) && (
            <div className="board-footer-panels">
              <SimulationMetrics
                baselineRun={boardMode === 'diagram' ? null : state.baselineRun}
                comparisonRun={boardMode === 'diagram' ? null : state.comparisonRun}
                deltas={boardMode === 'diagram' ? null : state.deltas}
                learningLevel={level}
              />
              <SocraticQuestionCard
                question={state.activeQuestion}
                stage={state.socraticStage}
                clarification={state.pendingClarification?.prompt ?? null}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
