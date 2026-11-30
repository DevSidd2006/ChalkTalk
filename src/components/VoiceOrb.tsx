import type { VoiceController } from '../contracts/chalktalk';

interface Props {
  voice: VoiceController;
  errorNotice?: string | null;
}

const STATE_COPY: Record<string, string> = {
  Idle: 'Ready to learn',
  Listening: 'Listening to your question',
  Processing: 'Understanding your question',
  Updating: 'Updating the blackboard',
  Asking: 'Waiting for your answer',
};

export function VoiceOrb({ voice, errorNotice }: Props) {
  const { micState, isSpeaking } = voice;
  const hasError = Boolean(errorNotice);

  const statusText = hasError
    ? 'Voice unavailable — type below to continue'
    : isSpeaking
      ? 'AI teacher explaining'
      : (STATE_COPY[micState] ?? 'Ready to learn');

  const orbClass = [
    'voice-orb',
    `orb-${hasError ? 'error' : micState.toLowerCase()}`,
    isSpeaking ? 'speaking' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="voice-assistant">
      <button
        type="button"
        className={orbClass}
        onClick={() => (micState === 'Listening' ? voice.stopListening() : void voice.startListening())}
        aria-label={micState === 'Listening' ? 'Stop listening' : 'Tap to speak'}
        aria-pressed={micState === 'Listening'}
      >
        <span className="voice-orb-ring" aria-hidden="true" />
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
      </button>

      <div className="voice-assistant-meta">
        <p className="voice-assistant-title">AI Teacher</p>
        <p className="voice-status-text" role="status" aria-live="polite">
          {statusText}
        </p>
      </div>
    </div>
  );
}
