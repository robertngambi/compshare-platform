import type { PcbLayerId, TraceCornerStyle } from '../../types';
import type { CopperSpatialIndex } from './spatialIndex';
import type { CopperFeature, Point2D, RouteSegmentResult } from './types';
import { buildSegmentTransition } from './smoothing';

export function isSameNetName(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const na = a.trim().toUpperCase();
  const nb = b.trim().toUpperCase();
  if (!na || !nb || na === 'NET' || nb === 'NET') return false;
  return na === nb;
}

export function closestPointOnSeg(p: Point2D, a: Point2D, b: Point2D): Point2D & { dist: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) {
    return { x: a.x, y: a.y, dist: Math.hypot(p.x - a.x, p.y - a.y) };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const cx = a.x + dx * t;
  const cy = a.y + dy * t;
  return { x: cx, y: cy, dist: Math.hypot(p.x - cx, p.y - cy) };
}

function ccw(a: Point2D, b: Point2D, c: Point2D): number {
  return (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
}

export function segmentsIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const d1 = ccw(a1, a2, b1);
  const d2 = ccw(a1, a2, b2);
  const d3 = ccw(b1, b2, a1);
  const d4 = ccw(b1, b2, a2);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  return false;
}

export function segmentToSegmentDistance(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): number {
  if (segmentsIntersect(a1, a2, b1, b2)) return 0;
  return Math.min(
    closestPointOnSeg(a1, b1, b2).dist,
    closestPointOnSeg(a2, b1, b2).dist,
    closestPointOnSeg(b1, a1, a2).dist,
    closestPointOnSeg(b2, a1, a2).dist
  );
}

function pointToAabbDistance(p: Point2D, minX: number, minY: number, maxX: number, maxY: number): number {
  const dx = p.x < minX ? minX - p.x : p.x > maxX ? p.x - maxX : 0;
  const dy = p.y < minY ? minY - p.y : p.y > maxY ? p.y - maxY : 0;
  return Math.hypot(dx, dy);
}

export function segmentToAabbDistance(
  a: Point2D,
  b: Point2D,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): number {
  if (
    pointToAabbDistance(a, minX, minY, maxX, maxY) === 0 ||
    pointToAabbDistance(b, minX, minY, maxX, maxY) === 0
  ) {
    return 0;
  }
  const corners: [Point2D, Point2D][] = [
    [{ x: minX, y: minY }, { x: maxX, y: minY }],
    [{ x: maxX, y: minY }, { x: maxX, y: maxY }],
    [{ x: maxX, y: maxY }, { x: minX, y: maxY }],
    [{ x: minX, y: maxY }, { x: minX, y: minY }],
  ];
  let best = Infinity;
  for (const [c1, c2] of corners) {
    const d = segmentToSegmentDistance(a, b, c1, c2);
    if (d === 0) return 0;
    if (d < best) best = d;
  }
  return best;
}

/**
 * Signed edge-to-edge clearance gap (mm) between segment (a, b) with radius traceHalfWidth and feature.
 */
export function segmentToFeatureEdgeGap(
  a: Point2D,
  b: Point2D,
  feature: CopperFeature,
  traceHalfWidth: number
): number {
  if (feature.shape === 'circle') {
    const centerDist = closestPointOnSeg({ x: feature.cx, y: feature.cy }, a, b).dist;
    return centerDist - traceHalfWidth - feature.halfWidthMm;
  }
  if (feature.shape === 'rect') {
    const boxDist = segmentToAabbDistance(a, b, feature.minX, feature.minY, feature.maxX, feature.maxY);
    return boxDist - traceHalfWidth;
  }
  const fA = { x: feature.x1 ?? feature.cx, y: feature.y1 ?? feature.cy };
  const fB = { x: feature.x2 ?? feature.cx, y: feature.y2 ?? feature.cy };
  const segDist = segmentToSegmentDistance(a, b, fA, fB);
  return segDist - traceHalfWidth - feature.halfWidthMm;
}

export function pointToFeatureEdgeGap(p: Point2D, feature: CopperFeature): number {
  if (feature.shape === 'circle') {
    return Math.hypot(p.x - feature.cx, p.y - feature.cy) - feature.halfWidthMm;
  }
  if (feature.shape === 'rect') {
    return pointToAabbDistance(p, feature.minX, feature.minY, feature.maxX, feature.maxY);
  }
  const fA = { x: feature.x1 ?? feature.cx, y: feature.y1 ?? feature.cy };
  const fB = { x: feature.x2 ?? feature.cx, y: feature.y2 ?? feature.cy };
  return closestPointOnSeg(p, fA, fB).dist - feature.halfWidthMm;
}

export function isFeatureExemptEndpoint(
  feature: CopperFeature,
  activeNet: string | null,
  originPt?: Point2D | null,
  targetSnapPt?: Point2D | null
): boolean {
  if (isSameNetName(activeNet, feature.netName)) return true;
  if (originPt && pointToFeatureEdgeGap(originPt, feature) <= 0.14) return true;
  if (targetSnapPt && pointToFeatureEdgeGap(targetSnapPt, feature) <= 0.14) return true;
  return false;
}

export interface ViolationDetail {
  feature: CopperFeature;
  gapMm: number;
  requiredClearanceMm: number;
}

/**
 * Validates all segments in a polyline against the R-Tree copper spatial index.
 */
export function checkPolylineClearance(
  points: Point2D[],
  activeLayer: PcbLayerId,
  activeNet: string | null,
  traceWidthMm: number,
  clearanceMm: number,
  spatialIndex: CopperSpatialIndex,
  originPt?: Point2D | null,
  targetSnapPt?: Point2D | null
): ViolationDetail[] {
  if (points.length < 2) return [];
  const halfW = Math.max(0.08, traceWidthMm * 0.5);
  const searchPad = clearanceMm + halfW + 0.5;
  const violations: ViolationDetail[] = [];
  const seenFeatureIds = new Set<string>();

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) continue;

    const minX = Math.min(a.x, b.x) - searchPad;
    const minY = Math.min(a.y, b.y) - searchPad;
    const maxX = Math.max(a.x, b.x) + searchPad;
    const maxY = Math.max(a.y, b.y) + searchPad;

    const candidates = spatialIndex.queryBounds(minX, minY, maxX, maxY, activeLayer);
    for (const feat of candidates) {
      if (isFeatureExemptEndpoint(feat, activeNet, originPt, targetSnapPt)) continue;
      const gap = segmentToFeatureEdgeGap(a, b, feat, halfW);
      if (gap < clearanceMm - 0.008) {
        if (!seenFeatureIds.has(feat.id)) {
          seenFeatureIds.add(feat.id);
          violations.push({
            feature: feat,
            gapMm: gap,
            requiredClearanceMm: clearanceMm,
          });
        }
      }
    }
  }

  return violations;
}

/**
 * Compute perpendicular clearance-hugging push vector away from a violating obstacle feature.
 */
function pushPointOutsideFeature(
  pt: Point2D,
  startPt: Point2D,
  feature: CopperFeature,
  requiredCenterGap: number
): Point2D {
  let closestRef: Point2D = { x: feature.cx, y: feature.cy };
  if (feature.shape === 'segment') {
    const fA = { x: feature.x1 ?? feature.cx, y: feature.y1 ?? feature.cy };
    const fB = { x: feature.x2 ?? feature.cx, y: feature.y2 ?? feature.cy };
    const proj = closestPointOnSeg(pt, fA, fB);
    closestRef = { x: proj.x, y: proj.y };
  } else if (feature.shape === 'rect') {
    closestRef = {
      x: Math.max(feature.minX, Math.min(feature.maxX, pt.x)),
      y: Math.max(feature.minY, Math.min(feature.maxY, pt.y)),
    };
  }

  let vx = pt.x - closestRef.x;
  let vy = pt.y - closestRef.y;
  let len = Math.hypot(vx, vy);

  if (len < 1e-4) {
    // Fall back perpendicular to startPt -> feature vector
    const sx = feature.cx - startPt.x;
    const sy = feature.cy - startPt.y;
    const sl = Math.hypot(sx, sy) || 1;
    vx = -sy / sl;
    vy = sx / sl;
    len = 1;
  }

  const ux = vx / len;
  const uy = vy / len;
  const needed =
    feature.shape === 'rect'
      ? Math.max(0.05, requiredCenterGap - feature.halfWidthMm)
      : requiredCenterGap;

  return {
    x: Number((closestRef.x + ux * needed).toFixed(3)),
    y: Number((closestRef.y + uy * needed).toFixed(3)),
  };
}

/**
 * Clearance-aware live segment router:
 * - Queries R-Tree neighborhood (`clearance + traceWidth + 2mm`)
 * - Allows clean routes unobstructed
 * - On single-neighbor violation, hugs cleanly around obstacle perimeter at exact clearance
 * - On multi-neighbor cornered trap, blocks commit and preserves `lastValidEndPt` (triggers red 'X')
 */
export function route_segment(
  startPt: Point2D,
  cursorPt: Point2D,
  activeLayer: PcbLayerId,
  activeNet: string | null,
  traceWidthMm: number,
  clearanceMm: number,
  cornerStyle: TraceCornerStyle,
  lastValidEndPt: Point2D | null,
  spatialIndex: CopperSpatialIndex,
  originPt?: Point2D | null,
  targetSnapPt?: Point2D | null
): RouteSegmentResult {
  const halfW = Math.max(0.08, traceWidthMm * 0.5);
  const directPts = buildSegmentTransition(startPt, cursorPt, cornerStyle);
  const initialViolations = checkPolylineClearance(
    directPts,
    activeLayer,
    activeNet,
    traceWidthMm,
    clearanceMm,
    spatialIndex,
    originPt || startPt,
    targetSnapPt
  );

  if (initialViolations.length === 0) {
    return {
      points: directPts,
      endPoint: cursorPt,
      blocked: false,
      hugged: false,
      violationCount: 0,
    };
  }

  // Primary offending obstacle (deepest clearance penetration)
  const sortedViolations = [...initialViolations].sort((a, b) => a.gapMm - b.gapMm);
  const primary = sortedViolations[0].feature;
  const reqCenterGap = clearanceMm + halfW + primary.halfWidthMm + 0.03;

  // Candidate 1: Push cursor endpoint cleanly along obstacle outward normal
  const pushedEnd = pushPointOutsideFeature(cursorPt, startPt, primary, reqCenterGap);

  // Candidate 2: Perpendicular shoulder waypoint hugging around mid-segment obstacle
  const segDx = cursorPt.x - startPt.x;
  const segDy = cursorPt.y - startPt.y;
  const segLen = Math.hypot(segDx, segDy) || 1;
  const perpX = -segDy / segLen;
  const perpY = segDx / segLen;
  const shoulderOffset = clearanceMm + halfW + primary.halfWidthMm + 0.08;
  const candShoulderA: Point2D = {
    x: Number((primary.cx + perpX * shoulderOffset).toFixed(3)),
    y: Number((primary.cy + perpY * shoulderOffset).toFixed(3)),
  };
  const candShoulderB: Point2D = {
    x: Number((primary.cx - perpX * shoulderOffset).toFixed(3)),
    y: Number((primary.cy - perpY * shoulderOffset).toFixed(3)),
  };

  const candidates: Array<{ end: Point2D; pts: Point2D[] }> = [
    { end: pushedEnd, pts: buildSegmentTransition(startPt, pushedEnd, cornerStyle) },
    {
      end: cursorPt,
      pts: [
        ...buildSegmentTransition(startPt, candShoulderA, cornerStyle),
        ...buildSegmentTransition(candShoulderA, cursorPt, cornerStyle).slice(1),
      ],
    },
    {
      end: cursorPt,
      pts: [
        ...buildSegmentTransition(startPt, candShoulderB, cornerStyle),
        ...buildSegmentTransition(candShoulderB, cursorPt, cornerStyle).slice(1),
      ],
    },
  ];

  // If cursor itself is trapped inside/against obstacle, also test shoulder+pushedEnd combos
  candidates.push({
    end: pushedEnd,
    pts: [
      ...buildSegmentTransition(startPt, candShoulderA, cornerStyle),
      ...buildSegmentTransition(candShoulderA, pushedEnd, cornerStyle).slice(1),
    ],
  });
  candidates.push({
    end: pushedEnd,
    pts: [
      ...buildSegmentTransition(startPt, candShoulderB, cornerStyle),
      ...buildSegmentTransition(candShoulderB, pushedEnd, cornerStyle).slice(1),
    ],
  });

  // Also test reversed corner transition if miter45/ortho90 shoulder clipped the other side
  if (directPts.length === 3) {
    const altKnee: Point2D =
      Math.abs(segDx) > Math.abs(segDy)
        ? { x: startPt.x, y: cursorPt.y }
        : { x: cursorPt.x, y: startPt.y };
    candidates.push({ end: cursorPt, pts: [startPt, altKnee, cursorPt] });
  }

  for (const cand of candidates) {
    const vCheck = checkPolylineClearance(
      cand.pts,
      activeLayer,
      activeNet,
      traceWidthMm,
      clearanceMm,
      spatialIndex,
      originPt || startPt,
      targetSnapPt
    );
    if (vCheck.length === 0) {
      return {
        points: cand.pts,
        endPoint: cand.end,
        blocked: false,
        hugged: true,
        violationCount: 0,
      };
    }
  }

  // Multi-neighbor trap / cornered: revert to last valid endpoint and signal blocked ('X')
  const fallbackEnd = lastValidEndPt || startPt;
  const fallbackPts =
    Math.hypot(fallbackEnd.x - startPt.x, fallbackEnd.y - startPt.y) > 0.02
      ? buildSegmentTransition(startPt, fallbackEnd, cornerStyle)
      : [startPt];

  return {
    points: fallbackPts,
    endPoint: fallbackEnd,
    blocked: true,
    hugged: false,
    violationCount: initialViolations.length,
  };
}
