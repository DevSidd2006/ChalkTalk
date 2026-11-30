/**
 * Polymorphic chat bubble — renders text, transcript, caption, simulation,
 * socratic, or error message types.
 */
import type { ChatMessage } from './types';
import { StreamingText } from './StreamingText';
import { SimulationCard } from './SimulationCard';
import { ConceptSimulationCard } from './ConceptSimulationCard';
import { SocraticBubble } from './SocraticBubble';

interface ChatMessageProps {
  message: ChatMessage;
  level: '4_7' | '8_12';
  language: 'hinglish' | 'hi' | 'en';
  onSocraticAnswer: (text: string) => void;
  onReplaySimulation: () => void;
}

export function ChatMessage({
  message,
  language,
  onSocraticAnswer,
  onReplaySimulation,
}: ChatMessageProps) {
  const isUser = message.role === 'user';

  return (
    <div
      className={`chat-msg ${isUser ? 'chat-user' : 'chat-ai'} chat-${message.type}`}
      data-message-id={message.id}
    >
      {message.role === 'assistant' && (
        <span className="chat-author">ChalkTalk</span>
      )}

      {message.type === 'simulation' && message.simulation && (
        <>
          {message.content && <StreamingText text={message.content} />}
          <SimulationCard
            baseline={message.simulation.baseline}
            comparison={message.simulation.comparison}
            deltas={message.simulation.deltas}
            onReplay={onReplaySimulation}
          />
        </>
      )}

      {message.type === 'simulation' && message.conceptSimulation && (
        <>
          {message.content && <StreamingText text={message.content} />}
          <ConceptSimulationCard
            concept={message.conceptSimulation.concept}
            baseline={message.conceptSimulation.baseline}
            comparison={message.conceptSimulation.comparison}
            deltas={message.conceptSimulation.deltas}
            onReplay={onReplaySimulation}
          />
        </>
      )}

      {message.type === 'socratic' && message.socratic && (
        <>
          {message.content && message.content !== message.socratic.question && (
            <StreamingText text={message.content} />
          )}
          <SocraticBubble
            question={message.socratic.question}
            stage={message.socratic.stage}
            onAnswer={message.socratic.onAnswer ?? onSocraticAnswer}
            language={language}
          />
        </>
      )}

      {(message.type === 'text' ||
        message.type === 'transcript' ||
        message.type === 'caption' ||
        message.type === 'error') && (
        <StreamingText text={message.content} />
      )}
    </div>
  );
}
