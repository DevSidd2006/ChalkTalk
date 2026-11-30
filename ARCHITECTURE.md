# Architecture

The active flow is:

`voice/text -> STT -> tutor provider -> validated StructuredAction + drawing frames -> deterministic reducer + DrawingLayer -> TTS`

The generative-board migration adds a parallel renderer-independent path:

`validated ChalkScript -> SceneGraph -> ChalkScriptPlayer or ChalkScriptSvgLayer -> renderer`

`src/contracts/chalkScript.ts` is the shared protocol contract. `src/scene/sceneGraph.ts` owns stable object identity, revisions, snapshots, undo and redo. `src/canvas/chalkScriptRuntime.ts` adapts validated actions to the public tldraw editor surface, while `src/canvas/ChalkScriptSvgLayer.tsx` is the active LessonPage renderer. `src/services/chalkScriptAdapter.ts` keeps legacy DrawingFrame responses compatible during migration.

Deterministic calculations remain outside the model. The projectile engine is the reference ConceptEngine and is still used by the existing reducer.
