/**
 * ChalkTalk — DrawingLayer
 *
 * SVG overlay that sits on top of ChalkboardCanvas. Executes LLM-generated
 * drawing actions frame-by-frame in real time while the tutor speaks.
 * FeynmanAI-style: draw arrows, labels, circles, highlights as explanation streams.
 */

import { useEffect, useRef, useCallback, useState } from 'react';
import type { DrawingAction, DrawingSession } from './DrawingTypes';
import { sanitizeDrawingFrames } from './drawingValidation';
import { sanitizeSvgMarkup } from './svgSanitizer';

const DEFAULT_COLOR = '#fbbf24'; // chalk amber
const DEFAULT_LINE_WIDTH = 3;

interface DrawingLayerProps {
  session: DrawingSession | null;
  onFrameComplete?: (frameIndex: number) => void;
  onSessionComplete?: () => void;
  width: number;
  height: number;
}

export function DrawingLayer({
  session,
  onFrameComplete,
  onSessionComplete,
  width,
  height,
}: DrawingLayerProps) {
  const rafRef = useRef<number | null>(null);
  const frameStartRef = useRef<number | null>(null);
  const actionIndexRef = useRef(0);
  const isAnimatingRef = useRef(false);
  const activeSessionIdRef = useRef<string | null>(null);
  const svgRef = useRef<HTMLDivElement>(null);
  const [activeSvg, setActiveSvg] = useState<string | null>(null);
  const [drawnElements, setDrawnElements] = useState<Array<{
    id: string;
    type: DrawingAction['type'];
    x?: number;
    y?: number;
    x2?: number;
    y2?: number;
    radius?: number;
    width?: number;
    height?: number;
    text?: string;
    color?: string;
    widthPx?: number;
    fontSize?: number;
  }>>([]);

  const clearCanvas = useCallback(() => {
    setDrawnElements([]);
    setActiveSvg(null);
    actionIndexRef.current = 0;
  }, []);

  const executeAction = useCallback(
    (action: DrawingAction) => {
      if (action.type === 'clear') {
        setDrawnElements([]);
        return;
      }
      setDrawnElements((prev) => [
        ...prev,
        {
          id: action.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: action.type,
          x: action.x,
          y: action.y,
          x2: action.x2,
          y2: action.y2,
          radius: action.radius,
          width: action.width,
          height: action.height,
          text: action.text,
          color: action.color ?? DEFAULT_COLOR,
          widthPx: action.widthPx ?? DEFAULT_LINE_WIDTH,
          fontSize: action.fontSize,
        },
      ]);
    },
    []
  );

  const playSession = useCallback(
    (s: DrawingSession) => {
      if (isAnimatingRef.current) return;
      const safeSession: DrawingSession = {
        ...s,
        frames: sanitizeDrawingFrames(s.frames).slice(0, 100),
        currentFrame: Math.max(0, Math.min(s.currentFrame, Math.max(0, s.frames.length - 1))),
      };
      isAnimatingRef.current = true;
      actionIndexRef.current = 0;
      setDrawnElements([]);

      const loop = (timestamp: number) => {
        if (!isAnimatingRef.current) return;

        if (frameStartRef.current === null) {
          frameStartRef.current = timestamp;
        }

        const elapsed = timestamp - frameStartRef.current;

        const currentFrame = safeSession.frames[safeSession.currentFrame];
        if (!currentFrame) {
          isAnimatingRef.current = false;
          frameStartRef.current = null;
          onSessionComplete?.();
          return;
        }

        if (currentFrame.svgMarkup) {
          const sanitized = sanitizeSvgMarkup(currentFrame.svgMarkup);
          if (sanitized) {
            setActiveSvg(sanitized);
          }
        }

        while (actionIndexRef.current < currentFrame.actions.length) {
          const action = currentFrame.actions[actionIndexRef.current];
          const actionDelay = actionIndexRef.current * 120;
          if (elapsed >= actionDelay) {
            executeAction(action);
            actionIndexRef.current += 1;
          } else {
            break;
          }
        }

        if (actionIndexRef.current >= currentFrame.actions.length) {
          const frameDelay = currentFrame.delayMs ?? 800;
          if (elapsed >= actionIndexRef.current * 120 + frameDelay) {
            onFrameComplete?.(safeSession.currentFrame);
            safeSession.currentFrame += 1;
            actionIndexRef.current = 0;
            frameStartRef.current = timestamp;
            if (safeSession.currentFrame >= safeSession.frames.length) {
              isAnimatingRef.current = false;
              frameStartRef.current = null;
              onSessionComplete?.();
              return;
            }
          }
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    },
    [executeAction, onFrameComplete, onSessionComplete]
  );

  useEffect(() => {
    if (!session) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      isAnimatingRef.current = false;
      frameStartRef.current = null;
      actionIndexRef.current = 0;
      activeSessionIdRef.current = null;
      clearCanvas();
      return;
    }

    if (session.id !== activeSessionIdRef.current && session.isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      isAnimatingRef.current = false;
      frameStartRef.current = null;
      actionIndexRef.current = 0;
      activeSessionIdRef.current = session.id;
      playSession({ ...session, currentFrame: 0 });
    }
  }, [session, playSession, clearCanvas]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      isAnimatingRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!svgRef.current) return;
    svgRef.current.innerHTML = activeSvg ?? '';
    return () => {
      if (svgRef.current) svgRef.current.innerHTML = '';
    };
  }, [activeSvg]);

  if (activeSvg) {
    return (
      <div
        ref={svgRef}
        className="drawing-overlay svg-diagram-layer"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '8px',
        }}
      />
    );
  }

  return (
    <svg
      className="drawing-overlay"
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      width={width}
      height={height}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        pointerEvents: 'none',
        width: '100%',
        height: '100%',
        overflow: 'visible',
      }}
    >
      {drawnElements.map((el) => {
        switch (el.type) {
          case 'drawArrow': {
            const angle = Math.atan2(
              (el.y2 ?? 0) - (el.y ?? 0),
              (el.x2 ?? 0) - (el.x ?? 0)
            );
            const headLen = 12;
            return (
              <g key={el.id}>
                <line
                  x1={el.x ?? 0}
                  y1={el.y ?? 0}
                  x2={el.x2 ?? 0}
                  y2={el.y2 ?? 0}
                  stroke={el.color ?? DEFAULT_COLOR}
                  strokeWidth={el.widthPx ?? DEFAULT_LINE_WIDTH}
                  strokeLinecap="round"
                />
                <polygon
                  points={`${el.x2 ?? 0},${el.y2 ?? 0} ${(el.x2 ?? 0) - headLen * Math.cos(angle - Math.PI / 6)},${(el.y2 ?? 0) - headLen * Math.sin(angle - Math.PI / 6)} ${(el.x2 ?? 0) - headLen * Math.cos(angle + Math.PI / 6)},${(el.y2 ?? 0) - headLen * Math.sin(angle + Math.PI / 6)}`}
                  fill={el.color ?? DEFAULT_COLOR}
                />
              </g>
            );
          }
          case 'drawLine':
            return (
              <line
                key={el.id}
                x1={el.x ?? 0}
                y1={el.y ?? 0}
                x2={el.x2 ?? 0}
                y2={el.y2 ?? 0}
                stroke={el.color ?? DEFAULT_COLOR}
                strokeWidth={el.widthPx ?? DEFAULT_LINE_WIDTH}
                strokeLinecap="round"
              />
            );
          case 'drawCircle':
            return (
              <circle
                key={el.id}
                cx={el.x ?? 0}
                cy={el.y ?? 0}
                r={el.radius ?? 10}
                fill="none"
                stroke={el.color ?? DEFAULT_COLOR}
                strokeWidth={el.widthPx ?? DEFAULT_LINE_WIDTH}
              />
            );
          case 'drawRect':
            return (
              <rect
                key={el.id}
                x={el.x ?? 0}
                y={el.y ?? 0}
                width={el.width ?? 50}
                height={el.height ?? 50}
                fill="none"
                stroke={el.color ?? DEFAULT_COLOR}
                strokeWidth={el.widthPx ?? DEFAULT_LINE_WIDTH}
              />
            );
          case 'drawText':
            return (
              <text
                key={el.id}
                x={el.x ?? 0}
                y={el.y ?? 0}
                fill={el.color ?? DEFAULT_COLOR}
                fontSize={el.fontSize ?? 16}
                fontFamily="system-ui, sans-serif"
                fontWeight="700"
              >
                {el.text}
              </text>
            );
          case 'highlight':
            return (
              <rect
                key={el.id}
                x={el.x ?? 0}
                y={el.y ?? 0}
                width={el.width ?? 100}
                height={el.height ?? 40}
                fill={el.color ?? DEFAULT_COLOR}
                fillOpacity={0.25}
                stroke={el.color ?? DEFAULT_COLOR}
                strokeWidth={1}
                rx={4}
              />
            );
          case 'clear':
            return null;
          default:
            return null;
        }
      })}
    </svg>
  );
}
