export const LESSON_EVENT_VERSION = '1.0';

export type LessonEventType =
  | 'turn.started'
  | 'transcript.ready'
  | 'lesson.plan'
  | 'segment.ready'
  | 'board.patch'
  | 'computation.result'
  | 'narration.ready'
  | 'interaction.required'
  | 'lesson.completed'
  | 'turn.cancelled'
  | 'recoverable.error'
  | 'fatal.error';

export interface LessonEvent<T = unknown> {
  version: typeof LESSON_EVENT_VERSION;
  sessionId: string;
  turnId: string;
  sequence: number;
  type: LessonEventType;
  payload: T;
}

export interface LessonEventValidationResult {
  valid: boolean;
  errors: string[];
}

const EVENT_TYPES = new Set<LessonEventType>([
  'turn.started', 'transcript.ready', 'lesson.plan', 'segment.ready',
  'board.patch', 'computation.result', 'narration.ready', 'interaction.required',
  'lesson.completed', 'turn.cancelled', 'recoverable.error', 'fatal.error',
]);

export function validateLessonEvent(value: unknown): LessonEventValidationResult {
  const errors: string[] = [];
  if (!value || typeof value !== 'object') return { valid: false, errors: ['event must be an object'] };
  const event = value as Partial<LessonEvent>;
  if (event.version !== LESSON_EVENT_VERSION) errors.push('unsupported event version');
  if (typeof event.sessionId !== 'string' || !event.sessionId.trim()) errors.push('sessionId is required');
  if (typeof event.turnId !== 'string' || !event.turnId.trim()) errors.push('turnId is required');
  if (!Number.isInteger(event.sequence) || (event.sequence ?? -1) < 0) errors.push('sequence must be a non-negative integer');
  if (typeof event.type !== 'string' || !EVENT_TYPES.has(event.type as LessonEventType)) errors.push('invalid event type');
  if (event.payload === undefined) errors.push('payload is required');
  return { valid: errors.length === 0, errors };
}
