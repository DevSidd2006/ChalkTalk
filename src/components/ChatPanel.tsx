import { forwardRef, useState, type FormEvent } from 'react';
import type { VoiceController } from '../contracts/chalktalk';

interface Props {
  transcript: string;
  caption: string;
  question: string | null;
  clarification: string | null;
  error: string | null;
  mastered: boolean;
  micPermission: VoiceController['micPermission'];
  onSubmit: (text: string) => Promise<void>;
}

export const ChatPanel = forwardRef<HTMLInputElement, Props>(function ChatPanel(
  { transcript, caption, question, clarification, error, mastered, micPermission, onSubmit },
  ref
) {
  const [command, setCommand] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = command.trim();
    if (!text) return;
    setCommand('');
    void onSubmit(text);
  };

  const hasMessages = Boolean(transcript || caption || question || clarification || error || mastered);

  return (
    <section className="panel chat-panel" aria-label="Lesson transcript">
      <div className="chat-log" aria-live="polite">
        {!hasMessages && <p className="chat-empty">Tap the orb or type below — your conversation with ChalkTalk appears here.</p>}
        {transcript && (
          <div className="chat-msg chat-user">
            <span className="chat-author">You</span>
            <p>{transcript}</p>
          </div>
        )}
        {caption && (
          <div className="chat-msg chat-ai">
            <span className="chat-author">ChalkTalk</span>
            <p>{caption}</p>
          </div>
        )}
        {clarification && (
          <div className="chat-msg chat-ai">
            <span className="chat-author">ChalkTalk</span>
            <p><strong>One detail needed:</strong> {clarification}</p>
          </div>
        )}
        {question && !mastered && (
          <div className="chat-msg chat-ai chat-question">
            <span className="chat-author">ChalkTalk</span>
            <p>{question}</p>
          </div>
        )}
        {mastered && (
          <div className="chat-msg chat-ai chat-success">
            <span className="chat-author">ChalkTalk</span>
            <p>Nice reasoning — you explained what changed in the motion.</p>
          </div>
        )}
        {error && (
          <div className="chat-msg chat-error" role="alert">
            <p>{error}</p>
          </div>
        )}
      </div>
      <form className="command-form" onSubmit={submit}>
        <label htmlFor="typed-command" className="sr-only">Type a command or answer</label>
        {(micPermission === 'denied' || micPermission === 'unsupported') && (
          <p className="fallback-note" role="status">Microphone unavailable — you can keep learning by typing.</p>
        )}
        <div className="command-row">
          <input
            ref={ref}
            id="typed-command"
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            placeholder="Type a command…"
            autoComplete="off"
          />
          <button className="button button-primary" type="submit" disabled={!command.trim()}>Send</button>
        </div>
      </form>
    </section>
  );
});
