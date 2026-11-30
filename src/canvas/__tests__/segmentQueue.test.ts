import { describe, expect, it } from 'vitest';
import type { ChalkScriptSegment } from '../../contracts/chalkScript';
import { isAppendOnlySegmentUpdate, SegmentPlaybackCursor } from '../segmentQueue';

const segment = (id: string): ChalkScriptSegment => ({ id, actions: [] });

describe('isAppendOnlySegmentUpdate', () => {
  it('preserves the current run cursor when segments are appended', () => {
    const first = segment('first');
    expect(isAppendOnlySegmentUpdate([first], [first, segment('second')])).toBe(true);
  });

  it('restarts playback when content is replaced or removed', () => {
    const first = segment('first');
    expect(isAppendOnlySegmentUpdate([first], [segment('replacement')])).toBe(false);
    expect(isAppendOnlySegmentUpdate([first], [])).toBe(false);
  });

  it('treats an unchanged segment list as append-compatible', () => {
    const first = segment('first');
    expect(isAppendOnlySegmentUpdate([first], [first])).toBe(true);
  });

  it('retains the next action across an append and resets on replacement', () => {
    const first = segment('first');
    const second = segment('second');
    const cursor = new SegmentPlaybackCursor();
    expect(cursor.reconcile([first])).toBe(true);
    cursor.completeAction(0);
    expect(cursor.position()).toEqual({ segmentIndex: 0, actionIndex: 1 });

    expect(cursor.reconcile([first, second])).toBe(true);
    expect(cursor.position()).toEqual({ segmentIndex: 0, actionIndex: 1 });
    cursor.completeSegment(0);
    expect(cursor.position()).toEqual({ segmentIndex: 1, actionIndex: 0 });

    expect(cursor.reconcile([segment('replacement')])).toBe(false);
    expect(cursor.position()).toEqual({ segmentIndex: 0, actionIndex: 0 });
  });

  it('resets its segment list and cursor when the board clears', () => {
    const cursor = new SegmentPlaybackCursor();
    cursor.reconcile([segment('first')]);
    cursor.completeSegment(0);
    cursor.reset();
    expect(cursor.reconcile([segment('new-lesson')])).toBe(true);
    expect(cursor.position()).toEqual({ segmentIndex: 0, actionIndex: 0 });
  });
});
