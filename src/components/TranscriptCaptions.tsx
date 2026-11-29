import { forwardRef, useState, type FormEvent } from 'react';
import type { VoiceController } from '../contracts/chalktalk';
interface Props { transcript: string; caption: string; micPermission: VoiceController['micPermission']; onSubmit: (text: string) => Promise<void> }
export const TranscriptCaptions = forwardRef<HTMLInputElement, Props>(function TranscriptCaptions({ transcript, caption, micPermission, onSubmit }, ref) {
  const [command, setCommand] = useState('');
  const submit = (event: FormEvent) => { event.preventDefault(); const text = command.trim(); if (!text) return; setCommand(''); void onSubmit(text); };
  return <section className="panel transcript-panel" aria-label="Transcript and captions"><div className="text-readouts"><div><h2>What we heard</h2><p aria-live="polite">{transcript || 'Your speech will appear here.'}</p></div><div><h2>ChalkTalk says</h2><p aria-live="polite">{caption || 'The lesson response will appear here.'}</p></div></div><form className="command-form" onSubmit={submit}><label htmlFor="typed-command">Type a command or answer</label>{(micPermission === 'denied' || micPermission === 'unsupported') && <p className="fallback-note" role="status">Microphone unavailable. You can keep learning by typing.</p>}<div className="command-row"><input ref={ref} id="typed-command" value={command} onChange={(event) => setCommand(event.target.value)} placeholder="Try: Gravity aadhi kardo" /><button className="button button-primary" type="submit" disabled={!command.trim()}>Send</button></div></form></section>;
});
