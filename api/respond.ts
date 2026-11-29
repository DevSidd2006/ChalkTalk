import type { VercelRequest, VercelResponse } from '@vercel/node';
import type {
  LanguagePreference,
  LearningLevel,
  PendingClarification,
  ProjectileParams,
  StructuredAction,
} from '../src/contracts/chalktalk.ts';
import { runLocalFallback } from '../src/nlu/localFallback.ts';
import { parseStructuredAction } from '../src/nlu/parser.ts';
import { buildSystemPrompt, buildUserPrompt } from '../src/nlu/prompts.ts';
import { applyApiHeaders } from '../src/server/cors.ts';

interface RespondRequestBody {
  transcript?: unknown;
  learningLevel?: unknown;
  language?: unknown;
  currentParams?: unknown;
  pendingClarification?: unknown;
  activeQuestion?: unknown;
}

function normalizeLevel(val: unknown): LearningLevel {
  return val === '4_7' ? '4_7' : '8_12';
}

function normalizeLanguage(val: unknown): LanguagePreference {
  return val === 'hi' || val === 'en' ? val : 'hinglish';
}

async function callGeminiNlu(
  transcript: string,
  learningLevel: LearningLevel,
  language: LanguagePreference,
  currentParams: ProjectileParams | null,
  pendingClarification: PendingClarification | null,
  activeQuestion: string | null,
  apiKey: string
): Promise<StructuredAction | null> {
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  const ctx = { learningLevel, language, currentParams, pendingClarification, activeQuestion };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: buildSystemPrompt(ctx) }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: buildUserPrompt(transcript, ctx) }],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    }),
    signal: AbortSignal.timeout(12000),
  });

  if (!response.ok) return null;

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) return null;

  return parseStructuredAction(rawText, learningLevel);
}

async function synthesizeSarvamTts(
  text: string,
  language: LanguagePreference,
  sarvamKey: string
): Promise<{ audioBase64: string; audioMime: string } | null> {
  try {
    const response = await fetch('https://api.sarvam.ai/text-to-speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': sarvamKey,
      },
      body: JSON.stringify({
        text,
        target_language_code: language === 'en' ? 'en-IN' : 'hi-IN',
        model: 'bulbul:v3',
        pace: 1.0,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) return null;

    const data = (await response.json()) as { audios?: string[] };
    const audioBase64 = data.audios?.[0];
    if (!audioBase64) return null;

    return { audioBase64, audioMime: 'audio/wav' };
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!applyApiHeaders(req, res)) return;

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const body = (req.body ?? {}) as RespondRequestBody;
  if (typeof body.transcript !== 'string' || !body.transcript.trim()) {
    res.status(400).json({ error: 'MISSING_TRANSCRIPT' });
    return;
  }

  const transcript = body.transcript.trim();
  const learningLevel = normalizeLevel(body.learningLevel);
  const language = normalizeLanguage(body.language);
  const currentParams =
    body.currentParams && typeof body.currentParams === 'object'
      ? (body.currentParams as ProjectileParams)
      : null;
  const pendingClarification =
    body.pendingClarification && typeof body.pendingClarification === 'object'
      ? (body.pendingClarification as PendingClarification)
      : null;
  const activeQuestion = typeof body.activeQuestion === 'string' ? body.activeQuestion : null;

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  let action: StructuredAction | null = null;

  if (geminiKey) {
    try {
      action = await callGeminiNlu(
        transcript,
        learningLevel,
        language,
        currentParams,
        pendingClarification,
        activeQuestion,
        geminiKey
      );
    } catch {
      action = null;
    }
  }

  if (!action) {
    action = runLocalFallback({
      transcript,
      learningLevel,
      language,
      currentParams,
      pendingClarification,
      activeQuestion,
    });
  }

  const sarvamKey = process.env.SARVAM_API_KEY?.trim();
  const tts =
    sarvamKey && action.spoken_reply
      ? await synthesizeSarvamTts(action.spoken_reply, language, sarvamKey)
      : null;

  res.status(200).json({
    action,
    ...(tts ? { audioBase64: tts.audioBase64, audioMime: tts.audioMime } : {}),
  });
}
