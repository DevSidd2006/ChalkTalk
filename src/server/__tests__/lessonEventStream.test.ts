import { describe, expect, it } from 'vitest';
import { LessonEventSequencer, LessonEventSseParser, makeLessonEvent } from '../streaming/lessonEventStream';

describe('lesson event stream', () => {
  it('buffers out-of-order events and emits them in sequence', () => {
    const sequencer = new LessonEventSequencer();
    const first = makeLessonEvent('s', 't', 0, 'turn.started', {});
    const second = makeLessonEvent('s', 't', 1, 'segment.ready', { id: 'a' });
    expect(sequencer.push(second).events).toHaveLength(0);
    expect(sequencer.push(first).events.map((event) => event.sequence)).toEqual([0, 1]);
    expect(sequencer.push(second).diagnostics[0]?.code).toBe('duplicate_event');
  });

  it('does not parse incomplete JSON until the SSE block completes', () => {
    const parser = new LessonEventSseParser();
    const event = makeLessonEvent('s', 't', 0, 'turn.started', {});
    const encoded = `data: ${JSON.stringify(event)}\n\n`;
    expect(parser.pushChunk(encoded.slice(0, 12)).events).toHaveLength(0);
    expect(parser.pushChunk(encoded.slice(12)).events[0]?.type).toBe('turn.started');
    expect(parser.finish()).toEqual([]);
  });
});
