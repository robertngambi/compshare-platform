import type { PcbTrace } from '../types';

export interface Pt {
  x: number;
  y: number;
}

export function computeTraceLengthMm(points: Pt[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return len;
}

/**
 * Adds smooth smart serpentine/zigzag delay-line bumps along the longest straight segment
 * of a shorter trace so its total length matches `targetLengthMm`.
 */
export function applyDelayLineMeander(
  points: Pt[],
  targetLengthMm: number,
  traceWidthMm: number,
  clearanceMm = 0.2
): Pt[] {
  const curLen = computeTraceLengthMm(points);
  const deficit = targetLengthMm - curLen;
  if (points.length < 2 || deficit <= 0.25) return points;

  // Find longest straight segment
  let bestIdx = 0;
  let bestLen = 0;
  for (let i = 1; i < points.length; i++) {
    const segLen = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (segLen > bestLen) {
      bestLen = segLen;
      bestIdx = i - 1;
    }
  }
  if (bestLen < 2.2) return points;

  const a = points[bestIdx];
  const b = points[bestIdx + 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const ux = dx / bestLen;
  const uy = dy / bestLen;
  const nx = -uy;
  const ny = ux;

  const pitch = Math.max(traceWidthMm * 2 + clearanceMm * 1.4, 0.85);
  const margin = Math.min(bestLen * 0.14, 1.0);
  const usable = Math.max(0.8, bestLen - margin * 2);
  const bumps = Math.max(1, Math.min(24, Math.floor(usable / pitch)));
  const step = usable / bumps;
  const extraPerBump = deficit / bumps;
  const amp = Math.max(0.35, Math.min(6.0, extraPerBump * 0.5));
  const bevel = Math.min(step * 0.22, amp * 0.45);

  const inserted: Pt[] = [];
  for (let i = 0; i < bumps; i++) {
    const t0 = margin + i * step;
    const t1 = margin + (i + 1) * step;
    const sign = i % 2 === 0 ? 1 : -1;
    const pStart = { x: Number((a.x + ux * t0).toFixed(3)), y: Number((a.y + uy * t0).toFixed(3)) };
    const pUp = {
      x: Number((a.x + ux * (t0 + bevel) + nx * sign * amp).toFixed(3)),
      y: Number((a.y + uy * (t0 + bevel) + ny * sign * amp).toFixed(3)),
    };
    const pAcross = {
      x: Number((a.x + ux * (t1 - bevel) + nx * sign * amp).toFixed(3)),
      y: Number((a.y + uy * (t1 - bevel) + ny * sign * amp).toFixed(3)),
    };
    const pEnd = { x: Number((a.x + ux * t1).toFixed(3)), y: Number((a.y + uy * t1).toFixed(3)) };
    inserted.push(pStart, pUp, pAcross, pEnd);
  }

  return [...points.slice(0, bestIdx + 1), ...inserted, ...points.slice(bestIdx + 1)];
}

function pointToSegDist(p: Pt, a: Pt, b: Pt): { dist: number; nx: number; ny: number } {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) {
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    return { dist: Math.hypot(dx, dy), nx: dx / d, ny: dy / d };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq));
  const projX = a.x + t * vx;
  const projY = a.y + t * vy;
  const dx = p.x - projX;
  const dy = p.y - projY;
  const dist = Math.hypot(dx, dy);
  if (dist > 1e-4) {
    return { dist, nx: dx / dist, ny: dy / dist };
  }
  const len = Math.sqrt(lenSq);
  return { dist: 0, nx: -vy / len, ny: vx / len };
}

/**
 * Push-and-shove mode: nudges neighboring already-created traces on the same layer away from
 * a newly routed trace so all traces maintain at least `clearanceMm` edge-to-edge spacing.
 */
export function applyPushModeToTraces(
  newTrace: { points: Pt[]; widthMm: number; layer: PcbTrace['layer']; netName?: string },
  existingTraces: PcbTrace[],
  clearanceMm: number,
  isAnchored: (pt: Pt) => boolean
): PcbTrace[] {
  const minClear = Math.max(0.15, clearanceMm);
  const working = existingTraces.map(tr => ({
    ...tr,
    points: tr.points.map(p => ({ ...p })),
  }));

  // 2 passes allow cascading push across multiple neighboring traces
  for (let pass = 0; pass < 2; pass++) {
    const movers = pass === 0 ? [newTrace, ...working] : working;
    for (const ref of movers) {
      if (ref.layer !== newTrace.layer) continue;
      for (const other of working) {
        if (other === ref || other.layer !== ref.layer) continue;
        if (ref.netName && other.netName && ref.netName.toUpperCase() === other.netName.toUpperCase()) continue;
        const reqDist = ref.widthMm / 2 + other.widthMm / 2 + minClear;
        for (let vi = 0; vi < other.points.length; vi++) {
          const vp = other.points[vi];
          if ((vi === 0 || vi === other.points.length - 1) && isAnchored(vp)) continue;
          let pushX = 0;
          let pushY = 0;
          for (let si = 1; si < ref.points.length; si++) {
            const { dist, nx, ny } = pointToSegDist(vp, ref.points[si - 1], ref.points[si]);
            if (dist < reqDist) {
              const push = reqDist - dist + 0.04;
              pushX += nx * push;
              pushY += ny * push;
            }
          }
          if (Math.abs(pushX) > 0.005 || Math.abs(pushY) > 0.005) {
            const cap = 4.0;
            const mag = Math.hypot(pushX, pushY);
            const scale = mag > cap ? cap / mag : 1;
            vp.x = Number((vp.x + pushX * scale).toFixed(3));
            vp.y = Number((vp.y + pushY * scale).toFixed(3));
          }
        }
      }
    }
  }
  return working;
}

/**
 * Generates up to 8 parallel ordered 45°-elbow ghost paths for multi-trace routing.
 */
export function computeMultiRoutePaths(
  origins: Pt[],
  cursor: Pt,
  traceWidthMm: number,
  clearanceMm: number
): Pt[][] {
  const limited = origins.slice(0, 8);
  const pitch = Math.max(traceWidthMm + Math.max(0.2, clearanceMm), 0.45);
  const midOffset = (limited.length - 1) / 2;

  return limited.map((start, idx) => {
    const off = (idx - midOffset) * pitch;
    const dx = cursor.x - start.x;
    const dy = cursor.y - start.y;
    const horizDom = Math.abs(dx) >= Math.abs(dy);
    const target = horizDom ? { x: cursor.x, y: cursor.y + off } : { x: cursor.x + off, y: cursor.y };
    const sdx = target.x - start.x;
    const sdy = target.y - start.y;
    const diag = Math.min(Math.abs(sdx), Math.abs(sdy));
    const elbow: Pt =
      Math.abs(sdx) >= Math.abs(sdy)
        ? { x: Number((start.x + Math.sign(sdx) * (Math.abs(sdx) - diag)).toFixed(3)), y: start.y }
        : { x: start.x, y: Number((start.y + Math.sign(sdy) * (Math.abs(sdy) - diag)).toFixed(3)) };
    return [start, elbow, target];
  });
}
