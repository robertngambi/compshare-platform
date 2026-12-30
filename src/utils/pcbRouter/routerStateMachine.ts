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
import { checkPolylineClearance, isSameNetName, isSpecificNetName, route_segment } from './collision';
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
  private lastRescueComputeMs = 0;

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
    if (Math.hypot(clientX - this.lastClientX, clientY - this.lastClientY) <= 0.5) {
      return true;
    }
    this.lastClientX = clientX;
    this.lastClientY = clientY;
    return false;
  }

  private filterCompatibleCandidates(candidates: SnapCandidate[]): SnapCandidate[] {
    const layer = this.activeLayer;
    const layerFiltered = candidates.filter(c => !c.layer || c.layer === 'all' || c.layer === layer);
    if (this.committedPoints.length === 0) return layerFiltered;

    if (isSpecificNetName(this.activeNet)) {
      return layerFiltered.filter(c => {
        if (isSameNetName(this.activeNet, c.netName)) return true;
        if (c.kind === 'via' && (c.netName || '').trim().toUpperCase() === 'VIA') return true;
        return false;
      });
    }
    return layerFiltered;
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
    const compatCandidates = this.filterCompatibleCandidates(snapCandidates);

    if (this.committedPoints.length === 0) {
      const idleTight = snapToTargetPad(cursorSvg, compatCandidates, 0.55);
      const idleWide = idleTight || snapToTargetPad(cursorSvg, compatCandidates, hoverSnapRadius);
      this.hoverSnap = idleWide;
      this.phase = 'IDLE';
      this.previewPoints = [];
      this.ghostPath = null;
      this.blocked = false;
      this.hugged = false;
      return this.getSnapshot();
    }

    // During active routing: NEVER magnet-grab foreign pins/traces; only snap within tight radius to compatible targets
    const hasSpecificNet = isSpecificNetName(this.activeNet);
    const tightSnap = snapToTargetPad(cursorSvg, compatCandidates, 0.52);
    const wideSnap = tightSnap || (hasSpecificNet ? snapToTargetPad(cursorSvg, compatCandidates, Math.min(hoverSnapRadius, 0.95)) : null);
    this.hoverSnap = wideSnap;

    this.phase = 'PREVIEW';
    const tail = this.committedPoints[this.committedPoints.length - 1];
    const originPt = this.committedPoints[0];
    const rawTarget = wideSnap ? { x: wideSnap.x, y: wideSnap.y } : snappedCursorSvg;
    const snapTargetPos = wideSnap ? { x: wideSnap.x, y: wideSnap.y } : null;

    let segResult = route_segment(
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

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    // Flexible soft-weave rescue: throttled + fast preview grid so routing stays silky smooth
    if (
      segResult.blocked &&
      Math.hypot(rawTarget.x - tail.x, rawTarget.y - tail.y) > 0.25 &&
      nowMs - this.lastRescueComputeMs >= 18
    ) {
      this.lastRescueComputeMs = nowMs;
      const weave = computeWeavingGhostPath(
        tail,
        {
          x: rawTarget.x,
          y: rawTarget.y,
          netName: this.activeNet || 'NET',
          label: wideSnap ? wideSnap.label : '__cursor__',
        },
        this.activeLayer,
        this.activeNet,
        options.traceWidthMm,
        options.clearanceMm,
        options.cornerStyle,
        spatialIndex,
        originPt,
        { previewFast: true }
      );
      if (weave.valid && weave.points.length >= 2) {
        const finalViolations = checkPolylineClearance(
          weave.points,
          this.activeLayer,
          this.activeNet,
          options.traceWidthMm,
          options.clearanceMm,
          spatialIndex,
          originPt,
          snapTargetPos
        );
        if (finalViolations.length === 0) {
          segResult = {
            points: weave.points,
            endPoint: weave.points[weave.points.length - 1],
            blocked: false,
            hugged: true,
            violationCount: 0,
          };
        }
      }
    }

    this.previewPoints = segResult.points;
    this.blocked = segResult.blocked;
    this.hugged = segResult.hugged;
    if (!segResult.blocked) {
      this.lastValidEndPoint = segResult.endPoint;
    }

    // Compute weaving A* ghost target: strictly compatible net only (never rush to foreign pin or trace!)
    const safeAutoTarget =
      targetAutoCandidate &&
      (!hasSpecificNet || isSameNetName(this.activeNet, targetAutoCandidate.netName))
        ? targetAutoCandidate
        : null;

    const ghostTarget: TargetLookupResult | null =
      wideSnap &&
      Math.hypot(wideSnap.x - tail.x, wideSnap.y - tail.y) > 0.3 &&
      wideSnap.kind !== 'trace' &&
      (!hasSpecificNet || isSameNetName(this.activeNet, wideSnap.netName))
        ? { x: wideSnap.x, y: wideSnap.y, netName: wideSnap.netName, label: wideSnap.label }
        : safeAutoTarget && Math.hypot(safeAutoTarget.x - tail.x, safeAutoTarget.y - tail.y) > 0.3
        ? safeAutoTarget
        : Math.hypot(rawTarget.x - tail.x, rawTarget.y - tail.y) > 0.35
        ? {
            x: rawTarget.x,
            y: rawTarget.y,
            netName: this.activeNet || 'NET',
            label: '__cursor__',
          }
        : null;

    if (ghostTarget && Math.hypot(ghostTarget.x - tail.x, ghostTarget.y - tail.y) > 0.25) {
      const targetCand =
        ghostTarget.label !== '__cursor__'
          ? snapCandidates.find(
              c =>
                c.label === ghostTarget.label &&
                Math.hypot(c.x - ghostTarget.x, c.y - ghostTarget.y) < 0.2
            )
          : null;
      const targetOnOtherLayer = Boolean(
        targetCand &&
          targetCand.layer &&
          targetCand.layer !== 'all' &&
          targetCand.layer !== this.activeLayer
      );
      const hasSameNetVia = Boolean(
        hasSpecificNet &&
          snapCandidates.some(
            c => c.kind === 'via' && isSameNetName(this.activeNet, c.netName)
          )
      );

      if (targetOnOtherLayer && !hasSameNetVia) {
        this.ghostPath = {
          points: [
            { x: tail.x, y: tail.y },
            { x: ghostTarget.x, y: ghostTarget.y },
          ],
          target: ghostTarget,
          valid: false,
          retriesUsed: 0,
          crossLayerNoVia: true,
        };
        this.lastGhostComputeMs = nowMs;
      } else if (
        !this.ghostPath ||
        this.ghostPath.crossLayerNoVia ||
        !this.ghostPath.target ||
        (Math.hypot(this.ghostPath.target.x - ghostTarget.x, this.ghostPath.target.y - ghostTarget.y) > 0.06 &&
          nowMs - this.lastGhostComputeMs >= 16) ||
        nowMs - this.lastGhostComputeMs >= 45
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
          originPt,
          { previewFast: true }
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
    const compatCandidates = this.filterCompatibleCandidates(snapCandidates);

    if (this.committedPoints.length === 0) {
      const startSnap = snapToTargetPad(clickPt, compatCandidates, 1.45);
      const startPt = startSnap ? { x: startSnap.x, y: startSnap.y } : snappedClickPt;
      this.committedPoints = [startPt];
      this.lastValidEndPoint = startPt;
      this.activeNet = startSnap?.netName || 'NET';
      this.phase = 'COMMITTED_VERTEX';
      this.blocked = false;
      this.hugged = false;
      return { accepted: true, finishedToSnap: null, points: this.committedPoints, blocked: false };
    }

    const snapRadius = isSpecificNetName(this.activeNet) ? 0.95 : 0.52;
    const snap = snapToTargetPad(clickPt, compatCandidates, snapRadius);

    const tail = this.committedPoints[this.committedPoints.length - 1];
    const originPt = this.committedPoints[0];
    const dest = snap ? { x: snap.x, y: snap.y } : snappedClickPt;
    if (Math.hypot(dest.x - tail.x, dest.y - tail.y) < 0.04) {
      return { accepted: false, finishedToSnap: null, points: this.committedPoints, blocked: false };
    }

    const snapTargetPos = snap ? { x: snap.x, y: snap.y } : null;
    let segResult = route_segment(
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
      snapTargetPos
    );

    if (segResult.blocked && Math.hypot(dest.x - tail.x, dest.y - tail.y) > 0.35) {
      const weave = computeWeavingGhostPath(
        tail,
        {
          x: dest.x,
          y: dest.y,
          netName: this.activeNet || 'NET',
          label: snap ? snap.label : '__cursor__',
        },
        this.activeLayer,
        this.activeNet,
        options.traceWidthMm,
        options.clearanceMm,
        options.cornerStyle,
        spatialIndex,
        originPt
      );
      if (weave.valid && weave.points.length >= 2) {
        const finalViolations = checkPolylineClearance(
          weave.points,
          this.activeLayer,
          this.activeNet,
          options.traceWidthMm,
          options.clearanceMm,
          spatialIndex,
          originPt,
          snapTargetPos
        );
        if (finalViolations.length === 0) {
          segResult = {
            points: weave.points,
            endPoint: weave.points[weave.points.length - 1],
            blocked: false,
            hugged: true,
            violationCount: 0,
          };
        }
      }
    }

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
