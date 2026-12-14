import type { PcbLayerId } from '../../types';
import type { CopperSpatialIndex } from './spatialIndex';
import type {
  GhostPathResult,
  Point2D,
  RouterPhase,
  RouterSnapshot,
  RoutingOptions,
  SnapCandidate,
} from './types';
import { checkPolylineClearance, route_segment } from './collision';
import { computeWeavingGhostPath } from './pathfinder';
import { dedupeClosePoints, snapToTargetPad } from './smoothing';

export interface TargetLookupResult {
  x: number;
  y: number;
  netName: string;
  label: string;
}

export class PcbRouterStateMachine {
  private phase: RouterPhase = 'IDLE';
  private activeLayer: PcbLayerId = 'top';
  private activeNet: string | null = null;
  private committedPoints: Point2D[] = [];
  private previewPoints: Point2D[] = [];
  private lastValidEndPoint: Point2D | null = null;
  private ghostPath: GhostPathResult | null = null;
  private blocked = false;
  private hugged = false;
  private hoverSnap: SnapCandidate | null = null;
  private cursorSvg: Point2D | null = null;
  private lastClientX = -9999;
  private lastClientY = -9999;
  private lastGhostComputeMs = 0;

  getSnapshot(): RouterSnapshot {
    return {
      phase: this.phase,
      activeLayer: this.activeLayer,
      activeNet: this.activeNet,
      committedPoints: this.committedPoints,
      previewPoints: this.previewPoints,
      lastValidEndPoint: this.lastValidEndPoint,
      ghostPath: this.ghostPath,
      blocked: this.blocked,
      hugged: this.hugged,
      hoverSnap: this.hoverSnap,
      cursorSvg: this.cursorSvg,
    };
  }

  setLayer(layer: PcbLayerId): void {
    this.activeLayer = layer;
  }

  getPhase(): RouterPhase {
    return this.phase;
  }

  getCommittedPoints(): Point2D[] {
    return this.committedPoints;
  }

  getActiveNet(): string | null {
    return this.activeNet;
  }

  isBlocked(): boolean {
    return this.blocked;
  }

  getGhostPath(): GhostPathResult | null {
    return this.ghostPath;
  }

  syncExternalDraft(points: Point2D[], layer: PcbLayerId, netName: string | null): void {
    this.activeLayer = layer;
    this.activeNet = netName;
    this.committedPoints = points.map(p => ({ ...p }));
    if (points.length === 0) {
      this.phase = 'IDLE';
      this.previewPoints = [];
      this.lastValidEndPoint = null;
      this.ghostPath = null;
      this.blocked = false;
      this.hugged = false;
    } else {
      this.phase = 'COMMITTED_VERTEX';
      this.lastValidEndPoint = points[points.length - 1];
    }
  }

  resetToIdle(): void {
    this.phase = 'IDLE';
    this.activeNet = null;
    this.committedPoints = [];
    this.previewPoints = [];
    this.lastValidEndPoint = null;
    this.ghostPath = null;
    this.blocked = false;
    this.hugged = false;
    this.hoverSnap = null;
    this.lastClientX = -9999;
    this.lastClientY = -9999;
  }

  shouldSkipPointerMove(clientX: number, clientY: number): boolean {
    if (Math.hypot(clientX - this.lastClientX, clientY - this.lastClientY) <= 1.0) {
      return true;
    }
    this.lastClientX = clientX;
    this.lastClientY = clientY;
    return false;
  }

  updatePointer(params: {
    cursorSvg: Point2D;
    snappedCursorSvg: Point2D;
    snapCandidates: SnapCandidate[];
    hoverSnapRadius?: number;
    targetAutoCandidate: TargetLookupResult | null;
    spatialIndex: CopperSpatialIndex;
    options: RoutingOptions;
  }): RouterSnapshot {
    const {
      cursorSvg,
      snappedCursorSvg,
      snapCandidates,
      hoverSnapRadius = 1.45,
      targetAutoCandidate,
      spatialIndex,
      options,
    } = params;

    this.cursorSvg = cursorSvg;

    // 0.5mm strict terminal snap OR wider hover preview ring
    const tightSnap = snapToTargetPad(cursorSvg, snapCandidates, 0.5);
    const wideSnap = tightSnap || snapToTargetPad(cursorSvg, snapCandidates, hoverSnapRadius);
    this.hoverSnap = wideSnap;

    if (this.committedPoints.length === 0) {
      this.phase = 'IDLE';
      this.previewPoints = [];
      this.ghostPath = null;
      this.blocked = false;
      this.hugged = false;
      return this.getSnapshot();
    }

    this.phase = 'PREVIEW';
    const tail = this.committedPoints[this.committedPoints.length - 1];
    const originPt = this.committedPoints[0];
    const rawTarget = wideSnap ? { x: wideSnap.x, y: wideSnap.y } : snappedCursorSvg;
    const snapTargetPos = tightSnap || wideSnap ? { x: (tightSnap || wideSnap)!.x, y: (tightSnap || wideSnap)!.y } : null;

    const segResult = route_segment(
      tail,
      rawTarget,
      this.activeLayer,
      this.activeNet,
      options.traceWidthMm,
      options.clearanceMm,
      options.cornerStyle,
      this.lastValidEndPoint,
      spatialIndex,
      originPt,
      snapTargetPos
    );

    this.previewPoints = segResult.points;
    this.blocked = segResult.blocked;
    this.hugged = segResult.hugged;
    if (!segResult.blocked) {
      this.lastValidEndPoint = segResult.endPoint;
    }

    // Compute weaving A* ghost target: prefer hovered same-net / valid pad target, else auto ratsnest target
    const ghostTarget: TargetLookupResult | null =
      wideSnap &&
      Math.hypot(wideSnap.x - tail.x, wideSnap.y - tail.y) > 0.35 &&
      wideSnap.kind !== 'trace'
        ? { x: wideSnap.x, y: wideSnap.y, netName: wideSnap.netName, label: wideSnap.label }
        : targetAutoCandidate;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (ghostTarget && Math.hypot(ghostTarget.x - tail.x, ghostTarget.y - tail.y) > 0.25) {
      if (
        !this.ghostPath ||
        !this.ghostPath.target ||
        Math.hypot(this.ghostPath.target.x - ghostTarget.x, this.ghostPath.target.y - ghostTarget.y) > 0.05 ||
        nowMs - this.lastGhostComputeMs > 18
      ) {
        this.ghostPath = computeWeavingGhostPath(
          tail,
          ghostTarget,
          this.activeLayer,
          this.activeNet,
          options.traceWidthMm,
          options.clearanceMm,
          options.cornerStyle,
          spatialIndex,
          originPt
        );
        this.lastGhostComputeMs = nowMs;
      }
    } else {
      this.ghostPath = null;
    }

    return this.getSnapshot();
  }

  /**
   * Commit current preview segment on left-click; blocks if trapped in multi-neighbor clearance violation.
   */
  tryCommitVertex(params: {
    clickPt: Point2D;
    snappedClickPt: Point2D;
    snapCandidates: SnapCandidate[];
    spatialIndex: CopperSpatialIndex;
    options: RoutingOptions;
  }): {
    accepted: boolean;
    finishedToSnap: SnapCandidate | null;
    points: Point2D[];
    blocked: boolean;
  } {
    const { clickPt, snappedClickPt, snapCandidates, spatialIndex, options } = params;
    const snap = snapToTargetPad(clickPt, snapCandidates, 1.45);

    if (this.committedPoints.length === 0) {
      const startPt = snap ? { x: snap.x, y: snap.y } : snappedClickPt;
      this.committedPoints = [startPt];
      this.lastValidEndPoint = startPt;
      this.activeNet = snap?.netName || 'NET';
      this.phase = 'COMMITTED_VERTEX';
      this.blocked = false;
      this.hugged = false;
      return { accepted: true, finishedToSnap: null, points: this.committedPoints, blocked: false };
    }

    const tail = this.committedPoints[this.committedPoints.length - 1];
    const originPt = this.committedPoints[0];
    const dest = snap ? { x: snap.x, y: snap.y } : snappedClickPt;
    if (Math.hypot(dest.x - tail.x, dest.y - tail.y) < 0.04) {
      return { accepted: false, finishedToSnap: null, points: this.committedPoints, blocked: false };
    }

    const segResult = route_segment(
      tail,
      dest,
      this.activeLayer,
      this.activeNet,
      options.traceWidthMm,
      options.clearanceMm,
      options.cornerStyle,
      this.lastValidEndPoint,
      spatialIndex,
      originPt,
      snap ? { x: snap.x, y: snap.y } : null
    );

    if (segResult.blocked) {
      this.blocked = true;
      return { accepted: false, finishedToSnap: null, points: this.committedPoints, blocked: true };
    }

    const merged = dedupeClosePoints([...this.committedPoints, ...segResult.points.slice(1)], 0.03);
    this.committedPoints = merged;
    this.lastValidEndPoint = merged[merged.length - 1];
    this.blocked = false;
    this.phase = snap ? 'FINISH' : 'COMMITTED_VERTEX';

    return {
      accepted: true,
      finishedToSnap: snap,
      points: merged,
      blocked: false,
    };
  }

  /**
   * Enter key completion: validates full committed + ghost path against R-Tree and returns commit polyline if valid.
   */
  tryCommitGhost(
    spatialIndex: CopperSpatialIndex,
    options: RoutingOptions
  ): { valid: boolean; points: Point2D[]; targetLabel?: string; netName?: string } {
    if (this.committedPoints.length === 0 || !this.ghostPath || !this.ghostPath.target) {
      return { valid: false, points: [] };
    }
    if (!this.ghostPath.valid || this.ghostPath.points.length < 2) {
      return { valid: false, points: [] };
    }

    const fullPts = dedupeClosePoints(
      [...this.committedPoints, ...this.ghostPath.points.slice(1)],
      0.03
    );
    const originPt = this.committedPoints[0];
    const targetPt = this.ghostPath.target;
    const netToUse = this.activeNet || this.ghostPath.target.netName || 'NET';
    const violations = checkPolylineClearance(
      fullPts,
      this.activeLayer,
      netToUse,
      options.traceWidthMm,
      options.clearanceMm,
      spatialIndex,
      originPt,
      targetPt
    );

    if (violations.length > 0) {
      this.blocked = true;
      return { valid: false, points: [] };
    }

    return {
      valid: true,
      points: fullPts,
      targetLabel: this.ghostPath.target.label,
      netName: netToUse,
    };
  }
}
