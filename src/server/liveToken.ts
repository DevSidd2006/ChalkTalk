import { PROVIDER_MODELS } from '../config/providers.js';

export const LIVE_MODEL = PROVIDER_MODELS.gemini.live;

export type LiveTokenResult =
  | { ok: true; token: string; model: string }
  | { ok: false; status: number; error: string };

/**
 * Mints a short-lived Gemini Live ephemeral token.
 * Shared by the Vercel function (api/live-token.ts) and the Vite dev server.
 */
export async function mintLiveToken(apiKey: string | undefined): Promise<LiveTokenResult> {
  const key = apiKey?.trim();
  if (!key) return { ok: false, status: 503, error: 'GEMINI_NOT_CONFIGURED' };

  try {
    const now = Date.now();
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        uses: 1,
        newSessionExpireTime: new Date(now + 60_000).toISOString(),
        expireTime: new Date(now + 10 * 60_000).toISOString(),
        bidiGenerateContentSetup: {
          model: `models/${LIVE_MODEL}`,
          generationConfig: { responseModalities: ['AUDIO'] },
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      return { ok: false, status: response.status, error: `LIVE_TOKEN_UNAVAILABLE (${response.status}: ${detail.slice(0, 300)})` };
    }
    const data = (await response.json()) as { name?: string };
    if (!data.name) return { ok: false, status: response.status, error: 'LIVE_TOKEN_UNAVAILABLE (no token name)' };
    return { ok: true, token: data.name, model: LIVE_MODEL };
  } catch {
    return { ok: false, status: 504, error: 'LIVE_TOKEN_TIMEOUT' };
  }
}
