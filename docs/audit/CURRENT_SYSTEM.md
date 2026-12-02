# ChalkTalk — Current System Audit Report (CURRENT_SYSTEM.md)

**Scope:** Read-only discovery and analysis of the ChalkTalk codebase at `C:/Users/Sid/ChalkTalk/ChalkTalk`. No application source was modified. This report reflects verified source-code inspection plus `tsc` and `vitest` results; live runtime behavior against Google's Gemini API was not executable here (no browser audio access, no separate key beyond what is configured locally).

**Source of truth:** repository source code. All file paths are relative to the ChalkTalk project root unless noted.

---

## 1. What ChalkTalk currently does (student perspective)

ChalkTalk is a voice-first, conversational learning platform for Indian K–12 students (Classes 4–12). A student lands on the page, is invited to speak or type, and ChalkTalk answers in Hindi/English/Hinglish while drawing on a live chalkboard canvas.

**Student journey (working path):**
1. Student opens `localhost:<port>/app` (Vite dev server) and sees the voice orb + chat panel on the left, chalkboard canvas on the right.
2. Student taps the orb / says a command (e.g. "Ball ko 45 degree par throw karke trajectory dikhao" or "explain gravitation"). Microphone audio is captured via `MediaRecorder`, packaged as a WebM blob, and POSTed to `/api/stt`.
3. `/api/stt` transcribes the audio using Gemini (`gemini-2.5-flash` STT path, with `gemini-3.8-flash` fallback) and returns `{ transcript, model }`.
4. The transcript (or a typed command from the input box) is POSTed to `/api/respond`.
5. `/api/respond` runs the LLM (Gemini `gemini-3.8-flash`, fallback `gemini-2.5-flash`) with a system prompt that demands a JSON `StructuredAction` plus `drawingFrames` + `spokenReply`. The LLM output is validated by `parseStructuredAction` (`src/nlu/parser.ts`), which enforces the action schema and the <10-word `spoken_reply` guardrail.
6. `/api/respond` synthesizes TTS (`/api/tts` → Gemini `gemini-3.8-flash-tts`, fallback `gemini-2.5-flash-preview-tts`) and returns `{ action, replyText, audioBase64, audioMime, source, model }`.
7. Frontend (`useVoicePipeline`) renders the reply as a left-aligned chat bubble, plays the TTS audio, executes `drawingFrames` on the `tldraw` canvas, and applies the `StructuredAction` to the simulation reducer (baseline/comparison trajectory + deltas + Socratic question).
8. Student can interrupt (barge-in) by tapping the orb again; narration stops via `stopTTS()`.

**Supported subjects/concepts:** Primarily **projectile motion** (the only implemented `ConceptEngine` + trajectory renderer). The `StructuredAction.concept` field was widened to `string` (was literal `'projectile_motion'`), so the LLM *can* emit other concepts (e.g. `gravitation`), but only the projectile engine/renderer is registered. Non-projectile concepts produce a chat + voice explanation with no canvas drawing.

**Class levels:** `4_7` (qualitative — badges like Higher/Farther/Slower Fall) and `8_12` (quantitative — Range/Max Height/Time in metres/m/s).

**Modalities:** Voice input (microphone), text input (typed command fallback), voice output (TTS), text chat bubbles, canvas drawing (trajectory arcs + tldraw annotations).

**Session management:** In-memory `SimulationState` (Redux-style pure reducer). `Clear Session` resets baseline/comparison/deltas but preserves learning level and language. No localStorage persistence, no login, no cookies, no user accounts (zero-PII objective by design).

**Error handling/fallbacks:** Zero-key local NLU (`runLocalFallback`) handles every core Hinglish scenario offline; TTS falls back Gemini → Fish Audio → Sarvam → browser `speechSynthesis`; API routes return structured errors (`503 GEMINI_NOT_CONFIGURED`, `400 EMPTY_TRANSCRIPT`, etc.) with upstream status/body forwarded where available.

---

## 2. Current technology stack

| Layer | Technology | Version | Role |
|---|---|---|---|
| Frontend framework | React | ^18.3.1 | UI layer (VoiceOrb, ChatPanel, DrawingController, LessonPage) |
| Frontend renderer | tldraw | ^5.6.2 | Programmatic canvas drawing layer |
| Build/dev | Vite | ^5.4.11 | Dev server + production bundler |
| Language | TypeScript | ^5.6.3 | Type safety |
| Testing | Vitest | ^2.1.6 | Unit tests (engine, parser, canvas) |
| Serverless API | @vercel/node | ^3.2.25 | `/api/*` Vercel functions |
| STT / LLM / TTS | Google Gemini | generativelanguage.googleapis.com/v1beta | `gemini-2.5-flash` (STT), `gemini-3.8-flash`/`gemini-2.5-flash` (LLM), `gemini-3.8-flash-tts`/`gemini-2.5-flash-preview-tts` (TTS) |
| Optional STT/TTS | Sarvam AI | api.sarvam.ai | Bulbul TTS, Sarika chat |
| Optional TTS | Fish Audio | api.fishaudio.com | Multilingual voice |
| Browser fallback | Web Speech API | — | `speechSynthesis` zero-key TTS |
| Styling | CSS modules | `src/styles/chalkboard.css` | Dark chalkboard theme |

No database, no ORM, no authentication library, no state-management library (React useReducer/useState only), no CI/CD config present in the repo.

---

## 3. System architecture (verified from source)

**Frontend → backend API contracts (all under `api/`):**

- `POST /api/live-token` — mints a short-lived Gemini Live ephemeral token via `src/server/liveToken.ts` (`mintLiveToken`). Reads `GEMINI_API_KEY` from server env only; key never ships to browser. Returns `{ token, model }`. (Currently wired to the orphaned `useGeminiLiveController` WebSocket path, not the active `useVoicePipeline`.)
- `POST /api/stt` — accepts `multipart/form-data` audio or JSON `{ audioBase64, mimeType, language }`; transcribes via Gemini; returns `{ transcript, model }`.
- `POST /api/respond` — accepts `{ transcript, learningLevel, language, currentParams, pendingClarification, activeQuestion }`; runs Gemini LLM → validates via `parseStructuredAction` → synthesizes TTS → returns `{ action, replyText, audioBase64, audioMime, source, model }`.
- `POST /api/tts` — accepts `{ text }`; synthesizes via Gemini TTS; returns `{ audioBase64, audioMime }`.

All routes reuse `src/server/cors.ts` (`applyApiHeaders`) for CORS/origin control and no-store cache headers.

**Frontend pipeline (active):**
`src/voice/useVoicePipeline.ts` → `src/services/aiTutorService.ts` (LLM orchestration: Gemini direct, NVIDIA NIM, Sarvam, or server `/api/respond`) → `src/services/ttsService.ts` (TTS provider chain) → `src/components/` (chat + tldraw DrawingController) → `src/engine/reducer.ts` (simulation state).

**Orphaned (not imported by active LessonPage):** `src/voice/useGeminiLiveController.ts` (WebSocket Gemini Live path), `src/components/ChatPanel.tsx`, `src/canvas/DrawingLayer.tsx` (superseded by `chat/` components and `TldrawDrawingLayer`).

**Physics engine:** `src/engine/projectile.ts` — exact ideal-2D projectile math (vx0 = u·cosθ, T = 2·vy0/g, H = vy0²/2g, R = vx0·T), 80–100 uniform sample points, validation guardrails, grade-adapted summaries, qualitative comparison badges. `src/engine/reducer.ts` — pure simulation reducer (create_simulation, modify_parameter, clarify, answer_socratic, clearSession).

**Pluggable concept platform:** `src/simulations/types.ts` (`ConceptEngine`, `SimRenderer`, `PlatformAction`) + `registry.ts` (`registerConcept`, `getEngine`, `getRenderer`, `listConcepts`). `projectileEngine.ts` adapts projectile physics to `ConceptEngine`. Only `projectile_motion` is registered.

**Drawing:** `src/canvas/DrawingTypes.ts` (`DrawingAction`, `DrawingFrame`, `DrawingSession`) — drawArrow/drawText/drawCircle/drawRect/highlight/clear/pause/wait with normalized 0–1000 coordinates. `DrawingAction.color` is an unconstrained `string` (was a source of a tldraw validation bug when hex values were emitted; since fixed to named palette colors).

---

## 4. AI system (verified)

**Providers/models:** Gemini `gemini-3.8-flash` (primary LLM), `gemini-2.5-flash` (LLM fallback), `gemini-2.5-flash` (STT), `gemini-3.8-flash-tts` + `gemini-2.5-flash-preview-tts` (TTS). Optional Sarvam Sarika chat + Bulbul TTS, optional Fish Audio TTS.

**Structured output:** The LLM is prompted to return JSON matching `StructuredAction` (action_type, concept, learning_level, parameters, delta, ambiguity, socratic, spoken_reply) plus `drawingFrames` and optional `explanation`. `parseStructuredAction` validates and sanitizes: strips code fences, enforces <10-word reply, discards params/delta when ambiguous, defaults unknown concepts to `'general'`.

**Socratic:** 4 buckets (causal_mechanism, circular_restatement, known_misconception, unclear_audio) with grade-adapted questions in Hinglish/Hindi/English.

**Curriculum awareness:** `buildLlmSystemPrompt` injects grade-level rules (4–7 qualitative, 8–12 quantitative) and language rules (Hinglish/Hindi/English).

**Determinism:** Physics outcomes are calculated by `projectile.ts`, never by the LLM. The LLM only decides intent and drawing/text.

**Conversation memory:** In-memory `SimulationState` only (transcript, caption, pendingClarification, activeQuestion, socraticStage). No persistent conversation history across page reloads.

**Hallucination mitigation:** `validateProjectileParams` rejects out-of-bounds params; `parseStructuredAction` refuses unknown action types and nulls out mutation when ambiguous; `spoken_reply` <10-word guardrail; `runLocalFallback` covers all core scenarios deterministically.

**Error recovery:** LLM call chain falls back `gemini-3.8-flash` → `gemini-2.5-flash`; TTS falls back `gemini-3.8-flash-tts` → `gemini-2.5-flash-preview-tts` → browser speechSynthesis; if all LLM paths fail, `runLocalFallback` handles the turn offline.

---

## 5. Verified operational status

- `tsc --noEmit` — clean, zero type errors.
- `npm test` (vitest) — 28/28 pass across 3 files (`projectile.test.ts`, `parser.test.ts`, `ChalkboardCanvas.test.ts`).
- `npm run build` — `tsc` passes and Vite transforms modules, but the esbuild temp-file cleanup fails on this Windows machine (`Access is denied` on a temp path) — an environment/permissions issue, not a code defect.
- `/api/stt`, `/api/respond`, `/api/tts` were verified live against a running dev server returning 200 (per prior channel verification). `gemini-3.8-flash` and `gemini-3.8-flash-tts` can return 503/429 under Google free-tier demand; fallback models keep the pipeline functional.

**Not verified here:** live WebSocket/mic-to-canvas end-to-end (no browser audio access in this environment); clean production bundle output (blocked by the esbuild environment issue).

---

## 6. Secrets and privacy (observed)

- `.env` exists at project root containing `GEMINI_API_KEY`. `.gitignore` lists `.env`, so the key is not tracked by git. `.env.example` documents `GEMINI_API_KEY` (required) and optional `SARVAM_API_KEY`.
- `VITE_`-prefixed keys were previously read directly in `ttsService.ts` from the browser (key-exposure risk); per prior channel work, the browser path now routes through `/api/tts` so keys stay server-side.
- No authentication, no user accounts, no transcript persistence, no localStorage — consistent with the zero-PII objective. Audio/transcript are held only in memory for the current turn.

No API key values are reproduced in this report.