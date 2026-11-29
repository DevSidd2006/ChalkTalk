import type { VercelRequest, VercelResponse } from '@vercel/node';
import type {
  LanguagePreference,
  LearningLevel,
  PendingClarification,
  ProjectileParams,
} from '../src/contracts/chalktalk.ts';
import { applyApiHeaders } from '../src/server/cors.ts';
import { generateTutorResponse } from '../src/server/geminiVoice.ts';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!applyApiHeaders(req, res)) return;
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const transcript = typeof body.transcript === 'string' ? body.transcript : String(body.transcript ?? '');
  if (!transcript.trim()) {
    res.status(400).json({ error: 'EMPTY_TRANSCRIPT' });
    return;
  }

  const learningLevel: LearningLevel = body.learningLevel === '4_7' ? '4_7' : '8_12';
  const language: LanguagePreference =
    body.language === 'hi' ? 'hi' : body.language === 'en' ? 'en' : 'hinglish';
  const currentParams = (body.currentParams as ProjectileParams | null | undefined) ?? null;
  const pendingClarification = (body.pendingClarification as PendingClarification | null | undefined) ?? null;
  const activeQuestion = typeof body.activeQuestion === 'string' && body.activeQuestion ? body.activeQuestion : null;

  const result = await generateTutorResponse(
    {
      transcript,
      learningLevel,
      language,
      currentParams,
      pendingClarification,
      activeQuestion,
      currentConcept: typeof body.currentConcept === 'string' ? body.currentConcept : null,
    },
    process.env.GEMINI_API_KEY,
    { nvidiaKey: process.env.NVIDIA_NIM_API_KEY, fishKey: process.env.FISH_AUDIO_API_KEY }
  );

  res.status(200).json(result);
}
