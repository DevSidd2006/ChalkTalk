import { useEffect, useReducer, useRef, useState } from 'react';
import { ChalkboardCanvas } from './canvas/ChalkboardCanvas';
import { ControlBar } from './components/ControlBar';
import { SimulationDataPanel } from './components/SimulationDataPanel';
import { SocraticBanner } from './components/SocraticBanner';
import { TranscriptCaptions } from './components/TranscriptCaptions';
import { INITIAL_SIMULATION_STATE, simulationReducer } from './engine/reducer';
import { useVoiceController } from './voice/useVoiceController';
import './styles/chalkboard.css';

export default function App() {
  const [state, dispatch] = useReducer(simulationReducer, INITIAL_SIMULATION_STATE);
  const [animateTrigger, setAnimateTrigger] = useState(0);
  const [sessionKey, setSessionKey] = useState(0);
  const commandRef = useRef<HTMLInputElement>(null);
  const voice = useVoiceController({
    learningLevel: state.learningLevel, language: state.language,
    currentParams: state.comparisonRun?.params ?? state.baselineRun?.params ?? null,
    pendingClarification: state.pendingClarification, activeQuestion: state.activeQuestion,
    onTranscript: (transcript) => dispatch({ type: 'SET_TRANSCRIPT', payload: transcript }),
    onAction: (action) => {
      dispatch({ type: 'APPLY_STRUCTURED_ACTION', payload: action });
      if (action.action_type === 'create_simulation' || action.action_type === 'modify_parameter') setAnimateTrigger((value) => value + 1);
    },
    onError: (message) => dispatch({ type: 'SET_ERROR', payload: message }),
  });
  useEffect(() => {
    if (voice.micPermission === 'denied' || voice.micPermission === 'unsupported' || state.errorNotice) {
      commandRef.current?.focus(); commandRef.current?.select();
    }
  }, [voice.micPermission, state.errorNotice]);
  useEffect(() => { if (sessionKey > 0) commandRef.current?.focus(); }, [sessionKey]);
  const clearSession = () => {
    voice.cancelPending(); voice.stopListening(); dispatch({ type: 'CLEAR_SESSION' });
    setAnimateTrigger(0); setSessionKey((value) => value + 1);
  };
  return <div className="app-shell">
    <header className="app-header"><div><p className="eyebrow">Interactive physics lesson</p><h1>ChalkTalk</h1><p className="app-subtitle">Explore projectile motion by speaking or typing a change.</p></div><span className="topic-tag">Projectile motion</span></header>
    <main className="app-main">
      <ControlBar level={state.learningLevel} language={state.language} voice={voice} onLevelChange={(level) => dispatch({ type: 'SET_LEARNING_LEVEL', payload: level })} onLanguageChange={(language) => dispatch({ type: 'SET_LANGUAGE', payload: language })} onClear={clearSession} />
      <section className="board-section" aria-label="Projectile motion simulation"><div className="section-heading"><div><p className="eyebrow">Simulation</p><h2>Trajectory board</h2></div>{state.baselineRun && <button type="button" className="button button-quiet" onClick={() => setAnimateTrigger((value) => value + 1)}>Replay animation</button>}</div><ChalkboardCanvas baselineRun={state.baselineRun} comparisonRun={state.comparisonRun} learningLevel={state.learningLevel} animateTrigger={animateTrigger} /></section>
      <SocraticBanner question={state.activeQuestion} stage={state.socraticStage} clarification={state.pendingClarification?.prompt ?? null} error={state.errorNotice} />
      <SimulationDataPanel state={state} />
      <TranscriptCaptions key={sessionKey} ref={commandRef} transcript={state.transcript} caption={state.caption} micPermission={voice.micPermission} onSubmit={voice.submitTextCommand} />
    </main>
  </div>;
}
