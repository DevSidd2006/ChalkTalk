import type {
  LanguagePreference,
  LearningLevel,
  PendingClarification,
  ProjectileParams,
  StructuredAction,
} from '../contracts/chalktalk.ts';
import { runLocalFallback } from '../nlu/localFallback.ts';
import { parseStructuredAction, stripCodeFences } from '../nlu/parser.ts';
import type { DrawingFrame, DrawingAction } from '../canvas/DrawingTypes.ts';
import { sanitizeSvgMarkup } from '../canvas/svgSanitizer.ts';

export const GEMINI_LLM_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_LLM_FALLBACK_MODEL = 'gemini-2.5-flash-lite';
export const GEMINI_STT_MODEL = 'gemini-2.5-flash';
export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
export const GEMINI_TTS_FALLBACK_MODEL = 'gemini-2.5-flash-preview-tts';
export const NVIDIA_LLM_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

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
}

export interface RespondResult {
  action: StructuredAction;
  replyText: string;
  audioBase64: string | null;
  audioMime: string | null;
  source: 'nvidia' | 'gemini' | 'local_fallback';
  model: string;
  drawingFrames: DrawingFrame[];
}

function buildTopicTemplateSvg(topicText: string): string | null {
  const lower = topicText.toLowerCase();

  if (/\b(orbit|revolve|sun|earth|planet|planetary|solar|centrifugal|centripetal|kepler)\b/.test(lower)) {
    return `<svg viewBox="0 0 900 540" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="sunGrad" cx="40%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#fef08a"/>
      <stop offset="55%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#d97706"/>
    </radialGradient>
    <radialGradient id="earthGrad" cx="35%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#60a5fa"/>
      <stop offset="65%" stop-color="#2563eb"/>
      <stop offset="100%" stop-color="#1e3a8a"/>
    </radialGradient>
    <marker id="arrRed" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
      <path d="M0,1 L9,5 L0,9 Z" fill="#dc2626"/>
    </marker>
    <marker id="arrGreen" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
      <path d="M0,1 L9,5 L0,9 Z" fill="#16a34a"/>
    </marker>
  </defs>
  <rect width="900" height="540" fill="#0b1220" rx="12"/>
  <circle cx="95" cy="95" r="1.5" fill="#e2e8f0" opacity="0.7"/>
  <circle cx="810" cy="110" r="1.8" fill="#e2e8f0" opacity="0.6"/>
  <circle cx="760" cy="460" r="1.5" fill="#e2e8f0" opacity="0.6"/>
  <circle cx="140" cy="430" r="1.5" fill="#e2e8f0" opacity="0.5"/>
  <text x="450" y="42" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="800" fill="#f8fafc">Planetary Motion: Gravity &amp; Elliptical Orbits</text>
  <ellipse cx="450" cy="290" rx="95" ry="62" fill="none" stroke="#475569" stroke-width="1.5" stroke-dasharray="4 4"/>
  <ellipse cx="450" cy="290" rx="165" ry="105" fill="none" stroke="#475569" stroke-width="1.5" stroke-dasharray="5 5"/>
  <ellipse cx="450" cy="290" rx="245" ry="152" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="9 6"/>
  <ellipse cx="450" cy="290" rx="330" ry="200" fill="none" stroke="#64748b" stroke-width="1.5" stroke-dasharray="6 6"/>
  <circle cx="450" cy="290" r="46" fill="url(#sunGrad)" stroke="#fbbf24" stroke-width="3"/>
  <text x="450" y="297" text-anchor="middle" font-family="system-ui,sans-serif" font-size="18" font-weight="800" fill="#78350f">SUN</text>
  <g>
    <animateTransform attributeName="transform" type="rotate" from="0 450 290" to="360 450 290" dur="8s" repeatCount="indefinite"/>
    <circle cx="545" cy="290" r="8" fill="#cbd5e1"/>
    <text x="545" y="314" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="700" fill="#cbd5e1">Mercury</text>
  </g>
  <g>
    <animateTransform attributeName="transform" type="rotate" from="120 450 290" to="480 450 290" dur="12s" repeatCount="indefinite"/>
    <circle cx="615" cy="290" r="12" fill="#fdba74"/>
    <text x="615" y="318" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="700" fill="#fed7aa">Venus</text>
  </g>
  <g>
    <animateTransform attributeName="transform" type="rotate" from="0 450 290" to="360 450 290" dur="16s" repeatCount="indefinite"/>
    <line x1="205" y1="290" x2="395" y2="290" stroke="#ef4444" stroke-width="3.5" marker-end="url(#arrRed)"/>
    <line x1="205" y1="290" x2="205" y2="185" stroke="#22c55e" stroke-width="3.5" marker-end="url(#arrGreen)"/>
    <circle cx="205" cy="290" r="20" fill="url(#earthGrad)" stroke="#93c5fd" stroke-width="2"/>
    <path d="M196,283 Q205,277 214,285 Q210,296 200,295 Z" fill="#4ade80" opacity="0.9"/>
    <rect x="242" y="256" width="128" height="24" rx="6" fill="#1e293b" stroke="#ef4444"/>
    <text x="306" y="272" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#fca5a5">Gravity (Inward)</text>
    <rect x="128" y="150" width="154" height="24" rx="6" fill="#1e293b" stroke="#22c55e"/>
    <text x="205" y="166" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#86efac">Forward Velocity</text>
    <text x="205" y="328" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" font-weight="800" fill="#93c5fd">Earth</text>
  </g>
  <g>
    <animateTransform attributeName="transform" type="rotate" from="210 450 290" to="570 450 290" dur="22s" repeatCount="indefinite"/>
    <circle cx="780" cy="290" r="14" fill="#f87171" stroke="#fca5a5" stroke-width="1.5"/>
    <text x="780" y="320" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#fecaca">Mars</text>
  </g>
</svg>`;
  }

  if (/\b(apple|tree|fall|falling|free fall)\b/.test(lower)) {
    return `<svg viewBox="0 0 900 540" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="arrRedFall" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
      <path d="M0,1 L9,5 L0,9 Z" fill="#dc2626"/>
    </marker>
    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#eff6ff"/>
      <stop offset="100%" stop-color="#f8fafc"/>
    </linearGradient>
  </defs>
  <rect width="900" height="540" fill="url(#skyGrad)" rx="12"/>
  <rect x="0" y="455" width="900" height="85" fill="#bbf7d0"/>
  <line x1="0" y1="455" x2="900" y2="455" stroke="#16a34a" stroke-width="3"/>
  <text x="450" y="40" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="800" fill="#0f172a">Free Fall Under Gravity (g = 9.8 m/s²)</text>
  <rect x="210" y="210" width="52" height="245" rx="8" fill="#92400e"/>
  <circle cx="236" cy="175" r="88" fill="#22c55e" stroke="#15803d" stroke-width="2.5"/>
  <circle cx="178" cy="205" r="56" fill="#16a34a"/>
  <circle cx="298" cy="200" r="60" fill="#16a34a"/>
  <path d="M260,210 Q340,195 390,215" fill="none" stroke="#78350f" stroke-width="10" stroke-linecap="round"/>
  <line x1="370" y1="230" x2="370" y2="435" stroke="#94a3b8" stroke-width="2" stroke-dasharray="6 6"/>
  <g>
    <animateTransform attributeName="transform" type="translate" values="0,0; 0,195; 0,195" keyTimes="0;0.75;1" dur="2.6s" repeatCount="indefinite"/>
    <circle cx="370" cy="242" r="18" fill="#dc2626" stroke="#991b1b" stroke-width="2"/>
    <path d="M370,224 Q375,214 382,216" fill="none" stroke="#15803d" stroke-width="3" stroke-linecap="round"/>
    <line x1="370" y1="264" x2="370" y2="322" stroke="#dc2626" stroke-width="3.5" marker-end="url(#arrRedFall)"/>
    <rect x="396" y="274" width="136" height="26" rx="6" fill="#ffffff" stroke="#fca5a5"/>
    <text x="464" y="292" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" font-weight="700" fill="#dc2626">Gravity Pull (mg)</text>
  </g>
  <rect x="570" y="160" width="260" height="145" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
  <text x="700" y="192" text-anchor="middle" font-family="system-ui,sans-serif" font-size="15" font-weight="800" fill="#0f172a">Key Physics</text>
  <text x="590" y="222" font-family="system-ui,sans-serif" font-size="13" fill="#334155">• Earth pulls apple downward</text>
  <text x="590" y="248" font-family="system-ui,sans-serif" font-size="13" fill="#334155">• Acceleration g = 9.8 m/s²</text>
  <text x="590" y="274" font-family="system-ui,sans-serif" font-size="13" fill="#334155">• Speed increases every second</text>
</svg>`;
  }

  return null;
}

function lessonFrames(raw: unknown, reply: string, topicHint = ''): DrawingFrame[] {
  const obj = typeof raw === 'string' ? JSON.parse(stripCodeFences(raw)) as Record<string, unknown> : raw as Record<string, unknown>;

  const templateSvg = buildTopicTemplateSvg(topicHint);
  if (templateSvg) {
    return [{ actions: [], svgMarkup: templateSvg, spokenPart: reply, delayMs: 2400 }];
  }

  const svgMarkup = sanitizeSvgMarkup(obj?.svgDiagram ?? obj?.svgMarkup);
  if (svgMarkup && svgMarkup.length >= 900) {
    const estimatedMs = Math.max(2000, Math.min(8000, reply.split(/\s+/).filter(Boolean).length * 380));
    return [{ actions: [], svgMarkup, spokenPart: reply, delayMs: estimatedMs }];
  }

  const fallbackTemplate = buildTopicTemplateSvg(`${topicHint} ${reply}`);
  if (fallbackTemplate) {
    return [{ actions: [], svgMarkup: fallbackTemplate, spokenPart: reply, delayMs: 2400 }];
  }
  if (svgMarkup) {
    const estimatedMs = Math.max(2000, Math.min(8000, reply.split(/\s+/).filter(Boolean).length * 380));
    return [{ actions: [], svgMarkup, spokenPart: reply, delayMs: estimatedMs }];
  }

  const supplied = Array.isArray(obj?.drawingFrames) ? obj.drawingFrames : [];
  const allowed = new Set(['clear', 'drawArrow', 'drawLine', 'drawCircle', 'drawRect', 'drawText', 'highlight']);
  const normalizeColor = (c: unknown): string => {
    if (typeof c !== 'string' || !c.trim()) return '#0f172a';
    const trimmed = c.trim();
    const lower = trimmed.toLowerCase();
    if (lower === 'white' || lower === '#fff' || lower === '#ffffff') return '#0f172a';
    return trimmed;
  };
  const frames = supplied.slice(0, 8).map((frame: unknown) => {
    const f = frame as Record<string, unknown>;
    const frameSvg = sanitizeSvgMarkup(f.svgMarkup);
    const actions = (Array.isArray(f.actions) ? f.actions : []).slice(0, 14).filter((a: unknown) => !!a && typeof a === 'object' && allowed.has((a as DrawingAction).type)).map((a: unknown) => {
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
        color: normalizeColor(item.color),
      } as DrawingAction;
    });
    const spokenPart = typeof f.spokenPart === 'string' ? f.spokenPart.slice(0, 250) : '';
    const estimatedSpeechMs = spokenPart.trim().split(/\s+/).filter(Boolean).length * 420;
    return { actions, ...(frameSvg ? { svgMarkup: frameSvg } : {}), spokenPart, delayMs: Math.max(1200, Math.min(8000, estimatedSpeechMs || Number(f.delayMs) || 1800)) };
  }).filter((f) => f.actions.length || f.svgMarkup);
  if (frames.length) return frames;
  const words = reply.split(/\s+/).filter(Boolean);
  const chunks = [words.slice(0, 10).join(' '), words.slice(10, 20).join(' '), words.slice(20, 30).join(' ')].filter(Boolean);
  return chunks.map((part, index) => ({ actions: [{ type: index === 0 ? 'drawCircle' : 'drawArrow', x: 200 + index * 140, y: 350, x2: 370 + index * 140, y2: 350, radius: 55, color: '#0f172a' } as DrawingAction], spokenPart: part, delayMs: Math.max(1400, part.split(' ').length * 420) }));
}

function cleanAudioMime(mimeType: string): string {
  const base = mimeType.split(';')[0]?.trim().toLowerCase() || 'audio/webm';
  const supported = new Set(['audio/webm', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/mpeg', 'audio/aac']);
  return supported.has(base) ? base : 'audio/webm';
}

function buildLlmSystemPrompt(input: RespondRequestInput): string {
  const gradeRule =
    input.learningLevel === '4_7'
      ? 'Student is in Classes 4-7: use simple intuitive words (Higher, Lower, Farther, Downward pull). Avoid formulas or m/s^2 jargon.'
      : 'Student is in Classes 8-12: use concise quantitative terms (Range, Max Height, degrees, metres, m/s).';

  const langRule = 'Detect the language of the latest student message and answer in that language. Use the selected language only if the message has no clear language.';

  return `You are ChalkTalk, a concise, friendly Socratic tutor for Indian K-12 students.
Understand everyday Hindi (Devanagari or Roman), Indian English, and code-switched Hinglish.
Current lesson topic: ${input.currentConcept ?? 'none'}. A short follow-up such as "how?" or "yes" refers to the current topic and previous question. Continue that lesson.
Synonyms: "fekna"/"phekna"/"throw"/"launch"/"maro" -> create_simulation; "aadhi"/"aadha"/"half" -> multiply 0.5; "doguni"/"dugni"/"double" -> multiply 2.

CRITICAL RULES:
1. Output ONLY valid JSON matching the schema below. No markdown fences.
2. NEVER invent missing numbers for simulation commands. If the student says "Speed badhao" without an amount, set action_type="clarify", ambiguity.is_ambiguous=true, and ask "Speed kitni badhani hai?".
3. If a number is ambiguous (e.g., "15 or 50", "15 ya 50"), set action_type="clarify", ambiguity.is_ambiguous=true, ambiguity.candidates=[15, 50], and ask for confirmation.
4. Physics bounds: speed_mps > 0 (<= 1000), 0 < angle_deg <= 90, gravity_mps2 > 0 (<= 200). If violated (e.g., gravity 0), set action_type="clarify" and ask for a valid positive value.
5. Keep "spoken_reply" STRICTLY UNDER 10 WORDS (max 9 words).
6. For projectile motion simulation commands or Socratic answers about the simulation, set concept="projectile_motion" and use create_simulation, modify_parameter, clarify, or answer_socratic.
7. Teach ANY school concept the student asks about, including follow-up questions. For a conceptual explanation use action_type="unsupported" as a non-simulation lesson, set concept to the topic, and give a helpful 2-4 sentence explanation. Never tell the student that you only teach projectile motion.
8. For conceptual lessons (action_type="unsupported"), return "svgDiagram": a rich, colorful, textbook-quality <svg viewBox='0 0 900 540' xmlns='http://www.w3.org/2000/svg'> string (use single quotes ' for all SVG attributes so JSON stays valid) with a clear title, <defs> gradients & arrow <marker>s, crisp detailed vector illustrations (planets, cells, organs, trees, circuits, lenses, waves), white-pill backed labels (<rect rx='6' fill='#ffffff'/> behind <text>) so labels never overlap lines, and <animateTransform> where motion helps. Keep "drawingFrames": [] when svgDiagram is provided.
9. Match the language and script of the student's latest utterance. English question -> English answer. Hindi question -> Hindi answer. Preserve other languages too. The language selector is only a fallback hint.
10. ${gradeRule}
11. ${langRule}

Socratic 4-Bucket Classification (when activeQuestion is present and student is answering it):
- "causal_mechanism": identifies physical cause (e.g. downward pull / gravity acceleration kam hua) -> is_resolved=true, brief praise.
- "circular_restatement": repeats premise ("kyunki gravity half ki") -> is_resolved=false, probe mechanism.
- "known_misconception": e.g. "ball halki ho gayi" (mass confusion) -> is_resolved=false, gentle counter-prompt.
- "unclear_audio": unintelligible/off-topic -> is_resolved=false, ask to repeat unclear part.

JSON Schema:
{
  "action_type": "create_simulation | modify_parameter | clarify | answer_socratic | unsupported",
  "concept": "string (use projectile_motion for projectile simulations)",
  "learning_level": "${input.learningLevel}",
  "parameters": { "speed_mps": number, "angle_deg": number, "gravity_mps2": number } | null,
  "delta": { "param": "speed_mps | angle_deg | gravity_mps2", "operation": "set | multiply | add", "value": number } | null,
  "ambiguity": { "is_ambiguous": boolean, "field": "speed_mps | angle_deg | gravity_mps2 | unclear_speech | null", "candidates": number[], "question": string | null },
  "socratic": { "bucket": "causal_mechanism | circular_restatement | known_misconception | unclear_audio", "feedback": string, "next_question": string | null, "is_resolved": boolean } | null,
  "spoken_reply": "string (strictly under 10 words)",
  "explanation": "string | null (2-4 concise sentences for conceptual lessons)",
  "svgDiagram": "string | null (complete <svg viewBox='0 0 900 540' xmlns='http://www.w3.org/2000/svg'>...</svg> for conceptual lessons)",
  "drawingFrames": []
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

function shouldRetryOrFallback(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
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
  return { action: parseStructuredAction(raw, input.learningLevel), model: NVIDIA_LLM_MODEL, raw };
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
      const parsed = JSON.parse(stripCodeFences(generated.raw)) as { explanation?: unknown };
      const replyText = typeof parsed.explanation === 'string' && parsed.explanation.trim() ? parsed.explanation.trim() : generated.action.spoken_reply;
      return { action: generated.action, replyText, drawingFrames: lessonFrames(parsed, replyText, input.transcript), audioBase64: null, audioMime: null, source: 'nvidia', model: generated.model };
    } catch (error) {
      console.warn('[chalktalk] NVIDIA LLM failed:', error instanceof Error ? error.message : 'unknown error');
    }
  }
  if (!key) {
    const action = fallbackAction(input);
    return {
      action,
      replyText: action.spoken_reply,
      audioBase64: null,
      audioMime: null,
      source: 'local_fallback',
      model: 'local_fallback',
      drawingFrames: lessonFrames({}, action.spoken_reply),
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
  let usedModel = GEMINI_LLM_MODEL;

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
        if (shouldRetryOrFallback(response.status)) continue;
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
      return { action: generated.action, replyText, drawingFrames: lessonFrames(parsed, replyText, input.transcript), audioBase64: null, audioMime: null, source: 'nvidia', model: generated.model };
    } catch (error) {
      console.warn('[chalktalk] NVIDIA fallback failed:', error instanceof Error ? error.message : 'unknown error');
    }
  }

  if (!rawJsonText) {
    const action = fallbackAction(input);
    return {
      action,
      replyText: action.spoken_reply,
      audioBase64: null,
      audioMime: null,
      source: 'local_fallback',
      model: 'local_fallback',
      drawingFrames: lessonFrames({}, action.spoken_reply, input.transcript),
    };
  }

  const action = parseStructuredAction(rawJsonText, input.learningLevel);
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

  return {
    action,
    replyText,
    audioBase64: null,
    audioMime: null,
    source: 'gemini',
    model: usedModel,
    drawingFrames: lessonFrames(rawJsonText, replyText, input.transcript),
  };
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

