# ChalkTalk — Audit Summary (AUDIT_SUMMARY.md)

**Scope:** Read-only discovery and analysis of `C:/Users/Sid/ChalkTalk/ChalkTalk`. No application source was modified. Reports placed in `audit/`: CURRENT_SYSTEM.md, ARCHITECTURE_AUDIT.md, FEATURE_MATRIX.md, GAP_ANALYSIS.md, this summary.

**Verification performed:** `tsc --noEmit` clean (zero type errors); `vitest` 28/28 pass (engine 13, NLU parser 12, canvas 3). `npm run build` esbuild temp-file cleanup fails on this Windows host (`Access is denied`) — environment/permissions issue, not a code defect; the `tsc` portion passes. Live runtime against Gemini API not executable here (no browser audio access, no separate key).

---

## 1. Current system overview

ChalkTalk is a voice-first, conversational learning platform for Indian K–12 students (Classes 4–12). A student speaks or types a command (e.g. "Ball ko 45 degree par throw karke trajectory dikhao" or "explain gravitation"); the backend transcribes, interprets via an LLM into a structured action, synthesizes a short spoken reply (<10 words), and updates a live chalkboard canvas — baseline vs modified projectile trajectories with deltas, plus Socratic questioning.

**Core flow:** Mic → `/api/stt` (Gemini transcription) → `/api/respond` (LLM → `StructuredAction` + `drawingFrames` + TTS) → frontend renders chat bubbles, voice audio, and canvas animation.

**Supported subject:** Projectile motion is the only implemented concept (deterministic engine + trajectory renderer). `StructuredAction.concept` was widened to `string`, so the LLM *can* emit other concepts, but no other engines/renderers are registered — non-projectile concepts produce chat/voice explanation only.

**Class levels:** `4_7` (qualitative — Higher/Farther/Slower Fall badges) and `8_12` (quantitative — Range/Max Height/Time).

**Modalities:** Voice input, typed-text fallback, voice output (TTS), text chat bubbles, canvas drawing (trajectory arcs + tldraw annotations).

**Session/privacy:** In-memory `useReducer` state; `Clear Session` resets runs but preserves level + language. No auth, no accounts, no localStorage, no cookies — zero-PII by design. `.env` holds `GEMINI_API_KEY` and is gitignored.

---

## 2. Current technology stack

| Layer | Technology | Version | Role |
|---|---|---|---|
| Frontend | React | ^18.3.1 | UI (VoiceOrb, ChatPanel, LessonPage, DrawingController) |
| Canvas renderer | tldraw | ^5.6.2 | Programmatic drawing layer |
| Build/dev | Vite | ^5.4.11 | Dev server + production bundler |
| Language | TypeScript | ^5.6.3 | Type safety |
| Tests | Vitest | ^2.1.6 | Unit tests |
| Serverless API | @vercel/node | ^3.2.25 | `/api/*` functions (stt, respond, tts, live-token) |
| AI / voice | Google Gemini | generativelanguage.googleapis.com/v1beta | `gemini-2.5-flash` (STT), `gemini-3.8-flash`/`2.5-flash` (LLM), `gemini-3.8-flash-tts`/`2.5-flash-preview-tts` (TTS) |
| Optional AI/TTS | Sarvam AI | api.sarvam.ai | Sarika chat, Bulbul TTS |
| Optional TTS | Fish Audio | api.fishaudio.com | Multilingual voice |
| Browser TTS fallback | Web Speech API | — | `speechSynthesis` zero-key |

No database, ORM, auth library, state-management library, CI/CD, Dockerfile, or Docker compose present.

---

## 3. Working features

- Voice input via microphone → STT transcript (Gemini; NVIDIA NIM Parakeet ASR fallback).
- Typed-text command input.
- LLM intent recognition → `StructuredAction` (create_simulation / modify_parameter / clarify / answer_socratic / unsupported) with <10-word `spoken_reply` guardrail.
- Deterministic projectile physics (exact formulas; validation guardrails speed>0, angle 0–90, gravity>0).
- Baseline vs comparison simulation + explicit deltas (range/height/time).
- Grade-adapted summaries and Socratic questions (Hinglish/Hindi/English).
- Zero-key offline NLU + Socratic fallback (`runLocalFallback`) covering all core scenarios without API keys.
- TTS provider chain: Fish Audio → Sarvam Bulbul → Gemini → browser `speechSynthesis`.
- Ephemeral Gemini Live token minting (`/api/live-token`); raw key never ships to browser.
- Barge-in / interruption (`stopTTS` + `stopCapture`).
- Clear Session.
- API routes `/api/stt`, `/api/respond`, `/api/tts`, `/api/live-token` with CORS/origin middleware.

---

## 4. Partially implemented features

| Feature | What works | What's missing |
|---|---|---|
| tldraw programmatic annotations (`drawingFrames`) | LLM returns draw actions; `TldrawDrawingLayer` renders shapes; colors now use valid tldraw palette | Non-projectile concepts produce no drawing; no server-side validation of drawing actions; no `draw_on_board` generic protocol |
| Pluggable concept platform | `ConceptEngine`/`SimRenderer` interfaces + registry; `projectileEngine` for `projectile_motion` | Only `projectile_motion` registered; no other concept engines/renderers |
| TTS | Multi-provider chain with fallbacks | `gemini-3.8-flash-tts` free-tier quota (10 req) can 429; per-frame TTS from DrawingController burned quota (fixed via `muteAudio`); free-tier `gemini-3.8-flash` LLM can 503 under demand |

---

## 5. Missing features

- Arbitrary concept simulation (optics, circuits, biology, etc.) — only `projectile_motion` engine registered.
- Mathematical derivations, scientific diagrams, interactive graphs/geometry.
- Multi-user / shared whiteboard (no CRDT, no accounts).
- Session persistence (no localStorage; state resets on reload).
- CI/CD pipeline, Dockerfile, linting config.
- Clean production bundle verification (blocked by Windows/esbuild environment issue here).

---

## 6. Architecture summary

```
Student (mic/text) → /api/stt → Gemini STT → transcript
                          → /api/respond → Gemini LLM → StructuredAction + drawingFrames + TTS
                                                      → /api/tts → audio
Frontend: useVoicePipeline → simulationReducer (baseline/comparison/deltas) → ChalkboardCanvas
                          → TldrawDrawingLayer (annotations) → chat bubbles + voice audio
```

All routes share `src/server/cors.ts` (`applyApiHeaders`). Frontend pipeline lives in `src/voice/useVoicePipeline.ts` → `src/services/aiTutorService.ts` → `src/services/ttsService.ts`. Physics engine at `src/engine/projectile.ts` + `reducer.ts`. Pluggable concepts at `src/simulations/`.

---

## 7. Existing animation and simulation capabilities

- Exact ideal-2D projectile trajectory (`vx0 = u·cosθ`, `T = 2·vy0/g`, `H = vy0²/2g`, `R = vx0·T`) with 80–100 uniform sample points, peak dot, dashed drop-line, dynamic viewport.
- Muted-blue baseline vs amber comparison trajectory, explicit deltas, grade-adapted qualitative badges (4–7) or numeric R/H/T (8–12).
- `DrawingFrame` protocol (`drawArrow`/`drawText`/`drawCircle`/`drawRect`/`highlight`/`clear`/`pause`/`wait`) with normalized 0–1000 coordinates, executed frame-by-frame while the tutor speaks.
- No timeline-based animation, no camera zoom/pan, no freeform drawing, no object grouping/layering beyond the fixed protocol.

---

## 8. AI and voice pipeline

**Providers/models:** Gemini `gemini-3.8-flash` (primary LLM), `gemini-2.5-flash` (LLM fallback), `gemini-2.5-flash` (STT), `gemini-3.8-flash-tts` + `gemini-2.5-flash-preview-tts` (TTS). Optional Sarvam Sarika + Bulbul, optional Fish Audio, browser speechSynthesis as last resort.

**Structured output:** LLM returns JSON matching `StructuredAction`; validated/sanitized by `parseStructuredAction` (code-fence stripping, <10-word reply, nulls out mutation when ambiguous, defaults unknown concept to `'general'`).

**Socratic:** 4 buckets (causal_mechanism, circular_restatement, known_misconception, unclear_audio) with grade-adapted questions.

**Determinism:** Physics computed by `projectile.ts`, never by the LLM. LLM decides intent + drawing + text only.

**Memory:** In-memory `SimulationState` only; no cross-reload persistence.

**Error recovery:** LLM chain falls back `3.8-flash` → `2.5-flash`; TTS falls back `3.8-flash-tts` → `2.5-flash-preview-tts` → browser; all-LLM-failure → `runLocalFallback` offline.

---

## 9. Reusable components

- `src/engine/projectile.ts` — deterministic physics + validation + summaries (reusable for any projectile-like concept).
- `src/engine/reducer.ts` — pure simulation reducer (reusable state pattern).
- `src/simulations/types.ts` + `registry.ts` — pluggable `ConceptEngine`/`SimRenderer` contract (reusable platform).
- `src/canvas/DrawingTypes.ts` — `DrawingAction`/`DrawingFrame` protocol (reusable drawing contract).
- `src/services/ttsService.ts` — multi-provider TTS chain with barge-in (reusable).
- `src/nlu/localFallback.ts` — zero-key Hinglish NLU + Socratic (reusable offline fallback).
- `src/server/cors.ts` — shared CORS/origin middleware (reusable across routes).

---

## 10. Technical debt

| Debt | Detail | File(s) |
|---|---|---|
| Duplicate concept type domains | `chalktalk.ts` and `simulations/types.ts` both redefine `LearningLevel`, `LanguagePreference`, action/params shapes | `src/contracts/chalktalk.ts`, `src/simulations/types.ts` |
| Scattered model IDs | `gemini-live-2.5-flash-native-audio`, `gemini-3.8-flash`, `gemini-2.5-flash` in 3 files | `src/server/liveToken.ts`, `src/server/geminiVoice.ts`, `src/services/aiTutorService.ts` |
| Physics-hardcoded AI prompt | `aiTutorService.ts` system prompt teaches "projectile motion" only | `src/services/aiTutorService.ts` |
| No server-side drawing validation | LLM drawing frames pass through unvalidated | `src/services/aiTutorService.ts` (`parseLLMResponse`) |
| Missing tests | `aiTutorService.ts`, `geminiVoice.ts`, `ttsService.ts`, API routes untested | — |
| Double narration | Pipeline speaks `spokenReply` AND DrawingController speaks per-frame `spokenPart` | `src/voice/useVoicePipeline.ts`, DrawingController |
| Dead / duplicate code | Orphaned `useGeminiLiveController.ts`, `ChatPanel.tsx`, `DrawingLayer.tsx` | `src/voice/`, `src/components/`, `src/canvas/` |
| Non-reactive concept tracking | `conceptRef` mutates without re-render | `src/pages/LessonPage.tsx` |
| API key exposure risk | `VITE_`-prefixed keys historically read in browser (routed through `/api/tts` since) | `src/services/ttsService.ts` |
| Untyped frontend helpers | `actionToChatMessage(..., state: any)`, `createShapeFromAction(action: any)`; no-op `socratic.onAnswer` | `src/components/` |

---

## 11. Security and privacy findings

| Finding | Severity | Assessment |
|---|---|---|
| API key in git | — | `.env` gitignored; `.env.example` documents keys without values. |
| Key exposure risk | Medium | `VITE_`-prefixed keys were browser-readable in `ttsService`; since routed through server `/api/tts`. Verify no remaining `import.meta.env.VITE_*` key reads in browser code. |
| No rate limiting | Low | `/api/*` routes lack per-IP/user rate limits; Google free-tier quotas act as de facto limiter (503/429 observed under demand). |
| Drawing input sanitization | Medium | Drawing-action coordinates/shape types pass through server unvalidated (color bug already caused a tldraw validation failure). |
| Zero-PII objective | Met by design | No auth, no accounts, no localStorage, no transcript persistence. Third-party provider logging (Google/Sarvam/Fish) is external to the repo and cannot be verified. |

---

## 12. Future architecture readiness

The foundation is sound and should be **retained and extended**, not replaced: pluggable `ConceptEngine`/`SimRenderer` registry, deterministic physics engine, split voice pipeline, TTS fallback chain, ephemeral-token auth hygiene.

To reach a "universal Science & Mathematics teacher for Classes 4–12," the system needs: per-concept engines/renderers (optics, circuits, geometry, biology), a generic `draw_on_board` draw-action protocol, timeline-based animation, math derivation and graph/geometry renderers, generalized AI system prompt, centralized model IDs, server-side drawing validation, and test coverage for services/routes.

Estimated complexity: Low (narration/interruption/Socratic already work) to High (derivations, interactive geometry, timeline animation, new concept engines per subject).

---

## 13. Recommended migration strategy

1. **Retain** split pipeline, physics engine, reducer, concept registry, TTS chain, ephemeral tokens.
2. **Extend** registry with new concept engines/renderers (one non-physics concept as proof point).
3. **Generalize** `aiTutorService.ts` system prompt; centralize model IDs.
4. **Fix** double narration, dead code, non-reactive concept tracking, key-exposure risk.
5. **Add** server-side drawing-action validation + tests for services and API routes.
6. **Verify** clean production build and live end-to-end voice session before production release.

---

## 14. Critical constraints and unresolved questions

- `npm run build` esbuild temp-file cleanup fails on this Windows host (environment, not code) — cannot confirm clean production bundle here.
- No live browser audio access — cannot verify mic → WebSocket → canvas end-to-end.
- Dev-server `/api/*` routing under plain `vite dev` vs `vercel dev` unverified here.
- Google free-tier quota (503/429 on `gemini-3.8-flash` / `...-tts`) is an operational constraint; fallback chain mitigates but adds latency.
- Decision pending: wire `LessonPage` to `/api/stt` + `/api/respond` (active split pipeline) vs. keep orphaned Gemini Live WebSocket path; and whether to prototype `draw_on_board` + tldraw board for non-projectile concepts alongside the trajectory canvas.
