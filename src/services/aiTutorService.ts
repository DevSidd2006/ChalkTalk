/**
 * ChalkTalk — FeynmanAI-inspired AI Tutor Service
 *
 * Orchestrates: STT → LLM → (StructuredAction + DrawingActions + SpokenReply) → TTS
 *
 * The LLM is prompted to act like a physics tutor drawing on a chalkboard.
 * It returns:
 *   1. StructuredAction — for the deterministic physics engine (validated by parser.ts)
 *   2. DrawingAction[] — real-time chalkboard annotations (arrows, labels, circles)
 *   3. spoken_reply — short <10-word Hinglish/Hindi/English response
 *   4. socratic — optional Socratic question for conceptual check
 *
 * The client plays TTS while the DrawingLayer executes drawing actions frame-by-frame,
 * so the diagram appears while the tutor speaks — exactly like FeynmanAI.
 */

import type {
  LearningLevel,
  LanguagePreference,
  StructuredAction,
  ProjectileParams,
} from '../contracts/chalktalk';
import type { DrawingFrame } from '../canvas/DrawingTypes';
import { parseStructuredAction } from '../nlu/parser';
import { runLocalFallback } from '../nlu/localFallback';
import { enforceShortReply } from '../nlu/parser';

export interface AITutorInput {
  transcript: string;
  learningLevel: LearningLevel;
  language: LanguagePreference;
  currentParams: ProjectileParams | null;
  pendingClarification: any | null;
  activeQuestion: string | null;
  currentConcept?: string | null;
}

export interface AITutorResult {
  action: StructuredAction;
  drawingFrames: DrawingFrame[];
  spokenReply: string;
  audioBase64?: string;
  audioMime?: string;
  source: 'llm' | 'local_fallback';
}

/**
 * System prompt that teaches the LLM to generate drawing actions + structured actions.
 * The model outputs JSON with: action, drawingFrames, spokenReply, socratic.
 */
function buildSystemPrompt(
  learningLevel: LearningLevel,
  language: LanguagePreference,
  currentParams: ProjectileParams | null,
  pendingClarification: any | null,
  activeQuestion: string | null
): string {
  const levelLabel =
    learningLevel === '4_7' ? 'classes 4–7 (qualitative)' : 'classes 8–12 (quantitative)';
  const langLabel =
    language === 'en' ? 'English' : language === 'hi' ? 'Hindi' : 'Hinglish';

  return `You are ChalkTalk, a voice-first physics tutor for Indian students in ${levelLabel}.
You teach projectile motion on a live chalkboard canvas while speaking.

STUDENT CONTEXT:
- Learning level: ${levelLabel}
- Language: ${langLabel}
- Current parameters: ${JSON.stringify(currentParams ?? null)}
- Pending clarification: ${JSON.stringify(pendingClarification ?? null)}
- Active Socratic question: ${activeQuestion ?? 'none'}

YOUR TASK:
1. Understand the student's Hinglish/Hindi/English voice input.
2. Return a StructuredAction (physics engine command) — create_simulation, modify_parameter, clarify, answer_socratic, or unsupported.
3. Return DrawingAction[] — chalkboard annotations to draw while explaining:
   - drawArrow: from (x,y) to (x2,y2) with optional label
   - drawText: text at (x,y) with fontSize
   - drawCircle: at (x,y) with radius
   - highlight: rectangle at (x,y) with width/height
   - clear: clear all drawings
   Coordinates are 0-1000 normalized canvas space.
4. Return spoken_reply: strictly under 10 words, in ${langLabel}.
5. If the student's answer needs Socratic evaluation, return socratic bucket + feedback + next_question.

CRITICAL: You MUST return valid JSON only. No markdown code fences, no extra text before or after JSON.

RESPONSE FORMAT (valid JSON only):
{
  "action": {
    "action_type": "create_simulation",
    "concept": "projectile_motion",
    "learning_level": "8_12",
    "parameters": { "speed_mps": 20, "angle_deg": 45, "gravity_mps2": 9.8 },
    "delta": null,
    "ambiguity": { "is_ambiguous": false, "field": null, "candidates": [], "question": null },
    "socratic": null,
    "spoken_reply": "45 degrees par launch kiya. Range 40.8 metres hai."
  },
  "drawingFrames": [
    {
      "actions": [
        { "type": "clear" },
        { "type": "drawText", "x": 150, "y": 80, "text": "Projectile Motion", "color": "white", "fontSize": 24 },
        { "type": "drawArrow", "x": 100, "y": 850, "x2": 400, "y2": 150, "label": "Initial velocity", "color": "white" },
        { "type": "drawCircle", "x": 250, "y": 200, "radius": 30, "color": "white" }
      ],
      "spokenPart": "45 degrees par launch kiya",
      "delayMs": 800
    }
  ],
  "spokenReply": "45 degrees par launch kiya. Range 40.8 metres hai.",
  "socratic": null
}

RULES:
- Never invent a missing number. If a number is missing, use action_type: "clarify" with a short question.
- spoken_reply must be under 10 words.
- Drawing actions should explain the concept visually (e.g., draw gravity vector, mark peak, label range).
- Use color "white" for all drawings and text (white is most visible on dark chalkboard).
- For "gravity half", draw arrow pointing down, label "g=9.8 → g=4.9", highlight peak area.
- For launch, draw trajectory arc, label initial velocity, mark landing point.

RESPONSE FORMAT (valid JSON only):
{
  "action": { ... StructuredAction ... },
  "drawingFrames": [
    { "actions": [ { "type": "drawText", "x": 100, "y": 100, "text": "Initial velocity", "color": "white" } ], "spokenPart": "Initial velocity", "delayMs": 500 }
  ],
  "spokenReply": "45 degrees par launch kiya. Range 40.8 metres hai.",
  "socratic": { "bucket": "causal_mechanism", "feedback": "Bilkul sahi!", "next_question": null, "is_resolved": true }
}

If uncertain, return action_type: "clarify" with a short Hinglish question.`;
}

/**
 * Calls the LLM (Gemini via Vercel AI SDK pattern or direct fetch) to get
 * structured action + drawing frames + spoken reply.
 * Falls back to local deterministic NLU if no API key or on error.
 */
export async function getAITutorResponse(
  input: AITutorInput,
  apiKey?: string
): Promise<AITutorResult> {
  const {
    transcript,
    learningLevel,
    language,
    currentParams,
    pendingClarification,
    activeQuestion,
  } = input;

  // Always use the server /api/respond endpoint from the browser so keys stay server-side
  // and CORS / fallback (gemini-3.8-flash -> gemini-2.5-flash + TTS) are handled reliably.
  if (typeof window !== 'undefined') {
    try {
      const resp = await fetch('/api/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(45_000),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          action: StructuredAction;
          replyText?: string;
          audioBase64?: string | null;
          audioMime?: string | null;
          source?: 'nvidia' | 'gemini' | 'local_fallback';
          drawingFrames?: DrawingFrame[];
        };
        const action = data.action;
        return {
          action,
          drawingFrames: data.drawingFrames?.length ? data.drawingFrames : generateFallbackDrawingFrames(action),
          spokenReply: data.replyText?.trim() || action.spoken_reply,
          audioBase64: data.audioBase64 ?? undefined,
          audioMime: data.audioMime ?? undefined,
          source: data.source === 'gemini' || data.source === 'nvidia' ? 'llm' : 'local_fallback',
        };
      }
    } catch (error) {
      console.error('AI tutor /api/respond error:', error);
    }
    const action = runLocalFallback({
      transcript,
      learningLevel,
      language,
      currentParams,
      pendingClarification,
      activeQuestion,
    });
    return {
      action,
      drawingFrames: generateFallbackDrawingFrames(action),
      spokenReply: action.spoken_reply,
      audioBase64: undefined,
      audioMime: undefined,
      source: 'local_fallback',
    };
  }

  const envObj = typeof process !== 'undefined' ? process.env : undefined;
  const nvidiaKey = (envObj?.NVIDIA_NIM_API_KEY ?? '') as string;
  const geminiKey = (apiKey ?? envObj?.GEMINI_API_KEY ?? '') as string;
  const sarvamKey = (envObj?.SARVAM_API_KEY ?? '') as string;

  // If no LLM key available, use deterministic local fallback
  if (!nvidiaKey && !geminiKey && !sarvamKey) {
    const action = runLocalFallback({
      transcript,
      learningLevel,
      language,
      currentParams,
      pendingClarification,
      activeQuestion,
    });
    return {
      action,
      drawingFrames: generateFallbackDrawingFrames(action),
      spokenReply: action.spoken_reply,
      audioBase64: undefined,
      audioMime: undefined,
      source: 'local_fallback',
    };
  }

  try {
    // Prefer NVIDIA NIM (Nemotron-3.5-Lightning) for structured generation
    if (nvidiaKey) {
      try {
        console.log('Trying NVIDIA NIM lightning-30b...');
        return await callNvidiaNimTutor(
          input,
          'nvidia/nemotron-3.5-lightning-30b-a3b'
        );
      } catch (lightningErr: any) {
        console.warn('NVIDIA NIM lightning failed:', lightningErr?.message ?? lightningErr);
        try {
          console.log('Trying NVIDIA NIM ultra-550b fallback...');
          return await callNvidiaNimTutor(
            input,
            'nvidia/nemotron-3-ultra-550b-a55b'
          );
        } catch (ultraErr: any) {
          console.warn('NVIDIA NIM ultra also failed:', ultraErr?.message ?? ultraErr);
        }
      }
    }

    // Prefer Gemini (direct API) for structured generation
    if (geminiKey) {
      try {
        console.log('Trying Gemini...');
        return await callGeminiTutor(geminiKey, input);
      } catch (geminiErr: any) {
        console.warn('Gemini failed:', geminiErr?.message ?? geminiErr);
      }
    }

    // Fall back to Sarvam Sarika chat
    if (sarvamKey) {
      try {
        console.log('Trying Sarvam Sarika...');
        return await callSarvamTutor(sarvamKey, input);
      } catch (sarvamErr: any) {
        console.warn('Sarvam failed:', sarvamErr?.message ?? sarvamErr);
      }
    }
  } catch (error: any) {
    console.error('AI tutor LLM error:', error?.message ?? error);
  }

  // Final fallback: deterministic local
  console.log('Using local fallback NLU');
  const action = runLocalFallback({
    transcript,
    learningLevel,
    language,
    currentParams,
    pendingClarification,
    activeQuestion,
  });
  return {
    action,
    drawingFrames: generateFallbackDrawingFrames(action),
    spokenReply: action.spoken_reply,
    audioBase64: undefined,
    audioMime: undefined,
    source: 'local_fallback',
  };
}

async function callGeminiTutor(
  apiKey: string,
  input: AITutorInput
): Promise<AITutorResult> {
  const { transcript, learningLevel, language, currentParams, pendingClarification, activeQuestion } = input;

  const systemPrompt = buildSystemPrompt(
    learningLevel,
    language,
    currentParams,
    pendingClarification,
    activeQuestion
  );

  const response = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: transcript }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 800,
        },
      }),
      signal: AbortSignal.timeout(15_000),
    }
  );

  if (!response.ok) {
    throw new Error(`Gemini returned ${response.status}`);
  }

  const data = await response.json();
  const rawText =
    data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';

  return parseLLMResponse(rawText, learningLevel);
}

async function callNvidiaNimTutor(
  input: AITutorInput,
  model: string = 'nvidia/nemotron-3.5-lightning-30b-a3b'
): Promise<AITutorResult> {
  const { transcript, learningLevel, language, currentParams, pendingClarification, activeQuestion } = input;

  const systemPrompt = buildSystemPrompt(
    learningLevel,
    language,
    currentParams,
    pendingClarification,
    activeQuestion
  );

  const response = await fetch('/api/nim', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: transcript },
      ],
      temperature: 0.3,
      top_p: 0.95,
      max_tokens: 16384,
      stream: false,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`NVIDIA NIM ${model} returned ${response.status}: ${detail.slice(0, 300)}`);
  }

  const data = await response.json();
  const rawText = data.choices?.[0]?.message?.content ?? '';

  return parseLLMResponse(rawText, learningLevel);
}

async function callSarvamTutor(
  apiKey: string,
  input: AITutorInput
): Promise<AITutorResult> {
  const { transcript, learningLevel, language, currentParams, pendingClarification, activeQuestion } = input;

  const systemPrompt = buildSystemPrompt(
    learningLevel,
    language,
    currentParams,
    pendingClarification,
    activeQuestion
  );

  const response = await fetch('https://api.sarvam.ai/chat/completions', {
    method: 'POST',
    headers: {
      'API-Subscription-Key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'sarika:v1',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: transcript },
      ],
      temperature: 0.3,
      max_tokens: 800,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`Sarika returned ${response.status}`);
  }

  const data = await response.json();
  const rawText = data.choices?.[0]?.message?.content ?? '';

  return parseLLMResponse(rawText, learningLevel);
}

export async function callNvidiaNimStt(
  apiKey: string,
  audioBlob: Blob
): Promise<string | null> {
  // NVIDIA NIM ASR — OpenAI-compatible /v1/audio/transcriptions endpoint
  const form = new FormData();
  form.append('file', audioBlob, 'audio.webm');
  form.append('model', 'nvidia/parakeet-ctc-1.1b-asr');
  form.append('response_format', 'json');
  form.append('language', 'en');

  const response = await fetch('https://integrate.api.nvidia.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`NVIDIA NIM STT returned ${response.status}: ${detail.slice(0, 200)}`);
  }

  const data = await response.json();
  return data.text ?? null;
}

/**
 * Parses LLM output into AITutorResult.
 * Validates the StructuredAction via parser.ts.
 */
function parseLLMResponse(
  rawText: string,
  learningLevel: LearningLevel
): AITutorResult {
  // Strip code fences
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // If LLM doesn't return valid JSON, fall back to local
    const action = parseStructuredAction(
      { action_type: 'clarify', learning_level: learningLevel, spoken_reply: 'Samajh nahi aaya, phir se boliye.' },
      learningLevel
    );
    return {
      action,
      drawingFrames: [
        { actions: [{ type: 'clear' }], spokenPart: '', delayMs: 0 },
      ],
      spokenReply: action.spoken_reply,
      source: 'local_fallback',
    };
  }

  const action = parseStructuredAction(parsed.action ?? parsed, learningLevel);

  let drawingFrames: DrawingFrame[] = (parsed.drawingFrames ?? []).map(
    (f: any) => ({
      actions: (f.actions ?? []).map((a: any) => ({
        type: a.type,
        id: a.id,
        x: a.x,
        y: a.y,
        x2: a.x2,
        y2: a.y2,
        radius: a.radius,
        width: a.width,
        height: a.height,
        text: a.text,
        color: a.color,
        widthPx: a.widthPx,
        fontSize: a.fontSize,
        duration: a.duration,
      })),
      spokenPart: f.spokenPart ?? '',
      delayMs: f.delayMs ?? 800,
    })
  );

  // Ensure at least one frame exists; generate fallback from action if LLM didn't provide drawings
  if (drawingFrames.length === 0) {
    drawingFrames = generateFallbackDrawingFrames(action);
  }

  return {
    action,
    drawingFrames,
    spokenReply: enforceShortReply(
      parsed.spokenReply ?? action.spoken_reply,
      'Theek hai, aage badhte hain.'
    ),
    source: 'llm',
  };
}

/**
 * Generates sensible fallback drawing actions when using local NLU (no API key).
 */
function generateFallbackDrawingFrames(action: any): DrawingFrame[] {
  const frames: DrawingFrame[] = [];

  if (action.action_type === 'create_simulation') {
    frames.push({
      actions: [
        { type: 'clear' },
        {
          type: 'drawText',
          x: 150,
          y: 80,
          text: 'Launch simulation',
          color: 'white',
          fontSize: 24,
        },
        {
          type: 'drawCircle',
          x: 100,
          y: 850,
          radius: 12,
          color: 'white',
        },
        {
          type: 'drawArrow',
          x: 100,
          y: 850,
          x2: 350,
          y2: 400,
          label: 'Initial velocity',
          color: 'white',
          widthPx: 3,
        },
      ],
      spokenPart: action.spoken_reply,
      delayMs: 800,
    });
  } else if (action.action_type === 'modify_parameter') {
    frames.push({
      actions: [
        { type: 'clear' },
        {
          type: 'drawText',
          x: 150,
          y: 80,
          text: `Modified: ${action.delta?.param}`,
          color: 'white',
          fontSize: 20,
        },
        {
          type: 'drawArrow',
          x: 500,
          y: 100,
          x2: 500,
          y2: 400,
          label: 'Parameter change',
          color: 'white',
          widthPx: 3,
        },
      ],
      spokenPart: action.spoken_reply,
      delayMs: 800,
    });
  } else if (action.action_type === 'clarify') {
    frames.push({
      actions: [
        { type: 'clear' },
        {
          type: 'drawText',
          x: 150,
          y: 80,
          text: action.spoken_reply,
          color: 'white',
          fontSize: 20,
        },
      ],
      spokenPart: action.spoken_reply,
      delayMs: 600,
    });
  } else if (action.action_type === 'answer_socratic') {
    frames.push({
      actions: [
        { type: 'clear' },
        {
          type: 'drawText',
          x: 150,
          y: 80,
          text: action.spoken_reply,
          color: 'white',
          fontSize: 20,
        },
      ],
      spokenPart: action.spoken_reply,
      delayMs: 800,
    });
  } else if (action.action_type === 'unsupported') {
    frames.push({
      actions: [
        { type: 'clear' },
        {
          type: 'drawText',
          x: 150,
          y: 80,
          text: action.spoken_reply,
          color: 'white',
          fontSize: 20,
        },
      ],
      spokenPart: action.spoken_reply,
      delayMs: 600,
    });
  } else {
    frames.push({
      actions: [{ type: 'clear' }],
      spokenPart: '',
      delayMs: 0,
    });
  }

  return frames;
}
