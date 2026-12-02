# API contracts

- `POST /api/stt`: audio payload plus language; returns a transcript or structured error.
- `POST /api/respond`: transcript, learning level, language, ephemeral lesson context and a bounded list of visible board object IDs; returns a validated `StructuredAction`, reply text, optional audio, backward-compatible drawing frames and validated ChalkScript segments. Object IDs are context hints only and are never trusted as executable input.
- `POST /api/tts`: text; returns audio or a structured provider error.
- `POST /api/live-token`: mints a short-lived token for the experimental Live path.

`POST /api/respond` also accepts `?stream=1` or `{ "stream": true }` and returns ordered SSE events using the envelope in `src/contracts/lessonEvents.ts`: `turn.started`, `transcript.ready`, `lesson.plan`, validated `segment.ready` ChalkScript segments, `narration.ready`, optional `computation.result`, and `lesson.completed`. The default JSON response remains available as the fallback transport. Current providers finish generating the lesson before the server emits its segment events; this transport does not yet provide first-segment latency during model generation.

The browser detects the response content type and accepts JSON from the Vite development API shim without retrying the request as a second transport.

Provider credentials are read server-side. API responses should remain bounded and must not expose raw upstream credentials or student audio.
