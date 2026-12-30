import type { PcbLayerId, PcbProject } from '../../types';
import type { CopperFeature, Point2D } from './types';

function rotateOffsetLocal(x: number, y: number, deg: number): Point2D {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: Number((x * c - y * s).toFixed(4)),
    y: Number((x * s + y * c).toFixed(4)),
  };
}

interface RTreeNode {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  isLeaf: boolean;
  children: RTreeNode[];
  items: CopperFeature[];
}

const MAX_NODE_ENTRIES = 12;

function buildStrTree(items: CopperFeature[], depth = 0): RTreeNode {
  if (items.length <= MAX_NODE_ENTRIES) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const it of items) {
      if (it.minX < minX) minX = it.minX;
      if (it.minY < minY) minY = it.minY;
      if (it.maxX > maxX) maxX = it.maxX;
      if (it.maxY > maxY) maxY = it.maxY;
    }
    return {
      minX: items.length ? minX : 0,
      minY: items.length ? minY : 0,
      maxX: items.length ? maxX : 0,
      maxY: items.length ? maxY : 0,
      isLeaf: true,
      children: [],
      items,
    };
  }

  const sortByX = depth % 2 === 0;
  const sorted = [...items].sort((a, b) =>
    sortByX
      ? (a.minX + a.maxX) * 0.5 - (b.minX + b.maxX) * 0.5
      : (a.minY + a.maxY) * 0.5 - (b.minY + b.maxY) * 0.5
  );

  const sliceCount = Math.min(4, Math.ceil(sorted.length / MAX_NODE_ENTRIES));
  const sliceSize = Math.ceil(sorted.length / sliceCount);
  const children: RTreeNode[] = [];
  for (let i = 0; i < sorted.length; i += sliceSize) {
    children.push(buildStrTree(sorted.slice(i, i + sliceSize), depth + 1));
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ch of children) {
    if (ch.minX < minX) minX = ch.minX;
    if (ch.minY < minY) minY = ch.minY;
    if (ch.maxX > maxX) maxX = ch.maxX;
    if (ch.maxY > maxY) maxY = ch.maxY;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    isLeaf: false,
    children,
    items: [],
  };
}

export class CopperSpatialIndex {
  private readonly root: RTreeNode;
  private readonly allFeatures: CopperFeature[];

  constructor(features: CopperFeature[]) {
    this.allFeatures = features;
    this.root = buildStrTree(features);
  }

  static fromProject(project: PcbProject): CopperSpatialIndex {
    const features: CopperFeature[] = [];

    // Pre-index wire net names by instanceId:pin for O(1) lookup
    const wireNetByPin = new Map<string, string>();
    for (let i = 0; i < project.wires.length; i++) {
      const wItem = project.wires[i];
      if (!wItem.netName) continue;
      if (wItem.fromInstanceId !== undefined && wItem.fromPin !== undefined) {
        const k = `${wItem.fromInstanceId}:${String(wItem.fromPin)}`;
        if (!wireNetByPin.has(k)) wireNetByPin.set(k, wItem.netName);
      }
      if (wItem.toInstanceId !== undefined && wItem.toPin !== undefined) {
        const k = `${wItem.toInstanceId}:${String(wItem.toPin)}`;
        if (!wireNetByPin.has(k)) wireNetByPin.set(k, wItem.netName);
      }
    }

    // 1. Component pads (with board rotation & wire net mapping)
    for (const comp of project.components) {
      const compLayer: PcbLayerId = comp.pcbLayer === 'bottom' ? 'bottom' : 'top';
      const pinNameByNum = new Map<string, string>();
      const pins = comp.pins || [];
      for (let i = 0; i < pins.length; i++) {
        const p = pins[i];
        if (p.name) pinNameByNum.set(String(p.number), p.name);
      }
      for (const pad of comp.pads || []) {
        const rot = rotateOffsetLocal(pad.x, pad.y, comp.pcbRotation);
        const cx = comp.pcbX + rot.x;
        const cy = comp.pcbY + rot.y;
        const isRot90 = Math.abs(Math.round(comp.pcbRotation) % 180) === 90;
        const w = isRot90 ? pad.height : pad.width;
        const h = isRot90 ? pad.width : pad.height;
        const hw = Math.max(w, h) * 0.5;
        const isTht = pad.type === 'tht';

        const padNumStr = String(pad.number);
        const netName =
          wireNetByPin.get(`${comp.instanceId}:${padNumStr}`) ||
          pinNameByNum.get(padNumStr) ||
          `${comp.designator}.${pad.number}`;

        features.push({
          id: `pad_${comp.instanceId}_${pad.number}`,
          kind: 'pad',
          layer: isTht ? 'all' : compLayer,
          netName,
          minX: cx - w * 0.5,
          minY: cy - h * 0.5,
          maxX: cx + w * 0.5,
          maxY: cy + h * 0.5,
          halfWidthMm: pad.shape === 'round' ? pad.width * 0.5 : hw,
          shape: pad.shape === 'round' ? 'circle' : 'rect',
          cx,
          cy,
          widthMm: w,
          heightMm: h,
        });
      }
    }

    // 2. Standalone custom pads
    for (const cp of project.customPads) {
      const isTht = cp.mountType === 'tht';
      const w = cp.width || 1.2;
      const h = cp.height || 1.2;
      features.push({
        id: `cpad_${cp.id}`,
        kind: 'custom_pad',
        layer: isTht ? 'all' : cp.layer || 'top',
        netName: cp.label || `CPAD_${cp.id}`,
        minX: cp.x - w * 0.5,
        minY: cp.y - h * 0.5,
        maxX: cp.x + w * 0.5,
        maxY: cp.y + h * 0.5,
        halfWidthMm: cp.shape === 'round' ? w * 0.5 : Math.max(w, h) * 0.5,
        shape: cp.shape === 'round' ? 'circle' : 'rect',
        cx: cp.x,
        cy: cp.y,
        widthMm: w,
        heightMm: h,
      });
    }

    // 3. Vias (span all copper layers, preserving net assignment from via or connected trace)
    for (const via of project.vias) {
      const r = (via.outerMm || project.setup.viaDrillMm * 2.1) * 0.5;
      let viaNet = (via.netName && via.netName.trim()) || '';
      if (!viaNet) {
        const snapR = r * 1.15;
        const snapRSq = snapR * snapR;
        outer: for (let ti = 0; ti < project.traces.length; ti++) {
          const tr = project.traces[ti];
          const pts = tr.points;
          for (let pi = 0; pi < pts.length; pi++) {
            const dx = pts[pi].x - via.x;
            const dy = pts[pi].y - via.y;
            if (Math.abs(dx) <= snapR && Math.abs(dy) <= snapR && dx * dx + dy * dy <= snapRSq) {
              viaNet = tr.netName || '';
              break outer;
            }
          }
        }
      }
      if (!viaNet) viaNet = 'VIA';
      features.push({
        id: `via_${via.id}`,
        kind: 'via',
        layer: 'all',
        netName: viaNet,
        minX: via.x - r,
        minY: via.y - r,
        maxX: via.x + r,
        maxY: via.y + r,
        halfWidthMm: r,
        shape: 'circle',
        cx: via.x,
        cy: via.y,
      });
    }

    // 4. Committed trace segments
    for (const tr of project.traces) {
      const hw = Math.max(0.1, (tr.widthMm || 0.25) * 0.5);
      for (let i = 0; i < tr.points.length - 1; i++) {
        const a = tr.points[i];
        const b = tr.points[i + 1];
        features.push({
          id: `tr_${tr.id}_${i}`,
          kind: 'trace_seg',
          layer: tr.layer,
          netName: tr.netName || 'NET',
          minX: Math.min(a.x, b.x) - hw,
          minY: Math.min(a.y, b.y) - hw,
          maxX: Math.max(a.x, b.x) + hw,
          maxY: Math.max(a.y, b.y) + hw,
          halfWidthMm: hw,
          shape: 'segment',
          cx: (a.x + b.x) * 0.5,
          cy: (a.y + b.y) * 0.5,
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
        });
      }
    }

    return new CopperSpatialIndex(features);
  }

  getAllFeatures(): CopperFeature[] {
    return this.allFeatures;
  }

  queryBounds(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    layerFilter?: PcbLayerId
  ): CopperFeature[] {
    const result: CopperFeature[] = [];
    const stack: RTreeNode[] = [this.root];

    while (stack.length > 0) {
      const node = stack.pop()!;
      if (node.maxX < minX || node.minX > maxX || node.maxY < minY || node.minY > maxY) {
        continue;
      }
      if (node.isLeaf) {
        for (const item of node.items) {
          if (item.maxX < minX || item.minX > maxX || item.maxY < minY || item.minY > maxY) {
            continue;
          }
          if (layerFilter && item.layer !== 'all' && item.layer !== layerFilter) {
            continue;
          }
          result.push(item);
        }
      } else {
        for (let i = 0; i < node.children.length; i++) {
          stack.push(node.children[i]);
        }
      }
    }

    return result;
  }
}
