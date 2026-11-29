import type { VoiceController } from '../contracts/chalktalk';

interface Props {
  voice: VoiceController;
}

const STATE_LABELS: Record<string, string> = {
  Idle: 'Tap to speak',
  Listening: 'Listening — tap to stop',
  Processing: 'Thinking…',
  Updating: 'Thinking…',
  Asking: 'ChalkTalk is asking…',
};

export function VoiceOrb({ voice }: Props) {
  const { micState, isSpeaking } = voice;
  const label = isSpeaking ? 'ChalkTalk is speaking' : (STATE_LABELS[micState] ?? 'Tap to speak');

  return (
    <div className="voice-orb-wrap">
      <button
        type="button"
        className={`voice-orb orb-${micState.toLowerCase()}${isSpeaking ? ' speaking' : ''}`}
        onClick={() => (micState === 'Listening' ? voice.stopListening() : void voice.startListening())}
        aria-label={label}
        aria-pressed={micState === 'Listening'}
      >
        <span className="orb-ring" aria-hidden="true" />
        <span className="orb-ring" aria-hidden="true" />
        <span className="orb-ring" aria-hidden="true" />
        <span className="orb-core" aria-hidden="true">AI</span>
      </button>
      <p className="orb-status" role="status" aria-live="polite">{label}</p>
    </div>
  );
}
