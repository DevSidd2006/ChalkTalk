/**
 * Claude/ChatGPT-style chat view — scrollable transcript with streaming
 * messages, simulation cards, Socratic bubbles, and a command input bar.
 */
import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from './types';
import { ChatMessage as ChatBubble } from './ChatMessage';

interface ChatViewProps {
  messages: ChatMessage[];
  level: '4_7' | '8_12';
  language: 'hinglish' | 'hi' | 'en';
  onCommand: (text: string) => void;
  onSocraticAnswer: (text: string) => void;
  onReplaySimulation: () => void;
}

export function ChatView({
  messages,
  level,
  language,
  onCommand,
  onSocraticAnswer,
  onReplaySimulation,
}: ChatViewProps) {
  const [command, setCommand] = useState('');
  const [inputRef] = useState<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = command.trim();
    if (!text) return;
    onCommand(text);
    setCommand('');
  };

  return (
    <div className="chat-view" ref={containerRef}>
      <div className="chat-log" role="log" aria-label="Lesson transcript">
        {messages.length === 0 && (
          <div className="chat-empty">
            Tap the orb or type below — your conversation with ChalkTalk appears here.
          </div>
        )}
        {messages.map((m) => (
          <ChatBubble
            key={m.id}
            message={m}
            level={level}
            language={language}
            onSocraticAnswer={onSocraticAnswer}
            onReplaySimulation={onReplaySimulation}
          />
        ))}
        <div ref={endRef} />
      </div>

      <form className="command-form" onSubmit={submit}>
        <label htmlFor="chat-command" className="sr-only">
          Type a command or answer
        </label>
        <div className="command-row">
          <input
            ref={inputRef as React.Ref<HTMLInputElement>}
            id="chat-command"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder={
              language === 'en'
                ? 'Type a command…'
                : 'कमांड टाइप करें…'
            }
            autoComplete="off"
            autoFocus
          />
          <button
            className="button button-primary"
            type="submit"
            disabled={!command.trim()}
          >
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
