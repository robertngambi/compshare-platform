import { PcbGraphicItem, PcbLayerId, PcbProject, PcbZone } from '../types';
import { rotateOffset } from './pcbProjectStorage';

export interface Point2D {
  x: number;
  y: number;
}

export interface PolygonWithHoles {
  outer: Point2D[];
  holes: Point2D[][];
}

export interface PowerPlaneInput {
  vertices: Point2D[];
  netName: string;
  clearance: number;
  layer?: PcbLayerId;
  boardOuterContours?: Point2D[][];
}

export type BoardObjectObstacle =
  | { kind: 'poly'; points: Point2D[]; netName?: string; clearanceMm?: number }
  | { kind: 'circle'; cx: number; cy: number; radius: number; netName?: string }
  | { kind: 'capsule'; ax: number; ay: number; bx: number; by: number; radius: number; netName?: string }
  | { kind: 'rect'; cx: number; cy: number; width: number; height: number; rotationDeg?: number; netName?: string; cornerRadius?: number }
  | { kind: 'trace'; points: Point2D[]; widthMm: number; netName?: string }
  | { kind: 'thermal_pad'; cx: number; cy: number; width: number; height: number; rotationDeg?: number; netName?: string }
  | { kind: 'cutout'; points: Point2D[] };

// ---------------- Basic 2D Polygon Primitives ----------------

export function signedArea(pts: Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function ensureCCW(pts: Point2D[]): Point2D[] {
  if (pts.length < 3) return pts;
  return signedArea(pts) < 0 ? [...pts].reverse() : pts;
}

export function ensureCW(pts: Point2D[]): Point2D[] {
  if (pts.length < 3) return pts;
  return signedArea(pts) > 0 ? [...pts].reverse() : pts;
}

export function pointInPolygon(x: number, y: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getBBox(pts: Point2D[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function makeCirclePoly(cx: number, cy: number, r: number, segments = 16): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

export function makeRectPoly(
  cx: number,
  cy: number,
  w: number,
  h: number,
  rotationDeg = 0,
  cornerRadius = 0
): Point2D[] {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(Math.max(0, cornerRadius), hw * 0.8, hh * 0.8);
  const raw: Point2D[] = [];
  if (cr <= 0.04) {
    raw.push(
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh }
    );
  } else {
    const steps = 24;
    const corners = [
      { cx: hw - cr, cy: hh - cr, a0: 0, a1: Math.PI / 2 },
      { cx: -hw + cr, cy: hh - cr, a0: Math.PI / 2, a1: Math.PI },
      { cx: -hw + cr, cy: -hh + cr, a0: Math.PI, a1: Math.PI * 1.5 },
      { cx: hw - cr, cy: -hh + cr, a0: Math.PI * 1.5, a1: Math.PI * 2 },
    ];
    for (const c of corners) {
      for (let i = 0; i <= steps; i++) {
        const a = c.a0 + ((c.a1 - c.a0) * i) / steps;
        const pt = { x: c.cx + Math.cos(a) * cr, y: c.cy + Math.sin(a) * cr };
        const prev = raw[raw.length - 1];
        if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 1e-4) {
          raw.push(pt);
        }
      }
    }
  }
  if (Math.abs(rotationDeg) < 0.01) {
    return ensureCCW(raw.map(p => ({ x: cx + p.x, y: cy + p.y })));
  }
  return ensureCCW(
    raw.map(p => {
      const r = rotateOffset(p.x, p.y, rotationDeg);
      return { x: cx + r.x, y: cy + r.y };
    })
  );
}

function makeCapsulePoly(ax: number, ay: number, bx: number, by: number, radius: number, capSegs = 8): Point2D[] {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return makeCirclePoly(ax, ay, radius, 12);
  const baseAngle = Math.atan2(dy, dx);
  const pts: Point2D[] = [];
  for (let i = 0; i <= capSegs; i++) {
    const a = baseAngle - Math.PI / 2 + (Math.PI * i) / capSegs;
    pts.push({ x: bx + Math.cos(a) * radius, y: by + Math.sin(a) * radius });
  }
  for (let i = 0; i <= capSegs; i++) {
    const a = baseAngle + Math.PI / 2 + (Math.PI * i) / capSegs;
    pts.push({ x: ax + Math.cos(a) * radius, y: ay + Math.sin(a) * radius });
  }
  return ensureCCW(pts);
}

/** Builds 4 diagonal quadrant arc-sector void polygons leaving orthogonal N/S/E/W spokes around a same-net pad */
function makeThermalReliefQuarterVoidPolys(
  cx: number,
  cy: number,
  padW: number,
  padH: number,
  clearance: number,
  rotationDeg = 0
): Point2D[][] {
  const rInner = Math.max(0.25, Math.min(padW, padH) * 0.52);
  const rOuter = Math.max(padW, padH) * 0.56 + Math.max(0.18, clearance);
  const spokeHalfGap = Math.max(0.14, Math.min(padW, padH) * 0.18);
  const minQuadAngle = Math.min(Math.PI * 0.18, Math.atan2(spokeHalfGap, rOuter) + 0.08);
  const voids: Point2D[][] = [];
  const centers = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  const steps = 4;

  for (const midA of centers) {
    const span = Math.PI * 0.5 - minQuadAngle * 2;
    if (span <= 0.1) continue;
    const aStart = midA - span / 2;
    const aEnd = midA + span / 2;
    const raw: Point2D[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = aStart + (span * i) / steps;
      raw.push({ x: Math.cos(a) * rOuter, y: Math.sin(a) * rOuter });
    }
    for (let i = steps; i >= 0; i--) {
      const a = aStart + (span * i) / steps;
      raw.push({ x: Math.cos(a) * rInner, y: Math.sin(a) * rInner });
    }
    const worldPts = raw.map(p => {
      if (Math.abs(rotationDeg) < 0.01) return { x: cx + p.x, y: cy + p.y };
      const r = rotateOffset(p.x, p.y, rotationDeg);
      return { x: cx + r.x, y: cy + r.y };
    });
    voids.push(ensureCCW(worldPts));
  }
  return voids;
}

// ---------------- Arc Sampling Helper ----------------

export function sampleArcPoints(g: PcbGraphicItem, steps = 36): Point2D[] {
  if (
    g.arcCx !== undefined &&
    g.arcCy !== undefined &&
    g.arcRadius !== undefined &&
    g.arcStartAngle !== undefined &&
    g.arcEndAngle !== undefined &&
    g.arcRadius > 0.01
  ) {
    const cx = g.arcCx;
    const cy = g.arcCy;
    const r = g.arcRadius;
    const a0 = g.arcStartAngle;
    const a1 = g.arcEndAngle;
    let delta = a1 - a0;
    if (g.arcClockwise) {
      while (delta > 0) delta -= Math.PI * 2;
      if (delta === 0) delta = -Math.PI * 2;
    } else {
      while (delta < 0) delta += Math.PI * 2;
      if (delta === 0) delta = Math.PI * 2;
    }
    const pts: Point2D[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (delta * i) / steps;
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  }

  // Fallback for legacy 2-point quadratic arc items
  const cx = (g.x1 + g.x2) / 2;
  const cy = Math.min(g.y1, g.y2) - Math.abs(g.x2 - g.x1) * 0.35;
  const pts: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push({
      x: u * u * g.x1 + 2 * u * t * cx + t * t * g.x2,
      y: u * u * g.y1 + 2 * u * t * cy + t * t * g.y2,
    });
  }
  return pts;
}

export function buildArcSvgPathD(
  g: Pick<
    PcbGraphicItem,
    'x1' | 'y1' | 'x2' | 'y2' | 'arcCx' | 'arcCy' | 'arcRadius' | 'arcStartAngle' | 'arcEndAngle' | 'arcClockwise'
  >
): string {
  if (
    g.arcCx !== undefined &&
    g.arcCy !== undefined &&
    g.arcRadius !== undefined &&
    g.arcStartAngle !== undefined &&
    g.arcEndAngle !== undefined &&
    g.arcRadius > 0.01
  ) {
    const r = g.arcRadius;
    const sx = g.arcCx + Math.cos(g.arcStartAngle) * r;
    const sy = g.arcCy + Math.sin(g.arcStartAngle) * r;
    const ex = g.arcCx + Math.cos(g.arcEndAngle) * r;
    const ey = g.arcCy + Math.sin(g.arcEndAngle) * r;
    let sweep = g.arcEndAngle - g.arcStartAngle;
    if (g.arcClockwise) {
      while (sweep > 0) sweep -= Math.PI * 2;
    } else {
      while (sweep < 0) sweep += Math.PI * 2;
    }
    const largeArc = Math.abs(sweep) > Math.PI ? 1 : 0;
    const sweepFlag = g.arcClockwise ? 0 : 1;
    if (Math.hypot(ex - sx, ey - sy) < 0.005) {
      const mx = g.arcCx - Math.cos(g.arcStartAngle) * r;
      const my = g.arcCy - Math.sin(g.arcStartAngle) * r;
      return `M ${sx} ${sy} A ${r} ${r} 0 0 ${sweepFlag} ${mx} ${my} A ${r} ${r} 0 0 ${sweepFlag} ${ex} ${ey}`;
    }
    return `M ${sx} ${sy} A ${r} ${r} 0 ${largeArc} ${sweepFlag} ${ex} ${ey}`;
  }
  return `M ${g.x1} ${g.y1} Q ${(g.x1 + g.x2) / 2} ${Math.min(g.y1, g.y2) - Math.abs(g.x2 - g.x1) * 0.35} ${g.x2} ${g.y2}`;
}

// ---------------- 2D Planar Arrangement Polygon Boolean Difference ----------------

interface PolyWithBox {
  pts: Point2D[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function toPolyBox(pts: Point2D[]): PolyWithBox {
  const b = getBBox(pts);
  return { pts, ...b };
}

function pointInPolyBox(x: number, y: number, pb: PolyWithBox): boolean {
  if (x < pb.minX || x > pb.maxX || y < pb.minY || y > pb.maxY) return false;
  return pointInPolygon(x, y, pb.pts);
}

/**
 * Exact 2D Polygon Boolean Difference + Island Splitting Engine:
 * Returns valid copper pour polygons (outer CCW + inner CW hole contours)
 * representing (plane \ all non-net traces/vias/pads/cutouts + thermal spoke reliefs).
 */
export function rebuild_plane(
  plane: PowerPlaneInput,
  board_objects: BoardObjectObstacle[]
): PolygonWithHoles[] {
  const rawPlane = ensureCCW(plane.vertices);
  if (rawPlane.length < 3 || Math.abs(signedArea(rawPlane)) < 1e-4) return [];

  const planeBox = toPolyBox(rawPlane);
  const outerBoxes: PolyWithBox[] = (plane.boardOuterContours || [])
    .filter(c => c.length >= 3)
    .map(c => toPolyBox(ensureCCW(c)));
  const netNorm = (plane.netName || '').trim().toUpperCase();
  const clear = Math.max(0.1, plane.clearance || 0.25);

  const holeBoxes: PolyWithBox[] = [];
  const pushHoleIfOverlaps = (pts: Point2D[]) => {
    const clean = ensureCCW(pts);
    if (clean.length < 3) return;
    const box = toPolyBox(clean);
    if (
      box.maxX < planeBox.minX ||
      box.minX > planeBox.maxX ||
      box.maxY < planeBox.minY ||
      box.minY > planeBox.maxY
    ) {
      return;
    }
    holeBoxes.push(box);
  };

  const pushEdgeClearanceBand = (poly: Point2D[], margin: number) => {
    if (margin <= 0.02 || poly.length < 3) return;
    // Fast step-down for very high-vertex circular outlines so rebuild stays snappy
    const step = poly.length > 36 ? Math.ceil(poly.length / 28) : 1;
    const sampled: Point2D[] = [];
    for (let i = 0; i < poly.length; i += step) sampled.push(poly[i]);
    for (let i = 0; i < sampled.length; i++) {
      const a = sampled[i];
      const b = sampled[(i + 1) % sampled.length];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) continue;
      pushHoleIfOverlaps(makeCapsulePoly(a.x, a.y, b.x, b.y, margin, 6));
    }
  };

  // Enforce edge-to-plane clearance along outer PCB board contours so copper never reaches/overflows board edge
  if (outerBoxes.length > 0 && clear > 0.02) {
    outerBoxes.forEach(ob => pushEdgeClearanceBand(ob.pts, clear));
  }

  for (const obj of board_objects) {
    if (obj.kind === 'cutout') {
      pushHoleIfOverlaps(obj.points);
      pushEdgeClearanceBand(obj.points, clear);
      continue;
    }

    const objNet = (obj.netName || '').trim().toUpperCase();
    const isSameNet = Boolean(netNorm && objNet && netNorm === objNet);

    if (obj.kind === 'thermal_pad') {
      if (isSameNet) {
        const qVoids = makeThermalReliefQuarterVoidPolys(
          obj.cx,
          obj.cy,
          obj.width,
          obj.height,
          clear,
          obj.rotationDeg || 0
        );
        qVoids.forEach(pushHoleIfOverlaps);
      } else {
        pushHoleIfOverlaps(
          makeRectPoly(
            obj.cx,
            obj.cy,
            obj.width + clear * 2,
            obj.height + clear * 2,
            obj.rotationDeg || 0,
            Math.min(obj.width, obj.height) * 0.2 + clear * 0.4
          )
        );
      }
      continue;
    }

    if (isSameNet) continue;

    if (obj.kind === 'circle') {
      pushHoleIfOverlaps(makeCirclePoly(obj.cx, obj.cy, obj.radius + clear, 24));
    } else if (obj.kind === 'capsule') {
      pushHoleIfOverlaps(makeCapsulePoly(obj.ax, obj.ay, obj.bx, obj.by, obj.radius + clear, 12));
    } else if (obj.kind === 'rect') {
      pushHoleIfOverlaps(
        makeRectPoly(
          obj.cx,
          obj.cy,
          obj.width + clear * 2,
          obj.height + clear * 2,
          obj.rotationDeg || 0,
          (obj.cornerRadius || 0) + clear * 0.85
        )
      );
    } else if (obj.kind === 'trace') {
      const r = Math.max(0.1, obj.widthMm * 0.5) + clear;
      for (let i = 0; i < obj.points.length - 1; i++) {
        const p1 = obj.points[i];
        const p2 = obj.points[i + 1];
        pushHoleIfOverlaps(makeCapsulePoly(p1.x, p1.y, p2.x, p2.y, r, 12));
      }
    } else if (obj.kind === 'poly') {
      pushHoleIfOverlaps(obj.points);
    }
  }

  // Fast path: if no obstacles overlap this plane and no custom outer contours clip it
  if (holeBoxes.length === 0 && outerBoxes.length === 0) {
    return [{ outer: rawPlane, holes: [] }];
  }

  // Collect all input segments (from plane boundary and each obstacle polygon)
  interface Seg {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  }

  const allSegs: Seg[] = [];
  const addPolySegments = (pts: Point2D[]) => {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-5) continue;
      allSegs.push({
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        minX: Math.min(a.x, b.x),
        minY: Math.min(a.y, b.y),
        maxX: Math.max(a.x, b.x),
        maxY: Math.max(a.y, b.y),
      });
    }
  };

  addPolySegments(planeBox.pts);
  outerBoxes.forEach(ob => addPolySegments(ob.pts));
  holeBoxes.forEach(hb => addPolySegments(hb.pts));

  // Find pairwise segment intersections & split segments at all t parameters
  const splitParams: number[][] = allSegs.map(() => [0, 1]);
  for (let i = 0; i < allSegs.length; i++) {
    const s1 = allSegs[i];
    const dx1 = s1.x2 - s1.x1;
    const dy1 = s1.y2 - s1.y1;
    for (let j = i + 1; j < allSegs.length; j++) {
      const s2 = allSegs[j];
      if (
        s1.maxX + 1e-5 < s2.minX ||
        s1.minX - 1e-5 > s2.maxX ||
        s1.maxY + 1e-5 < s2.minY ||
        s1.minY - 1e-5 > s2.maxY
      ) {
        continue;
      }
      const dx2 = s2.x2 - s2.x1;
      const dy2 = s2.y2 - s2.y1;
      const denom = dx1 * dy2 - dy1 * dx2;
      if (Math.abs(denom) > 1e-9) {
        const qpx = s2.x1 - s1.x1;
        const qpy = s2.y1 - s1.y1;
        const t = (qpx * dy2 - qpy * dx2) / denom;
        const u = (qpx * dy1 - qpy * dx1) / denom;
        if (t > -1e-5 && t < 1 + 1e-5 && u > -1e-5 && u < 1 + 1e-5) {
          if (t > 1e-5 && t < 1 - 1e-5) splitParams[i].push(t);
          if (u > 1e-5 && u < 1 - 1e-5) splitParams[j].push(u);
        }
      } else {
        // Check collinear overlap endpoints
        const cross = Math.abs((s2.x1 - s1.x1) * dy1 - (s2.y1 - s1.y1) * dx1);
        const len1Sq = dx1 * dx1 + dy1 * dy1;
        if (cross < 1e-5 * Math.sqrt(len1Sq)) {
          const len2Sq = dx2 * dx2 + dy2 * dy2;
          for (const pt of [{ x: s2.x1, y: s2.y1 }, { x: s2.x2, y: s2.y2 }]) {
            const t = ((pt.x - s1.x1) * dx1 + (pt.y - s1.y1) * dy1) / len1Sq;
            if (t > 1e-5 && t < 1 - 1e-5) splitParams[i].push(t);
          }
          for (const pt of [{ x: s1.x1, y: s1.y1 }, { x: s1.x2, y: s1.y2 }]) {
            const u = ((pt.x - s2.x1) * dx2 + (pt.y - s2.y1) * dy2) / len2Sq;
            if (u > 1e-5 && u < 1 - 1e-5) splitParams[j].push(u);
          }
        }
      }
    }
  }

  // Vertex welding table
  const VERT_SNAP = 1e-4;
  const vertGrid = new Map<string, number>();
  const vertices: Point2D[] = [];
  const getVertId = (x: number, y: number): number => {
    const gx = Math.round(x / VERT_SNAP);
    const gy = Math.round(y / VERT_SNAP);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const key = `${gx + dx},${gy + dy}`;
        const existing = vertGrid.get(key);
        if (existing !== undefined) {
          const v = vertices[existing];
          if (Math.hypot(v.x - x, v.y - y) < VERT_SNAP * 1.45) {
            return existing;
          }
        }
      }
    }
    const id = vertices.length;
    vertices.push({ x, y });
    vertGrid.set(`${gx},${gy}`, id);
    return id;
  };

  const insideDifference = (x: number, y: number): boolean => {
    if (!pointInPolyBox(x, y, planeBox)) return false;
    if (outerBoxes.length > 0 && !outerBoxes.some(ob => pointInPolyBox(x, y, ob))) return false;
    for (let i = 0; i < holeBoxes.length; i++) {
      if (pointInPolyBox(x, y, holeBoxes[i])) return false;
    }
    return true;
  };

  // Deduplicate atomic segments and classify directed boundary half-edges
  const seenUndirected = new Set<string>();
  interface HalfEdge {
    u: number;
    v: number;
    angle: number;
    used: boolean;
  }
  const halfEdges: HalfEdge[] = [];

  for (let i = 0; i < allSegs.length; i++) {
    const s = allSegs[i];
    const ts = splitParams[i].sort((a, b) => a - b);
    for (let k = 0; k < ts.length - 1; k++) {
      const t0 = ts[k];
      const t1 = ts[k + 1];
      if (t1 - t0 < 1e-5) continue;
      const xA = s.x1 + (s.x2 - s.x1) * t0;
      const yA = s.y1 + (s.y2 - s.y1) * t0;
      const xB = s.x1 + (s.x2 - s.x1) * t1;
      const yB = s.y1 + (s.y2 - s.y1) * t1;
      const u = getVertId(xA, yA);
      const v = getVertId(xB, yB);
      if (u === v) continue;
      const undKey = u < v ? `${u}_${v}` : `${v}_${u}`;
      if (seenUndirected.has(undKey)) continue;
      seenUndirected.add(undKey);

      const va = vertices[u];
      const vb = vertices[v];
      const len = Math.hypot(vb.x - va.x, vb.y - va.y);
      if (len < 1e-4) continue;

      const mx = (va.x + vb.x) * 0.5;
      const my = (va.y + vb.y) * 0.5;
      const eps = Math.min(0.0025, len * 0.08);
      const nx = (-(vb.y - va.y) / len) * eps;
      const ny = ((vb.x - va.x) / len) * eps;

      const leftIn = insideDifference(mx + nx, my + ny);
      const rightIn = insideDifference(mx - nx, my - ny);

      if (leftIn && !rightIn) {
        halfEdges.push({
          u,
          v,
          angle: Math.atan2(vb.y - va.y, vb.x - va.x),
          used: false,
        });
      } else if (rightIn && !leftIn) {
        halfEdges.push({
          u: v,
          v: u,
          angle: Math.atan2(va.y - vb.y, va.x - vb.x),
          used: false,
        });
      }
    }
  }

  if (halfEdges.length < 3) return [];

  // Build adjacency outgoing half-edges per vertex
  const outgoing = new Map<number, HalfEdge[]>();
  for (const he of halfEdges) {
    const arr = outgoing.get(he.u) || [];
    arr.push(he);
    outgoing.set(he.u, arr);
  }

  // Extract planar cycles by walking tightest right-hand-wall / CCW-region loops
  const loops: Point2D[][] = [];
  for (const startEdge of halfEdges) {
    if (startEdge.used) continue;
    const cycle: Point2D[] = [];
    let curr: HalfEdge | null = startEdge;
    let guard = 0;
    while (curr && !curr.used && guard < halfEdges.length + 5) {
      curr.used = true;
      cycle.push(vertices[curr.u]);
      const nextList: HalfEdge[] = (outgoing.get(curr.v) || []).filter(e => !e.used);
      if (nextList.length === 0) {
        curr = null;
        break;
      }
      if (nextList.length === 1) {
        curr = nextList[0];
        continue;
      }
      // Choose next edge leaving curr.v with sharpest left turn around the valid interior face
      const reverseAngle = Math.atan2(
        vertices[curr.u].y - vertices[curr.v].y,
        vertices[curr.u].x - vertices[curr.v].x
      );
      let bestEdge: HalfEdge | null = null;
      let bestTurn = Infinity;
      for (const cand of nextList) {
        let diff = reverseAngle - cand.angle;
        while (diff <= 1e-6) diff += Math.PI * 2;
        if (diff < bestTurn) {
          bestTurn = diff;
          bestEdge = cand;
        }
      }
      curr = bestEdge;
      guard++;
    }
    if (cycle.length >= 3 && Math.abs(signedArea(cycle)) > 0.01) {
      loops.push(cycle);
    }
  }

  // Separate CCW outer islands from CW holes and nest holes inside their tightest parent island
  const outers: Array<{ pts: Point2D[]; area: number; box: PolyWithBox; holes: Point2D[][] }> = [];
  const holes: Point2D[][] = [];

  for (const loop of loops) {
    const a = signedArea(loop);
    if (a > 0.01) {
      outers.push({ pts: loop, area: a, box: toPolyBox(loop), holes: [] });
    } else if (a < -0.01) {
      holes.push(loop);
    }
  }

  outers.sort((a, b) => a.area - b.area);
  for (const h of holes) {
    const sample = h[0];
    for (const parent of outers) {
      if (pointInPolyBox(sample.x, sample.y, parent.box)) {
        parent.holes.push(h);
        break;
      }
    }
  }

  return outers.map(o => ({ outer: o.pts, holes: o.holes }));
}

export function polygonsToSvgPath(islands: PolygonWithHoles[]): string {
  const parts: string[] = [];
  for (const island of islands) {
    if (island.outer.length >= 3) {
      parts.push(
        `M ${island.outer[0].x} ${island.outer[0].y} ` +
          island.outer
            .slice(1)
            .map(p => `L ${p.x} ${p.y}`)
            .join(' ') +
          ' Z'
      );
    }
    for (const hole of island.holes) {
      if (hole.length >= 3) {
        parts.push(
          `M ${hole[0].x} ${hole[0].y} ` +
            hole
              .slice(1)
              .map(p => `L ${p.x} ${p.y}`)
              .join(' ') +
            ' Z'
        );
      }
    }
  }
  return parts.join(' ');
}

// Extract obstacle list for a zone directly from a PcbProject (reused identically by 2D & 3D views)
export function buildProjectObstaclesForZone(
  zone: PcbZone,
  project: PcbProject,
  boardOutlines: Point2D[][] = []
): BoardObjectObstacle[] {
  const obs: BoardObjectObstacle[] = [];
  const zoneNorm = (zone.netName || '').trim().toUpperCase();

  // Internal PCB cutout voids from other zones marked isCutout
  project.zones.forEach(cz => {
    if (!cz.isCutout || cz.id === zone.id) return;
    if (cz.shapeKind === 'circle') {
      obs.push({
        kind: 'cutout',
        points: makeCirclePoly(cz.x + cz.width / 2, cz.y + cz.height / 2, Math.max(cz.width, cz.height) / 2, 18),
      });
    } else if (cz.shapeKind === 'poly' && cz.points && cz.points.length >= 3) {
      obs.push({ kind: 'cutout', points: cz.points });
    } else {
      obs.push({
        kind: 'cutout',
        points: makeRectPoly(cz.x + cz.width / 2, cz.y + cz.height / 2, cz.width, cz.height),
      });
    }
  });

  // Interior PCB outline cutout holes
  boardOutlines.forEach(holePts => {
    obs.push({ kind: 'cutout', points: holePts });
  });

  // Same-layer traces of different nets
  project.traces.forEach(tr => {
    if (tr.layer !== zone.layer || tr.points.length < 2) return;
    obs.push({
      kind: 'trace',
      points: tr.points,
      widthMm: Math.max(0.18, tr.widthMm),
      netName: tr.netName,
    });
  });

  // Vias
  project.vias.forEach(v => {
    const hitTr = project.traces.find(tr =>
      tr.points.some(pt => Math.hypot(pt.x - v.x, pt.y - v.y) < v.outerMm * 0.85)
    );
    obs.push({
      kind: 'circle',
      cx: v.x,
      cy: v.y,
      radius: v.outerMm / 2,
      netName: v.netName || hitTr?.netName,
    });
  });

  // Placed component pads
  const pushPadObstacle = (
    cx: number,
    cy: number,
    width: number,
    height: number,
    rotationDeg: number,
    shape: string | undefined,
    cornerRadius: number | undefined,
    netName: string,
    isSameNet: boolean
  ) => {
    if (isSameNet) {
      obs.push({
        kind: 'thermal_pad',
        cx,
        cy,
        width,
        height,
        rotationDeg,
        netName,
      });
      return;
    }
    if (shape === 'round') {
      obs.push({
        kind: 'circle',
        cx,
        cy,
        radius: Math.max(width, height) / 2,
        netName,
      });
      return;
    }
    if (shape === 'oblong' || shape === 'oval' || shape === 'slot') {
      const r = Math.min(width, height) / 2;
      const halfSpan = Math.max(0, Math.max(width, height) / 2 - r);
      const isHoriz = width >= height;
      const off = rotateOffset(isHoriz ? halfSpan : 0, isHoriz ? 0 : halfSpan, rotationDeg);
      obs.push({
        kind: 'capsule',
        ax: cx - off.x,
        ay: cy - off.y,
        bx: cx + off.x,
        by: cy + off.y,
        radius: r,
        netName,
      });
      return;
    }
    obs.push({
      kind: 'rect',
      cx,
      cy,
      width,
      height,
      rotationDeg,
      netName,
      cornerRadius,
    });
  };

  project.components.forEach(comp => {
    (comp.pads || []).forEach(pad => {
      if (pad.type !== 'tht' && comp.pcbLayer !== zone.layer) return;
      const wire = project.wires.find(
        w =>
          (w.fromInstanceId === comp.instanceId && String(w.fromPin) === String(pad.number)) ||
          (w.toInstanceId === comp.instanceId && String(w.toPin) === String(pad.number))
      );
      const pin = (comp.pins || []).find(p => String(p.number) === String(pad.number));
      const rot = rotateOffset(pad.x, pad.y, comp.pcbRotation);
      const padNet = wire?.netName || pin?.name || '';
      const isSameNet = Boolean(zoneNorm && padNet.trim().toUpperCase() === zoneNorm);
      pushPadObstacle(
        comp.pcbX + rot.x,
        comp.pcbY + rot.y,
        pad.width,
        pad.height,
        comp.pcbRotation,
        pad.shape,
        pad.cornerRadius,
        padNet,
        isSameNet
      );
    });
  });

  // Standalone custom pads
  project.customPads.forEach(cp => {
    if (cp.mountType !== 'tht' && cp.layer !== zone.layer) return;
    const isSameNet = Boolean(zoneNorm && (cp.label || '').trim().toUpperCase() === zoneNorm);
    const cr =
      cp.cornerRadiusPct !== undefined
        ? Math.min(cp.width, cp.height) * (cp.cornerRadiusPct / 100)
        : undefined;
    pushPadObstacle(
      cp.x,
      cp.y,
      cp.width,
      cp.height,
      0,
      cp.shape,
      cr,
      cp.label || '',
      isSameNet
    );
  });

  return obs;
}

export function getZoneBoundaryPoints(z: PcbZone): Point2D[] {
  if (z.shapeKind === 'poly' && z.points && z.points.length >= 3) {
    return ensureCCW(z.points);
  }
  if (z.shapeKind === 'circle') {
    const rx = Math.max(0.4, z.width / 2);
    const ry = Math.max(0.4, z.height / 2);
    const cx = z.x + z.width / 2;
    const cy = z.y + z.height / 2;
    const pts: Point2D[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
    }
    return pts;
  }
  return makeRectPoly(z.x + z.width / 2, z.y + z.height / 2, z.width, z.height);
}

// ---------------- PCB Board Outline Loop & Interior Cutout Classifier ----------------

export interface PcbOutlineAnalysis {
  outerContours: Point2D[][];
  cutoutHoles: Point2D[][];
  closedGraphicIds: Set<string>;
}

export function analyzePcbOutlines(outlineGraphics: PcbGraphicItem[]): PcbOutlineAnalysis {
  const closedGraphicIds = new Set<string>();
  const allClosedLoops: Array<{ pts: Point2D[]; ids: string[]; area: number }> = [];

  const snapKey = (x: number, y: number) => `${Math.round(x * 10)}_${Math.round(y * 10)}`;

  // 1. Standalone inherently closed shapes (rect, circle, closed poly)
  const openChainCandidates: PcbGraphicItem[] = [];
  for (const g of outlineGraphics) {
    if (g.kind === 'rect') {
      const w = Math.abs(g.x2 - g.x1);
      const h = Math.abs(g.y2 - g.y1);
      if (w > 0.3 && h > 0.3) {
        closedGraphicIds.add(g.id);
        allClosedLoops.push({
          pts: makeRectPoly((g.x1 + g.x2) / 2, (g.y1 + g.y2) / 2, w, h, 0, g.cornerRadiusMm || 0),
          ids: [g.id],
          area: w * h,
        });
      }
    } else if (g.kind === 'circle') {
      const r = Math.hypot(g.x2 - g.x1, g.y2 - g.y1);
      if (r > 0.25) {
        closedGraphicIds.add(g.id);
        allClosedLoops.push({
          pts: makeCirclePoly(g.x1, g.y1, r, 64),
          ids: [g.id],
          area: Math.PI * r * r,
        });
      }
    } else if (g.kind === 'poly' && g.points && g.points.length >= 3) {
      const first = g.points[0];
      const last = g.points[g.points.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 0.85) {
        const cleanPts = ensureCCW(g.points.slice(0, -1).length >= 3 ? g.points.slice(0, -1) : g.points);
        closedGraphicIds.add(g.id);
        allClosedLoops.push({
          pts: cleanPts,
          ids: [g.id],
          area: Math.abs(signedArea(cleanPts)),
        });
      } else {
        openChainCandidates.push(g);
      }
    } else if (g.kind === 'line' || g.kind === 'arc') {
      // Single closed full circle arc?
      if (g.kind === 'arc' && Math.hypot(g.x2 - g.x1, g.y2 - g.y1) < 0.45 && (g.arcRadius ?? 0) > 0.4) {
        closedGraphicIds.add(g.id);
        const r = g.arcRadius!;
        allClosedLoops.push({
          pts: makeCirclePoly(g.arcCx ?? g.x1, g.arcCy ?? g.y1, r, 64),
          ids: [g.id],
          area: Math.PI * r * r,
        });
      } else {
        openChainCandidates.push(g);
      }
    }
  }

  // 2. Graph chain detection for open lines / arcs / open polylines
  if (openChainCandidates.length >= 2) {
    const adj = new Map<string, Array<{ g: PcbGraphicItem; otherKey: string; reverse: boolean }>>();
    const endPos = new Map<string, Point2D>();

    const getEndpoints = (g: PcbGraphicItem): { a: Point2D; b: Point2D } => {
      if (g.kind === 'poly' && g.points && g.points.length >= 2) {
        return { a: g.points[0], b: g.points[g.points.length - 1] };
      }
      return { a: { x: g.x1, y: g.y1 }, b: { x: g.x2, y: g.y2 } };
    };

    const matchOrCreateKey = (pt: Point2D): string => {
      for (const [k, p] of endPos.entries()) {
        if (Math.hypot(p.x - pt.x, p.y - pt.y) < 0.8) return k;
      }
      const k = snapKey(pt.x, pt.y) + `_${endPos.size}`;
      endPos.set(k, pt);
      return k;
    };

    for (const g of openChainCandidates) {
      const { a, b } = getEndpoints(g);
      const ka = matchOrCreateKey(a);
      const kb = matchOrCreateKey(b);
      if (ka === kb) continue;
      if (!adj.has(ka)) adj.set(ka, []);
      if (!adj.has(kb)) adj.set(kb, []);
      adj.get(ka)!.push({ g, otherKey: kb, reverse: false });
      adj.get(kb)!.push({ g, otherKey: ka, reverse: true });
    }

    // Prune degree-1 dead-end chains iteratively (so open hanging stubs stay open & yellow-white!)
    const activeIds = new Set(openChainCandidates.map(g => g.id));
    let changed = true;
    while (changed) {
      changed = false;
      for (const [, edges] of adj.entries()) {
        const live = edges.filter(e => activeIds.has(e.g.id));
        if (live.length === 1) {
          activeIds.delete(live[0].g.id);
          changed = true;
        }
      }
    }

    // Extract connected closed cycles from remaining edges
    const visitedEdge = new Set<string>();
    const sampleSegPts = (g: PcbGraphicItem, reverse: boolean): Point2D[] => {
      if (g.kind === 'arc') {
        const pts = sampleArcPoints(g, 36);
        return reverse ? pts.reverse() : pts;
      }
      if (g.kind === 'poly' && g.points) {
        const pts = [...g.points];
        return reverse ? pts.reverse() : pts;
      }
      return reverse ? [{ x: g.x2, y: g.y2 }, { x: g.x1, y: g.y1 }] : [{ x: g.x1, y: g.y1 }, { x: g.x2, y: g.y2 }];
    };

    for (const g of openChainCandidates) {
      if (!activeIds.has(g.id) || visitedEdge.has(g.id)) continue;
      const { a, b } = getEndpoints(g);
      const startKey = matchOrCreateKey(a);
      let currKey = matchOrCreateKey(b);
      visitedEdge.add(g.id);
      const cycleIds = [g.id];
      const cyclePts = [...sampleSegPts(g, false)];

      let guard = 0;
      while (currKey !== startKey && guard < 200) {
        const nextList = (adj.get(currKey) || []).filter(
          e => activeIds.has(e.g.id) && !visitedEdge.has(e.g.id)
        );
        if (nextList.length === 0) break;
        const chosen = nextList[0];
        visitedEdge.add(chosen.g.id);
        cycleIds.push(chosen.g.id);
        cyclePts.push(...sampleSegPts(chosen.g, chosen.reverse).slice(1));
        currKey = chosen.otherKey;
        guard++;
      }

      if (currKey === startKey && cyclePts.length >= 3) {
        const area = Math.abs(signedArea(cyclePts));
        if (area > 0.25) {
          cycleIds.forEach(id => closedGraphicIds.add(id));
          allClosedLoops.push({ pts: ensureCCW(cyclePts), ids: cycleIds, area });
        }
      }
    }
  }

  // 3. Classify outer PCB boards vs interior enclosed cutout holes using nesting parity
  const sorted = [...allClosedLoops].sort((a, b) => b.area - a.area);
  const outerContours: Point2D[][] = [];
  const cutoutHoles: Point2D[][] = [];

  for (let i = 0; i < sorted.length; i++) {
    const candidate = sorted[i];
    const probe = candidate.pts[0];
    let depth = 0;
    for (let j = 0; j < sorted.length; j++) {
      if (i === j || sorted[j].area <= candidate.area + 0.01) continue;
      if (pointInPolygon(probe.x, probe.y, sorted[j].pts)) {
        depth++;
      }
    }
    if (depth % 2 === 1) {
      cutoutHoles.push(ensureCW(candidate.pts));
    } else {
      outerContours.push(ensureCCW(candidate.pts));
    }
  }

  return { outerContours, cutoutHoles, closedGraphicIds };
}
