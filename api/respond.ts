import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { LanguagePreference, LearningLevel } from '../src/contracts/chalktalk.ts';
import { applyApiHeaders } from '../src/server/cors.ts';
import { generateTutorResponse } from '../src/server/geminiVoice.ts';
import { enforceRateLimit } from '../src/server/rateLimit.ts';
import { makeLessonEvent } from '../src/server/streaming/lessonEventStream.ts';
import type { LessonEvent } from '../src/contracts/lessonEvents.ts';
import { parsePendingClarification, parseProjectileParams } from '../src/server/requestValidation.ts';

type StreamResponse = VercelResponse & { write: (chunk: string) => void };

function writeLessonEvent(res: StreamResponse, event: LessonEvent): void {
  res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!applyApiHeaders(req, res)) return;
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }
  if (!enforceRateLimit(req, res, 'respond', 30)) return;

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const stream = req.query?.stream === '1' || body.stream === true;
  const transcript = typeof body.transcript === 'string' ? body.transcript : String(body.transcript ?? '');
  if (!transcript.trim()) {
    res.status(400).json({ error: 'EMPTY_TRANSCRIPT' });
    return;
  }
  if (transcript.length > 4_000) {
    res.status(413).json({ error: 'TRANSCRIPT_TOO_LARGE' });
    return;
  }

  const learningLevel: LearningLevel = body.learningLevel === '4_7' ? '4_7' : '8_12';
  const language: LanguagePreference =
    body.language === 'hi' ? 'hi' : body.language === 'en' ? 'en' : 'hinglish';
  const currentParams = parseProjectileParams(body.currentParams);
  const pendingClarification = parsePendingClarification(body.pendingClarification);
  const activeQuestion = typeof body.activeQuestion === 'string' && body.activeQuestion
    ? body.activeQuestion.slice(0, 500)
    : null;
  const boardObjectIds = Array.isArray(body.boardObjectIds)
    ? [...new Set(body.boardObjectIds.filter((id): id is string => typeof id === 'string' && /^[a-zA-Z0-9_.:-]{1,80}$/.test(id)).slice(0, 100))]
    : [];

  const tutorInput = {
    transcript,
    learningLevel,
    language,
    currentParams,
    pendingClarification,
    activeQuestion,
    currentConcept: typeof body.currentConcept === 'string' ? body.currentConcept.slice(0, 120) : null,
    boardObjectIds,
  };

  if (stream) {
    const streamRes = res as StreamResponse;
    const sessionId = typeof body.sessionId === 'string' && body.sessionId.trim() ? body.sessionId.slice(0, 120) : 'ephemeral-session';
    const turnId = typeof body.turnId === 'string' && body.turnId.trim() ? body.turnId.slice(0, 120) : `turn-${Date.now()}`;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, max-age=0');
    res.setHeader('Connection', 'keep-alive');
    writeLessonEvent(streamRes, makeLessonEvent(sessionId, turnId, 0, 'turn.started', { protocol: '1.0' }));
    writeLessonEvent(streamRes, makeLessonEvent(sessionId, turnId, 1, 'transcript.ready', { transcript }));
    try {
      const result = await generateTutorResponse(tutorInput, process.env.GEMINI_API_KEY, { nvidiaKey: process.env.NVIDIA_NIM_API_KEY, fishKey: process.env.FISH_AUDIO_API_KEY });
      let sequence = 2;
      writeLessonEvent(streamRes, makeLessonEvent(sessionId, turnId, sequence++, 'lesson.plan', { concept: result.action.concept, actionType: result.action.action_type }));
      for (const [index, segment] of result.chalkScriptSegments.entries()) {
        writeLessonEvent(streamRes, makeLessonEvent(sessionId, turnId, sequence++, 'segment.ready', { id: `segment-${index}`, segment }));
      }
      writeLessonEvent(streamRes, makeLessonEvent(sessionId, turnId, sequence++, 'narration.ready', { text: result.replyText, language }));
      if (result.action.action_type === 'create_simulation' || result.action.action_type === 'modify_parameter' || result.action.action_type === 'create_concept_simulation' || result.action.action_type === 'modify_concept_parameter') {
        writeLessonEvent(streamRes, makeLessonEvent(sessionId, turnId, sequence++, 'computation.result', { action: result.action }));
      }
      writeLessonEvent(streamRes, makeLessonEvent(sessionId, turnId, sequence++, 'lesson.completed', { ...result }));
    } catch {
      writeLessonEvent(streamRes, makeLessonEvent(sessionId, turnId, 2, 'fatal.error', { error: 'LESSON_GENERATION_FAILED' }));
    }
    res.end();
    return;
  }

  try {
    const result = await generateTutorResponse(tutorInput, process.env.GEMINI_API_KEY, { nvidiaKey: process.env.NVIDIA_NIM_API_KEY, fishKey: process.env.FISH_AUDIO_API_KEY });
    res.status(200).json(result);
  } catch {
    res.status(503).json({ error: 'LESSON_GENERATION_FAILED' });
  }
}
