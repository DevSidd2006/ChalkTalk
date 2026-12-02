# Documentation guide

Start with the root [README](../README.md) to run ChalkTalk. For a review of what works today, read these in order:

1. [Implementation status](status/IMPLEMENTATION_STATUS.md) — verified features and unfinished work.
2. [Architecture](architecture/ARCHITECTURE.md) — main data flow and ownership of core modules.
3. [API contracts](architecture/API_CONTRACTS.md) — request and response formats.
4. [Testing](status/TESTING.md) and [known limitations](status/KNOWN_LIMITATIONS.md) — evidence and boundaries.
5. [Deployment](operations/DEPLOYMENT.md) — current Vercel target.

## Folders

| Folder | Contents |
| --- | --- |
| `architecture/` | Current contracts and design notes for the teacher, board, mathematics, science, and privacy |
| `status/` | Verified implementation state, tests, and limitations |
| `operations/` | Current deployment guidance |
| `planning/` | Original idea, prototype prompt, research, and earlier plans; these are historical context, not the current feature list |
| `audit/` | Earlier read-only audit snapshots; their test counts and observations reflect the code at that time |

Source code remains grouped by responsibility under `src/`. The `api/` directory stays at the root because Vercel uses it for serverless routes. `vite.config.ts` supplies matching local API routes during development.

## Follow one lesson through the code

1. `src/pages/LessonPage.tsx` builds the classroom and connects the board, chat, controls, and voice pipeline.
2. `src/voice/useVoicePipeline.ts` handles the student's input. `src/services/aiTutorService.ts` requests a lesson through `/api/respond`.
3. `api/respond.ts` is the deployed route; `src/server/geminiVoice.ts` contains provider and keyless fallback logic. The local Vite route is in `vite.config.ts`.
4. `src/engine/` and `src/simulations/` calculate model results. `src/contracts/` validates data exchanged between layers.
5. `src/scene/` manages board state, and `src/canvas/` renders the validated drawing actions.

Run `npm test`, `npm run typecheck`, and `npm run build` from the repository root to check the code. The root README contains the Docker instructions and optional key setup.
