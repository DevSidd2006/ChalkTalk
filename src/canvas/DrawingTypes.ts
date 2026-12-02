/**
 * ChalkTalk — FeynmanAI-inspired real-time drawing actions
 *
 * The LLM streams canvas drawing commands (drawArrow, drawText, drawCircle,
 * drawLine, highlight, clear) that execute incrementally as the tutor speaks,
 * replicating a teacher drawing on a chalkboard while explaining.
 */

import type { ChalkScriptSegment } from '../contracts/chalkScript.js';

export type DrawingActionType =
  | 'drawArrow'
  | 'drawLine'
  | 'drawCircle'
  | 'drawRect'
  | 'drawText'
  | 'highlight'
  | 'clear'
  | 'pause'
  | 'wait';

export interface DrawingAction {
  type: DrawingActionType;
  id?: string;
  x?: number;
  y?: number;
  x2?: number;
  y2?: number;
  radius?: number;
  width?: number;
  height?: number;
  text?: string;
  color?: string;
  widthPx?: number; // line width
  duration?: number; // ms to wait before next action
  label?: string;
  fontSize?: number;
}

export interface DrawingFrame {
  actions: DrawingAction[];
  svgMarkup?: string; // optional rich sanitized <svg> diagram for conceptual lessons
  spokenPart: string; // chunk of speech to say while these actions draw
  delayMs?: number;   // pause after this frame before next
}

/** A visual unit accepted by the lesson pipeline during the legacy migration. */
export type LessonVisualSegment = DrawingFrame | ChalkScriptSegment;

export interface DrawingSession {
  id: string;
  frames: DrawingFrame[];
  currentFrame: number;
  isPlaying: boolean;
  isPaused: boolean;
}
