/**
 * Socratic question bubble — shows the tutor's question and accepts the
 * student's spoken/typed answer, with feedback state.
 */
import { useState } from 'react';

interface SocraticBubbleProps {
  question: string;
  stage: 'awaiting_answer' | 'hint_given' | 'mastered';
  onAnswer: (text: string) => void;
  language: 'hinglish' | 'hi' | 'en';
}

export function SocraticBubble({
  question,
  stage,
  onAnswer,
  language,
}: SocraticBubbleProps) {
  const [answer, setAnswer] = useState('');

  const submit = () => {
    const text = answer.trim();
    if (!text) return;
    onAnswer(text);
    setAnswer('');
  };

  const isResolved = stage === 'mastered';
  const isHint = stage === 'hint_given';

  return (
    <section className="chat-socratic-bubble">
      <div className="socratic-question">{question}</div>

      {isHint && (
        <div className="socratic-hint">
          Keep thinking — try again.
        </div>
      )}

      {!isResolved && (
        <div className="socratic-answer">
          <input
            type="text"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder={
              language === 'en'
                ? 'Type your answer…'
                : 'अपना उत्तर टाइप करें…'
            }
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
          <button
            className="button button-primary socratic-submit"
            onClick={submit}
            disabled={!answer.trim()}
          >
            Send
          </button>
        </div>
      )}

      {isResolved && (
        <div className="socratic-mastered">
          ✅ Mastered — great reasoning!
        </div>
      )}
    </section>
  );
}
