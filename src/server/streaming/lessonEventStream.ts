import {
  LESSON_EVENT_VERSION,
  validateLessonEvent,
  type LessonEvent,
} from '../../contracts/lessonEvents.js';

export interface StreamDiagnostic {
  code: 'invalid_event' | 'wrong_turn' | 'duplicate_event' | 'out_of_order' | 'buffer_overflow' | 'malformed_sse';
  message: string;
}

export interface StreamPushResult {
  events: LessonEvent[];
  diagnostics: StreamDiagnostic[];
}

/**
 * Orders and de-duplicates validated lesson events. Events arriving early are
 * buffered until their missing predecessors arrive; unbounded buffering is
 * rejected so a malicious or broken stream cannot grow memory indefinitely.
 */
export class LessonEventSequencer {
  private readonly pending = new Map<number, LessonEvent>();
  private readonly seen = new Set<number>();
  private sessionId: string | null = null;
  private turnId: string | null = null;
  private nextSequence = 0;

  push(value: unknown): StreamPushResult {
    const validation = validateLessonEvent(value);
    if (!validation.valid) return { events: [], diagnostics: [{ code: 'invalid_event', message: validation.errors.join('; ') }] };
    const event = value as LessonEvent;
    if (this.sessionId === null) {
      this.sessionId = event.sessionId;
      this.turnId = event.turnId;
    }
    if (event.sessionId !== this.sessionId || event.turnId !== this.turnId) {
      return { events: [], diagnostics: [{ code: 'wrong_turn', message: 'event belongs to a different session or turn' }] };
    }
    if (this.seen.has(event.sequence) || this.pending.has(event.sequence)) {
      return { events: [], diagnostics: [{ code: 'duplicate_event', message: `sequence ${event.sequence} was already received` }] };
    }
    if (event.sequence < this.nextSequence) {
      return { events: [], diagnostics: [{ code: 'out_of_order', message: `sequence ${event.sequence} is older than ${this.nextSequence}` }] };
    }
    if (event.sequence > this.nextSequence) {
      if (this.pending.size >= 100) return { events: [], diagnostics: [{ code: 'buffer_overflow', message: 'too many out-of-order events buffered' }] };
      this.pending.set(event.sequence, event);
      return { events: [], diagnostics: [] };
    }
    const events: LessonEvent[] = [];
    let current: LessonEvent | undefined = event;
    while (current) {
      events.push(current);
      this.seen.add(current.sequence);
      this.nextSequence += 1;
      current = this.pending.get(this.nextSequence);
      if (current) this.pending.delete(this.nextSequence);
    }
    return { events, diagnostics: [] };
  }
}

/** Incrementally parses SSE `data:` blocks without attempting incomplete JSON. */
export class LessonEventSseParser {
  private buffer = '';
  private readonly sequencer = new LessonEventSequencer();

  pushChunk(chunk: string): StreamPushResult {
    if (typeof chunk !== 'string' || chunk.length > 256_000) {
      return { events: [], diagnostics: [{ code: 'buffer_overflow', message: 'stream chunk is too large' }] };
    }
    this.buffer += chunk;
    if (this.buffer.length > 512_000) {
      this.buffer = '';
      return { events: [], diagnostics: [{ code: 'buffer_overflow', message: 'incomplete SSE buffer is too large' }] };
    }
    const diagnostics: StreamDiagnostic[] = [];
    const events: LessonEvent[] = [];
    const blocks = this.buffer.split(/\r?\n\r?\n/);
    this.buffer = blocks.pop() ?? '';
    for (const block of blocks) {
      const data = block
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      if (!data || data === '[DONE]') continue;
      try {
        const result = this.sequencer.push(JSON.parse(data));
        events.push(...result.events);
        diagnostics.push(...result.diagnostics);
      } catch {
        diagnostics.push({ code: 'malformed_sse', message: 'event data was not valid JSON' });
      }
    }
    return { events, diagnostics };
  }

  finish(): StreamDiagnostic[] {
    if (!this.buffer.trim()) return [];
    this.buffer = '';
    return [{ code: 'malformed_sse', message: 'stream ended with an incomplete SSE event' }];
  }
}

export function makeLessonEvent<T>(
  sessionId: string,
  turnId: string,
  sequence: number,
  type: LessonEvent<T>['type'],
  payload: T
): LessonEvent<T> {
  return { version: LESSON_EVENT_VERSION, sessionId, turnId, sequence, type, payload };
}
