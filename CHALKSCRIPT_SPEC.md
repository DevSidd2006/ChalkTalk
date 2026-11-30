# ChalkScript v1.0

ChalkScript is a JSON-only, declarative lesson protocol. It has lesson, scene, segment, turn and base-revision identifiers. Actions are discriminated by `type` and never contain executable code.

Supported families include object lifecycle and transforms, path/text/equation/graph drawing, camera and board operations, bounded animation sequence/parallel/wait, interaction events, simulation events, and tutor narration/questions.

Use `validateChalkScript` before applying a lesson. IDs, subjects, grades, required action fields, timing, and primitive kinds are checked. Runtime execution is performed by `ChalkScriptPlayer`; host-owned concerns such as speech, simulation and camera are emitted as events.

The active `/api/respond` migration currently transports validated `ChalkScriptSegment[]` alongside backward-compatible drawing frames rather than the full `ChalkScriptLesson` envelope. Native segment actions are capped and validated through `validateChalkScriptAction`, then the active client normalizer applies the same guard before rendering. Full lesson-envelope identity/revision metadata and incremental generation while the model is still running remain future work.
