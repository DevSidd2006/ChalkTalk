import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyApiHeaders } from '../src/server/cors.js';
import { mintLiveToken } from '../src/server/liveToken.js';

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

  const result = await mintLiveToken(process.env.GEMINI_API_KEY);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(200).json({ token: result.token, model: result.model });
}
