import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyApiHeaders } from '../src/server/cors.ts';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!applyApiHeaders(req, res)) return;
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (typeof origin !== 'string' || !host || (origin !== `https://${host}` && origin !== `http://${host}`)) {
    res.status(403).json({ error: 'FORBIDDEN_ORIGIN' });
    return;
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({ error: 'GEMINI_NOT_CONFIGURED' });
    return;
  }

  try {
    const now = Date.now();
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        uses: 1,
        newSessionExpireTime: new Date(now + 60_000).toISOString(),
        expireTime: new Date(now + 10 * 60_000).toISOString(),
        liveConnectConstraints: {
          model: 'models/gemini-3.8-live',
          config: { responseModalities: ['AUDIO'] },
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      res.status(502).json({ error: 'LIVE_TOKEN_UNAVAILABLE' });
      return;
    }
    const data = (await response.json()) as { name?: string };
    if (!data.name) {
      res.status(502).json({ error: 'LIVE_TOKEN_UNAVAILABLE' });
      return;
    }
    res.status(200).json({ token: data.name, model: 'gemini-3.8-live' });
  } catch {
    res.status(504).json({ error: 'LIVE_TOKEN_TIMEOUT' });
  }
}
