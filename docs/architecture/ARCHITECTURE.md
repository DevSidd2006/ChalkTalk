# ChalkTalk — System & Technical Architecture

> **Scope:** Complete system and technical architecture for **ChalkTalk** — a multilingual (Hinglish, Hindi, Indian English), voice-first interactive STEM learning platform for Indian students in **Classes 4–12**.

---

## 1. System Architecture (High-Level)

ChalkTalk decouples **AI Language & Visual Planning** from **Deterministic STEM Computation**. Natural language understanding, speech transcription, and conceptual lesson planning run through stateless serverless endpoints, while all physics, math, chemistry, and scene-graph state transitions run deterministically on the client.

```mermaid
flowchart LR
    U["Student (Classes 4-12)"] -->|"Voice (Mic) or Typed Hinglish/Hindi/English"| UI["LessonPage SPA (React + TypeScript)"]

    subgraph Client["Client Runtime (Browser / Offline-Capable)"]
        UI --> VP["Voice Pipeline & Barge-In Controller"]
        VP -->|"Fallback if Offline / No Key"| LFB["Local Hinglish NLU + Web Speech TTS"]
        UI -->|"Validated StructuredAction"| ENG["Deterministic STEM Engines (Physics, Math, Chemistry)"]
        ENG -->|"State & Trajectory"| CBC["ChalkboardCanvas (Blue vs. Amber)"]
        UI -->|"Validated ChalkScriptSegments"| CS["SceneGraph + ChalkScriptSvgLayer"]
    end

    subgraph Edge["Vercel Stateless API (Mumbai: bom1)"]
        STT["POST /api/stt"]
        RSP["POST /api/respond"]
        TTS["POST /api/tts"]
        TOK["POST /api/live-token"]
    end

    subgraph Providers["External AI & Speech Providers"]
        GEM["Google Gemini (LLM, STT, TTS, Live)"]
        NIM["NVIDIA NIM (Nemotron LLM & Parakeet STT)"]
        SAR["Sarvam AI (Saaras Code-Mix STT)"]
        FISH["Fish Audio (Multilingual TTS)"]
    end

    VP -->|"Audio Blob (WebM/MP4)"| STT
    VP -->|"Transcript + Board Context"| RSP
    VP -->|"Reply Text"| TTS
    VP -.->|"Optional Ephemeral Token"| TOK

    STT --> GEM
    STT --> NIM
    STT --> SAR
    RSP --> GEM
    RSP --> NIM
    TTS --> FISH
    TTS --> GEM
```

---

## 2. Technical Architecture (Module & Layer Breakdown)

```mermaid
flowchart TB
    subgraph L1["1. Presentation & UI Layer (src/pages, src/components)"]
        LP["LandingPage.tsx"]
        LS["LessonPage.tsx"]
        VO["VoiceOrb.tsx (Idle/Listening/Processing/Updating/Asking)"]
        CV["ChatView.tsx & ChatMessage.tsx"]
        SC["SimulationCard.tsx & ConceptSimulationCard.tsx"]
        SB["SocraticBubble.tsx (4-Bucket Feedback)"]
    end

    subgraph L2["2. Voice & Playback Layer (src/voice, src/services)"]
        UVP["useVoicePipeline.ts (Mic, Barge-In, Typed Fallback)"]
        UGL["useGeminiLiveController.ts (Gemini Live WSS)"]
        LPC["lessonPlaybackController.ts (Audio/Visual Sync)"]
        TTS_S["ttsService.ts (Server Audio + speechSynthesis)"]
    end

    subgraph L3["3. Visual & Scene Layer (src/canvas, src/scene)"]
        CC["ChalkboardCanvas.tsx (2D Projectile & Interactive Sims)"]
        CSL["ChalkScriptSvgLayer.tsx & chalkScriptRuntime.ts"]
        SQ["segmentQueue.ts"]
        SG["sceneGraph.ts, segmentValidation.ts, visibleObjectIds.ts"]
        DL["DrawingLayer.tsx & svgSanitizer.ts"]
    end

    subgraph L4["4. Deterministic STEM Kernels (src/engine, mathematics, simulations, chemistry)"]
        PE["engine/projectile.ts & projectileEngine.ts"]
        RD["engine/reducer.ts (SimulationState & ConceptState)"]
        KIN["simulations/physics/kinematics.ts (Pendulum, Wave)"]
        OPT["simulations/physics/optics.ts (Reflection, Refraction)"]
        MTH["mathematics/graph.ts, expression.ts, computation.ts"]
        CHM["chemistry/equation.ts"]
    end

    subgraph L5["5. NLU, Curriculum & Contracts (src/contracts, src/nlu, src/teacher)"]
        CTR["contracts/chalktalk.ts, chalkScript.ts, lessonEvents.ts"]
        PRS["nlu/parser.ts (Schema, Bounds, <10-Word Guard)"]
        LFB2["nlu/localFallback.ts (Zero-Key Hinglish Parser)"]
        ORC["teacher/orchestrator.ts & curriculum.ts"]
        ADP["services/chalkScriptAdapter.ts"]
    end

    subgraph L6["6. Stateless Serverless API (api/, src/server)"]
        API_S["api/stt.ts"]
        API_R["api/respond.ts"]
        API_T["api/tts.ts"]
        API_L["api/live-token.ts"]
        API_N["api/nim.ts"]
        SRV["server/geminiVoice.ts, cors.ts, rateLimit.ts, requestValidation.ts"]
    end

    L1 --> L2
    L1 --> L3
    L2 --> L5
    L2 --> L6
    L5 --> L4
    L4 --> L3
    L6 --> L5
```

---

## 3. End-to-End Voice & Visual Request Sequence

```mermaid
sequenceDiagram
    actor Student
    participant UI as LessonPage + VoiceOrb
    participant Voice as useVoicePipeline
    participant STT as POST /api/stt
    participant Respond as POST /api/respond
    participant Engine as Reducer + STEM Engines
    participant Board as ChalkboardCanvas / ChalkScriptSvgLayer
    participant TTS as POST /api/tts

    Student->>UI: Tap VoiceOrb (triggers Barge-In if speaking)
    UI->>Voice: startListening()
    Voice->>Voice: Stop active audio / speechSynthesis
    Voice->>STT: Audio blob (audio/webm or audio/mp4)
    STT-->>Voice: Recognized Hinglish/Hindi/English transcript
    Voice->>UI: Render live transcript immediately

    Voice->>Respond: transcript + learningLevel + currentParams + boardObjectIds
    Respond->>Respond: Curriculum check + LLM (Gemini / NVIDIA) + Scene validation
    Respond-->>Voice: StructuredAction + explanation + chalkScriptSegments

    alt Simulation Command (Projectile / Concept)
        Voice->>Engine: APPLY_STRUCTURED_ACTION
        Engine-->>Board: Updated baselineRun (blue) / comparisonRun (amber) + deltas
    else Conceptual Lesson / Diagram
        Voice->>Board: Validate & queue ChalkScriptSegments into SceneGraph
        Board-->>Student: Progressive animated SVG diagram + labels
    end

    Voice->>TTS: Synthesize spoken explanation
    TTS-->>Voice: audioBase64 (or fallback to browser speechSynthesis)
    Voice-->>Student: Speak explanation + display accessible caption
```

---

## 4. Key Architectural Guarantees

1. **Deterministic Math & Physics Isolation:**
   - All projectile kinematics (`R`, `H`, `T`, trajectory points), quadratic plots, wave/pendulum motion, optics ray tracing, and chemical equation balancing are computed deterministically in TypeScript (`src/engine/`, `src/mathematics/`, `src/simulations/`, `src/chemistry/`), never by LLM guesswork.
2. **Strict Contract & Safety Guardrails:**
   - [src/nlu/parser.ts](file:///c:/Users/marat/ChalkTalk/src/nlu/parser.ts) enforces `speed_mps > 0`, `0 < angle_deg <= 90`, `gravity_mps2 > 0`, prevents simulation mutation when `ambiguity.is_ambiguous === true`, and caps `spoken_reply` cues under 10 words.
   - [src/scene/segmentValidation.ts](file:///c:/Users/marat/ChalkTalk/src/scene/segmentValidation.ts) and [src/canvas/svgSanitizer.ts](file:///c:/Users/marat/ChalkTalk/src/canvas/svgSanitizer.ts) validate all visual objects and strip unsafe SVG/script vectors before rendering.
3. **Multi-Provider Resilience & Zero-Key Fallback:**
   - Server routes automatically cascade across **Gemini**, **NVIDIA NIM**, **Sarvam AI**, and **Fish Audio**, and fall back to [src/nlu/localFallback.ts](file:///c:/Users/marat/ChalkTalk/src/nlu/localFallback.ts) + browser `speechSynthesis` when offline or unconfigured.
4. **Privacy, Latency & Deployment (`vercel.json`):**
   - Serverless functions are pinned to **Mumbai (`bom1`)** with `Cache-Control: no-store`, `Permissions-Policy: microphone=(self)`, per-IP rate limiting ([src/server/rateLimit.ts](file:///c:/Users/marat/ChalkTalk/src/server/rateLimit.ts)), and **zero database or log persistence** of student audio or transcripts.
