import { useReducer, useState } from 'react';
import { simulationReducer, INITIAL_SIMULATION_STATE } from './engine/reducer';
import { ChalkboardCanvas } from './canvas/ChalkboardCanvas';
import { CoreSubject } from './contracts/chalktalk';

export default function App() {
  const [state, dispatch] = useReducer(simulationReducer, INITIAL_SIMULATION_STATE);
  const [animateTrigger, setAnimateTrigger] = useState<number>(0);

  // Physics params
  const [customSpeed, setCustomSpeed] = useState<number>(20);
  const [customAngle, setCustomAngle] = useState<number>(45);
  const [customGravity, setCustomGravity] = useState<number>(9.8);

  // Geography params (Plate collision)
  const [plateSpeed, setPlateSpeed] = useState<number>(5.0);
  const [plateDuration, setPlateDuration] = useState<number>(50.0);

  // Math params (Trigonometry)
  const [trigAngle, setTrigAngle] = useState<number>(45);

  // Chemistry params (Bohr Atom)
  const [atomicNumber, setAtomicNumber] = useState<number>(6); // Carbon

  const triggerAnimation = () => {
    setAnimateTrigger((prev) => prev + 1);
  };

  // --- Scenario Actions ---
  // 1. Physics: Baseline Launch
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

  // 2. Physics: Comparison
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

  // 3. Geography: Himalayan Plate Collision (idea.md)
  const handlePlateCollision = () => {
    dispatch({
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'create_simulation',
        concept: 'plate_collision',
        learning_level: state.learningLevel,
        parameters: { convergence_speed_cm_yr: plateSpeed, duration_myr: plateDuration },
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: 'Himalayan plate collision simulation shuru ho gayi.',
      },
    });
    triggerAnimation();
  };

  // 4. Mathematics: Trigonometry Unit Circle & Sine Wave
  const handleTrigCircle = (angle: number = trigAngle) => {
    dispatch({
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'create_simulation',
        concept: 'trig_unit_circle',
        learning_level: state.learningLevel,
        parameters: { angle_deg: angle },
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: `Angle ${angle} degree par unit circle aur wave projection.`,
      },
    });
    triggerAnimation();
  };

  // 5. Chemistry: Bohr Atomic Model
  const handleBohrAtom = (z: number = atomicNumber) => {
    dispatch({
      type: 'APPLY_STRUCTURED_ACTION',
      payload: {
        action_type: 'create_simulation',
        concept: 'bohr_atom',
        learning_level: state.learningLevel,
        parameters: { atomic_number: z },
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: `Atomic number ${z} ka Bohr model dikha raha hoon.`,
      },
    });
    triggerAnimation();
  };

  // Socratic responses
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
          feedback:
            state.activeSubject === 'geography'
              ? 'Pahad ped nahi hain! Rock plates ke crumple hone se bante hain.'
              : 'Ball ka mass wahi hai. Gravity mein kya badla?',
          next_question:
            state.activeSubject === 'geography'
              ? 'Plates push karti hain toh rock kahan jayegi?'
              : 'Gravity mein kya badla?',
          is_resolved: false,
        },
        spoken_reply: 'Mass wahi hai. Socho gravity mein kya badla?',
      },
    });
  };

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
          feedback:
            state.activeSubject === 'geography'
              ? 'Bilkul sahi! Crustal shortening se continental rocks upar fold hoti hain.'
              : 'Bilkul sahi! Downward pull kam hua.',
          next_question: null,
          is_resolved: true,
        },
        spoken_reply: 'Bilkul sahi reasoning!',
      },
    });
  };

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
          marginBottom: '1rem',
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
                backgroundColor: '#047857',
                color: '#a7f3d0',
                padding: '0.2rem 0.6rem',
                borderRadius: '9999px',
                fontWeight: 600,
              }}
            >
              Multidisciplinary STEM & Core Subjects
            </span>
          </h1>
          <p style={{ color: '#94a3b8', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Multilingual Voice-First Interactive Learning Canvas for Indian Classes 4–12
          </p>
        </div>

        {/* Grade Toggle & Clear */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'flex',
              background: '#1e293b',
              padding: '0.25rem',
              borderRadius: '8px',
            }}
          >
            <button
              onClick={() => dispatch({ type: 'SET_LEARNING_LEVEL', payload: '4_7' })}
              style={{
                padding: '0.4rem 0.8rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                background: state.learningLevel === '4_7' ? '#0284c7' : 'transparent',
                color: state.learningLevel === '4_7' ? '#fff' : '#94a3b8',
              }}
            >
              Classes 4–7 (Intuitive)
            </button>
            <button
              onClick={() => dispatch({ type: 'SET_LEARNING_LEVEL', payload: '8_12' })}
              style={{
                padding: '0.4rem 0.8rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                background: state.learningLevel === '8_12' ? '#0284c7' : 'transparent',
                color: state.learningLevel === '8_12' ? '#fff' : '#94a3b8',
              }}
            >
              Classes 8–12 (Quantitative)
            </button>
          </div>

          <button
            onClick={() => dispatch({ type: 'CLEAR_SESSION' })}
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

      {/* Subject Navigation Bar */}
      <nav
        style={{
          display: 'flex',
          gap: '0.5rem',
          marginBottom: '1.25rem',
          flexWrap: 'wrap',
          background: '#0f172a',
          padding: '0.4rem',
          borderRadius: '8px',
          border: '1px solid #1e293b',
        }}
      >
        {(
          [
            { id: 'physics', label: '🚀 Physics: Projectile Kinematics' },
            { id: 'geography', label: '🌍 Geography: Himalayan Plate Collision' },
            { id: 'mathematics', label: '📐 Mathematics: Trigonometry & Waves' },
            { id: 'chemistry', label: '🧪 Chemistry: Bohr Atomic Model' },
          ] as { id: CoreSubject; label: string }[]
        ).map((subj) => (
          <button
            key={subj.id}
            onClick={() => {
              dispatch({ type: 'SET_SUBJECT', payload: subj.id });
              if (subj.id === 'physics' && !state.baselineRun) handleBaselineLaunch();
              if (subj.id === 'geography' && !state.plateRun) handlePlateCollision();
              if (subj.id === 'mathematics' && !state.trigRun) handleTrigCircle();
              if (subj.id === 'chemistry' && !state.atomRun) handleBohrAtom();
            }}
            style={{
              flex: '1 1 auto',
              padding: '0.55rem 0.9rem',
              borderRadius: '6px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.85rem',
              background: state.activeSubject === subj.id ? '#1e40af' : 'transparent',
              color: state.activeSubject === subj.id ? '#ffffff' : '#94a3b8',
              transition: 'all 0.15s ease',
            }}
          >
            {subj.label}
          </button>
        ))}
      </nav>

      {/* Main Simulation Viewport */}
      <main style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1.25rem' }}>
        {/* Chalkboard Canvas */}
        <div style={{ position: 'relative', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
          <ChalkboardCanvas
            activeSubject={state.activeSubject}
            baselineRun={state.baselineRun}
            comparisonRun={state.comparisonRun}
            plateRun={state.plateRun}
            trigRun={state.trigRun}
            atomRun={state.atomRun}
            learningLevel={state.learningLevel}
            animateTrigger={animateTrigger}
          />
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
            ▶ Replay Animation
          </button>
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
              <div style={{ marginTop: '0.4rem', fontSize: '0.9rem', color: '#fbbf24', fontWeight: 600 }}>
                ❓ Socratic Question: {state.activeQuestion}
              </div>
            )}
          </div>
        )}

        {/* Action Panel: Interactive Spoken Scenarios */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '1.25rem',
          }}
        >
          {/* Spoken Hinglish Commands */}
          <div
            style={{
              backgroundColor: '#131e19',
              border: '1px solid #243c31',
              borderRadius: '8px',
              padding: '1.1rem',
            }}
          >
            <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#a7f3d0', marginBottom: '0.8rem' }}>
              🎙️ Hinglish Spoken Commands ({state.activeSubject.toUpperCase()})
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {state.activeSubject === 'physics' && (
                <>
                  <button
                    onClick={handleBaselineLaunch}
                    style={{
                      padding: '0.6rem 0.85rem',
                      backgroundColor: '#1d4ed8',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 600,
                      fontSize: '0.82rem',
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
                      padding: '0.6rem 0.85rem',
                      backgroundColor: state.baselineRun ? '#d97706' : '#334155',
                      color: state.baselineRun ? '#ffffff' : '#64748b',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                      textAlign: 'left',
                      cursor: state.baselineRun ? 'pointer' : 'not-allowed',
                    }}
                  >
                    2. "Gravity aadhi kardo, baaki sab same rakho"
                  </button>
                </>
              )}

              {state.activeSubject === 'geography' && (
                <>
                  <button
                    onClick={handlePlateCollision}
                    style={{
                      padding: '0.6rem 0.85rem',
                      backgroundColor: '#047857',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    1. "Himalayas kaise bante hain, plate collision dikhao" (idea.md)
                  </button>
                  <button
                    onClick={() => {
                      setPlateSpeed(8.0);
                      dispatch({
                        type: 'CREATE_PLATE_SIMULATION',
                        payload: { convergence_speed_cm_yr: 8.0, duration_myr: 60 },
                      });
                      triggerAnimation();
                    }}
                    style={{
                      padding: '0.6rem 0.85rem',
                      backgroundColor: '#b45309',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    2. "Plates ki speed badha kar 8 cm/year kardo"
                  </button>
                </>
              )}

              {state.activeSubject === 'mathematics' && (
                <>
                  <button
                    onClick={() => handleTrigCircle(30)}
                    style={{
                      padding: '0.6rem 0.85rem',
                      backgroundColor: '#2563eb',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    1. "Angle 30 degree par sine aur cosine dikhao" (sin = 0.5)
                  </button>
                  <button
                    onClick={() => handleTrigCircle(90)}
                    style={{
                      padding: '0.6rem 0.85rem',
                      backgroundColor: '#7c3aed',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    2. "Angle 90 degree kardo, wave ka peak dikhao" (sin = 1.0)
                  </button>
                </>
              )}

              {state.activeSubject === 'chemistry' && (
                <>
                  <button
                    onClick={() => handleBohrAtom(6)}
                    style={{
                      padding: '0.6rem 0.85rem',
                      backgroundColor: '#db2777',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    1. "Carbon atom ka structure aur electron shells dikhao" (Z = 6)
                  </button>
                  <button
                    onClick={() => handleBohrAtom(11)}
                    style={{
                      padding: '0.6rem 0.85rem',
                      backgroundColor: '#ea580c',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    2. "Sodium (Na) atom dikhao jiska valence electron 1 ho" (Z = 11)
                  </button>
                </>
              )}

              {/* Socratic responses */}
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.4rem' }}>
                <button
                  onClick={handleMisconception}
                  style={{
                    flex: 1,
                    padding: '0.55rem',
                    backgroundColor: '#7c2d12',
                    color: '#fed7aa',
                    border: '1px solid #ea580c55',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Misconception Response
                </button>
                <button
                  onClick={handleCorrectReasoning}
                  style={{
                    flex: 1,
                    padding: '0.55rem',
                    backgroundColor: '#064e3b',
                    color: '#a7f3d0',
                    border: '1px solid #10b98155',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Correct Causal Reasoning
                </button>
              </div>
            </div>
          </div>

          {/* Subject Variable Controls */}
          <div
            style={{
              backgroundColor: '#131e19',
              border: '1px solid #243c31',
              borderRadius: '8px',
              padding: '1.1rem',
            }}
          >
            <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#a7f3d0', marginBottom: '0.8rem' }}>
              ⚙️ Subject Parameters & Sliders
            </h3>

            {state.activeSubject === 'physics' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Speed: {customSpeed} m/s</label>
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
                  <label style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Angle: {customAngle}°</label>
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
                  <label style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Gravity: {customGravity} m/s²</label>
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
                  onClick={() => {
                    dispatch({
                      type: 'CREATE_SIMULATION',
                      payload: { speed_mps: customSpeed, angle_deg: customAngle, gravity_mps2: customGravity },
                    });
                    triggerAnimation();
                  }}
                  style={{
                    padding: '0.5rem',
                    backgroundColor: '#2563eb',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Launch Projectile
                </button>
              </div>
            )}

            {state.activeSubject === 'geography' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Plate Speed: {plateSpeed} cm/year</label>
                  <input
                    type="range"
                    min="1"
                    max="15"
                    step="0.5"
                    value={plateSpeed}
                    onChange={(e) => setPlateSpeed(Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Collision Duration: {plateDuration} Million Years</label>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    value={plateDuration}
                    onChange={(e) => setPlateDuration(Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                </div>
                <button
                  onClick={() => {
                    dispatch({
                      type: 'CREATE_PLATE_SIMULATION',
                      payload: { convergence_speed_cm_yr: plateSpeed, duration_myr: plateDuration },
                    });
                    triggerAnimation();
                  }}
                  style={{
                    padding: '0.5rem',
                    backgroundColor: '#047857',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Simulate Plate Collision
                </button>
              </div>
            )}

            {state.activeSubject === 'mathematics' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Angle θ: {trigAngle}°</label>
                  <input
                    type="range"
                    min="0"
                    max="360"
                    value={trigAngle}
                    onChange={(e) => {
                      setTrigAngle(Number(e.target.value));
                      handleTrigCircle(Number(e.target.value));
                    }}
                    style={{ width: '100%' }}
                  />
                </div>
                <div style={{ fontSize: '0.85rem', color: '#cbd5e1' }}>
                  sin({trigAngle}°) = {Math.sin((trigAngle * Math.PI) / 180).toFixed(3)}
                  <br />
                  cos({trigAngle}°) = {Math.cos((trigAngle * Math.PI) / 180).toFixed(3)}
                </div>
              </div>
            )}

            {state.activeSubject === 'chemistry' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Atomic Number (Z): {atomicNumber}</label>
                  <input
                    type="range"
                    min="1"
                    max="18"
                    value={atomicNumber}
                    onChange={(e) => {
                      setAtomicNumber(Number(e.target.value));
                      handleBohrAtom(Number(e.target.value));
                    }}
                    style={{ width: '100%' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {[1, 2, 6, 7, 8, 11, 12, 17].map((z) => (
                    <button
                      key={z}
                      onClick={() => {
                        setAtomicNumber(z);
                        handleBohrAtom(z);
                      }}
                      style={{
                        padding: '0.3rem 0.5rem',
                        fontSize: '0.75rem',
                        borderRadius: '4px',
                        border: '1px solid #475569',
                        background: atomicNumber === z ? '#db2777' : '#1e293b',
                        color: '#fff',
                        cursor: 'pointer',
                      }}
                    >
                      Z={z}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
