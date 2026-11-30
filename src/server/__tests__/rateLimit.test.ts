import { describe, expect, it } from 'vitest';
import { enforceRateLimit } from '../rateLimit';

function fakeRequest(ip: string) {
  return { headers: { 'x-forwarded-for': ip }, socket: { remoteAddress: ip } } as any;
}

function fakeResponse() {
  return {
    headers: new Map<string, string>(),
    statusCode: 200,
    setHeader(name: string, value: string) { this.headers.set(name, value); },
    status(code: number) { this.statusCode = code; return this; },
    json() { return this; },
  } as any;
}

describe('rate limiting', () => {
  it('rejects requests after the configured per-instance limit', () => {
    const req = fakeRequest(`test-${Date.now()}-${Math.random()}`);
    const first = fakeResponse();
    const second = fakeResponse();
    expect(enforceRateLimit(req, first, 'test', 1)).toBe(true);
    expect(enforceRateLimit(req, second, 'test', 1)).toBe(false);
    expect(second.statusCode).toBe(429);
    expect(second.headers.get('Retry-After')).toBe('60');
  });
});
