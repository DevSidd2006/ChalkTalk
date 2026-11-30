import { afterEach, describe, expect, it, vi } from 'vitest';
import { transcribeAudioWithFallback, transcribeAudioWithSarvam } from '../geminiVoice';

afterEach(() => vi.unstubAllGlobals());

describe('speech-to-text providers', () => {
  it('sends Sarvam the expected multilingual multipart request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ transcript: 'Namaste teacher' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await transcribeAudioWithSarvam(
      { audioBase64: Buffer.from('audio').toString('base64'), mimeType: 'audio/webm', language: 'hinglish' },
      'test-sarvam-key',
    );

    expect(result).toMatchObject({ ok: true, transcript: 'Namaste teacher', model: 'saaras:v4' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.sarvam.ai/speech-to-text');
    expect(new Headers(init.headers).get('api-subscription-key')).toBe('test-sarvam-key');
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get('model')).toBe('saaras:v4');
    expect(form.get('mode')).toBe('codemix');
  });

  it('falls through on an empty Sarvam transcript and accepts Gemini recognition', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ transcript: '' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'Explain fractions' }] } }],
      }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await transcribeAudioWithFallback(
      { audioBase64: Buffer.from('audio').toString('base64'), mimeType: 'audio/webm', language: 'en' },
      { sarvam: 'sarvam-key', gemini: 'gemini-key' },
    );

    expect(result).toMatchObject({ ok: true, transcript: 'Explain fractions', model: 'gemini-2.5-flash' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reports a clear configuration error when no provider is configured', async () => {
    await expect(transcribeAudioWithFallback(
      { audioBase64: 'YXVkaW8=', mimeType: 'audio/webm', language: 'hi' },
      {},
    )).resolves.toEqual({ ok: false, status: 503, error: 'STT_NOT_CONFIGURED' });
  });
});
