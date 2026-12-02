/**
 * ChalkTalk — NVIDIA NIM proxy (server-side)
 *
 * Proxies LLM chat/completions requests to NVIDIA NIM so the browser
 * never calls integrate.api.nvidia.com directly (avoids CORS).
 *
 * Expects POST body: { model?, messages, temperature?, top_p?, max_tokens? }
 * Requires env var: NVIDIA_NIM_API_KEY
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyApiHeaders } from '../src/server/cors.js';

const NIM_BASE = 'https://integrate.api.nvidia.com/v1/chat/completions';

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (!applyApiHeaders(req, res)) return;
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const apiKey = process.env.NVIDIA_NIM_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: 'NVIDIA_NIM_NOT_CONFIGURED' });
    return;
  }

  let body: any;
  try {
    body = req.body;
  } catch {
    res.status(400).json({ error: 'INVALID_REQUEST_BODY' });
    return;
  }

  const { model, messages, temperature, top_p, max_tokens } = body ?? {};

  try {
    const response = await fetch(NIM_BASE, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: model ?? 'nvidia/nemotron-3.5-lightning-30b-a3b',
        messages,
        temperature: temperature ?? 0.3,
        top_p: top_p ?? 0.95,
        max_tokens: max_tokens ?? 16384,
        stream: false,
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      res.status(response.status).json({
        error: 'NVIDIA_NIM_ERROR',
        status: response.status,
        detail: detail.slice(0, 500),
      });
      return;
    }

    const data = await response.json();
    res.status(200).json(data);
  } catch (error) {
    res.status(504).json({
      error: 'NVIDIA_NIM_TIMEOUT',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}
