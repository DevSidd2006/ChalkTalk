import { describe, expect, it } from 'vitest';
import { classifyProviderError, shouldRetryProviderError } from '../providerErrors';

describe('provider error classification', () => {
  it('classifies quota and transient failures as retryable categories', () => {
    expect(classifyProviderError({ status: 429 })).toBe('quota');
    expect(classifyProviderError({ status: 503 })).toBe('retryable');
    expect(classifyProviderError({ status: 504 })).toBe('timeout');
    expect(shouldRetryProviderError({ status: 429 })).toBe(true);
  });

  it('does not retry authentication or malformed client requests', () => {
    expect(classifyProviderError({ status: 401 })).toBe('authentication');
    expect(classifyProviderError({ status: 400 })).toBe('client');
    expect(shouldRetryProviderError({ status: 401 })).toBe(false);
    expect(shouldRetryProviderError({ status: 400 })).toBe(false);
  });
});
