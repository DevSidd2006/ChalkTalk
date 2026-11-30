# ChalkTalk

ChalkTalk is an interactive learning app for students. Ask a question by typing or speaking, then explore the answer through a chalkboard, guided questions, and simulations. The interface supports English, Hindi, and Hinglish, with learning levels for classes 4–7 and 8–12.

## Quick start with Docker

Install Docker with the Compose plugin, then run this from the repository root:

```bash
docker compose up
```

Open **http://localhost:5173**. The landing page appears at `/`; select **Start lesson** to open the classroom at `/app`. No `.env` file or API key is needed to start the app and use the local text fallback. Stop it with `Ctrl+C` or `docker compose down` from another terminal. After changing dependencies or the Dockerfile, run `docker compose up --build`.

The container runs the Vite development server, including its local `/api` routes. This setup is for running and reviewing the project; the existing production deployment target is Vercel.

## Run without Docker

Requires Node.js 20 or newer and npm.

```bash
npm ci
npm run dev
```

Open **http://localhost:5173**. The app also starts without `.env` in this mode.

## Optional API keys

Copy `.env.example` to `.env`, replace the placeholders for providers you want to use, and leave unused provider values empty. Restart the app after changing the file. Docker Compose reads `.env` automatically when present and passes the listed variables to the container. For local `npm run dev`, Vite loads `.env` directly.

| Variable | Used for | Required to open the app? |
| --- | --- | --- |
| `GEMINI_API_KEY` | Gemini tutor, speech fallback, and experimental Live token | No |
| `NVIDIA_NIM_API_KEY` | NVIDIA tutor and speech recognition fallback | No |
| `FISH_AUDIO_API_KEY` | Fish Audio speech output | No |
| `SARVAM_API_KEY` | Sarvam speech recognition and speech output | No |
| `ALLOWED_ORIGIN` | Optional comma-separated browser origins for Vercel API requests | No |

Never commit `.env` or real credentials. `.env.example` contains placeholder values only. Provider keys are handled by server routes, not by browser `VITE_` variables.

Without keys, typed lessons use the deterministic local fallback and the main screen remains available. Provider-dependent features, including microphone transcription and server speech output, may be unavailable; browser speech synthesis can provide a local voice fallback when supported. For the most reliable keyless demo, use the text input and the built-in simulation controls.

## What is implemented

- Typed lessons, voice input where supported, guided questions, and an animated chalkboard.
- Projectile motion and deterministic concept engines for uniform motion, free fall, pendulums, waves, reflection, and refraction.
- Bounded function graphs and qualitative diagrams for selected mathematics and science topics.
- Validated ChalkScript drawing actions rendered through a scene graph, with revision tracking and undo/redo support in the underlying engine.
- JSON and SSE lesson response formats. The model currently finishes generation before the server emits SSE segments.

The app does not provide general symbolic algebra, a full geometry engine, arbitrary quantitative models for every topic, or verified end-to-end provider coverage. See [Implementation status](docs/status/IMPLEMENTATION_STATUS.md) and [Known limitations](docs/status/KNOWN_LIMITATIONS.md) for details.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/pages/` | Landing page and classroom UI |
| `src/canvas/`, `src/scene/`, `src/contracts/` | Chalkboard rendering, scene state, and drawing contracts |
| `src/engine/`, `src/simulations/`, `src/mathematics/` | Deterministic calculations and simulations |
| `src/services/`, `src/voice/` | Tutor and voice client flows |
| `src/server/`, `api/` | Provider logic and Vercel API routes |
| `vite.config.ts` | Local development API routes |
| `docs/` | Current technical docs, status, older planning, and audit history |
| `scripts/` | Source lint and environment example checks |

## Checks

```bash
npm run typecheck
npm test
npm run lint
npm run security:check
npm run build
```

These checks do not require provider keys. The repository does not yet include browser end-to-end tests or live microphone/provider tests.

## API and deployment

The client uses `/api/respond`, `/api/stt`, and `/api/tts`; an experimental `/api/live-token` route supports the Live path. Local development routes are provided by Vite, while Vercel uses the functions in `api/`. Start with the [documentation guide](docs/README.md), then see [API contracts](docs/architecture/API_CONTRACTS.md), [Architecture](docs/architecture/ARCHITECTURE.md), [Testing](docs/status/TESTING.md), and [Deployment](docs/operations/DEPLOYMENT.md).
