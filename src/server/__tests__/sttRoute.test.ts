import type { VercelRequest, VercelResponse } from '@vercel/node';
import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../../../api/stt';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('STT API raw audio input', () => {
  it('accepts a Vercel-parsed binary body and forwards language and MIME metadata', async () => {
    vi.stubEnv('SARVAM_API_KEY', 'test-sarvam-key');
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ transcript: 'fraction samjhao' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const responseBody: unknown[] = [];
    const headers = new Map<string, string>();
    const res = {
      setHeader: (key: string, value: string) => headers.set(key, value),
      status: (code: number) => ({
        json: (value: unknown) => { (res as { statusCode?: number }).statusCode = code; responseBody.push(value); },
      }),
      statusCode: 200,
    } as unknown as VercelResponse;
    const req = {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', 'content-length': '5' },
      query: { language: 'hi', mimeType: 'audio/webm' },
      body: Buffer.from('audio'),
      socket: { remoteAddress: 'test-client' },
    } as unknown as VercelRequest;

    await handler(req, res);

    expect(responseBody).toEqual([{ transcript: 'fraction samjhao', model: 'saaras:v4' }]);
    const form = (fetchMock.mock.calls[0]?.[1] as RequestInit).body as FormData;
    expect(form.get('language_code')).toBe('hi-IN');
    expect(form.get('mode')).toBe('transcribe');
    expect(headers.get('Cache-Control')).toBe('no-store, max-age=0');
  });
});
