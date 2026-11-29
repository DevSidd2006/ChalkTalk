import type { VercelRequest, VercelResponse } from '@vercel/node';

export function applyApiHeaders(req: VercelRequest, res: VercelResponse): boolean {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const allowedRaw = process.env.ALLOWED_ORIGIN?.trim();
  const requestOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';

  if (allowedRaw) {
    const allowedList = allowedRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (requestOrigin && !allowedList.includes(requestOrigin)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN' });
      return false;
    }
    if (requestOrigin) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
    }
  } else {
    res.setHeader('Access-Control-Allow-Origin', requestOrigin || '*');
  }

  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return false;
  }

  return true;
}
