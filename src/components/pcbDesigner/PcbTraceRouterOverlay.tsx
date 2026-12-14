import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { RouterSnapshot } from '../../utils/pcbRouter';

export interface PcbTraceRouterOverlayHandle {
  pushSnapshot: (snapshot: RouterSnapshot | null) => void;
}

interface PcbTraceRouterOverlayProps {
  width: number;
  height: number;
  viewBox: string;
  traceWidthMm: number;
  layerColor: string;
}

export const PcbTraceRouterOverlay = React.forwardRef<
  PcbTraceRouterOverlayHandle,
  PcbTraceRouterOverlayProps
>(({ width, height, viewBox, traceWidthMm, layerColor }, ref) => {
  const [snapshot, setSnapshot] = useState<RouterSnapshot | null>(null);
  const pendingRef = useRef<RouterSnapshot | null>(null);
  const rafIdRef = useRef<number | null>(null);

  useImperativeHandle(ref, () => ({
    pushSnapshot(next: RouterSnapshot | null) {
      pendingRef.current = next;
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        setSnapshot(pendingRef.current);
      });
    },
  }));

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  if (!snapshot) return null;

  const { committedPoints, previewPoints, ghostPath, blocked, hugged, hoverSnap, cursorSvg } = snapshot;
  const strokeW = Math.max(0.2, traceWidthMm);

  return (
    <svg
      width={width}
      height={height}
      viewBox={viewBox}
      shapeRendering="geometricPrecision"
      className="pointer-events-none absolute inset-0 block z-10"
    >
      {/* Committed draft trace segments (already clearance-verified) */}
      {committedPoints.length >= 2 && (
        <polyline
          points={committedPoints.map(p => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={layerColor}
          strokeWidth={strokeW}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Dashed Obstacle-Weaving A* Ghost Route (Enter target) */}
      {ghostPath && ghostPath.points.length >= 2 && (
        <g pointerEvents="none">
          <polyline
            points={ghostPath.points.map(p => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke={ghostPath.valid ? layerColor : '#ef4444'}
            strokeWidth={Math.max(0.18, strokeW * 0.92)}
            strokeOpacity={ghostPath.valid ? 0.48 : 0.35}
            strokeDasharray="0.7 0.45"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {ghostPath.target && (
            <circle
              cx={ghostPath.target.x}
              cy={ghostPath.target.y}
              r={0.62}
              fill="none"
              stroke={ghostPath.valid ? '#fde047' : '#ef4444'}
              strokeOpacity={0.85}
              strokeDasharray="0.3 0.2"
              strokeWidth={0.13}
            />
          )}
        </g>
      )}

      {/* Live Clearance-Aware / Obstacle-Hugging Preview Segment */}
      {previewPoints.length >= 2 && (
        <>
          {hugged && !blocked && (
            <polyline
              points={previewPoints.map(p => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={strokeW + 0.22}
              strokeOpacity={0.28}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <polyline
            points={previewPoints.map(p => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke={blocked ? '#ef4444' : layerColor}
            strokeWidth={strokeW}
            strokeOpacity={blocked ? 0.65 : 0.88}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}

      {/* Pad / Via / Trace Snap Hover Ring */}
      {hoverSnap && !blocked && (
        <g transform={`translate(${hoverSnap.x}, ${hoverSnap.y})`}>
          <circle cx={0} cy={0} r={0.52} fill="none" stroke="#fde047" strokeWidth={0.12} />
          <circle cx={0} cy={0} r={0.14} fill="#fde047" />
        </g>
      )}

      {/* Red 'X' Blocked Indicator when trapped by neighboring copper */}
      {blocked && cursorSvg && (
        <g transform={`translate(${cursorSvg.x}, ${cursorSvg.y})`}>
          <circle cx={0} cy={0} r={0.78} fill="#7f1d1d" fillOpacity={0.55} stroke="#ef4444" strokeWidth={0.12} />
          <line x1={-0.46} y1={-0.46} x2={0.46} y2={0.46} stroke="#ef4444" strokeWidth={0.24} strokeLinecap="round" />
          <line x1={0.46} y1={-0.46} x2={-0.46} y2={0.46} stroke="#ef4444" strokeWidth={0.24} strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
});

PcbTraceRouterOverlay.displayName = 'PcbTraceRouterOverlay';
