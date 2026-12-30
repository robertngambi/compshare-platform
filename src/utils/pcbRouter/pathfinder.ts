import type { PcbLayerId, TraceCornerStyle } from '../../types';
import type { CopperSpatialIndex } from './spatialIndex';
import type { CopperFeature, GhostPathResult, Point2D } from './types';
import {
  checkPolylineClearance,
  isFeatureExemptEndpoint,
  pointToFeatureEdgeGap,
  segmentToFeatureEdgeGap,
} from './collision';
import { applyCornerStyle, dedupeClosePoints, douglasPeucker } from './smoothing';

class MinHeap {
  private data: Array<{ idx: number; f: number }> = [];

  get size(): number {
    return this.data.length;
  }

  push(item: { idx: number; f: number }): void {
    this.data.push(item);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p].f <= this.data[i].f) break;
      const tmp = this.data[p];
      this.data[p] = this.data[i];
      this.data[i] = tmp;
      i = p;
    }
  }

  pop(): { idx: number; f: number } | undefined {
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0 && last) {
      this.data[0] = last;
      let i = 0;
      const n = this.data.length;
      while (true) {
        let smallest = i;
        const l = (i << 1) + 1;
        const r = l + 1;
        if (l < n && this.data[l].f < this.data[smallest].f) smallest = l;
        if (r < n && this.data[r].f < this.data[smallest].f) smallest = r;
        if (smallest === i) break;
        const tmp = this.data[i];
        this.data[i] = this.data[smallest];
        this.data[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }
}

interface GridField {
  originX: number;
  originY: number;
  stepMm: number;
  cols: number;
  rows: number;
  blocked: Uint8Array;
  distField: Float32Array;
}

function buildOccupancyGrid(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  activeLayer: PcbLayerId,
  activeNet: string | null,
  _traceHalfW: number,
  inflationMm: number,
  spatialIndex: CopperSpatialIndex,
  startPt: Point2D,
  targetPt: Point2D,
  previewFast = false
): GridField {
  const spanX = Math.max(2, maxX - minX);
  const spanY = Math.max(2, maxY - minY);
  const maxDim = previewFast ? 92 : 210;
  const minStep = previewFast ? 0.16 : 0.1;
  const stepMm = Math.max(minStep, Number((Math.max(spanX, spanY) / maxDim).toFixed(3)));
  const capDim = previewFast ? 96 : 220;
  const cols = Math.min(capDim, Math.max(12, Math.ceil(spanX / stepMm) + 1));
  const rows = Math.min(capDim, Math.max(12, Math.ceil(spanY / stepMm) + 1));

  const size = cols * rows;
  const blocked = new Uint8Array(size);
  const distField = new Float32Array(size);
  distField.fill(999);

  const features = spatialIndex.queryBounds(
    minX - inflationMm - 0.5,
    minY - inflationMm - 0.5,
    maxX + inflationMm + 0.5,
    maxY + inflationMm + 0.5,
    activeLayer
  );

  const foreignFeatures: CopperFeature[] = [];
  for (const f of features) {
    if (isFeatureExemptEndpoint(f, activeNet, startPt, targetPt)) continue;
    foreignFeatures.push(f);
  }

  for (const f of foreignFeatures) {
    const fMinC = Math.max(0, Math.floor((f.minX - inflationMm - minX) / stepMm));
    const fMaxC = Math.min(cols - 1, Math.ceil((f.maxX + inflationMm - minX) / stepMm));
    const fMinR = Math.max(0, Math.floor((f.minY - inflationMm - minY) / stepMm));
    const fMaxR = Math.min(rows - 1, Math.ceil((f.maxY + inflationMm - minY) / stepMm));

    for (let r = fMinR; r <= fMaxR; r++) {
      const py = minY + r * stepMm;
      const rowOff = r * cols;
      for (let c = fMinC; c <= fMaxC; c++) {
        const idx = rowOff + c;
        if (blocked[idx]) continue;
        const px = minX + c * stepMm;
        const edgeGap = pointToFeatureEdgeGap({ x: px, y: py }, f);
        if (edgeGap < inflationMm) {
          blocked[idx] = 1;
          distField[idx] = 0;
        }
      }
    }
  }

  // Ensure start cell (and valid target cell when it does not violate a foreign feature) stay traversable
  const clampCell = (pt: Point2D, checkForeign: boolean) => {
    if (checkForeign) {
      const hitsForeign = foreignFeatures.some(f => pointToFeatureEdgeGap(pt, f) < inflationMm);
      if (hitsForeign) return;
    }
    const c = Math.max(0, Math.min(cols - 1, Math.round((pt.x - minX) / stepMm)));
    const r = Math.max(0, Math.min(rows - 1, Math.round((pt.y - minY) / stepMm)));
    blocked[r * cols + c] = 0;
  };
  clampCell(startPt, false);
  clampCell(targetPt, true);

  // Two-pass chamfer distance transform in mm for continuous obstacle-hugging weight
  const diag = stepMm * Math.SQRT2;
  for (let r = 0; r < rows; r++) {
    const rowOff = r * cols;
    for (let c = 0; c < cols; c++) {
      const idx = rowOff + c;
      if (blocked[idx]) {
        distField[idx] = 0;
        continue;
      }
      let best = distField[idx];
      if (c > 0) best = Math.min(best, distField[idx - 1] + stepMm);
      if (r > 0) {
        best = Math.min(best, distField[idx - cols] + stepMm);
        if (c > 0) best = Math.min(best, distField[idx - cols - 1] + diag);
        if (c < cols - 1) best = Math.min(best, distField[idx - cols + 1] + diag);
      }
      distField[idx] = best;
    }
  }
  for (let r = rows - 1; r >= 0; r--) {
    const rowOff = r * cols;
    for (let c = cols - 1; c >= 0; c--) {
      const idx = rowOff + c;
      if (blocked[idx]) continue;
      let best = distField[idx];
      if (c < cols - 1) best = Math.min(best, distField[idx + 1] + stepMm);
      if (r < rows - 1) {
        best = Math.min(best, distField[idx + cols] + stepMm);
        if (c > 0) best = Math.min(best, distField[idx + cols - 1] + diag);
        if (c < cols - 1) best = Math.min(best, distField[idx + cols + 1] + diag);
      }
      distField[idx] = best;
    }
  }

  return {
    originX: minX,
    originY: minY,
    stepMm,
    cols,
    rows,
    blocked,
    distField,
  };
}

/**
 * 8-connected A* between two points using the prebuilt occupancy & hugging field.
 */
function runAStarSegment(
  grid: GridField,
  startPt: Point2D,
  goalPt: Point2D,
  hugWeight: number,
  maxExpandLimit = 32000
): Point2D[] | null {
  const { cols, rows, originX, originY, stepMm, blocked, distField } = grid;
  const sc = Math.max(0, Math.min(cols - 1, Math.round((startPt.x - originX) / stepMm)));
  const sr = Math.max(0, Math.min(rows - 1, Math.round((startPt.y - originY) / stepMm)));
  const gc = Math.max(0, Math.min(cols - 1, Math.round((goalPt.x - originX) / stepMm)));
  const gr = Math.max(0, Math.min(rows - 1, Math.round((goalPt.y - originY) / stepMm)));

  const startIdx = sr * cols + sc;
  const goalIdx = gr * cols + gc;
  if (startIdx === goalIdx) return [startPt, goalPt];

  const total = cols * rows;
  const gScore = new Float32Array(total);
  gScore.fill(Infinity);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const dirFrom = new Int8Array(total);
  dirFrom.fill(-1);
  const closed = new Uint8Array(total);

  const octile = (c1: number, r1: number, c2: number, r2: number): number => {
    const dx = Math.abs(c2 - c1);
    const dy = Math.abs(r2 - r1);
    return (Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)) * stepMm;
  };

  gScore[startIdx] = 0;
  const open = new MinHeap();
  open.push({ idx: startIdx, f: octile(sc, sr, gc, gr) });

  const dirs = [
    [1, 0, stepMm],
    [-1, 0, stepMm],
    [0, 1, stepMm],
    [0, -1, stepMm],
    [1, 1, stepMm * Math.SQRT2],
    [1, -1, stepMm * Math.SQRT2],
    [-1, 1, stepMm * Math.SQRT2],
    [-1, -1, stepMm * Math.SQRT2],
  ];

  let expanded = 0;
  const maxExpand = Math.min(total * 2, maxExpandLimit);

  while (open.size > 0 && expanded < maxExpand) {
    const cur = open.pop()!;
    const cIdx = cur.idx;
    if (cIdx === goalIdx) {
      const path: Point2D[] = [];
      let trace = goalIdx;
      while (trace !== -1) {
        const r = Math.floor(trace / cols);
        const c = trace - r * cols;
        path.push({
          x: Number((originX + c * stepMm).toFixed(3)),
          y: Number((originY + r * stepMm).toFixed(3)),
        });
        trace = cameFrom[trace];
      }
      path.reverse();
      path[0] = startPt;
      path[path.length - 1] = goalPt;
      return path;
    }

    if (closed[cIdx]) continue;
    closed[cIdx] = 1;
    expanded++;

    const cr = Math.floor(cIdx / cols);
    const cc = cIdx - cr * cols;
    const prevDir = dirFrom[cIdx];

    for (let d = 0; d < 8; d++) {
      const nc = cc + dirs[d][0];
      const nr = cr + dirs[d][1];
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (closed[nIdx]) continue;
      if (blocked[nIdx] && nIdx !== goalIdx) continue;

      // Prevent diagonal corner cutting through two adjacent blocked cells
      if (dirs[d][0] !== 0 && dirs[d][1] !== 0) {
        const adj1 = cr * cols + nc;
        const adj2 = nr * cols + cc;
        if (blocked[adj1] && blocked[adj2]) continue;
      }

      const stepBase = dirs[d][2];
      const turnPenalty = prevDir !== -1 && prevDir !== d ? stepMm * 0.16 : 0;
      const dObs = distField[nIdx] < 900 ? Math.min(2.5, distField[nIdx]) : 0;
      const hugCost = hugWeight * dObs * stepMm;
      const tentativeG = gScore[cIdx] + stepBase + turnPenalty + hugCost;

      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = cIdx;
        dirFrom[nIdx] = d;
        gScore[nIdx] = tentativeG;
        open.push({ idx: nIdx, f: tentativeG + octile(nc, nr, gc, gr) });
      }
    }
  }

  return null;
}

/**
 * Perpendicular Waypoint Stitching:
 * Identifies obstacles intersecting the chord start -> target and constructs sub-goal bypass waypoints
 * offset cleanly by clearance + traceWidth + obstacle radius on the lower-interference side.
 */
function buildObstacleWaypoints(
  startPt: Point2D,
  targetPt: Point2D,
  activeLayer: PcbLayerId,
  activeNet: string | null,
  traceWidthMm: number,
  clearanceMm: number,
  spatialIndex: CopperSpatialIndex
): Point2D[] {
  const dx = targetPt.x - startPt.x;
  const dy = targetPt.y - startPt.y;
  const chordLen = Math.hypot(dx, dy);
  if (chordLen < 0.8) return [startPt, targetPt];

  const halfW = Math.max(0.08, traceWidthMm * 0.5);
  const pad = clearanceMm + halfW + 1.5;
  const candidates = spatialIndex.queryBounds(
    Math.min(startPt.x, targetPt.x) - pad,
    Math.min(startPt.y, targetPt.y) - pad,
    Math.max(startPt.x, targetPt.x) + pad,
    Math.max(startPt.y, targetPt.y) + pad,
    activeLayer
  );

  const hits: Array<{ feat: CopperFeature; projT: number }> = [];
  for (const feat of candidates) {
    if (feat.kind === 'trace_seg') continue;
    if (isFeatureExemptEndpoint(feat, activeNet, startPt, targetPt)) continue;
    const gap = segmentToFeatureEdgeGap(startPt, targetPt, feat, halfW);
    if (gap < clearanceMm) {
      const t = ((feat.cx - startPt.x) * dx + (feat.cy - startPt.y) * dy) / (chordLen * chordLen);
      if (t > 0.04 && t < 0.96) {
        hits.push({ feat, projT: t });
      }
    }
  }

  if (hits.length === 0) return [startPt, targetPt];

  hits.sort((a, b) => a.projT - b.projT);
  const ux = dx / chordLen;
  const uy = dy / chordLen;
  const px = -uy;
  const py = ux;

  const waypoints: Point2D[] = [startPt];
  for (let i = 0; i < Math.min(hits.length, 6); i++) {
    const h = hits[i].feat;
    const offset = clearanceMm + halfW + h.halfWidthMm + 0.38;
    const candA: Point2D = {
      x: Number((h.cx + px * offset).toFixed(3)),
      y: Number((h.cy + py * offset).toFixed(3)),
    };
    const candB: Point2D = {
      x: Number((h.cx - px * offset).toFixed(3)),
      y: Number((h.cy - py * offset).toFixed(3)),
    };
    const violA = spatialIndex.queryBounds(
      candA.x - clearanceMm - halfW,
      candA.y - clearanceMm - halfW,
      candA.x + clearanceMm + halfW,
      candA.y + clearanceMm + halfW,
      activeLayer
    ).filter(f => !isFeatureExemptEndpoint(f, activeNet, startPt, targetPt)).length;
    const violB = spatialIndex.queryBounds(
      candB.x - clearanceMm - halfW,
      candB.y - clearanceMm - halfW,
      candB.x + clearanceMm + halfW,
      candB.y + clearanceMm + halfW,
      activeLayer
    ).filter(f => !isFeatureExemptEndpoint(f, activeNet, startPt, targetPt)).length;

    const chosen = violA <= violB ? candA : candB;
    const prev = waypoints[waypoints.length - 1];
    if (Math.hypot(chosen.x - prev.x, chosen.y - prev.y) > 0.35) {
      waypoints.push(chosen);
    }
  }
  waypoints.push(targetPt);
  return waypoints;
}

/**
 * Continuous Obstacle-Weaving A* Ghost Pathfinder.
 * Runs 0.1mm local ROI A* with Minkowski obstacle inflation + distance-to-obstacle hugging,
 * perpendicular waypoint stitching around sequential pads/vias, Douglas-Peucker simplification (0.1mm),
 * 45°/selected corner smoothing, and R-Tree clearance validation with up to 3 adaptive retries.
 */
export function computeWeavingGhostPath(
  startPt: Point2D,
  target: { x: number; y: number; netName: string; label: string },
  activeLayer: PcbLayerId,
  activeNet: string | null,
  traceWidthMm: number,
  clearanceMm: number,
  cornerStyle: TraceCornerStyle,
  spatialIndex: CopperSpatialIndex,
  originPt?: Point2D | null,
  opts?: { previewFast?: boolean }
): GhostPathResult {
  const previewFast = Boolean(opts?.previewFast);
  const halfW = Math.max(0.08, traceWidthMm * 0.5);
  const netToUse = activeNet || target.netName || null;
  const startOrigin = originPt || startPt;

  // Fast path: if straight/mitered route is completely violation-free, still respect style cleanly
  const directStyled = applyCornerStyle([startPt, { x: target.x, y: target.y }], cornerStyle);
  const directViolations = checkPolylineClearance(
    directStyled,
    activeLayer,
    netToUse,
    traceWidthMm,
    clearanceMm,
    spatialIndex,
    startOrigin,
    target
  );
  if (directViolations.length === 0) {
    return {
      points: directStyled,
      target,
      valid: true,
      retriesUsed: 0,
    };
  }

  const margin = previewFast ? 4.2 : 5.5;
  const minX = Math.min(startPt.x, target.x) - margin;
  const minY = Math.min(startPt.y, target.y) - margin;
  const maxX = Math.max(startPt.x, target.x) + margin;
  const maxY = Math.max(startPt.y, target.y) + margin;

  const stitchedWaypoints = buildObstacleWaypoints(
    startPt,
    target,
    activeLayer,
    netToUse,
    traceWidthMm,
    clearanceMm,
    spatialIndex
  );

  let hugWeight = 0.3;
  let extraInflation = 0.05;
  let bestCandidate: Point2D[] | null = null;
  const maxAttempts = previewFast ? 1 : 3;
  const expandCap = previewFast ? 5500 : 32000;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const inflationMm = clearanceMm + halfW + extraInflation;
    const grid = buildOccupancyGrid(
      minX,
      minY,
      maxX,
      maxY,
      activeLayer,
      netToUse,
      halfW,
      inflationMm,
      spatialIndex,
      startOrigin,
      target,
      previewFast
    );

    // Try stitched perpendicular waypoints first; if any sub-leg fails, fall back to direct end-to-end A*
    let stitchedRaw: Point2D[] | null = [];
    for (let i = 0; i < stitchedWaypoints.length - 1; i++) {
      const sub = runAStarSegment(
        grid,
        stitchedWaypoints[i],
        stitchedWaypoints[i + 1],
        hugWeight,
        expandCap
      );
      if (!sub) {
        stitchedRaw = null;
        break;
      }
      stitchedRaw = i === 0 ? sub : [...stitchedRaw, ...sub.slice(1)];
    }

    const rawPath =
      stitchedRaw && stitchedRaw.length >= 2
        ? stitchedRaw
        : runAStarSegment(grid, startPt, target, hugWeight, expandCap);

    if (rawPath && rawPath.length >= 2) {
      const simplified = douglasPeucker(rawPath, 0.16);
      const styled = dedupeClosePoints(applyCornerStyle(simplified, cornerStyle), 0.02);
      // Ensure exact endpoints stay pinned after smoothing
      styled[0] = startPt;
      styled[styled.length - 1] = { x: target.x, y: target.y };

      bestCandidate = styled;
      const postViolations = checkPolylineClearance(
        styled,
        activeLayer,
        netToUse,
        traceWidthMm,
        clearanceMm,
        spatialIndex,
        startOrigin,
        target
      );
      if (postViolations.length === 0) {
        return {
          points: styled,
          target,
          valid: true,
          retriesUsed: attempt,
        };
      }
    }

    // Retry with 1.5x inflation/hugging weight
    hugWeight *= 1.5;
    extraInflation = Math.max(0.08, extraInflation * 1.5 + 0.06);
  }

  return {
    points: bestCandidate || directStyled,
    target,
    valid: false,
    retriesUsed: 3,
  };
}
