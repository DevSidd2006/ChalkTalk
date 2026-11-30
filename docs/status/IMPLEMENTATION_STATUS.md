# Implementation status

## Verified operational

- Existing typed/voice pipeline and deterministic projectile reducer remain in place.
- ChalkScript v1.0 types and structural validator.
- Renderer-independent SceneGraph with revisions, snapshots, undo/redo and object lifecycle.
- ChalkScript-to-tldraw runtime adapter with cancellation and host events.
- Legacy DrawingFrame-to-ChalkScript adapter.
- Atomic, revision-aware SceneGraph batches that reject stale or dangling references.
- Atomic batches validate and expand bounded nested sequence/parallel actions before mutation.
- Bounded drawing-frame sanitization: allow-listed action types/colors, finite clamped coordinates, text and timing limits.
- Per-action ChalkScript validation before renderer application, including bounded waits, primitive checks, nested-action limits and graph point limits.
- Deterministic quadratic and linear graph sampling with bounded domains and tests.
- Safe arbitrary function-graph fallback for bounded expressions such as `sin(x)`, `x^2` and `1/x`, with discontinuity-separated series and ChalkScript rendering.
- Deterministic uniform-motion and free-fall engines registered for service-level use, with tests.
- Deterministic simple-pendulum, sinusoidal-wave, reflection and refraction engines registered and tested; pendulum, wave and optics controls are wired into the lesson board.
- Generic deterministic concept actions now execute registered engines through the reducer, retain concept baseline/comparison runs, compute metric deltas and expose model-specific Socratic prompts; projectile actions remain on the legacy reducer path.
- Generic optics, wave and pendulum controls now dispatch deterministic comparison actions, so their metric cards update alongside the visual board.
- Generic concept runs render dedicated comparison cards with baseline, modified and delta metrics.
- Active LessonPage rendering through the SceneGraph-backed ChalkScript SVG layer.
- AI response contract accepts native generic ChalkScript segments; server validates them and falls back to sanitized legacy drawing frames, and the active client playback path renders either form through the same scene renderer.
- Streamed segment appends resume from the active segment/action cursor without replaying earlier board actions; replacing/clearing lesson content resets playback and scene state.
- SceneGraph highlight/unhighlight transitions are executable and revision-tracked.
- Zero-key conceptual fallback visuals composed from reusable primitives for selected mathematics, physics, chemistry and biology topics.
- Clear Session resets audio work, chat, simulation state, concept context and generated board state.
- CI workflow runs typecheck, tests and production build without provider credentials.
- CI and local `npm run lint` run a zero-dependency source safety/style gate for dynamic execution, HTML injection, client credentials and trailing whitespace.
- Central provider model configuration.
- Best-effort per-instance API rate limiting and request parameter validation.
- Versioned SSE lesson-event parser with validation, ordering, de-duplication and bounded buffering.
- Opt-in `/api/respond?stream=1` SSE delivery with ordered lesson, segment, narration, computation and completion events; JSON remains the default. Provider generation currently completes before segments are emitted.
- Validated ChalkScript `segment.ready` events are forwarded to the board before `lesson.completed`; playback marks those visuals as preplayed to avoid duplicate drawing.
- Reactive current concept state and functional board clear action.
- Bounded `board_actions` context operations are parsed and routed through the active SceneGraph, allowing validated highlight/update follow-ups against visible object IDs.
- Legacy DrawingController is visual-only; LessonPlaybackController is the sole narration owner.
- Socratic answer controls route through the active tutor submission path and preserve the current lesson context.

## Not yet complete

- Symbolic algebra and advanced geometry remain incomplete. Bounded equation display formatting is implemented for common school notation (superscripts, subscripts, roots, fractions and common symbols); it is not a symbolic algebra or proof engine. Function graphs are deterministic and bounded, while parameter controls currently cover quadratic, wave, pendulum and optics paths.
- The browser client prefers SSE and falls back to JSON; streamed playback still uses approximate segment timing and needs browser E2E verification.
- Browser end-to-end tests and live microphone/provider verification.

Do not describe the incomplete items as supported product behavior.
