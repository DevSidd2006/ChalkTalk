import type { VercelRequest, VercelResponse } from '@vercel/node';

type Bucket = { startedAt: number; count: number };
const buckets = new Map<string, Bucket>();
const WINDOW_MS = 60_000;

function clientKey(req: VercelRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : '';
  return first || req.socket?.remoteAddress || 'unknown-client';
}

/** Best-effort per-instance abuse control; it is not authentication or a distributed limiter. */
export function enforceRateLimit(
  req: VercelRequest,
  res: VercelResponse,
  route: string,
  limit: number
): boolean {
  const now = Date.now();
  const key = `${route}:${clientKey(req)}`;
  const current = buckets.get(key);
  const bucket = !current || now - current.startedAt >= WINDOW_MS
    ? { startedAt: now, count: 0 }
    : current;
  bucket.count += 1;
  buckets.set(key, bucket);

  if (buckets.size > 10_000) {
    for (const [storedKey, stored] of buckets) {
      if (now - stored.startedAt >= WINDOW_MS) buckets.delete(storedKey);
    }
  }

  res.setHeader('X-RateLimit-Limit', String(limit));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, limit - bucket.count)));
  if (bucket.count > limit) {
    res.setHeader('Retry-After', '60');
    res.status(429).json({ error: 'RATE_LIMITED' });
    return false;
  }
  return true;
}
