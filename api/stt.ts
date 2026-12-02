import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { LanguagePreference } from '../src/contracts/chalktalk.js';
import { applyApiHeaders } from '../src/server/cors.js';
import { transcribeAudioWithFallback } from '../src/server/geminiVoice.js';
import { enforceRateLimit } from '../src/server/rateLimit.js';

function parseLanguage(raw: unknown): LanguagePreference {
  if (raw === 'hi') return 'hi';
  if (raw === 'en') return 'en';
  return 'hinglish';
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!applyApiHeaders(req, res)) return;
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }
  if (!enforceRateLimit(req, res, 'stt', 10)) return;

  const contentType = (req.headers['content-type'] as string | undefined) ?? '';
  const contentLength = Number(req.headers['content-length'] ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 12 * 1024 * 1024) {
    res.status(413).json({ error: 'AUDIO_TOO_LARGE' });
    return;
  }
  let audioBase64 = '';
  let mimeType = 'audio/webm';
  let language: LanguagePreference = 'hinglish';

  if (contentType.includes('application/json')) {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    mimeType = typeof body.mimeType === 'string' && body.mimeType.trim() ? body.mimeType.trim() : 'audio/webm';
    language = parseLanguage(body.language);
  } else if (contentType.startsWith('application/octet-stream') || contentType.startsWith('audio/')) {
    const body = Buffer.isBuffer(req.body)
      ? req.body
      : req.body instanceof Uint8Array
        ? Buffer.from(req.body)
        : null;
    if (!body) {
      res.status(400).json({ error: 'INVALID_AUDIO_BODY' });
      return;
    }
    if (body.length > 8 * 1024 * 1024) {
      res.status(413).json({ error: 'AUDIO_TOO_LARGE' });
      return;
    }
    audioBase64 = body.toString('base64');
    const queryMime = req.query.mimeType;
    mimeType = typeof queryMime === 'string' ? queryMime : contentType.startsWith('audio/') ? contentType.split(';')[0] : 'audio/webm';
    language = parseLanguage(req.query.language);
  } else if (contentType.startsWith('multipart/form-data')) {
    const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
    const boundary = boundaryMatch?.[1] ?? boundaryMatch?.[2];
    if (!boundary || !Buffer.isBuffer(req.body)) {
      res.status(400).json({ error: 'INVALID_MULTIPART_BODY' });
      return;
    }
    const parts = parseMultipart(req.body, boundary);
    const audioPart = parts.find((p) => p.name === 'audio' || p.name === 'file');
    const langPart = parts.find((p) => p.name === 'language');
    if (langPart?.data) {
      language = parseLanguage(langPart.data.toString('utf-8').trim());
    }
    if (audioPart?.data) {
      audioBase64 = audioPart.data.toString('base64');
      mimeType = audioPart.headers['content-type']?.split(';')[0]?.trim() || 'audio/webm';
    }
  } else {
    res.status(400).json({ error: 'UNSUPPORTED_CONTENT_TYPE' });
    return;
  }

  if (!audioBase64) {
    res.status(400).json({ error: 'MISSING_AUDIO_PART' });
    return;
  }
  if (audioBase64.length > 16 * 1024 * 1024) {
    res.status(413).json({ error: 'AUDIO_TOO_LARGE' });
    return;
  }

  const result = await transcribeAudioWithFallback(
    { audioBase64, mimeType, language },
    { sarvam: process.env.SARVAM_API_KEY, gemini: process.env.GEMINI_API_KEY, nvidia: process.env.NVIDIA_NIM_API_KEY }
  );

  if (!result.ok) {
    res.status(result.status).json({ error: result.error, detail: result.detail });
    return;
  }

  res.status(200).json({ transcript: result.transcript, model: result.model });
}

function parseMultipart(body: Buffer, boundary: string): Array<{
  name: string | null;
  headers: Record<string, string>;
  data: Buffer | null;
}> {
  const parts: Array<{ name: string | null; headers: Record<string, string>; data: Buffer | null }> = [];
  const delim = `--${boundary}`;
  const endDelim = `${delim}--`;
  let start = body.indexOf(delim, 0);
  while (start !== -1) {
    const headerEnd = body.indexOf('\r\n\r\n', start);
    if (headerEnd === -1) break;
    const headerBlock = body.subarray(start + delim.length + 2, headerEnd).toString('utf-8');
    const headers: Record<string, string> = {};
    const nameMatch = headerBlock.match(/name="([^"]*)"/i);
    for (const line of headerBlock.split('\r\n')) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      headers[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
    }
    const dataStart = headerEnd + 4;
    const nextDelim = body.indexOf(delim, dataStart);
    const dataEnd = nextDelim === -1 ? body.indexOf(endDelim, dataStart) : nextDelim;
    const data = dataEnd === -1 ? body.subarray(dataStart) : body.subarray(dataStart, Math.max(dataStart, dataEnd - 2));
    parts.push({
      name: nameMatch ? nameMatch[1] : null,
      headers,
      data: data.length ? data : null,
    });
    if (nextDelim === -1) break;
    start = nextDelim;
  }
  return parts;
}
