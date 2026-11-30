import { forwardRef, useEffect, useRef } from 'react';
import type { VoiceController } from '../../contracts/chalktalk';
import type { ChatMessage } from './types';
import { ChatMessage as ChatBubble } from './ChatMessage';
import { CommandComposer } from '../classroom/CommandComposer';

interface ChatViewProps {
  messages: ChatMessage[];
  level: '4_7' | '8_12';
  language: 'hinglish' | 'hi' | 'en';
  voice: VoiceController;
  onCommand: (text: string) => void;
  onSocraticAnswer: (text: string) => void;
  onReplaySimulation: () => void;
}

export const ChatView = forwardRef<HTMLInputElement, ChatViewProps>(function ChatView(
  {
    messages,
    level,
    language,
    voice,
    onCommand,
    onSocraticAnswer,
    onReplaySimulation,
  },
  inputRef
) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <div className="chat-view">
      <div className="chat-log" role="log" aria-label="Lesson conversation" aria-live="polite">
        {messages.length === 0 && (
          <div className="chat-empty">
            Tap the mic or type a question below. Your conversation with ChalkTalk appears here.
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

      <CommandComposer ref={inputRef} voice={voice} onSubmit={onCommand} />
    </div>
  );
});
