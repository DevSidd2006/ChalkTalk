import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import type {
  LanguagePreference,
  LearningLevel,
  PendingClarification,
  ProjectileParams,
} from './src/contracts/chalktalk';
import {
  generateTutorResponse,
  synthesizeSpeechWithFish,
  synthesizeSpeechWithGemini,
  transcribeAudioWithFallback,
} from './src/server/geminiVoice';
import { mintLiveToken } from './src/server/liveToken';

async function readRawBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = (await readRawBody(req)).toString('utf-8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function parseMultipartAudio(body: Buffer, boundary: string): {
  audioBase64: string;
  mimeType: string;
  language: LanguagePreference;
} {
  const delim = `--${boundary}`;
  const endDelim = `${delim}--`;
  let start = body.indexOf(delim, 0);
  let audioBase64 = '';
  let mimeType = 'audio/webm';
  let language: LanguagePreference = 'hinglish';

  while (start !== -1) {
    const headerEnd = body.indexOf('\r\n\r\n', start);
    if (headerEnd === -1) break;
    const headerBlock = body.subarray(start + delim.length + 2, headerEnd).toString('utf-8');
    const nameMatch = headerBlock.match(/name="([^"]*)"/i);
    const name = nameMatch?.[1] ?? '';
    const headers: Record<string, string> = {};
    for (const line of headerBlock.split('\r\n')) {
      const idx = line.indexOf(':');
      if (idx !== -1) headers[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
    }
    const dataStart = headerEnd + 4;
    const nextDelim = body.indexOf(delim, dataStart);
    const dataEnd = nextDelim === -1 ? body.indexOf(endDelim, dataStart) : nextDelim;
    const data = dataEnd === -1 ? body.subarray(dataStart) : body.subarray(dataStart, Math.max(dataStart, dataEnd - 2));

    if (name === 'audio' || name === 'file') {
      audioBase64 = data.toString('base64');
      mimeType = headers['content-type']?.split(';')[0]?.trim() || 'audio/webm';
    } else if (name === 'language') {
      const lang = data.toString('utf-8').trim();
      language = lang === 'hi' ? 'hi' : lang === 'en' ? 'en' : 'hinglish';
    }
    if (nextDelim === -1) break;
    start = nextDelim;
  }

  return { audioBase64, mimeType, language };
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

/**
 * Serves /api/stt, /api/respond, /api/tts, and /api/live-token during `vite dev`.
 */
function apiDevPlugin(apiKey: string | undefined, nvidiaApiKey: string | undefined, fishApiKey: string | undefined, sarvamApiKey: string | undefined): Plugin {
  return {
    name: 'chalktalk-api-dev',
    configureServer(server) {
      server.middlewares.use('/api', (req, res, next) => {
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
          res.end();
          return;
        }

        const route = (req.url ?? '').split('?')[0];
        if (req.method !== 'POST') {
          next();
          return;
        }

        if (route === '/live-token') {
          void mintLiveToken(apiKey)
            .then((result) => {
              sendJson(
                res,
                result.ok ? 200 : result.status,
                result.ok ? { token: result.token, model: result.model } : { error: result.error }
              );
            })
            .catch(() => sendJson(res, 500, { error: 'LIVE_TOKEN_FAILED' }));
          return;
        }

        if (route === '/stt') {
          const contentType = req.headers['content-type'] ?? '';
          void readRawBody(req)
            .then(async (raw) => {
              let audioBase64 = '';
              let mimeType = 'audio/webm';
              let language: LanguagePreference = 'hinglish';

              if (raw.length > 12 * 1024 * 1024) {
                sendJson(res, 413, { error: 'AUDIO_TOO_LARGE' });
                return;
              }

              if (contentType.startsWith('application/octet-stream') || contentType.startsWith('audio/')) {
                if (raw.length > 8 * 1024 * 1024) {
                  sendJson(res, 413, { error: 'AUDIO_TOO_LARGE' });
                  return;
                }
                const query = new URL(req.url ?? '', 'http://localhost').searchParams;
                audioBase64 = raw.toString('base64');
                mimeType = query.get('mimeType') ?? (contentType.startsWith('audio/') ? contentType.split(';')[0] : 'audio/webm');
                const lang = query.get('language');
                language = lang === 'hi' ? 'hi' : lang === 'en' ? 'en' : 'hinglish';
              } else if (contentType.startsWith('multipart/form-data')) {
                const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
                const boundary = boundaryMatch?.[1] ?? boundaryMatch?.[2];
                if (boundary) {
                  ({ audioBase64, mimeType, language } = parseMultipartAudio(raw, boundary));
                }
              } else {
                const body = JSON.parse(raw.toString('utf-8') || '{}') as Record<string, unknown>;
                audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
                mimeType = typeof body.mimeType === 'string' && body.mimeType.trim() ? body.mimeType.trim() : 'audio/webm';
                language = body.language === 'hi' ? 'hi' : body.language === 'en' ? 'en' : 'hinglish';
              }

              if (!audioBase64) {
                sendJson(res, 400, { error: 'MISSING_AUDIO_PART' });
                return;
              }
              const result = await transcribeAudioWithFallback(
                { audioBase64, mimeType, language },
                { sarvam: sarvamApiKey, gemini: apiKey, nvidia: nvidiaApiKey }
              );
              if (!result.ok) {
                // Keep diagnostics server-side; never include keys or audio content.
                console.warn(`[chalktalk] STT failed: ${result.error}${result.detail ? ` — ${result.detail}` : ''}`);
                sendJson(res, result.status, { error: result.error, detail: result.detail });
                return;
              }
              sendJson(res, 200, { transcript: result.transcript, model: result.model });
            })
            .catch(() => sendJson(res, 500, { error: 'STT_FAILED' }));
          return;
        }

        if (route === '/respond') {
          void readJsonBody(req)
            .then(async (body) => {
              const transcript = typeof body.transcript === 'string' ? body.transcript : String(body.transcript ?? '');
              if (!transcript.trim()) {
                sendJson(res, 400, { error: 'EMPTY_TRANSCRIPT' });
                return;
              }
              const learningLevel: LearningLevel = body.learningLevel === '4_7' ? '4_7' : '8_12';
              const language: LanguagePreference =
                body.language === 'hi' ? 'hi' : body.language === 'en' ? 'en' : 'hinglish';
              const result = await generateTutorResponse(
                {
                  transcript,
                  learningLevel,
                  language,
                  currentParams: (body.currentParams as ProjectileParams | null | undefined) ?? null,
                  pendingClarification: (body.pendingClarification as PendingClarification | null | undefined) ?? null,
                  activeQuestion: typeof body.activeQuestion === 'string' && body.activeQuestion ? body.activeQuestion : null,
                  currentConcept: typeof body.currentConcept === 'string' ? body.currentConcept : null,
                },
                apiKey,
                { nvidiaKey: nvidiaApiKey, fishKey: fishApiKey }
              );
              sendJson(res, 200, result);
            })
            .catch(() => sendJson(res, 500, { error: 'RESPOND_FAILED' }));
          return;
        }

        if (route === '/tts') {
          void readJsonBody(req)
            .then(async (body) => {
              const text = typeof body.text === 'string' ? body.text.trim() : '';
              if (!text) {
                sendJson(res, 400, { error: 'EMPTY_TEXT' });
                return;
              }
              const tts = (await synthesizeSpeechWithFish(text, fishApiKey)) ??
                (await synthesizeSpeechWithGemini(text, apiKey));
              if (!tts) {
                sendJson(res, 503, { error: 'TTS_UNAVAILABLE' });
                return;
              }
              sendJson(res, 200, tts);
            })
            .catch(() => sendJson(res, 500, { error: 'TTS_FAILED' }));
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [
      react(),
      apiDevPlugin(
        env.GEMINI_API_KEY ?? process.env.GEMINI_API_KEY,
        env.NVIDIA_NIM_API_KEY ?? process.env.NVIDIA_NIM_API_KEY,
        env.FISH_AUDIO_API_KEY ?? process.env.FISH_AUDIO_API_KEY,
        env.SARVAM_API_KEY ?? process.env.SARVAM_API_KEY
      ),
    ],
    server: {
      watch: {
        ignored: ['**/*.tmpdir/**', '**/*.tmp'],
      },
    },
    test: {
      globals: true,
      environment: 'node',
    },
  };
});
