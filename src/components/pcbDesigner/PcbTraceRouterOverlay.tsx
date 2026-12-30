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
  multiGhostPaths?: Array<{ points: Array<{ x: number; y: number }>; crossLayer?: boolean }>;
}

export const PcbTraceRouterOverlay = React.forwardRef<
  PcbTraceRouterOverlayHandle,
  PcbTraceRouterOverlayProps
>(({ width, height, viewBox, traceWidthMm, layerColor, multiGhostPaths }, ref) => {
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

  if (!snapshot && (!multiGhostPaths || multiGhostPaths.length === 0)) return null;

  const { committedPoints, previewPoints, ghostPath, blocked, hugged, hoverSnap, cursorSvg } = snapshot || {
    committedPoints: [],
    previewPoints: [],
    ghostPath: null,
    blocked: false,
    hugged: false,
    hoverSnap: null,
    cursorSvg: null,
  };
  const strokeW = Math.max(0.2, traceWidthMm);

  return (
    <svg
      width={width}
      height={height}
      viewBox={viewBox}
      shapeRendering="geometricPrecision"
      className="pointer-events-none absolute inset-0 block z-10"
    >
      <defs>
        <marker
          id="ghost-crosslayer-arrow"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#ffffff" fillOpacity={0.35} />
        </marker>
      </defs>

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

      {/* Multiple-trace parallel ghost previews (up to 8 traces) */}
      {multiGhostPaths &&
        multiGhostPaths.map((gp, idx) =>
          gp.points.length >= 2 ? (
            <polyline
              key={`mgp_${idx}`}
              points={gp.points.map(p => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke="#ffffff"
              strokeWidth={Math.max(0.16, strokeW * 0.85)}
              strokeOpacity={0.22}
              strokeDasharray={gp.crossLayer ? undefined : '0.38 0.28'}
              markerEnd={gp.crossLayer ? 'url(#ghost-crosslayer-arrow)' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null
        )}

      {/* Ghost Route (90% transparent white; cross-layer without via renders straight arrow line) */}
      {ghostPath && ghostPath.points.length >= 2 && (
        <g pointerEvents="none">
          {ghostPath.crossLayerNoVia ? (
            <line
              x1={ghostPath.points[0].x}
              y1={ghostPath.points[0].y}
              x2={ghostPath.points[ghostPath.points.length - 1].x}
              y2={ghostPath.points[ghostPath.points.length - 1].y}
              stroke="#ffffff"
              strokeWidth={Math.max(0.18, strokeW * 0.85)}
              strokeOpacity={0.22}
              markerEnd="url(#ghost-crosslayer-arrow)"
              strokeLinecap="round"
            />
          ) : (
            <polyline
              points={ghostPath.points.map(p => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke="#ffffff"
              strokeWidth={Math.max(0.16, strokeW * 0.85)}
              strokeOpacity={ghostPath.valid ? 0.22 : 0.16}
              strokeDasharray="0.34 0.28"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {ghostPath.target && ghostPath.target.label !== '__cursor__' && (
            <g transform={`translate(${ghostPath.target.x}, ${ghostPath.target.y})`} pointerEvents="none">
              <circle
                cx={0}
                cy={0}
                r={1.15}
                fill="none"
                stroke="#ffffff"
                strokeOpacity={0.32}
                strokeDasharray="0.24 0.22"
                strokeWidth={0.09}
              />
            </g>
          )}
        </g>
      )}

      {/* Live Clearance-Aware / Obstacle-Hugging Ghostly Dotted Preview Segment */}
      {previewPoints.length >= 2 && (
        <>
          {hugged && !blocked && (
            <polyline
              points={previewPoints.map(p => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={strokeW + 0.18}
              strokeOpacity={0.24}
              strokeDasharray="0.4 0.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <polyline
            points={previewPoints.map(p => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke={blocked ? '#ef4444' : '#ffffff'}
            strokeWidth={strokeW}
            strokeOpacity={blocked ? 0.7 : 0.26}
            strokeDasharray="0.42 0.32"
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
