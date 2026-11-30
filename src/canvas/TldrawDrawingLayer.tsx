/**
 * ChalkTalk — Legacy tldraw rendering adapter
 *
 * The active lesson path uses the renderer-independent scene graph with the SVG
 * adapter. This adapter remains available for future tldraw integration and is
 * intentionally not mounted by the current lesson page.
 *
 * FeynmanAI-inspired: tldraw canvas overlay that the LLM drives programmatically.
 * The tutor draws arrows, labels, circles, and highlights in real time while
 * speaking, replicating a teacher at a chalkboard.
 */

import { useEffect, useRef, useCallback, useState } from 'react';
import { Tldraw, createShapeId, type Editor, type TLShapeId } from 'tldraw';
import 'tldraw/tldraw.css';
import type { DrawingAction, DrawingFrame } from './DrawingTypes';

const VALID_TL_COLORS = new Set([
  'black',
  'grey',
  'light-violet',
  'violet',
  'blue',
  'light-blue',
  'yellow',
  'orange',
  'green',
  'light-green',
  'light-red',
  'red',
  'white',
]);

// tldraw only accepts specific named colors for shape color prop
const TL_COLOR_MAP: Record<string, string> = {
  '#fbbf24': 'yellow',
  amber: 'yellow',
  '#60a5fa': 'light-blue',
  '#ef4444': 'red',
  '#22c55e': 'green',
  '#ffffff': 'white',
  '#000000': 'black',
};

function tlColor(color: string | undefined): string {
  if (!color) return 'black';
  const normalized = color.trim().toLowerCase();
  if (normalized === 'white' || normalized === '#ffffff') return 'black';
  if (VALID_TL_COLORS.has(normalized)) return normalized;
  return TL_COLOR_MAP[normalized] ?? 'black';
}

function finite(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

interface TldrawDrawingLayerProps {
  frames: DrawingFrame[];
  autoPlay: boolean;
  onComplete: () => void;
  onFrameStart?: (frameIndex: number) => void;
}

export function TldrawDrawingLayer({
  frames,
  autoPlay,
  onComplete,
  onFrameStart,
}: TldrawDrawingLayerProps) {
  const editorRef = useRef<Editor | null>(null);
  const createdShapeIdsRef = useRef<TLShapeId[]>([]);
  const generationRef = useRef(0);
  const [isEditorReady, setIsEditorReady] = useState(false);
  const onCompleteRef = useRef(onComplete);
  const onFrameStartRef = useRef(onFrameStart);
  onCompleteRef.current = onComplete;
  onFrameStartRef.current = onFrameStart;

  const handleMount = useCallback((editor: Editor) => {
    editorRef.current = editor;
    // Tutor actions use 0..1000 board coordinates. Position tldraw's camera
    // over that same area instead of its default origin-centered viewport.
    editor.zoomToBounds({ x: 0, y: 0, w: 1000, h: 1000 }, { animation: { duration: 0 }, inset: 0 });
    setIsEditorReady(true);
  }, []);

  const clearShapes = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (createdShapeIdsRef.current.length > 0) {
      editor.deleteShapes(createdShapeIdsRef.current);
      createdShapeIdsRef.current = [];
    }
  }, []);

  const createShapeFromAction = useCallback(
    (action: DrawingAction): TLShapeId | null => {
      const editor = editorRef.current;
      if (!editor) return null;
      const createShape = (record: Record<string, unknown>) => editor.createShape(record as never);

      const type = action.type;
      const color = tlColor(action.color);
      const x = finite(action.x, 0);
      const y = finite(action.y, 0);

      try {
        switch (type) {
          case 'drawText': {
            return null;
          }
          case 'drawArrow':
          case 'drawLine': {
            const id = createShapeId();
            const x2 = finite(action.x2, x + 100);
            const y2 = finite(action.y2, y + 100);
            const minX = Math.min(x, x2);
            const minY = Math.min(y, y2);
            createShape({
              id,
              type: 'arrow',
              x: minX,
              y: minY,
              props: {
                start: { x: x - minX, y: y - minY },
                end: { x: x2 - minX, y: y2 - minY },
                color,
              },
            });
            return id;
          }
          case 'drawCircle': {
            const id = createShapeId();
            const r = finite(action.radius, 20) / 2;
            createShape({
              id,
              type: 'geo',
              x: x - r,
              y: y - r,
              props: {
                geo: 'ellipse',
                w: Math.max(1, r * 2),
                h: Math.max(1, r * 2),
                color,
                fill: 'none',
              },
            });
            return id;
          }
          case 'drawRect': {
            const id = createShapeId();
            // LLM drawing coordinates are normalized-ish. Keep annotations compact so
            // one malformed frame cannot cover the whole wide board.
            const w = Math.min(520, Math.max(1, finite(action.width, 100)));
            const h = Math.min(260, Math.max(1, finite(action.height, 100)));
            createShape({
              id,
              type: 'geo',
              x,
              y,
              props: {
                geo: 'rectangle',
                w,
                h,
                color,
                fill: 'none',
              },
            });
            return id;
          }
          case 'highlight': {
            const id = createShapeId();
            const w = Math.min(520, Math.max(1, finite(action.width, 200)));
            const h = Math.min(260, Math.max(1, finite(action.height, 80)));
            createShape({
              id,
              type: 'geo',
              x,
              y,
              props: {
                geo: 'rectangle',
                w,
                h,
                color: 'yellow',
                fill: 'semi',
              },
            });
            return id;
          }
          case 'clear':
            clearShapes();
            return null;
          default:
            return null;
        }
      } catch (error) {
        console.error('Tldraw shape creation error:', error);
        return null;
      }
    },
    [clearShapes]
  );

  const playFrames = useCallback(
    (frs: DrawingFrame[]) => {
      const gen = ++generationRef.current;
      clearShapes();

      let delay = 0;
      frs.forEach((frame, index) => {
        setTimeout(() => {
          if (gen !== generationRef.current) return;
          onFrameStartRef.current?.(index);

          frame.actions.forEach((action) => {
            const id = createShapeFromAction(action);
            if (id) createdShapeIdsRef.current.push(id);
          });
        }, delay);
        delay += frame.delayMs ?? 800;
      });

      setTimeout(() => {
        if (gen !== generationRef.current) return;
        onCompleteRef.current();
      }, delay + 500);
    },
    [clearShapes, createShapeFromAction]
  );

  useEffect(() => {
    if (autoPlay && frames.length > 0 && isEditorReady) {
      playFrames(frames);
    }
    return () => {
      generationRef.current += 1;
    };
  }, [frames, autoPlay, isEditorReady, playFrames]);

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      clearShapes();
    };
  }, [clearShapes]);

  return (
    <div
      className="tldraw-layer"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 20,
        overflow: 'visible',
      }}
    >
      <div style={{ width: '100%', height: '100%' }}>
        <Tldraw
          onMount={handleMount}
          hideUi
          components={{ Background: () => null }}
        />
      </div>
    </div>
  );
}
