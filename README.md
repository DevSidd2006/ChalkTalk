# ChalkTalk

ChalkTalk is an interactive learning app for students. Ask a question by typing or speaking, then explore the answer through a chalkboard, guided questions, and simulations. The interface supports English, Hindi, and Hinglish, with learning levels for classes 4–7 and 8–12.

## Why ChalkTalk

ChalkTalk combines natural conversation with deterministic learning tools. AI interprets the student's request and prepares the explanation, while calculation engines produce the numerical results. Drawing instructions are validated before they reach the board, and the application remains usable through a keyless local fallback.

## Architecture

```mermaid
flowchart LR
    Student[Student] -->|Voice or text| UI[React classroom]

    subgraph Browser
        UI --> Voice[Voice pipeline]
        UI --> Tutor[AI tutor service]
        UI --> Controls[Simulation controls]
        Tutor --> Events[JSON or SSE parser]
        Events --> Validate[ChalkScript validation]
        Controls --> Engines[Deterministic engines]
        Events --> Engines
        Engines --> Reducer[Lesson and simulation state]
        Validate --> Scene[SceneGraph]
        Reducer --> Scene
        Scene --> Board[SVG chalkboard]
        Reducer --> Chat[Chat and metric cards]
        Voice --> Playback[Lesson playback and browser speech]
    end

    subgraph Server[Local Vite API or Vercel Functions]
        STT[POST /api/stt]
        Respond[POST /api/respond]
        TTS[POST /api/tts]
        Live[POST /api/live-token]
        Guard[Validation, CORS and rate limits]
        Guard --> STT
        Guard --> Respond
        Guard --> TTS
        Guard --> Live
        Fallback[Deterministic local fallback]
        Respond --> Fallback
    end

    Voice --> STT
    Tutor --> Respond
    Playback --> TTS
    Voice -. experimental .-> Live

    subgraph Providers[Optional external providers]
        Gemini[Gemini]
        Nvidia[NVIDIA NIM]
        Fish[Fish Audio]
        Sarvam[Sarvam AI]
    end

    STT -. when configured .-> Gemini
    STT -. when configured .-> Nvidia
    STT -. when configured .-> Sarvam
    Respond -. when configured .-> Gemini
    Respond -. when configured .-> Nvidia
    TTS -. when configured .-> Gemini
    TTS -. when configured .-> Fish
    TTS -. when configured .-> Sarvam
```

### Lesson request flow

```mermaid
sequenceDiagram
    actor Student
    participant UI as Classroom UI
    participant API as /api/respond
    participant Tutor as Tutor provider or local fallback
    participant Engine as Deterministic engine
    participant Scene as SceneGraph
    participant Board as Chalkboard

    Student->>UI: Ask by text or voice
    UI->>API: Transcript, level, language and lesson context
    API->>Tutor: Generate structured teaching response
    Tutor-->>API: Reply, action and drawing segments
    API-->>UI: Validated JSON or ordered SSE events
    UI->>Engine: Run registered concept calculation
    Engine-->>UI: Metrics, points and comparison deltas
    UI->>Scene: Apply validated ChalkScript actions
    Scene->>Scene: Check revisions and object references
    Scene-->>Board: Render the updated scene
    UI-->>Student: Explanation, narration and interactive result
```

### Core design decisions

| Decision | Reason |
| --- | --- |
| AI interprets; engines calculate | Numerical results do not depend on generated model arithmetic. |
| ChalkScript is validated before rendering | Only bounded, allow-listed drawing actions can change the board. |
| SceneGraph owns board state | Stable object IDs, revisions, snapshots, undo, and redo keep updates consistent. |
| Server routes own provider credentials | API keys are never exposed through browser `VITE_` variables. |
| Keyless fallback is built in | Judges can open the main app and try typed lessons without credentials. |
| SSE is optional with JSON fallback | The client can use ordered lesson events while retaining a simpler response path. |

### Technology stack

| Layer | Technology |
| --- | --- |
| Interface | React 18 and TypeScript |
| Development and build | Vite 5 |
| Drawing | ChalkScript, SceneGraph, SVG layer, tldraw adapter |
| Testing | Vitest |
| Local review | Docker Compose or Node.js |
| Deployment | Vercel SPA and TypeScript serverless functions in `bom1` |
| Optional AI and speech | Gemini, NVIDIA NIM, Fish Audio, and Sarvam AI |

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

## API routes

| Route | Input | Result | Works without keys? |
| --- | --- | --- | --- |
| `POST /api/respond` | Transcript, level, language, lesson context, visible board IDs | Structured action, reply, optional audio, drawing frames, and ChalkScript segments | Yes, through the local fallback |
| `POST /api/stt` | Audio and language | Transcript or a structured provider error | No provider transcription without a configured key |
| `POST /api/tts` | Text | Generated audio or a structured provider error | Browser speech synthesis is the client fallback |
| `POST /api/live-token` | Empty POST request | Short-lived token for the experimental Live path | No |

`/api/respond?stream=1` returns ordered server-sent events: `turn.started`, `transcript.ready`, `lesson.plan`, `segment.ready`, `narration.ready`, optional `computation.result`, and `lesson.completed`. Provider generation currently finishes before these segments are emitted.

## Security and data handling

- Provider credentials stay in server environment variables and are excluded from the browser bundle.
- Audio and transcripts are handled in memory; this repository does not persist them.
- Request sizes, parameters, drawing actions, graph points, coordinates, text, and timing are bounded and validated.
- Visible board object IDs are treated as context hints and are validated before an update is applied.
- API responses use no-store headers, and the deployed API includes origin checks and best-effort per-instance rate limiting.
- The project has no accounts, profiles, database, or persistent collaboration layer.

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
