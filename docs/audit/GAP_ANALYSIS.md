# ChalkTalk — Gap Analysis (GAP_ANALYSIS.md)

**Scope:** Read-only analysis of `C:/Users/Sid/ChalkTalk/ChalkTalk`. Gaps measured between the existing implementation and the intended future state: a **universal, real-time, AI-powered Science and Mathematics teacher for Classes 4–12** supporting arbitrary AI-generated blackboard drawings, dynamic animations, mathematical derivations, scientific diagrams, deterministic simulations, interactive graphs/geometry, real-time multilingual narration, student interruption, Socratic learning, and dynamic visual generation for previously unseen concepts.

**Evidence basis:** source-code inspection (all backend files read), `tsc --noEmit` clean, `vitest` 28/28 pass. Live runtime not verified here. No secrets reproduced in this report.

---

## 1. Concept scope gap (most significant)

**Current:** Only `projectile_motion` has a registered `ConceptEngine` + `SimRenderer`. `StructuredAction.concept` was widened to `string` (good), but no other concepts are wired.

**Required for future:** Arbitrary concepts (gravitation, photosynthesis, circuits, geometry, optics, biology) each need an engine (math/science) and a renderer (visuals).

| Capability | Existing reusable component | Missing | Required change | Est. complexity |
|---|---|---|---|---|
| Deterministic simulation per concept | `projectileEngine.ts` adapter pattern; `src/simulations/types.ts` `ConceptEngine` interface | Engine implementations per new concept; parameter schemas per concept | Register new engines via `registry.registerConcept`; extend `SimParams` as needed | Medium per concept |
| Arbitrary blackboard drawing | `src/canvas/DrawingTypes.ts` (`drawArrow`/`drawText`/`drawCircle`/`drawRect`/`highlight`/`clear`); `tldraw` ^5.6.2 dependency present | Generic draw-action protocol (`draw_on_board` tool), scene graph, shape metadata/referencing, multi-user CRDT if shared | Add `draw_on_board` tool to `apply_lesson_action`; wire `tldraw` renderer per concept | Medium–High |
| Dynamic educational animations | `ChalkboardCanvas` animates projectile trajectories frame-by-frame | Timeline-based animation engine independent of physics; easing/keyframes; camera zoom/pan | New animation layer or extend `TldrawDrawingLayer` with timeline support | High |
| Mathematical derivations | None | Derivation engine + LaTeX/math rendering | New component | High |
| Interactive graphs & geometry | None | Graph/geometry renderer + interaction handlers | New component | High |
| Real-time multilingual narration | TTS provider chain (Fish → Sarvam → Gemini → browser); Hinglish/Hindi/English prompts | None major — largely in place | Retain + extend voice options | Low |

**Verdict:** The pluggable `ConceptEngine`/`SimRenderer` architecture is the right foundation and should be **retained and extended**, not replaced. Projectile motion is the reference implementation.

---

## 2. Backend contract gaps

### 2.1 Duplicate concept type domains
`src/contracts/chalktalk.ts` and `src/simulations/types.ts` each redefine `LearningLevel`, `LanguagePreference`, `StructuredAction`/`PlatformAction`, `ProjectileParams`/`SimParams`. Two sources of truth for the same shapes — risk of silent drift.

**Fix:** Single source of truth. Import `LearningLevel`/`LanguagePreference` from one module; align `StructuredAction` with `PlatformAction`.

### 2.2 No single source of truth for model IDs
`liveToken.ts` → `gemini-live-2.5-flash-native-audio`; `geminiVoice.ts` → `gemini-3.8-flash` (LLM/STT/TTS); `aiTutorService.ts` → `gemini-3.8-flash` (tutor LLM), `gemini-2.5-flash` fallbacks. Scattered strings.

**Fix:** Centralize model IDs in one config module.

### 2.3 `aiTutorService.ts` is physics-hardcoded
Its system prompt says "You teach projectile motion" and all drawing examples are physics (gravity vector, trajectory arc). Contradicts the "any concept" goal — the LLM will not naturally draw gravitation/biology diagrams.

**Fix:** Generalize the system prompt to concept-agnostic tutoring; let `concept` drive examples.

### 2.4 No server-side validation of drawing actions
`parseLLMResponse` passes LLM drawing frames straight through (`color`, coordinates, shape types) to the frontend. A malformed/malicious LLM could send off-canvas coordinates or invalid shape types (prior tldraw `color` validation bug confirms this is real).

**Fix:** Server-side validation/sanitization of `DrawingAction` (clamp coordinates to 0–1000, restrict `color` to tldraw palette, allow-list shape types) before returning to frontend.

### 2.5 No test coverage for services/API routes
Only `projectile.test.ts`, `parser.test.ts`, `ChalkboardCanvas.test.ts` are tested. `aiTutorService.ts`, `geminiVoice.ts`, `ttsService.ts`, and all four API routes have **zero** unit/integration tests.

**Fix:** Add tests for `parseStructuredAction` edge cases, `validateProjectileParams` boundaries, route error responses, TTS provider fallback order.

---

## 3. Frontend gaps (observed from source)

| Gap | Detail | File |
|---|---|---|
| Double narration | `useVoicePipeline` speaks `spokenReply` via TTS **and** `DrawingController` speaks each frame's `spokenPart` — user hears reply twice when drawing frames exist | `src/voice/useVoicePipeline.ts`, `src/components/` DrawingController |
| Dead / duplicate code | `useGeminiLiveController.ts` (orphaned WebSocket path), `ChatPanel.tsx`, `DrawingLayer.tsx` superseded — doubles surface for mediaChunks/setup bugs already hit | `src/voice/useVoicePipeline.ts` is active; the others are not imported by `LessonPage` |
| Non-reactive concept tracking | `LessonPage` stores concept in a `ref`; mutating `.current` doesn't re-render, so `ChalkboardCanvas` concept prop updates only incidentally | `src/pages/LessonPage.tsx` |
| API key exposure risk | `VITE_`-prefixed keys were read directly in browser `ttsService.speak()` (key ships in bundle); since routed through `/api/tts` per prior fix | `src/services/ttsService.ts` |
| Typing gaps | `actionToChatMessage(action, state: any)`, `createShapeFromAction(action: any)` — untyped; `socratic.onAnswer` callbacks are `() => {}` no-ops | `src/components/` |
| tldraw bundle weight | Full `<Tldraw>` pulls entire editor + CSS; layer is `pointerEvents: 'none'` and only creates shapes programmatically | `vite.config.ts` / `package.json` (tldraw ^5.6.2) |

---

## 4. Voice / real-time gaps

| Gap | Detail |
|---|---|
| Live WebSocket/mic-to-canvas end-to-end | Not verified here (no browser audio access). Prior channel work fixed `realtimeInput` payload to `mediaChunks` (was invalid `audio` field) — `tsc` + tests pass, but live audio session not confirmed. |
| Dev-server `/api/*` routing | Reported to need `vercel dev`; plain `vite dev` may fall through to SPA. Unverified in this environment. |
| STT model reliability | `gemini-3.8-flash` / `gemini-3.8-flash-tts` can return 503/429 under Google free-tier demand; fallback chain mitigates but adds latency (up to 3 Gemini calls per voice turn: STT + LLM + TTS). |
| TTS quota exhaustion | Free tier limit (~10 requests) drains quickly if TTS called per drawing frame; double-narration bug amplifies this. |

---

## 5. Infrastructure / ops gaps

| Gap | Detail |
|---|---|
| No CI/CD | No GitHub Actions, no Dockerfile, no CI config. |
| No clean production bundle verification | `npm run build` esbuild temp-file cleanup fails on this Windows host (`Access is denied`) — environment issue; `tsc` portion passes. |
| No linting | No ESLint/Prettier config present. |
| No database / persistence | State resets on reload; no conversation history across sessions. |
| No auth / authorization | Consistent with zero-PII objective, but also means no user management. |

---

## 6. Security & privacy findings

| Finding | Severity | Detail |
|---|---|---|
| API key not in git | — | `.env` gitignored; `.env.example` documents keys without values. |
| Key exposure risk (historical) | Medium | `VITE_`-prefixed keys were readable in browser `ttsService`; fixed by routing through `/api/tts`. Verify no remaining `import.meta.env.VITE_*` key reads in browser code. |
| No rate limiting | Low | `/api/*` routes have no per-IP or per-user rate limiting; Google free-tier quotas are the de facto limiter. |
| No input sanitization beyond schema | Medium | `parseStructuredAction` validates action schema but drawing-action coordinates/shape types pass through unvalidated server-side (see 2.4). |
| Zero-PII objective | Met by design | No auth, no accounts, no localStorage, no transcript persistence. Cannot verify absence of third-party logging by providers (Google/Sarvam/Fish) — external to repo. |

---

## 7. Future architecture readiness

| Capability | Existing reusable | Missing | Retain / Extend / Replace | Est. complexity |
|---|---|---|---|---|
| Arbitrary AI blackboard drawings | `DrawingTypes.ts`, `tldraw` dependency | `draw_on_board` tool, scene graph, shape metadata | Extend | Medium–High |
| Dynamic educational animations | `ChalkboardCanvas` projectile animation | Timeline engine, camera controls | Extend | High |
| Math derivations | None | Derivation engine, math renderer | New | High |
| Scientific diagrams | None | Diagram renderer per subject | New | High |
| Deterministic simulations | `projectileEngine.ts`, `registry.ts` | Per-concept engines | Extend | Medium per concept |
| Interactive graphs/geometry | None | Graph/geometry renderer + interaction | New | High |
| Real-time multilingual narration | TTS chain + Hinglish/Hindi/English prompts | None major | Retain | Low |
| Interruption / barge-in | `stopTTS` + `stopCapture` | None | Retain | Low |
| Socratic learning | `reducer.ts` + `localFallback.ts` 4 buckets | None | Retain | Low |
| Dynamic visual generation for unseen concepts | `StructuredAction.concept` = string | Concept engines/renderers per subject | Extend | Medium–High |

**Overall readiness:** The foundation (pluggable concept platform, deterministic physics engine, split voice pipeline, TTS fallback chain, ephemeral-token auth hygiene) is sound and should be retained. The main work to reach "universal teacher" is **extending**: register new concept engines/renderers, add a generic draw-action protocol, generalize the AI system prompt, add server-side drawing validation, and add test coverage for services/routes.

---

## 8. Recommended migration strategy

1. **Retain** the split pipeline (`/api/stt` → `/api/respond` → `/api/tts`), the physics engine, the reducer, and the pluggable concept registry.
2. **Extend** the registry with per-concept engines/renderers, starting with one non-physics concept as a proof point.
3. **Generalize** `aiTutorService.ts` system prompt and centralize model IDs.
4. **Fix** double narration, dead code, non-reactive concept tracking, and key-exposure risk.
5. **Add** server-side drawing-action validation and unit/integration tests for services and API routes.
6. **Verify** clean production build and live end-to-end voice session before treating as production-ready.

---

## 9. Critical constraints and unresolved questions

- `npm run build` esbuild temp-file cleanup fails on this Windows host (environment, not code) — cannot confirm clean production bundle here.
- No live browser audio access — cannot verify mic → WebSocket → canvas end-to-end.
- Dev-server `/api/*` routing under plain `vite dev` vs `vercel dev` unverified in this environment.
- Google free-tier quota (503/429 on `gemini-3.8-flash`/`...-tts`) is an operational constraint; fallback chain mitigates but adds latency.
- Decision pending: whether to wire `LessonPage` to `/api/stt` + `/api/respond` (active split pipeline) vs. keep the orphaned Gemini Live WebSocket path; and whether to prototype `draw_on_board` + tldraw board for non-projectile concepts alongside the trajectory canvas.
