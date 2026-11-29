export type ChatRole = 'user' | 'assistant' | 'system';

export type ChatMessageType =
  | 'text'
  | 'transcript'
  | 'caption'
  | 'simulation'
  | 'socratic'
  | 'error';

export interface ChatSimPayload {
  baseline: any | null;
  comparison: any | null;
  deltas: { [key: string]: number } | null;
}

export interface ChatSocraticPayload {
  question: string;
  stage: 'awaiting_answer' | 'hint_given' | 'mastered';
  onAnswer: (text: string) => void;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  type: ChatMessageType;
  content: string;
  simulation?: ChatSimPayload;
  socratic?: ChatSocraticPayload;
  createdAt: number;
}
