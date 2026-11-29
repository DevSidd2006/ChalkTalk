# ChalkTalk — Complete Architecture, Technical Contract & 3-Person Parallel Execution Report

> **Sources Consolidated:** [idea.md](file:///C:/Users/Sid/ChalkTalk/idea.md), [prompt.md](file:///C:/Users/Sid/ChalkTalk/prompt.md), [research.md](file:///C:/Users/Sid/ChalkTalk/research.md), and [deploy.md](file:///C:/Users/Sid/ChalkTalk/deploy.md).
> **Objective:** Ship a complete, verifiable, zero-PII **ChalkTalk** projectile-motion prototype with **three engineers working concurrently without overlapping files or merge conflicts**.

---

## 1. Executive Summary & Architectural Decisions

ChalkTalk is a multilingual (Hindi, Indian English, code-switched Hinglish), voice-first interactive learning canvas for Indian students in **Classes 4–12**. To guarantee mathematical accuracy, low latency in India, and zero-overlap parallel teamwork, the system is split into three strictly decoupled layers:

1. **Deterministic Physics & Chalkboard Canvas (Client-Side):** Exact ideal 2D projectile math, pure state transitions, domain validation, and dual-trajectory animation (muted blue baseline vs. amber comparison).
2. **Hinglish Speech & Socratic AI Backend (Stateless Mumbai Edge):** Split `POST /api/stt` + `POST /api/respond` serverless endpoints (pinned to Vercel `bom1`) paired with a zero-key deterministic Hinglish fallback so the full demo works offline or without API credentials.
3. **Responsive Chalkboard UI & Lesson Controls (SPA Shell):** Mobile-first (`360px+`) layout with explicit mic states (`Idle`, `Listening`, `Processing`, `Updating`, `Asking`), live editable transcript, accessible captions, grade-level toggle (`4–7` vs. `8–12`), typed fallback, and `Clear Session`.

### Cross-Document Resolutions (Single Source of Truth)
| Topic | Conflict / Gap Across `.md` Files | Locked Decision for Build |
| :--- | :--- | :--- |
| **Prototype Scope** | `idea.md` mentions plate tectonics, chemistry, biology; `prompt.md` restricts MVP to projectile motion. | Implement **only `projectile_motion`** cleanly. Treat other subjects as future modular engines (`action_type: "unsupported"`). |
| **Grade-Level Spoken Replies** | `prompt.md` requests qualitative labels for Classes 4–7 but gives a numeric sample reply (`"Range 40.8 metres hai"`). | Enforce **dual formatting** across canvas, data panel, captions, and spoken replies: qualitative (`"45 degree par ball launch ki. Dekho kitni door gayi!"`) for `4_7`; numeric (`"45 degrees par launch kiya. Range 40.8 metres hai."`) for `8_12`. |
| **API Route Split & Audio Formats** | `deploy.md` mentions both `/api/voice-turn` and split routes, and focuses on WebM/Opus. | Use split **`/api/stt`** (immediate transcript) + **`/api/respond`** (NLU + Socratic + `<10`-word TTS) and accept both `audio/webm` (Android/Desktop) and `audio/mp4` (iOS Safari). |
| **Physics Domain Bounds** | `research.md` schema lacks bounds for edge inputs (`"gravity zero kardo"`, `0°`). | Validate `speed_mps > 0`, `0 < angle_deg <= 90`, `gravity_mps2 > 0` before running physics; return a short clarification prompt if violated. |

---

## 2. Repository Structure & Zero-Overlap Ownership Matrix

Every file belongs to **one** owner. Nobody edits another person's directories during parallel development.

```text
ChalkTalk/
├── package.json                      # Shared (locked in Step 0)
├── tsconfig.json                     # Shared (locked in Step 0)
├── vite.config.ts                    # Shared (locked in Step 0)
├── vercel.json                       # Person 2 (bom1 region + API headers)
├── .env.example                      # Person 2 (SARVAM_API_KEY, GEMINI_API_KEY)
├── index.html                        # Person 3
├── api/                              # Person 2 ONLY
│   ├── stt.ts                        #   POST /api/stt (audio -> Hinglish transcript)
│   └── respond.ts                    #   POST /api/respond (utterance + state -> StructuredAction + TTS audio)
└── src/
    ├── contracts/
    │   └── chalktalk.ts              # Shared (frozen in Step 0 before branching)
    ├── engine/                       # Person 1 ONLY
    │   ├── projectile.ts             #   Deterministic physics kernel + bounds validation
    │   ├── reducer.ts                #   Pure SimulationState reducer + Clear Session
    │   └── __tests__/
    │       └── projectile.test.ts    #   Unit tests for math, deltas & ambiguity guardrails
    ├── canvas/                       # Person 1 ONLY
    │   └── ChalkboardCanvas.tsx      #   Chalkboard axes, animated ball, blue vs. amber curves
    ├── nlu/                          # Person 2 ONLY
    │   ├── prompts.ts                #   System prompts for Hinglish NLU & 4-bucket Socratic eval
    │   ├── parser.ts                 #   LLM response validator -> StructuredAction
    │   ├── localFallback.ts          #   Zero-key deterministic Hinglish command & Socratic parser
    │   └── __tests__/
    │       └── parser.test.ts        #   Fixtures for launch, gravity half, 15/50, misconceptions
    ├── voice/                        # Person 2 ONLY
    │   └── useVoiceController.ts     #   Mic capture, MediaRecorder MIME, barge-in, TTS playback
    ├── components/                   # Person 3 ONLY
    │   ├── ControlBar.tsx            #   Grade/Language selectors, Mic states, Retry/Stop/Clear
    │   ├── TranscriptCaptions.tsx    #   Live transcript, text captions, typed command fallback
    │   ├── SimulationDataPanel.tsx   #   Blue vs. Amber legend, R/H/T + deltas or qualitative tags
    │   └── SocraticBanner.tsx        #   Socratic question, hint & feedback display
    ├── styles/                       # Person 3 ONLY
    │   └── chalkboard.css            #   Responsive 360px+ chalkboard theme & high-contrast tokens
    └── App.tsx                       # Person 3 (wired with P1 & P2 in final merge)
```

---

## 3. Frozen Shared Contract (`src/contracts/chalktalk.ts`)

Lock this exact file on `main` in **Step 0 (15 minutes)** before creating the three feature branches:

```ts
export type LearningLevel = '4_7' | '8_12';
export type LanguagePreference = 'hinglish' | 'hi' | 'en';

export type MicState =
  | 'Idle'
  | 'Listening'
  | 'Processing'
  | 'Updating'
  | 'Asking';

export type ActionType =
  | 'create_simulation'
  | 'modify_parameter'
  | 'clarify'
  | 'answer_socratic'
  | 'unsupported';

export type SocraticBucket =
  | 'causal_mechanism'
  | 'circular_restatement'
  | 'known_misconception'
  | 'unclear_audio';

export interface ProjectileParams {
  speed_mps: number;     // > 0
  angle_deg: number;     // > 0 && <= 90
  gravity_mps2: number;  // > 0 (default 9.8)
}

export interface ParameterDelta {
  param: keyof ProjectileParams;
  operation: 'set' | 'multiply' | 'add';
  value: number;
}

export interface AmbiguityInfo {
  is_ambiguous: boolean;
  field: keyof ProjectileParams | 'unclear_speech' | null;
  candidates: number[];
  question: string | null;
}

export interface SocraticResult {
  bucket: SocraticBucket;
  feedback: string;
  next_question: string | null;
  is_resolved: boolean;
}

export interface StructuredAction {
  action_type: ActionType;
  concept: 'projectile_motion';
  learning_level: LearningLevel;
  parameters: Partial<ProjectileParams> | null;
  delta: ParameterDelta | null;
  ambiguity: AmbiguityInfo;
  socratic: SocraticResult | null;
  spoken_reply: string; // Strictly < 10 words
}

export interface TrajectoryPoint {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface SimulationRun {
  id: 'baseline' | 'comparison';
  params: ProjectileParams;
  range_m: number;
  max_height_m: number;
  flight_time_s: number;
  points: TrajectoryPoint[];
}

export interface SimulationDelta {
  range_diff_m: number;
  max_height_diff_m: number;
  flight_time_diff_s: number;
}

export interface PendingClarification {
  field: keyof ProjectileParams | 'unclear_speech';
  candidates: number[];
  original_utterance: string;
  prompt: string;
}

export interface SimulationState {
  learningLevel: LearningLevel;
  language: LanguagePreference;
  baselineRun: SimulationRun | null;
  comparisonRun: SimulationRun | null;
  deltas: SimulationDelta | null;
  pendingClarification: PendingClarification | null;
  socraticStage: 'none' | 'awaiting_answer' | 'hint_given' | 'mastered';
  activeQuestion: string | null;
  transcript: string;
  caption: string;
  errorNotice: string | null;
}

export interface ChalkboardCanvasProps {
  baselineRun: SimulationRun | null;
  comparisonRun: SimulationRun | null;
  learningLevel: LearningLevel;
  animateTrigger: number;
}

export interface VoiceController {
  micState: MicState;
  micPermission: 'unknown' | 'granted' | 'denied' | 'unsupported';
  isSpeaking: boolean;
  startListening: () => Promise<void>;
  stopListening: () => void;
  retrySpeech: () => Promise<void>;
  stopNarration: () => void;
  submitTextCommand: (text: string) => Promise<void>;
}
```

---

## 4. Detailed Work Packages by Person

### Person 1 — Deterministic Physics Engine & Chalkboard Canvas
- **Owns:** `src/engine/**`, `src/canvas/**`
- **Core Math (`src/engine/projectile.ts`):**
  - $v_{x0} = u \cos\theta$, $v_{y0} = u \sin\theta$
  - $T = \frac{2 v_{y0}}{g}$, $H = \frac{v_{y0}^2}{2g}$, $R = v_{x0} \cdot T$
  - Sample points: $x(t) = v_{x0} t$, $y(t) = v_{y0} t - \frac{1}{2} g t^2$ for $t \in [0, T]$ (at least 80 uniform steps for smooth animation).
  - **Exact Verification Vectors:**
    - Baseline (`u = 20`, `θ = 45°`, `g = 9.8`): `R = 40.82 m (40.8 m)`, `H = 10.20 m (10.2 m)`, `T = 2.89 s`.
    - Modified (`g = 4.9`, others preserved): `R = 81.63 m (81.6 m)`, `H = 20.41 m (20.4 m)`, `T = 5.77 s`; deltas `+40.8 m`, `+10.2 m`, `+2.89 s`.
  - **Domain Guardrails:** Reject `speed_mps <= 0`, `angle_deg <= 0 || angle_deg > 90`, or `gravity_mps2 <= 0` with a structured validation error so state never breaks.
- **State Reducer (`src/engine/reducer.ts`):**
  - On `create_simulation`: sets `baselineRun`, clears `comparisonRun` and `deltas`.
  - On `modify_parameter`: preserves `baselineRun`, computes `comparisonRun` + `deltas`, and triggers the grade-appropriate Socratic question (`"Gravity kam hui, toh ball aur upar kyun gayi?"` for `4_7`; `"Gravity half karne se maximum height double kyun hui?"` for `8_12`).
  - On `clarify` or `unclear_audio`: **never mutates `baselineRun` or `comparisonRun`**; sets `pendingClarification` and `caption`.
  - On `clearSession`: resets everything to initial state.
- **Chalkboard Visuals (`src/canvas/ChalkboardCanvas.tsx`):**
  - Dark chalkboard background (`#16241d`) with crisp chalk axes, scaled dynamic viewport so both baseline and doubled comparison trajectories fit cleanly without clipping.
  - **Colors:** Baseline trajectory in **muted blue** (`#60a5fa` / chalk blue); modified comparison trajectory in **amber** (`#fbbf24` / chalk amber).
  - Animated ball moving along the active trajectory with live velocity indicator and highlighted peak (`H_max` dot + dashed drop-line).
  - **Grade Adaptation:** For `4_7`, show qualitative callouts (`"Higher"`, `"Farther"`, `"Slower Fall"`). For `8_12`, show numeric `R`, `H`, `T`, $u$, $\theta$, $g$.
- **Independent Verification:** `npm test src/engine` + local standalone canvas harness testing launch, gravity-half overlay, and boundary rejections.

---

### Person 2 — Hinglish Voice Pipeline, NLU & Stateless API
- **Owns:** `api/**`, `src/nlu/**`, `src/voice/**`, `vercel.json`, `.env.example`
- **API Endpoints (`api/stt.ts`, `api/respond.ts`):**
  - `vercel.json`: `{ "regions": ["bom1"] }` plus `Permissions-Policy: microphone=(self)` header.
  - **`POST /api/stt`:** Accepts `multipart/form-data` audio blob (`audio/webm` or `audio/mp4` with preserved extension). Calls Sarvam `Saaras` STT (code-mix mode) and returns `{ transcript: string, confidence: number }`. **Zero logging of audio or transcript.**
  - **`POST /api/respond`:** Accepts `{ transcript, learningLevel, language, currentParams, pendingClarification, activeQuestion }`. Runs Gemini/LLM structured extraction + 4-bucket Socratic evaluation, synthesizes `<10`-word Hinglish audio via Sarvam `Bulbul` TTS, and returns `{ action: StructuredAction, audioBase64?: string, audioMime?: string }`.
- **Hinglish NLU & Socratic Rules (`src/nlu/prompts.ts`, `src/nlu/parser.ts`):**
  - Synonym normalization: `"fekna"`, `"throw"`, `"launch"`, `"maro"` $\rightarrow$ `create_simulation`; `"aadhi"`, `"half"` $\rightarrow$ `multiply 0.5`; `"double"`, `"doguni"` $\rightarrow$ `multiply 2`.
  - Ambiguity handling:
    - *"15 or 50 degree"* / low-confidence number $\rightarrow$ `action_type: "clarify"`, `candidates: [15, 50]`, `spoken_reply: "15 degree ya 50 degree?"`.
    - *"Speed badhao"* (missing amount) $\rightarrow$ `action_type: "clarify"`, `spoken_reply: "Speed kitni badhani hai?"`.
  - 4-Bucket Socratic classification:
    1. `causal_mechanism`: e.g. *"Kyunki downward pull kam ho gaya"* $\rightarrow$ acknowledge concisely (`"Bilkul sahi! Downward pull kam hua."`, `is_resolved: true`).
    2. `circular_restatement`: e.g. *"Kyunki gravity half ki"* $\rightarrow$ probe deeper (`"Haan, par isse upward motion pe kya asar pada?"`).
    3. `known_misconception`: e.g. *"Ball halki ho gayi"* $\rightarrow$ `"Ball ka mass wahi hai. Gravity mein kya badla?"` (`is_resolved: false`, allow retry).
    4. `unclear_audio`: preserve simulation state, ask student to repeat only the unclear part.
  - Strictly enforce `spoken_reply.split(/\s+/).length <= 10` (fallback truncation/rewrite guard in `parser.ts`).
- **Zero-Key Offline Fallback (`src/nlu/localFallback.ts`):**
  - Client-side deterministic parser + Web Speech `speechSynthesis` fallback when `/api/*` returns 503/no-key or offline. Ensures every core scenario from `prompt.md` works out of the box.
- **Mic & Barge-In (`src/voice/useVoiceController.ts`):**
  - Request `getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })`.
  - Detect supported `MediaRecorder` MIME (`audio/webm;codecs=opus` vs. `audio/mp4`).
  - **Barge-In:** Calling `startListening()` immediately invokes `stopNarration()` (`audio.pause()` + `window.speechSynthesis.cancel()`), transitioning `Asking`/`Updating` $\rightarrow$ `Listening`.
  - Expose `micPermission: 'denied'` cleanly so Person 3 surfaces the typed fallback without losing simulation state.
- **Independent Verification:** `vitest` suite for `parser.ts` & `localFallback.ts` covering all Hinglish variations; `curl` smoke tests against `api/stt` and `api/respond`.

---

### Person 3 — App Shell, Lesson Controls & UI Components
- **Owns:** `src/components/**`, `src/styles/**`, `src/App.tsx`, `index.html`
- **Responsive Chalkboard SPA (`src/App.tsx`, `src/styles/chalkboard.css`):**
  - Works smoothly from `360px` mobile width up to desktop widescreen without horizontal overflow.
  - Zero login modal, zero name/phone fields, zero cookies/localStorage transcript persistence.
- **Control Bar (`src/components/ControlBar.tsx`):**
  - Learning-level toggle: **Classes 4–7 (Intuitive)** vs. **Classes 8–12 (Quantitative)**.
  - Language selector: **Hinglish / Hindi / English**.
  - Prominent Mic State pill: `Idle` | `Listening` | `Processing` | `Updating` | `Asking`.
  - Large, accessible buttons: **Tap to Speak / Stop**, **Retry Speech**, **Stop Narration**, **Clear Session**.
- **Transcript & Captions (`src/components/TranscriptCaptions.tsx`):**
  - Renders live recognized Hinglish transcript immediately after `/api/stt` returns so the student can verify numbers/words.
  - Renders accessible spoken captions (`aria-live="polite"`) alongside every voice response.
  - Always-available typed command input (automatically focused/highlighted if mic permission is denied or speech recognition fails).
- **Simulation Data Panel & Socratic Card (`src/components/SimulationDataPanel.tsx`, `src/components/SocraticBanner.tsx`):**
  - Legend clearly pairing **Muted Blue (Original)** vs. **Amber (Modified)**.
  - Displays `R`, `H`, `T`, and `+Δ` values for `8–12`; displays qualitative comparison badges (`Higher`, `Lower`, `Farther`) for `4–7`.
  - Socratic banner highlights current question, misconception nudge, or mastery confirmation.
- **Independent Verification:** Build UI using a mock `VoiceController` and static `SimulationState` fixtures; verify `360px` layout, keyboard navigation, and `Clear Session`.

---

## 5. Parallel Git Workflow & Merge Plan

1. **Bootstrap (`main`):** One person initializes Vite + React + TypeScript + Vitest, commits `src/contracts/chalktalk.ts`, and pushes `main`.
2. **Parallel Sprint:**
   - Person 1 branches `feat/physics-canvas`
   - Person 2 branches `feat/voice-nlu-api`
   - Person 3 branches `feat/app-shell-ui`
   - Nobody modifies `src/contracts/chalktalk.ts` without a quick 3-way sync.
3. **Ordered Merge into `main`:**
   1. Merge `feat/physics-canvas` $\rightarrow$ run `npm test src/engine`.
   2. Merge `feat/voice-nlu-api` $\rightarrow$ run `npm test src/nlu` and verify `vercel dev` routes.
   3. Merge `feat/app-shell-ui` $\rightarrow$ replace mock canvas/voice bindings in `src/App.tsx` with `ChalkboardCanvas`, `simulationReducer`, and `useVoiceController`.

---

## 6. End-to-End Acceptance & Deployment Checklist

Before submission or live demo on **Vercel (`bom1`)**:

- [ ] **Launch Command:** *"Ball ko 45 degree par 20 meter per second se throw karke trajectory dikhao"* $\rightarrow$ Blue trajectory renders (`R = 40.8 m`, `H = 10.2 m`, `T = 2.89 s`); reply `< 10` words.
- [ ] **Comparison Command:** *"Gravity aadhi kardo, baaki sab same rakho"* $\rightarrow$ Blue kept, Amber animates (`R = 81.6 m`, `H = 20.4 m`, `T = 5.77 s`) with explicit deltas.
- [ ] **Grade Adaptation:** Switch `4–7` $\leftrightarrow$ `8–12`; verify qualitative labels/question vs. numeric metrics/question update correctly.
- [ ] **Socratic Recovery:** Answer *"Ball halki ho gayi"* $\rightarrow$ receives gentle hint (*"Ball ka mass wahi hai. Gravity mein kya badla?"*), allows retry; answer *"Kyunki downward pull kam ho gaya"* $\rightarrow$ positive acknowledgement.
- [ ] **Ambiguity & Noise:** Say *"Speed badhao"* $\rightarrow$ asks *"Speed kitni badhani hai?"* with **zero** trajectory mutation.
- [ ] **Barge-In & Fallback:** Tap Mic mid-TTS (narration stops immediately); block mic permission (typed command bar completes full workflow seamlessly).
- [ ] **Privacy & Deployment:** `Clear Session` wipes all state; Vercel `bom1` logs contain zero audio/transcript payloads; HTTPS mic permissions succeed on Android Chrome & iOS Safari.

.
