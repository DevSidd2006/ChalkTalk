/**
 * ChalkTalk — TTS Service
 *
 * Supports:
 * 1. Fish Audio TTS — high-quality multilingual voice
 * 2. Sarvam Bulbul TTS (Hinglish/Hindi/English Indian voices)
 * 3. Gemini TTS
 * 4. Web Speech API speechSynthesis — zero-key fallback (always works)
 *
 * Returns audio as base64 or plays directly in browser.
 */

export type TTSProvider = 'fish' | 'sarvam' | 'gemini' | 'browser' | 'none';

export interface TTSResult {
  audioBase64: string | null;
  audioMime: string | null;
  provider: TTSProvider;
  durationEstimateMs: number;
}

const LANG_TO_SARVAM: Record<string, string> = {
  hinglish: 'en-IN',
  hi: 'hi-IN',
  en: 'en-IN',
};

let activeAudio: HTMLAudioElement | null = null;
let cancelActiveAudio: (() => void) | null = null;
let voicesLoaded = false;
let voicesResolve: ((() => void)) | null = null;

/**
 * Waits for speechSynthesis voices to load (Chrome loads them async).
 */
function waitForVoices(): Promise<void> {
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return Promise.resolve();
  }
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    voicesLoaded = true;
    return Promise.resolve();
  }
  if (voicesLoaded) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    voicesResolve = resolve;
    const onVoicesChanged = () => {
      voicesLoaded = true;
      window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
      voicesResolve?.();
      voicesResolve = null;
    };
    window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
    // Timeout fallback so we never hang forever
    setTimeout(() => {
      voicesLoaded = true;
      window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
      voicesResolve?.();
      voicesResolve = null;
    }, 3000);
  });
}

/**
 * Speaks text using the best available TTS provider.
 * Falls through the chain until something works. Browser TTS is always last resort.
 * Uses server-side /api/tts proxy first to avoid CORS and keep API keys server-side.
 */
export async function speak(
  text: string,
  language: 'hinglish' | 'hi' | 'en' = 'hinglish',
  _apiKey?: string,
  playImmediately: boolean = false
): Promise<TTSResult> {
  // 1. Try server-side /api/tts proxy (Fish Audio → Sarvam, all server-side, no CORS)
  if (typeof window !== 'undefined') {
    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language }),
        signal: AbortSignal.timeout(15_000),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { audioBase64?: string; audioMime?: string; provider?: string };
        if (data.audioBase64) {
          const mime = data.audioMime ?? 'audio/mpeg';
          if (playImmediately) {
            await playBase64Audio(data.audioBase64, mime);
          }
          return {
            audioBase64: data.audioBase64,
            audioMime: mime,
            provider: (data.provider as TTSProvider) ?? 'server',
            durationEstimateMs: text.split(' ').length * 500,
          };
        }
      }
    } catch (error) {
      console.error('Server /api/tts error:', error);
    }
  }

  // 2-4. Direct provider calls are server-side only. In the browser the
  // VITE_-prefixed keys are public, so calling providers directly both leaks
  // the keys and bypasses the /api/tts fallback chain — go straight to
  // browser speechSynthesis instead.
  if (typeof window === 'undefined') {
    const envObj = typeof process !== 'undefined' ? process.env : undefined;
    const fishKey = (envObj?.FISH_AUDIO_API_KEY ?? '') as string;
    const sarvamKey = (envObj?.SARVAM_API_KEY ?? '') as string;
    const geminiKey = (envObj?.GEMINI_API_KEY ?? '') as string;

    if (fishKey) {
      try {
        const result = await fishAudioTTS(text, language, fishKey);
        if (result.audioBase64) {
          const mime = result.audioMime ?? 'audio/mpeg';
          if (playImmediately) {
            await playBase64Audio(result.audioBase64, mime);
          }
          return { ...result, provider: 'fish' };
        }
      } catch (error) {
        console.error('Fish Audio TTS error:', error);
      }
    }

    // 3. Try Sarvam Bulbul directly
    if (sarvamKey) {
      try {
        const result = await sarvamTTS(text, language, sarvamKey);
        if (result.audioBase64) {
          const mime = result.audioMime ?? 'audio/mpeg';
          if (playImmediately) {
            await playBase64Audio(result.audioBase64, mime);
          }
          return { ...result, provider: 'sarvam' };
        }
      } catch (error) {
        console.error('Sarvam TTS error:', error);
      }
    }

    // 4. Try Gemini TTS directly
    if (geminiKey) {
      try {
        const result = await geminiTTS(text, geminiKey);
        if (result.audioBase64) {
          const mime = result.audioMime ?? 'audio/wav';
          if (playImmediately) {
            await playBase64Audio(result.audioBase64, mime);
          }
          return { ...result, provider: 'gemini' };
        }
      } catch (error) {
        console.error('Gemini TTS error:', error);
      }
    }
  }

  // 5. Browser speechSynthesis fallback (zero-key, always works)
  try {
    const result = await browserTTSAsync(text, language);
    return { ...result, provider: 'browser' };
  } catch {
    /* fall through */
  }

  return {
    audioBase64: null,
    audioMime: null,
    provider: 'none',
    durationEstimateMs: text.split(' ').length * 500,
  };
}

async function sarvamTTS(
  text: string,
  language: 'hinglish' | 'hi' | 'en',
  apiKey: string
): Promise<TTSResult> {
  const response = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: {
      'API-Subscription-Key': apiKey,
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

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Sarvam TTS ${response.status}: ${detail.slice(0, 200)}`);
  }

  const data = await response.json();
  const audioBase64 = data.audios?.[0] ?? null;

  return {
    audioBase64,
    audioMime: 'audio/mpeg',
    provider: 'sarvam',
    durationEstimateMs: text.split(' ').length * 500,
  };
}

async function fishAudioTTS(
  text: string,
  _language: 'hinglish' | 'hi' | 'en',
  apiKey: string
): Promise<TTSResult> {
  // Fish Audio TTS API
  // Reference: https://docs.fishaudio.com/
  const response = await fetch('https://api.fishaudio.com/v1/tts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text,
      reference_id: '77e7dd1fe7f54a03a8c303e0f9d6b571', // default female voice
      format: 'mp3',
      mp3_bitrate: 64,
      normalize: true,
      latency: 'normal',
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Fish Audio TTS ${response.status}: ${detail.slice(0, 200)}`);
  }

  const audioBase64 = await response.arrayBuffer().then((buf) =>
    btoa(String.fromCharCode(...new Uint8Array(buf)))
  );

  return {
    audioBase64,
    audioMime: 'audio/mpeg',
    provider: 'fish',
    durationEstimateMs: text.split(' ').length * 400,
  };
}

async function geminiTTS(
  text: string,
  apiKey: string
): Promise<TTSResult> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${PROVIDER_MODELS.gemini.ttsPrimary}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text }],
          },
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      }),
      signal: AbortSignal.timeout(15_000),
    }
  );

  if (!response.ok) {
    throw new Error(`Gemini TTS ${response.status}`);
  }

  const data = await response.json();
  const inlineData =
    data.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
  const audioBase64 = inlineData?.inlineData?.data ?? null;
  const mimeType = inlineData?.inlineData?.mimeType ?? 'audio/mpeg';

  return {
    audioBase64,
    audioMime: mimeType,
    provider: 'gemini',
    durationEstimateMs: text.split(' ').length * 500,
  };
}

/**
 * Async browser TTS — waits for voices to load before speaking.
 * This is the guaranteed fallback that always works.
 */
async function browserTTSAsync(
  text: string,
  language: 'hinglish' | 'hi' | 'en'
): Promise<TTSResult> {
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return {
      audioBase64: null,
      audioMime: null,
      provider: 'none',
      durationEstimateMs: text.split(' ').length * 500,
    };
  }

  // Wait for voices to load (Chrome loads them async)
  await waitForVoices();

  window.speechSynthesis.cancel();

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = LANG_TO_SARVAM[language] ?? 'en-IN';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const indianVoice = voices.find(
      (v) =>
        v.lang.startsWith('en-IN') ||
        v.lang.startsWith('hi-IN') ||
        v.name.toLowerCase().includes('indian')
    );
    if (indianVoice) utterance.voice = indianVoice;

    utterance.onend = () => {
      resolve({
        audioBase64: null,
        audioMime: null,
        provider: 'browser',
        durationEstimateMs: text.split(' ').length * 600,
      });
    };
    utterance.onerror = () => {
      resolve({
        audioBase64: null,
        audioMime: null,
        provider: 'none',
        durationEstimateMs: text.split(' ').length * 600,
      });
    };

    window.speechSynthesis.speak(utterance);
  });
}

export function playBase64Audio(base64: string, mimeType: string): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      stopTTS();
      const audio = new Audio(`data:${mimeType};base64,${base64}`);
      activeAudio = audio;
      let settled = false;
      const finish = (error?: unknown) => {
        if (settled) return;
        settled = true;
        if (activeAudio === audio) activeAudio = null;
        if (cancelActiveAudio === cancel) cancelActiveAudio = null;
        if (error) reject(error);
        else resolve();
      };
      const cancel = () => finish(Object.assign(new Error('Audio playback cancelled'), { name: 'AbortError' }));
      cancelActiveAudio = cancel;
      audio.onended = () => {
        finish();
      };
      audio.onerror = (e) => {
        finish(e);
      };
      audio.play().catch((err) => {
        finish(err);
      });
    } catch (e) {
      reject(e);
    }
  });
}

/**
 * Stops any ongoing TTS playback (barge-in support).
 */
export function stopTTS(): void {
  const cancel = cancelActiveAudio;
  cancelActiveAudio = null;
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  cancel?.();
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}
import { PROVIDER_MODELS } from '../config/providers';
