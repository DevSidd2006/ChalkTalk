/**
 * Claude/ChatGPT-style typewriter effect for spoken replies (< 10 words).
 */
import { useEffect, useState } from 'react';

export function StreamingText({
  text,
  speed = 25,
}: {
  text: string;
  speed?: number;
}) {
  const [displayed, setDisplayed] = useState('');

  useEffect(() => {
    let i = 0;
    let timer: ReturnType<typeof setInterval>;
    const step = () => {
      setDisplayed(text.slice(0, i));
      i += 1;
      if (i > text.length) {
        clearInterval(timer);
      }
    };
    step();
    timer = setInterval(step, speed);
    return () => clearInterval(timer);
  }, [text, speed]);

  return <span className="chat-streaming" aria-live="polite">{displayed}</span>;
}
