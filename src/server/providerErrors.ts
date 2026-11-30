export type ProviderErrorClass = 'retryable' | 'quota' | 'timeout' | 'authentication' | 'client' | 'permanent' | 'unknown';

export interface ProviderErrorInput {
  status?: number;
  error?: unknown;
}

/** Classifies provider failures without exposing provider details to clients. */
export function classifyProviderError(input: ProviderErrorInput): ProviderErrorClass {
  const status = input.status;
  const message = input.error instanceof Error ? input.error.message.toLowerCase() : String(input.error ?? '').toLowerCase();
  if (status === 401 || status === 403 || /unauthori[sz]ed|invalid api key|forbidden/.test(message)) return 'authentication';
  if (status === 429 || /quota|rate limit|resource exhausted/.test(message)) return 'quota';
  if (status === 408 || status === 504 || /timeout|timed out|abort/.test(message)) return 'timeout';
  if (status !== undefined && [500, 502, 503].includes(status)) return 'retryable';
  if (status !== undefined && status >= 400 && status < 500) return 'client';
  if (status !== undefined && status >= 500) return 'retryable';
  if (/network|fetch failed|temporarily unavailable|connection/.test(message)) return 'retryable';
  if (message) return 'permanent';
  return 'unknown';
}

export function shouldRetryProviderError(input: ProviderErrorInput): boolean {
  const category = classifyProviderError(input);
  return category === 'retryable' || category === 'quota' || category === 'timeout';
}
