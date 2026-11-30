# ChalkTalk — Architecture Audit (ARCHITECTURE_AUDIT.md)

**Scope:** Read-only analysis of `C:/Users/Sid/ChalkTalk/ChalkTalk`. All execution paths traced from source code; no invented components. Mermaid diagrams reflect actual module boundaries and request flows observed in source.

---

## 1. Overall system architecture

```mermaid
flowchart TD
    subgraph Client[Browser / Vite dev server localhost]
        UI[UI layer: VoiceOrb, ChatPanel, LessonPage]
        VP[voice pipeline: useVoicePipeline]
        DC[DrawingController / TldrawDrawingLayer]
        ST[simulation state: useReducer simulationReducer]
        CC[ChalkboardCanvas + Tldraw canvas]
    end

    subgraph API[Vercel serverless functions /api]
        STT[POST /api/stt — Gemini transcription]
        RESP[POST /api/respond — LLM + TTS]
        TTS[POST /api/tts — TTS synthesis]
        LT[POST /api/live-token — ephemeral Gemini Live token]
    end

    subgraph Providers[Third-party AI providers]
        GEM[Google Gemini: gemini-2.5-flash STT / 3.8-flash LLM / 3.8-flash-tts TTS]
        SAR[Sarvam: Sarika chat + Bulbul TTS]
        FISH[Fish Audio: TTS]
        NVIDIA[NVIDIA NIM: Nemotron LLM + Parakeet ASR]
        BROWSER[Browser Web Speech API: speechSynthesis]
    end

    UI -->|mic audio / typed text| VP
    VP -->|POST audio blob| STT
    STT -->|transcript| GEM
    VP -->|POST transcript| RESP
    RESP -->|structured JSON + audio| GEM
    VP -->|POST text| TTS
    TTS -->|audio| GEM
    LT -->|mint ephemeral token| GEM
    VP -->|StructuredAction + drawingFrames| ST
    ST -->|baseline/comparison runs| CC
    VP -->|drawingFrames| DC
    DC -->|render shapes| CC
```

**Note:** `src/voice/useGeminiLiveController.ts` (WebSocket Gemini Live path) exists but is **orphaned** — not imported by the active `LessonPage`. `src/components/ChatPanel.tsx` and `src/canvas/DrawingLayer.tsx` are likewise superseded.

---

## 2. Backend architecture

```mermaid
flowchart TD
    subgraph Route[API routes]
        stt[api/stt.ts]
        resp[api/respond.ts]
        tts[api/tts.ts]
        lt[api/live-token.ts]
    end

    subgraph Shared[Shared server middleware]
        cors[src/server/cors.ts — applyApiHeaders: CORS, origin check, no-store]
    end

    subgraph ServerLogic[Server-side business logic]
        geminiVoice[src/server/geminiVoice.ts — transcribeAudioWithGemini, synthesizeSpeechWithGemini, generateTutorResponse]
        liveToken[src/server/liveToken.ts — mintLiveToken]
    end

    subgraph Services[Frontend services (browser or server)]
        aiTutor[src/services/aiTutorService.ts — LLM orchestration: Gemini / NVIDIA NIM / Sarvam / server /api/respond]
        ttsService[src/services/ttsService.ts — Fish → Sarvam → Gemini → browser speechSynthesis]
        localFallback[src/nlu/localFallback.ts — zero-key deterministic Hinglish NLU + Socratic]
        parser[src/nlu/parser.ts — parseStructuredAction validator + enforceShortReply]
    end

    stt --> cors
    resp --> cors
    tts --> cors
    lt --> cors

    stt -->|transcribeAudioWithGemini| geminiVoice
    resp -->|generateTutorResponse| geminiVoice
    tts -->|synthesizeSpeechWithGemini| geminiVoice
    lt -->|mintLiveToken| liveToken

    geminiVoice -.->|fetch| GEM[Google Gemini generativelanguage.googleapis.com/v1beta]
    aiTutor -.->|direct fetch| GEM
    aiTutor -.->|direct fetch| NVIDIA[integrate.api.nvidia.com]
    aiTutor -.->|direct fetch| SAR[api.sarvam.ai]
    aiTutor -.->|fallback POST| resp[/api/respond]
    ttsService -.->|direct fetch or /api/tts| GEM
    ttsService -.->|direct fetch| FISH[api.fishaudio.com]
    ttsService -.->|direct fetch| SAR
    ttsService -.->|speechSynthesis| BROWSER[Web Speech API]

    aiTutor -->|parse + validate| parser
    aiTutor -->|offline deterministic| localFallback
    geminiVoice -->|parse + validate| parser
    geminiVoice -->|offline deterministic| localFallback
```

---

## 3. Frontend component architecture

```mermaid
flowchart TD
    subgraph Page[LessonPage]
        VP[useVoicePipeline hook]
        ST[useReducer simulationReducer + INITIAL_SIMULATION_STATE]
    end

    subgraph Voice[Voice layer]
        Orb[VoiceOrb — mic state orb + tap-to-speak]
        Panel[ChatPanel — user/assistant bubbles, typed input]
    end

    subgraph Canvas[Canvas layer]
        CBC[ChalkboardCanvas — baseline/comparison trajectory + peak dot]
        TDL[TldrawDrawingLayer — programmatic tldraw shapes from drawingFrames]
    end

    subgraph Engine[Engine layer]
        PE[projectile.ts — calculateTrajectory, calculateDeltas, validateProjectileParams, formatRunSummary]
        RE[reducer.ts — simulationReducer — pure state transitions]
    end

    ST -->|dispatch APPLY_STRUCTURED_ACTION| RE
    ST -->|dispatch CREATE_SIMULATION / MODIFY_PARAMETER| RE
    RE -->|baselineRun, comparisonRun, deltas| CBC
    VP -->|onAction| ST
    VP -->|onDrawingFrames| TDL
    VP -->|onCaption / onSpokenReply| Panel
    VP -->|mic events| Orb
    CBC -->|concept prop| ST
    PE -->|trajectory points| CBC
```

---

## 4. AI request lifecycle (voice turn)

```mermaid
sequenceDiagram
    participant S as Student (mic)
    participant VP as useVoicePipeline
    participant STT as POST /api/stt
    participant RESP as POST /api/respond
    participant GEM as Gemini API
    participant TTS as POST /api/tts
    participant FE as Frontend (chat + canvas + state)

    S->>VP: speak command
    VP->>STT: POST audio blob (WebM)
    STT->>GEM: transcribe (gemini-2.5-flash / 3.8-flash)
    GEM-->>STT: transcript
    STT-->>VP: { transcript, model }
    VP->>FE: onTranscript (right-aligned bubble)
    VP->>RESP: POST { transcript, level, language, params, clarification, question }
    RESP->>GEM: generateContent (system prompt + transcript)
    GEM-->>RESP: raw JSON (StructuredAction + drawingFrames + spokenReply)
    RESP->>RESP: parseStructuredAction validate + enforceShortReply
    RESP->>TTS: POST { text } (fallback chain if needed)
    TTS->>GEM: synthesize audio
    GEM-->>TTS: audioBase64
    TTS-->>RESP: { audioBase64, audioMime }
    RESP-->>VP: { action, replyText, audioBase64, audioMime, source, model }
    VP->>FE: onAction (reducer: baseline/comparison/deltas/Socratic)
    VP->>FE: onDrawingFrames (tldraw shapes animate)
    VP->>FE: onCaption / onSpokenReply (left-aligned bubble)
    VP->>FE: playBase64Audio / speak (voice orb pulses)
    S->>VP: tap orb (barge-in) → stopTTS + stopCapture
```

---

## 5. Voice interaction pipeline

```mermaid
flowchart TD
    Start([Mic tap / startListening]) --> GUM[navigator.getUserMedia {echoCancellation, noiseSuppression, autoGainControl}]
    GUM --> MR[MediaRecorder: audio/webm;codecs=opus or audio/webm or audio/mp4]
    MR -->|ondataavailable| Chunks[collect audioChunks Blob[]]
    MR -->|onstop| STT1[POST /api/stt audio blob + language]
    STT1 -->|200| STT2[transcript]
    STT1 -->|fail| NIM[NVIDIA NIM Parakeet ASR fallback]
    NIM -->|success| STT2
    NIM -->|fail| Err1[Error: Speech recognition unavailable → typed input]
    STT2 --> VP[useVoicePipeline onTranscript + setMicState Processing]
    VP --> AI[getAITutorResponse: Gemini direct / server /api/respond / localFallback]
    AI --> Action[StructuredAction + drawingFrames + spokenReply]
    Action --> CAP[setMicState clarify→Asking / else Updating→Idle]
    Action --> TTS[playBase64Audio / speak via ttsService: Fish → Sarvam → Gemini → /api/tts → browser speechSynthesis]
    CAP --> IDLE([Mic Idle / Listening])
    IDLE -->|tap orb again| Stop[stopNarration + stopCapture → barge-in]
```

---

## 6. Animation and simulation rendering pipeline

```mermaid
flowchart TD
    Action[StructuredAction from LLM / localFallback] --> Reducer[simulationReducer: create_simulation / modify_parameter / clarify / answer_socratic / clearSession]
    Reducer --> Baseline[baselineRun: calculateTrajectory params]
    Reducer --> Comparison[comparisonRun + deltas: calculateDeltas vs baseline]
    Reducer --> Caption[caption: grade-adapted summary or spoken_reply]
    Baseline --> CBC[ChalkboardCanvas renders baselineRun (muted blue trajectory)]
    Comparison --> CBC2[CBC renders comparisonRun (amber trajectory) + peak dot + drop-line]
    Caption --> Panel[ChatPanel left-aligned bubble + narration bar]
    Action -->|drawingFrames| TDL[TldrawDrawingLayer: drawArrow/drawText/drawCircle/drawRect/highlight/clear animate frame-by-frame]
    TDL --> CBC3[canvas overlay annotations while tutor speaks]
    Level[learningLevel 4_7 vs 8_12] -->|qualitative badges vs numeric R/H/T| CBC
    Level -->|qualitative vs numeric spoken_reply| Panel
```

---

## 7. State management and event flow

State is held in React `useReducer(simulationReducer, INITIAL_SIMULATION_STATE)` inside `LessonPage`. Actions:

- `CLEAR_SESSION` — resets run/deltas/clarification, preserves level + language.
- `SET_LEARNING_LEVEL` / `SET_LANGUAGE` — adapts active Socratic question.
- `SET_TRANSCRIPT` / `SET_CAPTION` / `SET_ERROR`.
- `CLEAR_CLARIFICATION`.
- `CREATE_SIMULATION` — validates + `calculateTrajectory` baseline, clears comparison.
- `MODIFY_PARAMETER` — applies delta, validates, computes comparison + deltas, sets `socraticStage: awaiting_answer`.
- `APPLY_STRUCTURED_ACTION` — dispatches to `create_simulation` / `modify_parameter` / `clarify` / `answer_socratic` / `unsupported`.

No external state library (Redux/Zustand), no persistence (no localStorage), no URL routing state. State resets on page reload.

---

## 8. Deployment architecture

- Dev: `npm run dev` → Vite on `localhost:5173`; `/api/*` routes handled by Vite dev middleware (per prior channel work, dev-only middleware serves `POST /api/live-token` from `.env`).
- Production target: Vercel serverless functions under `api/` (`vercel.json`: `regions: ["bom1"]`, `maxDuration: 30`, SPA rewrite `/((?!api/).*)` → `/index.html`, API cache `no-store`).
- Env: `GEMINI_API_KEY` (required) + optional `SARVAM_API_KEY` set in Vercel project env vars; `.env` is gitignored.
- No CI/CD config, no Dockerfile, no database, no CDN, no auth layer present in repo.