import { forwardRef, useState, type FormEvent } from 'react';
import type { VoiceController } from '../../contracts/chalktalk';

interface CommandComposerProps {
  voice: VoiceController;
  onSubmit: (text: string) => void;
}

export const CommandComposer = forwardRef<HTMLInputElement, CommandComposerProps>(
  function CommandComposer({ voice, onSubmit }, ref) {
    const [command, setCommand] = useState('');
    const isListening = voice.micState === 'Listening';
    const isBusy = voice.micState === 'Processing' || voice.micState === 'Updating';

    const handleSubmit = (e: FormEvent) => {
      e.preventDefault();
      const text = command.trim();
      if (!text) return;
      onSubmit(text);
      setCommand('');
    };

    return (
      <form className="command-composer" onSubmit={handleSubmit}>
        {(voice.micPermission === 'denied' || voice.micPermission === 'unsupported') && (
          <p className="composer-banner" role="status">
            Microphone unavailable — type your question below to keep learning.
          </p>
        )}

        <div className="composer-row">
          <button
            type="button"
            className={`btn composer-icon-btn ${isListening ? 'btn-primary' : ''}`}
            onClick={() => (isListening ? voice.stopListening() : void voice.startListening())}
            aria-label={isListening ? 'Stop recording' : 'Start voice input'}
            aria-pressed={isListening}
            title={isListening ? 'Stop recording' : 'Speak'}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="22" />
            </svg>
          </button>

          <label htmlFor="chat-command" className="sr-only">
            Ask anything or type a command
          </label>
          <input
            ref={ref}
            id="chat-command"
            className="composer-input"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="Ask anything... / अपना सवाल पूछें..."
            autoComplete="off"
          />

          {voice.isSpeaking && (
            <button
              type="button"
              className="btn composer-icon-btn"
              onClick={voice.stopNarration}
              aria-label="Stop narration"
              title="Stop speaking"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            </button>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={!command.trim() || isBusy}
          >
            Send
          </button>
        </div>
      </form>
    );
  }
);
