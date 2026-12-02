/**
 * ChalkTalk — TTS proxy (server-side)
 *
 * Proxies text-to-speech requests to Fish Audio or Sarvam so API keys stay
 * server-side and CORS is avoided.
 *
 * Expects POST body: { text, language?, provider? }
 *   provider: 'fish' | 'sarvam' (defaults to fish if key available, else sarvam)
 * Requires env vars: FISH_AUDIO_API_KEY or SARVAM_API_KEY
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { LanguagePreference } from '../src/contracts/chalktalk.js';
import { applyApiHeaders } from '../src/server/cors.js';
import { synthesizeSpeechWithGemini } from '../src/server/geminiVoice.js';
import { enforceRateLimit } from '../src/server/rateLimit.js';

const FISH_TTS_URL = 'https://api.fish.audio/v1/tts';
const SARVAM_TTS_URL = 'https://api.sarvam.ai/text-to-speech';

const LANG_TO_SARVAM: Record<string, string> = {
  hinglish: 'en-IN',
  hi: 'hi-IN',
  en: 'en-IN',
};

interface TtsRequestBody {
  text?: unknown;
  language?: unknown;
  provider?: unknown;
}

function parseLanguage(value: unknown): LanguagePreference {
  return value === 'hi' || value === 'en' || value === 'hinglish' ? value : 'hinglish';
}

function parseProvider(value: unknown): 'fish' | 'sarvam' | 'gemini' | undefined {
  return value === 'fish' || value === 'sarvam' || value === 'gemini' ? value : undefined;
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (!applyApiHeaders(req, res)) return;
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }
  if (!enforceRateLimit(req, res, 'tts', 30)) return;

  let body: TtsRequestBody;
  try {
    body = req.body && typeof req.body === 'object' ? req.body as TtsRequestBody : {};
  } catch {
    res.status(400).json({ error: 'INVALID_REQUEST_BODY' });
    return;
  }

  const { text } = body;
  const language = parseLanguage(body.language);
  const provider = parseProvider(body.provider);

  if (!text || typeof text !== 'string') {
    res.status(400).json({ error: 'TEXT_REQUIRED' });
    return;
  }
  if (text.length > 4_000) {
    res.status(413).json({ error: 'TEXT_TOO_LARGE' });
    return;
  }

  const fishKey = process.env.FISH_AUDIO_API_KEY;
  const sarvamKey = process.env.SARVAM_API_KEY;

  // Try Fish Audio first (if key available and provider not overridden to sarvam)
  if (fishKey && provider !== 'sarvam') {
    try {
      const response = await fetch(FISH_TTS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${fishKey}`,
          'Content-Type': 'application/json',
          model: 's2.1-pro-free',
        },
        body: JSON.stringify({
          text,
          format: 'mp3',
          mp3_bitrate: 64,
          normalize: true,
          latency: 'normal',
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (response.ok) {
        const arrayBuffer = await response.arrayBuffer();
        const base64 = Buffer.from(arrayBuffer).toString('base64');
        res.status(200).json({ audioBase64: base64, audioMime: 'audio/mpeg', provider: 'fish' });
        return;
      }
    } catch (error) {
      console.error('Fish Audio TTS error:', error);
    }
  }

  // Fall back to Sarvam Bulbul
  if (sarvamKey) {
    try {
      const response = await fetch(SARVAM_TTS_URL, {
        method: 'POST',
        headers: {
          'API-Subscription-Key': sarvamKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inputs: [text],
          target_language_code: LANG_TO_SARVAM[language] ?? 'en-IN',
          model: 'bulbul:v1',
          speaker: 'meera',
          pitch: 1,
          pace: 1.0,
          loudness: 1.0,
          speech_sample_rate: 22050,
          enable_preprocessing: true,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (response.ok) {
        const data = await response.json();
        const audioBase64 = data.audios?.[0] ?? null;
        if (audioBase64) {
          res.status(200).json({ audioBase64, audioMime: 'audio/mpeg', provider: 'sarvam' });
          return;
        }
      }
    } catch (error) {
      console.error('Sarvam TTS error:', error);
    }
  }

  const gemini = await synthesizeSpeechWithGemini(text, process.env.GEMINI_API_KEY);
  if (gemini) {
    res.status(200).json({ ...gemini, provider: 'gemini' });
    return;
  }

  res.status(503).json({ error: 'TTS_UNAVAILABLE', detail: 'No TTS provider configured or all failed' });
}
