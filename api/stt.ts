import type { VercelRequest, VercelResponse } from '@vercel/node';
import Busboy from 'busboy';
import { applyApiHeaders } from '../src/server/cors.ts';

export const config = {
  api: {
    bodyParser: false,
  },
};

const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // 5 MB cap

interface ParsedUpload {
  buffer: Buffer;
  mimeType: string;
  filename: string;
  language: string;
}

function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a')) return 'mp4';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('wav')) return 'wav';
  return 'webm';
}

function parseMultipartAudio(req: VercelRequest): Promise<ParsedUpload> {
  return new Promise((resolve, reject) => {
    const busboy = Busboy({
      headers: req.headers,
      limits: {
        fileSize: MAX_AUDIO_BYTES,
        files: 1,
      },
    });

    const chunks: Buffer[] = [];
    let mimeType = 'audio/webm';
    let filename = 'recording.webm';
    let language = 'hinglish';
    let hasFile = false;
    let fileTooLarge = false;

    busboy.on('file', (_fieldname, file, info) => {
      hasFile = true;
      mimeType = info.mimeType || 'audio/webm';
      const ext = extensionForMime(mimeType);
      filename = info.filename && info.filename.includes('.') ? info.filename : `recording.${ext}`;

      file.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
      });

      file.on('limit', () => {
        fileTooLarge = true;
      });
    });

    busboy.on('field', (name, value) => {
      if (name === 'language' && typeof value === 'string') {
        language = value;
      }
    });

    busboy.on('finish', () => {
      if (fileTooLarge) {
        reject(new Error('AUDIO_TOO_LARGE'));
        return;
      }
      if (!hasFile || chunks.length === 0) {
        reject(new Error('MISSING_AUDIO'));
        return;
      }
      resolve({
        buffer: Buffer.concat(chunks),
        mimeType,
        filename,
        language,
      });
    });

    busboy.on('error', (err) => {
      reject(err);
    });

    req.pipe(busboy);
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!applyApiHeaders(req, res)) return;

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const sarvamKey = process.env.SARVAM_API_KEY?.trim();
  if (!sarvamKey) {
    res.status(503).json({ error: 'STT_UNAVAILABLE', message: 'Speech service not configured.' });
    return;
  }

  let upload: ParsedUpload;
  try {
    upload = await parseMultipartAudio(req);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INVALID_UPLOAD';
    const status = code === 'AUDIO_TOO_LARGE' ? 413 : 400;
    res.status(status).json({ error: code });
    return;
  }

  try {
    const formData = new FormData();
    const audioBlob = new Blob([new Uint8Array(upload.buffer)], { type: upload.mimeType });
    formData.append('file', audioBlob, upload.filename);
    formData.append('model', 'saaras:v3');
    formData.append('mode', 'codemix');
    formData.append(
      'language_code',
      upload.language === 'en' ? 'en-IN' : upload.language === 'hi' ? 'hi-IN' : 'unknown'
    );

    const response = await fetch('https://api.sarvam.ai/speech-to-text', {
      method: 'POST',
      headers: {
        'api-subscription-key': sarvamKey,
      },
      body: formData,
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      res.status(502).json({ error: 'STT_PROVIDER_ERROR' });
      return;
    }

    const data = (await response.json()) as {
      transcript?: string;
      language_probability?: number;
    };

    const transcript = typeof data.transcript === 'string' ? data.transcript.trim() : '';
    const confidence =
      typeof data.language_probability === 'number' ? data.language_probability : transcript ? 0.9 : 0;

    res.status(200).json({ transcript, confidence });
  } catch {
    res.status(504).json({ error: 'STT_TIMEOUT' });
  }
}
