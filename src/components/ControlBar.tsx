import type { LanguagePreference, LearningLevel, VoiceController } from '../contracts/chalktalk';
interface Props { level: LearningLevel; language: LanguagePreference; voice: VoiceController; onLevelChange: (level: LearningLevel) => void; onLanguageChange: (language: LanguagePreference) => void; onClear: () => void }
export function ControlBar({ level, language, voice, onLevelChange, onLanguageChange, onClear }: Props) {
  return <section className="panel controls" aria-label="Lesson controls"><div className="control-settings">
    <fieldset className="level-choice"><legend>Learning level</legend><div className="segmented"><button type="button" aria-pressed={level === '4_7'} onClick={() => onLevelChange('4_7')}>Classes 4–7 <small>Intuitive</small></button><button type="button" aria-pressed={level === '8_12'} onClick={() => onLevelChange('8_12')}>Classes 8–12 <small>Quantitative</small></button></div></fieldset>
    <label className="language-choice">Language<select value={language} onChange={(event) => onLanguageChange(event.target.value as LanguagePreference)}><option value="hinglish">Hinglish</option><option value="hi">Hindi</option><option value="en">English</option></select></label>
    <div className="mic-status">Microphone <strong className={`status-${voice.micState.toLowerCase()}`} aria-live="polite">{voice.micState}</strong></div></div>
    <div className="control-actions"><button type="button" className="button button-primary" onClick={() => voice.micState === 'Listening' ? voice.stopListening() : void voice.startListening()}>{voice.micState === 'Listening' ? 'Stop microphone' : 'Tap to speak'}</button><button type="button" className="button" onClick={() => void voice.retrySpeech()}>Retry speech</button><button type="button" className="button" disabled={!voice.isSpeaking} onClick={voice.stopNarration}>Stop narration</button><button type="button" className="button button-clear" onClick={onClear}>Clear session</button></div>
  </section>;
}
