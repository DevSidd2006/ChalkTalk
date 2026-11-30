import type { ChalkScriptSegment } from '../contracts/chalkScript';

/** True when a lesson update only appends segments, preserving prior board work. */
export function isAppendOnlySegmentUpdate(
  previous: readonly ChalkScriptSegment[],
  next: readonly ChalkScriptSegment[],
): boolean {
  return previous.length <= next.length && previous.every((segment, index) => next[index] === segment);
}

/** Tracks the next action so cancelled append-only effects can resume safely. */
export class SegmentPlaybackCursor {
  private segments: readonly ChalkScriptSegment[] = [];
  private segmentIndex = 0;
  private actionIndex = 0;
  private segmentStarted = false;

  reconcile(next: readonly ChalkScriptSegment[]): boolean {
    const appendOnly = isAppendOnlySegmentUpdate(this.segments, next);
    if (!appendOnly) {
      this.segmentIndex = 0;
      this.actionIndex = 0;
    }
    this.segments = next;
    return appendOnly;
  }

  position(): { segmentIndex: number; actionIndex: number } {
    return { segmentIndex: this.segmentIndex, actionIndex: this.actionIndex };
  }

  beginSegment(index: number): boolean {
    if (index !== this.segmentIndex || this.segmentStarted) return false;
    this.segmentStarted = true;
    return true;
  }

  completeAction(index: number): void {
    this.actionIndex = index + 1;
  }

  completeSegment(index: number): void {
    this.segmentIndex = index + 1;
    this.actionIndex = 0;
    this.segmentStarted = false;
  }

  reset(): void {
    this.segments = [];
    this.segmentIndex = 0;
    this.actionIndex = 0;
    this.segmentStarted = false;
  }
}
