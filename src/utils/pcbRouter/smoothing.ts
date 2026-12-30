import type { TraceCornerStyle } from '../../types';
import type { Point2D, SnapCandidate } from './types';

function perpDistanceToSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/**
 * Douglas-Peucker polyline simplification preserving start/end endpoints.
 */
export function douglasPeucker(points: Point2D[], epsilon = 0.1): Point2D[] {
  if (points.length <= 2) return points.map(p => ({ x: Number(p.x.toFixed(3)), y: Number(p.y.toFixed(3)) }));

  let maxDist = 0;
  let splitIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpDistanceToSegment(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = douglasPeucker(points.slice(0, splitIdx + 1), epsilon);
    const right = douglasPeucker(points.slice(splitIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [
    { x: Number(first.x.toFixed(3)), y: Number(first.y.toFixed(3)) },
    { x: Number(last.x.toFixed(3)), y: Number(last.y.toFixed(3)) },
  ];
}

/**
 * Apply 2-point routing corner transition (miter45 / ortho90 / curved) between p0 and p1.
 */
export function buildSegmentTransition(p0: Point2D, p1: Point2D, style: TraceCornerStyle): Point2D[] {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  if (Math.abs(dx) < 0.03 || Math.abs(dy) < 0.03) {
    return [p0, p1];
  }
  if (style === 'ortho90') {
    const knee =
      Math.abs(dx) >= Math.abs(dy)
        ? { x: Number(p1.x.toFixed(3)), y: Number(p0.y.toFixed(3)) }
        : { x: Number(p0.x.toFixed(3)), y: Number(p1.y.toFixed(3)) };
    return [p0, knee, p1];
  }
  if (style === 'curved') {
    const knee =
      Math.abs(dx) >= Math.abs(dy)
        ? { x: Number(p1.x.toFixed(3)), y: Number(p0.y.toFixed(3)) }
        : { x: Number(p0.x.toFixed(3)), y: Number(p1.y.toFixed(3)) };
    const leg = Math.min(Math.abs(dx), Math.abs(dy), 1.8) * 0.72;
    if (leg < 0.12) return [p0, knee, p1];
    const ux0 = (p0.x - knee.x) / Math.max(0.001, Math.hypot(p0.x - knee.x, p0.y - knee.y));
    const uy0 = (p0.y - knee.y) / Math.max(0.001, Math.hypot(p0.x - knee.x, p0.y - knee.y));
    const ux1 = (p1.x - knee.x) / Math.max(0.001, Math.hypot(p1.x - knee.x, p1.y - knee.y));
    const uy1 = (p1.y - knee.y) / Math.max(0.001, Math.hypot(p1.x - knee.x, p1.y - knee.y));
    const a = { x: knee.x + ux0 * leg, y: knee.y + uy0 * leg };
    const b = { x: knee.x + ux1 * leg, y: knee.y + uy1 * leg };
    const pts: Point2D[] = [p0];
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      pts.push({
        x: Number((mt * mt * a.x + 2 * mt * t * knee.x + t * t * b.x).toFixed(3)),
        y: Number((mt * mt * a.y + 2 * mt * t * knee.y + t * t * b.y).toFixed(3)),
      });
    }
    pts.push(p1);
    return pts;
  }

  // Default 45° mitered routing
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const d = Math.min(adx, ady);
  const sx = dx >= 0 ? 1 : -1;
  const sy = dy >= 0 ? 1 : -1;
  if (adx > ady) {
    return [p0, { x: Number((p0.x + sx * (adx - d)).toFixed(3)), y: Number(p0.y.toFixed(3)) }, p1];
  }
  return [p0, { x: Number(p0.x.toFixed(3)), y: Number((p0.y + sy * (ady - d)).toFixed(3)) }, p1];
}

function mergeCollinearPoints(points: Point2D[]): Point2D[] {
  if (points.length <= 2) return points;
  const out: Point2D[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = out[out.length - 1];
    const b = points[i];
    const c = points[i + 1];
    const v1x = b.x - a.x;
    const v1y = b.y - a.y;
    const v2x = c.x - b.x;
    const v2y = c.y - b.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 0.02 || l2 < 0.02) continue;
    const cross = Math.abs(v1x * v2y - v1y * v2x) / (l1 * l2);
    const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
    if (cross < 0.02 && dot > 0.9) continue;
    out.push(b);
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * Order a polyline into clean H/V/45° segments so ghost traces look deliberate and CAD-orderly.
 */
function snapSegmentsToOrderedAngles(points: Point2D[], style: TraceCornerStyle): Point2D[] {
  if (points.length <= 1) return points;
  const out: Point2D[] = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const a = out[out.length - 1];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    if (adx < 0.04 && ady < 0.04) continue;
    // Already axis-aligned
    if (adx < 0.06 || ady < 0.06) {
      out.push(b);
      continue;
    }
    if (style === 'ortho90' || style === 'curved') {
      const knee =
        adx >= ady
          ? { x: Number(b.x.toFixed(3)), y: Number(a.y.toFixed(3)) }
          : { x: Number(a.x.toFixed(3)), y: Number(b.y.toFixed(3)) };
      out.push(knee, b);
    } else {
      // Miter 45: already 45° diagonal?
      if (Math.abs(adx - ady) < 0.06) {
        out.push(b);
      } else {
        const d = Math.min(adx, ady);
        const sx = dx >= 0 ? 1 : -1;
        const sy = dy >= 0 ? 1 : -1;
        const knee =
          adx > ady
            ? { x: Number((a.x + sx * (adx - d)).toFixed(3)), y: Number(a.y.toFixed(3)) }
            : { x: Number(a.x.toFixed(3)), y: Number((a.y + sy * (ady - d)).toFixed(3)) };
        out.push(knee, b);
      }
    }
  }
  return mergeCollinearPoints(dedupeClosePoints(out, 0.02));
}

/**
 * Chamfers or smooths multi-vertex polylines cleanly according to cornerStyle.
 */
export function applyCornerStyle(points: Point2D[], style: TraceCornerStyle): Point2D[] {
  if (points.length <= 1) return points;
  const cleanIn = dedupeClosePoints(
    points.map(p => ({ x: Number(p.x.toFixed(3)), y: Number(p.y.toFixed(3)) })),
    0.03
  );
  if (cleanIn.length <= 1) return cleanIn;
  if (cleanIn.length === 2) {
    return buildSegmentTransition(cleanIn[0], cleanIn[1], style);
  }

  // Order multi-segment paths cleanly along horizontal/vertical/45° headings
  const ordered = snapSegmentsToOrderedAngles(cleanIn, style);
  if (style === 'ortho90') {
    return ordered;
  }

  if (style === 'miter45') {
    const out: Point2D[] = [ordered[0]];
    for (let i = 1; i < ordered.length - 1; i++) {
      const prev = out[out.length - 1];
      const curr = ordered[i];
      const next = ordered[i + 1];
      const v1x = prev.x - curr.x;
      const v1y = prev.y - curr.y;
      const v2x = next.x - curr.x;
      const v2y = next.y - curr.y;
      const len1 = Math.hypot(v1x, v1y);
      const len2 = Math.hypot(v2x, v2y);
      if (len1 < 0.08 || len2 < 0.08) {
        out.push(curr);
        continue;
      }
      const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
      // Only chamfer near-90° bends; keep clean 45° bends sharp and ordered
      if (dot < -0.975) continue;
      if (Math.abs(dot) < 0.35) {
        const chamfer = Math.min(0.6, len1 * 0.4, len2 * 0.4);
        if (chamfer >= 0.08) {
          out.push(
            {
              x: Number((curr.x + (v1x / len1) * chamfer).toFixed(3)),
              y: Number((curr.y + (v1y / len1) * chamfer).toFixed(3)),
            },
            {
              x: Number((curr.x + (v2x / len2) * chamfer).toFixed(3)),
              y: Number((curr.y + (v2y / len2) * chamfer).toFixed(3)),
            }
          );
          continue;
        }
      }
      out.push(curr);
    }
    out.push(ordered[ordered.length - 1]);
    return mergeCollinearPoints(dedupeClosePoints(out, 0.02));
  }

  // Curved / circular arched corners
  const out: Point2D[] = [ordered[0]];
  for (let i = 1; i < ordered.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = ordered[i];
    const next = ordered[i + 1];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 0.08 || len2 < 0.08) {
      out.push(curr);
      continue;
    }

    const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
    if (dot < -0.975) continue;

    const leg = Math.min(1.15, len1 * 0.42, len2 * 0.42);
    if (leg < 0.08) {
      out.push(curr);
      continue;
    }

    const pEnter = {
      x: Number((curr.x + (v1x / len1) * leg).toFixed(3)),
      y: Number((curr.y + (v1y / len1) * leg).toFixed(3)),
    };
    const pExit = {
      x: Number((curr.x + (v2x / len2) * leg).toFixed(3)),
      y: Number((curr.y + (v2y / len2) * leg).toFixed(3)),
    };

    out.push(pEnter);
    for (let s = 1; s <= 7; s++) {
      const t = s / 8;
      const mt = 1 - t;
      out.push({
        x: Number((mt * mt * pEnter.x + 2 * mt * t * curr.x + t * t * pExit.x).toFixed(3)),
        y: Number((mt * mt * pEnter.y + 2 * mt * t * curr.y + t * t * pExit.y).toFixed(3)),
      });
    }
    out.push(pExit);
  }
  out.push(ordered[ordered.length - 1]);
  return dedupeClosePoints(out, 0.02);
}

export function dedupeClosePoints(pts: Point2D[], minSep = 0.02): Point2D[] {
  if (pts.length <= 1) return pts;
  const res: Point2D[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const last = res[res.length - 1];
    if (Math.hypot(pts[i].x - last.x, pts[i].y - last.y) >= minSep || i === pts.length - 1) {
      res.push(pts[i]);
    }
  }
  return res;
}

/**
 * Snap terminal vertex cleanly to nearest candidate pad/via center within snapRadius (default 0.5mm).
 */
export function snapToTargetPad(
  point: Point2D,
  candidates: SnapCandidate[],
  snapRadius = 0.5
): SnapCandidate | null {
  let best: SnapCandidate | null = null;
  let bestDist = snapRadius;
  for (const cand of candidates) {
    const d = Math.hypot(cand.x - point.x, cand.y - point.y);
    if (d <= bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}
