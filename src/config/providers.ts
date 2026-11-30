/** Central provider configuration. Keep credentials in server environment variables. */
export const PROVIDER_MODELS = {
  gemini: {
    llmPrimary: 'gemini-3.5-flash-lite',
    llmFallback: 'gemini-2.5-flash-lite',
    stt: 'gemini-2.5-flash',
    ttsPrimary: 'gemini-3.8-flash-tts',
    ttsFallback: 'gemini-2.5-flash-preview-tts',
    // Current catalog identifier; the Live controller remains experimental.
    live: 'gemini-3.8-live',
  },
  nvidia: {
    llm: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    llmFallback: 'nvidia/nemotron-3-ultra-550b-a55b',
    stt: 'nvidia/parakeet-ctc-1.1b-asr',
  },
  sarvam: { chat: 'sarika:v1', stt: 'saaras:v4' },
} as const;
