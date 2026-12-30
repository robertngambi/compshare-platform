import type { PcbLayerId, TraceCornerStyle } from '../../types';

export interface Point2D {
  x: number;
  y: number;
}

export type CopperFeatureKind = 'pad' | 'custom_pad' | 'via' | 'trace_seg';

export interface CopperFeature {
  id: string;
  kind: CopperFeatureKind;
  layer: PcbLayerId | 'all';
  netName: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  halfWidthMm: number;
  shape: 'circle' | 'rect' | 'segment';
  cx: number;
  cy: number;
  widthMm?: number;
  heightMm?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

export interface SnapCandidate {
  x: number;
  y: number;
  kind: 'pad' | 'via' | 'trace';
  netName: string;
  label: string;
  layer?: PcbLayerId | 'all';
}

export interface RouteSegmentResult {
  points: Point2D[];
  endPoint: Point2D;
  blocked: boolean;
  hugged: boolean;
  violationCount: number;
}

export interface GhostPathResult {
  points: Point2D[];
  target: { x: number; y: number; netName: string; label: string } | null;
  valid: boolean;
  retriesUsed: number;
  crossLayerNoVia?: boolean;
}

export type RouterPhase = 'IDLE' | 'PREVIEW' | 'COMMITTED_VERTEX' | 'FINISH';

export interface RouterSnapshot {
  phase: RouterPhase;
  activeLayer: PcbLayerId;
  activeNet: string | null;
  committedPoints: Point2D[];
  previewPoints: Point2D[];
  lastValidEndPoint: Point2D | null;
  ghostPath: GhostPathResult | null;
  blocked: boolean;
  hugged: boolean;
  hoverSnap: SnapCandidate | null;
  cursorSvg: Point2D | null;
}

export interface RoutingOptions {
  traceWidthMm: number;
  clearanceMm: number;
  cornerStyle: TraceCornerStyle;
}
