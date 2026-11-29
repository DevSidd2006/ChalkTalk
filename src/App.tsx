import { useReducer, useState } from 'react';
import { simulationReducer, INITIAL_SIMULATION_STATE } from './engine/reducer';
import { ChalkboardCanvas } from './canvas/ChalkboardCanvas';
import { roundTo, getQualitativeComparison } from './engine/projectile';
import { useVoiceController } from './voice/useVoiceController';

export default function App() {
  const [state, dispatch] = useReducer(simulationReducer, INITIAL_SIMULATION_STATE);
  const [animateTrigger, setAnimateTrigger] = useState<number>(0);
  const [typedCommand, setTypedCommand] = useState('');

  // Custom parameter controls
  const [customSpeed, setCustomSpeed] = useState<number>(20);
  const [customAngle, setCustomAngle] = useState<number>(45);
  const [customGravity, setCustomGravity] = useState<number>(9.8);

  const triggerAnimation = () => {
    setAnimateTrigger((prev) => prev + 1);
  };

  const voice = useVoiceController({
    learningLevel: state.learningLevel,
    language: state.language,
    currentParams: state.comparisonRun?.params ?? state.baselineRun?.params ?? null,
    pendingClarification: state.pendingClarification,
    activeQuestion: state.activeQuestion,
    onTranscript: (transcript) => dispatch({ type: 'SET_TRANSCRIPT', payload: transcript }),
    onAction: (action) => {
      dispatch({ type: 'APPLY_STRUCTURED_ACTION', payload: action });
      if (action.action_type === 'create_simulation' || action.action_type === 'modify_parameter') {
        triggerAnimation();
      }
    },
    onError: (message) => dispatch({ type: 'SET_ERROR', payload: message }),
  });

  // Scenario 1: Baseline Launch (prompt.md: "Ball ko 45 degree par 20 meter per second se throw karke trajectory dikhao")
  const handleBaselineLaunch = () => {
    dispatch({
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'create_simulation',
        concept: 'projectile_motion',
        learning_level: state.learningLevel,
        parameters: { speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 },
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply:
          state.learningLevel === '4_7'
            ? 'Ball 45 degree par launch ki. Dekho!'
            : '45 degrees par launch kiya. Range 40.8 metres hai.',
      },
    });
    triggerAnimation();
  };

  // Scenario 2: Comparison (prompt.md: "Gravity aadhi kardo, baaki sab same rakho")
  const handleHalfGravity = () => {
    dispatch({
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'modify_parameter',
        concept: 'projectile_motion',
        learning_level: state.learningLevel,
        parameters: null,
        delta: { param: 'gravity_mps2', operation: 'multiply', value: 0.5 },
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: 'Gravity half kar raha hoon.',
      },
    });
    triggerAnimation();
  };

  // Scenario 3: Misconception response ("Ball halki ho gayi")
  const handleMisconception = () => {
    dispatch({
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'answer_socratic',
        concept: 'projectile_motion',
        learning_level: state.learningLevel,
        parameters: null,
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: {
          bucket: 'known_misconception',
          feedback: 'Ball ka mass wahi hai. Gravity mein kya badla?',
          next_question: 'Gravity mein kya badla?',
          is_resolved: false,
        },
        spoken_reply: 'Ball ka mass wahi hai. Gravity mein kya badla?',
      },
    });
  };

  // Scenario 4: Correct reasoning ("Kyunki downward pull kam ho gaya")
  const handleCorrectReasoning = () => {
    dispatch({
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'answer_socratic',
        concept: 'projectile_motion',
        learning_level: state.learningLevel,
        parameters: null,
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: {
          bucket: 'causal_mechanism',
          feedback: 'Bilkul sahi! Downward pull kam hua.',
          next_question: null,
          is_resolved: true,
        },
        spoken_reply: 'Bilkul sahi! Downward pull kam hua.',
      },
    });
  };

  // Scenario 5: Ambiguity test ("Speed badhao")
  const handleAmbiguousCommand = () => {
    dispatch({
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'clarify',
        concept: 'projectile_motion',
        learning_level: state.learningLevel,
        parameters: null,
        delta: null,
        ambiguity: {
          is_ambiguous: true,
          field: 'speed_mps',
          candidates: [],
          question: 'Speed kitni badhani hai?',
        },
        socratic: null,
        spoken_reply: 'Speed kitni badhani hai?',
      },
    });
  };

  // Custom launch
  const handleCustomLaunch = () => {
    dispatch({
      type: 'CREATE_SIMULATION',
      payload: {
        speed_mps: customSpeed,
        angle_deg: customAngle,
        gravity_mps2: customGravity,
      },
    });
    triggerAnimation();
  };

  const qualitativeBadges =
    state.baselineRun && state.comparisonRun
      ? getQualitativeComparison(state.baselineRun, state.comparisonRun)
      : null;

  return (
    <div
      style={{
        width: '100%',
        maxWidth: '1050px',
        margin: '0 auto',
        padding: '1.25rem',
        boxSizing: 'border-box',
        overflowX: 'hidden',
      }}
    >
      {/* Top Header */}
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          paddingBottom: '1rem',
          borderBottom: '1px solid #1e293b',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <h1
            style={{
              fontSize: '1.75rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '0.6rem',
              color: '#f8fafc',
            }}
          >
            <span>🖍️ ChalkTalk</span>
            <span
              style={{
                fontSize: '0.75rem',
                backgroundColor: '#1e3a8a',
                color: '#93c5fd',
                padding: '0.2rem 0.6rem',
                borderRadius: '9999px',
                fontWeight: 600,
              }}
            >
              Person 1: Physics Engine & Chalkboard Canvas
            </span>
          </h1>
          <p style={{ color: '#94a3b8', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Multilingual Voice-First Learning Canvas — Classes 4–12 Projectile Motion
          </p>
        </div>

        {/* Controls: Grade Toggle & Clear */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              display: 'flex',
              background: '#1e293b',
              padding: '0.25rem',
              borderRadius: '8px',
            }}
          >
            <button
              onClick={() =>
                dispatch({ type: 'SET_LEARNING_LEVEL', payload: '4_7' })
              }
              style={{
                padding: '0.4rem 0.8rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                background: state.learningLevel === '4_7' ? '#0284c7' : 'transparent',
                color: state.learningLevel === '4_7' ? '#fff' : '#94a3b8',
                transition: 'all 0.15s ease',
              }}
            >
              Classes 4–7 (Intuitive)
            </button>
            <button
              onClick={() =>
                dispatch({ type: 'SET_LEARNING_LEVEL', payload: '8_12' })
              }
              style={{
                padding: '0.4rem 0.8rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                background: state.learningLevel === '8_12' ? '#0284c7' : 'transparent',
                color: state.learningLevel === '8_12' ? '#fff' : '#94a3b8',
                transition: 'all 0.15s ease',
              }}
            >
              Classes 8–12 (Quantitative)
            </button>
          </div>

          <button
            onClick={() => { voice.cancelPending(); dispatch({ type: 'CLEAR_SESSION' }); }}
            style={{
              padding: '0.45rem 0.9rem',
              background: '#ef444422',
              color: '#f87171',
              border: '1px solid #ef444455',
              borderRadius: '6px',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Clear Session
          </button>
        </div>
      </header>

      {/* Main Simulation Viewport */}
      <main style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1.25rem' }}>
        <section style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center', padding: '0.8rem', background: '#1e293b', borderRadius: '8px' }}>
          <button type="button" onClick={() => voice.micState === 'Listening' ? voice.stopListening() : void voice.startListening()}>
            {voice.micState === 'Listening' ? 'Stop microphone' : 'Speak command'}
          </button>
          <form onSubmit={(event) => { event.preventDefault(); void voice.submitTextCommand(typedCommand); setTypedCommand(''); }} style={{ display: 'flex', flex: '1 1 250px', gap: '0.5rem' }}>
            <input aria-label="Type a command" value={typedCommand} onChange={(event) => setTypedCommand(event.target.value)} placeholder="Type a command" style={{ flex: 1, minWidth: 0, padding: '0.5rem' }} />
            <button type="submit" disabled={!typedCommand.trim()}>Send</button>
          </form>
          <span aria-live="polite">{voice.micState}</span>
          {state.errorNotice && <span role="alert" style={{ color: '#fca5a5' }}>{state.errorNotice}</span>}
        </section>
        {/* Chalkboard Canvas */}
        <div style={{ position: 'relative', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
          <ChalkboardCanvas
            baselineRun={state.baselineRun}
            comparisonRun={state.comparisonRun}
            learningLevel={state.learningLevel}
            animateTrigger={animateTrigger}
          />
          {state.baselineRun && (
            <button
              onClick={triggerAnimation}
              style={{
                position: 'absolute',
                bottom: '16px',
                right: '16px',
                background: '#334155ee',
                color: '#f8fafc',
                border: '1px solid #475569',
                borderRadius: '6px',
                padding: '0.4rem 0.75rem',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              ▶ Replay Ball Animation
            </button>
          )}
        </div>

        {/* Captions & Socratic Feedback Banner */}
        {(state.caption || state.activeQuestion || state.errorNotice) && (
          <div
            style={{
              backgroundColor: state.errorNotice
                ? '#451a1a'
                : state.socraticStage === 'mastered'
                ? '#064e3b'
                : '#1e293b',
              borderLeft: `4px solid ${
                state.errorNotice
                  ? '#ef4444'
                  : state.socraticStage === 'mastered'
                  ? '#10b981'
                  : '#38bdf8'
              }`,
              padding: '0.85rem 1.25rem',
              borderRadius: '6px',
            }}
          >
            {state.caption && (
              <div style={{ fontSize: '0.95rem', fontWeight: 500, color: '#f1f5f9' }}>
                🗣️ <em>&ldquo;{state.caption}&rdquo;</em>
              </div>
            )}
            {state.activeQuestion && (
              <div
                style={{
                  marginTop: '0.4rem',
                  fontSize: '0.9rem',
                  color: '#fbbf24',
                  fontWeight: 600,
                }}
              >
                ❓ Socratic Question: {state.activeQuestion}
              </div>
            )}
            {state.pendingClarification && (
              <div
                style={{
                  marginTop: '0.4rem',
                  fontSize: '0.85rem',
                  color: '#f97316',
                  fontWeight: 500,
                }}
              >
                ⚠️ Ambiguity: {state.pendingClarification.prompt} (Original simulation preserved)
              </div>
            )}
          </div>
        )}

        {/* Two-Column Panel: Scenarios + Metrics */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '1.25rem',
          }}
        >
          {/* Quick Preset Voice Scenarios from prompt.md */}
          <div
            style={{
              backgroundColor: '#131e19',
              border: '1px solid #243c31',
              borderRadius: '8px',
              padding: '1.1rem',
            }}
          >
            <h3
              style={{
                fontSize: '1rem',
                fontWeight: 600,
                color: '#a7f3d0',
                marginBottom: '0.8rem',
              }}
            >
              🎙️ Test Prompt Scenarios (Hinglish Flow)
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <button
                onClick={handleBaselineLaunch}
                style={{
                  padding: '0.65rem 0.9rem',
                  backgroundColor: '#1d4ed8',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                1. "Ball ko 45° par 20 m/s se throw karke trajectory dikhao"
              </button>

              <button
                onClick={handleHalfGravity}
                disabled={!state.baselineRun}
                style={{
                  padding: '0.65rem 0.9rem',
                  backgroundColor: state.baselineRun ? '#d97706' : '#334155',
                  color: state.baselineRun ? '#ffffff' : '#64748b',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  textAlign: 'left',
                  cursor: state.baselineRun ? 'pointer' : 'not-allowed',
                }}
              >
                2. "Gravity aadhi kardo, baaki sab same rakho"
              </button>

              <div
                style={{
                  display: 'flex',
                  gap: '0.5rem',
                  marginTop: '0.2rem',
                }}
              >
                <button
                  onClick={handleMisconception}
                  disabled={!state.comparisonRun}
                  style={{
                    flex: 1,
                    padding: '0.55rem',
                    backgroundColor: state.comparisonRun ? '#7c2d12' : '#334155',
                    color: state.comparisonRun ? '#fed7aa' : '#64748b',
                    border: '1px solid #ea580c55',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: state.comparisonRun ? 'pointer' : 'not-allowed',
                  }}
                >
                  3a. Misconception: "Ball halki ho gayi"
                </button>

                <button
                  onClick={handleCorrectReasoning}
                  disabled={!state.comparisonRun}
                  style={{
                    flex: 1,
                    padding: '0.55rem',
                    backgroundColor: state.comparisonRun ? '#064e3b' : '#334155',
                    color: state.comparisonRun ? '#a7f3d0' : '#64748b',
                    border: '1px solid #10b98155',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: state.comparisonRun ? 'pointer' : 'not-allowed',
                  }}
                >
                  3b. Correct: "Downward pull kam ho gaya"
                </button>
              </div>

              <button
                onClick={handleAmbiguousCommand}
                style={{
                  padding: '0.5rem 0.8rem',
                  backgroundColor: '#374151',
                  color: '#e5e7eb',
                  border: '1px dashed #6b7280',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  textAlign: 'left',
                  cursor: 'pointer',
                  marginTop: '0.2rem',
                }}
              >
                4. Ambiguity Guardrail: "Speed badhao" (clarification prompt)
              </button>
            </div>
          </div>

          {/* Simulation Data Panel */}
          <div
            style={{
              backgroundColor: '#131e19',
              border: '1px solid #243c31',
              borderRadius: '8px',
              padding: '1.1rem',
            }}
          >
            <h3
              style={{
                fontSize: '1rem',
                fontWeight: 600,
                color: '#a7f3d0',
                marginBottom: '0.8rem',
              }}
            >
              📊 Simulation Measurements
            </h3>

            {!state.baselineRun ? (
              <p style={{ color: '#64748b', fontSize: '0.85rem' }}>
                No active simulation. Click a scenario button or launch a custom trajectory above.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {/* Baseline Metrics Card */}
                <div
                  style={{
                    padding: '0.65rem 0.85rem',
                    backgroundColor: '#1e293b',
                    borderLeft: '4px solid #60a5fa',
                    borderRadius: '4px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontWeight: 600,
                      color: '#93c5fd',
                      fontSize: '0.85rem',
                    }}
                  >
                    <span>🔵 Original Trajectory</span>
                    <span>g = {state.baselineRun.params.gravity_mps2} m/s²</span>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      gap: '0.5rem',
                      marginTop: '0.4rem',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div>
                      <span style={{ color: '#94a3b8' }}>Range: </span>
                      <strong>{roundTo(state.baselineRun.range_m, 1)} m</strong>
                    </div>
                    <div>
                      <span style={{ color: '#94a3b8' }}>Height: </span>
                      <strong>{roundTo(state.baselineRun.max_height_m, 1)} m</strong>
                    </div>
                    <div>
                      <span style={{ color: '#94a3b8' }}>Flight: </span>
                      <strong>{roundTo(state.baselineRun.flight_time_s, 2)} s</strong>
                    </div>
                  </div>
                </div>

                {/* Comparison Metrics Card */}
                {state.comparisonRun && (
                  <div
                    style={{
                      padding: '0.65rem 0.85rem',
                      backgroundColor: '#1e293b',
                      borderLeft: '4px solid #fbbf24',
                      borderRadius: '4px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontWeight: 600,
                        color: '#fde047',
                        fontSize: '0.85rem',
                      }}
                    >
                      <span>🟡 Modified Trajectory</span>
                      <span>g = {state.comparisonRun.params.gravity_mps2} m/s²</span>
                    </div>

                    {state.learningLevel === '8_12' ? (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, 1fr)',
                          gap: '0.5rem',
                          marginTop: '0.4rem',
                          fontSize: '0.8rem',
                        }}
                      >
                        <div>
                          <span style={{ color: '#94a3b8' }}>Range: </span>
                          <strong>{roundTo(state.comparisonRun.range_m, 1)} m</strong>
                          <span style={{ color: '#4ade80', marginLeft: '3px' }}>
                            (+{roundTo(state.deltas?.range_diff_m ?? 0, 1)}m)
                          </span>
                        </div>
                        <div>
                          <span style={{ color: '#94a3b8' }}>Height: </span>
                          <strong>{roundTo(state.comparisonRun.max_height_m, 1)} m</strong>
                          <span style={{ color: '#4ade80', marginLeft: '3px' }}>
                            (+{roundTo(state.deltas?.max_height_diff_m ?? 0, 1)}m)
                          </span>
                        </div>
                        <div>
                          <span style={{ color: '#94a3b8' }}>Flight: </span>
                          <strong>{roundTo(state.comparisonRun.flight_time_s, 2)} s</strong>
                          <span style={{ color: '#4ade80', marginLeft: '3px' }}>
                            (+{roundTo(state.deltas?.flight_time_diff_s ?? 0, 2)}s)
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div
                        style={{
                          display: 'flex',
                          gap: '0.5rem',
                          marginTop: '0.5rem',
                          flexWrap: 'wrap',
                        }}
                      >
                        <span
                          style={{
                            background: '#047857',
                            color: '#a7f3d0',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                          }}
                        >
                          {qualitativeBadges?.heightBadge}
                        </span>
                        <span
                          style={{
                            background: '#047857',
                            color: '#a7f3d0',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                          }}
                        >
                          {qualitativeBadges?.rangeBadge}
                        </span>
                        <span
                          style={{
                            background: '#047857',
                            color: '#a7f3d0',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                          }}
                        >
                          {qualitativeBadges?.timeBadge}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Custom Parameter Slider Controls */}
        <div
          style={{
            backgroundColor: '#111827',
            border: '1px solid #1f2937',
            borderRadius: '8px',
            padding: '1rem',
          }}
        >
          <h4
            style={{
              fontSize: '0.9rem',
              fontWeight: 600,
              color: '#cbd5e1',
              marginBottom: '0.6rem',
            }}
          >
            ⚙️ Custom Variables & Boundary Testing
          </h4>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '1rem',
              alignItems: 'end',
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8' }}>
                Speed (u): {customSpeed} m/s
              </label>
              <input
                type="range"
                min="1"
                max="60"
                value={customSpeed}
                onChange={(e) => setCustomSpeed(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8' }}>
                Angle (θ): {customAngle}°
              </label>
              <input
                type="range"
                min="5"
                max="90"
                value={customAngle}
                onChange={(e) => setCustomAngle(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8' }}>
                Gravity (g): {customGravity} m/s²
              </label>
              <input
                type="range"
                min="1"
                max="25"
                step="0.1"
                value={customGravity}
                onChange={(e) => setCustomGravity(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>

            <button
              onClick={handleCustomLaunch}
              style={{
                padding: '0.5rem 1rem',
                backgroundColor: '#2563eb',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                fontWeight: 600,
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
            >
              Launch Custom
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
