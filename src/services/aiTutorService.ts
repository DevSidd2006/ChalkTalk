/**
 * ChalkTalk — FeynmanAI-inspired AI Tutor Service
 *
 * Orchestrates: STT → LLM → (StructuredAction + DrawingActions + SpokenReply) → TTS
 *
 * The LLM is prompted to act like a Science and Mathematics teacher drawing on a chalkboard.
 * It returns:
 *   1. StructuredAction — for the deterministic physics engine (validated by parser.ts)
 *   2. DrawingAction[] — real-time chalkboard annotations (arrows, labels, circles)
 *   3. spoken_reply — concise command/segment cue; teaching explanations may be longer and bounded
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
  PendingClarification,
} from '../contracts/chalktalk.js';
import type { DrawingFrame, LessonVisualSegment } from '../canvas/DrawingTypes.js';
import type { ChalkScriptSegment } from '../contracts/chalkScript.js';
import { sanitizeDrawingFrames } from '../canvas/drawingValidation.js';
import { normalizeDrawingPayload } from './chalkScriptAdapter.js';
import { parseStructuredAction } from '../nlu/parser.js';
import { enforceShortReply } from '../nlu/parser.js';
import { PROVIDER_MODELS } from '../config/providers.js';
import { LessonEventSseParser } from '../server/streaming/lessonEventStream.js';
import { freeFallEngine, uniformMotionEngine, waveEngine } from '../simulations/physics/kinematics.js';
import { evaluateExpression, plotExpressionSeries } from '../mathematics/expression.js';
import { integrateExpression } from '../mathematics/computation.js';

export interface AITutorInput {
  transcript: string;
  learningLevel: LearningLevel;
  language: LanguagePreference;
  currentParams: ProjectileParams | null;
  pendingClarification: PendingClarification | null;
  activeQuestion: string | null;
  currentConcept?: string | null;
  boardObjectIds?: string[];
  signal?: AbortSignal;
  /** Receives validated SSE segments before the final lesson event arrives. */
  onSegment?: (segment: LessonVisualSegment) => void;
}

export interface AITutorResult {
  action: StructuredAction;
  drawingFrames: DrawingFrame[];
  chalkScriptSegments?: ChalkScriptSegment[];
  spokenReply: string;
  audioBase64?: string;
  audioMime?: string;
  source: 'llm' | 'local_fallback';
  visualsPreplayed?: boolean;
}

async function runLocalFallbackFor(input: AITutorInput): Promise<StructuredAction> {
  const { runLocalFallback } = await import('../nlu/localFallback.js');
  return runLocalFallback({
    transcript: input.transcript,
    learningLevel: input.learningLevel,
    language: input.language,
    currentParams: input.currentParams,
    pendingClarification: input.pendingClarification,
    activeQuestion: input.activeQuestion,
    currentConcept: input.currentConcept,
  });
}

/** Keep quick commands concise without imposing the old ten-word cap on teaching. */
function boundedTeachingReply(reply: unknown, fallback: string, maxWords = 120): string {
  const cleaned = typeof reply === 'string' ? reply.replace(/\s+/g, ' ').trim() : '';
  if (!cleaned) return fallback;
  return cleaned.split(' ').slice(0, maxWords).join(' ').replace(/[;,:-]+$/, '');
}

/** Consume the opt-in event transport and reconstruct the same result shape as JSON. */
export async function getAITutorStreamResponse(input: AITutorInput): Promise<AITutorResult> {
  const { signal, onSegment, ...request } = input;
  const response = await fetch('/api/respond?stream=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ ...request, stream: true }),
    signal: signal ?? AbortSignal.timeout(45_000),
  });
  if (!response.ok || !response.body) throw new Error(`Streaming tutor request failed: ${response.status}`);

  if (!response.headers.get('content-type')?.toLowerCase().includes('text/event-stream')) {
    const data = await response.json() as {
      action?: StructuredAction;
      replyText?: string;
      audioBase64?: string | null;
      audioMime?: string | null;
      source?: 'nvidia' | 'gemini' | 'local_fallback';
      drawingFrames?: DrawingFrame[];
      chalkScriptSegments?: unknown;
    };
    if (!data.action) throw new Error('Tutor JSON response omitted action');
    const drawingFrames = data.drawingFrames?.length ? data.drawingFrames : generateFallbackDrawingFrames(data.action, input.language);
    const canonical = normalizeDrawingPayload(data.chalkScriptSegments);
    return {
      action: data.action,
      drawingFrames,
      chalkScriptSegments: canonical.length ? canonical : normalizeDrawingPayload(drawingFrames),
      spokenReply: typeof data.replyText === 'string' && data.replyText.trim() ? data.replyText.trim() : data.action.spoken_reply,
      audioBase64: data.audioBase64 ?? undefined,
      audioMime: data.audioMime ?? undefined,
      source: data.source === 'gemini' || data.source === 'nvidia' ? 'llm' : 'local_fallback',
    };
  }

  const parser = new LessonEventSseParser();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const segments: ChalkScriptSegment[] = [];
  let narration = '';
  let completed: Record<string, unknown> | null = null;
  try {
    while (true) {
      const next = await reader.read();
      const result = parser.pushChunk(decoder.decode(next.value ?? new Uint8Array(), { stream: !next.done }));
      for (const event of result.events) {
        if (event.type === 'fatal.error') throw new Error('Streaming tutor returned a fatal error');
        if (event.type === 'segment.ready') {
          const segment = (event.payload as { segment?: unknown })?.segment;
          if (segment && typeof segment === 'object') {
            const actions = (segment as { actions?: unknown }).actions;
            const isNative = Array.isArray(actions) && actions.length > 0 && actions.every((action) =>
              action && typeof action === 'object' && typeof (action as { type?: unknown }).type === 'string' && (action as { type: string }).type.includes('.'),
            );
            const safeFrames = isNative ? [] : sanitizeDrawingFrames([segment]);
            const safe = normalizeDrawingPayload(isNative ? [segment] : safeFrames)[0];
            if (safe) {
              segments.push(safe);
              onSegment?.(safe);
            }
          }
        } else if (event.type === 'narration.ready') {
          const text = (event.payload as { text?: unknown })?.text;
          if (typeof text === 'string') narration = text;
        } else if (event.type === 'lesson.completed' && event.payload && typeof event.payload === 'object') {
          completed = event.payload as Record<string, unknown>;
        }
      }
      if (next.done) break;
    }
  } finally {
    reader.releaseLock();
  }
  if (!completed) throw new Error('Streaming tutor ended without lesson.completed');
  const action = completed.action as StructuredAction | undefined;
  if (!action) throw new Error('Streaming tutor omitted action');
  const drawingFrames = Array.isArray(completed.drawingFrames) && completed.drawingFrames.length
    ? completed.drawingFrames as DrawingFrame[]
    : generateFallbackDrawingFrames(action, input.language);
  const completedSegments = normalizeDrawingPayload(completed.chalkScriptSegments);
  const chalkScriptSegments = completedSegments.length ? completedSegments : segments;
  return {
    action,
    drawingFrames,
    chalkScriptSegments: chalkScriptSegments.length ? chalkScriptSegments : normalizeDrawingPayload(drawingFrames),
    spokenReply: typeof completed.replyText === 'string' ? completed.replyText : narration || action.spoken_reply,
    audioBase64: typeof completed.audioBase64 === 'string' ? completed.audioBase64 : undefined,
    audioMime: typeof completed.audioMime === 'string' ? completed.audioMime : undefined,
    source: completed.source === 'gemini' || completed.source === 'nvidia' ? 'llm' : 'local_fallback',
    visualsPreplayed: segments.length > 0,
  };
}

/**
 * System prompt that teaches the LLM to generate drawing actions + structured actions.
 * The model outputs JSON with: action, drawingFrames, spokenReply, socratic.
 */
function buildSystemPrompt(
  learningLevel: LearningLevel,
  language: LanguagePreference,
  currentParams: ProjectileParams | null,
  pendingClarification: PendingClarification | null,
  activeQuestion: string | null,
  boardObjectIds: string[] = []
): string {
  const levelLabel =
    learningLevel === '4_7' ? 'classes 4–7 (qualitative)' : 'classes 8–12 (quantitative)';
  const langLabel =
    language === 'en' ? 'English' : language === 'hi' ? 'Hindi' : 'Hinglish';

  return `You are ChalkTalk, a voice-first Science and Mathematics tutor for Indian students in ${levelLabel}.
You teach the student's current concept on a live chalkboard canvas while speaking. Use deterministic engines for numerical results and qualitative diagrams when no validated model exists.

STUDENT CONTEXT:
- Learning level: ${levelLabel}
- Language: ${langLabel}
- Current parameters: ${JSON.stringify(currentParams ?? null)}
- Pending clarification: ${JSON.stringify(pendingClarification ?? null)}
- Active Socratic question: ${activeQuestion ?? 'none'}
- Visible board object IDs: ${JSON.stringify(boardObjectIds.slice(0, 100))}

YOUR TASK:
Treat every Science and Mathematics topic as in scope. Use a registered deterministic engine for numerical results when available; otherwise generate a qualitative explanation from validated primitives and state assumptions. Do not reduce non-projectile topics to an unsupported refusal.
1. Understand the student's Hinglish/Hindi/English voice input.
2. Return a StructuredAction — use create_simulation/modify_parameter only for projectile motion; use create_concept_simulation/modify_concept_parameter for a registered deterministic model; otherwise use clarify, answer_socratic, or unsupported.
3. Return DrawingAction[] — chalkboard annotations to draw while explaining:
   - drawArrow: from (x,y) to (x2,y2) with optional label
   - drawText: text at (x,y) with fontSize
   - drawCircle: at (x,y) with radius
   - highlight: rectangle at (x,y) with width/height
   - clear: clear all drawings
   Coordinates are 0-1000 normalized canvas space.
4. Return spoken_reply as a concise segment cue in ${langLabel}; put longer teaching text in explanation. Teaching explanations may be multi-sentence and are not subject to the quick-command word cap.
5. If the student's answer needs Socratic evaluation, return socratic bucket + feedback + next_question.
6. For a follow-up about an existing object, return bounded board_actions such as object.highlight or object.update using only visible board IDs; never invent an object ID.

CRITICAL: You MUST return valid JSON only. No markdown code fences, no extra text before or after JSON.

RESPONSE FORMAT (valid JSON only):
{
  "action": {
  "action_type": "create_simulation | modify_parameter | create_concept_simulation | modify_concept_parameter | clarify | answer_socratic | unsupported",
    "concept": "projectile_motion",
    "learning_level": "8_12",
    "parameters": { "speed_mps": 20, "angle_deg": 45, "gravity_mps2": 9.8 },
    "delta": null,
  "concept_parameters": null,
  "concept_delta": null,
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
- spoken_reply must be under 10 words for a short cue; use explanation for complete teaching narration.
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
  // Always use the server /api/respond endpoint from the browser so keys stay server-side
  // and CORS / fallback (gemini-3.8-flash -> gemini-2.5-flash + TTS) are handled reliably.
  if (typeof window !== 'undefined') {
    try {
      return await getAITutorStreamResponse(input);
    } catch (streamError) {
      if (input.signal?.aborted) throw streamError;
      console.warn('AI tutor streaming endpoint unavailable; using JSON fallback:', streamError);
    }
    try {
      const resp = await fetch('/api/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        signal: input.signal ?? AbortSignal.timeout(45_000),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          action: StructuredAction;
          replyText?: string;
          audioBase64?: string | null;
          audioMime?: string | null;
          source?: 'nvidia' | 'gemini' | 'local_fallback';
          drawingFrames?: DrawingFrame[];
          chalkScriptSegments?: unknown;
        };
        const action = data.action;
        const drawingFrames = data.drawingFrames?.length ? data.drawingFrames : generateFallbackDrawingFrames(action);
        const chalkScriptSegments = normalizeDrawingPayload(data.chalkScriptSegments);
        return {
          action,
          drawingFrames,
          chalkScriptSegments: chalkScriptSegments.length ? chalkScriptSegments : normalizeDrawingPayload(drawingFrames),
          spokenReply: data.replyText?.trim() || action.spoken_reply,
          audioBase64: data.audioBase64 ?? undefined,
          audioMime: data.audioMime ?? undefined,
          source: data.source === 'gemini' || data.source === 'nvidia' ? 'llm' : 'local_fallback',
        };
      }
    } catch (error) {
      console.error('AI tutor /api/respond error:', error);
    }
    const action = await runLocalFallbackFor(input);
    const drawingFrames = generateFallbackDrawingFrames(action);
    return {
      action,
      drawingFrames,
      chalkScriptSegments: normalizeDrawingPayload(drawingFrames),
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
    const action = await runLocalFallbackFor(input);
    const drawingFrames = generateFallbackDrawingFrames(action);
    return {
      action,
      drawingFrames,
      chalkScriptSegments: normalizeDrawingPayload(drawingFrames),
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
            PROVIDER_MODELS.nvidia.llm
        );
      } catch (lightningErr: any) {
        console.warn('NVIDIA NIM lightning failed:', lightningErr?.message ?? lightningErr);
        try {
          console.log('Trying NVIDIA NIM ultra-550b fallback...');
          return await callNvidiaNimTutor(
            input,
            PROVIDER_MODELS.nvidia.llmFallback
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
  const action = await runLocalFallbackFor(input);
  const drawingFrames = generateFallbackDrawingFrames(action);
  return {
    action,
    drawingFrames,
    chalkScriptSegments: normalizeDrawingPayload(drawingFrames),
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
    activeQuestion,
    input.boardObjectIds
  );

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${PROVIDER_MODELS.gemini.llmPrimary}:generateContent`,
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
      signal: input.signal ?? AbortSignal.timeout(15_000),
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
  model: string = PROVIDER_MODELS.nvidia.llm
): Promise<AITutorResult> {
  const { transcript, learningLevel, language, currentParams, pendingClarification, activeQuestion } = input;

  const systemPrompt = buildSystemPrompt(
    learningLevel,
    language,
    currentParams,
    pendingClarification,
    activeQuestion,
    input.boardObjectIds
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
    signal: input.signal ?? AbortSignal.timeout(30_000),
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
    activeQuestion,
    input.boardObjectIds
  );

  const response = await fetch('https://api.sarvam.ai/chat/completions', {
    method: 'POST',
    headers: {
      'API-Subscription-Key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: PROVIDER_MODELS.sarvam.chat,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: transcript },
      ],
      temperature: 0.3,
      max_tokens: 800,
    }),
    signal: input.signal ?? AbortSignal.timeout(15_000),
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
  form.append('model', PROVIDER_MODELS.nvidia.stt);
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
export function parseLLMResponse(
  rawText: string,
  learningLevel: LearningLevel,
  _language?: LanguagePreference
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

  let drawingFrames: DrawingFrame[] = sanitizeDrawingFrames(parsed.drawingFrames);

  // Ensure at least one frame exists; generate fallback from action if LLM didn't provide drawings
  if (drawingFrames.length === 0) {
    drawingFrames = generateFallbackDrawingFrames(action);
  }
  const chalkScriptSegments = normalizeDrawingPayload(parsed.chalkScriptSegments);

  const explanation = typeof parsed.explanation === 'string' ? parsed.explanation : '';
  const quickAction = action.action_type === 'create_simulation' || action.action_type === 'modify_parameter' || action.action_type === 'create_concept_simulation' || action.action_type === 'modify_concept_parameter' || action.action_type === 'clarify';
  const replyCandidate = quickAction
    ? parsed.spokenReply ?? action.spoken_reply
    : explanation || parsed.spokenReply || action.spoken_reply;

  return {
    action,
    drawingFrames,
    chalkScriptSegments: chalkScriptSegments.length ? chalkScriptSegments : normalizeDrawingPayload(drawingFrames),
    spokenReply: quickAction
      ? enforceShortReply(replyCandidate, 'Theek hai, aage badhte hain.')
      : boundedTeachingReply(replyCandidate, 'Theek hai, aage badhte hain.'),
    source: 'llm',
  };
}

/**
 * Generates sensible fallback drawing actions when using local NLU (no API key).
 */
type GeneratedDrawingFrame = {
  /** ChalkScript-compatible actions are retained during the migration. */
  actions: any[];
  spokenPart: string;
  delayMs?: number;
  narration?: { text: string; language?: LanguagePreference };
};

export function generateFallbackDrawingFrames(
  action: any,
  language?: LanguagePreference
): GeneratedDrawingFrame[] {
  const speakText = typeof action.spoken_reply === 'string' ? action.spoken_reply : '';
  const frame = (
    actions: any[],
    delayMs: number
  ): GeneratedDrawingFrame => ({
    actions,
    spokenPart: speakText,
    delayMs,
    ...(speakText ? { narration: { text: speakText, language } } : {}),
  });
  const frames: GeneratedDrawingFrame[] = [];

  if (action.action_type === 'create_simulation') {
    frames.push(frame([
        { type: 'object.create', object: { id: 'launch-label', kind: 'text', geometry: { text: 'Launch simulation' }, position: { x: 150, y: 80 } } },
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
      ], 800));
  } else if (action.action_type === 'modify_parameter') {
    frames.push(frame([
        { type: 'object.create', object: { id: 'parameter-change', kind: 'arrow', geometry: { points: [{ x: 500, y: 100 }, { x: 500, y: 400 }] } } },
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
      ], 800));
  } else if (action.action_type === 'clarify') {
    frames.push(frame([
        { type: 'object.create', object: { id: 'clarification', kind: 'text', geometry: { text: speakText }, position: { x: 150, y: 80 } } },
        { type: 'clear' },
        {
          type: 'drawText',
          x: 150,
          y: 80,
          text: action.spoken_reply,
          color: 'white',
          fontSize: 20,
        },
      ], 600));
  } else if (action.action_type === 'answer_socratic' && action.socratic) {
    frames.push(frame([
        { type: 'object.create', object: { id: 'socratic-answer', kind: 'text', geometry: { text: speakText }, position: { x: 150, y: 80 } } },
        { type: 'clear' },
        {
          type: 'drawText',
          x: 150,
          y: 80,
          text: action.spoken_reply,
          color: 'white',
          fontSize: 20,
        },
      ], 800));
  } else if (action.action_type === 'unsupported' || action.action_type === 'create_concept_simulation' || action.action_type === 'modify_concept_parameter') {
    const concept = typeof action.concept === 'string' ? action.concept : 'general';
    const conceptFrames: Record<string, any[]> = {
      pythagorean_theorem: [
        { type: 'object.create', object: { id: 'triangle-abc', kind: 'polygon', geometry: { points: [{ x: 180, y: 180 }, { x: 180, y: 620 }, { x: 720, y: 620 }] }, style: { stroke: '#0f172a', strokeWidth: 4, fill: 'none' }, semanticRole: 'right_triangle' } },
        { type: 'object.create', object: { id: 'square-a', kind: 'rectangle', position: { x: 120, y: 180 }, size: { width: 60, height: 440 }, style: { stroke: '#2563eb', strokeWidth: 3, fill: 'none' }, semanticRole: 'square_on_a' } },
        { type: 'object.create', object: { id: 'square-b', kind: 'rectangle', position: { x: 180, y: 620 }, size: { width: 540, height: 60 }, style: { stroke: '#16a34a', strokeWidth: 3, fill: 'none' }, semanticRole: 'square_on_b' } },
        { type: 'object.create', object: { id: 'pythagoras-formula', kind: 'equation', geometry: { latex: 'a^2+b^2=c^2' }, position: { x: 300, y: 100 }, semanticRole: 'theorem_equation' } },
        { type: 'drawText', x: 210, y: 700, text: 'a² + b² = c²', color: '#0f172a', fontSize: 28 },
      ],
      quadratic_function: [
        { type: 'object.create', object: { id: 'quadratic-axes', kind: 'axes', geometry: { xMin: -5, xMax: 5, yMin: -2, yMax: 8 }, position: { x: 500, y: 420 }, semanticRole: 'coordinate_axes' } },
        { type: 'graph.plot', target: 'quadratic-axes', series: [{ label: 'y = ax²', points: [{ x: 300, y: 520 }, { x: 360, y: 470 }, { x: 420, y: 440 }, { x: 480, y: 425 }, { x: 540, y: 440 }, { x: 600, y: 470 }, { x: 660, y: 520 }] }] },
        { type: 'drawText', x: 160, y: 100, text: 'y = ax²', color: '#0f172a', fontSize: 28 },
      ],
      function_graph: (() => {
        const visual = action.visual;
        const expression = visual?.kind === 'function_graph' ? visual.expression : 'x^2';
        const series = visual?.kind === 'function_graph'
          ? plotExpressionSeries(expression, { minX: visual.minX, maxX: visual.maxX, samples: 81 })
          : plotExpressionSeries('x^2', { minX: -6, maxX: 6, samples: 81 });
        const points = series.map((line) => line.map((point) => ({
          x: 120 + ((point.x + 6) / 12) * 760,
          y: 500 - Math.max(-8, Math.min(8, point.y)) * 35,
        })));
        return [
          { type: 'object.create', object: { id: 'function-axes', kind: 'axes', geometry: {}, position: { x: 120, y: 500 }, style: { stroke: '#fbbf24', strokeWidth: 3 } } },
          { type: 'object.create', object: { id: 'function-curve', kind: 'graph', geometry: { series: points.map((line, index) => ({ label: index === 0 ? expression : `${expression}-${index}`, points: line })) }, style: { stroke: '#60a5fa', strokeWidth: 4 }, semanticRole: 'function_graph' } },
          { type: 'drawText', x: 150, y: 90, text: `y = ${expression}`, color: '#0f172a', fontSize: 26 },
        ];
      })(),
      photosynthesis: [
        { type: 'object.create', object: { id: 'leaf', kind: 'ellipse', geometry: { radiusX: 160, radiusY: 90 }, position: { x: 520, y: 320 }, style: { stroke: '#16a34a', strokeWidth: 4, fill: '#bbf7d0' }, semanticRole: 'leaf' } },
        { type: 'object.create', object: { id: 'sunlight', kind: 'arrow', geometry: { points: [{ x: 130, y: 160 }, { x: 390, y: 270 }] }, style: { stroke: '#f59e0b', strokeWidth: 4 }, semanticRole: 'light_input' } },
        { type: 'object.create', object: { id: 'water', kind: 'arrow', geometry: { points: [{ x: 520, y: 650 }, { x: 520, y: 420 }] }, style: { stroke: '#2563eb', strokeWidth: 4 }, semanticRole: 'water_input' } },
        { type: 'object.create', object: { id: 'oxygen', kind: 'arrow', geometry: { points: [{ x: 680, y: 300 }, { x: 850, y: 210 }] }, style: { stroke: '#16a34a', strokeWidth: 4 }, semanticRole: 'oxygen_output' } },
        { type: 'drawText', x: 260, y: 100, text: 'Light + water + CO₂ → glucose + oxygen', color: '#0f172a', fontSize: 22 },
      ],
      gravitation: [
        { type: 'object.create', object: { id: 'mass-a', kind: 'circle', geometry: { radius: 62 }, position: { x: 300, y: 400 }, style: { stroke: '#2563eb', strokeWidth: 4, fill: '#dbeafe' }, semanticRole: 'mass_a', label: 'Mass A' } },
        { type: 'object.create', object: { id: 'mass-b', kind: 'circle', geometry: { radius: 62 }, position: { x: 700, y: 400 }, style: { stroke: '#16a34a', strokeWidth: 4, fill: '#dcfce7' }, semanticRole: 'mass_b', label: 'Mass B' } },
        { type: 'object.create', object: { id: 'gravity-force-a', kind: 'arrow', geometry: { points: [{ x: 220, y: 400 }, { x: 355, y: 400 }] }, style: { stroke: '#dc2626', strokeWidth: 4 }, semanticRole: 'gravitational_force_on_a' } },
        { type: 'object.create', object: { id: 'gravity-force-b', kind: 'arrow', geometry: { points: [{ x: 780, y: 400 }, { x: 645, y: 400 }] }, style: { stroke: '#dc2626', strokeWidth: 4 }, semanticRole: 'gravitational_force_on_b' } },
        { type: 'drawText', x: 260, y: 170, text: 'GRAVITATION', color: '#0f172a', fontSize: 27 },
        { type: 'drawText', x: 270, y: 520, text: 'Mass A', color: '#0f172a', fontSize: 20 },
        { type: 'drawText', x: 670, y: 520, text: 'Mass B', color: '#0f172a', fontSize: 20 },
        { type: 'drawText', x: 280, y: 600, text: 'Both masses pull toward each other', color: '#0f172a', fontSize: 21 },
      ],
      atomic_structure: [
        { type: 'object.create', object: { id: 'nucleus', kind: 'circle', geometry: { radius: 70 }, position: { x: 500, y: 380 }, style: { stroke: '#dc2626', strokeWidth: 4, fill: '#fecaca' }, semanticRole: 'nucleus' } },
        { type: 'object.create', object: { id: 'electron-shell', kind: 'ellipse', geometry: { radiusX: 230, radiusY: 150 }, position: { x: 500, y: 380 }, style: { stroke: '#2563eb', strokeWidth: 3, fill: 'none' }, semanticRole: 'electron_shell' } },
        { type: 'object.create', object: { id: 'electron', kind: 'particle', geometry: { radius: 12 }, position: { x: 730, y: 380 }, style: { fill: '#2563eb' }, semanticRole: 'electron' } },
        { type: 'drawText', x: 330, y: 100, text: 'Nucleus + electrons', color: '#0f172a', fontSize: 28 },
      ],
      reflection: [
        { type: 'object.create', object: { id: 'normal', kind: 'dashed', geometry: { points: [{ x: 500, y: 150 }, { x: 500, y: 650 }] }, style: { stroke: '#64748b', strokeWidth: 3 } } },
        { type: 'object.create', object: { id: 'incident-ray', kind: 'arrow', geometry: { points: [{ x: 180, y: 180 }, { x: 500, y: 420 }] }, style: { stroke: '#2563eb', strokeWidth: 4 }, semanticRole: 'incident_ray' } },
        { type: 'object.create', object: { id: 'reflected-ray', kind: 'arrow', geometry: { points: [{ x: 500, y: 420 }, { x: 820, y: 180 }] }, style: { stroke: '#16a34a', strokeWidth: 4 }, semanticRole: 'reflected_ray' } },
        { type: 'drawText', x: 300, y: 100, text: 'angle of incidence = angle of reflection', color: '#0f172a', fontSize: 22 },
      ],
      refraction: [
        { type: 'object.create', object: { id: 'refraction-boundary', kind: 'line', geometry: { points: [{ x: 120, y: 500 }, { x: 880, y: 500 }] }, style: { stroke: '#0f172a', strokeWidth: 4 }, semanticRole: 'medium_boundary' } },
        { type: 'object.create', object: { id: 'refraction-normal', kind: 'dashed', geometry: { points: [{ x: 500, y: 130 }, { x: 500, y: 870 }] }, style: { stroke: '#64748b', strokeWidth: 3 }, semanticRole: 'normal' } },
        { type: 'object.create', object: { id: 'incident-ray', kind: 'arrow', geometry: { points: [{ x: 260, y: 180 }, { x: 500, y: 500 }] }, style: { stroke: '#2563eb', strokeWidth: 4 }, semanticRole: 'incident_ray' } },
        { type: 'object.create', object: { id: 'refracted-ray', kind: 'arrow', geometry: { points: [{ x: 500, y: 500 }, { x: 620, y: 820 }] }, style: { stroke: '#16a34a', strokeWidth: 4 }, semanticRole: 'refracted_ray' } },
        { type: 'drawText', x: 230, y: 100, text: 'Snell law: n₁ sin(i) = n₂ sin(r)', color: '#0f172a', fontSize: 24 },
      ],
      integration: (() => {
        const expression = action.visual?.kind === 'function_graph' ? action.visual.expression : 'x';
        const requestedMin = action.visual?.kind === 'function_graph' ? Math.max(0, action.visual.minX) : 0;
        const requestedMax = action.visual?.kind === 'function_graph' ? Math.min(6, action.visual.maxX) : 6;
        // Keep the area lesson domain increasing and bounded even when a graph
        // request's visible range lies entirely to the left of the y-axis.
        const [a, b] = requestedMax > requestedMin ? [requestedMin, requestedMax] : [0, 6];
        const sampleCount = 10;
        const width = (b - a) / sampleCount;
        const scaleY = 48;
        const baseY = 560;
        const xOf = (x: number) => 150 + (x - a) / Math.max(0.001, b - a) * 700;
        let samples: Array<Array<{ x: number; y: number }>> = [];
        try {
          samples = plotExpressionSeries(expression, { minX: a, maxX: b, samples: 81 }).map((line) => line.map((point) => ({
            x: xOf(point.x),
            y: baseY - Math.max(-5, Math.min(5, point.y)) * scaleY,
          })));
        } catch { /* invalid expressions produce a text-only fallback */ }
        const continuousDomain = samples.length === 1 && samples[0].length === 81;
        let validRectangleSamples = continuousDomain;
        const rectangles = continuousDomain ? Array.from({ length: sampleCount }, (_, index) => {
          const x = a + (index + 0.5) * width;
          let y = 0;
          try { y = Math.max(-5, Math.min(5, evaluateExpression(expression, { x }))); } catch { validRectangleSamples = false; }
          return { type: 'object.create', object: { id: `riemann-rectangle-${index}`, kind: 'rectangle', position: { x: xOf(a + index * width), y: y >= 0 ? baseY - y * scaleY : baseY }, size: { width: Math.max(1, width / Math.max(0.001, b - a) * 700 - 2), height: Math.max(1, Math.abs(y) * scaleY) }, style: { stroke: '#a78bfa', fill: 'none', strokeWidth: 2 }, semanticRole: 'riemann_rectangle' } };
        }) : [];
        let estimate = 'Midpoint estimate unavailable for this domain';
        if (validRectangleSamples) {
          try { estimate = `Midpoint estimate on [${a.toFixed(1)}, ${b.toFixed(1)}]: ${integrateExpression(expression, a, b, sampleCount).value.toFixed(3)}`; } catch { /* keep explicit qualitative fallback */ }
        }
        return [
          { type: 'object.create', object: { id: 'integration-axes', kind: 'axes', geometry: { points: [{ x: 150, y: baseY }, { x: 850, y: baseY }, { x: 150, y: 180 }] }, position: { x: 150, y: baseY }, style: { stroke: '#475569', strokeWidth: 2 }, semanticRole: 'area_axes' } },
          ...(samples.length ? [{ type: 'object.create', object: { id: 'integration-curve', kind: 'graph', geometry: { series: samples.map((points, index) => ({ label: index === 0 ? expression : `${expression} (continued)`, points })) }, style: { stroke: '#7c3aed', strokeWidth: 4 }, semanticRole: 'area_function_curve' } }] : []),
          ...rectangles,
          { type: 'drawText', x: 250, y: 90, text: `Area under y = ${expression}`, color: '#0f172a', fontSize: 24 },
          { type: 'drawText', x: 250, y: 130, text: estimate, color: '#0f172a', fontSize: 18 },
        ];
      })(),
      chemical_equations: [
        { type: 'object.create', object: { id: 'chemical-equation', kind: 'equation', geometry: { latex: '2H_2 + O_2 \\rightarrow 2H_2O' }, position: { x: 180, y: 260 }, semanticRole: 'balanced_equation' } },
        { type: 'drawText', x: 180, y: 360, text: 'Atoms conserved: H = 4 and O = 2 on each side', color: '#0f172a', fontSize: 20 },
      ],
      simple_pendulum: [
        { type: 'object.create', object: { id: 'pendulum-support', kind: 'line', geometry: { points: [{ x: 500, y: 130 }, { x: 500, y: 190 }] }, style: { stroke: '#0f172a', strokeWidth: 4 } } },
        { type: 'object.create', object: { id: 'pendulum-string', kind: 'line', geometry: { points: [{ x: 500, y: 190 }, { x: 650, y: 470 }] }, style: { stroke: '#2563eb', strokeWidth: 3 }, semanticRole: 'pendulum_string' } },
        { type: 'object.create', object: { id: 'pendulum-bob', kind: 'circle', geometry: { radius: 34 }, position: { x: 650, y: 470 }, style: { stroke: '#dc2626', strokeWidth: 4, fill: '#fecaca' }, semanticRole: 'pendulum_bob' } },
        { type: 'drawText', x: 280, y: 90, text: 'Small-angle pendulum: T = 2π√(L/g)', color: '#0f172a', fontSize: 24 },
      ],
    };
    const generated = conceptFrames[concept] ?? (() => {
      if (concept === 'free_fall') {
        const run = freeFallEngine.compute({ height_m: 10, initial_velocity_mps: 0, gravity_mps2: 9.8, duration_s: 1.43, samples: 31 });
        const points = (run.points ?? []).map((point) => ({ x: 150 + point.t / 1.43 * 700, y: 520 - Number(point.height_m) * 32 }));
        return [
          { type: 'object.create', object: { id: 'free-fall-curve', kind: 'graph', geometry: { series: [{ label: 'height(t)', points }] }, style: { stroke: '#ef4444', strokeWidth: 4 }, semanticRole: 'free_fall_trajectory' } },
          { type: 'drawText', x: 260, y: 100, text: 'Free fall: height decreases, speed increases', color: '#0f172a', fontSize: 22 },
        ];
      }
      if (concept === 'uniform_motion') {
        const run = uniformMotionEngine.compute({ initial_position_m: 0, velocity_mps: 2, duration_s: 10, samples: 31 });
        const points = (run.points ?? []).map((point) => ({ x: 150 + point.t / 10 * 700, y: 520 - Number(point.x) * 20 }));
        return [
          { type: 'object.create', object: { id: 'uniform-motion-curve', kind: 'graph', geometry: { series: [{ label: 'position(t)', points }] }, style: { stroke: '#16a34a', strokeWidth: 4 }, semanticRole: 'uniform_motion_trajectory' } },
          { type: 'drawText', x: 300, y: 100, text: 'Uniform motion: equal distances in equal times', color: '#0f172a', fontSize: 22 },
        ];
      }
      if (concept === 'sinusoidal_wave') {
        const run = waveEngine.compute({ amplitude_m: 1, wavelength_m: 4, frequency_hz: 1, duration_s: 2, samples: 61 });
        const points = (run.points ?? []).map((point) => ({ x: 150 + Number(point.t) / 2 * 700, y: 360 - Number(point.displacement_m) * 130 }));
        return [
          { type: 'object.create', object: { id: 'sinusoidal-wave-curve', kind: 'graph', geometry: { series: [{ label: 'wave', points }] }, style: { stroke: '#7c3aed', strokeWidth: 4 }, semanticRole: 'sinusoidal_wave' } },
          { type: 'drawText', x: 250, y: 100, text: 'Wave speed = frequency × wavelength', color: '#0f172a', fontSize: 22 },
        ];
      }
      return undefined;
    })();
    if (generated) {
      frames.push(frame([{ type: 'clear' }, ...generated, {
        type: 'drawText',
        x: 150,
        y: 760,
        text: speakText,
        color: 'white',
        fontSize: 19,
      }], 900));
    } else {
      frames.push(frame([
        { type: 'board.clear' },
        { type: 'drawText', x: 150, y: 100, text: speakText, color: 'white', fontSize: 20 },
      ], 600));
    }
  } else {
    frames.push(frame([{ type: 'board.clear' }, { type: 'clear' }], 0));
  }

  return frames;
}
