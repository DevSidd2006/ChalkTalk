import type {
  LanguagePreference,
  LearningLevel,
  PendingClarification,
  ProjectileParams,
  StructuredAction,
} from '../contracts/chalktalk.js';
import { runLocalFallback } from '../nlu/localFallback.js';
import { parseStructuredAction, stripCodeFences } from '../nlu/parser.js';
import type { DrawingFrame, DrawingAction } from '../canvas/DrawingTypes.js';
import { sanitizeDrawingFrames } from '../canvas/drawingValidation.js';
import { curriculumContext } from '../teacher/curriculum.js';
import { buildLessonPlan, detectExplicitTopic, hasDeterministicModel } from '../teacher/orchestrator.js';
import { PROVIDER_MODELS } from '../config/providers.js';
import { shouldRetryProviderError } from './providerErrors.js';
import { generateFallbackDrawingFrames } from '../services/aiTutorService.js';
import { normalizeDrawingPayload } from '../services/chalkScriptAdapter.js';
import type { ChalkScriptSegment } from '../contracts/chalkScript.js';
import { canApplySegment } from '../scene/segmentValidation.js';
import { SceneGraph } from '../scene/sceneGraph.js';

export const GEMINI_LLM_MODEL = PROVIDER_MODELS.gemini.llmPrimary;
export const GEMINI_LLM_FALLBACK_MODEL = PROVIDER_MODELS.gemini.llmFallback;
export const GEMINI_STT_MODEL = PROVIDER_MODELS.gemini.stt;
export const GEMINI_TTS_MODEL = PROVIDER_MODELS.gemini.ttsPrimary;
export const GEMINI_TTS_FALLBACK_MODEL = PROVIDER_MODELS.gemini.ttsFallback;
export const NVIDIA_LLM_MODEL = PROVIDER_MODELS.nvidia.llm;
export const SARVAM_STT_MODEL = PROVIDER_MODELS.sarvam.stt;
const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const SARVAM_STT_URL = 'https://api.sarvam.ai/speech-to-text';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const geminiRateLimitUntil = new Map<string, number>();

export interface SttRequestInput {
  audioBase64: string;
  mimeType: string;
  language?: LanguagePreference;
}

export interface SttResult {
  ok: true;
  transcript: string;
  model: string;
}

export interface SttError {
  ok: false;
  status: number;
  error: string;
  detail?: string;
}

export interface RespondRequestInput {
  transcript: string;
  learningLevel: LearningLevel;
  language: LanguagePreference;
  currentParams: ProjectileParams | null;
  pendingClarification: PendingClarification | null;
  activeQuestion: string | null;
  currentConcept?: string | null;
  boardObjectIds?: string[];
}

export interface RespondResult {
  action: StructuredAction;
  replyText: string;
  audioBase64: string | null;
  audioMime: string | null;
  source: 'nvidia' | 'gemini' | 'local_fallback';
  model: string;
  drawingFrames: DrawingFrame[];
  chalkScriptSegments: ChalkScriptSegment[];
}

function lessonSegments(raw: unknown, fallbackFrames: DrawingFrame[]): ChalkScriptSegment[] {
  let parsed: Record<string, unknown> | null = null;
  try {
    const value = typeof raw === 'string' ? JSON.parse(stripCodeFences(raw)) : raw;
    if (value && typeof value === 'object' && !Array.isArray(value)) parsed = value as Record<string, unknown>;
  } catch { /* malformed provider data falls back to validated legacy frames */ }
  if (Array.isArray(parsed?.chalkScriptSegments)) {
    const normalized = normalizeDrawingPayload(parsed.chalkScriptSegments);
    if (normalized.length === parsed.chalkScriptSegments.length && normalized.length > 0) return normalized;
  }
  // Keep legacy frames for the offline path only. A model's missing scene must
  // not become an unrelated legacy sketch.
  return parsed ? [] : normalizeDrawingPayload(fallbackFrames);
}

function lessonFrames(raw: unknown): DrawingFrame[] {
  const obj = typeof raw === 'string' ? JSON.parse(stripCodeFences(raw)) as Record<string, unknown> : raw as Record<string, unknown>;
  const supplied = Array.isArray(obj?.drawingFrames) ? obj.drawingFrames : [];
  const frames = sanitizeDrawingFrames(supplied).map((frame) => {
    const actions = frame.actions.map((a: DrawingAction) => {
      const item = a as DrawingAction;
      const n = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1000, value)) : fallback;
      return {
        type: item.type,
        text: String(item.text ?? '').slice(0, 90),
        x: n(item.x, 100),
        y: n(item.y, 100),
        x2: n(item.x2, 400),
        y2: n(item.y2, 400),
        radius: n(item.radius, 40),
        width: n(item.width, 200),
        height: n(item.height, 100),
        fontSize: typeof item.fontSize === 'number' && Number.isFinite(item.fontSize) ? Math.max(16, Math.min(44, item.fontSize)) : 24,
        color: item.color ?? '#0f172a',
      } as DrawingAction;
    });
    const spokenPart = frame.spokenPart.slice(0, 250);
    const estimatedSpeechMs = spokenPart.trim().split(/\s+/).filter(Boolean).length * 420;
    return { actions, spokenPart, delayMs: Math.max(1200, Math.min(8000, estimatedSpeechMs || frame.delayMs || 1800)) };
  }).filter((f) => f.actions.length);
  if (frames.length) return frames;
  return [];
}

function cleanAudioMime(mimeType: string): string {
  const base = mimeType.split(';')[0]?.trim().toLowerCase() || 'audio/webm';
  const supported = new Set(['audio/webm', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/mpeg', 'audio/aac']);
  return supported.has(base) ? base : 'audio/webm';
}

function buildLlmSystemPrompt(input: RespondRequestInput): string {
  const lessonPlan = buildLessonPlan(input.transcript, input.currentConcept);
  const gradeRule =
    input.learningLevel === '4_7'
      ? 'Student is in Classes 4-7: use simple intuitive words (Higher, Lower, Farther, Downward pull). Avoid formulas or m/s^2 jargon.'
      : 'Student is in Classes 8-12: use concise quantitative terms (Range, Max Height, degrees, metres, m/s).';

  const langRule = 'Detect the language of the latest student message and answer in that language. Use the selected language only if the message has no clear language.';

  return `You are ChalkTalk, a friendly, concept-agnostic Science and Mathematics teacher for Indian students in Classes 4-12.
Understand everyday Hindi (Devanagari or Roman), Indian English, and code-switched Hinglish.
Current lesson topic: ${lessonPlan.concept || input.currentConcept || 'none'}.
The latest student message explicitly names: ${detectExplicitTopic(input.transcript) ?? 'no new known topic'}.
An explicitly named topic ALWAYS replaces the prior topic. For example, after photosynthesis, "And what is gravitation?" asks about gravitation; never repeat the photosynthesis explanation. If the topic changes, clear the old diagram first and draw only the new topic. Only interpret short referential follow-ups such as "why?", "how?", or "what does that arrow mean?" using the existing topic.
Visible board object IDs: ${JSON.stringify((input.boardObjectIds ?? []).slice(0, 100))}. Reuse these IDs when highlighting or modifying an existing object; do not recreate an object merely to answer a follow-up.
Curriculum context: ${curriculumContext(lessonPlan.concept)}
Teaching plan: ${JSON.stringify(lessonPlan)}
Synonyms: "fekna"/"phekna"/"throw"/"launch"/"maro" -> create_simulation; "aadhi"/"aadha"/"half" -> multiply 0.5; "doguni"/"dugni"/"double" -> multiply 2.

CRITICAL RULES:
1. Output ONLY valid JSON matching the schema below. No markdown fences.
2. NEVER invent missing numbers for simulation commands. If the student says "Speed badhao" without an amount, set action_type="clarify", ambiguity.is_ambiguous=true, and ask "Speed kitni badhani hai?".
3. If a number is ambiguous (e.g., "15 or 50", "15 ya 50"), set action_type="clarify", ambiguity.is_ambiguous=true, ambiguity.candidates=[15, 50], and ask for confirmation.
4. Physics bounds: speed_mps > 0 (<= 1000), 0 < angle_deg <= 90, gravity_mps2 > 0 (<= 200). If violated (e.g., gravity 0), set action_type="clarify" and ask for a valid positive value.
5. Keep "spoken_reply" as a short action/segment cue (under 10 words). For a conceptual lesson, put the complete spoken teaching explanation in "explanation" (2-4 concise sentences); it may be longer than the cue.
6. For projectile commands, use the deterministic projectile engine. For unsupported numerical models, use a qualitative explanation and clearly state assumptions.
7. Teach any school-level Science or Mathematics concept, including follow-up questions. Use the student's current board context and prefer small progressive explanations over restarting the lesson.
8. For a visual request, return 2-5 chalkScriptSegments with valid object.create actions. Compose the requested scene from generic primitives (point, line, polygon, circle, ellipse, arc, arrow, particle, text, equation, axes and graph). The first segment must clear the board for a new topic. Every visible object needs an id and geometry. An arc uses kind="arc", position={x,y} for its center, and geometry={radius,startAngle,endAngle} in degrees. A particle uses kind="particle", position={x,y}, and geometry={radius}. Label diagrams with text objects. Introduce an object before tracing or updating it. Keep coordinates in 0..1000, styles in safe colors, and batches small. Do not return generic placeholder shapes. Legacy drawingFrames are only for compatibility.
9. For a follow-up about an existing board object, optionally return up to 20 validated board_actions such as object.highlight, object.unhighlight, or object.update, using only IDs from the visible board object list. Never invent an object ID.
10. Match the language and script of the student's latest utterance. English question -> English answer. Hindi question -> Hindi answer. Preserve other languages too. The language selector is only a fallback hint.
11. ${gradeRule}
12. ${langRule}

Socratic 4-Bucket Classification (when activeQuestion is present and student is answering it):
- "causal_mechanism": identifies physical cause (e.g. downward pull / gravity acceleration kam hua) -> is_resolved=true, brief praise.
- "circular_restatement": repeats premise ("kyunki gravity half ki") -> is_resolved=false, probe mechanism.
- "known_misconception": e.g. "ball halki ho gayi" (mass confusion) -> is_resolved=false, gentle counter-prompt.
- "unclear_audio": unintelligible/off-topic -> is_resolved=false, ask to repeat unclear part.

JSON Schema:
{
  "action_type": "create_simulation | modify_parameter | create_concept_simulation | modify_concept_parameter | clarify | answer_socratic | unsupported",
  "concept": "string (use projectile_motion for projectile simulations)",
  "learning_level": "${input.learningLevel}",
  "parameters": { "speed_mps": number, "angle_deg": number, "gravity_mps2": number } | null,
  "delta": { "param": "speed_mps | angle_deg | gravity_mps2", "operation": "set | multiply | add", "value": number } | null,
  "ambiguity": { "is_ambiguous": boolean, "field": "speed_mps | angle_deg | gravity_mps2 | unclear_speech | null", "candidates": number[], "question": string | null },
  "socratic": { "bucket": "causal_mechanism | circular_restatement | known_misconception | unclear_audio", "feedback": string, "next_question": string | null, "is_resolved": boolean } | null,
  "spoken_reply": "string (short cue, strictly under 10 words)",
  "concept_parameters": { "frequency_hz": number } | null,
  "concept_delta": { "param": "string", "operation": "set | multiply | add", "value": number } | null,
  "explanation": "string | null (2-4 concise sentences for conceptual lessons)",
  "chalkScriptSegments": [{ "id": "segment-1", "narration": { "text": "First, draw the triangle.", "language": "en" }, "actions": [ { "type": "object.create", "object": { "id": "triangle", "kind": "polygon", "geometry": { "points": [{ "x": 200, "y": 200 }, { "x": 200, "y": 600 }, { "x": 700, "y": 600 }] }, "style": { "stroke": "white", "strokeWidth": 4, "fill": "none" } } }, { "type": "object.trace", "target": "triangle", "durationMs": 1200 } ] }],
  "drawingFrames": [{ "actions": [{ "type": "drawCircle", "x": 300, "y": 350, "radius": 60, "color": "white" }], "spokenPart": "matching spoken phrase", "delayMs": 1800 }]
}`;
}

async function callGenerateContent(
  model: string,
  apiKey: string,
  body: Record<string, unknown>,
  timeoutMs: number
): Promise<Response> {
  return fetch(`${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function transcribeAudioWithGemini(
  input: SttRequestInput,
  apiKey: string | undefined
): Promise<SttResult | SttError> {
  const key = apiKey?.trim();
  if (!key) {
    return { ok: false, status: 503, error: 'GEMINI_NOT_CONFIGURED' };
  }
  if (!input.audioBase64?.trim()) {
    return { ok: false, status: 400, error: 'MISSING_AUDIO_DATA' };
  }

  const mimeType = cleanAudioMime(input.mimeType);
  const langHint =
    input.language === 'en'
      ? 'Output English text.'
      : input.language === 'hi'
        ? 'Output Hindi (Devanagari or Roman) text as spoken.'
        : 'Prefer natural Roman Hinglish/English script as spoken by Indian students.';

  const payload = {
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Transcribe the spoken audio verbatim. ${langHint} Return ONLY the transcript words with no quotes or extra commentary. If no speech is audible, return an empty string.`,
          },
          { inlineData: { mimeType, data: input.audioBase64 } },
        ],
      },
    ],
    generationConfig: { temperature: 0 },
  };

  const models = [GEMINI_STT_MODEL, GEMINI_LLM_MODEL];
  let lastStatus = 502;
  let lastDetail = '';

  for (const model of models) {
    try {
      const response = await callGenerateContent(model, key, payload, 20_000);
      if (!response.ok) {
        lastStatus = response.status;
        lastDetail = await response.text().catch(() => '');
        // A model can be unavailable for a key or reject a MIME type while
        // another supported model succeeds. Try the next model on every error.
        continue;
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const transcript = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join(' ')
        .trim();

      if (transcript) return { ok: true, transcript, model };
      lastDetail = 'EMPTY_TRANSCRIPT';
    } catch (error) {
      lastStatus = 504;
      lastDetail = error instanceof Error ? error.message : String(error);
    }
  }

  return {
    ok: false,
    status: lastStatus === 504 ? 504 : 502,
    error: lastStatus === 504 ? 'STT_TIMEOUT' : 'STT_PROVIDER_ERROR',
    detail: lastDetail.slice(0, 200),
  };
}

export async function transcribeAudioWithSarvam(
  input: SttRequestInput,
  apiKey: string | undefined,
): Promise<SttResult | SttError> {
  const key = apiKey?.trim();
  if (!key) return { ok: false, status: 503, error: 'SARVAM_NOT_CONFIGURED' };
  if (!input.audioBase64?.trim()) return { ok: false, status: 400, error: 'MISSING_AUDIO_DATA' };

  try {
    const mimeType = cleanAudioMime(input.mimeType);
    const form = new FormData();
    const bytes = Buffer.from(input.audioBase64, 'base64');
    form.append('file', new Blob([bytes], { type: mimeType }), `speech.${mimeType.split('/')[1] ?? 'webm'}`);
    form.append('model', SARVAM_STT_MODEL);
    form.append('mode', input.language === 'hinglish' ? 'codemix' : 'transcribe');
    if (input.language === 'hi') form.append('language_code', 'hi-IN');
    if (input.language === 'en') form.append('language_code', 'en-IN');

    const response = await fetch(SARVAM_STT_URL, {
      method: 'POST',
      headers: { 'api-subscription-key': key },
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: { code?: unknown } | string; code?: unknown };
      const code = typeof body.error === 'object' && body.error !== null && typeof body.error.code === 'string'
        ? body.error.code
        : typeof body.code === 'string' ? body.code : undefined;
      return {
        ok: false,
        status: response.status === 429 ? 429 : response.status >= 500 ? 503 : 502,
        error: 'SARVAM_STT_ERROR',
        ...(code ? { detail: code.slice(0, 80) } : {}),
      };
    }
    const data = await response.json() as { transcript?: unknown };
    if (typeof data.transcript !== 'string') return { ok: false, status: 502, error: 'SARVAM_STT_INVALID_RESPONSE' };
    return { ok: true, transcript: data.transcript.trim(), model: SARVAM_STT_MODEL };
  } catch (error) {
    return {
      ok: false,
      status: 504,
      error: 'SARVAM_STT_TIMEOUT',
      detail: error instanceof Error ? error.name : 'unknown error',
    };
  }
}

/** Try configured Indian-language STT first, then the existing provider fallbacks. */
export async function transcribeAudioWithFallback(
  input: SttRequestInput,
  keys: { sarvam?: string; gemini?: string; nvidia?: string },
): Promise<SttResult | SttError> {
  const attempts: Array<() => Promise<SttResult | SttError>> = [];
  if (keys.sarvam?.trim()) attempts.push(() => transcribeAudioWithSarvam(input, keys.sarvam));
  if (keys.gemini?.trim()) attempts.push(() => transcribeAudioWithGemini(input, keys.gemini));
  if (keys.nvidia?.trim()) attempts.push(() => transcribeAudioWithNvidia(input, keys.nvidia));
  if (!attempts.length) return { ok: false, status: 503, error: 'STT_NOT_CONFIGURED' };

  let lastError: SttError = { ok: false, status: 503, error: 'STT_UNAVAILABLE' };
  let emptyResult: SttResult | null = null;
  for (const attempt of attempts) {
    const result = await attempt();
    if (!result.ok) {
      lastError = result;
      continue;
    }
    if (result.transcript.trim()) return result;
    emptyResult = result;
  }
  // Empty audio is a valid recognition result; keep the application's existing
  // friendly "could not hear" response instead of surfacing a provider error.
  return emptyResult ?? lastError;
}

export async function transcribeAudioWithNvidia(
  input: SttRequestInput,
  apiKey: string | undefined
): Promise<SttResult | SttError> {
  const key = apiKey?.trim();
  if (!key) return { ok: false, status: 503, error: 'NVIDIA_NOT_CONFIGURED' };
  try {
    const response = await fetch('https://1598d209-5e27-4d3c-8079-4751568b1081.invocation.api.nvcf.nvidia.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: (() => {
        const form = new FormData();
        const bytes = Buffer.from(input.audioBase64, 'base64');
        form.append('file', new Blob([bytes], { type: cleanAudioMime(input.mimeType) }), `speech.${cleanAudioMime(input.mimeType).split('/')[1]}`);
        form.append('language', 'en-US');
        return form;
      })(),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return { ok: false, status: 502, error: 'NVIDIA_STT_ERROR', detail: (await response.text()).slice(0, 200) };
    const data = (await response.json()) as { text?: string; transcript?: string };
    return { ok: true, transcript: (data.text ?? data.transcript ?? '').trim(), model: 'nvidia/parakeet-ctc-1.1b-asr' };
  } catch (error) {
    return { ok: false, status: 504, error: 'NVIDIA_STT_TIMEOUT', detail: error instanceof Error ? error.message : String(error) };
  }
}

export async function synthesizeSpeechWithGemini(
  text: string,
  apiKey: string | undefined
): Promise<{ audioBase64: string; audioMime: string } | null> {
  const key = apiKey?.trim();
  const cleaned = text.trim();
  if (!key || !cleaned) return null;

  const payload = {
    contents: [{ parts: [{ text: cleaned }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  };

  for (const model of [GEMINI_TTS_MODEL, GEMINI_TTS_FALLBACK_MODEL]) {
    try {
      const response = await callGenerateContent(model, key, payload, 5_000);
      if (!response.ok) {
        if (response.status === 429) return null; // quota exhausted; avoid waiting on second TTS model
        continue;
      }
      const data = (await response.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }>;
          };
        }>;
      };
      const parts = data.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType || 'audio/wav';
          // Older Gemini TTS returns raw PCM; a browser cannot play it as WAV.
          if (/audio\/(?:l16|pcm)/i.test(mime)) continue;
          return {
            audioBase64: part.inlineData.data,
            audioMime: mime,
          };
        }
      }
    } catch {
      // Fall back to next TTS model or client speechSynthesis
    }
  }

  return null;
}

export async function synthesizeSpeechWithFish(
  text: string,
  apiKey: string | undefined
): Promise<{ audioBase64: string; audioMime: string } | null> {
  const key = apiKey?.trim();
  if (!key || !text.trim()) return null;
  try {
    const response = await fetch('https://api.fish.audio/v1/tts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', model: 's2.1-pro-free' },
      body: JSON.stringify({ text: text.trim(), format: 'mp3' }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return null;
    return { audioBase64: Buffer.from(await response.arrayBuffer()).toString('base64'), audioMime: 'audio/mpeg' };
  } catch {
    return null;
  }
}

async function generateWithNvidia(input: RespondRequestInput, apiKey: string): Promise<{ action: StructuredAction; model: string; raw: string }> {
  const response = await fetch(NVIDIA_CHAT_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ model: NVIDIA_LLM_MODEL, temperature: 0.2, max_tokens: 3000, chat_template_kwargs: { enable_thinking: false }, messages: [
      { role: 'system', content: buildLlmSystemPrompt(input) },
      { role: 'user', content: JSON.stringify({ transcript: input.transcript, currentParams: input.currentParams, pendingClarification: input.pendingClarification, activeQuestion: input.activeQuestion }) },
    ] }),
    signal: AbortSignal.timeout(18_000),
  });
  if (!response.ok) throw new Error(`NVIDIA LLM ${response.status}`);
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const raw = data.choices?.[0]?.message?.content?.trim();
  if (!raw) throw new Error('NVIDIA returned empty content');
  return { action: normalizeSimulationAction(parseStructuredAction(raw, input.learningLevel)), model: NVIDIA_LLM_MODEL, raw };
}

/** Never present a conceptual illustration as a computed simulation. */
function normalizeSimulationAction(action: StructuredAction): StructuredAction {
  const requestsSimulation = action.action_type === 'create_concept_simulation' || action.action_type === 'modify_concept_parameter';
  if (requestsSimulation && !hasDeterministicModel(action.concept)) {
    return { ...action, action_type: 'unsupported', parameters: null, delta: null, conceptParameters: undefined, conceptDelta: null };
  }
  if ((action.action_type === 'create_simulation' || action.action_type === 'modify_parameter') && action.concept !== 'projectile_motion') {
    return { ...action, action_type: 'unsupported', parameters: null, delta: null };
  }
  return action;
}

export async function generateTutorResponse(
  input: RespondRequestInput,
  apiKey: string | undefined,
  options: { nvidiaKey?: string; fishKey?: string } = {}
): Promise<RespondResult> {
  const key = apiKey?.trim();
  const nvidiaKey = options.nvidiaKey?.trim() || process.env.NVIDIA_NIM_API_KEY?.trim();
  if (!key && nvidiaKey) {
    try {
      const generated = await generateWithNvidia(input, nvidiaKey);
      let parsed: { explanation?: unknown } | null = null;
      try {
        parsed = JSON.parse(stripCodeFences(generated.raw)) as { explanation?: unknown };
      } catch {
        // NVIDIA returned non-JSON; fall through to the fallback path below
      }
      if (parsed) {
        const replyText = typeof parsed.explanation === 'string' && parsed.explanation.trim() ? parsed.explanation.trim() : generated.action.spoken_reply;
        const drawingFrames = lessonFrames(parsed);
        return ensureConceptualScene(input, {
          action: generated.action, replyText, drawingFrames, chalkScriptSegments: lessonSegments(parsed, drawingFrames), audioBase64: null, audioMime: null, source: 'nvidia', model: generated.model,
        });
      }
    } catch (error) {
      console.warn('[chalktalk] NVIDIA LLM failed:', error instanceof Error ? error.message : 'unknown error');
    }
  }
  if (!key) {
    const action = fallbackAction(input);
    const drawingFrames = generateFallbackDrawingFrames(action);
    return {
      action,
      replyText: action.spoken_reply,
      audioBase64: null,
      audioMime: null,
      source: 'local_fallback',
      model: 'local_fallback',
      drawingFrames,
      chalkScriptSegments: lessonSegments(null, drawingFrames),
    };
  }

  const userPayload = JSON.stringify({
    transcript: input.transcript,
    currentParams: input.currentParams,
    pendingClarification: input.pendingClarification,
    activeQuestion: input.activeQuestion,
  });

  const requestBody = {
    systemInstruction: { parts: [{ text: buildLlmSystemPrompt(input) }] },
    contents: [{ role: 'user', parts: [{ text: userPayload }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 3200,
      responseMimeType: 'application/json',
    },
  };

  let rawJsonText = '';
  let usedModel: string = GEMINI_LLM_MODEL;

  for (const model of [GEMINI_LLM_MODEL, GEMINI_LLM_FALLBACK_MODEL]) {
    if ((geminiRateLimitUntil.get(model) ?? 0) > Date.now()) continue;
    try {
      const bodyForModel =
        model === GEMINI_LLM_FALLBACK_MODEL
          ? {
              ...requestBody,
              generationConfig: {
                ...requestBody.generationConfig,
                thinkingConfig: { thinkingBudget: 0 },
              },
            }
          : requestBody;
      const response = await callGenerateContent(model, key, bodyForModel, 8_000);
      if (!response.ok) {
        console.warn(`[chalktalk] Gemini LLM ${model} returned ${response.status}`);
        if (response.status === 429) geminiRateLimitUntil.set(model, Date.now() + 60_000);
        if (shouldRetryProviderError({ status: response.status })) continue;
        continue;
      }
      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      if (text) {
        rawJsonText = text;
        usedModel = model;
        break;
      }
    } catch (error) {
      console.warn(`[chalktalk] Gemini LLM ${model} failed:`, error instanceof Error ? error.message : 'unknown error');
      // Retry fallback model
    }
  }

  if (!rawJsonText && nvidiaKey) {
    try {
      const generated = await generateWithNvidia(input, nvidiaKey);
      const parsed = JSON.parse(stripCodeFences(generated.raw)) as { explanation?: unknown };
      const replyText = typeof parsed.explanation === 'string' && parsed.explanation.trim() ? parsed.explanation.trim() : generated.action.spoken_reply;
      const drawingFrames = lessonFrames(parsed);
      return ensureConceptualScene(input, {
        action: generated.action, replyText, drawingFrames, chalkScriptSegments: lessonSegments(parsed, drawingFrames), audioBase64: null, audioMime: null, source: 'nvidia', model: generated.model,
      });
    } catch (error) {
      console.warn('[chalktalk] NVIDIA fallback failed:', error instanceof Error ? error.message : 'unknown error');
    }
  }

  if (!rawJsonText) {
    const action = fallbackAction(input);
    const drawingFrames = generateFallbackDrawingFrames(action);
    return {
      action,
      replyText: action.spoken_reply,
      audioBase64: null,
      audioMime: null,
      source: 'local_fallback',
      model: 'local_fallback',
      drawingFrames,
      chalkScriptSegments: lessonSegments(null, drawingFrames),
    };
  }

  const action = normalizeSimulationAction(parseStructuredAction(rawJsonText, input.learningLevel));
  let explanation: string | null = null;
  try {
    const parsedObj = JSON.parse(stripCodeFences(rawJsonText)) as { explanation?: unknown };
    if (typeof parsedObj?.explanation === 'string' && parsedObj.explanation.trim()) {
      explanation = parsedObj.explanation.trim();
    }
  } catch {
    // Ignore optional explanation extraction failure
  }

  const replyText =
    explanation &&
    action.action_type !== 'create_simulation' &&
    action.action_type !== 'modify_parameter'
      ? explanation
      : action.spoken_reply;

  const drawingFrames = lessonFrames(rawJsonText);
  return ensureConceptualScene(input, {
    action,
    replyText,
    audioBase64: null,
    audioMime: null,
    source: 'gemini',
    model: usedModel,
    drawingFrames,
    chalkScriptSegments: lessonSegments(rawJsonText, drawingFrames),
  });
}

function ensureConceptualScene(input: RespondRequestInput, result: RespondResult): RespondResult {
  if (result.action.action_type !== 'unsupported') return result;
  const requested = detectExplicitTopic(input.transcript);
  const returned = detectExplicitTopic(result.action.concept) ?? result.action.concept;
  const safeResult = requested && returned !== requested
    ? {
        ...result,
        action: { ...result.action, concept: requested, spoken_reply: 'Please try that topic again.' },
        replyText: 'I could not produce a reliable explanation for that topic. Please try again.',
        drawingFrames: [],
        chalkScriptSegments: [],
      }
    : result;
  const hasRenderableObject = safeResult.chalkScriptSegments.some((segment) =>
    segment.actions.some((action) => action.type === 'object.create') &&
    canApplySegment(new SceneGraph(), segment.actions)
  );
  if (hasRenderableObject) return safeResult;
  // A failed visual plan is visible to the student; never invent unrelated shapes.
  const chalkScriptSegments = normalizeDrawingPayload([{
    id: 'diagram-unavailable',
    actions: [
      { type: 'board.clear' },
      { type: 'object.create', object: {
        id: 'diagram-error', kind: 'text',
        geometry: { text: 'Diagram unavailable for this explanation.', fontSize: 26 },
        position: { x: 100, y: 220 }, style: { stroke: '#0f172a' },
      } },
    ],
  }]);
  return { ...safeResult, drawingFrames: [], chalkScriptSegments };
}

function fallbackAction(input: RespondRequestInput): StructuredAction {
  const action = runLocalFallback(input);
  if (action.action_type === 'clarify' && action.ambiguity.field === 'unclear_speech') {
    return {
      ...action,
      action_type: 'unsupported',
      concept: input.currentConcept || 'general',
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      spoken_reply: 'AI tutor is busy. Please try again shortly.',
    };
  }
  return action;
}

