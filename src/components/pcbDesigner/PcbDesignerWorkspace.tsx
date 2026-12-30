import React, { useState, useMemo, useRef, useEffect, useLayoutEffect } from 'react';
import { renderCustomSchematicSymbolBody } from './customSchematicSymbols';
import {
  FilePlus2,
  Save,
  FileDown,
  Copy,
  Scissors,
  ClipboardPaste,
  Trash2,
  Undo2,
  Redo2,
  Grid,
  Cpu,
  RotateCw,
  RotateCcw,
  ArrowUp,
  Ruler,
  Eye,
  EyeOff,
  ZoomIn,
  ZoomOut,
  Maximize2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  CornerDownRight,
  MousePointer2,
  ArrowLeft,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
} from 'lucide-react';
import {
  ElectronicComponent,
  GridDisplayMode,
  PcbCustomPad,
  PcbCustomPadPreset,
  PcbGraphicItem,
  PcbLayerId,
  PcbPlacedComponent,
  PcbProject,
  PcbSetupConfig,
  PcbZone,
  SchematicPageSize,
  StoredPackageDefinition,
  TraceCornerStyle,
} from '../../types';
import {
  SCHEMATIC_PAGE_DIMENSIONS,
  computeBoardRatsnest,
  computePadClearanceBetween,
  computePadStitchOffsets,
  computeSchematicWireJunctions,
  createPcbBoardInProject,
  exportCsfoProjectFile,
  exportPcbBom,
  exportPcbCsv,
  exportPcbDxfFile,
  exportPcbGerberZip,
  exportPcbPdfReport,
  exportPcbStepFile,
  getNextDesignator,
  isCopperLayerId,
  loadGlobalCustomPadPresets,
  resolveSilkFontCss,
  resolveSilkTextSizeMm,
  rotateOffset,
  runPcbOrSchematicChecks,
  saveGlobalCustomPadPresets,
  switchPcbBoardInProject,
} from '../../utils/pcbProjectStorage';
import {
  deleteSharedSlotFromCloud,
  subscribeSharedSlots,
  syncSharedSlotToCloud,
} from '../../firebase';
import {
  applyDelayLineMeander,
  applyPushModeToTraces,
  computeMultiRoutePaths,
  computeTraceLengthMm,
} from '../../utils/pcbTraceAdvanced';
import {
  deleteSchematicArchiveEntry,
  loadSchematicArchive,
  type SavedSchematicCircuit,
} from '../../utils/schematicArchiveStorage';
import {
  analyzePcbOutlines,
  buildArcSvgPathD,
  buildProjectObstaclesForZone,
  getZoneBoundaryPoints,
  makeRectPoly,
  Point2D,
  pointInPolygon,
  polygonsToSvgPath,
  rebuild_plane,
} from '../../utils/powerPlaneGeometry';
import { EditSchematicDialog, EditSetupDialog, SchematicEditDraft, SpecificationsDialog } from './PcbDialogs';
import { PcbPartLibraryModal } from './PcbPartLibraryModal';
import {
  BoardOutlineDimensionModal,
  CustomTraceWidthModal,
  EditCreatePadModal,
  NetTieDialog,
  RuleCheckModal,
  TextEditorDialog,
  TraceActionDialog,
  ViaStyleDialog,
  ZoneNetDialog,
} from './PcbPadDialogs';
import { PcbCanvas3DView } from './PcbCanvas3DView';
import {
  CopperSpatialIndex,
  PcbRouterStateMachine,
  SnapCandidate,
  TargetLookupResult,
  closestPointOnSeg,
  isSameNetName,
  isSpecificNetName,
  route_segment,
} from '../../utils/pcbRouter';
import {
  PcbTraceRouterOverlay,
  PcbTraceRouterOverlayHandle,
} from './PcbTraceRouterOverlay';
import { resolveFootprintStyle } from '../../utils/packageLibrary';

type ActiveSection = 'schematic' | 'pcb' | '3d';
type DesignerTool =
  | 'select'
  | 'wire'
  | 'pin_wire'
  | 'trace'
  | 'vcc'
  | 'gnd'
  | 'net_tie'
  | 'via'
  | 'text'
  | 'dimension'
  | 'rect'
  | 'circle'
  | 'arc'
  | 'poly'
  | 'line'
  | 'place_custom_pad'
  | 'place_component';

interface PcbDesignerWorkspaceProps {
  project: PcbProject;
  libraryComponents: ElectronicComponent[];
  onChangeProject: (next: PcbProject) => void;
  onSaveProject: (proj: PcbProject) => void;
  onRequestNewProject: () => void;
  onRequestOpenProject: () => void;
  onRequestNewComponentInCompShare: () => void;
  onBackToLauncher: () => void;
  onExitToCompShare: () => void;
}

const GRID_SCALES_MM = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
const PENCIL_CURSOR_DARK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='%230f172a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z' fill='%23facc15'/%3E%3C/svg%3E") 2 16, default`;
const PENCIL_CURSOR_LIGHT = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='%23ffffff' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z' fill='%23facc15'/%3E%3C/svg%3E") 2 16, default`;
const VIA_STYLE_PRESETS = [
  { name: 'Standard (0.8 / 0.4mm)', outerMm: 0.8, drillMm: 0.4 },
  { name: 'Signal Fine (0.6 / 0.3mm)', outerMm: 0.6, drillMm: 0.3 },
  { name: 'Microvia (0.45 / 0.2mm)', outerMm: 0.45, drillMm: 0.2 },
  { name: 'Power Via (1.2 / 0.6mm)', outerMm: 1.2, drillMm: 0.6 },
  { name: 'Heavy Thermal (1.6 / 0.8mm)', outerMm: 1.6, drillMm: 0.8 },
  { name: 'Mounting Via (2.2 / 1.1mm)', outerMm: 2.2, drillMm: 1.1 },
];
const WORKSPACE_PAN_PAD = 420;

const PAD_BASE_DEFINITIONS: Array<{
  baseKind: PcbCustomPadPreset['baseKind'];
  title: string;
  mountType: 'tht' | 'smd';
  shape: PcbCustomPadPreset['shape'];
}> = [
  { baseKind: 'tht_rect', title: 'Through-hole square pad', mountType: 'tht', shape: 'rect' },
  { baseKind: 'tht_chamfer', title: 'Through-hole chamfered pad', mountType: 'tht', shape: 'chamfer_rect' },
  { baseKind: 'tht_round', title: 'Through-hole round pad', mountType: 'tht', shape: 'round' },
  { baseKind: 'tht_slot', title: 'Through-hole slot pad', mountType: 'tht', shape: 'slot' },
  { baseKind: 'smd_rect', title: 'SMT square pad', mountType: 'smd', shape: 'rect' },
  { baseKind: 'smd_chamfer', title: 'SMT chamfered pad', mountType: 'smd', shape: 'chamfer_rect' },
  { baseKind: 'smd_round', title: 'SMT round pad', mountType: 'smd', shape: 'round' },
];

// Hoisted pure geometry helpers (prevents TDZ runtime crashes in hooks/render)
function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { x: number; y: number; dist: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return { x: ax, y: ay, dist: Math.hypot(px - ax, py - ay) };
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return { x: cx, y: cy, dist: Math.hypot(px - cx, py - cy) };
}

function straightenPolyline(pts: Array<{ x: number; y: number }>, tol: number) {
  if (pts.length < 2) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    const cur = { ...pts[i] };
    if (i < pts.length - 1) {
      if (Math.abs(cur.x - prev.x) < tol) cur.x = prev.x;
      if (Math.abs(cur.y - prev.y) < tol) cur.y = prev.y;
    }
    if (Math.hypot(cur.x - prev.x, cur.y - prev.y) > 0.01) {
      out.push(cur);
    }
  }
  return out;
}

function buildStyledTracePoints(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  style: TraceCornerStyle
): Array<{ x: number; y: number }> {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  if (Math.abs(dx) < 0.05 || Math.abs(dy) < 0.05) return [p1, p2];
  if (style === 'ortho90') {
    return [p1, { x: p2.x, y: p1.y }, p2];
  }
  if (style === 'miter45') {
    const step = Math.min(Math.abs(dx), Math.abs(dy));
    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    return [p1, { x: p1.x + sx * step, y: p1.y + sy * step }, p2];
  }
  return [
    p1,
    { x: p1.x + dx * 0.35, y: p1.y + dy * 0.1 },
    { x: p1.x + dx * 0.75, y: p1.y + dy * 0.65 },
    p2,
  ];
}

function getPinOffsetsForComponent(comp: Pick<PcbPlacedComponent, 'pins'>) {
  const pins = comp.pins || [];
  const perLeft = pins.filter(p => p.side === 'left');
  const perRight = pins.filter(p => p.side === 'right');
  const perTop = pins.filter(p => p.side === 'top');
  const perBottom = pins.filter(p => p.side === 'bottom');
  const fallbackHalf = Math.ceil(pins.length / 2);
  const leftPins =
    perLeft.length + perRight.length + perTop.length + perBottom.length > 0
      ? perLeft
      : pins.slice(0, fallbackHalf);
  const rightPins =
    perLeft.length + perRight.length + perTop.length + perBottom.length > 0
      ? perRight
      : pins.slice(fallbackHalf);

  const topBotMargin = (perTop.length > 0 ? 32 : 0) + (perBottom.length > 0 ? 32 : 0);
  const maxSide = Math.max(leftPins.length, rightPins.length, 2);
  const boxW = Math.max(96, Math.max(perTop.length, perBottom.length) * 20 + 44);
  const boxH = Math.max(68 + topBotMargin, maxSide * 20 + 24 + topBotMargin);
  const topPad = perTop.length > 0 ? 28 : 0;
  const botPad = perBottom.length > 0 ? 28 : 0;
  const usableH = Math.max(36, boxH - topPad - botPad);

  const map = new Map<string, { dx: number; dy: number; side: string; label: string }>();
  leftPins.forEach((pin, idx) => {
    const y = -boxH / 2 + topPad + ((idx + 1) * usableH) / (leftPins.length + 1);
    map.set(String(pin.number), { dx: -boxW / 2 - 22, dy: y, side: 'left', label: pin.name });
  });
  rightPins.forEach((pin, idx) => {
    const y = -boxH / 2 + topPad + ((idx + 1) * usableH) / (rightPins.length + 1);
    map.set(String(pin.number), { dx: boxW / 2 + 22, dy: y, side: 'right', label: pin.name });
  });
  perTop.forEach((pin, idx) => {
    const x = -boxW / 2 + ((idx + 1) * boxW) / (perTop.length + 1);
    map.set(String(pin.number), { dx: x, dy: -boxH / 2 - 22, side: 'top', label: pin.name });
  });
  perBottom.forEach((pin, idx) => {
    const x = -boxW / 2 + ((idx + 1) * boxW) / (perBottom.length + 1);
    map.set(String(pin.number), { dx: x, dy: boxH / 2 + 22, side: 'bottom', label: pin.name });
  });

  return { boxW, boxH, leftPins, rightPins, perTop, perBottom, map };
}

export const PcbDesignerWorkspace: React.FC<PcbDesignerWorkspaceProps> = ({
  project,
  libraryComponents,
  onChangeProject,
  onSaveProject,
  onRequestNewProject,
  onRequestOpenProject,
  onRequestNewComponentInCompShare,
  onBackToLauncher,
  onExitToCompShare,
}) => {
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [textEditorState, setTextEditorState] = useState<{
    isOpen: boolean;
    scope: 'schematic' | 'pcb';
    targetGraphicId?: string;
    x: number;
    y: number;
  } | null>(null);
  const [activeSection, setActiveSection] = useState<ActiveSection>('schematic');
  const [activeTool, setActiveTool] = useState<DesignerTool>('select');
  const [activeLayer, setActiveLayer] = useState<PcbLayerId>('top');

  // Grid Controls
  const [gridMode, setGridMode] = useState<GridDisplayMode>('lines');
  const [gridScaleMm, setGridScaleMm] = useState<number>(1);

  // Rotation & Selection
  const [rotateStepStr, setRotateStepStr] = useState('90');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedPadId, setSelectedPadId] = useState<string | null>(null);
  const [selectedViaIds, setSelectedViaIds] = useState<string[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [selectedGraphicId, setSelectedGraphicId] = useState<string | null>(null);
  const [selectedPowerPortId, setSelectedPowerPortId] = useState<string | null>(null);
  const [clipboardComp, setClipboardComp] = useState<PcbPlacedComponent | null>(null);

  // Carried-on-cursor component (from Library or GND/VCC etc.) until left-click places or right-click releases
  const [carriedComponent, setCarriedComponent] = useState<ElectronicComponent | null>(null);

  // Keyboard Move mode ('M' or double-click drag)
  const [moveModeActive, setMoveModeActive] = useState(false);

  // Undo / Redo Stacks
  const [undoStack, setUndoStack] = useState<PcbProject[]>([]);
  const [redoStack, setRedoStack] = useState<PcbProject[]>([]);

  // Popovers & Modals
  const [openMenu, setOpenMenu] = useState<'file' | 'outputs' | 'traceSize' | 'traceStyle' | 'viaStyle' | 'zoneMenu' | 'gridSize' | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isSchematicEditOpen, setIsSchematicEditOpen] = useState(false);
  const [isSpecsOpen, setIsSpecsOpen] = useState(false);
  const [isLibModalOpen, setIsLibModalOpen] = useState(false);
  const [isRuleCheckOpen, setIsRuleCheckOpen] = useState(false);
  const [isCustomTraceModalOpen, setIsCustomTraceModalOpen] = useState(false);
  const [isViaStyleDialogOpen, setIsViaStyleDialogOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Box 5 Modes: PCB Border Outline Mode & Power Plane Zone Mode
  const [pcbBorderMode, setPcbBorderMode] = useState(false);
  const [zoneDrawTarget, setZoneDrawTarget] = useState<{
    layer: PcbLayerId | 'cutout';
    label: string;
  } | null>(null);
  const [pendingZoneRect, setPendingZoneRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    shapeKind: 'rect' | 'circle' | 'poly';
    points?: Array<{ x: number; y: number }>;
  } | null>(null);

  // Box 2 & 3 Pad List & Movable Pad Editor
  const [openPadBaseKind, setOpenPadBaseKind] = useState<PcbCustomPadPreset['baseKind'] | null>(null);
  const [pendingPadPreset, setPendingPadPreset] = useState<Omit<PcbCustomPadPreset, 'id'> | null>(null);
  const [padEditorState, setPadEditorState] = useState<{
    isOpen: boolean;
    targetPadId?: string;
    targetPresetId?: string;
    preset: PcbCustomPadPreset;
  } | null>(null);
  const [padPresetContextMenu, setPadPresetContextMenu] = useState<{
    x: number;
    y: number;
    preset: PcbCustomPadPreset;
  } | null>(null);
  const [sharedCloudSlots, setSharedCloudSlots] = useState<PcbCustomPadPreset[]>([]);

  // Subscribe to cross-user shared THT slot presets library in Firestore
  useEffect(() => {
    let unsub: (() => void) | undefined;
    try {
      unsub = subscribeSharedSlots(slots => {
        setSharedCloudSlots(slots);
        if (slots.length > 0) {
          const local = loadGlobalCustomPadPresets();
          const merged = new Map<string, PcbCustomPadPreset>();
          local.forEach(p => merged.set(p.id, p));
          slots.forEach(s => merged.set(s.id, s));
          saveGlobalCustomPadPresets(Array.from(merged.values()));
        }
      });
    } catch {
      // Offline / uninitialized fallback uses localStorage presets
    }
    return () => {
      if (unsub) unsub();
    };
  }, []);

  // Trace Click Action Dialog, Drag State & Board Outline Right-Click Dimension Modal
  const [traceActionMenu, setTraceActionMenu] = useState<{
    traceId: string;
    x: number;
    y: number;
  } | null>(null);
  const [movingTraceId, setMovingTraceId] = useState<string | null>(null);
  const [selectedTraceIds, setSelectedTraceIds] = useState<string[]>([]);
  const [delayLineTargetMm, setDelayLineTargetMm] = useState<number | null>(null);
  const [delayLineRefTraceId, setDelayLineRefTraceId] = useState<string | null>(null);
  const [pushModeActive, setPushModeActive] = useState(false);
  const [multiRouteActive, setMultiRouteActive] = useState(false);
  const [multiRouteOrigins, setMultiRouteOrigins] = useState<Array<{ x: number; y: number; netName: string }>>([]);
  const [traceHoverCursor, setTraceHoverCursor] = useState<string | null>(null);
  const [schematicContextMenu, setSchematicContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [isSchematicArchiveOpen, setIsSchematicArchiveOpen] = useState(false);
  const [schematicArchiveItems, setSchematicArchiveItems] = useState<SavedSchematicCircuit[]>([]);
  const [traceDragState, setTraceDragState] = useState<{
    traceId: string;
    startSvgX: number;
    startSvgY: number;
    origPoints: Array<{ x: number; y: number }>;
    pinStartFixed: boolean;
    pinEndFixed: boolean;
    segmentIndex?: number;
    cornerIndex?: number;
    isHorizSeg?: boolean;
  } | null>(null);
  const lastTraceClickRef = useRef<{
    time: number;
    x: number;
    y: number;
    committedTraceId?: string;
    netName?: string;
  } | null>(null);
  const lastPolyClickRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const shapePointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const [dimModalGraphicId, setDimModalGraphicId] = useState<string | null>(null);
  const [netTieEditId, setNetTieEditId] = useState<string | null>(null);
  const [compContextMenu, setCompContextMenu] = useState<{
    instanceId: string;
    x: number;
    y: number;
  } | null>(null);

  // Viewport Zoom & Scroll Containers
  const [schZoom, setSchZoom] = useState(1);
  const [pcbZoom, setPcbZoom] = useState(1);
  const schZoomRef = useRef(schZoom);
  schZoomRef.current = schZoom;
  const pcbZoomRef = useRef(pcbZoom);
  pcbZoomRef.current = pcbZoom;
  const [zoom3dTrigger, setZoom3dTrigger] = useState<{ seq: number; mode: 'in' | 'out' | 'fit' }>({
    seq: 0,
    mode: 'fit',
  });
  const workspaceRootRef = useRef<HTMLDivElement | null>(null);
  const schScrollRef = useRef<HTMLDivElement | null>(null);
  const pcbScrollRef = useRef<HTMLDivElement | null>(null);
  const schSvgRef = useRef<SVGSVGElement | null>(null);
  const pcbSvgRef = useRef<SVGSVGElement | null>(null);
  const routerOverlayRef = useRef<PcbTraceRouterOverlayHandle | null>(null);
  const routerStateMachineRef = useRef<PcbRouterStateMachine>(new PcbRouterStateMachine());
  const mouseSvgRafRef = useRef<number | null>(null);
  const pendingMouseSvgRef = useRef<{ x: number; y: number } | null>(null);
  const pendingZoomAnchorRef = useRef<{
    scope: 'schematic' | 'pcb';
    container: HTMLDivElement;
    svg: SVGSVGElement;
    vpX: number;
    vpY: number;
    svgPxX: number;
    svgPxY: number;
    ratio: number;
  } | null>(null);

  // Interactive Pointer State (Drag, Label Drag, PowerPort Drag, Pad Drag, Graphic Drag/Resize, Shift-Pan, Marquee Selection, Drawing)
  const [dragMoveState, setDragMoveState] = useState<{
    scope: 'schematic' | 'pcb';
    startSvgX: number;
    startSvgY: number;
    dx: number;
    dy: number;
    origPositions: Array<{ id: string; x: number; y: number; rot?: number }>;
  } | null>(null);
  const dragMoveRef = useRef<typeof dragMoveState>(null);
  dragMoveRef.current = dragMoveState;
  const compGroupRefs = useRef<Map<string, SVGGElement>>(new Map());
  const customPadRefs = useRef<Map<string, SVGGElement>>(new Map());
  const viaGroupRefs = useRef<Map<string, SVGGElement>>(new Map());
  const [labelDragState, setLabelDragState] = useState<{
    instanceId: string;
    field: 'schRef' | 'schVal' | 'pcbRef' | 'pcbVal';
    startSvgX: number;
    startSvgY: number;
    origDx: number;
    origDy: number;
    rotationDeg: number;
  } | null>(null);
  const [powerPortDragState, setPowerPortDragState] = useState<{
    portId: string;
    startSvgX: number;
    startSvgY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const [padDragState, setPadDragState] = useState<{
    padId: string;
    startSvgX: number;
    startSvgY: number;
    origX: number;
    origY: number;
    dx?: number;
    dy?: number;
  } | null>(null);
  const padDragRef = useRef<typeof padDragState>(null);
  padDragRef.current = padDragState;
  const [viaDragState, setViaDragState] = useState<{
    startSvgX: number;
    startSvgY: number;
    origVias: Array<{ id: string; x: number; y: number }>;
    dx?: number;
    dy?: number;
  } | null>(null);
  const viaDragRef = useRef<typeof viaDragState>(null);
  viaDragRef.current = viaDragState;
  const [wireDragState, setWireDragState] = useState<{
    wireId: string;
    startSvgX: number;
    startSvgY: number;
    origPoints: Array<{ x: number; y: number }>;
  } | null>(null);
  const [graphicDragState, setGraphicDragState] = useState<{
    graphicId: string;
    mode:
      | 'move'
      | 'p1'
      | 'p2'
      | 'poly_pt'
      | 'arc_start'
      | 'arc_end'
      | 'edge_l'
      | 'edge_r'
      | 'edge_t'
      | 'edge_b'
      | 'corner_tl'
      | 'corner_tr'
      | 'corner_bl'
      | 'corner_br'
      | 'circle_r';
    pointIndex?: number;
    startSvgX: number;
    startSvgY: number;
    origX1: number;
    origY1: number;
    origX2: number;
    origY2: number;
    origPoints?: Array<{ x: number; y: number }>;
    origArcCx?: number;
    origArcCy?: number;
    origArcRadius?: number;
    origArcStartAngle?: number;
    origArcEndAngle?: number;
    origArcClockwise?: boolean;
  } | null>(null);
  const [panState, setPanState] = useState<{
    scope: 'schematic' | 'pcb';
    startClientX: number;
    startClientY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const [marqueeState, setMarqueeState] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [wirePoints, setWirePoints] = useState<Array<{ x: number; y: number }>>([]);
  const [wireStartPin, setWireStartPin] = useState<{
    instanceId?: string;
    pin?: string | number;
    netName: string;
  } | null>(null);
  const [tracePoints, setTracePoints] = useState<Array<{ x: number; y: number }>>([]);
  const [activeTraceNet, setActiveTraceNet] = useState<string | null>(null);
  const [shapeDraft, setShapeDraft] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    pts?: Array<{ x: number; y: number }>;
    arcIndices?: number[];
    arcStep?: 'radius' | 'sweep';
    arcCx?: number;
    arcCy?: number;
    arcRadius?: number;
    arcStartAngle?: number;
    arcEndAngle?: number;
    arcClockwise?: boolean;
  } | null>(null);
  const [mouseSvgPos, setMouseSvgPos] = useState<{ x: number; y: number } | null>(null);

  const pickTool = (tool: DesignerTool) => {
    if (tool === 'select') {
      // Only clicking Normal/Select releases sticky modes (PCB border, power plane, routing, wiring, via)
      setPcbBorderMode(false);
      setZoneDrawTarget(null);
      setCarriedComponent(null);
      setPendingPadPreset(null);
      setTracePoints([]);
      setActiveTraceNet(null);
      setWirePoints([]);
      setWireStartPin(null);
      routerStateMachineRef.current.resetToIdle();
      routerOverlayRef.current?.pushSnapshot(null);
      lastTraceClickRef.current = null;
      setShapeDraft(null);
      lastPolyClickRef.current = null;
      setActiveTool('select');
      return;
    }
    if (tool !== 'place_component') setCarriedComponent(null);
    if (tool !== 'place_custom_pad') setPendingPadPreset(null);
    if (tool !== 'trace') {
      lastTraceClickRef.current = null;
    } else {
      // Never leave components selected when entering routing mode
      setSelectedIds([]);
      setSelectedPadId(null);
      setSelectedViaIds([]);
      setSelectedZoneId(null);
      setSelectedTraceId(null);
      setSelectedGraphicId(null);
    }
    if (tool === 'via' && project.setup.boardMode === 'flexible' && project.setup.layerCount === 1) {
      flashBanner('Vias are disabled on 1-layer Flexible PCB');
      return;
    }
    setShapeDraft(null);
    lastPolyClickRef.current = null;
    setActiveTool(tool);
  };

  const buildPolySvgPathD = (
    pts: Array<{ x: number; y: number }>,
    arcIndices?: number[],
    isClosed?: boolean
  ): string => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    const arcSet = new Set(arcIndices || []);
    const n = pts.length;
    const trimRatio = 0.36;
    const parts: string[] = [];

    for (let i = 0; i < n; i++) {
      const cur = pts[i];
      const hasPrev = i > 0 || isClosed;
      const hasNext = i < n - 1 || isClosed;
      if (hasPrev && hasNext && arcSet.has(i)) {
        const prev = pts[(i - 1 + n) % n];
        const next = pts[(i + 1) % n];
        const v1x = prev.x - cur.x;
        const v1y = prev.y - cur.y;
        const v2x = next.x - cur.x;
        const v2y = next.y - cur.y;
        const l1 = Math.hypot(v1x, v1y);
        const l2 = Math.hypot(v2x, v2y);
        const t = Math.min(l1, l2) * trimRatio;
        if (l1 > 1e-4 && l2 > 1e-4 && t > 1e-4) {
          const sx = cur.x + (v1x / l1) * t;
          const sy = cur.y + (v1y / l1) * t;
          const ex = cur.x + (v2x / l2) * t;
          const ey = cur.y + (v2y / l2) * t;
          if (i === 0) {
            parts.push(`M ${sx} ${sy}`);
          } else {
            parts.push(`L ${sx} ${sy}`);
          }
          parts.push(`Q ${cur.x} ${cur.y} ${ex} ${ey}`);
          continue;
        }
      }
      if (i === 0) {
        parts.push(`M ${cur.x} ${cur.y}`);
      } else {
        parts.push(`L ${cur.x} ${cur.y}`);
      }
    }
    if (isClosed) {
      parts.push('Z');
    }
    return parts.join(' ');
  };

  const applySingleLayerJumpers = (
    setup: PcbSetupConfig,
    traces: PcbProject['traces'],
    vias: PcbProject['vias']
  ): { traces: PcbProject['traces']; vias: PcbProject['vias'] } => {
    if (setup.boardMode !== 'single_layer') {
      const restoredTraces = traces.map(tr => {
        if (!tr.isJumperWire && !tr.jumperRef) return tr;
        const { isJumperWire: _jw, jumperRef: _jr, ...clean } = tr;
        return clean;
      });
      const restoredVias = vias.filter(v => v.styleName !== 'Jumper Via');
      return { traces: restoredTraces, vias: restoredVias };
    }
    let nextVias = [...vias];
    let jIdx = 1;
    // Preserve highest existing J# number
    for (const tr of traces) {
      if (tr.jumperRef) {
        const m = /^J(\d+)$/i.exec(tr.jumperRef);
        if (m) jIdx = Math.max(jIdx, Number(m[1]) + 1);
      }
    }
    const ensureViaAt = (pt: { x: number; y: number }, netName: string) => {
      const exists = nextVias.some(v => Math.hypot(v.x - pt.x, v.y - pt.y) < 0.35);
      if (!exists) {
        nextVias.push({
          id: `via_jmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          x: pt.x,
          y: pt.y,
          drillMm: setup.viaDrillMm || 0.4,
          outerMm: Number(((setup.viaDrillMm || 0.4) * 2.1).toFixed(2)),
          netName,
          styleName: 'Jumper Via',
        });
      }
    };
    const nextTraces = traces.map(tr => {
      if (tr.layer === 'top' && tr.points.length >= 2) {
        const ref = tr.jumperRef || `J${jIdx++}`;
        ensureViaAt(tr.points[0], tr.netName);
        ensureViaAt(tr.points[tr.points.length - 1], tr.netName);
        return { ...tr, isJumperWire: true, jumperRef: ref };
      }
      return tr;
    });
    return { traces: nextTraces, vias: nextVias };
  };

  const flashBanner = (msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => setStatusBanner(prev => (prev === msg ? null : prev)), 2600);
  };

  // Fast reactive 3mm stitch-via reconciliation (runs only when stitch vias or stitch-enabled zones exist)
  const STITCH_CLEARANCE_MM = 3.0;
  const generateZoneStitchVias = (
    proj: PcbProject,
    zone: PcbZone,
    outers: Point2D[][],
    cutouts: Point2D[][],
    nonStitchVias: PcbProject['vias']
  ): PcbProject['vias'] => {
    if (!zone.applyStitches || zone.isCutout) return [];
    const pitch = Math.max(0.8, zone.stitchPitchMm || 3);
    const viaDrill = proj.setup.viaDrillMm || 0.4;
    const viaOuter = Number((viaDrill * 2).toFixed(2));
    const viaRadius = viaOuter * 0.5;
    const edgeMinClear = STITCH_CLEARANCE_MM + viaRadius;
    const zoneBoundary = getZoneBoundaryPoints(zone);
    if (zoneBoundary.length < 3) return [];
    const copperLayerIds = proj.setup.layers
      .filter(l => l.id === 'top' || l.id === 'bottom' || l.id.startsWith('inner'))
      .map(l => l.id);

    const minDistToPolyEdge = (px: number, py: number, poly: Point2D[]): number => {
      let best = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const d = closestPointOnSeg({ x: px, y: py }, a, b).dist;
        if (d < best) best = d;
      }
      return best;
    };

    const padCircles: Array<{ x: number; y: number; r: number }> = [];
    for (const c of proj.components) {
      const rad = ((c.pcbRotation || 0) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      for (const p of c.pads || []) {
        padCircles.push({
          x: c.pcbX + p.x * cos - p.y * sin,
          y: c.pcbY + p.x * sin + p.y * cos,
          r: Math.hypot(p.width * 0.5, p.height * 0.5),
        });
      }
    }
    for (const cp of proj.customPads) {
      padCircles.push({
        x: cp.x,
        y: cp.y,
        r: Math.hypot(cp.width * 0.5, cp.height * 0.5),
      });
    }

    const added: PcbProject['vias'] = [];
    let rowIdx = 0;
    for (let y = zone.y + pitch * 0.5; y < zone.y + zone.height - edgeMinClear; y += pitch) {
      const xOffset = zone.stitchStyle === 'staggered' && rowIdx % 2 === 1 ? pitch * 0.5 : 0;
      for (let x = zone.x + pitch * 0.5 + xOffset; x < zone.x + zone.width - edgeMinClear; x += pitch) {
        const rx = Number(x.toFixed(2));
        const ry = Number(y.toFixed(2));
        if (!pointInPolygon(rx, ry, zoneBoundary)) continue;
        if (!outers.some(poly => pointInPolygon(rx, ry, poly))) continue;
        if (cutouts.some(hole => pointInPolygon(rx, ry, hole))) continue;
        if (outers.some(poly => minDistToPolyEdge(rx, ry, poly) < edgeMinClear)) continue;
        if (cutouts.some(hole => minDistToPolyEdge(rx, ry, hole) < edgeMinClear)) continue;

        let blocked = false;
        for (const pc of padCircles) {
          if (Math.hypot(pc.x - rx, pc.y - ry) < pc.r + viaRadius + STITCH_CLEARANCE_MM) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        for (const v of nonStitchVias) {
          if (Math.hypot(v.x - rx, v.y - ry) < viaRadius + v.outerMm * 0.5 + STITCH_CLEARANCE_MM) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        for (const tr of proj.traces) {
          const req = viaRadius + Math.max(0.1, (tr.widthMm || 0.25) * 0.5) + STITCH_CLEARANCE_MM;
          for (let i = 0; i < tr.points.length - 1; i++) {
            if (closestPointOnSeg({ x: rx, y: ry }, tr.points[i], tr.points[i + 1]).dist < req) {
              blocked = true;
              break;
            }
          }
          if (blocked) break;
        }
        if (blocked) continue;

        added.push({
          id: `via_stitch_${zone.id}_${added.length}`,
          zoneId: zone.id,
          x: rx,
          y: ry,
          drillMm: viaDrill,
          outerMm: viaOuter,
          netName: zone.netName,
          styleName: 'Stitch Via',
          layers: copperLayerIds,
          startLayer: copperLayerIds[0] || 'top',
          endLayer: copperLayerIds[copperLayerIds.length - 1] || 'bottom',
        });
        if (added.length >= 220) break;
      }
      if (added.length >= 220) break;
      rowIdx++;
    }
    return added;
  };

  const reconcileStitchVias = (next: PcbProject): PcbProject => {
    const hasStitchZones = next.zones.some(z => z.applyStitches && !z.isCutout);
    const hasStitchVias = next.vias.some(
      v => v.styleName === 'Stitch Via' || v.id.startsWith('via_stitch_')
    );
    if (!hasStitchZones && !hasStitchVias) return next;
    if (
      next.components === project.components &&
      next.traces === project.traces &&
      next.customPads === project.customPads &&
      next.zones === project.zones &&
      next.graphics === project.graphics &&
      next.setup.boardWidthMm === project.setup.boardWidthMm &&
      next.setup.boardHeightMm === project.setup.boardHeightMm &&
      next.setup.viaDrillMm === project.setup.viaDrillMm &&
      next.vias === project.vias
    ) {
      return next;
    }

    const outlineGfx = next.graphics.filter(g => g.scope === 'pcb' && g.isBoardOutline);
    const analysis = analyzePcbOutlines(outlineGfx);
    const outers =
      analysis.outerContours.length > 0
        ? analysis.outerContours
        : [makeRectPoly(0, 0, next.setup.boardWidthMm, next.setup.boardHeightMm)];
    const cutouts = analysis.cutoutHoles;
    const nonStitchVias = next.vias.filter(
      v => v.styleName !== 'Stitch Via' && !v.id.startsWith('via_stitch_')
    );
    const stitchOut: PcbProject['vias'] = [];
    for (const z of next.zones) {
      if (z.applyStitches && !z.isCutout) {
        stitchOut.push(...generateZoneStitchVias(next, z, outers, cutouts, nonStitchVias));
      }
    }
    return { ...next, vias: [...nonStitchVias, ...stitchOut] };
  };

  const commitProject = (next: PcbProject) => {
    const reconciled = reconcileStitchVias(next);
    setUndoStack(prev => [...prev.slice(-24), project]);
    setRedoStack([]);
    onChangeProject({ ...reconciled, updatedAt: Date.now() });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack(s => s.slice(0, -1));
    setRedoStack(r => [...r, project]);
    onChangeProject(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack(s => s.slice(0, -1));
    setUndoStack(u => [...u, project]);
    onChangeProject(next);
  };

  const isDraggingAny = Boolean(
    dragMoveState ||
      labelDragState ||
      padDragState ||
      viaDragState ||
      traceDragState ||
      wireDragState ||
      graphicDragState ||
      powerPortDragState ||
      panState ||
      marqueeState
  );
  const lastCheckResultsRef = useRef<ReturnType<typeof runPcbOrSchematicChecks> | null>(null);
  const lastRatsnestRef = useRef<ReturnType<typeof computeBoardRatsnest>>([]);
  const lastSpatialIndexRef = useRef<CopperSpatialIndex | null>(null);
  const lastSnapCandidatesRef = useRef<SnapCandidate[]>([]);
  const lastZonePathsRef = useRef<Map<string, string>>(new Map());

  // Real ERC / DRC check summary (Box 1) — paused during live drag for 60fps responsiveness
  const checkResults = useMemo(() => {
    if (isDraggingAny && lastCheckResultsRef.current) {
      return lastCheckResultsRef.current;
    }
    const next = runPcbOrSchematicChecks(
      project,
      activeSection === 'pcb' ? 'pcb' : 'schematic'
    );
    lastCheckResultsRef.current = next;
    return next;
  }, [project, activeSection, isDraggingAny]);

  const ratsnestLinks = useMemo(() => {
    if (isDraggingAny && lastRatsnestRef.current.length > 0) {
      return lastRatsnestRef.current;
    }
    const next = computeBoardRatsnest(project);
    lastRatsnestRef.current = next;
    return next;
  }, [project, isDraggingAny]);
  const schPages = useMemo(
    () =>
      project.schematicPages && project.schematicPages.length > 0
        ? project.schematicPages
        : [{ id: 'sch_page_1', name: 'Page 1', pageSize: project.schematicPageSize || ('A4' as SchematicPageSize) }],
    [project.schematicPages, project.schematicPageSize]
  );
  const activeSchPageId = project.activeSchematicPageId || schPages[0].id;
  const activeSchPage = schPages.find(p => p.id === activeSchPageId) || schPages[0];
  const defaultSchPageId = schPages[0].id;
  const activeSchPageSize: SchematicPageSize =
    activeSchPage?.pageSize || project.schematicPageSize || 'A4';
  const schSheetDims = SCHEMATIC_PAGE_DIMENSIONS[activeSchPageSize] || SCHEMATIC_PAGE_DIMENSIONS.A4;

  const activeSchComponents = useMemo(
    () => project.components.filter(c => (c.schematicPageId || defaultSchPageId) === activeSchPageId),
    [project.components, defaultSchPageId, activeSchPageId]
  );
  const activeSchWires = useMemo(
    () => project.wires.filter(w => (w.schematicPageId || defaultSchPageId) === activeSchPageId),
    [project.wires, defaultSchPageId, activeSchPageId]
  );
  const activeSchPowerPorts = useMemo(
    () => project.powerPorts.filter(p => (p.schematicPageId || defaultSchPageId) === activeSchPageId),
    [project.powerPorts, defaultSchPageId, activeSchPageId]
  );
  const activeSchGraphics = useMemo(
    () =>
      project.graphics.filter(
        g => g.scope === 'schematic' && (g.schematicPageId || defaultSchPageId) === activeSchPageId
      ),
    [project.graphics, defaultSchPageId, activeSchPageId]
  );

  const pcbBoards = useMemo(
    () =>
      project.pcbBoards && project.pcbBoards.length > 0
        ? project.pcbBoards
        : [
            {
              id: 'pcb_board_1',
              name: 'Main PCB',
              setup: project.setup,
              traces: project.traces,
              vias: project.vias,
              zones: project.zones,
              customPads: project.customPads,
              graphics: project.graphics.filter(g => g.scope === 'pcb'),
              placements: {},
            },
          ],
    [project.pcbBoards, project.setup, project.traces, project.vias, project.zones, project.customPads, project.graphics]
  );
  const activePcbBoardId = project.activePcbBoardId || pcbBoards[0].id;

  const clearTransientSelections = () => {
    setSelectedIds([]);
    setSelectedPadId(null);
    setSelectedViaIds([]);
    setSelectedZoneId(null);
    setSelectedTraceId(null);
    setSelectedWireId(null);
    setSelectedGraphicId(null);
    setSelectedPowerPortId(null);
    setWireDragState(null);
    setWirePoints([]);
    setWireStartPin(null);
    setTracePoints([]);
    setActiveTraceNet(null);
    setShapeDraft(null);
    setMovingTraceId(null);
    setTraceActionMenu(null);
    routerStateMachineRef.current.resetToIdle();
    routerOverlayRef.current?.pushSnapshot(null);
  };

  const handleSwitchSchematicPage = (targetPageId: string) => {
    if (targetPageId === activeSchPageId) return;
    const nextPage = schPages.find(p => p.id === targetPageId);
    if (!nextPage) return;
    clearTransientSelections();
    commitProject({
      ...project,
      activeSchematicPageId: targetPageId,
      schematicPageSize: nextPage.pageSize || project.schematicPageSize || 'A4',
    });
    flashBanner(`Switched to ${nextPage.name} (${nextPage.pageSize})`);
  };

  const handleStepSchematicPage = (dir: -1 | 1) => {
    if (schPages.length < 2) return;
    const idx = Math.max(0, schPages.findIndex(p => p.id === activeSchPageId));
    const nextIdx = (idx + dir + schPages.length) % schPages.length;
    handleSwitchSchematicPage(schPages[nextIdx].id);
  };

  const handleSwitchPcbBoard = (targetBoardId: string) => {
    if (targetBoardId === activePcbBoardId) return;
    clearTransientSelections();
    const updated = switchPcbBoardInProject(project, targetBoardId);
    commitProject(updated);
    const nextBoard = (updated.pcbBoards || []).find(b => b.id === targetBoardId);
    if (nextBoard) flashBanner(`Switched to ${nextBoard.name}`);
  };

  const handleStepPcbBoard = (dir: -1 | 1) => {
    if (pcbBoards.length < 2) return;
    const idx = Math.max(0, pcbBoards.findIndex(b => b.id === activePcbBoardId));
    const nextIdx = (idx + dir + pcbBoards.length) % pcbBoards.length;
    handleSwitchPcbBoard(pcbBoards[nextIdx].id);
  };

  const wireJunctions = useMemo(
    () => computeSchematicWireJunctions(activeSchWires),
    [activeSchWires]
  );

  // Snap coordinate to chosen grid scale (respecting 0.05mm fine grid)
  const snapSch = (v: number) => {
    if (gridMode === 'off') return v;
    const step = Math.max(0.5, gridScaleMm * 10);
    return Math.round(v / step) * step;
  };
  const snapPcb = (v: number) => {
    if (gridMode === 'off') return Number(v.toFixed(3));
    return Number((Math.round(v / gridScaleMm) * gridScaleMm).toFixed(3));
  };

  // AI angle straightener: gently snaps near-horizontal, vertical, or 45-deg segments during line/poly drawing
  const straightenPoint = (
    origin: { x: number; y: number },
    raw: { x: number; y: number },
    tolDeg = 4.5
  ): { x: number; y: number } => {
    const dx = raw.x - origin.x;
    const dy = raw.y - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.05) return raw;
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const nearest45 = Math.round(deg / 45) * 45;
    if (Math.abs(deg - nearest45) <= tolDeg) {
      const rad = (nearest45 * Math.PI) / 180;
      return {
        x: Number((origin.x + Math.cos(rad) * dist).toFixed(3)),
        y: Number((origin.y + Math.sin(rad) * dist).toFixed(3)),
      };
    }
    return raw;
  };

  // Zoom-aware endpoint snap for closing loops on open line / arc / polyline segments
  const snapGraphicEndpoint = (
    rawX: number,
    rawY: number,
    scope: 'schematic' | 'pcb',
    draftPts?: Point2D[]
  ): { x: number; y: number } | null => {
    const tol =
      scope === 'pcb'
        ? Math.min(1.6, 1.4 / Math.max(0.4, pcbZoom))
        : Math.min(14, 10 / Math.max(0.4, schZoom));
    let best: { x: number; y: number } | null = null;
    let bestD = tol;

    if (draftPts && draftPts.length >= 2) {
      const first = draftPts[0];
      const d = Math.hypot(first.x - rawX, first.y - rawY);
      if (d < bestD) {
        bestD = d;
        best = { x: first.x, y: first.y };
      }
    }

    project.graphics
      .filter(
        g =>
          g.scope === scope &&
          (scope === 'schematic'
            ? (g.schematicPageId || defaultSchPageId) === activeSchPageId
            : Boolean(g.isBoardOutline) === pcbBorderMode) &&
          (g.kind === 'line' || g.kind === 'arc' || g.kind === 'poly')
      )
      .forEach(g => {
        const candidates: Point2D[] =
          g.kind === 'poly' && g.points && g.points.length >= 2
            ? [g.points[0], g.points[g.points.length - 1]]
            : [
                { x: g.x1, y: g.y1 },
                { x: g.x2, y: g.y2 },
              ];
        candidates.forEach(c => {
          const d = Math.hypot(c.x - rawX, c.y - rawY);
          if (d < bestD) {
            bestD = d;
            best = { x: c.x, y: c.y };
          }
        });
      });

    return best;
  };

  const getConstructPoint = (
    rawPt: { x: number; y: number },
    scope: 'schematic' | 'pcb',
    origin?: { x: number; y: number },
    draftPts?: Point2D[]
  ): { x: number; y: number } => {
    const ep = snapGraphicEndpoint(rawPt.x, rawPt.y, scope, draftPts);
    if (ep) return ep;
    const base =
      scope === 'schematic'
        ? { x: snapSch(rawPt.x), y: snapSch(rawPt.y) }
        : { x: snapPcb(rawPt.x), y: snapPcb(rawPt.y) };
    if (origin) {
      return straightenPoint(origin, base);
    }
    return base;
  };

  // Locate nearest Schematic pin, power port, OR mid-wire segment for hover indicator & T-junction snap
  const findNearestSchematicTarget = (
    sx: number,
    sy: number,
    maxDist = 11
  ): {
    x: number;
    y: number;
    kind: 'pin' | 'port' | 'wire';
    netName: string;
    instanceId?: string;
    pin?: string | number;
    label: string;
  } | null => {
    let best: {
      x: number;
      y: number;
      kind: 'pin' | 'port' | 'wire';
      netName: string;
      instanceId?: string;
      pin?: string | number;
      label: string;
    } | null = null;
    let bestD = maxDist;

    for (const comp of activeSchComponents) {
      const { map } = getPinOffsetsForComponent(comp);
      for (const pin of comp.pins || []) {
        const info = map.get(String(pin.number));
        if (!info) continue;
        const rot = rotateOffset(info.dx, info.dy, comp.schRotation);
        const ax = comp.schX + rot.x;
        const ay = comp.schY + rot.y;
        const d = Math.hypot(ax - sx, ay - sy);
        if (d <= bestD) {
          bestD = d;
          best = {
            x: ax,
            y: ay,
            kind: 'pin',
            netName: pin.name || `NET_${comp.designator}_${pin.number}`,
            instanceId: comp.instanceId,
            pin: pin.number,
            label: `${comp.designator}.${pin.number}`,
          };
        }
      }
    }

    for (const port of activeSchPowerPorts) {
      const pinOff = port.kind === 'PIN' ? rotateOffset(-14, 0, port.rotation || 0) : { x: 0, y: 0 };
      const px = port.x + pinOff.x;
      const py = port.y + pinOff.y;
      const d = Math.hypot(px - sx, py - sy);
      if (d <= bestD) {
        bestD = d;
        best = {
          x: px,
          y: py,
          kind: 'port',
          netName: port.label || port.kind,
          label: port.label || port.kind,
        };
      }
    }

    // Also allow joining in the middle (or any point) of an existing wire
    for (const wire of activeSchWires) {
      for (let i = 0; i < wire.points.length - 1; i++) {
        const proj = closestPointOnSegment(
          sx,
          sy,
          wire.points[i].x,
          wire.points[i].y,
          wire.points[i + 1].x,
          wire.points[i + 1].y
        );
        if (proj.dist <= bestD * 0.75) {
          bestD = proj.dist;
          best = {
            x: proj.x,
            y: proj.y,
            kind: 'wire',
            netName: wire.netName,
            instanceId: wire.toInstanceId || wire.fromInstanceId,
            pin: wire.toPin || wire.fromPin,
            label: `${wire.netName} wire`,
          };
        }
      }
    }

    return best;
  };

  // Locate nearest pad, custom pad, via, OR existing trace segment (T-junction) for PCB routing (layer & net guarded)
  const findNearestPadSnap = (
    xMm: number,
    yMm: number,
    maxDistMm = 1.45,
    includeExistingTraces = false,
    layerFilter?: PcbLayerId,
    netFilter?: string | null
  ): {
    x: number;
    y: number;
    kind: 'pad' | 'via' | 'trace';
    netName: string;
    label: string;
  } | null => {
    let best: {
      x: number;
      y: number;
      kind: 'pad' | 'via' | 'trace';
      netName: string;
      label: string;
    } | null = null;
    let bestD = maxDistMm;
    const requireSpecificNet = isSpecificNetName(netFilter);

    for (const comp of project.components) {
      for (const pad of comp.pads || []) {
        if (layerFilter && pad.type !== 'tht' && comp.pcbLayer !== layerFilter) continue;
        const rot = rotateOffset(pad.x, pad.y, comp.pcbRotation);
        const ax = comp.pcbX + rot.x;
        const ay = comp.pcbY + rot.y;
        const d = Math.hypot(ax - xMm, ay - yMm);
        if (d <= bestD) {
          const matchingWire = project.wires.find(
            w =>
              (w.fromInstanceId === comp.instanceId && String(w.fromPin) === String(pad.number)) ||
              (w.toInstanceId === comp.instanceId && String(w.toPin) === String(pad.number))
          );
          const matchingPin = (comp.pins || []).find(p => String(p.number) === String(pad.number));
          const candNet =
            matchingWire?.netName || matchingPin?.name || `${comp.designator}.${pad.number}`;
          if (requireSpecificNet && !isSameNetName(netFilter, candNet)) continue;
          bestD = d;
          best = {
            x: ax,
            y: ay,
            kind: 'pad',
            netName: candNet,
            label: `${comp.designator}.${pad.number}`,
          };
        }
      }
    }

    for (const cp of project.customPads) {
      if (layerFilter && cp.mountType !== 'tht' && cp.layer !== layerFilter) continue;
      const d = Math.hypot(cp.x - xMm, cp.y - yMm);
      if (d <= bestD) {
        const candNet = cp.label || 'NET';
        if (requireSpecificNet && !isSameNetName(netFilter, candNet)) continue;
        bestD = d;
        best = {
          x: cp.x,
          y: cp.y,
          kind: 'pad',
          netName: candNet,
          label: cp.label || 'PAD',
        };
      }
    }

    for (const v of project.vias) {
      const d = Math.hypot(v.x - xMm, v.y - yMm);
      if (d <= bestD) {
        let vNet = v.netName || 'VIA';
        if (vNet === 'VIA') {
          const touchTr = project.traces.find(tr =>
            tr.points.some(tp => Math.hypot(tp.x - v.x, tp.y - v.y) <= Math.max(0.25, v.outerMm * 0.55))
          );
          if (touchTr?.netName) vNet = touchTr.netName;
        }
        if (
          requireSpecificNet &&
          isSpecificNetName(vNet) &&
          netFilter !== 'VIA' &&
          !isSameNetName(netFilter, vNet)
        ) {
          continue;
        }
        bestD = d;
        best = { x: v.x, y: v.y, kind: 'via', netName: vNet, label: 'VIA' };
      }
    }

    if (includeExistingTraces) {
      for (const tr of project.traces) {
        if (layerFilter && tr.layer !== layerFilter) continue;
        const candNet = tr.netName || 'NET';
        if (requireSpecificNet && !isSameNetName(netFilter, candNet)) continue;
        for (let i = 0; i < tr.points.length - 1; i++) {
          const proj = closestPointOnSegment(
            xMm,
            yMm,
            tr.points[i].x,
            tr.points[i].y,
            tr.points[i + 1].x,
            tr.points[i + 1].y
          );
          if (proj.dist <= Math.min(bestD, 0.95)) {
            bestD = proj.dist;
            best = {
              x: Number(proj.x.toFixed(3)),
              y: Number(proj.y.toFixed(3)),
              kind: 'trace',
              netName: candNet,
              label: `${candNet} trace`,
            };
          }
        }
      }
    }

    return best;
  };

  // Check if a trace endpoint touches a component pin pad, custom pad, or via so it remains fixed during drag
  const isPointAnchoredToPin = (pt: { x: number; y: number }): boolean => {
    const tol = 1.25;
    for (const comp of project.components) {
      for (const pad of comp.pads || []) {
        const rot = rotateOffset(pad.x, pad.y, comp.pcbRotation);
        const ax = comp.pcbX + rot.x;
        const ay = comp.pcbY + rot.y;
        const padTol = Math.max(tol, Math.max(pad.width, pad.height) * 0.65);
        if (Math.hypot(ax - pt.x, ay - pt.y) <= padTol) {
          return true;
        }
      }
    }
    for (const cp of project.customPads) {
      if (Math.hypot(cp.x - pt.x, cp.y - pt.y) <= Math.max(tol, Math.max(cp.width, cp.height) * 0.65)) {
        return true;
      }
    }
    for (const v of project.vias) {
      if (Math.hypot(v.x - pt.x, v.y - pt.y) <= Math.max(tol, v.outerMm * 0.65)) {
        return true;
      }
    }
    return false;
  };

  // Prebuilt Hierarchical R-Tree Copper Spatial Index (paused during live drag; rebuilds on commit/drop)
  const copperSpatialIndex = useMemo(() => {
    if (isDraggingAny && lastSpatialIndexRef.current) {
      return lastSpatialIndexRef.current;
    }
    const next = CopperSpatialIndex.fromProject(project);
    lastSpatialIndexRef.current = next;
    return next;
  }, [
    project.components,
    project.customPads,
    project.vias,
    project.traces,
    project.wires,
    project.setup.viaDrillMm,
    isDraggingAny,
  ]);

  // Precomputed Pad/Via/Trace Snap Candidates with O(1) wire/pin lookup maps (paused during live drag for 60fps speed)
  const pcbSnapCandidates: SnapCandidate[] = useMemo(() => {
    if (isDraggingAny && lastSnapCandidatesRef.current.length > 0) {
      return lastSnapCandidatesRef.current;
    }
    const wireNetByPin = new Map<string, string>();
    for (const w of project.wires) {
      if (w.fromInstanceId && w.fromPin !== undefined) {
        wireNetByPin.set(`${w.fromInstanceId}:${w.fromPin}`, w.netName);
      }
      if (w.toInstanceId && w.toPin !== undefined) {
        wireNetByPin.set(`${w.toInstanceId}:${w.toPin}`, w.netName);
      }
    }
    const cands: SnapCandidate[] = [];
    for (const comp of project.components) {
      const pinNameByNum = new Map<string, string>();
      for (const p of comp.pins || []) {
        pinNameByNum.set(String(p.number), p.name);
      }
      for (const pad of comp.pads || []) {
        const rot = rotateOffset(pad.x, pad.y, comp.pcbRotation);
        const ax = comp.pcbX + rot.x;
        const ay = comp.pcbY + rot.y;
        const pinKey = String(pad.number);
        const wireNet = wireNetByPin.get(`${comp.instanceId}:${pinKey}`);
        const pinNet = pinNameByNum.get(pinKey);
        cands.push({
          x: ax,
          y: ay,
          kind: 'pad',
          netName: wireNet || pinNet || `${comp.designator}.${pad.number}`,
          label: `${comp.designator}.${pad.number}`,
          layer: pad.type === 'tht' ? 'all' : comp.pcbLayer,
        });
      }
    }
    for (const cp of project.customPads) {
      cands.push({
        x: cp.x,
        y: cp.y,
        kind: 'pad',
        netName: cp.label || 'NET',
        label: cp.label || 'PAD',
        layer: cp.mountType === 'tht' ? 'all' : cp.layer,
      });
    }
    for (const v of project.vias) {
      let vNet = v.netName || 'VIA';
      if (vNet === 'VIA') {
        const touchTr = project.traces.find(tr =>
          tr.points.some(tp => Math.hypot(tp.x - v.x, tp.y - v.y) <= Math.max(0.25, v.outerMm * 0.55))
        );
        if (touchTr?.netName) vNet = touchTr.netName;
      }
      cands.push({
        x: v.x,
        y: v.y,
        kind: 'via',
        netName: vNet,
        label: 'VIA',
        layer: 'all',
      });
    }
    lastSnapCandidatesRef.current = cands;
    return cands;
  }, [project.components, project.customPads, project.vias, project.wires, project.traces, isDraggingAny]);

  // Fast lookup of component pads & custom pads touched by any routed trace endpoint (exposed gold, no resist)
  const routedPadKeySet = useMemo(() => {
    const set = new Set<string>();
    if (project.traces.length === 0) return set;
    const endpoints: Array<{ x: number; y: number; layer: PcbLayerId }> = [];
    for (const tr of project.traces) {
      if (tr.points.length === 0) continue;
      endpoints.push({ x: tr.points[0].x, y: tr.points[0].y, layer: tr.layer });
      if (tr.points.length > 1) {
        const last = tr.points[tr.points.length - 1];
        endpoints.push({ x: last.x, y: last.y, layer: tr.layer });
      }
    }
    for (const comp of project.components) {
      for (const pad of comp.pads || []) {
        const rot = rotateOffset(pad.x, pad.y, comp.pcbRotation);
        const ax = comp.pcbX + rot.x;
        const ay = comp.pcbY + rot.y;
        const tol = Math.max(0.85, Math.max(pad.width, pad.height) * 0.65);
        for (const ep of endpoints) {
          if (pad.type !== 'tht' && ep.layer !== comp.pcbLayer) continue;
          if (Math.hypot(ep.x - ax, ep.y - ay) <= tol) {
            set.add(`${comp.instanceId}:${pad.number}`);
            break;
          }
        }
      }
    }
    for (const cp of project.customPads) {
      const tol = Math.max(0.85, Math.max(cp.width, cp.height) * 0.65);
      for (const ep of endpoints) {
        if (cp.mountType !== 'tht' && ep.layer !== cp.layer) continue;
        if (Math.hypot(ep.x - cp.x, ep.y - cp.y) <= tol) {
          set.add(`cp:${cp.id}`);
          break;
        }
      }
    }
    return set;
  }, [project.traces, project.components, project.customPads]);

  // Compute auto-target destination for A* weaving ghost route from current draft tail (strictly same-net + reachable layer)
  const findAutoGhostTarget = (
    startPt: { x: number; y: number },
    tailPt: { x: number; y: number },
    netName: string | null,
    layerFilter?: PcbLayerId
  ): TargetLookupResult | null => {
    let target: TargetLookupResult | null = null;
    let bestScore = Infinity;
    const hasSpecific = isSpecificNetName(netName);

    const isPadReachableOnLayer = (designator: string, pin: string | number): boolean => {
      if (!layerFilter) return true;
      const comp = project.components.find(c => c.designator === designator);
      if (!comp) return true;
      const pad = (comp.pads || []).find(p => String(p.number) === String(pin));
      if (!pad) return true;
      return pad.type === 'tht' || comp.pcbLayer === layerFilter;
    };

    for (const link of ratsnestLinks) {
      if (hasSpecific && !isSameNetName(netName, link.netName)) continue;
      const dFrom = Math.hypot(link.fromX - startPt.x, link.fromY - startPt.y);
      const dTo = Math.hypot(link.toX - startPt.x, link.toY - startPt.y);
      if (dFrom < 1.2 && isPadReachableOnLayer(link.toDesignator, link.toPin)) {
        const sc = dFrom + Math.hypot(link.toX - tailPt.x, link.toY - tailPt.y) * 0.05;
        if (sc < bestScore) {
          bestScore = sc;
          target = {
            x: link.toX,
            y: link.toY,
            netName: link.netName,
            label: `${link.toDesignator}.${link.toPin}`,
          };
        }
      } else if (dTo < 1.2 && isPadReachableOnLayer(link.fromDesignator, link.fromPin)) {
        const sc = dTo + Math.hypot(link.fromX - tailPt.x, link.fromY - tailPt.y) * 0.05;
        if (sc < bestScore) {
          bestScore = sc;
          target = {
            x: link.fromX,
            y: link.fromY,
            netName: link.netName,
            label: `${link.fromDesignator}.${link.fromPin}`,
          };
        }
      }
    }

    if (!target && hasSpecific && netName) {
      for (const comp of project.components) {
        for (const pad of comp.pads || []) {
          if (layerFilter && pad.type !== 'tht' && comp.pcbLayer !== layerFilter) continue;
          const rot = rotateOffset(pad.x, pad.y, comp.pcbRotation);
          const ax = comp.pcbX + rot.x;
          const ay = comp.pcbY + rot.y;
          if (Math.hypot(ax - startPt.x, ay - startPt.y) < 1.2) continue;
          const pin = (comp.pins || []).find(p => String(p.number) === String(pad.number));
          if (pin && isSameNetName(pin.name, netName)) {
            return { x: ax, y: ay, netName, label: `${comp.designator}.${pad.number}` };
          }
        }
      }
    }

    if (!target || Math.hypot(target.x - tailPt.x, target.y - tailPt.y) < 0.25) {
      return null;
    }
    return target;
  };

  const getFullSnapCandidates = (cursor: { x: number; y: number }): SnapCandidate[] => {
    const out = [...pcbSnapCandidates];
    for (const tr of project.traces) {
      if (tr.layer !== activeLayer) continue;
      for (let i = 0; i < tr.points.length - 1; i++) {
        const proj = closestPointOnSeg(cursor, tr.points[i], tr.points[i + 1]);
        if (proj.dist <= 0.95) {
          out.push({
            x: Number(proj.x.toFixed(3)),
            y: Number(proj.y.toFixed(3)),
            kind: 'trace',
            netName: tr.netName || 'NET',
            label: `${tr.netName || 'NET'} trace`,
            layer: tr.layer,
          });
        }
      }
    }
    return out;
  };

  // Highlight ONLY pads belonging to the active trace net while routing
  const activeTraceNetPadKeys = useMemo(() => {
    const keys = new Set<string>();
    if (activeTool !== 'trace' || !activeTraceNet || activeTraceNet === 'NET' || activeTraceNet === 'VIA') {
      return keys;
    }
    const targetNorm = activeTraceNet.trim().toUpperCase();
    for (const comp of project.components) {
      for (const pad of comp.pads || []) {
        const directLabel = `${comp.designator}.${pad.number}`.toUpperCase();
        if (directLabel === targetNorm) {
          keys.add(`${comp.instanceId}:${pad.number}`);
          continue;
        }
        const matchingWire = project.wires.find(
          w =>
            (w.fromInstanceId === comp.instanceId && String(w.fromPin) === String(pad.number)) ||
            (w.toInstanceId === comp.instanceId && String(w.toPin) === String(pad.number))
        );
        if (matchingWire && isSameNetName(activeTraceNet, matchingWire.netName)) {
          keys.add(`${comp.instanceId}:${pad.number}`);
          continue;
        }
        const matchingPin = (comp.pins || []).find(p => String(p.number) === String(pad.number));
        if (matchingPin && isSameNetName(activeTraceNet, matchingPin.name)) {
          keys.add(`${comp.instanceId}:${pad.number}`);
        }
      }
    }
    return keys;
  }, [activeTool, activeTraceNet, project.components, project.wires]);

  // Keep imperative router state machine synced when tool/layer/draft changes externally
  useEffect(() => {
    const rm = routerStateMachineRef.current;
    if (activeSection !== 'pcb' || activeTool !== 'trace') {
      rm.resetToIdle();
      routerOverlayRef.current?.pushSnapshot(null);
      return;
    }
    rm.syncExternalDraft(tracePoints, activeLayer, activeTraceNet);
    if (tracePoints.length > 0) {
      routerOverlayRef.current?.pushSnapshot(rm.getSnapshot());
    }
  }, [activeSection, activeTool, tracePoints, activeLayer, activeTraceNet]);

  const rotateSelected = (direction: 1 | -1) => {
    const step = (parseFloat(rotateStepStr) || 90) * direction;
    if (selectedIds.length > 0) {
      const idSet = new Set(selectedIds);
      commitProject({
        ...project,
        components: project.components.map(c =>
          idSet.has(c.instanceId)
            ? activeSection === 'pcb'
              ? { ...c, pcbRotation: (c.pcbRotation + step + 360) % 360 }
              : { ...c, schRotation: (c.schRotation + step + 360) % 360 }
            : c
        ),
      });
      return;
    }
    if (activeSection === 'schematic' && selectedPowerPortId) {
      commitProject({
        ...project,
        powerPorts: project.powerPorts.map(p =>
          p.id === selectedPowerPortId
            ? { ...p, rotation: ((p.rotation || 0) + step + 360) % 360 }
            : p
        ),
      });
      return;
    }
    if (selectedGraphicId) {
      commitProject({
        ...project,
        graphics: project.graphics.map(g =>
          g.id === selectedGraphicId
            ? { ...g, rotation: ((g.rotation || 0) + step + 360) % 360 }
            : g
        ),
      });
      return;
    }
    if (activeSection === 'schematic' && selectedWireId) {
      commitProject({
        ...project,
        wires: project.wires.map(w => {
          if (w.id !== selectedWireId || w.points.length === 0) return w;
          const cx = w.points.reduce((acc, pt) => acc + pt.x, 0) / w.points.length;
          const cy = w.points.reduce((acc, pt) => acc + pt.y, 0) / w.points.length;
          return {
            ...w,
            points: w.points.map(pt => {
              const r = rotateOffset(pt.x - cx, pt.y - cy, step);
              return { x: snapSch(cx + r.x), y: snapSch(cy + r.y) };
            }),
          };
        }),
      });
      return;
    }
    flashBanner('Select an item first to rotate');
  };

  const placeComponentAtCursor = (
    libComp: ElectronicComponent,
    x: number,
    y: number,
    scope: 'schematic' | 'pcb'
  ) => {
    if (libComp.packageType === 'POWER-SYM' || libComp.name.trim().toUpperCase() === 'GND') {
      if (scope === 'schematic') {
        const newPortId = `pwr_${Date.now()}`;
        commitProject({
          ...project,
          powerPorts: [
            ...project.powerPorts,
            {
              id: newPortId,
              kind: 'GND',
              label: 'GND',
              x,
              y,
              schematicPageId: activeSchPageId,
            },
          ],
        });
        setSelectedPowerPortId(newPortId);
        flashBanner('Placed GND symbol (Right-click to release cursor)');
        return;
      }
    }

    const count = project.components.length;
    const designator = getNextDesignator(libComp, project.components);
    const col = count % 6;
    const row = Math.floor(count / 6);
    const newItem: PcbPlacedComponent = {
      instanceId: `inst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      componentId: libComp.id,
      designator,
      name: libComp.name,
      packageType: libComp.packageType,
      schematicPageId: activeSchPageId,
      schX: scope === 'schematic' ? x : 220 + (count % 3) * 240,
      schY: scope === 'schematic' ? y : 170 + Math.floor(count / 3) * 170,
      schRotation: 0,
      pcbX: scope === 'pcb' ? x : -15 + col * 6,
      pcbY: scope === 'pcb' ? y : -9 + row * 5,
      pcbRotation: 0,
      pcbLayer: scope === 'pcb' && activeLayer === 'bottom' ? 'bottom' : 'top',
      showPcbValue: true,
      pins: libComp.pins || [],
      pads: libComp.pads || [],
    };
    commitProject({
      ...project,
      components: [...project.components, newItem],
    });
    setSelectedIds([newItem.instanceId]);
    flashBanner(`Placed ${designator} (${libComp.name}) • Left-click to place another or Right-click to release`);
  };

  const handlePlaceLibraryComponent = (libComp: ElectronicComponent) => {
    setCarriedComponent(libComp);
    setPendingPadPreset(null);
    setActiveTool('place_component');
    setIsLibModalOpen(false);
    flashBanner(`Carrying ${libComp.name} — move pointer inside workspace & left-click to place (Right-click to release)`);
  };

  const handleCopySelected = () => {
    if (selectedIds.length === 0) return;
    const found = project.components.find(c => c.instanceId === selectedIds[0]);
    if (!found) return;
    setClipboardComp(found);
    flashBanner(`Copied ${found.designator}`);
  };

  const handleCutSelected = () => {
    if (selectedIds.length === 0) return;
    const found = project.components.find(c => c.instanceId === selectedIds[0]);
    if (!found) return;
    setClipboardComp(found);
    commitProject({
      ...project,
      components: project.components.filter(c => c.instanceId !== found.instanceId),
      wires: project.wires.filter(
        w => w.fromInstanceId !== found.instanceId && w.toInstanceId !== found.instanceId
      ),
    });
    setSelectedIds([]);
  };

  const handlePaste = () => {
    if (!clipboardComp) return;
    const fakeLib = { name: clipboardComp.name, category: '' } as ElectronicComponent;
    const designator = getNextDesignator(fakeLib, project.components);
    const cloned: PcbPlacedComponent = {
      ...clipboardComp,
      instanceId: `inst_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      designator,
      schematicPageId: activeSchPageId,
      showPcbValue: clipboardComp.showPcbValue ?? true,
      schX: clipboardComp.schX + 40,
      schY: clipboardComp.schY + 40,
      pcbX: clipboardComp.pcbX + 10,
      pcbY: clipboardComp.pcbY + 10,
    };
    commitProject({
      ...project,
      components: [...project.components, cloned],
    });
    setSelectedIds([cloned.instanceId]);
  };

  const handleDeleteSelected = () => {
    if (
      selectedIds.length === 0 &&
      !selectedPadId &&
      selectedViaIds.length === 0 &&
      !selectedZoneId &&
      !selectedTraceId &&
      !selectedWireId &&
      !selectedGraphicId &&
      !selectedPowerPortId
    ) {
      return;
    }
    const idSet = new Set(selectedIds);
    const viaSet = new Set(selectedViaIds);
    commitProject({
      ...project,
      components: project.components.filter(c => !idSet.has(c.instanceId)),
      wires: project.wires.filter(
        w =>
          w.id !== selectedWireId &&
          (!w.fromInstanceId || !idSet.has(w.fromInstanceId)) &&
          (!w.toInstanceId || !idSet.has(w.toInstanceId))
      ),
      powerPorts: project.powerPorts.filter(p => p.id !== selectedPowerPortId),
      traces: project.traces.filter(t => t.id !== selectedTraceId),
      vias: project.vias.filter(v => !viaSet.has(v.id)),
      customPads: project.customPads.filter(p => p.id !== selectedPadId),
      zones: project.zones.filter(z => z.id !== selectedZoneId),
      graphics: project.graphics.filter(g => g.id !== selectedGraphicId),
    });
    setSelectedIds([]);
    setSelectedPadId(null);
    setSelectedViaIds([]);
    setSelectedZoneId(null);
    setSelectedTraceId(null);
    setSelectedWireId(null);
    setSelectedGraphicId(null);
    setSelectedPowerPortId(null);
  };

  // Isolate zoom strictly to working spaces (prevent browser-wide Ctrl+Scroll zoom on toolbars/UI)
  useEffect(() => {
    const rootEl = workspaceRootRef.current;
    if (!rootEl) return;
    const blockBrowserZoom = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };
    rootEl.addEventListener('wheel', blockBrowserZoom, { passive: false });
    return () => rootEl.removeEventListener('wheel', blockBrowserZoom);
  }, []);

  useEffect(() => {
    if (activeSection !== 'schematic' && activeSection !== 'pcb') return;
    const zoomScope: 'schematic' | 'pcb' = activeSection;
    const targetEl = zoomScope === 'schematic' ? schScrollRef.current : pcbScrollRef.current;
    if (!targetEl) return;
    const onNativeWheel = (e: WheelEvent) => {
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX;
        if (delta === 0) return;
        const factor = delta < 0 ? 1.15 : 0.86;
        const svg = zoomScope === 'schematic' ? schSvgRef.current : pcbSvgRef.current;
        const oldZoom = zoomScope === 'schematic' ? schZoomRef.current : pcbZoomRef.current;
        const nextZoom = Math.max(0.35, Math.min(10.0, Number((oldZoom * factor).toFixed(2))));
        if (nextZoom === oldZoom) return;
        if (svg) {
          const cRect = targetEl.getBoundingClientRect();
          const sRect = svg.getBoundingClientRect();
          pendingZoomAnchorRef.current = {
            scope: zoomScope,
            container: targetEl,
            svg,
            vpX: e.clientX - cRect.left,
            vpY: e.clientY - cRect.top,
            svgPxX: e.clientX - sRect.left,
            svgPxY: e.clientY - sRect.top,
            ratio: nextZoom / oldZoom,
          };
        }
        if (zoomScope === 'schematic') {
          setSchZoom(nextZoom);
        } else {
          setPcbZoom(nextZoom);
        }
      }
    };
    targetEl.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => targetEl.removeEventListener('wheel', onNativeWheel);
  }, [activeSection]);

  // Synchronously anchor zoom to cursor position after SVG size updates
  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    if (!anchor) return;
    pendingZoomAnchorRef.current = null;
    const { container, svg, vpX, vpY, svgPxX, svgPxY, ratio } = anchor;
    const cRect = container.getBoundingClientRect();
    const sRect = svg.getBoundingClientRect();
    const curOriginX = container.scrollLeft + (sRect.left - cRect.left);
    const curOriginY = container.scrollTop + (sRect.top - cRect.top);
    container.scrollLeft = curOriginX + svgPxX * ratio - vpX;
    container.scrollTop = curOriginY + svgPxY * ratio - vpY;
  }, [schZoom, pcbZoom]);

  // Center padded canvas viewport when switching into schematic or PCB layout
  useLayoutEffect(() => {
    const el =
      activeSection === 'schematic'
        ? schScrollRef.current
        : activeSection === 'pcb'
        ? pcbScrollRef.current
        : null;
    if (!el) return;
    el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
    el.scrollTop = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
  }, [activeSection]);

  // Global window pointer tracking while Shift+Drag panning so dragging fast in any direction never drops
  useEffect(() => {
    if (!panState) return;
    const onWinMove = (e: PointerEvent) => {
      const container =
        panState.scope === 'schematic' ? schScrollRef.current : pcbScrollRef.current;
      if (!container) return;
      container.scrollLeft = panState.scrollLeft - (e.clientX - panState.startClientX);
      container.scrollTop = panState.scrollTop - (e.clientY - panState.startClientY);
    };
    const onWinUp = () => setPanState(null);
    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
    };
  }, [panState]);

  // Global window pointer tracking with rAF throttling for instant 60fps component dragging (never drops)
  const projectRef = useRef(project);
  projectRef.current = project;
  useEffect(() => {
    if (!dragMoveState) return;
    let rafId: number | null = null;
    let pendingClientX = 0;
    let pendingClientY = 0;

    const flushMove = () => {
      rafId = null;
      const st = dragMoveRef.current;
      if (!st) return;
      const svg = st.scope === 'schematic' ? schSvgRef.current : pcbSvgRef.current;
      if (!svg) return;
      const pt = svgPointFromEvent(svg, pendingClientX, pendingClientY);
      const rawDx = pt.x - st.startSvgX;
      const rawDy = pt.y - st.startSvgY;
      st.dx = rawDx;
      st.dy = rawDy;
      for (const orig of st.origPositions) {
        const el = compGroupRefs.current.get(`${st.scope}:${orig.id}`);
        if (el) {
          const nx = st.scope === 'schematic' ? snapSch(orig.x + rawDx) : snapPcb(orig.x + rawDx);
          const ny = st.scope === 'schematic' ? snapSch(orig.y + rawDy) : snapPcb(orig.y + rawDy);
          el.setAttribute('transform', `translate(${nx}, ${ny}) rotate(${orig.rot ?? 0})`);
        }
      }
    };

    const onWinMove = (e: PointerEvent) => {
      pendingClientX = e.clientX;
      pendingClientY = e.clientY;
      if (rafId === null) {
        rafId = requestAnimationFrame(flushMove);
      }
    };

    const onWinUp = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      const st = dragMoveRef.current;
      if (!st) return;
      setDragMoveState(null);
      if (Math.abs(st.dx) < 0.001 && Math.abs(st.dy) < 0.001) return;
      if (st.scope === 'pcb') {
        const movedIds = st.origPositions.map(o => o.id);
        finalizePcbMove(movedIds, st.dx, st.dy, st.origPositions);
      } else {
        const cur = projectRef.current;
        commitProject({
          ...cur,
          components: cur.components.map(c => {
            const orig = st.origPositions.find(o => o.id === c.instanceId);
            if (!orig) return c;
            return { ...c, schX: snapSch(orig.x + st.dx), schY: snapSch(orig.y + st.dy) };
          }),
        });
      }
    };

    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(dragMoveState)]);

  // Global Keyboard Shortcuts: R (Rotate), M (Move), Enter (AI Complete Trace), Ctrl +/-/0 (Canvas Zoom), Escape (Release/Cancel), Delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0')) {
        e.preventDefault();
        const mode = e.key === '0' ? 'fit' : e.key === '-' ? 'out' : 'in';
        if (activeSection === 'schematic') {
          setSchZoom(z => (mode === 'fit' ? 1 : Math.max(0.35, Math.min(10.0, Number((z * (mode === 'in' ? 1.2 : 0.84)).toFixed(2))))));
        } else if (activeSection === 'pcb') {
          setPcbZoom(z => (mode === 'fit' ? 1 : Math.max(0.35, Math.min(10.0, Number((z * (mode === 'in' ? 1.2 : 0.84)).toFixed(2))))));
        } else {
          setZoom3dTrigger(prev => ({ seq: prev.seq + 1, mode }));
        }
        return;
      }
      if (e.key === 'Enter' && activeSection === 'pcb' && activeTool === 'trace') {
        e.preventDefault();
        const rm = routerStateMachineRef.current;
        const enterRes = rm.tryCommitGhost(copperSpatialIndex, {
          traceWidthMm: project.setup.traceWidthMm,
          clearanceMm: project.setup.traceToTraceClearanceMm ?? project.setup.clearanceMm ?? 0.2,
          cornerStyle: project.setup.traceCornerStyle || 'miter45',
        });
        if (!enterRes.valid) {
          routerOverlayRef.current?.pushSnapshot(rm.getSnapshot());
          flashBanner('Route blocked or incomplete — clearance violation or no valid destination');
          return;
        }
        commitProject({
          ...project,
          traces: [
            ...project.traces,
            {
              id: `tr_${Date.now()}`,
              netName: enterRes.netName || activeTraceNet || 'NET',
              layer: activeLayer,
              widthMm: project.setup.traceWidthMm,
              cornerStyle: project.setup.traceCornerStyle || 'miter45',
              points: enterRes.points,
            },
          ],
        });
        rm.resetToIdle();
        routerOverlayRef.current?.pushSnapshot(null);
        setTracePoints([]);
        setActiveTraceNet(null);
        flashBanner(`Completed clearance-verified trace to ${enterRes.targetLabel || 'target'}`);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        rotateSelected(1);
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        const order: TraceCornerStyle[] = ['miter45', 'ortho90', 'curved'];
        const cur = project.setup.traceCornerStyle || 'miter45';
        const next = order[(order.indexOf(cur) + 1) % order.length];
        const label =
          next === 'miter45'
            ? '45° Mitered'
            : next === 'ortho90'
            ? '90° Orthogonal'
            : 'Curved Arc';
        commitProject({
          ...project,
          setup: { ...project.setup, traceCornerStyle: next },
        });
        flashBanner(`Trace corner style: ${label}`);
      } else if (e.key === 'm' || e.key === 'M') {
        if (activeTool === 'poly' && shapeDraft?.pts && shapeDraft.pts.length >= 2) {
          e.preventDefault();
          const lastIdx = shapeDraft.pts.length - 1;
          const prevArcs = shapeDraft.arcIndices || [];
          const has = prevArcs.includes(lastIdx);
          const nextArcs = has ? prevArcs.filter(i => i !== lastIdx) : [...prevArcs, lastIdx];
          setShapeDraft({ ...shapeDraft, arcIndices: nextArcs });
          flashBanner(has ? `Straight corner at point ${lastIdx + 1}` : `Rounded arch corner applied at point ${lastIdx + 1} (M)`);
        } else if (selectedIds.length > 0) {
          setMoveModeActive(prev => !prev);
          flashBanner('Move mode: drag selected component(s) to relocate');
        }
      } else if (e.key === 'Escape') {
        setWirePoints([]);
        setWireStartPin(null);
        routerStateMachineRef.current.resetToIdle();
        routerOverlayRef.current?.pushSnapshot(null);
        setTracePoints([]);
        setActiveTraceNet(null);
        setShapeDraft(null);
        setViaDragState(null);
        setIsViaStyleDialogOpen(false);
        setPendingPadPreset(null);
        setCarriedComponent(null);
        setMoveModeActive(false);
        setMovingTraceId(null);
        setTraceDragState(null);
        setTraceActionMenu(null);
        setCompContextMenu(null);
        setDimModalGraphicId(null);
        setNetTieEditId(null);
        setSelectedWireId(null);
        setWireDragState(null);
        setSelectedGraphicId(null);
        setSelectedPowerPortId(null);
        setActiveTool('select');
        setOpenMenu(null);
        setOpenPadBaseKind(null);
        setEditingZoneId(null);
        setTextEditorState(null);
        setPadPresetContextMenu(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const svgPointFromEvent = (
    svg: SVGSVGElement | null,
    clientX: number,
    clientY: number
  ): { x: number; y: number } => {
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    return {
      x: vb.x + ((clientX - rect.left) / Math.max(1, rect.width)) * vb.width,
      y: vb.y + ((clientY - rect.top) / Math.max(1, rect.height)) * vb.height,
    };
  };

  // Instant drop with trace endpoint sync (no push-away clearance so components place tightly & fast)
  const finalizePcbMove = (
    movedIds: string[],
    dx = 0,
    dy = 0,
    origPositions?: Array<{ id: string; x: number; y: number }>
  ) => {
    const idSet = new Set(movedIds);
    const cur = projectRef.current;
    const movedComps = cur.components.filter(c => idSet.has(c.instanceId));
    if (movedComps.length === 0) return;

    const adjustedComponents = cur.components.map(c => {
      if (!idSet.has(c.instanceId)) return c;
      const orig = origPositions?.find(o => o.id === c.instanceId);
      const cx = orig ? snapPcb(orig.x + dx) : snapPcb(c.pcbX);
      const cy = orig ? snapPcb(orig.y + dy) : snapPcb(c.pcbY);
      return { ...c, pcbX: Number(cx.toFixed(3)), pcbY: Number(cy.toFixed(3)) };
    });

    const adjustedById = new Map(adjustedComponents.map(ac => [ac.instanceId, ac]));
    // Update attached trace endpoints cleanly if within tolerance of any moved pad
    const updatedTraces = cur.traces.map(tr => {
      if (tr.points.length < 2) return tr;
      const pts = [...tr.points];
      let touched = false;
      movedComps.forEach(mc => {
        const newComp = adjustedById.get(mc.instanceId);
        if (!newComp) return;
        mc.pads.forEach(pad => {
          const rot = rotateOffset(pad.x, pad.y, mc.pcbRotation);
          const oldX = mc.pcbX + rot.x;
          const oldY = mc.pcbY + rot.y;
          const newX = newComp.pcbX + rot.x;
          const newY = newComp.pcbY + rot.y;
          if (Math.hypot(pts[0].x - oldX, pts[0].y - oldY) < 1.2) {
            pts[0] = { x: newX, y: newY };
            touched = true;
          }
          const lastIdx = pts.length - 1;
          if (Math.hypot(pts[lastIdx].x - oldX, pts[lastIdx].y - oldY) < 1.2) {
            pts[lastIdx] = { x: newX, y: newY };
            touched = true;
          }
        });
      });
      return touched ? { ...tr, points: pts } : tr;
    });

    commitProject({
      ...cur,
      components: adjustedComponents,
      traces: updatedTraces,
    });
  };

  // Cycle Grid mode: Lines -> Dots -> Off
  const handleToggleGrid = () => {
    if (activeSection === '3d') return;
    setGridMode(prev => (prev === 'lines' ? 'dots' : prev === 'dots' ? 'off' : 'lines'));
  };

  // Schematic Pointer Handlers
  const handleSchematicMouseDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 2) {
      // Right-click stops/releases active wiring or carried component
      e.preventDefault();
      if (wirePoints.length >= 2) {
        commitProject({
          ...project,
          wires: [
            ...project.wires,
            {
              id: `wire_${Date.now()}`,
              netName: wireStartPin?.netName || `NET_${project.wires.length + 1}`,
              points: straightenPolyline(wirePoints, 1.5),
              fromInstanceId: wireStartPin?.instanceId,
              fromPin: wireStartPin?.pin,
              schematicPageId: activeSchPageId,
            },
          ],
        });
      }
      setWirePoints([]);
      setWireStartPin(null);
      if (activeTool === 'poly' && shapeDraft?.pts && shapeDraft.pts.length >= 2) {
        const finalPts = shapeDraft.pts;
        const newId = `gfx_${Date.now()}`;
        commitProject({
          ...project,
          graphics: [
            ...project.graphics,
            {
              id: newId,
              scope: 'schematic',
              schematicPageId: activeSchPageId,
              kind: 'poly',
              layer: 'outline',
              x1: finalPts[0].x,
              y1: finalPts[0].y,
              x2: finalPts[finalPts.length - 1].x,
              y2: finalPts[finalPts.length - 1].y,
              points: finalPts,
              polyArcIndices: shapeDraft.arcIndices,
              isClosed: false,
            },
          ],
        });
        setSelectedGraphicId(newId);
      }
      const wasCarryingOrActive =
        wirePoints.length > 0 ||
        Boolean(shapeDraft) ||
        Boolean(carriedComponent) ||
        Boolean(pendingPadPreset) ||
        Boolean(dragMoveState) ||
        Boolean(labelDragState) ||
        Boolean(powerPortDragState) ||
        Boolean(wireDragState) ||
        Boolean(graphicDragState) ||
        activeTool === 'place_component' ||
        activeTool === 'vcc' ||
        activeTool === 'gnd' ||
        activeTool === 'net_tie';
      setShapeDraft(null);
      lastPolyClickRef.current = null;
      shapePointerDownPosRef.current = null;
      setCarriedComponent(null);
      setPendingPadPreset(null);
      setDragMoveState(null);
      setLabelDragState(null);
      setPowerPortDragState(null);
      setWireDragState(null);
      setGraphicDragState(null);
      // Open Schematic Right-Click Menu ONLY when cursor is NOT carrying/dragging anything
      if (!wasCarryingOrActive) {
        setSchematicContextMenu({ x: e.clientX, y: e.clientY });
      } else {
        setSchematicContextMenu(null);
      }
      // Keep sticky tools (wire, pin_wire, etc.) active until Normal/Select is clicked
      return;
    }

    if (e.button !== 0) return;

    // Shift + Left-Click & Hold Drag -> Pan scrollbars
    if (e.shiftKey && schScrollRef.current) {
      setPanState({
        scope: 'schematic',
        startClientX: e.clientX,
        startClientY: e.clientY,
        scrollLeft: schScrollRef.current.scrollLeft,
        scrollTop: schScrollRef.current.scrollTop,
      });
      return;
    }

    const pt = svgPointFromEvent(schSvgRef.current, e.clientX, e.clientY);
    const sx = snapSch(pt.x);
    const sy = snapSch(pt.y);

    if (activeTool === 'place_component' && carriedComponent) {
      placeComponentAtCursor(carriedComponent, sx, sy, 'schematic');
      return;
    }

    if (activeTool === 'vcc' || activeTool === 'gnd' || activeTool === 'net_tie' || activeTool === 'pin_wire') {
      const kind =
        activeTool === 'vcc'
          ? 'VCC'
          : activeTool === 'gnd'
          ? 'GND'
          : activeTool === 'net_tie'
          ? 'NET_TIE'
          : 'PIN';
      const existingTies = project.powerPorts.filter(p => p.kind === 'NET_TIE').length;
      const newId = `pwr_${Date.now()}`;
      commitProject({
        ...project,
        powerPorts: [
          ...project.powerPorts,
          {
            id: newId,
            kind,
            label:
              kind === 'VCC'
                ? '+5V'
                : kind === 'NET_TIE'
                ? `NET${existingTies + 1}`
                : kind === 'PIN'
                ? `P${project.powerPorts.length + 1}`
                : kind,
            x: sx,
            y: sy,
            schematicPageId: activeSchPageId,
          },
        ],
      });
      if (kind === 'NET_TIE') {
        setSelectedPowerPortId(newId);
      }
      return;
    }

    if (activeTool === 'text') {
      setTextEditorState({ isOpen: true, scope: 'schematic', x: sx, y: sy });
      return;
    }
    if (activeTool === 'dimension') {
      if (!shapeDraft) {
        shapePointerDownPosRef.current = { x: sx, y: sy };
        setShapeDraft({ x1: sx, y1: sy, x2: sx, y2: sy });
      } else {
        const lenPx = Math.hypot(sx - shapeDraft.x1, sy - shapeDraft.y1);
        if (lenPx > 4) {
          const newId = `gfx_${Date.now()}`;
          commitProject({
            ...project,
            graphics: [
              ...project.graphics,
              {
                id: newId,
                scope: 'schematic',
                schematicPageId: activeSchPageId,
                kind: 'dimension',
                layer: 'silkTop',
                x1: shapeDraft.x1,
                y1: shapeDraft.y1,
                x2: sx,
                y2: sy,
                text: `${(lenPx / 10).toFixed(1)}mm`,
              },
            ],
          });
          setSelectedGraphicId(newId);
        }
        setShapeDraft(null);
        shapePointerDownPosRef.current = null;
      }
      return;
    }

    // Unified Construction Shapes on Schematic (Rect, Circle, 3-Step Arc, Polyline, Straight Line)
    if (
      activeTool === 'rect' ||
      activeTool === 'circle' ||
      activeTool === 'arc' ||
      activeTool === 'line' ||
      activeTool === 'poly'
    ) {
      if (activeTool === 'poly') {
        const now = Date.now();
        const pts = shapeDraft?.pts || [];
        const origin = pts.length > 0 ? pts[pts.length - 1] : undefined;
        const cPt = getConstructPoint(pt, 'schematic', origin, pts);
        const prev = lastPolyClickRef.current;
        const isClosingToStart =
          pts.length >= 3 && Math.hypot(cPt.x - pts[0].x, cPt.y - pts[0].y) < 12;
        const isDbl =
          e.detail >= 2 ||
          (prev !== null && now - prev.time < 420 && Math.hypot(cPt.x - prev.x, cPt.y - prev.y) < 12);

        if ((isClosingToStart || isDbl) && pts.length >= 2) {
          const tail = pts[pts.length - 1];
          const finalPts =
            isClosingToStart || Math.hypot(cPt.x - tail.x, cPt.y - tail.y) < 1
              ? pts
              : [...pts, cPt];
          const newId = `gfx_${now}`;
          commitProject({
            ...project,
            graphics: [
              ...project.graphics,
              {
                id: newId,
                scope: 'schematic',
                schematicPageId: activeSchPageId,
                kind: 'poly',
                layer: 'outline',
                x1: finalPts[0].x,
                y1: finalPts[0].y,
                x2: finalPts[finalPts.length - 1].x,
                y2: finalPts[finalPts.length - 1].y,
                points: finalPts,
                polyArcIndices: shapeDraft?.arcIndices,
                isClosed: isClosingToStart,
              },
            ],
          });
          setSelectedGraphicId(newId);
          setShapeDraft(null);
          lastPolyClickRef.current = null;
          if (isClosingToStart) flashBanner('Closed polyline shape created');
        } else {
          lastPolyClickRef.current = { time: now, x: cPt.x, y: cPt.y };
          setShapeDraft({
            x1: cPt.x,
            y1: cPt.y,
            x2: cPt.x,
            y2: cPt.y,
            pts: [...pts, cPt],
            arcIndices: shapeDraft?.arcIndices,
          });
        }
        return;
      }

      if (activeTool === 'arc') {
        const cPt = getConstructPoint(pt, 'schematic');
        if (!shapeDraft) {
          setShapeDraft({
            x1: cPt.x,
            y1: cPt.y,
            x2: cPt.x,
            y2: cPt.y,
            arcStep: 'radius',
            arcCx: cPt.x,
            arcCy: cPt.y,
            arcRadius: 0,
          });
        } else if (shapeDraft.arcStep === 'radius') {
          const cx = shapeDraft.arcCx ?? shapeDraft.x1;
          const cy = shapeDraft.arcCy ?? shapeDraft.y1;
          const r = Math.max(4, Math.hypot(cPt.x - cx, cPt.y - cy));
          const a0 = Math.atan2(cPt.y - cy, cPt.x - cx);
          const ax1 = cx + Math.cos(a0) * r;
          const ay1 = cy + Math.sin(a0) * r;
          setShapeDraft({
            x1: ax1,
            y1: ay1,
            x2: ax1,
            y2: ay1,
            arcStep: 'sweep',
            arcCx: cx,
            arcCy: cy,
            arcRadius: r,
            arcStartAngle: a0,
            arcEndAngle: a0,
            arcClockwise: false,
          });
        } else {
          const cx = shapeDraft.arcCx ?? shapeDraft.x1;
          const cy = shapeDraft.arcCy ?? shapeDraft.y1;
          const r = shapeDraft.arcRadius ?? 20;
          const a0 = shapeDraft.arcStartAngle ?? 0;
          const a1 = Math.atan2(cPt.y - cy, cPt.x - cx);
          let wrap = a1 - a0;
          while (wrap > Math.PI) wrap -= Math.PI * 2;
          while (wrap <= -Math.PI) wrap += Math.PI * 2;
          const ex = cx + Math.cos(a1) * r;
          const ey = cy + Math.sin(a1) * r;
          const newId = `gfx_${Date.now()}`;
          commitProject({
            ...project,
            graphics: [
              ...project.graphics,
              {
                id: newId,
                scope: 'schematic',
                schematicPageId: activeSchPageId,
                kind: 'arc',
                layer: 'outline',
                x1: shapeDraft.x1,
                y1: shapeDraft.y1,
                x2: ex,
                y2: ey,
                arcCx: cx,
                arcCy: cy,
                arcRadius: r,
                arcStartAngle: a0,
                arcEndAngle: a1,
                arcClockwise: wrap < 0,
              },
            ],
          });
          setSelectedGraphicId(newId);
          setShapeDraft(null);
        }
        return;
      }

      if (activeTool === 'line') {
        if (!shapeDraft) {
          const cPt = getConstructPoint(pt, 'schematic');
          shapePointerDownPosRef.current = cPt;
          setShapeDraft({ x1: cPt.x, y1: cPt.y, x2: cPt.x, y2: cPt.y });
        } else {
          const cPt = getConstructPoint(pt, 'schematic', { x: shapeDraft.x1, y: shapeDraft.y1 });
          if (Math.hypot(cPt.x - shapeDraft.x1, cPt.y - shapeDraft.y1) > 2) {
            const newId = `gfx_${Date.now()}`;
            commitProject({
              ...project,
              graphics: [
                ...project.graphics,
                {
                  id: newId,
                  scope: 'schematic',
                  schematicPageId: activeSchPageId,
                  kind: 'line',
                  layer: 'outline',
                  x1: shapeDraft.x1,
                  y1: shapeDraft.y1,
                  x2: cPt.x,
                  y2: cPt.y,
                },
              ],
            });
            setSelectedGraphicId(newId);
          }
          shapePointerDownPosRef.current = null;
          setShapeDraft(null);
        }
        return;
      }

      // Rect & Circle: click & drag
      shapePointerDownPosRef.current = { x: sx, y: sy };
      setShapeDraft({ x1: sx, y1: sy, x2: sx, y2: sy });
      return;
    }

    // Wire tool or double-click empty canvas starts wiring, supports pin/port/mid-wire T-junctions & auto-cut
    if (activeTool === 'wire' || e.detail === 2) {
      if (activeTool !== 'wire') setActiveTool('wire');
      const schSnap = findNearestSchematicTarget(pt.x, pt.y);
      const wx = schSnap ? schSnap.x : sx;
      const wy = schSnap ? schSnap.y : sy;

      if (wirePoints.length === 0) {
        setWirePoints([{ x: wx, y: wy }]);
        setWireStartPin({
          instanceId: schSnap?.instanceId,
          pin: schSnap?.pin,
          netName: schSnap?.netName || `NET_${project.wires.length + 1}`,
        });
        if (schSnap) {
          flashBanner(`Wiring from ${schSnap.label} — click destination pin or existing wire`);
        }
      } else {
        const last = wirePoints[wirePoints.length - 1];
        const nextPts = straightenPolyline(
          [...wirePoints, { x: wx, y: last.y }, { x: wx, y: wy }],
          1.5
        );
        if (schSnap && nextPts.length >= 2) {
          // Reached pin, power port, or middle of an existing wire -> auto-cut & commit cleanly
          const netLabel = wireStartPin?.netName || schSnap.netName || `NET_${project.wires.length + 1}`;
          commitProject({
            ...project,
            wires: [
              ...project.wires,
              {
                id: `wire_${Date.now()}`,
                netName: netLabel,
                points: nextPts,
                fromInstanceId: wireStartPin?.instanceId,
                fromPin: wireStartPin?.pin,
                toInstanceId: schSnap.instanceId,
                toPin: schSnap.pin,
                schematicPageId: activeSchPageId,
              },
            ],
          });
          setWirePoints([]);
          setWireStartPin(null);
          flashBanner(`Wired to ${schSnap.label}`);
        } else {
          setWirePoints(nextPts);
        }
      }
      return;
    }

    // Default Select tool: start marquee drag on empty canvas
    setSelectedIds([]);
    setSelectedWireId(null);
    setSelectedGraphicId(null);
    setSelectedPowerPortId(null);
    setMarqueeState({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  };

  const handleSchematicPinClick = (
    e: React.MouseEvent,
    comp: PcbPlacedComponent,
    pinNumber: string | number,
    pinName: string,
    dx: number,
    dy: number
  ) => {
    e.stopPropagation();
    const rot = rotateOffset(dx, dy, comp.schRotation);
    const absX = comp.schX + rot.x;
    const absY = comp.schY + rot.y;

    if (wirePoints.length === 0) {
      setActiveTool('wire');
      setWirePoints([{ x: absX, y: absY }]);
      setWireStartPin({
        instanceId: comp.instanceId,
        pin: pinNumber,
        netName: pinName || `NET_${comp.designator}_${pinNumber}`,
      });
      flashBanner(`Wiring from ${comp.designator}.${pinNumber} (Right-click to release)`);
    } else {
      const last = wirePoints[wirePoints.length - 1];
      const finalPts = straightenPolyline(
        [...wirePoints, { x: absX, y: last.y }, { x: absX, y: absY }],
        1.5
      );
      commitProject({
        ...project,
        wires: [
          ...project.wires,
          {
            id: `wire_${Date.now()}`,
            netName: wireStartPin?.netName || pinName || `NET_${project.wires.length + 1}`,
            points: finalPts,
            fromInstanceId: wireStartPin?.instanceId,
            fromPin: wireStartPin?.pin,
            toInstanceId: comp.instanceId,
            toPin: pinNumber,
            schematicPageId: activeSchPageId,
          },
        ],
      });
      setWirePoints([]);
      setWireStartPin(null);
      flashBanner(`Connected to ${comp.designator}.${pinNumber}`);
    }
  };

  // PCB Pointer Handlers
  const handlePcbMouseDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 2) {
      e.preventDefault();
      if (tracePoints.length >= 2) {
        const draftTr = {
          id: `tr_${Date.now()}`,
          netName: activeTraceNet || 'NET',
          layer: activeLayer,
          widthMm: project.setup.traceWidthMm,
          cornerStyle: project.setup.traceCornerStyle || 'miter45',
          points: tracePoints,
        };
        const res = applySingleLayerJumpers(
          project.setup,
          [...project.traces, draftTr],
          project.vias
        );
        commitProject({ ...project, traces: res.traces, vias: res.vias });
      }
      if (activeTool === 'poly' && shapeDraft?.pts && shapeDraft.pts.length >= 2) {
        const finalPts = shapeDraft.pts;
        const newId = `gfx_${Date.now()}`;
        commitProject({
          ...project,
          graphics: [
            ...project.graphics,
            {
              id: newId,
              scope: 'pcb',
              kind: 'poly',
              layer: pcbBorderMode ? 'outline' : activeLayer,
              isBoardOutline: pcbBorderMode,
              x1: finalPts[0].x,
              y1: finalPts[0].y,
              x2: finalPts[finalPts.length - 1].x,
              y2: finalPts[finalPts.length - 1].y,
              points: finalPts,
              polyArcIndices: shapeDraft.arcIndices,
              isClosed: false,
            },
          ],
        });
        setSelectedGraphicId(newId);
      }
      routerStateMachineRef.current.resetToIdle();
      routerOverlayRef.current?.pushSnapshot(null);
      setTracePoints([]);
      setActiveTraceNet(null);
      lastTraceClickRef.current = null;
      setShapeDraft(null);
      lastPolyClickRef.current = null;
      setPendingPadPreset(null);
      setCarriedComponent(null);
      setLabelDragState(null);
      setMovingTraceId(null);
      setTraceDragState(null);
      setTraceActionMenu(null);
      setCompContextMenu(null);
      // Sticky tool mode: keep activeTool (trace, via, pcbBorderMode, zoneDrawTarget) active until Normal/Select is clicked
      return;
    }

    if (e.button !== 0) return;

    if (traceActionMenu) setTraceActionMenu(null);
    if (compContextMenu) setCompContextMenu(null);

    if (e.shiftKey && pcbScrollRef.current) {
      setPanState({
        scope: 'pcb',
        startClientX: e.clientX,
        startClientY: e.clientY,
        scrollLeft: pcbScrollRef.current.scrollLeft,
        scrollTop: pcbScrollRef.current.scrollTop,
      });
      return;
    }

    const pt = svgPointFromEvent(pcbSvgRef.current, e.clientX, e.clientY);
    const px = snapPcb(pt.x);
    const py = snapPcb(pt.y);

    if (activeTool === 'select' && movingTraceId) {
      const targetTr = project.traces.find(t => t.id === movingTraceId);
      if (targetTr && targetTr.points.length >= 2) {
        setTraceDragState({
          traceId: targetTr.id,
          startSvgX: pt.x,
          startSvgY: pt.y,
          origPoints: targetTr.points.map(p => ({ ...p })),
          pinStartFixed: isPointAnchoredToPin(targetTr.points[0]),
          pinEndFixed: isPointAnchoredToPin(targetTr.points[targetTr.points.length - 1]),
        });
        return;
      }
    }

    if (activeTool === 'place_component' && carriedComponent) {
      placeComponentAtCursor(carriedComponent, px, py, 'pcb');
      return;
    }

    // Place Custom Pad picked from Box 2/3 list
    if (activeTool === 'place_custom_pad' && pendingPadPreset) {
      const newPad: PcbCustomPad = {
        id: `cpad_${Date.now()}`,
        x: px,
        y: py,
        mountType: pendingPadPreset.mountType,
        shape: pendingPadPreset.shape,
        width: pendingPadPreset.lengthMm,
        height: pendingPadPreset.breadthMm,
        cornerRadiusPct: pendingPadPreset.radiusPct,
        chamferPct: pendingPadPreset.chamferPct,
        drillRadiusMm: pendingPadPreset.drillRadiusMm,
        layer: pendingPadPreset.mountType === 'tht' ? 'top' : activeLayer,
        label: pendingPadPreset.name,
        baseKind: pendingPadPreset.baseKind,
        addStitches: pendingPadPreset.addStitches,
        stitchCount: pendingPadPreset.stitchCount,
      };
      commitProject({
        ...project,
        customPads: [...project.customPads, newPad],
      });
      setSelectedPadId(newPad.id);
      return;
    }

    if (activeTool === 'via') {
      if (project.setup.boardMode === 'flexible' && project.setup.layerCount === 1) {
        flashBanner('Vias are not available in 1-layer Flexible PCB mode');
        return;
      }
      const newVia = {
        id: `via_${Date.now()}`,
        x: px,
        y: py,
        drillMm: project.setup.viaDrillMm,
        outerMm: project.setup.viaDrillMm * 2.1,
      };
      commitProject({
        ...project,
        vias: [...project.vias, newVia],
      });
      setSelectedViaIds([newVia.id]);
      return;
    }

    if (activeTool === 'text') {
      setTextEditorState({ isOpen: true, scope: 'pcb', x: px, y: py });
      return;
    }
    if (activeTool === 'dimension') {
      if (!shapeDraft) {
        shapePointerDownPosRef.current = { x: px, y: py };
        setShapeDraft({ x1: px, y1: py, x2: px, y2: py });
      } else {
        const lenMm = Math.hypot(px - shapeDraft.x1, py - shapeDraft.y1);
        if (lenMm > 0.5) {
          const newId = `gfx_${Date.now()}`;
          commitProject({
            ...project,
            graphics: [
              ...project.graphics,
              {
                id: newId,
                scope: 'pcb',
                kind: 'dimension',
                layer: 'silkTop',
                x1: shapeDraft.x1,
                y1: shapeDraft.y1,
                x2: px,
                y2: py,
                text: `${lenMm.toFixed(1)}mm`,
              },
            ],
          });
          setSelectedGraphicId(newId);
        }
        setShapeDraft(null);
        shapePointerDownPosRef.current = null;
      }
      return;
    }

    // Power Plane Zone Draw or Shape / Silkscreen / Board Outline Draw
    if (
      activeTool === 'rect' ||
      activeTool === 'circle' ||
      activeTool === 'arc' ||
      activeTool === 'line' ||
      activeTool === 'poly'
    ) {
      if (activeTool === 'poly') {
        const now = Date.now();
        const pts = shapeDraft?.pts || [];
        const origin = pts.length > 0 ? pts[pts.length - 1] : undefined;
        const cPt = getConstructPoint(pt, 'pcb', origin, pts);
        const prev = lastPolyClickRef.current;
        const isClosingToStart =
          pts.length >= 3 && Math.hypot(cPt.x - pts[0].x, cPt.y - pts[0].y) < Math.max(0.8, 1.4 / Math.max(0.4, pcbZoom));
        const isDbl =
          e.detail >= 2 ||
          (prev !== null && now - prev.time < 420 && Math.hypot(cPt.x - prev.x, cPt.y - prev.y) < 1.5);

        if ((isClosingToStart || isDbl) && pts.length >= 2) {
          const tail = pts[pts.length - 1];
          const finalPts =
            isClosingToStart || Math.hypot(cPt.x - tail.x, cPt.y - tail.y) < 0.08
              ? pts
              : [...pts, cPt];
          if (zoneDrawTarget && finalPts.length >= 3) {
            const xs = finalPts.map(p => p.x);
            const ys = finalPts.map(p => p.y);
            setPendingZoneRect({
              x: Math.min(...xs),
              y: Math.min(...ys),
              width: Math.max(...xs) - Math.min(...xs),
              height: Math.max(...ys) - Math.min(...ys),
              shapeKind: 'poly',
              points: finalPts,
            });
          } else {
            const newId = `gfx_${now}`;
            commitProject({
              ...project,
              graphics: [
                ...project.graphics,
                {
                  id: newId,
                  scope: 'pcb',
                  kind: 'poly',
                  layer: pcbBorderMode ? 'outline' : activeLayer,
                  isBoardOutline: pcbBorderMode,
                  x1: finalPts[0].x,
                  y1: finalPts[0].y,
                  x2: finalPts[finalPts.length - 1].x,
                  y2: finalPts[finalPts.length - 1].y,
                  points: finalPts,
                  polyArcIndices: shapeDraft?.arcIndices,
                  isClosed: isClosingToStart,
                },
              ],
            });
            setSelectedGraphicId(newId);
            if (isClosingToStart) flashBanner('Closed polyline shape created');
          }
          setShapeDraft(null);
          lastPolyClickRef.current = null;
        } else {
          lastPolyClickRef.current = { time: now, x: cPt.x, y: cPt.y };
          setShapeDraft({
            x1: cPt.x,
            y1: cPt.y,
            x2: cPt.x,
            y2: cPt.y,
            pts: [...pts, cPt],
            arcIndices: shapeDraft?.arcIndices,
          });
        }
        return;
      }

      if (activeTool === 'arc') {
        const cPt = getConstructPoint(pt, 'pcb');
        if (!shapeDraft) {
          setShapeDraft({
            x1: cPt.x,
            y1: cPt.y,
            x2: cPt.x,
            y2: cPt.y,
            arcStep: 'radius',
            arcCx: cPt.x,
            arcCy: cPt.y,
            arcRadius: 0,
          });
        } else if (shapeDraft.arcStep === 'radius') {
          const cx = shapeDraft.arcCx ?? shapeDraft.x1;
          const cy = shapeDraft.arcCy ?? shapeDraft.y1;
          const r = Math.max(0.5, Math.hypot(cPt.x - cx, cPt.y - cy));
          const a0 = Math.atan2(cPt.y - cy, cPt.x - cx);
          const ax1 = cx + Math.cos(a0) * r;
          const ay1 = cy + Math.sin(a0) * r;
          setShapeDraft({
            x1: ax1,
            y1: ay1,
            x2: ax1,
            y2: ay1,
            arcStep: 'sweep',
            arcCx: cx,
            arcCy: cy,
            arcRadius: r,
            arcStartAngle: a0,
            arcEndAngle: a0,
            arcClockwise: false,
          });
        } else {
          const cx = shapeDraft.arcCx ?? shapeDraft.x1;
          const cy = shapeDraft.arcCy ?? shapeDraft.y1;
          const r = shapeDraft.arcRadius ?? 5;
          const a0 = shapeDraft.arcStartAngle ?? 0;
          const a1 = Math.atan2(cPt.y - cy, cPt.x - cx);
          let wrap = a1 - a0;
          while (wrap > Math.PI) wrap -= Math.PI * 2;
          while (wrap <= -Math.PI) wrap += Math.PI * 2;
          const ex = cx + Math.cos(a1) * r;
          const ey = cy + Math.sin(a1) * r;
          const newId = `gfx_${Date.now()}`;
          commitProject({
            ...project,
            graphics: [
              ...project.graphics,
              {
                id: newId,
                scope: 'pcb',
                kind: 'arc',
                layer: pcbBorderMode ? 'outline' : activeLayer,
                isBoardOutline: pcbBorderMode,
                x1: shapeDraft.x1,
                y1: shapeDraft.y1,
                x2: ex,
                y2: ey,
                arcCx: cx,
                arcCy: cy,
                arcRadius: r,
                arcStartAngle: a0,
                arcEndAngle: a1,
                arcClockwise: wrap < 0,
              },
            ],
          });
          setSelectedGraphicId(newId);
          setShapeDraft(null);
        }
        return;
      }

      if (activeTool === 'line') {
        if (!shapeDraft) {
          const cPt = getConstructPoint(pt, 'pcb');
          shapePointerDownPosRef.current = cPt;
          setShapeDraft({ x1: cPt.x, y1: cPt.y, x2: cPt.x, y2: cPt.y });
        } else {
          const cPt = getConstructPoint(pt, 'pcb', { x: shapeDraft.x1, y: shapeDraft.y1 });
          if (Math.hypot(cPt.x - shapeDraft.x1, cPt.y - shapeDraft.y1) > 0.25) {
            const newId = `gfx_${Date.now()}`;
            commitProject({
              ...project,
              graphics: [
                ...project.graphics,
                {
                  id: newId,
                  scope: 'pcb',
                  kind: 'line',
                  layer: pcbBorderMode ? 'outline' : activeLayer,
                  isBoardOutline: pcbBorderMode,
                  x1: shapeDraft.x1,
                  y1: shapeDraft.y1,
                  x2: cPt.x,
                  y2: cPt.y,
                },
              ],
            });
            setSelectedGraphicId(newId);
          }
          shapePointerDownPosRef.current = null;
          setShapeDraft(null);
        }
        return;
      }

      // Click-drag start for box / circle
      shapePointerDownPosRef.current = { x: px, y: py };
      setShapeDraft({ x1: px, y1: py, x2: px, y2: py });
      return;
    }

    // PCB Copper Trace Routing (Clearance-aware hugging + R-Tree guard + double-click via + weaving A* Enter)
    if (activeTool === 'trace') {
      const now = Date.now();
      const rm = routerStateMachineRef.current;
      const traceSnapStep = 0.05;
      const softPx = Number((Math.round(pt.x / traceSnapStep) * traceSnapStep).toFixed(3));
      const softPy = Number((Math.round(pt.y / traceSnapStep) * traceSnapStep).toFixed(3));
      const snapCands = getFullSnapCandidates(pt);
      const padSnap = findNearestPadSnap(
        pt.x,
        pt.y,
        tracePoints.length > 0 ? 0.95 : 1.45,
        true,
        activeLayer,
        tracePoints.length > 0 ? activeTraceNet : null
      );
      const tx = padSnap ? padSnap.x : softPx;
      const ty = padSnap ? padSnap.y : softPy;

      const prevClick = lastTraceClickRef.current;
      const isDoubleClick =
        e.detail >= 2 ||
        (prevClick !== null &&
          now - prevClick.time < 420 &&
          Math.hypot(tx - prevClick.x, ty - prevClick.y) < 1.5);

      if (isDoubleClick && (tracePoints.length > 0 || prevClick?.committedTraceId)) {
        const rmLastValid = rm.getSnapshot().lastValidEndPoint;
        const viaPos = prevClick
          ? { x: prevClick.x, y: prevClick.y }
          : rmLastValid
          ? { x: rmLastValid.x, y: rmLastValid.y }
          : { x: tx, y: ty };
        const viaNet =
          (isSpecificNetName(activeTraceNet) ? activeTraceNet : null) ||
          prevClick?.netName ||
          (padSnap && isSpecificNetName(padSnap.netName) ? padSnap.netName : null) ||
          'NET';
        lastTraceClickRef.current = null;
        const vId = `via_${now}`;
        const activeCopperIds = project.setup.layers
          .filter(l => isCopperLayerId(l.id))
          .map(l => l.id);
        const curCopperIdx = activeCopperIds.indexOf(activeLayer);
        const nextLayer: PcbLayerId =
          activeCopperIds.length >= 2
            ? activeCopperIds[(curCopperIdx + 1 + activeCopperIds.length) % activeCopperIds.length]
            : activeLayer === 'bottom'
            ? 'top'
            : 'bottom';
        const newVia = {
          id: vId,
          x: viaPos.x,
          y: viaPos.y,
          drillMm: project.setup.viaDrillMm,
          outerMm: project.setup.viaDrillMm * 2.1,
          netName: viaNet,
        };
        const cornerStyle = project.setup.traceCornerStyle || 'miter45';
        const traceClear = project.setup.traceToTraceClearanceMm ?? project.setup.clearanceMm ?? 0.2;

        if (prevClick?.committedTraceId) {
          commitProject({
            ...project,
            vias: [...project.vias, newVia],
          });
        } else if (tracePoints.length >= 2) {
          const lastPt = tracePoints[tracePoints.length - 1];
          let extraSeg: Point2D[] = [];
          if (Math.hypot(viaPos.x - lastPt.x, viaPos.y - lastPt.y) > 0.08) {
            const guardedSeg = route_segment(
              lastPt,
              viaPos,
              activeLayer,
              viaNet,
              project.setup.traceWidthMm,
              traceClear,
              cornerStyle,
              lastPt,
              copperSpatialIndex,
              tracePoints[0],
              null
            );
            if (!guardedSeg.blocked && guardedSeg.points.length >= 2) {
              extraSeg = guardedSeg.points.slice(1);
            }
          }
          const fullPts = straightenPolyline([...tracePoints, ...extraSeg], 0.1);
          commitProject({
            ...project,
            traces: [
              ...project.traces,
              {
                id: `tr_${now}`,
                netName: viaNet,
                layer: activeLayer,
                widthMm: project.setup.traceWidthMm,
                cornerStyle,
                points: fullPts,
              },
            ],
            vias: [...project.vias, newVia],
          });
        } else {
          const onlyPt = tracePoints[0];
          const distFromStart = Math.hypot(viaPos.x - onlyPt.x, viaPos.y - onlyPt.y);
          const guardedSeg =
            distFromStart > 0.12
              ? route_segment(
                  onlyPt,
                  viaPos,
                  activeLayer,
                  viaNet,
                  project.setup.traceWidthMm,
                  traceClear,
                  cornerStyle,
                  onlyPt,
                  copperSpatialIndex,
                  onlyPt,
                  null
                )
              : null;
          if (guardedSeg && !guardedSeg.blocked && guardedSeg.points.length >= 2) {
            commitProject({
              ...project,
              traces: [
                ...project.traces,
                {
                  id: `tr_${now}`,
                  netName: viaNet,
                  layer: activeLayer,
                  widthMm: project.setup.traceWidthMm,
                  cornerStyle,
                  points: straightenPolyline(guardedSeg.points, 0.1),
                },
              ],
              vias: [...project.vias, newVia],
            });
          } else {
            commitProject({
              ...project,
              vias: [...project.vias, newVia],
            });
          }
        }

        setActiveLayer(nextLayer);
        setActiveTraceNet(viaNet);
        setTracePoints([viaPos]);
        rm.syncExternalDraft([viaPos], nextLayer, viaNet);
        routerOverlayRef.current?.pushSnapshot(rm.getSnapshot());
        setSelectedViaIds([vId]);
        const nextLayerName =
          project.setup.layers.find(l => l.id === nextLayer)?.name || nextLayer;
        flashBanner(
          `Created Via & switched to ${nextLayerName} (routing remains active)`
        );
        return;
      }

      rm.syncExternalDraft(tracePoints, activeLayer, activeTraceNet);
      const commitRes = rm.tryCommitVertex({
        clickPt: pt,
        snappedClickPt: { x: softPx, y: softPy },
        snapCandidates: snapCands,
        spatialIndex: copperSpatialIndex,
        options: {
          traceWidthMm: project.setup.traceWidthMm,
          clearanceMm: project.setup.traceToTraceClearanceMm ?? project.setup.clearanceMm ?? 0.2,
          cornerStyle: project.setup.traceCornerStyle || 'miter45',
        },
      });

      if (commitRes.blocked) {
        routerOverlayRef.current?.pushSnapshot(rm.getSnapshot());
        flashBanner('Auto-guard blocked: segment violates copper clearance with neighboring pin/trace');
        return;
      }

      if (!commitRes.accepted) {
        lastTraceClickRef.current = { time: now, x: tx, y: ty, netName: activeTraceNet || undefined };
        return;
      }

      if (tracePoints.length === 0) {
        setTracePoints(commitRes.points);
        const startNet = padSnap ? padSnap.netName : 'NET';
        lastTraceClickRef.current = {
          time: now,
          x: commitRes.points[0].x,
          y: commitRes.points[0].y,
          netName: startNet,
        };
        if (padSnap) {
          setActiveTraceNet(padSnap.netName);
          flashBanner(`Routing ${padSnap.label} — click destination, double-click to drop Via, or press Enter`);
        } else {
          setActiveTraceNet('NET');
        }
        routerOverlayRef.current?.pushSnapshot(rm.getSnapshot());
      } else if (commitRes.finishedToSnap && commitRes.points.length >= 2) {
        const netLabel =
          activeTraceNet && activeTraceNet !== 'NET' && activeTraceNet !== 'VIA'
            ? activeTraceNet
            : commitRes.finishedToSnap.netName;
        const trId = `tr_${now}`;
        const traceClearMm = project.setup.traceToTraceClearanceMm ?? project.setup.clearanceMm ?? 0.2;
        const finalPoints =
          delayLineTargetMm && delayLineTargetMm > 0
            ? applyDelayLineMeander(commitRes.points, delayLineTargetMm, project.setup.traceWidthMm, traceClearMm)
            : commitRes.points;
        const newTraceObj = {
          id: trId,
          netName: netLabel || 'NET',
          layer: activeLayer,
          widthMm: project.setup.traceWidthMm,
          cornerStyle: project.setup.traceCornerStyle || 'miter45',
          points: finalPoints,
        };
        const baseExisting = pushModeActive
          ? applyPushModeToTraces(newTraceObj, project.traces, traceClearMm, isPointAnchoredToPin)
          : project.traces;
        const rawTraces = [...baseExisting, newTraceObj];
        const jRes = applySingleLayerJumpers(project.setup, rawTraces, project.vias);
        commitProject({
          ...project,
          traces: jRes.traces,
          vias: jRes.vias,
        });
        rm.resetToIdle();
        routerOverlayRef.current?.pushSnapshot(null);
        setTracePoints([]);
        setActiveTraceNet(null);
        lastTraceClickRef.current = {
          time: now,
          x: commitRes.finishedToSnap.x,
          y: commitRes.finishedToSnap.y,
          committedTraceId: trId,
          netName: netLabel || 'NET',
        };
        flashBanner(
          project.setup.boardMode === 'single_layer' && activeLayer === 'top'
            ? `Converted top trace to bare jump wire (${jRes.traces.find(t => t.id === trId)?.jumperRef || 'J1'})`
            : `Routed ${netLabel || 'track'} to ${commitRes.finishedToSnap.label}`
        );
      } else {
        setTracePoints(commitRes.points);
        const endPt = commitRes.points[commitRes.points.length - 1];
        lastTraceClickRef.current = {
          time: now,
          x: endPt.x,
          y: endPt.y,
          netName: activeTraceNet || undefined,
        };
        routerOverlayRef.current?.pushSnapshot(rm.getSnapshot());
      }
      return;
    }

    setSelectedIds([]);
    setSelectedPadId(null);
    setSelectedViaIds([]);
    setSelectedZoneId(null);
    setSelectedTraceId(null);
    setSelectedGraphicId(null);
    setMarqueeState({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  };

  // Shared Pointer Move across Schematic / PCB
  const handleCanvasPointerMove = (
    e: React.PointerEvent<SVGSVGElement>,
    scope: 'schematic' | 'pcb'
  ) => {
    const svg = scope === 'schematic' ? schSvgRef.current : pcbSvgRef.current;

    if (panState) {
      const container = scope === 'schematic' ? schScrollRef.current : pcbScrollRef.current;
      if (container) {
        container.scrollLeft = panState.scrollLeft - (e.clientX - panState.startClientX);
        container.scrollTop = panState.scrollTop - (e.clientY - panState.startClientY);
      }
      return;
    }

    // High-FPS two-layer trace routing path: soft sub-grid snap + decoupled rAF overlay (zero board re-renders!)
    if (
      scope === 'pcb' &&
      activeTool === 'trace' &&
      !dragMoveState &&
      !labelDragState &&
      !padDragState &&
      !viaDragState &&
      !traceDragState &&
      !graphicDragState &&
      !marqueeState &&
      !shapeDraft
    ) {
      const rm = routerStateMachineRef.current;
      if (rm.shouldSkipPointerMove(e.clientX, e.clientY)) return;
      const ptTrace = svgPointFromEvent(svg, e.clientX, e.clientY);
      const traceSnapStep = 0.05;
      const softSnapped = {
        x: Number((Math.round(ptTrace.x / traceSnapStep) * traceSnapStep).toFixed(3)),
        y: Number((Math.round(ptTrace.y / traceSnapStep) * traceSnapStep).toFixed(3)),
      };
      const startPt = tracePoints[0];
      const tailPt = tracePoints[tracePoints.length - 1];
      const autoTarget =
        startPt && tailPt ? findAutoGhostTarget(startPt, tailPt, activeTraceNet, activeLayer) : null;
      const snapshot = rm.updatePointer({
        cursorSvg: ptTrace,
        snappedCursorSvg: softSnapped,
        snapCandidates: getFullSnapCandidates(ptTrace),
        hoverSnapRadius: 1.45,
        targetAutoCandidate: autoTarget,
        spatialIndex: copperSpatialIndex,
        options: {
          traceWidthMm: project.setup.traceWidthMm,
          clearanceMm: project.setup.traceToTraceClearanceMm ?? project.setup.clearanceMm ?? 0.2,
          cornerStyle: project.setup.traceCornerStyle || 'miter45',
        },
      });
      routerOverlayRef.current?.pushSnapshot(snapshot);
      return;
    }

    const pt = svgPointFromEvent(svg, e.clientX, e.clientY);
    const needsCursorPreview =
      wirePoints.length > 0 ||
      Boolean(shapeDraft) ||
      Boolean(carriedComponent) ||
      Boolean(pendingPadPreset) ||
      activeTool === 'wire' ||
      activeTool === 'pin_wire' ||
      activeTool === 'vcc' ||
      activeTool === 'gnd' ||
      activeTool === 'net_tie' ||
      activeTool === 'via' ||
      activeTool === 'place_component' ||
      activeTool === 'place_custom_pad' ||
      (multiRouteActive && multiRouteOrigins.length > 0);
    if (needsCursorPreview) {
      pendingMouseSvgRef.current = pt;
      if (mouseSvgRafRef.current === null) {
        mouseSvgRafRef.current = requestAnimationFrame(() => {
          mouseSvgRafRef.current = null;
          if (pendingMouseSvgRef.current) {
            setMouseSvgPos(pendingMouseSvgRef.current);
          }
        });
      }
    }

    if (labelDragState) {
      const localDelta = rotateOffset(
        pt.x - labelDragState.startSvgX,
        pt.y - labelDragState.startSvgY,
        -labelDragState.rotationDeg
      );
      const nextDx = Number((labelDragState.origDx + localDelta.x).toFixed(2));
      const nextDy = Number((labelDragState.origDy + localDelta.y).toFixed(2));
      onChangeProject({
        ...project,
        components: project.components.map(c => {
          if (c.instanceId !== labelDragState.instanceId) return c;
          if (labelDragState.field === 'schRef') return { ...c, schRefDx: nextDx, schRefDy: nextDy };
          if (labelDragState.field === 'schVal') return { ...c, schValDx: nextDx, schValDy: nextDy };
          if (labelDragState.field === 'pcbVal') return { ...c, pcbValDx: nextDx, pcbValDy: nextDy };
          return { ...c, pcbRefDx: nextDx, pcbRefDy: nextDy };
        }),
      });
      return;
    }

    if (powerPortDragState && scope === 'schematic') {
      const dx = pt.x - powerPortDragState.startSvgX;
      const dy = pt.y - powerPortDragState.startSvgY;
      onChangeProject({
        ...project,
        powerPorts: project.powerPorts.map(p =>
          p.id === powerPortDragState.portId
            ? {
                ...p,
                x: snapSch(powerPortDragState.origX + dx),
                y: snapSch(powerPortDragState.origY + dy),
              }
            : p
        ),
      });
      return;
    }

    if (wireDragState && scope === 'schematic') {
      const dx = snapSch(pt.x - wireDragState.startSvgX);
      const dy = snapSch(pt.y - wireDragState.startSvgY);
      onChangeProject({
        ...project,
        wires: project.wires.map(w =>
          w.id === wireDragState.wireId
            ? {
                ...w,
                points: wireDragState.origPoints.map(op => ({
                  x: snapSch(op.x + dx),
                  y: snapSch(op.y + dy),
                })),
              }
            : w
        ),
      });
      return;
    }

    if (dragMoveState) {
      // Handled by global window rAF listener for zero-lag 60fps dragging
      return;
    }

    if (padDragState && scope === 'pcb') {
      const dx = pt.x - padDragState.startSvgX;
      const dy = pt.y - padDragState.startSvgY;
      if (padDragRef.current) {
        padDragRef.current.dx = dx;
        padDragRef.current.dy = dy;
      }
      const el = customPadRefs.current.get(padDragState.padId);
      if (el) {
        el.setAttribute(
          'transform',
          `translate(${snapPcb(padDragState.origX + dx)}, ${snapPcb(padDragState.origY + dy)})`
        );
      }
      return;
    }

    if (viaDragState && scope === 'pcb') {
      const dx = pt.x - viaDragState.startSvgX;
      const dy = pt.y - viaDragState.startSvgY;
      if (viaDragRef.current) {
        viaDragRef.current.dx = dx;
        viaDragRef.current.dy = dy;
      }
      for (const ov of viaDragState.origVias) {
        const el = viaGroupRefs.current.get(ov.id);
        if (el) {
          el.setAttribute('transform', `translate(${snapPcb(ov.x + dx)}, ${snapPcb(ov.y + dy)})`);
        }
      }
      return;
    }

    if (traceDragState && scope === 'pcb') {
      const dx = snapPcb(pt.x - traceDragState.startSvgX);
      const dy = snapPcb(pt.y - traceDragState.startSvgY);
      const orig = traceDragState.origPoints;
      const { pinStartFixed, pinEndFixed, segmentIndex, cornerIndex, isHorizSeg } = traceDragState;
      let adjustedPts: Array<{ x: number; y: number }>;

      if (typeof cornerIndex === 'number' && cornerIndex > 0 && cornerIndex < orig.length - 1) {
        adjustedPts = orig.map((op, idx) =>
          idx === cornerIndex
            ? { x: Number((op.x + dx).toFixed(3)), y: Number((op.y + dy).toFixed(3)) }
            : op
        );
      } else if (typeof segmentIndex === 'number' && segmentIndex >= 0 && segmentIndex < orig.length - 1) {
        adjustedPts = orig.map((op, idx) => {
          const isStart = idx === segmentIndex;
          const isEnd = idx === segmentIndex + 1;
          if (!isStart && !isEnd) return op;
          if (idx === 0 && pinStartFixed) return op;
          if (idx === orig.length - 1 && pinEndFixed) return op;
          return isHorizSeg
            ? { x: op.x, y: Number((op.y + dy).toFixed(3)) }
            : { x: Number((op.x + dx).toFixed(3)), y: op.y };
        });
      } else if (orig.length === 2 && (pinStartFixed || pinEndFixed)) {
        const p0 = orig[0];
        const p1 = orig[1];
        if (pinStartFixed && pinEndFixed) {
          adjustedPts = [
            p0,
            {
              x: Number((p0.x + (p1.x - p0.x) * 0.28 + dx).toFixed(3)),
              y: Number((p0.y + (p1.y - p0.y) * 0.28 + dy).toFixed(3)),
            },
            {
              x: Number((p0.x + (p1.x - p0.x) * 0.72 + dx).toFixed(3)),
              y: Number((p0.y + (p1.y - p0.y) * 0.72 + dy).toFixed(3)),
            },
            p1,
          ];
        } else if (pinStartFixed) {
          adjustedPts = [
            p0,
            { x: Number((p1.x + dx).toFixed(3)), y: Number((p1.y + dy).toFixed(3)) },
          ];
        } else {
          adjustedPts = [
            { x: Number((p0.x + dx).toFixed(3)), y: Number((p0.y + dy).toFixed(3)) },
            p1,
          ];
        }
      } else {
        adjustedPts = orig.map((op, idx) => {
          if (idx === 0 && pinStartFixed) return op;
          if (idx === orig.length - 1 && pinEndFixed) return op;
          return {
            x: Number((op.x + dx).toFixed(3)),
            y: Number((op.y + dy).toFixed(3)),
          };
        });
      }

      onChangeProject({
        ...project,
        traces: project.traces.map(tr =>
          tr.id === traceDragState.traceId
            ? { ...tr, points: adjustedPts }
            : tr
        ),
      });
      return;
    }

    if (graphicDragState) {
      const snapFn = scope === 'schematic' ? snapSch : snapPcb;
      const dx = snapFn(pt.x - graphicDragState.startSvgX);
      const dy = snapFn(pt.y - graphicDragState.startSvgY);
      onChangeProject({
        ...project,
        graphics: project.graphics.map(g => {
          if (g.id !== graphicDragState.graphicId) return g;
          if (graphicDragState.mode === 'move') {
            const movedPts = graphicDragState.origPoints
              ? graphicDragState.origPoints.map(p => ({ x: snapFn(p.x + dx), y: snapFn(p.y + dy) }))
              : g.points;
            return {
              ...g,
              x1: snapFn(graphicDragState.origX1 + dx),
              y1: snapFn(graphicDragState.origY1 + dy),
              x2: snapFn(graphicDragState.origX2 + dx),
              y2: snapFn(graphicDragState.origY2 + dy),
              points: movedPts,
              arcCx: graphicDragState.origArcCx !== undefined ? snapFn(graphicDragState.origArcCx + dx) : g.arcCx,
              arcCy: graphicDragState.origArcCy !== undefined ? snapFn(graphicDragState.origArcCy + dy) : g.arcCy,
            };
          }
          if (graphicDragState.mode === 'poly_pt' && graphicDragState.origPoints && graphicDragState.pointIndex !== undefined) {
            const nextPts = graphicDragState.origPoints.map((p, idx) =>
              idx === graphicDragState.pointIndex ? { x: snapFn(p.x + dx), y: snapFn(p.y + dy) } : p
            );
            return {
              ...g,
              points: nextPts,
              x1: nextPts[0].x,
              y1: nextPts[0].y,
              x2: nextPts[nextPts.length - 1].x,
              y2: nextPts[nextPts.length - 1].y,
            };
          }
          if ((graphicDragState.mode === 'arc_start' || graphicDragState.mode === 'arc_end') && g.arcCx !== undefined && g.arcCy !== undefined && g.arcRadius !== undefined) {
            const cx = g.arcCx;
            const cy = g.arcCy;
            const r = g.arcRadius;
            const a = Math.atan2(pt.y - cy, pt.x - cx);
            const pxOnArc = cx + Math.cos(a) * r;
            const pyOnArc = cy + Math.sin(a) * r;
            return graphicDragState.mode === 'arc_start'
              ? { ...g, x1: pxOnArc, y1: pyOnArc, arcStartAngle: a }
              : { ...g, x2: pxOnArc, y2: pyOnArc, arcEndAngle: a };
          }
          if (graphicDragState.mode === 'circle_r') {
            const newR = Math.max(scope === 'pcb' ? 0.3 : 3, Math.hypot(pt.x - g.x1, pt.y - g.y1));
            const ang = Math.atan2(pt.y - g.y1, pt.x - g.x1);
            return {
              ...g,
              x2: Number((g.x1 + Math.cos(ang) * newR).toFixed(3)),
              y2: Number((g.y1 + Math.sin(ang) * newR).toFixed(3)),
            };
          }
          if (
            graphicDragState.mode === 'edge_l' ||
            graphicDragState.mode === 'edge_r' ||
            graphicDragState.mode === 'edge_t' ||
            graphicDragState.mode === 'edge_b' ||
            graphicDragState.mode === 'corner_tl' ||
            graphicDragState.mode === 'corner_tr' ||
            graphicDragState.mode === 'corner_bl' ||
            graphicDragState.mode === 'corner_br'
          ) {
            let minX = Math.min(graphicDragState.origX1, graphicDragState.origX2);
            let maxX = Math.max(graphicDragState.origX1, graphicDragState.origX2);
            let minY = Math.min(graphicDragState.origY1, graphicDragState.origY2);
            let maxY = Math.max(graphicDragState.origY1, graphicDragState.origY2);
            const minSize = scope === 'pcb' ? 0.5 : 6;
            const m = graphicDragState.mode;
            if (m === 'edge_l' || m === 'corner_tl' || m === 'corner_bl') {
              minX = Math.min(maxX - minSize, snapFn(minX + dx));
            }
            if (m === 'edge_r' || m === 'corner_tr' || m === 'corner_br') {
              maxX = Math.max(minX + minSize, snapFn(maxX + dx));
            }
            if (m === 'edge_t' || m === 'corner_tl' || m === 'corner_tr') {
              minY = Math.min(maxY - minSize, snapFn(minY + dy));
            }
            if (m === 'edge_b' || m === 'corner_bl' || m === 'corner_br') {
              maxY = Math.max(minY + minSize, snapFn(maxY + dy));
            }
            return { ...g, x1: minX, y1: minY, x2: maxX, y2: maxY };
          }
          if (graphicDragState.mode === 'p1') {
            return {
              ...g,
              x1: snapFn(graphicDragState.origX1 + dx),
              y1: snapFn(graphicDragState.origY1 + dy),
            };
          }
          return {
            ...g,
            x2: snapFn(graphicDragState.origX2 + dx),
            y2: snapFn(graphicDragState.origY2 + dy),
          };
        }),
      });
      return;
    }

    if (marqueeState) {
      setMarqueeState(prev => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
      return;
    }

    if (shapeDraft && activeTool !== 'poly') {
      if (activeTool === 'arc') {
        const cPt = getConstructPoint(pt, scope);
        if (shapeDraft.arcStep === 'radius') {
          const cx = shapeDraft.arcCx ?? shapeDraft.x1;
          const cy = shapeDraft.arcCy ?? shapeDraft.y1;
          setShapeDraft(prev =>
            prev
              ? {
                  ...prev,
                  x2: cPt.x,
                  y2: cPt.y,
                  arcRadius: Math.hypot(cPt.x - cx, cPt.y - cy),
                }
              : null
          );
        } else if (shapeDraft.arcStep === 'sweep') {
          const cx = shapeDraft.arcCx ?? shapeDraft.x1;
          const cy = shapeDraft.arcCy ?? shapeDraft.y1;
          const r = shapeDraft.arcRadius ?? 5;
          const a0 = shapeDraft.arcStartAngle ?? 0;
          const a1 = Math.atan2(cPt.y - cy, cPt.x - cx);
          let wrap = a1 - a0;
          while (wrap > Math.PI) wrap -= Math.PI * 2;
          while (wrap <= -Math.PI) wrap += Math.PI * 2;
          setShapeDraft(prev =>
            prev
              ? {
                  ...prev,
                  x2: cx + Math.cos(a1) * r,
                  y2: cy + Math.sin(a1) * r,
                  arcEndAngle: a1,
                  arcClockwise: wrap < 0,
                }
              : null
          );
        }
        return;
      }

      const origin = activeTool === 'line' ? { x: shapeDraft.x1, y: shapeDraft.y1 } : undefined;
      const cPt = getConstructPoint(pt, scope, origin);
      setShapeDraft(prev => (prev ? { ...prev, x2: cPt.x, y2: cPt.y } : null));
    }
  };

  const handleCanvasPointerUp = (scope: 'schematic' | 'pcb') => {
    if (panState) {
      setPanState(null);
      return;
    }

    if (labelDragState) {
      setLabelDragState(null);
      commitProject(project);
      return;
    }

    if (powerPortDragState) {
      setPowerPortDragState(null);
      commitProject(project);
      return;
    }

    if (wireDragState) {
      setWireDragState(null);
      commitProject(project);
      return;
    }

    if (dragMoveState) {
      // Finalized cleanly by global window pointerup listener
      return;
    }

    if (padDragState) {
      const dx = padDragRef.current?.dx ?? 0;
      const dy = padDragRef.current?.dy ?? 0;
      setPadDragState(null);
      if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
        commitProject({
          ...project,
          customPads: project.customPads.map(cp =>
            cp.id === padDragState.padId
              ? { ...cp, x: snapPcb(padDragState.origX + dx), y: snapPcb(padDragState.origY + dy) }
              : cp
          ),
        });
      }
      return;
    }

    if (viaDragState) {
      const dx = viaDragRef.current?.dx ?? 0;
      const dy = viaDragRef.current?.dy ?? 0;
      setViaDragState(null);
      if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
        commitProject({
          ...project,
          vias: project.vias.map(v => {
            const orig = viaDragState.origVias.find(ov => ov.id === v.id);
            return orig ? { ...v, x: snapPcb(orig.x + dx), y: snapPcb(orig.y + dy) } : v;
          }),
        });
      }
      return;
    }

    if (traceDragState) {
      setTraceDragState(null);
      setMovingTraceId(null);
      commitProject(project);
      flashBanner('Trace relocated');
      return;
    }

    if (graphicDragState) {
      setGraphicDragState(null);
      commitProject(project);
      return;
    }

    if (marqueeState) {
      const minX = Math.min(marqueeState.x1, marqueeState.x2);
      const maxX = Math.max(marqueeState.x1, marqueeState.x2);
      const minY = Math.min(marqueeState.y1, marqueeState.y2);
      const maxY = Math.max(marqueeState.y1, marqueeState.y2);
      if (maxX - minX > 2 || maxY - minY > 2) {
        const inside = project.components
          .filter(c => {
            if (scope === 'schematic' && (c.schematicPageId || defaultSchPageId) !== activeSchPageId) {
              return false;
            }
            const cx = scope === 'schematic' ? c.schX : c.pcbX;
            const cy = scope === 'schematic' ? c.schY : c.pcbY;
            return cx >= minX && cx <= maxX && cy >= minY && cy <= maxY;
          })
          .map(c => c.instanceId);
        setSelectedIds(inside);
      }
      setMarqueeState(null);
      return;
    }

    // Complete drag-created Line or Yellow Meter Rule (dimension) on either Schematic or PCB
    if (shapeDraft && (activeTool === 'line' || activeTool === 'dimension') && shapePointerDownPosRef.current) {
      const minDrag = scope === 'pcb' ? 0.65 : 6;
      const dist = Math.hypot(shapeDraft.x2 - shapeDraft.x1, shapeDraft.y2 - shapeDraft.y1);
      if (dist > minDrag) {
        const newId = `gfx_${Date.now()}`;
        commitProject({
          ...project,
          graphics: [
            ...project.graphics,
            {
              id: newId,
              scope,
              schematicPageId: scope === 'schematic' ? activeSchPageId : undefined,
              kind: activeTool,
              layer: activeTool === 'dimension' ? 'silkTop' : scope === 'pcb' ? (pcbBorderMode ? 'outline' : activeLayer) : 'outline',
              isBoardOutline: activeTool === 'dimension' ? false : scope === 'pcb' ? pcbBorderMode : false,
              x1: shapeDraft.x1,
              y1: shapeDraft.y1,
              x2: shapeDraft.x2,
              y2: shapeDraft.y2,
              text: activeTool === 'dimension' ? `${(scope === 'pcb' ? dist : dist / 10).toFixed(1)}mm` : undefined,
            },
          ],
        });
        setSelectedGraphicId(newId);
        setShapeDraft(null);
        shapePointerDownPosRef.current = null;
      }
      return;
    }

    // Complete drag-created Box / Circle on Schematic or PCB (or Copper Zone on PCB)
    const minExtent = scope === 'pcb' ? 0.35 : 4;
    if (
      shapeDraft &&
      (activeTool === 'rect' || activeTool === 'circle') &&
      Math.hypot(shapeDraft.x2 - shapeDraft.x1, shapeDraft.y2 - shapeDraft.y1) > minExtent
    ) {
      const x = Math.min(shapeDraft.x1, shapeDraft.x2);
      const y = Math.min(shapeDraft.y1, shapeDraft.y2);
      const w = Math.abs(shapeDraft.x2 - shapeDraft.x1);
      const h = Math.abs(shapeDraft.y2 - shapeDraft.y1);

      if (scope === 'pcb' && zoneDrawTarget) {
        if (zoneDrawTarget.layer === 'cutout') {
          commitProject({
            ...project,
            zones: [
              ...project.zones,
              {
                id: `zone_${Date.now()}`,
                layer: activeLayer,
                netName: 'CUTOUT',
                x,
                y,
                width: w,
                height: h,
                shapeKind: activeTool === 'circle' ? 'circle' : 'rect',
                isCutout: true,
              },
            ],
          });
          flashBanner('Added power plane cutout void (Cut out stays active until Select)');
        } else {
          setPendingZoneRect({
            x,
            y,
            width: w,
            height: h,
            shapeKind: activeTool === 'circle' ? 'circle' : 'rect',
          });
        }
      } else {
        const newGfxId = `gfx_${Date.now()}`;
        commitProject({
          ...project,
          graphics: [
            ...project.graphics,
            {
              id: newGfxId,
              scope,
              schematicPageId: scope === 'schematic' ? activeSchPageId : undefined,
              kind: activeTool,
              layer: scope === 'pcb' ? (pcbBorderMode ? 'outline' : activeLayer) : 'outline',
              isBoardOutline: scope === 'pcb' ? pcbBorderMode : false,
              x1: shapeDraft.x1,
              y1: shapeDraft.y1,
              x2: shapeDraft.x2,
              y2: shapeDraft.y2,
            },
          ],
        });
        setSelectedGraphicId(newGfxId);
      }
      setShapeDraft(null);
      shapePointerDownPosRef.current = null;
    } else if (shapeDraft && (activeTool === 'rect' || activeTool === 'circle')) {
      setShapeDraft(null);
      shapePointerDownPosRef.current = null;
    }
  };

  const handleZoomControl = (mode: 'in' | 'out' | 'fit') => {
    if (activeSection === 'schematic') {
      setSchZoom(z => (mode === 'fit' ? 1 : Math.max(0.35, Math.min(10.0, z * (mode === 'in' ? 1.2 : 0.84)))));
      if (mode === 'fit') {
        requestAnimationFrame(() => {
          const el = schScrollRef.current;
          if (el) {
            el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
            el.scrollTop = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
          }
        });
      }
    } else if (activeSection === 'pcb') {
      setPcbZoom(z => (mode === 'fit' ? 1 : Math.max(0.35, Math.min(10.0, z * (mode === 'in' ? 1.2 : 0.84)))));
      if (mode === 'fit') {
        requestAnimationFrame(() => {
          const el = pcbScrollRef.current;
          if (el) {
            el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
            el.scrollTop = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
          }
        });
      }
    } else {
      setZoom3dTrigger(prev => ({ seq: prev.seq + 1, mode }));
    }
  };

  const libCompById = useMemo(() => {
    const map = new Map<string, ElectronicComponent>();
    libraryComponents.forEach(lc => map.set(lc.id, lc));
    return map;
  }, [libraryComponents]);

  const toggleLayerVisible = (layerId: PcbLayerId) => {
    commitProject({
      ...project,
      setup: {
        ...project.setup,
        layers: project.setup.layers.map(l => (l.id === layerId ? { ...l, visible: !l.visible } : l)),
      },
    });
  };

  const isLayerVisible = (layerId: PcbLayerId) =>
    project.setup.layers.find(l => l.id === layerId)?.visible !== false;

  const getLayerColor = (layerId: PcbLayerId) =>
    project.setup.layers.find(l => l.id === layerId)?.color || '#e11d48';

  // Net names extracted cleanly from Schematic wires, Net Ties + GND/VCC
  const availableNetNames = useMemo(() => {
    const list = ['GND', 'VCC', '+5V', '+3V3'];
    project.wires.forEach((w, idx) => {
      const label = w.netName || `NET_${idx + 1}`;
      if (!list.includes(label)) list.push(label);
    });
    project.powerPorts
      .filter(p => p.kind === 'NET_TIE' && p.label)
      .forEach(p => {
        if (!list.includes(p.label)) list.push(p.label);
      });
    return list;
  }, [project.wires, project.powerPorts]);

  const traceWidths = project.setup.customTraceSizesMm || [0.2, 0.35, 0.5, 0.8, 1.0, 1.5];

  // Auto-expanding PCB workspace bounds enclosing default board size + any components/traces/outlines
  const pcbWorkspaceBounds = useMemo(() => {
    const defHw = project.setup.boardWidthMm / 2 + 30;
    const defHh = project.setup.boardHeightMm / 2 + 25;
    let minX = -defHw;
    let maxX = defHw;
    let minY = -defHh;
    let maxY = defHh;
    const expand = (x: number, y: number, pad = 22) => {
      minX = Math.min(minX, x - pad);
      maxX = Math.max(maxX, x + pad);
      minY = Math.min(minY, y - pad);
      maxY = Math.max(maxY, y + pad);
    };
    project.components.forEach(c => expand(c.pcbX, c.pcbY, 26));
    project.customPads.forEach(p => expand(p.x, p.y, 18));
    project.vias.forEach(v => expand(v.x, v.y, 18));
    project.traces.forEach(t => t.points.forEach(pt => expand(pt.x, pt.y, 18)));
    project.zones.forEach(z => {
      expand(z.x, z.y, 20);
      expand(z.x + z.width, z.y + z.height, 20);
    });
    project.graphics
      .filter(g => g.scope === 'pcb')
      .forEach(g => {
        if (g.kind === 'circle') {
          const r = Math.hypot(g.x2 - g.x1, g.y2 - g.y1);
          expand(g.x1 - r, g.y1 - r, 20);
          expand(g.x1 + r, g.y1 + r, 20);
        } else if (g.kind === 'poly' && g.points?.length) {
          g.points.forEach(p => expand(p.x, p.y, 20));
        } else {
          expand(g.x1, g.y1, 20);
          expand(g.x2, g.y2, 20);
        }
      });
    return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
  }, [project]);

  const pcbOutlineGraphics = useMemo(
    () => project.graphics.filter(g => g.scope === 'pcb' && g.isBoardOutline),
    [project.graphics]
  );

  const pcbOutlineAnalysis = useMemo(
    () => analyzePcbOutlines(pcbOutlineGraphics),
    [pcbOutlineGraphics]
  );

  const pcbBoardSubstrateSvgPath = useMemo(() => {
    const outers =
      pcbOutlineAnalysis.outerContours.length > 0
        ? pcbOutlineAnalysis.outerContours
        : [makeRectPoly(0, 0, project.setup.boardWidthMm, project.setup.boardHeightMm)];
    const parts: string[] = [];
    const pushLoop = (pts: Point2D[]) => {
      if (pts.length < 3) return;
      parts.push(`M ${pts[0].x} ${pts[0].y} ` + pts.slice(1).map(p => `L ${p.x} ${p.y}`).join(' ') + ' Z');
    };
    outers.forEach(pushLoop);
    pcbOutlineAnalysis.cutoutHoles.forEach(pushLoop);
    return parts.join(' ');
  }, [pcbOutlineAnalysis, project.setup.boardWidthMm, project.setup.boardHeightMm]);

  const rebuiltZonePaths = useMemo(() => {
    if (isDraggingAny && lastZonePathsRef.current.size > 0) {
      return lastZonePathsRef.current;
    }
    const outers =
      pcbOutlineAnalysis.outerContours.length > 0
        ? pcbOutlineAnalysis.outerContours
        : [makeRectPoly(0, 0, project.setup.boardWidthMm, project.setup.boardHeightMm)];
    const map = new Map<string, string>();
    project.zones.forEach(z => {
      if (z.isCutout) return;
      const boundary = getZoneBoundaryPoints(z);
      const obstacles = buildProjectObstaclesForZone(
        z,
        project,
        pcbOutlineAnalysis.cutoutHoles
      );
      const zoneClearMm = Math.max(
        0.05,
        z.clearanceMm ?? project.setup.zonalClearanceMm ?? project.setup.clearanceMm ?? 0.2
      );
      const islands = rebuild_plane(
        {
          vertices: boundary,
          netName: z.netName,
          clearance: zoneClearMm,
          layer: z.layer,
          boardOuterContours: outers,
        },
        obstacles
      );
      map.set(z.id, polygonsToSvgPath(islands));
    });
    lastZonePathsRef.current = map;
    return map;
  }, [project, pcbOutlineAnalysis.outerContours, pcbOutlineAnalysis.cutoutHoles, isDraggingAny]);

  // Dynamic Construction Tools Icon Color State (Black normal/schematic, Yellow for PCB border, Dotted for Zonal plane)
  const box7BtnStyle = (tool: DesignerTool) => {
    const active = activeTool === tool;
    if (pcbBorderMode) {
      return `border-2 border-yellow-400 ${active ? 'bg-yellow-100 ring-1 ring-yellow-500' : 'bg-white hover:bg-yellow-50'}`;
    }
    if (zoneDrawTarget) {
      return `border-2 border-dashed border-slate-900 ${active ? 'bg-amber-100' : 'bg-white hover:bg-amber-50'}`;
    }
    return `border border-slate-900 ${
      active ? 'bg-sky-100 ring-1 ring-sky-600' : 'bg-white hover:bg-slate-100'
    }`;
  };

  return (
    <div
      ref={workspaceRootRef}
      className="h-screen w-full flex flex-col bg-white text-slate-900 select-none overflow-hidden"
      onClick={() => {
        if (openMenu) setOpenMenu(null);
        if (padPresetContextMenu) setPadPresetContextMenu(null);
        if (traceActionMenu) setTraceActionMenu(null);
        if (schematicContextMenu) setSchematicContextMenu(null);
      }}
      onContextMenu={e => e.preventDefault()}
    >
      {/* Top Menu Header Bar */}
      <header className="h-12 px-3 border-b border-slate-400 bg-white flex items-center justify-between shrink-0 relative z-30">
        {/* Left: Logo + CAD Menus */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onBackToLauncher}
            title="CompShare PCB Designer Launcher"
            className="flex items-center cursor-pointer"
          >
            <img
              src="/assets/aistudio/CSPCB_1_dc9f2750.png"
              alt="CompShare PCB"
              className="h-9 object-contain"
            />
          </button>

          <nav className="flex items-center gap-0.5 text-xs font-semibold text-slate-800">
            <div className="relative" onClick={e => e.stopPropagation()}>
              <button
                type="button"
                title="File Menu"
                onClick={() => setOpenMenu(openMenu === 'file' ? null : 'file')}
                className={`px-2.5 py-1 rounded cursor-pointer ${
                  openMenu === 'file' ? 'bg-slate-200' : 'hover:bg-slate-100'
                }`}
              >
                File
              </button>
              {openMenu === 'file' && (
                <div className="absolute left-0 top-full mt-1 w-48 bg-white border-2 border-[#1e3a8a] rounded-xl shadow-xl py-1.5 z-50 text-xs font-semibold text-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRequestNewProject();
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    New project
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRequestOpenProject();
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    Open project
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onSaveProject(project);
                      flashBanner(`Saved ${project.name}.csfo`);
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onSaveProject(project);
                      exportCsfoProjectFile(project);
                      flashBanner(`Exported ${project.name}.csfo`);
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    Save as
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRequestNewComponentInCompShare();
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    New component
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      if (activeSection === 'schematic') {
                        setIsSchematicEditOpen(true);
                      } else {
                        setIsEditOpen(true);
                      }
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    Settings
                  </button>
                </div>
              )}
            </div>

            <div className="relative" onClick={e => e.stopPropagation()}>
              <button
                type="button"
                title="Fabrication & Document Outputs Menu"
                onClick={() => setOpenMenu(openMenu === 'outputs' ? null : 'outputs')}
                className={`px-2.5 py-1 rounded cursor-pointer ${
                  openMenu === 'outputs' ? 'bg-slate-200' : 'hover:bg-slate-100'
                }`}
              >
                Outputs
              </button>
              {openMenu === 'outputs' && (
                <div className="absolute left-0 top-full mt-1 w-48 bg-white border-2 border-[#1e3a8a] rounded-xl shadow-xl py-1.5 z-50 text-xs font-semibold text-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      exportPcbGerberZip(project);
                      flashBanner('Exported Gerber fabrication ZIP');
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    Generate Gerber
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      exportPcbCsv(project);
                      flashBanner('Exported Pick & Place CSV');
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    Generate CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      exportPcbStepFile(project);
                      flashBanner('Exported 3D STEP');
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    Export STEP
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      exportPcbBom(project);
                      flashBanner('Exported BOM CSV');
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    Generate BOM
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      exportPcbDxfFile(project);
                      flashBanner('Exported DXF');
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    Export DXF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      exportPcbPdfReport(project);
                      flashBanner('Exported PDF Report');
                    }}
                    className="w-full text-left px-4 py-1.5 hover:bg-blue-50 cursor-pointer"
                  >
                    Export PDF
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              title={activeSection === 'schematic' ? 'Edit Schematic Details & Pages' : 'Edit PCB Setup & Layer Stack'}
              onClick={() => {
                if (activeSection === 'schematic') {
                  setIsSchematicEditOpen(true);
                } else {
                  setIsEditOpen(true);
                }
              }}
              className="px-2.5 py-1 rounded hover:bg-slate-100 cursor-pointer"
            >
              Edit
            </button>

            <button
              type="button"
              title="PCB Design Specifications & Clearances"
              onClick={() => setIsSpecsOpen(true)}
              className="px-2.5 py-1 rounded hover:bg-slate-100 cursor-pointer"
            >
              Specifications
            </button>
          </nav>
        </div>

        {/* CENTER COLORED 'Back to web' BUTTON IN MIDDLE OF MENU BAR */}
        <button
          type="button"
          onClick={onExitToCompShare}
          title="Back to CompShare Web Platform"
          className="px-4 py-1.5 rounded-full bg-[#0055d4] hover:bg-[#0044b3] active:bg-[#003399] text-white text-xs font-extrabold shadow-sm flex items-center gap-1.5 cursor-pointer transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to web</span>
        </button>

        {/* Right Project Filename (.csfo) */}
        <div
          className="text-sm font-bold text-slate-800 tracking-tight truncate max-w-[180px] sm:max-w-xs"
          title={project.description}
        >
          {project.name}.csfo
        </div>
      </header>

      {/* Toolbar 1: Actions, Grid & Grid Scale, Box 1 (ERC/DRC), Trace Size & Style */}
      <div className="h-11 border-b border-slate-400 bg-slate-50 flex items-center justify-between shrink-0 relative z-20">
        <div className="flex items-center h-full divide-x divide-slate-400 text-[11px] font-semibold text-slate-800">
          <button
            type="button"
            onClick={onRequestNewProject}
            title="New Project"
            className="relative h-full min-w-[46px] px-2.5 pb-2 pt-0.5 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
          >
            <FilePlus2 className="w-5 h-5 text-emerald-700" />
            <span className="absolute bottom-0.5 right-1 text-[8px] font-bold leading-none text-slate-700">
              New
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveProject(project);
              flashBanner(`Saved ${project.name}.csfo`);
            }}
            title="Save Project"
            className="relative h-full min-w-[46px] px-2.5 pb-2 pt-0.5 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
          >
            <Save className="w-5 h-5 text-blue-700" />
            <span className="absolute bottom-0.5 right-1 text-[8px] font-bold leading-none text-slate-700">
              Save
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveProject(project);
              exportCsfoProjectFile(project);
            }}
            title="Save As (.csfo)"
            className="relative h-full min-w-[50px] px-2.5 pb-2 pt-0.5 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
          >
            <FileDown className="w-5 h-5 text-indigo-700" />
            <span className="absolute bottom-0.5 right-1 text-[8px] font-bold leading-none text-slate-700">
              Save as
            </span>
          </button>
          <button
            type="button"
            onClick={handleCopySelected}
            title="Copy selected component"
            className="relative h-full min-w-[44px] px-2 pb-2 pt-0.5 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
          >
            <Copy className="w-5 h-5" />
            <span className="absolute bottom-0.5 right-1 text-[8px] font-bold leading-none text-slate-700">
              Copy
            </span>
          </button>
          <button
            type="button"
            onClick={handleCutSelected}
            title="Cut selected component"
            className="relative h-full min-w-[42px] px-2 pb-2 pt-0.5 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
          >
            <Scissors className="w-5 h-5" />
            <span className="absolute bottom-0.5 right-1 text-[8px] font-bold leading-none text-slate-700">
              Cut
            </span>
          </button>
          <button
            type="button"
            onClick={handlePaste}
            title="Paste component"
            className="relative h-full min-w-[46px] px-2 pb-2 pt-0.5 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
          >
            <ClipboardPaste className="w-5 h-5" />
            <span className="absolute bottom-0.5 right-1 text-[8px] font-bold leading-none text-slate-700">
              Paste
            </span>
          </button>
          <button
            type="button"
            onClick={handleDeleteSelected}
            title="Delete selected item(s)"
            className="relative h-full min-w-[48px] px-2.5 pb-2 pt-0.5 hover:bg-red-50 text-red-700 flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-5 h-5" />
            <span className="absolute bottom-0.5 right-1 text-[8px] font-bold leading-none text-red-700">
              Delete
            </span>
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo"
            className="relative h-full min-w-[44px] px-2 pb-2 pt-0.5 hover:bg-slate-200 disabled:opacity-40 flex items-center justify-center cursor-pointer"
          >
            <Undo2 className="w-5 h-5" />
            <span className="absolute bottom-0.5 right-1 text-[8px] font-bold leading-none text-slate-700">
              Undo
            </span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo"
            className="relative h-full min-w-[44px] px-2 pb-2 pt-0.5 hover:bg-slate-200 disabled:opacity-40 flex items-center justify-center cursor-pointer"
          >
            <Redo2 className="w-5 h-5" />
            <span className="absolute bottom-0.5 right-1 text-[8px] font-bold leading-none text-slate-700">
              Redo
            </span>
          </button>

          {/* Grid Cycle Button (Left-click: Lines -> Dots -> Off; Right-click: Grid Size menu; Inactive in 3D View) */}
          <div className="relative h-full flex items-center" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              disabled={activeSection === '3d'}
              onClick={handleToggleGrid}
              onContextMenu={e => {
                e.preventDefault();
                e.stopPropagation();
                if (activeSection === '3d') return;
                setOpenMenu(prev => (prev === 'gridSize' ? null : 'gridSize'));
              }}
              title={
                activeSection === '3d'
                  ? 'Grid unavailable in 3D View'
                  : `Grid: ${gridMode.toUpperCase()} (${gridScaleMm}mm) — Left-click to cycle Lines / Dots / Off, Right-click to change size`
              }
              className={`relative h-full min-w-[44px] px-2 pb-2 pt-0.5 flex items-center justify-center ${
                activeSection === '3d'
                  ? 'opacity-40 cursor-not-allowed text-slate-400'
                  : gridMode !== 'off'
                  ? 'bg-sky-100 text-sky-900 hover:bg-sky-200 cursor-pointer'
                  : 'hover:bg-slate-200 cursor-pointer'
              }`}
            >
              <Grid className="w-5 h-5" />
              <span className="absolute bottom-0.5 right-1 text-[8px] font-bold leading-none text-slate-700">
                Grid
              </span>
            </button>

            {openMenu === 'gridSize' && activeSection !== '3d' && (
              <div
                onContextMenu={e => e.preventDefault()}
                className="absolute top-full left-0 mt-0.5 w-32 bg-white border border-slate-300 rounded shadow-lg py-1 z-50"
              >
                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  Grid Size
                </div>
                {GRID_SCALES_MM.map(val => {
                  const isActive = gridScaleMm === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setGridScaleMm(val);
                        setOpenMenu(null);
                      }}
                      className={`w-full px-2.5 py-1 text-left text-xs font-mono flex items-center justify-between cursor-pointer ${
                        isActive
                          ? 'bg-sky-50 text-sky-800 font-semibold'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span>{val}mm</span>
                      {isActive && <span className="text-[10px]">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Box 1: Design Rule / Electrical Rule Check Button */}
          <button
            type="button"
            onClick={() => setIsRuleCheckOpen(true)}
            title={
              activeSection === 'pcb'
                ? 'Design Rule Check (DRC)'
                : 'Electrical Rule Check (ERC)'
            }
            className="h-full px-3 hover:bg-slate-200 flex items-center gap-1.5 cursor-pointer relative"
          >
            <Cpu className="w-[18px] h-[18px] text-slate-800" />
            {checkResults.seriousErrors.length > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center gap-0.5">
                <AlertCircle className="w-2.5 h-2.5" />
                {checkResults.seriousErrors.length}
              </span>
            ) : checkResults.warnings.length > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold flex items-center gap-0.5">
                <AlertTriangle className="w-2.5 h-2.5" />
                {checkResults.warnings.length}
              </span>
            ) : (
              <span className="px-1 py-0.2 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                <CheckCircle2 className="w-3 h-3" />
              </span>
            )}
          </button>

          {/* Trace Width Dropdown + Corner Style (PCB layout only) */}
          {activeSection === 'pcb' && (
            <>
              <div className="relative h-full flex items-center" onClick={e => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'traceSize' ? null : 'traceSize')}
                  title="Select PCB Copper Trace Width"
                  className="h-full px-2.5 hover:bg-slate-200 flex items-center gap-1 font-mono cursor-pointer"
                >
                  <span>{project.setup.traceWidthMm}mm</span>
                  <SlidersHorizontal className="w-3 h-3 text-slate-500" />
                </button>
                {openMenu === 'traceSize' && (
                  <div className="absolute left-0 top-full mt-1 w-36 bg-white border-2 border-[#1e3a8a] rounded-xl shadow-xl py-1 z-50 text-xs">
                    {traceWidths.map(w => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => {
                          commitProject({
                            ...project,
                            setup: { ...project.setup, traceWidthMm: w },
                          });
                          setOpenMenu(null);
                        }}
                        className={`w-full text-left px-3 py-1 font-mono hover:bg-blue-50 cursor-pointer ${
                          project.setup.traceWidthMm === w ? 'bg-blue-100 font-bold' : ''
                        }`}
                      >
                        {w}mm
                      </button>
                    ))}
                    <div className="border-t border-slate-200 my-1" />
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        setIsCustomTraceModalOpen(true);
                      }}
                      className="w-full text-left px-3 py-1 font-bold text-blue-700 hover:bg-blue-50 cursor-pointer"
                    >
                      Customize
                    </button>
                  </div>
                )}
              </div>

              <div className="relative h-full flex items-center" onClick={e => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'traceStyle' ? null : 'traceStyle')}
                  title={`Trace Corner Style: ${project.setup.traceCornerStyle || 'miter45'}`}
                  className="h-full px-2.5 hover:bg-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <CornerDownRight className="w-3.5 h-3.5 text-slate-800" />
                </button>
                {openMenu === 'traceStyle' && (
                  <div className="absolute left-0 top-full mt-1 w-40 bg-white border-2 border-[#1e3a8a] rounded-xl shadow-xl p-1.5 z-50 space-y-1 text-xs">
                    {[
                      { id: 'miter45' as const, label: '45° Mitered', preview: 'M 4 18 L 12 10 L 24 10' },
                      { id: 'ortho90' as const, label: '90° Orthogonal', preview: 'M 4 18 L 4 10 L 24 10' },
                      { id: 'curved' as const, label: 'Curved Arc', preview: 'M 4 18 Q 6 10 24 10' },
                    ].map(st => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          commitProject({
                            ...project,
                            setup: { ...project.setup, traceCornerStyle: st.id },
                          });
                          setOpenMenu(null);
                          pickTool('trace');
                        }}
                        className={`w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-blue-50 cursor-pointer ${
                          (project.setup.traceCornerStyle || 'miter45') === st.id
                            ? 'bg-sky-100 font-bold'
                            : ''
                        }`}
                      >
                        <svg width="26" height="22" viewBox="0 0 28 22">
                          <path d={st.preview} fill="none" stroke="#1e293b" strokeWidth="2.2" />
                        </svg>
                        <span>{st.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {statusBanner && (
          <div className="px-3 text-[11px] font-bold text-emerald-700 flex items-center gap-1 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{statusBanner}</span>
          </div>
        )}
      </div>

      {/* Toolbar 2: Section Switcher */}
      <div className="h-8 border-b border-slate-400 bg-white flex items-center pl-[84px] shrink-0">
        <div className="flex items-center h-full divide-x divide-slate-400 border-r border-slate-400 text-xs font-bold">
          <button
            type="button"
            title="Switch to Schematic Capture Sheet"
            onClick={() => {
              setActiveSection('schematic');
              setPcbBorderMode(false);
              setZoneDrawTarget(null);
              setTracePoints([]);
              setActiveTraceNet(null);
              setShapeDraft(null);
              setMarqueeState(null);
              setDragMoveState(null);
              setLabelDragState(null);
              setPowerPortDragState(null);
            }}
            className={`h-full px-5 transition cursor-pointer ${
              activeSection === 'schematic'
                ? 'bg-sky-100 text-sky-900 border-b-2 border-b-sky-700'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Schematic
          </button>
          <button
            type="button"
            title="Switch to Multi-Layer PCB Layout"
            onClick={() => {
              setActiveSection('pcb');
              setWirePoints([]);
              setWireStartPin(null);
              setShapeDraft(null);
              setMarqueeState(null);
              setDragMoveState(null);
              setLabelDragState(null);
              setPowerPortDragState(null);
            }}
            className={`h-full px-5 transition cursor-pointer ${
              activeSection === 'pcb'
                ? 'bg-sky-100 text-sky-900 border-b-2 border-b-sky-700'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            PCB layout
          </button>
          <button
            type="button"
            title="Switch to 3D Board View"
            onClick={() => setActiveSection('3d')}
            className={`h-full px-5 transition cursor-pointer ${
              activeSection === '3d'
                ? 'bg-sky-100 text-sky-900 border-b-2 border-b-sky-700'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            3D View
          </button>
        </div>
      </div>

      {/* Main CAD Workspace Area */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* PERMANENT LEFT SIDEBAR */}
        <aside className="flex shrink-0 border-r border-slate-400 bg-white z-20 relative">
          {/* Outer Strip: Angle + Rotate CW/CCW on top, followed by BOX 2 (THT) & BOX 3 (SMT) Red Pad Strip */}
          <div className="w-10 border-r border-slate-300 flex flex-col items-center py-2 gap-1.5 bg-slate-50">
            <input
              type="text"
              value={rotateStepStr}
              onChange={e => setRotateStepStr(e.target.value.replace(/[^0-9.-]/g, ''))}
              title="Rotation step angle in degrees (default 90)"
              className="w-8 h-5 text-[10px] font-mono text-center border border-slate-400 rounded bg-white"
            />
            <button
              type="button"
              onClick={() => rotateSelected(1)}
              title="Rotate Clockwise (Shortcut: R)"
              className="w-7 h-6 rounded hover:bg-slate-200/80 flex items-center justify-center cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5 text-slate-800" />
            </button>
            <button
              type="button"
              onClick={() => rotateSelected(-1)}
              title="Rotate Anticlockwise"
              className="w-7 h-6 rounded hover:bg-slate-200/80 flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-800" />
            </button>

            <div className="w-6 border-t border-slate-300 my-0.5" />

            {PAD_BASE_DEFINITIONS.map((padDef, idx) => (
              <React.Fragment key={padDef.baseKind}>
                {idx === 4 && <div className="w-5 border-t border-slate-300 my-1" />}
                <button
                  type="button"
                  onClick={() => {
                    setOpenPadBaseKind(prev =>
                      prev === padDef.baseKind ? null : padDef.baseKind
                    );
                  }}
                  title={padDef.title}
                  className={`w-6 h-6 rounded border flex items-center justify-center cursor-pointer ${
                    openPadBaseKind === padDef.baseKind
                      ? 'border-slate-900 bg-sky-100'
                      : 'border-transparent bg-transparent hover:bg-slate-200/70'
                  }`}
                >
                  {padDef.baseKind === 'tht_rect' && (
                    <span className="w-4 h-4 bg-red-600 rounded-[2px] flex items-center justify-center">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                    </span>
                  )}
                  {padDef.baseKind === 'tht_chamfer' && (
                    <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
                      <polygon
                        points="7.2,1.5 16.8,1.5 22.5,7.2 22.5,16.8 16.8,22.5 7.2,22.5 1.5,16.8 1.5,7.2"
                        fill="#dc2626"
                      />
                      <circle cx="12" cy="12" r="4.5" fill="#0ea5e9" />
                    </svg>
                  )}
                  {padDef.baseKind === 'tht_round' && (
                    <span className="w-4 h-4 bg-red-600 rounded-full flex items-center justify-center">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                    </span>
                  )}
                  {padDef.baseKind === 'tht_slot' && (
                    <span className="w-5 h-3 bg-red-600 rounded-full flex items-center justify-center">
                      <span className="w-3 h-1 rounded-full bg-sky-500" />
                    </span>
                  )}
                  {padDef.baseKind === 'smd_rect' && (
                    <span className="w-4 h-3.5 bg-red-600 rounded-[2px]" />
                  )}
                  {padDef.baseKind === 'smd_chamfer' && (
                    <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
                      <polygon
                        points="7.2,1.5 16.8,1.5 22.5,7.2 22.5,16.8 16.8,22.5 7.2,22.5 1.5,16.8 1.5,7.2"
                        fill="#dc2626"
                      />
                    </svg>
                  )}
                  {padDef.baseKind === 'smd_round' && (
                    <span className="w-4 h-4 bg-red-600 rounded-full" />
                  )}
                </button>
              </React.Fragment>
            ))}
          </div>

          {/* Flyout Pad List Popover for Box 2 / 3 (Base Pad + User Created Variants with Right-Click Edit/Delete) */}
          {openPadBaseKind && (
            <div className="absolute left-10 top-2 w-64 bg-white border-2 border-[#1e3a8a] rounded-xl shadow-2xl p-2 z-50 text-xs space-y-1">
              {(() => {
                const def = PAD_BASE_DEFINITIONS.find(d => d.baseKind === openPadBaseKind)!;
                const variantMap = new Map<string, PcbCustomPadPreset>();
                if (openPadBaseKind === 'tht_slot') {
                  loadGlobalCustomPadPresets()
                    .filter(p => p.baseKind === 'tht_slot')
                    .forEach(p => variantMap.set(p.id, p));
                  sharedCloudSlots.forEach(p => variantMap.set(p.id, p));
                }
                (project.customPadPresets || [])
                  .filter(p => p.baseKind === openPadBaseKind)
                  .forEach(p => variantMap.set(p.id, p));
                const savedVariants = Array.from(variantMap.values());
                return (
                  <>
                    <div className="font-extrabold text-slate-700 px-1.5 pb-1 border-b border-slate-200 flex items-center justify-between">
                      <span>Select Pad to Place</span>
                      <button
                        type="button"
                        onClick={() => setOpenPadBaseKind(null)}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCarriedComponent(null);
                        setPendingPadPreset({
                          baseKind: def.baseKind,
                          name: def.title,
                          mountType: def.mountType,
                          shape: def.shape,
                          lengthMm: def.shape === 'slot' ? 2.4 : 1.8,
                          breadthMm: 1.5,
                          radiusPct: 10,
                          chamferPct: 22,
                          outerRadiusMm: 0.9,
                          drillRadiusMm: def.mountType === 'tht' ? 0.4 : undefined,
                        });
                        setActiveTool('place_custom_pad');
                        setOpenPadBaseKind(null);
                        flashBanner(`Click anywhere on PCB to place ${def.title}`);
                      }}
                      className="w-full flex items-center gap-2 p-1.5 rounded hover:bg-sky-50 text-left font-bold cursor-pointer"
                    >
                      <span className="w-4 h-4 rounded bg-red-600 shrink-0" />
                      <span className="truncate">{def.title}</span>
                    </button>
                    {savedVariants.map(preset => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setCarriedComponent(null);
                          setPendingPadPreset(preset);
                          setActiveTool('place_custom_pad');
                          setOpenPadBaseKind(null);
                          flashBanner(`Click PCB to place ${preset.name}`);
                        }}
                        onContextMenu={e => {
                          e.preventDefault();
                          e.stopPropagation();
                          setPadPresetContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            preset,
                          });
                        }}
                        title="Click to place • Right-click to Edit or Delete"
                        className="w-full flex items-center justify-between gap-2 p-1.5 rounded hover:bg-emerald-50 text-left text-slate-800 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="w-4 h-4 rounded bg-amber-600 shrink-0" />
                          <span className="truncate font-semibold">{preset.name}</span>
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono shrink-0">
                          {preset.lengthMm}×{preset.breadthMm}
                        </span>
                      </button>
                    ))}
                    <div className="border-t border-slate-200 pt-1 mt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenPadBaseKind(null);
                          setPadEditorState({
                            isOpen: true,
                            preset: {
                              id: '',
                              baseKind: def.baseKind,
                              name: '',
                              mountType: def.mountType,
                              shape: def.shape,
                              lengthMm: def.shape === 'slot' ? 2.8 : 1.8,
                              breadthMm: 1.5,
                              radiusPct: 10,
                              chamferPct: def.shape === 'chamfer_rect' ? 29.2893 : 22,
                              outerRadiusMm: 0.9,
                              drillRadiusMm: def.mountType === 'tht' ? 0.4 : undefined,
                              addStitches: false,
                              stitchCount: def.baseKind === 'tht_slot' ? 8 : 6,
                            },
                          });
                        }}
                        className="w-full px-2 py-1.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-center cursor-pointer"
                      >
                        + Create Custom Pad
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          )}

          {/* Inner Left Column: Library, Select, Box 4 (VCC, Net Tie, GND), Box 5, Box 6 */}
          <div className="w-11 flex flex-col items-center py-2 gap-1.5 bg-white overflow-y-auto">
            {/* Open Part Library */}
            <button
              type="button"
              onClick={() => setIsLibModalOpen(true)}
              title="Part Library (Browse & Place Components)"
              className="w-8 h-7 rounded hover:bg-slate-100 flex items-center justify-center cursor-pointer"
            >
              <Cpu className="w-[18px] h-[18px] text-amber-700" />
            </button>

            <div className="w-7 border-t border-slate-300" />

            {/* Select Cursor */}
            <button
              type="button"
              onClick={() => pickTool('select')}
              title="Select & Move Cursor"
              className={`w-8 h-7 rounded flex items-center justify-center cursor-pointer ${
                activeTool === 'select' ? 'bg-sky-100 ring-1 ring-sky-600 text-sky-900' : 'hover:bg-slate-100'
              }`}
            >
              <MousePointer2 className="w-[18px] h-[18px]" />
            </button>

            {/* BOX 4: Schematic Power, Net Tie, GND */}
            <button
              type="button"
              onClick={() => pickTool('vcc')}
              title="Power Port (VCC)"
              className={`w-8 h-7 rounded flex items-center justify-center cursor-pointer ${
                activeTool === 'vcc' ? 'bg-sky-100 ring-1 ring-sky-600' : 'hover:bg-slate-100'
              }`}
            >
              <ArrowUp className="w-[18px] h-[18px] text-slate-800" />
            </button>
            <button
              type="button"
              onClick={() => pickTool('net_tie')}
              title="Net Tie (Place & Right-click to edit Net Name)"
              className={`w-8 h-7 rounded flex items-center justify-center cursor-pointer ${
                activeTool === 'net_tie' ? 'bg-sky-100 ring-1 ring-sky-600' : 'hover:bg-slate-100'
              }`}
            >
              <svg width="22" height="16" viewBox="0 0 22 16">
                <circle cx="3.5" cy="8" r="2.2" fill="#dc2626" />
                <line x1="5.5" y1="8" x2="10" y2="8" stroke="#991b1b" strokeWidth="1.8" />
                <rect x="10" y="2.5" width="11" height="11" rx="2" fill="#fef3c7" stroke="#b45309" strokeWidth="1.2" />
                <text x="15.5" y="10.5" textAnchor="middle" fontSize="7.5" fontWeight="bold" fill="#78350f">
                  N
                </text>
              </svg>
            </button>
            <button
              type="button"
              onClick={() => pickTool('gnd')}
              title="Ground (GND)"
              className={`w-8 h-7 rounded flex items-center justify-center font-mono text-sm font-bold cursor-pointer ${
                activeTool === 'gnd' ? 'bg-sky-100 ring-1 ring-sky-600' : 'hover:bg-slate-100'
              }`}
            >
              ⏚
            </button>

            <div className="w-7 border-t border-slate-300" />

            {/* BOX 5: Green PCB Border Toggle, Power Zonal Plane, Traces, Via Styles */}
            <button
              type="button"
              onClick={() => {
                setZoneDrawTarget(null);
                setCarriedComponent(null);
                setPcbBorderMode(prev => {
                  const next = !prev;
                  flashBanner(
                    next
                      ? 'PCB Border mode ON — pick Box 7 tool (Yellow) to draw board outline'
                      : 'PCB Border mode OFF'
                  );
                  return next;
                });
              }}
              title="Outline PCB Board Border (Turns Box 7 tools Yellow)"
              className={`w-8 h-7 rounded flex items-center justify-center cursor-pointer ${
                pcbBorderMode ? 'bg-yellow-100 ring-1 ring-yellow-500' : 'hover:bg-slate-100'
              }`}
            >
              <img
                src="/assets/aistudio/pcb_mode_button_f5ed4439.png"
                alt="Outline PCB"
                className="w-5 h-5 object-contain"
              />
            </button>

            {/* Power Plane Copper Zone Direct Space-Selection Trigger */}
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setPcbBorderMode(false);
                setOpenMenu(null);
                const defLayer = isCopperLayerId(activeLayer) ? activeLayer : 'top';
                const layerObj = project.setup.layers.find(l => l.id === defLayer);
                setZoneDrawTarget({ layer: defLayer, label: layerObj?.name || 'Top Layer' });
                pickTool('rect');
                flashBanner('Drag across the PCB space to configure Zonal Plane Management');
              }}
              title="Power Zonal Plane Management (Drag space on PCB)"
              className={`w-8 h-7 rounded flex items-center justify-center cursor-pointer ${
                zoneDrawTarget ? 'bg-amber-100 ring-1 ring-amber-500' : 'hover:bg-slate-100'
              }`}
            >
              <img
                src="/assets/aistudio/zonal_plane_button_ef0252dc.png"
                alt="Power Zonal Plane"
                className="w-5 h-5 object-contain"
              />
            </button>

            {/* Traces Button */}
            <button
              type="button"
              onClick={() => {
                pickTool('trace');
                flashBanner('PCB Tracing active (Double-click = drop Via, Enter = AI complete, Right-click = stop)');
              }}
              title="Traces (Route Copper Connections on Active Layer)"
              className={`w-8 h-7 rounded flex items-center justify-center cursor-pointer ${
                activeTool === 'trace' ? 'bg-sky-100 ring-1 ring-sky-600' : 'hover:bg-slate-100'
              }`}
            >
              <img
                src="/assets/aistudio/traces_button_2d99752c.png"
                alt="Traces"
                className="w-5 h-5 object-contain"
              />
            </button>

            {/* Via Styles Button (click or right-click opens setup when 1+ vias selected) */}
            <div className="relative">
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  if (project.setup.boardMode === 'flexible' && project.setup.layerCount === 1) {
                    flashBanner('Vias are disabled on 1-layer Flexible PCB');
                    return;
                  }
                  // Auto-create connected via if routing a trace/wire, or a trace/pad is selected — keep routing active!
                  const activeTraceObj = selectedTraceId
                    ? project.traces.find(t => t.id === selectedTraceId)
                    : null;
                  const activePadObj = selectedPadId
                    ? project.customPads.find(p => p.id === selectedPadId)
                    : null;
                  const copperLayersList = project.setup.layers.filter(l => isCopperLayerId(l.id));
                  if (
                    copperLayersList.length >= 2 &&
                    ((activeTool === 'trace' && tracePoints.length > 0) || activeTraceObj || activePadObj)
                  ) {
                    const anchorPt =
                      activeTool === 'trace' && tracePoints.length > 0
                        ? tracePoints[tracePoints.length - 1]
                        : activeTraceObj && activeTraceObj.points.length > 0
                          ? activeTraceObj.points[activeTraceObj.points.length - 1]
                          : activePadObj
                            ? { x: activePadObj.x, y: activePadObj.y }
                            : null;
                    if (anchorPt) {
                      const viaNet =
                        (activeTool === 'trace' && activeTraceNet) ||
                        activeTraceObj?.netName ||
                        activePadObj?.label ||
                        'NET';
                      const curLayer = activeTraceObj?.layer || activeLayer;
                      const curIdx = copperLayersList.findIndex(l => l.id === curLayer);
                      const nextLayer =
                        copperLayersList[(curIdx + 1) % copperLayersList.length]?.id ||
                        (curLayer === 'top' ? 'bottom' : 'top');
                      const newViaId = `via_auto_${Date.now()}`;
                      const newVia = {
                        id: newViaId,
                        x: anchorPt.x,
                        y: anchorPt.y,
                        drillMm: project.setup.viaDrillMm,
                        outerMm: Number((project.setup.viaDrillMm * 2.1).toFixed(3)),
                        netName: viaNet,
                        layers: copperLayersList.map(l => l.id),
                        startLayer: curLayer,
                        endLayer: nextLayer,
                      };
                      commitProject({
                        ...project,
                        vias: [...project.vias, newVia],
                      });
                      setActiveLayer(nextLayer);
                      setActiveTraceNet(viaNet);
                      setActiveTool('trace');
                      setTracePoints([anchorPt]);
                      routerStateMachineRef.current?.syncExternalDraft([anchorPt], nextLayer, viaNet);
                      routerOverlayRef.current?.pushSnapshot(routerStateMachineRef.current?.getSnapshot() || null);
                      setSelectedViaIds([newViaId]);
                      const nextName =
                        copperLayersList.find(l => l.id === nextLayer)?.name || nextLayer;
                      flashBanner(`Via attached to ${viaNet} — continuing on ${nextName}`);
                      return;
                    }
                  }
                  if (selectedViaIds.length === 0) {
                    pickTool('via');
                    flashBanner('Click PCB to place Via, or select a trace/pad then click Via to auto-connect');
                  } else {
                    setOpenMenu(null);
                    setIsViaStyleDialogOpen(true);
                  }
                }}
                onContextMenu={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (project.setup.boardMode === 'flexible' && project.setup.layerCount === 1) {
                    flashBanner('Vias are disabled on 1-layer Flexible PCB');
                    return;
                  }
                  if (selectedViaIds.length > 0) {
                    setOpenMenu(null);
                    setIsViaStyleDialogOpen(true);
                  } else {
                    flashBanner('Select one or more vias first to open Via style set up');
                  }
                }}
                disabled={project.setup.boardMode === 'flexible' && project.setup.layerCount === 1}
                title={
                  project.setup.boardMode === 'flexible' && project.setup.layerCount === 1
                    ? 'Vias disabled in 1-layer Flexible PCB mode'
                    : 'Via Styles (Place Via, or Select 1+ Vias & Click/Right-click to Configure)'
                }
                className={`w-8 h-7 rounded flex items-center justify-center ${
                  project.setup.boardMode === 'flexible' && project.setup.layerCount === 1
                    ? 'opacity-35 cursor-not-allowed'
                    : activeTool === 'via' || isViaStyleDialogOpen
                    ? 'bg-sky-100 ring-1 ring-sky-600 cursor-pointer'
                    : 'hover:bg-slate-100 cursor-pointer'
                }`}
              >
                <img
                  src="/assets/aistudio/via_button_1e9a0e3c.png"
                  alt="Vias"
                  className="w-5 h-5 object-contain"
                />
              </button>
            </div>

            {/* Text & Dimension */}
            <button
              type="button"
              onClick={() => {
                pickTool('text');
                setTextEditorState({
                  isOpen: true,
                  scope: activeSection === 'pcb' ? 'pcb' : 'schematic',
                  x: activeSection === 'pcb' ? Math.round(project.setup.boardWidthMm / 2) : 220,
                  y: activeSection === 'pcb' ? Math.round(project.setup.boardHeightMm / 2) : 140,
                });
              }}
              title="Text Editor"
              className={`w-8 h-7 rounded flex items-center justify-center font-serif font-extrabold text-base cursor-pointer ${
                activeTool === 'text' || textEditorState?.isOpen ? 'bg-sky-100 ring-1 ring-sky-600' : 'hover:bg-slate-100'
              }`}
            >
              A
            </button>
            <button
              type="button"
              onClick={() => pickTool('dimension')}
              title="Dimension Ruler"
              className={`w-8 h-7 rounded flex items-center justify-center cursor-pointer ${
                activeTool === 'dimension' ? 'bg-sky-100 ring-1 ring-sky-600' : 'hover:bg-slate-100'
              }`}
            >
              <Ruler className="w-[18px] h-[18px] text-slate-700" />
            </button>

            <div className="w-7 border-t border-slate-300" />

            {/* BOX 6: Schematic Wiring Tool & Pin Wire Tool */}
            <button
              type="button"
              onClick={() => pickTool('wire')}
              title="Wiring tool (Click Select cursor to release)"
              className={`w-9 h-9 rounded flex items-center justify-center cursor-pointer ${
                activeTool === 'wire' ? 'bg-blue-100 ring-1 ring-blue-600 text-blue-900' : 'hover:bg-slate-100'
              }`}
            >
              <img
                src="/assets/aistudio/schematic_wire_tool_button_dd3de85e.png"
                alt="Wiring tool"
                className="w-7 h-7 object-contain"
              />
            </button>
            <button
              type="button"
              onClick={() => pickTool('pin_wire')}
              title="Pin wire tool"
              className={`w-9 h-9 rounded flex items-center justify-center cursor-pointer ${
                activeTool === 'pin_wire' ? 'bg-blue-100 ring-1 ring-blue-600 text-blue-900' : 'hover:bg-slate-100'
              }`}
            >
              <img
                src="/assets/aistudio/pin_wire_tool_button_0adeb6d4.png"
                alt="Pin wire tool"
                className="w-7 h-7 object-contain"
              />
            </button>
          </div>
        </aside>

        {/* CENTER WORKSPACE WITH NATIVE SCROLLBARS & ZOOM/PAN */}
        <main className="flex-1 relative overflow-hidden flex flex-col">
          {/* SECTION 1: SCHEMATIC SHEET */}
          {activeSection === 'schematic' && (
            <div
              ref={schScrollRef}
              onPointerDownCapture={e => {
                if (e.shiftKey && e.button === 0) {
                  e.preventDefault();
                  e.stopPropagation();
                  const container = e.currentTarget;
                  setPanState({
                    scope: 'schematic',
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    scrollLeft: container.scrollLeft,
                    scrollTop: container.scrollTop,
                  });
                }
              }}
              className="flex-1 overflow-auto bg-[#e2e8f0]"
            >
              <div className="inline-block shrink-0" style={{ padding: `${WORKSPACE_PAN_PAD}px` }}>
                <svg
                  ref={schSvgRef}
                  width={schSheetDims.width * schZoom}
                  height={schSheetDims.height * schZoom}
                  viewBox={`0 0 ${schSheetDims.width} ${schSheetDims.height}`}
                  onPointerDown={handleSchematicMouseDown}
                  onPointerMove={e => handleCanvasPointerMove(e, 'schematic')}
                  onPointerUp={() => handleCanvasPointerUp('schematic')}
                  onPointerLeave={() => setMouseSvgPos(null)}
                  style={{
                    cursor: panState
                      ? 'grabbing'
                      : activeTool === 'wire' || activeTool === 'pin_wire'
                      ? PENCIL_CURSOR_DARK
                      : 'default',
                  }}
                  className="block shadow-md border border-slate-400"
                >
                {/* Warm Cream Paper Sheet */}
                <rect
                  x={0}
                  y={0}
                  width={schSheetDims.width}
                  height={schSheetDims.height}
                  fill="#fdf2ce"
                  stroke="#475569"
                  strokeWidth={1.5}
                />

                {/* Multi-Scale Fine Adaptive Grid across whole sheet (reveals 0.05mm scale on deep zoom) */}
                {gridMode !== 'off' && (
                  <defs>
                    {gridMode === 'lines' ? (
                      <>
                        {schZoom >= 4.0 && (
                          <pattern id="schSub005" width="2.5" height="2.5" patternUnits="userSpaceOnUse">
                            <path d="M 2.5 0 L 0 0 0 2.5" fill="none" stroke="#e9deb9" strokeWidth="0.16" />
                          </pattern>
                        )}
                        {schZoom >= 1.35 && (
                          <pattern id="schSub1mm" width="10" height="10" patternUnits="userSpaceOnUse">
                            {schZoom >= 4.0 && <rect width="10" height="10" fill="url(#schSub005)" />}
                            <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#dfd1a4" strokeWidth="0.28" />
                          </pattern>
                        )}
                        <pattern id="sch5mm" width="25" height="25" patternUnits="userSpaceOnUse">
                          {schZoom >= 1.35 && <rect width="25" height="25" fill="url(#schSub1mm)" />}
                          {schZoom >= 0.7 && (
                            <path d="M 25 0 L 0 0 0 25" fill="none" stroke="#d4c38e" strokeWidth="0.42" />
                          )}
                        </pattern>
                        <pattern id="sch1cm" width="50" height="50" patternUnits="userSpaceOnUse">
                          <rect width="50" height="50" fill="url(#sch5mm)" />
                          <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#b5a36e" strokeWidth="0.7" />
                        </pattern>
                      </>
                    ) : (
                      <pattern
                        id="schDots"
                        width={Math.max(schZoom >= 3.5 ? 2.5 : 10, gridScaleMm * 10)}
                        height={Math.max(schZoom >= 3.5 ? 2.5 : 10, gridScaleMm * 10)}
                        patternUnits="userSpaceOnUse"
                      >
                        <circle cx="1" cy="1" r={schZoom >= 3.5 ? 0.5 : 0.85} fill="#94a3b8" />
                      </pattern>
                    )}
                  </defs>
                )}
                {gridMode !== 'off' && (
                  <rect
                    x={22}
                    y={22}
                    width={schSheetDims.width - 44}
                    height={schSheetDims.height - 44}
                    fill={gridMode === 'lines' ? 'url(#sch1cm)' : 'url(#schDots)'}
                  />
                )}

                <rect
                  x={22}
                  y={22}
                  width={schSheetDims.width - 44}
                  height={schSheetDims.height - 44}
                  fill="none"
                  stroke="#334155"
                  strokeWidth={1.2}
                />

                {/* 4-Row Drafting Title Block (Bottom-Right) */}
                <g transform={`translate(${schSheetDims.width - 362}, ${schSheetDims.height - 158})`}>
                  <rect x={0} y={0} width={340} height={136} fill="#fdf2ce" stroke="#334155" strokeWidth={1.2} />
                  <line x1={0} y1={34} x2={340} y2={34} stroke="#334155" strokeWidth={1} />
                  <line x1={0} y1={68} x2={340} y2={68} stroke="#334155" strokeWidth={1} />
                  <line x1={0} y1={102} x2={340} y2={102} stroke="#334155" strokeWidth={1} />
                  <text x={10} y={22} fontSize="13" fontWeight="bold" fill="#0f172a">
                    Project: {project.name}
                  </text>
                  <text x={330} y={22} textAnchor="end" fontSize="10" fontWeight="bold" fill="#0e6b87">
                    {activeSchPageSize} • {activeSchPage?.name || 'Page 1'}
                  </text>
                  <text x={10} y={56} fontSize="11" fontWeight="600" fill="#1e293b">
                    Company: {project.company || 'CompShare Studio'} • Ver: {project.version || '1.0'}
                  </text>
                  <text x={10} y={90} fontSize="11" fill="#334155">
                    Details: {(project.description || '').slice(0, 46)}
                  </text>
                  <text x={10} y={124} fontSize="10.5" fill="#334155">
                    Parts: {activeSchComponents.length} • Nets: {activeSchWires.length} • {new Date(project.updatedAt).toLocaleDateString()} • {Math.round(schZoom * 100)}%
                  </text>
                </g>

                {/* Wires (Selectable, Movable, Rotatable, Deletable in Select mode) */}
                {activeSchWires.map(wire => {
                  const isSelW = selectedWireId === wire.id;
                  const ptsStr = wire.points.map(p => `${p.x},${p.y}`).join(' ');
                  const canSelectWire = activeTool === 'select';
                  return (
                    <g
                      key={wire.id}
                      onPointerDown={e => {
                        if (!canSelectWire || e.button !== 0 || e.shiftKey) return;
                        e.stopPropagation();
                        setSelectedWireId(wire.id);
                        setSelectedIds([]);
                        setSelectedPowerPortId(null);
                        setSelectedGraphicId(null);
                        const pt = svgPointFromEvent(schSvgRef.current, e.clientX, e.clientY);
                        setWireDragState({
                          wireId: wire.id,
                          startSvgX: pt.x,
                          startSvgY: pt.y,
                          origPoints: wire.points.map(p => ({ ...p })),
                        });
                      }}
                      className={canSelectWire ? 'cursor-move' : ''}
                    >
                      {canSelectWire && (
                        <polyline
                          points={ptsStr}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={11}
                          strokeLinejoin="round"
                        />
                      )}
                      <polyline
                        points={ptsStr}
                        fill="none"
                        stroke={isSelW ? '#ea580c' : '#1d4ed8'}
                        strokeWidth={isSelW ? 3 : 2}
                        strokeLinejoin="round"
                      />
                      {isSelW && wire.points.length >= 2 && (
                        <>
                          <circle cx={wire.points[0].x} cy={wire.points[0].y} r={3.5} fill="#ffffff" stroke="#ea580c" strokeWidth={1.5} />
                          <circle
                            cx={wire.points[wire.points.length - 1].x}
                            cy={wire.points[wire.points.length - 1].y}
                            r={3.5}
                            fill="#ffffff"
                            stroke="#ea580c"
                            strokeWidth={1.5}
                          />
                        </>
                      )}
                    </g>
                  );
                })}

                {/* Round Wire Junction Dots at Wire-to-Wire T-Connections */}
                {wireJunctions.map((j, idx) => (
                  <circle key={`j-${idx}`} cx={j.x} cy={j.y} r={4} fill="#1d4ed8" />
                ))}

                {/* Active Live Rubberband Wire Preview */}
                {wirePoints.length > 0 && mouseSvgPos && (() => {
                  const schSnap = findNearestSchematicTarget(mouseSvgPos.x, mouseSvgPos.y);
                  const tx = schSnap ? schSnap.x : snapSch(mouseSvgPos.x);
                  const ty = schSnap ? schSnap.y : snapSch(mouseSvgPos.y);
                  return (
                    <polyline
                      points={[
                        ...wirePoints,
                        { x: tx, y: wirePoints[wirePoints.length - 1].y },
                        { x: tx, y: ty },
                      ]
                        .map(p => `${p.x},${p.y}`)
                        .join(' ')}
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth={1.6}
                      strokeDasharray="4 3"
                    />
                  );
                })()}

                {/* Schematic Pin / Wire Junction Hover Indicator */}
                {(activeTool === 'wire' || activeTool === 'pin_wire') && mouseSvgPos && (() => {
                  const schSnap = findNearestSchematicTarget(mouseSvgPos.x, mouseSvgPos.y);
                  if (!schSnap) return null;
                  return (
                    <g transform={`translate(${schSnap.x}, ${schSnap.y})`} pointerEvents="none">
                      <circle cx={0} cy={0} r={5.5} fill="#2563eb" fillOpacity={0.18} stroke="#2563eb" strokeWidth={1.2} />
                      <circle cx={0} cy={0} r={2} fill="#1d4ed8" />
                    </g>
                  );
                })()}

                {/* Power Ports, Net Ties & Standalone Pins */}
                {activeSchPowerPorts.map(port => {
                  const isSelPort = selectedPowerPortId === port.id;
                  const strokeCol = isSelPort ? '#ea580c' : '#991b1b';
                  const tieLabel = port.label || 'NET1';
                  const tieTagW = Math.max(30, tieLabel.length * 6.8 + 12);
                  return (
                    <g
                      key={port.id}
                      transform={`translate(${port.x}, ${port.y}) rotate(${port.rotation || 0})`}
                      onPointerDown={e => {
                        if (e.button !== 0 || e.shiftKey) return;
                        if (activeTool === 'wire' || activeTool === 'pin_wire' || activeTool === 'place_component') {
                          return;
                        }
                        e.stopPropagation();
                        setSelectedPowerPortId(port.id);
                        setSelectedIds([]);
                        setSelectedGraphicId(null);
                        setSelectedWireId(null);
                        const pt = svgPointFromEvent(schSvgRef.current, e.clientX, e.clientY);
                        setPowerPortDragState({
                          portId: port.id,
                          startSvgX: pt.x,
                          startSvgY: pt.y,
                          origX: port.x,
                          origY: port.y,
                        });
                      }}
                      onContextMenu={e => {
                        if (port.kind === 'NET_TIE') {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedPowerPortId(port.id);
                          setNetTieEditId(port.id);
                        }
                      }}
                      className={activeTool === 'select' ? 'cursor-move' : 'cursor-pointer'}
                    >
                      {port.kind === 'NET_TIE' ? (
                        <rect x={-10} y={-14} width={tieTagW + 24} height={28} fill="transparent" />
                      ) : (
                        <rect x={-16} y={-26} width={32} height={60} fill="transparent" />
                      )}
                      {port.kind === 'VCC' ? (
                        <>
                          <line x1={0} y1={0} x2={0} y2={-16} stroke={strokeCol} strokeWidth={isSelPort ? 2.6 : 2} />
                          <line x1={-10} y1={-16} x2={10} y2={-16} stroke={strokeCol} strokeWidth={2.5} />
                          <text x={0} y={-22} textAnchor="middle" fontSize="10" fontWeight="bold" fill={strokeCol}>
                            {port.label}
                          </text>
                        </>
                      ) : port.kind === 'GND' ? (
                        <>
                          <line x1={0} y1={0} x2={0} y2={12} stroke={strokeCol} strokeWidth={isSelPort ? 2.6 : 2} />
                          <line x1={-12} y1={12} x2={12} y2={12} stroke={strokeCol} strokeWidth={2} />
                          <line x1={-8} y1={16} x2={8} y2={16} stroke={strokeCol} strokeWidth={1.6} />
                          <line x1={-4} y1={20} x2={4} y2={20} stroke={strokeCol} strokeWidth={1.3} />
                          <text x={0} y={32} textAnchor="middle" fontSize="9" fontWeight="bold" fill={strokeCol}>
                            GND
                          </text>
                        </>
                      ) : port.kind === 'PIN' ? (
                        <>
                          <line x1={-14} y1={0} x2={10} y2={0} stroke={strokeCol} strokeWidth={2} />
                          <circle cx={-14} cy={0} r={3} fill={isSelPort ? '#ea580c' : '#dc2626'} />
                          <text x={14} y={3} fontSize="9" fontWeight="bold" fill={isSelPort ? '#ea580c' : '#0f172a'}>
                            {port.label}
                          </text>
                        </>
                      ) : port.kind === 'NET_TIE' ? (
                        <>
                          <line x1={0} y1={0} x2={12} y2={0} stroke={strokeCol} strokeWidth={isSelPort ? 2.4 : 2} />
                          <rect
                            x={12}
                            y={-9}
                            width={tieTagW}
                            height={18}
                            rx={4}
                            fill={isSelPort ? '#ffedd5' : '#fef3c7'}
                            stroke={isSelPort ? '#ea580c' : '#b45309'}
                            strokeWidth={isSelPort ? 1.8 : 1.3}
                          />
                          <circle cx={0} cy={0} r={2.8} fill={isSelPort ? '#ea580c' : '#dc2626'} />
                          <text x={12 + tieTagW / 2} y={3.5} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#0f172a">
                            {tieLabel}
                          </text>
                        </>
                      ) : (
                        <path d="M -5 -5 L 5 5 M 5 -5 L -5 5" stroke={strokeCol} strokeWidth={2} />
                      )}
                    </g>
                  );
                })}

                {/* Schematic Construction Graphics (Selectable + Movable + Resize Dot Handles + Right-Click Dimensions) */}
                {activeSchGraphics.map(g => {
                    const isSelG = selectedGraphicId === g.id;
                    const col = isSelG ? '#ea580c' : '#262626';
                    const sw = g.strokeWidthMm
                      ? Math.max(0.8, g.strokeWidthMm)
                      : isSelG
                      ? 2.2
                      : 1.5;

                    const startSchGraphicMove = (e: React.PointerEvent) => {
                      if (activeTool !== 'select' || e.button !== 0 || e.shiftKey) return;
                      e.stopPropagation();
                      setSelectedGraphicId(g.id);
                      setSelectedIds([]);
                      setSelectedPowerPortId(null);
                      setSelectedWireId(null);
                      const pt = svgPointFromEvent(schSvgRef.current, e.clientX, e.clientY);
                      setGraphicDragState({
                        graphicId: g.id,
                        mode: 'move',
                        startSvgX: pt.x,
                        startSvgY: pt.y,
                        origX1: g.x1,
                        origY1: g.y1,
                        origX2: g.x2,
                        origY2: g.y2,
                        origPoints: g.points ? g.points.map(p => ({ ...p })) : undefined,
                        origArcCx: g.arcCx,
                        origArcCy: g.arcCy,
                        origArcRadius: g.arcRadius,
                        origArcStartAngle: g.arcStartAngle,
                        origArcEndAngle: g.arcEndAngle,
                        origArcClockwise: g.arcClockwise,
                      });
                    };

                    const startSchHandle = (
                      mode:
                        | 'p1'
                        | 'p2'
                        | 'poly_pt'
                        | 'arc_start'
                        | 'arc_end'
                        | 'edge_l'
                        | 'edge_r'
                        | 'edge_t'
                        | 'edge_b'
                        | 'corner_tl'
                        | 'corner_tr'
                        | 'corner_bl'
                        | 'corner_br'
                        | 'circle_r',
                      pointIndex?: number
                    ) => (e: React.PointerEvent) => {
                      if (e.button !== 0 || e.shiftKey) return;
                      e.stopPropagation();
                      const pt = svgPointFromEvent(schSvgRef.current, e.clientX, e.clientY);
                      setGraphicDragState({
                        graphicId: g.id,
                        mode,
                        pointIndex,
                        startSvgX: pt.x,
                        startSvgY: pt.y,
                        origX1: g.x1,
                        origY1: g.y1,
                        origX2: g.x2,
                        origY2: g.y2,
                        origPoints: g.points ? g.points.map(p => ({ ...p })) : undefined,
                        origArcCx: g.arcCx,
                        origArcCy: g.arcCy,
                        origArcRadius: g.arcRadius,
                        origArcStartAngle: g.arcStartAngle,
                        origArcEndAngle: g.arcEndAngle,
                        origArcClockwise: g.arcClockwise,
                      });
                    };

                    const gcx =
                      g.kind === 'circle' || g.kind === 'text' || g.kind === 'dimension'
                        ? g.x1
                        : g.kind === 'arc'
                        ? g.arcCx ?? (g.x1 + g.x2) / 2
                        : g.kind === 'poly' && g.points && g.points.length > 0
                        ? g.points.reduce((a, p) => a + p.x, 0) / g.points.length
                        : (g.x1 + g.x2) / 2;
                    const gcy =
                      g.kind === 'circle' || g.kind === 'text' || g.kind === 'dimension'
                        ? g.y1
                        : g.kind === 'arc'
                        ? g.arcCy ?? (g.y1 + g.y2) / 2
                        : g.kind === 'poly' && g.points && g.points.length > 0
                        ? g.points.reduce((a, p) => a + p.y, 0) / g.points.length
                        : (g.y1 + g.y2) / 2;

                    return (
                      <g
                        key={g.id}
                        transform={g.rotation ? `rotate(${g.rotation} ${gcx} ${gcy})` : undefined}
                        onPointerDown={startSchGraphicMove}
                        onContextMenu={e => {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedGraphicId(g.id);
                          if (g.kind === 'text') {
                            setTextEditorState({
                              isOpen: true,
                              scope: 'schematic',
                              targetGraphicId: g.id,
                              x: g.x1,
                              y: g.y1,
                            });
                          } else if (g.kind === 'rect' || g.kind === 'circle' || g.kind === 'arc') {
                            setDimModalGraphicId(g.id);
                          }
                        }}
                        className={activeTool === 'select' ? 'cursor-move' : ''}
                      >
                        {g.kind === 'rect' && (
                          <>
                            <rect
                              x={Math.min(g.x1, g.x2)}
                              y={Math.min(g.y1, g.y2)}
                              width={Math.abs(g.x2 - g.x1)}
                              height={Math.abs(g.y2 - g.y1)}
                              rx={g.cornerRadiusMm || 0}
                              ry={g.cornerRadiusMm || 0}
                              fill="none"
                              stroke="transparent"
                              strokeWidth={10}
                            />
                            <rect
                              x={Math.min(g.x1, g.x2)}
                              y={Math.min(g.y1, g.y2)}
                              width={Math.abs(g.x2 - g.x1)}
                              height={Math.abs(g.y2 - g.y1)}
                              rx={g.cornerRadiusMm || 0}
                              ry={g.cornerRadiusMm || 0}
                              fill="none"
                              stroke={col}
                              strokeWidth={sw}
                            />
                          </>
                        )}
                        {g.kind === 'circle' && (
                          <>
                            <circle
                              cx={g.x1}
                              cy={g.y1}
                              r={Math.max(2, Math.hypot(g.x2 - g.x1, g.y2 - g.y1))}
                              fill="none"
                              stroke="transparent"
                              strokeWidth={10}
                            />
                            <circle
                              cx={g.x1}
                              cy={g.y1}
                              r={Math.max(2, Math.hypot(g.x2 - g.x1, g.y2 - g.y1))}
                              fill="none"
                              stroke={col}
                              strokeWidth={sw}
                            />
                          </>
                        )}
                        {g.kind === 'arc' && (
                          <>
                            <path
                              d={buildArcSvgPathD(g)}
                              fill="none"
                              stroke="transparent"
                              strokeWidth={10}
                              strokeLinecap="round"
                            />
                            <path
                              d={buildArcSvgPathD(g)}
                              fill="none"
                              stroke={col}
                              strokeWidth={sw}
                              strokeLinecap="round"
                            />
                          </>
                        )}
                        {g.kind === 'poly' && g.points && (
                          <>
                            <path
                              d={buildPolySvgPathD(g.points, g.polyArcIndices, g.isClosed)}
                              fill="none"
                              stroke="transparent"
                              strokeWidth={10}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <path
                              d={buildPolySvgPathD(g.points, g.polyArcIndices, g.isClosed)}
                              fill="none"
                              stroke={col}
                              strokeWidth={sw}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </>
                        )}
                        {g.kind === 'dimension' && (() => {
                          const dx = g.x2 - g.x1;
                          const dy = g.y2 - g.y1;
                          const lenPx = Math.hypot(dx, dy);
                          const lenMm = lenPx / 10;
                          const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
                          const rulerH = 22;
                          const ticks: React.ReactNode[] = [];
                          const maxStep = Math.floor(lenMm / 0.5);
                          for (let i = 0; i <= maxStep; i++) {
                            const mmVal = i * 0.5;
                            const tx = mmVal * 10;
                            const isMajor = i % 5 === 0; // every 2.5mm
                            const isWhole = i % 2 === 0;
                            const th = isMajor ? 10 : isWhole ? 6.5 : 4;
                            ticks.push(
                              <line
                                key={`st_${i}`}
                                x1={tx}
                                y1={-rulerH / 2}
                                x2={tx}
                                y2={-rulerH / 2 + th}
                                stroke="#1e293b"
                                strokeWidth={isMajor ? 1.2 : 0.7}
                              />
                            );
                            if (isMajor) {
                              ticks.push(
                                <text
                                  key={`sl_${i}`}
                                  x={tx}
                                  y={rulerH / 2 - 3.5}
                                  textAnchor="middle"
                                  fontSize={7.5}
                                  fontWeight="bold"
                                  fontFamily="monospace"
                                  fill="#0f172a"
                                  pointerEvents="none"
                                >
                                  {mmVal % 1 === 0 ? mmVal.toFixed(0) : mmVal.toFixed(1)}
                                </text>
                              );
                            }
                          }
                          return (
                            <g>
                              <g transform={`translate(${g.x1}, ${g.y1}) rotate(${angleDeg})`}>
                                <rect
                                  x={0}
                                  y={-rulerH / 2}
                                  width={Math.max(4, lenPx)}
                                  height={rulerH}
                                  rx={2}
                                  fill="#facc15"
                                  fillOpacity={0.92}
                                  stroke={isSelG ? '#ea580c' : '#a16207'}
                                  strokeWidth={isSelG ? 2 : 1.1}
                                />
                                {ticks}
                                <rect
                                  x={Math.max(0, lenPx / 2 - 22)}
                                  y={-rulerH / 2 - 14}
                                  width={44}
                                  height={12}
                                  rx={2}
                                  fill="#fef08a"
                                  stroke="#ca8a04"
                                  strokeWidth={0.8}
                                  pointerEvents="none"
                                />
                                <text
                                  x={lenPx / 2}
                                  y={-rulerH / 2 - 5.5}
                                  textAnchor="middle"
                                  fontSize={8.5}
                                  fontWeight="bold"
                                  fontFamily="monospace"
                                  fill="#0f172a"
                                  pointerEvents="none"
                                >
                                  {lenMm.toFixed(1)}mm
                                </text>
                              </g>
                              <circle
                                cx={g.x1}
                                cy={g.y1}
                                r={isSelG ? 5 : 3.8}
                                fill="#ffffff"
                                stroke={isSelG ? '#ea580c' : '#a16207'}
                                strokeWidth={1.6}
                                onPointerDown={startSchHandle('p1')}
                                className="cursor-crosshair"
                              />
                              <circle
                                cx={g.x2}
                                cy={g.y2}
                                r={isSelG ? 5 : 3.8}
                                fill="#ffffff"
                                stroke={isSelG ? '#ea580c' : '#a16207'}
                                strokeWidth={1.6}
                                onPointerDown={startSchHandle('p2')}
                                className="cursor-crosshair"
                              />
                            </g>
                          );
                        })()}
                        {g.kind === 'text' && (() => {
                          const lines = g.textLines && g.textLines.length > 0
                            ? g.textLines
                            : [{ text: g.text || '', align: 'left' as const, bold: true, italic: false, fontSizePx: 12, fontFamily: 'Mogan Gothic' }];
                          const sx = g.mirrorX ? -1 : 1;
                          const sy = g.mirrorY ? -1 : 1;
                          return (
                            <g transform={`translate(${g.x1}, ${g.y1}) scale(${sx}, ${sy})`}>
                              {lines.map((ln, idx) => (
                                <text
                                  key={`st-${idx}`}
                                  x={0}
                                  y={idx * ((ln.fontSizePx || 12) * 1.25)}
                                  fontSize={ln.fontSizePx || 12}
                                  fontFamily={ln.fontFamily || 'Mogan Gothic'}
                                  fontWeight={ln.bold ? 'bold' : 'normal'}
                                  fontStyle={ln.italic ? 'italic' : 'normal'}
                                  textDecoration={ln.underline ? 'underline' : 'none'}
                                  textAnchor={ln.align === 'center' ? 'middle' : ln.align === 'right' ? 'end' : 'start'}
                                  fill={isSelG ? '#ea580c' : '#0f172a'}
                                >
                                  {ln.text}
                                </text>
                              ))}
                            </g>
                          );
                        })()}
                        {g.kind === 'line' && (
                          <>
                            <line
                              x1={g.x1}
                              y1={g.y1}
                              x2={g.x2}
                              y2={g.y2}
                              stroke="transparent"
                              strokeWidth={10}
                              strokeLinecap="round"
                            />
                            <line
                              x1={g.x1}
                              y1={g.y1}
                              x2={g.x2}
                              y2={g.y2}
                              stroke={col}
                              strokeWidth={sw}
                              strokeLinecap="round"
                            />
                          </>
                        )}
                        {isSelG && g.kind === 'rect' && (() => {
                          const rx0 = Math.min(g.x1, g.x2);
                          const rx1 = Math.max(g.x1, g.x2);
                          const ry0 = Math.min(g.y1, g.y2);
                          const ry1 = Math.max(g.y1, g.y2);
                          return (
                            <>
                              <line x1={rx0} y1={ry0} x2={rx0} y2={ry1} stroke="transparent" strokeWidth={12} onPointerDown={startSchHandle('edge_l')} className="cursor-ew-resize" />
                              <line x1={rx1} y1={ry0} x2={rx1} y2={ry1} stroke="transparent" strokeWidth={12} onPointerDown={startSchHandle('edge_r')} className="cursor-ew-resize" />
                              <line x1={rx0} y1={ry0} x2={rx1} y2={ry0} stroke="transparent" strokeWidth={12} onPointerDown={startSchHandle('edge_t')} className="cursor-ns-resize" />
                              <line x1={rx0} y1={ry1} x2={rx1} y2={ry1} stroke="transparent" strokeWidth={12} onPointerDown={startSchHandle('edge_b')} className="cursor-ns-resize" />
                              <circle cx={rx0} cy={ry0} r={4.2} fill="#ffffff" stroke="#ea580c" strokeWidth={1.5} onPointerDown={startSchHandle('corner_tl')} className="cursor-nwse-resize" />
                              <circle cx={rx1} cy={ry0} r={4.2} fill="#ffffff" stroke="#ea580c" strokeWidth={1.5} onPointerDown={startSchHandle('corner_tr')} className="cursor-nesw-resize" />
                              <circle cx={rx0} cy={ry1} r={4.2} fill="#ffffff" stroke="#ea580c" strokeWidth={1.5} onPointerDown={startSchHandle('corner_bl')} className="cursor-nesw-resize" />
                              <circle cx={rx1} cy={ry1} r={4.2} fill="#ffffff" stroke="#ea580c" strokeWidth={1.5} onPointerDown={startSchHandle('corner_br')} className="cursor-nwse-resize" />
                            </>
                          );
                        })()}
                        {isSelG && g.kind === 'circle' && (() => {
                          const r = Math.max(2, Math.hypot(g.x2 - g.x1, g.y2 - g.y1));
                          return (
                            <>
                              <circle cx={g.x1} cy={g.y1} r={r} fill="none" stroke="transparent" strokeWidth={12} onPointerDown={startSchHandle('circle_r')} className="cursor-ew-resize" />
                              <circle cx={g.x1 + r} cy={g.y1} r={4.2} fill="#ffffff" stroke="#ea580c" strokeWidth={1.5} onPointerDown={startSchHandle('circle_r')} className="cursor-ew-resize" />
                              <circle cx={g.x1 - r} cy={g.y1} r={4.2} fill="#ffffff" stroke="#ea580c" strokeWidth={1.5} onPointerDown={startSchHandle('circle_r')} className="cursor-ew-resize" />
                              <circle cx={g.x1} cy={g.y1 + r} r={4.2} fill="#ffffff" stroke="#ea580c" strokeWidth={1.5} onPointerDown={startSchHandle('circle_r')} className="cursor-ns-resize" />
                              <circle cx={g.x1} cy={g.y1 - r} r={4.2} fill="#ffffff" stroke="#ea580c" strokeWidth={1.5} onPointerDown={startSchHandle('circle_r')} className="cursor-ns-resize" />
                            </>
                          );
                        })()}
                        {isSelG && g.kind === 'poly' && g.points && g.points.map((pt, idx) => (
                          <circle
                            key={`sch_pt_${idx}`}
                            cx={pt.x}
                            cy={pt.y}
                            r={4.2}
                            fill="#ffffff"
                            stroke="#ea580c"
                            strokeWidth={1.5}
                            onPointerDown={startSchHandle('poly_pt', idx)}
                            className="cursor-move"
                          />
                        ))}
                        {isSelG && g.kind === 'arc' && (
                          <>
                            <circle
                              cx={g.x1}
                              cy={g.y1}
                              r={4.2}
                              fill="#ffffff"
                              stroke="#ea580c"
                              strokeWidth={1.5}
                              onPointerDown={startSchHandle('arc_start')}
                              className="cursor-move"
                            />
                            <circle
                              cx={g.x2}
                              cy={g.y2}
                              r={4.2}
                              fill="#ffffff"
                              stroke="#ea580c"
                              strokeWidth={1.5}
                              onPointerDown={startSchHandle('arc_end')}
                              className="cursor-move"
                            />
                          </>
                        )}
                        {isSelG && g.kind === 'line' && (
                          <>
                            <circle
                              cx={g.x1}
                              cy={g.y1}
                              r={4.2}
                              fill="#ffffff"
                              stroke="#ea580c"
                              strokeWidth={1.5}
                              onPointerDown={startSchHandle('p1')}
                              className="cursor-nwse-resize"
                            />
                            <circle
                              cx={g.x2}
                              cy={g.y2}
                              r={4.2}
                              fill="#ffffff"
                              stroke="#ea580c"
                              strokeWidth={1.5}
                              onPointerDown={startSchHandle('p2')}
                              className="cursor-nwse-resize"
                            />
                          </>
                        )}
                      </g>
                    );
                  })}

                {/* Endpoint Snap Highlights when drawing Schematic Lines / Arcs / Polylines */}
                {(activeTool === 'line' || activeTool === 'arc' || activeTool === 'poly') &&
                  activeSchGraphics
                    .filter(g => g.kind === 'line' || g.kind === 'arc' || g.kind === 'poly')
                    .map(g => {
                      const pA = g.kind === 'poly' && g.points?.length ? g.points[0] : { x: g.x1, y: g.y1 };
                      const pB =
                        g.kind === 'poly' && g.points?.length ? g.points[g.points.length - 1] : { x: g.x2, y: g.y2 };
                      return (
                        <g key={`sch_ep_${g.id}`} pointerEvents="none">
                          <circle cx={pA.x} cy={pA.y} r={4.5} fill="none" stroke="#2563eb" strokeOpacity={0.65} strokeWidth={1.1} />
                          <circle cx={pB.x} cy={pB.y} r={4.5} fill="none" stroke="#2563eb" strokeOpacity={0.65} strokeWidth={1.1} />
                        </g>
                      );
                    })}

                {/* Live Construction Shape & Yellow Meter Rule Preview in Schematic */}
                {shapeDraft && (activeTool === 'rect' || activeTool === 'circle' || activeTool === 'arc' || activeTool === 'poly' || activeTool === 'line' || activeTool === 'dimension') && (() => {
                  const previewCol = '#fef08a';
                  if (activeTool === 'dimension') {
                    const dx = shapeDraft.x2 - shapeDraft.x1;
                    const dy = shapeDraft.y2 - shapeDraft.y1;
                    const lenPx = Math.hypot(dx, dy);
                    const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
                    return (
                      <g pointerEvents="none" transform={`translate(${shapeDraft.x1}, ${shapeDraft.y1}) rotate(${ang})`}>
                        <rect x={0} y={-10} width={Math.max(4, lenPx)} height={20} rx={2} fill="#facc15" fillOpacity={0.7} stroke="#a16207" strokeWidth={1.1} />
                        <text x={lenPx / 2} y={3} textAnchor="middle" fontSize={9} fontWeight="bold" fill="#0f172a">
                          {(lenPx / 10).toFixed(1)}mm
                        </text>
                      </g>
                    );
                  }
                  if (activeTool === 'circle') {
                    return (
                      <circle
                        cx={shapeDraft.x1}
                        cy={shapeDraft.y1}
                        r={Math.max(2, Math.hypot(shapeDraft.x2 - shapeDraft.x1, shapeDraft.y2 - shapeDraft.y1))}
                        fill="none"
                        stroke={previewCol}
                        strokeDasharray="4 3"
                        strokeWidth={1.6}
                        pointerEvents="none"
                      />
                    );
                  }
                  if (activeTool === 'arc') {
                    const cx = shapeDraft.arcCx ?? shapeDraft.x1;
                    const cy = shapeDraft.arcCy ?? shapeDraft.y1;
                    if (shapeDraft.arcStep === 'radius') {
                      const r = Math.hypot(shapeDraft.x2 - cx, shapeDraft.y2 - cy);
                      return (
                        <g pointerEvents="none">
                          <circle cx={cx} cy={cy} r={3.5} fill={previewCol} />
                          <line x1={cx} y1={cy} x2={shapeDraft.x2} y2={shapeDraft.y2} stroke={previewCol} strokeDasharray="4 3" strokeWidth={1.4} />
                          {r > 2 && (
                            <circle cx={cx} cy={cy} r={r} fill="none" stroke={previewCol} strokeOpacity={0.35} strokeDasharray="3 3" strokeWidth={1.2} />
                          )}
                        </g>
                      );
                    }
                    return (
                      <g pointerEvents="none">
                        <circle cx={cx} cy={cy} r={3.2} fill={previewCol} />
                        <line x1={cx} y1={cy} x2={shapeDraft.x1} y2={shapeDraft.y1} stroke={previewCol} strokeOpacity={0.4} strokeDasharray="3 3" strokeWidth={1.1} />
                        <line x1={cx} y1={cy} x2={shapeDraft.x2} y2={shapeDraft.y2} stroke={previewCol} strokeOpacity={0.4} strokeDasharray="3 3" strokeWidth={1.1} />
                        <path
                          d={buildArcSvgPathD({
                            x1: shapeDraft.x1,
                            y1: shapeDraft.y1,
                            x2: shapeDraft.x2,
                            y2: shapeDraft.y2,
                            arcCx: shapeDraft.arcCx,
                            arcCy: shapeDraft.arcCy,
                            arcRadius: shapeDraft.arcRadius,
                            arcStartAngle: shapeDraft.arcStartAngle,
                            arcEndAngle: shapeDraft.arcEndAngle,
                            arcClockwise: shapeDraft.arcClockwise,
                          })}
                          fill="none"
                          stroke={previewCol}
                          strokeWidth={1.8}
                          strokeLinecap="round"
                        />
                      </g>
                    );
                  }
                  if (activeTool === 'poly' && shapeDraft.pts) {
                    const cursorPt = mouseSvgPos
                      ? getConstructPoint(mouseSvgPos, 'schematic', shapeDraft.pts[shapeDraft.pts.length - 1], shapeDraft.pts)
                      : { x: shapeDraft.x2, y: shapeDraft.y2 };
                    return (
                      <g pointerEvents="none">
                        <path
                          d={buildPolySvgPathD([...shapeDraft.pts, cursorPt], shapeDraft.arcIndices, false)}
                          fill="none"
                          stroke={previewCol}
                          strokeWidth={1.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        {shapeDraft.pts.map((pt, idx) => (
                          <circle key={`sch_dp_${idx}`} cx={pt.x} cy={pt.y} r={3} fill={previewCol} stroke="#ca8a04" strokeWidth={0.8} />
                        ))}
                      </g>
                    );
                  }
                  if (activeTool === 'line') {
                    return (
                      <line
                        x1={shapeDraft.x1}
                        y1={shapeDraft.y1}
                        x2={shapeDraft.x2}
                        y2={shapeDraft.y2}
                        stroke={previewCol}
                        strokeWidth={1.6}
                        strokeLinecap="round"
                        pointerEvents="none"
                      />
                    );
                  }
                  return (
                    <rect
                      x={Math.min(shapeDraft.x1, shapeDraft.x2)}
                      y={Math.min(shapeDraft.y1, shapeDraft.y2)}
                      width={Math.abs(shapeDraft.x2 - shapeDraft.x1)}
                      height={Math.abs(shapeDraft.y2 - shapeDraft.y1)}
                      fill="none"
                      stroke={previewCol}
                      strokeDasharray="4 3"
                      strokeWidth={1.6}
                      pointerEvents="none"
                    />
                  );
                })()}

                {/* Placed Schematic Components (Selected = Orange-Red Highlight) */}
                {activeSchComponents.map(comp => {
                  const { boxW, boxH, leftPins, rightPins, perTop, perBottom, map } =
                    getPinOffsetsForComponent(comp);
                  const isSel = selectedIds.includes(comp.instanceId);

                  const customSymbolEl = renderCustomSchematicSymbolBody(
                    comp.name,
                    boxW,
                    boxH,
                    isSel ? '#ea580c' : '#0f172a',
                    isSel
                  );
                  const hasCustomSymbol = Boolean(customSymbolEl);
                  const schOrig = dragMoveState?.scope === 'schematic'
                    ? dragMoveState.origPositions.find(o => o.id === comp.instanceId)
                    : undefined;
                  const renderSchX = schOrig ? snapSch(schOrig.x + dragMoveState!.dx) : comp.schX;
                  const renderSchY = schOrig ? snapSch(schOrig.y + dragMoveState!.dy) : comp.schY;
                  return (
                    <g
                      key={comp.instanceId}
                      ref={node => {
                        const k = `schematic:${comp.instanceId}`;
                        if (node) compGroupRefs.current.set(k, node);
                        else compGroupRefs.current.delete(k);
                      }}
                      transform={`translate(${renderSchX}, ${renderSchY}) rotate(${comp.schRotation})`}
                      onPointerDown={e => {
                        if (e.button !== 0 || e.shiftKey) return;
                        e.stopPropagation();
                        const multiIds = e.ctrlKey
                          ? Array.from(new Set([...selectedIds, comp.instanceId]))
                          : selectedIds.includes(comp.instanceId)
                          ? selectedIds
                          : [comp.instanceId];
                        setSelectedIds(multiIds);
                        setSelectedPowerPortId(null);
                        setSelectedGraphicId(null);
                        setSelectedWireId(null);

                        if (activeTool === 'select' || moveModeActive || e.detail === 2) {
                          const pt = svgPointFromEvent(schSvgRef.current, e.clientX, e.clientY);
                          const origPositions = project.components
                            .filter(c => multiIds.includes(c.instanceId))
                            .map(c => ({ id: c.instanceId, x: c.schX, y: c.schY, rot: c.schRotation }));
                          setDragMoveState({
                            scope: 'schematic',
                            startSvgX: pt.x,
                            startSvgY: pt.y,
                            dx: 0,
                            dy: 0,
                            origPositions,
                          });
                        }
                      }}
                      className="cursor-move"
                    >
                      <rect
                        x={-boxW / 2}
                        y={-boxH / 2}
                        width={boxW}
                        height={boxH}
                        fill={isSel ? '#fed7aa' : '#fef08a'}
                        stroke={isSel ? '#ea580c' : '#991b1b'}
                        strokeWidth={isSel ? 3 : 1.5}
                      />
                      {customSymbolEl}
                      {/* Reference Designator: top-left, independently draggable */}
                      <text
                        x={-boxW / 2 + (comp.schRefDx ?? 0)}
                        y={-boxH / 2 - 5 + (comp.schRefDy ?? 0)}
                        textAnchor="start"
                        fontSize="11"
                        fontWeight="bold"
                        fill={isSel ? '#ea580c' : '#1e3a8a'}
                        onPointerDown={e => {
                          if (activeTool === 'wire' || activeTool === 'pin_wire' || e.button !== 0 || e.shiftKey) return;
                          e.stopPropagation();
                          setSelectedIds([comp.instanceId]);
                          const pt = svgPointFromEvent(schSvgRef.current, e.clientX, e.clientY);
                          setLabelDragState({
                            instanceId: comp.instanceId,
                            field: 'schRef',
                            startSvgX: pt.x,
                            startSvgY: pt.y,
                            origDx: comp.schRefDx ?? 0,
                            origDy: comp.schRefDy ?? 0,
                            rotationDeg: comp.schRotation,
                          });
                        }}
                        className="cursor-grab active:cursor-grabbing"
                      >
                        {comp.designator}
                      </text>
                      {/* Component Value / Name: bottom-right, independently draggable */}
                      <text
                        x={boxW / 2 + (comp.schValDx ?? 0)}
                        y={boxH / 2 + 12 + (comp.schValDy ?? 0)}
                        textAnchor="end"
                        fontSize="10"
                        fontWeight="semibold"
                        fill={isSel ? '#ea580c' : '#334155'}
                        onPointerDown={e => {
                          if (activeTool === 'wire' || activeTool === 'pin_wire' || e.button !== 0 || e.shiftKey) return;
                          e.stopPropagation();
                          setSelectedIds([comp.instanceId]);
                          const pt = svgPointFromEvent(schSvgRef.current, e.clientX, e.clientY);
                          setLabelDragState({
                            instanceId: comp.instanceId,
                            field: 'schVal',
                            startSvgX: pt.x,
                            startSvgY: pt.y,
                            origDx: comp.schValDx ?? 0,
                            origDy: comp.schValDy ?? 0,
                            rotationDeg: comp.schRotation,
                          });
                        }}
                        className="cursor-grab active:cursor-grabbing"
                      >
                        {comp.name}
                      </text>

                      {[...leftPins, ...rightPins, ...perTop, ...perBottom].map(pin => {
                        const info = map.get(String(pin.number));
                        if (!info) return null;
                        const edgeX =
                          info.side === 'left'
                            ? -boxW / 2
                            : info.side === 'right'
                            ? boxW / 2
                            : info.dx;
                        const edgeY =
                          info.side === 'top'
                            ? -boxH / 2
                            : info.side === 'bottom'
                            ? boxH / 2
                            : info.dy;
                        const isVert = info.side === 'top' || info.side === 'bottom';
                        const numX =
                          info.side === 'left'
                            ? edgeX - 5
                            : info.side === 'right'
                            ? edgeX + 5
                            : edgeX - 3.5;
                        const numY =
                          info.side === 'top'
                            ? edgeY - 5
                            : info.side === 'bottom'
                            ? edgeY + 5
                            : edgeY - 3;
                        const nameX =
                          info.side === 'left'
                            ? edgeX + 5
                            : info.side === 'right'
                            ? edgeX - 5
                            : info.dx + 3;
                        const nameY =
                          info.side === 'top'
                            ? edgeY + 5
                            : info.side === 'bottom'
                            ? edgeY - 5
                            : info.dy + 3;
                        return (
                          <g
                            key={String(pin.number)}
                            onClick={e =>
                              handleSchematicPinClick(
                                e,
                                comp,
                                pin.number,
                                pin.name,
                                info.dx,
                                info.dy
                              )
                            }
                            className="cursor-pointer"
                          >
                            <line
                              x1={edgeX}
                              y1={edgeY}
                              x2={info.dx}
                              y2={info.dy}
                              stroke={isSel ? '#ea580c' : '#991b1b'}
                              strokeWidth={1.6}
                            />
                            <circle cx={info.dx} cy={info.dy} r={3.2} fill="#dc2626" />
                            <text
                              x={numX}
                              y={numY}
                              transform={isVert ? `rotate(-90 ${numX} ${numY})` : undefined}
                              textAnchor={
                                info.side === 'left'
                                  ? 'end'
                                  : info.side === 'right'
                                  ? 'start'
                                  : info.side === 'top'
                                  ? 'start'
                                  : 'end'
                              }
                              fontSize="7.5"
                              fontFamily="monospace"
                              fontWeight="bold"
                              fill="#475569"
                            >
                              {pin.number}
                            </text>
                            {!hasCustomSymbol && (
                              <text
                                x={nameX}
                                y={nameY}
                                transform={isVert ? `rotate(-90 ${nameX} ${nameY})` : undefined}
                                textAnchor={
                                  info.side === 'left'
                                    ? 'start'
                                    : info.side === 'right'
                                    ? 'end'
                                    : info.side === 'top'
                                    ? 'end'
                                    : 'start'
                                }
                                fontSize="8.2"
                                fontWeight="600"
                                fill="#1e293b"
                              >
                                {pin.name}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </g>
                  );
                })}

                {/* Faint Carried-on-Cursor Ghost Preview (Components, GND, VCC, NC, PIN) */}
                {mouseSvgPos && activeTool === 'place_component' && carriedComponent && (() => {
                  const gx = snapSch(mouseSvgPos.x);
                  const gy = snapSch(mouseSvgPos.y);
                  if (carriedComponent.packageType === 'POWER-SYM' || carriedComponent.name.trim().toUpperCase() === 'GND') {
                    return (
                      <g transform={`translate(${gx}, ${gy})`} opacity={0.45} pointerEvents="none">
                        <line x1={0} y1={0} x2={0} y2={12} stroke="#991b1b" strokeWidth={2} />
                        <line x1={-12} y1={12} x2={12} y2={12} stroke="#991b1b" strokeWidth={2} />
                        <line x1={-8} y1={16} x2={8} y2={16} stroke="#991b1b" strokeWidth={1.6} />
                        <line x1={-4} y1={20} x2={4} y2={20} stroke="#991b1b" strokeWidth={1.3} />
                        <text x={0} y={32} textAnchor="middle" fontSize="9" fontWeight="bold" fill="#991b1b">
                          GND
                        </text>
                      </g>
                    );
                  }
                  const fakeComp: PcbPlacedComponent = {
                    instanceId: 'ghost',
                    componentId: carriedComponent.id,
                    designator: getNextDesignator(carriedComponent, project.components),
                    name: carriedComponent.name,
                    packageType: carriedComponent.packageType,
                    schX: gx,
                    schY: gy,
                    schRotation: 0,
                    pcbX: 0,
                    pcbY: 0,
                    pcbRotation: 0,
                    pcbLayer: 'top',
                    pins: carriedComponent.pins || [],
                    pads: carriedComponent.pads || [],
                  };
                  const { boxW, boxH, leftPins, rightPins, perTop, perBottom, map } =
                    getPinOffsetsForComponent(fakeComp);
                  return (
                    <g transform={`translate(${gx}, ${gy})`} opacity={0.45} pointerEvents="none">
                      <rect x={-boxW / 2} y={-boxH / 2} width={boxW} height={boxH} fill="#fef08a" stroke="#991b1b" strokeWidth={1.5} />
                      {renderCustomSchematicSymbolBody(fakeComp.name, boxW, boxH, '#0f172a', false)}
                      <text x={-boxW / 2} y={-boxH / 2 - 5} textAnchor="start" fontSize="11" fontWeight="bold" fill="#1e3a8a">
                        {fakeComp.designator}
                      </text>
                      <text x={boxW / 2} y={boxH / 2 + 12} textAnchor="end" fontSize="10" fontWeight="semibold" fill="#334155">
                        {fakeComp.name}
                      </text>
                      {[...leftPins, ...rightPins, ...perTop, ...perBottom].map(pin => {
                        const info = map.get(String(pin.number));
                        if (!info) return null;
                        const edgeX = info.side === 'left' ? -boxW / 2 : info.side === 'right' ? boxW / 2 : info.dx;
                        const edgeY = info.side === 'top' ? -boxH / 2 : info.side === 'bottom' ? boxH / 2 : info.dy;
                        return (
                          <g key={String(pin.number)}>
                            <line x1={edgeX} y1={edgeY} x2={info.dx} y2={info.dy} stroke="#991b1b" strokeWidth={1.6} />
                            <circle cx={info.dx} cy={info.dy} r={3.2} fill="#dc2626" />
                          </g>
                        );
                      })}
                    </g>
                  );
                })()}

                {mouseSvgPos && (activeTool === 'vcc' || activeTool === 'gnd' || activeTool === 'net_tie' || activeTool === 'pin_wire') && (() => {
                  const gx = snapSch(mouseSvgPos.x);
                  const gy = snapSch(mouseSvgPos.y);
                  return (
                    <g transform={`translate(${gx}, ${gy})`} opacity={0.45} pointerEvents="none">
                      {activeTool === 'vcc' ? (
                        <>
                          <line x1={0} y1={0} x2={0} y2={-16} stroke="#991b1b" strokeWidth={2} />
                          <line x1={-10} y1={-16} x2={10} y2={-16} stroke="#991b1b" strokeWidth={2.5} />
                          <text x={0} y={-22} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#991b1b">
                            +5V
                          </text>
                        </>
                      ) : activeTool === 'gnd' ? (
                        <>
                          <line x1={0} y1={0} x2={0} y2={12} stroke="#991b1b" strokeWidth={2} />
                          <line x1={-12} y1={12} x2={12} y2={12} stroke="#991b1b" strokeWidth={2} />
                          <line x1={-8} y1={16} x2={8} y2={16} stroke="#991b1b" strokeWidth={1.6} />
                          <line x1={-4} y1={20} x2={4} y2={20} stroke="#991b1b" strokeWidth={1.3} />
                          <text x={0} y={32} textAnchor="middle" fontSize="9" fontWeight="bold" fill="#991b1b">
                            GND
                          </text>
                        </>
                      ) : activeTool === 'pin_wire' ? (
                        <>
                          <line x1={-14} y1={0} x2={10} y2={0} stroke="#991b1b" strokeWidth={2} />
                          <circle cx={-14} cy={0} r={3} fill="#dc2626" />
                        </>
                      ) : (
                        <>
                          <line x1={0} y1={0} x2={12} y2={0} stroke="#991b1b" strokeWidth={2} />
                          <rect x={12} y={-9} width={38} height={18} rx={4} fill="#fef3c7" stroke="#b45309" strokeWidth={1.3} />
                          <circle cx={0} cy={0} r={2.8} fill="#dc2626" />
                          <text x={31} y={3.5} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#0f172a">
                            NET
                          </text>
                        </>
                      )}
                    </g>
                  );
                })()}

                {/* Drag Marquee Rectangle */}
                {marqueeState && (
                  <rect
                    x={Math.min(marqueeState.x1, marqueeState.x2)}
                    y={Math.min(marqueeState.y1, marqueeState.y2)}
                    width={Math.abs(marqueeState.x2 - marqueeState.x1)}
                    height={Math.abs(marqueeState.y2 - marqueeState.y1)}
                    fill="#ea580c"
                    fillOpacity={0.14}
                    stroke="#ea580c"
                    strokeDasharray="5 3"
                    strokeWidth={1.5}
                  />
                )}
              </svg>
              </div>
            </div>
          )}

          {/* SECTION 2: DARK BLUISH PCB LAYOUT CANVAS */}
          {activeSection === 'pcb' && (
            <div
              ref={pcbScrollRef}
              onPointerDownCapture={e => {
                if (e.shiftKey && e.button === 0) {
                  e.preventDefault();
                  e.stopPropagation();
                  const container = e.currentTarget;
                  setPanState({
                    scope: 'pcb',
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    scrollLeft: container.scrollLeft,
                    scrollTop: container.scrollTop,
                  });
                }
              }}
              className="flex-1 overflow-auto bg-[#3b485c]"
            >
              <div className="inline-block shrink-0" style={{ padding: `${WORKSPACE_PAN_PAD}px` }}>
                <div className="relative inline-block">
                <svg
                  ref={pcbSvgRef}
                  width={pcbWorkspaceBounds.width * 6 * pcbZoom}
                  height={pcbWorkspaceBounds.height * 6 * pcbZoom}
                  viewBox={`${pcbWorkspaceBounds.minX} ${pcbWorkspaceBounds.minY} ${pcbWorkspaceBounds.width} ${pcbWorkspaceBounds.height}`}
                  shapeRendering="auto"
                  onPointerDown={handlePcbMouseDown}
                  onPointerMove={e => handleCanvasPointerMove(e, 'pcb')}
                  onPointerUp={() => handleCanvasPointerUp('pcb')}
                  onPointerLeave={() => {
                    setMouseSvgPos(null);
                    if (activeTool === 'trace') {
                      routerOverlayRef.current?.pushSnapshot(
                        tracePoints.length > 0 ? routerStateMachineRef.current.getSnapshot() : null
                      );
                    }
                  }}
                  style={{
                    cursor: panState
                      ? 'grabbing'
                      : activeTool === 'trace'
                      ? PENCIL_CURSOR_LIGHT
                      : 'default',
                  }}
                  className="block"
                >
                {/* Full-sheet Fine Adaptive PCB Grid (1cm -> 5mm -> 1mm -> 0.25mm -> 0.05mm on deep zoom) */}
                {gridMode !== 'off' && (
                  <defs>
                    {gridMode === 'lines' ? (
                      <>
                        {pcbZoom >= 5.2 && (
                          <pattern id="pcb005mm" width="0.05" height="0.05" patternUnits="userSpaceOnUse">
                            <path d="M 0.05 0 L 0 0 0 0.05" fill="none" stroke="#46566b" strokeWidth="0.004" />
                          </pattern>
                        )}
                        {pcbZoom >= 2.8 && (
                          <pattern id="pcb025mm" width="0.25" height="0.25" patternUnits="userSpaceOnUse">
                            {pcbZoom >= 5.2 && <rect width="0.25" height="0.25" fill="url(#pcb005mm)" />}
                            <path d="M 0.25 0 L 0 0 0 0.25" fill="none" stroke="#4a5a70" strokeWidth="0.009" />
                          </pattern>
                        )}
                        {pcbZoom >= 1.25 && (
                          <pattern id="pcb1mm" width="1" height="1" patternUnits="userSpaceOnUse">
                            {pcbZoom >= 2.8 && <rect width="1" height="1" fill="url(#pcb025mm)" />}
                            <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#51637a" strokeWidth="0.022" />
                          </pattern>
                        )}
                        <pattern id="pcb5mm" width="5" height="5" patternUnits="userSpaceOnUse">
                          {pcbZoom >= 1.25 && <rect width="5" height="5" fill="url(#pcb1mm)" />}
                          {pcbZoom >= 0.7 && (
                            <path d="M 5 0 L 0 0 0 5" fill="none" stroke="#5f728c" strokeWidth="0.038" />
                          )}
                        </pattern>
                        <pattern id="pcb1cm" width="10" height="10" patternUnits="userSpaceOnUse">
                          <rect width="10" height="10" fill="url(#pcb5mm)" />
                          <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#788ba6" strokeWidth="0.06" />
                        </pattern>
                      </>
                    ) : (
                      <pattern
                        id="pcbDots"
                        width={Math.max(pcbZoom >= 4.5 ? 0.05 : pcbZoom >= 2.2 ? 0.25 : 0.5, gridScaleMm)}
                        height={Math.max(pcbZoom >= 4.5 ? 0.05 : pcbZoom >= 2.2 ? 0.25 : 0.5, gridScaleMm)}
                        patternUnits="userSpaceOnUse"
                      >
                        <circle
                          cx="0.08"
                          cy="0.08"
                          r={pcbZoom >= 4.5 ? 0.014 : pcbZoom >= 2.2 ? 0.03 : 0.06}
                          fill="#94a3b8"
                        />
                      </pattern>
                    )}
                  </defs>
                )}

                {gridMode !== 'off' && (
                  <rect
                    x={pcbWorkspaceBounds.minX}
                    y={pcbWorkspaceBounds.minY}
                    width={pcbWorkspaceBounds.width}
                    height={pcbWorkspaceBounds.height}
                    fill={gridMode === 'lines' ? 'url(#pcb1cm)' : 'url(#pcbDots)'}
                  />
                )}

                {/* Auto-expanding Faint Workspace Page Frame */}
                <rect
                  x={pcbWorkspaceBounds.minX + 1.5}
                  y={pcbWorkspaceBounds.minY + 1.5}
                  width={pcbWorkspaceBounds.width - 3}
                  height={pcbWorkspaceBounds.height - 3}
                  fill="none"
                  stroke="#94a3b8"
                  strokeOpacity={0.28}
                  strokeDasharray="1.8 1.2"
                  strokeWidth={0.18}
                  pointerEvents="none"
                />

                {/* Origin (0,0) Center Reference Indicator */}
                <g pointerEvents="none" opacity={0.65}>
                  <line x1={-3.5} y1={0} x2={3.5} y2={0} stroke="#cbd5e1" strokeWidth={0.12} />
                  <line x1={0} y1={-3.5} x2={0} y2={3.5} stroke="#cbd5e1" strokeWidth={0.12} />
                  <circle cx={0} cy={0} r={0.85} fill="none" stroke="#cbd5e1" strokeWidth={0.12} />
                  <text x={1.4} y={-1.2} fontSize="1.6" fill="#cbd5e1" fontFamily="monospace">
                    (0,0)
                  </text>
                </g>

                {/* Unified Board Substrate + White Interior Cutout Holes + Board Clip Path */}
                <defs>
                  <clipPath id="pcb-board-clip" clipRule="evenodd">
                    <path d={pcbBoardSubstrateSvgPath} clipRule="evenodd" />
                  </clipPath>
                </defs>
                {isLayerVisible('outline') && (
                  <>
                    <path
                      d={pcbBoardSubstrateSvgPath}
                      fillRule="evenodd"
                      fill={
                        project.setup.boardMode === 'flexible'
                          ? '#e2e8f0'
                          : project.setup.boardMode === 'single_layer'
                          ? project.setup.boardColorMode === 'default_yellow'
                            ? '#d6b65e'
                            : '#d6b65e'
                          : project.setup.boardColorMode === 'default_yellow'
                          ? '#d6b65e'
                          : project.setup.pcbColor || '#4ea84f'
                      }
                      fillOpacity={
                        project.setup.boardMode === 'flexible'
                          ? 0.14
                          : pcbOutlineGraphics.length > 0
                          ? 0.42
                          : 0.34
                      }
                      stroke={pcbOutlineGraphics.length === 0 ? getLayerColor('outline') || '#0ea5e9' : 'none'}
                      strokeOpacity={0.55}
                      strokeDasharray={pcbOutlineGraphics.length === 0 ? '1.8 1.2' : undefined}
                      strokeWidth={pcbOutlineGraphics.length === 0 ? 0.22 : 0}
                      pointerEvents="none"
                    />
                    {pcbOutlineAnalysis.cutoutHoles.map((hole, idx) => (
                      <polygon
                        key={`cutout_hole_${idx}`}
                        points={hole.map(p => `${p.x},${p.y}`).join(' ')}
                        fill="#3b485c"
                        fillOpacity={1}
                        stroke="#facc15"
                        strokeWidth={0.2}
                        pointerEvents="none"
                      />
                    ))}
                  </>
                )}

                {/* Power Plane Zones (Exact Computational Geometry Copper Pour Islands + Cutout Voids; non-blocking during trace routing) */}
                {project.zones.map(z => {
                  const zoneInteractive = activeTool === 'select';
                  if (z.isCutout) {
                    return (
                      <rect
                        key={z.id}
                        x={z.x}
                        y={z.y}
                        width={z.width}
                        height={z.height}
                        fill="#3b485c"
                        stroke="#94a3b8"
                        strokeDasharray="0.8 0.5"
                        strokeWidth={0.22}
                        pointerEvents={zoneInteractive ? 'auto' : 'none'}
                        onContextMenu={e => {
                          if (!zoneInteractive) return;
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedZoneId(z.id);
                          setEditingZoneId(z.id);
                        }}
                      />
                    );
                  }
                  if (!isLayerVisible(z.layer)) return null;
                  const col = getLayerColor(z.layer);
                  const isSelZ = selectedZoneId === z.id;
                  const zonePath = rebuiltZonePaths.get(z.id) || '';
                  return (
                    <g
                      key={z.id}
                      pointerEvents={zoneInteractive ? 'stroke' : 'none'}
                      onClick={e => {
                        if (!zoneInteractive) return;
                        e.stopPropagation();
                        setSelectedZoneId(z.id);
                      }}
                      onContextMenu={e => {
                        if (!zoneInteractive) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedZoneId(z.id);
                        setEditingZoneId(z.id);
                      }}
                      className={zoneInteractive ? 'cursor-pointer' : ''}
                    >
                      {zonePath && (
                        <path
                          d={zonePath}
                          fillRule="evenodd"
                          fill={col}
                          fillOpacity={0.34}
                          clipPath="url(#pcb-board-clip)"
                          pointerEvents="none"
                        />
                      )}
                      {z.shapeKind === 'circle' ? (
                        <ellipse
                          cx={z.x + z.width / 2}
                          cy={z.y + z.height / 2}
                          rx={z.width / 2}
                          ry={z.height / 2}
                          fill="none"
                          stroke={isSelZ ? '#ffffff' : col}
                          strokeWidth={isSelZ ? 0.45 : 0.25}
                          strokeDasharray="0.9 0.45"
                        />
                      ) : z.shapeKind === 'poly' && z.points && z.points.length >= 3 ? (
                        <polygon
                          points={z.points.map(p => `${p.x},${p.y}`).join(' ')}
                          fill="none"
                          stroke={isSelZ ? '#ffffff' : col}
                          strokeWidth={isSelZ ? 0.45 : 0.25}
                          strokeDasharray="0.9 0.45"
                        />
                      ) : (
                        <rect
                          x={z.x}
                          y={z.y}
                          width={z.width}
                          height={z.height}
                          fill="none"
                          stroke={isSelZ ? '#ffffff' : col}
                          strokeWidth={isSelZ ? 0.45 : 0.25}
                          strokeDasharray="0.9 0.45"
                        />
                      )}
                      <text
                        x={z.x + 1.1}
                        y={z.y + 2.2}
                        fontSize="1.6"
                        fontWeight="bold"
                        fill={col}
                        fillOpacity={0.85}
                        pointerEvents={zoneInteractive ? 'auto' : 'none'}
                      >
                        {z.netName}
                      </text>
                    </g>
                  );
                })}

                {/* PCB Construction Graphics & Board Outlines rendered beneath components/pads/traces with stroke-only hit-testing so interior clicks always hit parts */}
                {(() => {
                  const pcbGraphics = project.graphics.filter(g => g.scope === 'pcb');
                  const silkGraphics = pcbGraphics.filter(g => !g.isBoardOutline);
                  const outlineGraphics = pcbGraphics.filter(g => g.isBoardOutline);

                  const renderPcbGraphicItem = (g: PcbGraphicItem) => {
                    const isSelG = selectedGraphicId === g.id;
                    const isSolid = g.application === 'solid';
                    const isCopperGfx = g.graphicType === 'copper';
                    const col = isSelG
                      ? '#ffffff'
                      : g.isBoardOutline
                      ? '#facc15'
                      : isCopperGfx
                      ? getLayerColor(g.layer === 'bottom' ? 'bottom' : 'top')
                      : project.setup.silkscreenColor || '#ffffff';
                    const strokeW = g.strokeWidthMm
                      ? Math.max(0.08, g.strokeWidthMm)
                      : isSelG
                      ? g.isBoardOutline
                        ? 0.52
                        : 0.34
                      : g.isBoardOutline
                      ? 0.34
                      : 0.18;
                    const strokeHitEvents = activeTool === 'select' ? 'stroke' : 'none';

                    const startMove = (e: React.PointerEvent) => {
                      if (activeTool !== 'select' || e.button !== 0 || e.shiftKey) return;
                      e.stopPropagation();
                      setSelectedGraphicId(g.id);
                      setSelectedIds([]);
                      setSelectedPadId(null);
                      const pt = svgPointFromEvent(pcbSvgRef.current, e.clientX, e.clientY);
                      setGraphicDragState({
                        graphicId: g.id,
                        mode: 'move',
                        startSvgX: pt.x,
                        startSvgY: pt.y,
                        origX1: g.x1,
                        origY1: g.y1,
                        origX2: g.x2,
                        origY2: g.y2,
                        origPoints: g.points ? g.points.map(p => ({ ...p })) : undefined,
                        origArcCx: g.arcCx,
                        origArcCy: g.arcCy,
                        origArcRadius: g.arcRadius,
                        origArcStartAngle: g.arcStartAngle,
                        origArcEndAngle: g.arcEndAngle,
                        origArcClockwise: g.arcClockwise,
                      });
                    };

                    const startHandle = (
                      mode:
                        | 'p1'
                        | 'p2'
                        | 'poly_pt'
                        | 'arc_start'
                        | 'arc_end'
                        | 'edge_l'
                        | 'edge_r'
                        | 'edge_t'
                        | 'edge_b'
                        | 'corner_tl'
                        | 'corner_tr'
                        | 'corner_bl'
                        | 'corner_br'
                        | 'circle_r',
                      pointIndex?: number
                    ) => (e: React.PointerEvent) => {
                      if (e.button !== 0 || e.shiftKey) return;
                      e.stopPropagation();
                      const pt = svgPointFromEvent(pcbSvgRef.current, e.clientX, e.clientY);
                      setGraphicDragState({
                        graphicId: g.id,
                        mode,
                        pointIndex,
                        startSvgX: pt.x,
                        startSvgY: pt.y,
                        origX1: g.x1,
                        origY1: g.y1,
                        origX2: g.x2,
                        origY2: g.y2,
                        origPoints: g.points ? g.points.map(p => ({ ...p })) : undefined,
                        origArcCx: g.arcCx,
                        origArcCy: g.arcCy,
                        origArcRadius: g.arcRadius,
                        origArcStartAngle: g.arcStartAngle,
                        origArcEndAngle: g.arcEndAngle,
                        origArcClockwise: g.arcClockwise,
                      });
                    };

                    const pcbGcx =
                      g.kind === 'circle' || g.kind === 'text' || g.kind === 'dimension'
                        ? g.x1
                        : g.kind === 'arc'
                        ? g.arcCx ?? (g.x1 + g.x2) / 2
                        : g.kind === 'poly' && g.points && g.points.length > 0
                        ? g.points.reduce((a, p) => a + p.x, 0) / g.points.length
                        : (g.x1 + g.x2) / 2;
                    const pcbGcy =
                      g.kind === 'circle' || g.kind === 'text' || g.kind === 'dimension'
                        ? g.y1
                        : g.kind === 'arc'
                        ? g.arcCy ?? (g.y1 + g.y2) / 2
                        : g.kind === 'poly' && g.points && g.points.length > 0
                        ? g.points.reduce((a, p) => a + p.y, 0) / g.points.length
                        : (g.y1 + g.y2) / 2;

                    return (
                      <g
                        key={g.id}
                        transform={g.rotation ? `rotate(${g.rotation} ${pcbGcx} ${pcbGcy})` : undefined}
                        pointerEvents={activeTool === 'select' ? 'visiblePainted' : 'none'}
                        onPointerDown={startMove}
                        onContextMenu={e => {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedGraphicId(g.id);
                          if (g.kind === 'text') {
                            setTextEditorState({
                              isOpen: true,
                              scope: 'pcb',
                              targetGraphicId: g.id,
                              x: g.x1,
                              y: g.y1,
                            });
                          } else if (g.kind === 'rect' || g.kind === 'circle' || g.kind === 'arc') {
                            setDimModalGraphicId(g.id);
                          }
                        }}
                        className={activeTool === 'select' ? 'cursor-pointer' : ''}
                      >
                        {g.kind === 'rect' && (
                          <>
                            <rect
                              x={Math.min(g.x1, g.x2)}
                              y={Math.min(g.y1, g.y2)}
                              width={Math.abs(g.x2 - g.x1)}
                              height={Math.abs(g.y2 - g.y1)}
                              rx={g.cornerRadiusMm || 0}
                              ry={g.cornerRadiusMm || 0}
                              fill={isSolid ? col : 'none'}
                              fillOpacity={isSolid ? (isCopperGfx ? 0.52 : 0.92) : 0}
                              stroke="transparent"
                              strokeWidth={Math.max(1.3, strokeW + 0.9)}
                              pointerEvents={isSolid && activeTool === 'select' ? 'all' : strokeHitEvents}
                            />
                            <rect
                              x={Math.min(g.x1, g.x2)}
                              y={Math.min(g.y1, g.y2)}
                              width={Math.abs(g.x2 - g.x1)}
                              height={Math.abs(g.y2 - g.y1)}
                              rx={g.cornerRadiusMm || 0}
                              ry={g.cornerRadiusMm || 0}
                              fill={isSolid ? col : 'none'}
                              fillOpacity={isSolid ? (isCopperGfx ? 0.45 : 0.88) : 0}
                              stroke={col}
                              strokeWidth={strokeW}
                              pointerEvents={isSolid && activeTool === 'select' ? 'all' : strokeHitEvents}
                            />
                          </>
                        )}
                        {g.kind === 'circle' && (
                          <>
                            <circle
                              cx={g.x1}
                              cy={g.y1}
                              r={Math.max(0.2, Math.hypot(g.x2 - g.x1, g.y2 - g.y1))}
                              fill="none"
                              stroke="transparent"
                              strokeWidth={Math.max(1.3, strokeW + 0.9)}
                              pointerEvents={isSolid && activeTool === 'select' ? 'all' : strokeHitEvents}
                            />
                            <circle
                              cx={g.x1}
                              cy={g.y1}
                              r={Math.max(0.2, Math.hypot(g.x2 - g.x1, g.y2 - g.y1))}
                              fill={isSolid ? col : 'none'}
                              fillOpacity={isSolid ? (isCopperGfx ? 0.45 : 0.88) : 0}
                              stroke={col}
                              strokeWidth={strokeW}
                              pointerEvents={isSolid && activeTool === 'select' ? 'all' : strokeHitEvents}
                            />
                          </>
                        )}
                        {g.kind === 'arc' && (
                          <path
                            d={buildArcSvgPathD(g)}
                            fill={isSolid ? col : 'none'}
                            fillOpacity={isSolid ? 0.45 : 0}
                            stroke={col}
                            strokeWidth={strokeW}
                            strokeLinecap="round"
                          />
                        )}
                        {g.kind === 'poly' && g.points && (
                          <path
                            d={buildPolySvgPathD(g.points, g.polyArcIndices, g.isClosed)}
                            fill={isSolid ? col : 'none'}
                            fillOpacity={isSolid ? 0.45 : 0}
                            stroke={col}
                            strokeWidth={strokeW}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}
                        {g.kind === 'dimension' && (() => {
                          const dx = g.x2 - g.x1;
                          const dy = g.y2 - g.y1;
                          const lenMm = Math.hypot(dx, dy);
                          const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
                          const rulerH = 2.6;
                          const ticks: React.ReactNode[] = [];
                          const maxStep = Math.floor(lenMm / 0.5);
                          for (let i = 0; i <= maxStep; i++) {
                            const mmVal = i * 0.5;
                            const isMajor = i % 5 === 0; // every 2.5mm
                            const isWhole = i % 2 === 0;
                            const th = isMajor ? 1.15 : isWhole ? 0.72 : 0.42;
                            ticks.push(
                              <line
                                key={`ptk_${i}`}
                                x1={mmVal}
                                y1={-rulerH / 2}
                                x2={mmVal}
                                y2={-rulerH / 2 + th}
                                stroke="#1e293b"
                                strokeWidth={isMajor ? 0.14 : 0.08}
                              />
                            );
                            if (isMajor) {
                              ticks.push(
                                <text
                                  key={`plb_${i}`}
                                  x={mmVal}
                                  y={rulerH / 2 - 0.36}
                                  textAnchor="middle"
                                  fontSize={0.9}
                                  fontWeight="bold"
                                  fontFamily="monospace"
                                  fill="#0f172a"
                                  pointerEvents="none"
                                >
                                  {mmVal % 1 === 0 ? mmVal.toFixed(0) : mmVal.toFixed(1)}
                                </text>
                              );
                            }
                          }
                          return (
                            <g>
                              <g transform={`translate(${g.x1}, ${g.y1}) rotate(${angleDeg})`}>
                                <rect
                                  x={0}
                                  y={-rulerH / 2}
                                  width={Math.max(0.5, lenMm)}
                                  height={rulerH}
                                  rx={0.22}
                                  fill="#facc15"
                                  fillOpacity={0.92}
                                  stroke={isSelG ? '#ffffff' : '#a16207'}
                                  strokeWidth={isSelG ? 0.24 : 0.12}
                                  pointerEvents="all"
                                />
                                {ticks}
                                <rect
                                  x={Math.max(0, lenMm / 2 - 2.6)}
                                  y={-rulerH / 2 - 1.6}
                                  width={5.2}
                                  height={1.4}
                                  rx={0.22}
                                  fill="#fef08a"
                                  stroke="#ca8a04"
                                  strokeWidth={0.1}
                                  pointerEvents="none"
                                />
                                <text
                                  x={lenMm / 2}
                                  y={-rulerH / 2 - 0.62}
                                  textAnchor="middle"
                                  fontSize={0.98}
                                  fontWeight="bold"
                                  fontFamily="monospace"
                                  fill="#0f172a"
                                  pointerEvents="none"
                                >
                                  {lenMm.toFixed(1)}mm
                                </text>
                              </g>
                              <circle
                                cx={g.x1}
                                cy={g.y1}
                                r={isSelG ? 0.68 : 0.48}
                                fill="#ffffff"
                                stroke="#a16207"
                                strokeWidth={0.18}
                                pointerEvents="all"
                                onPointerDown={startHandle('p1')}
                                className="cursor-crosshair"
                              />
                              <circle
                                cx={g.x2}
                                cy={g.y2}
                                r={isSelG ? 0.68 : 0.48}
                                fill="#ffffff"
                                stroke="#a16207"
                                strokeWidth={0.18}
                                pointerEvents="all"
                                onPointerDown={startHandle('p2')}
                                className="cursor-crosshair"
                              />
                            </g>
                          );
                        })()}
                        {g.kind === 'text' && (() => {
                          const lines = g.textLines && g.textLines.length > 0
                            ? g.textLines
                            : [{ text: g.text || '', align: 'left' as const, bold: true, italic: false, fontSizePx: 12, fontFamily: project.setup.silkTextFont || 'Mogan Gothic' }];
                          const sx = g.mirrorX ? -1 : 1;
                          const sy = g.mirrorY ? -1 : 1;
                          const textFill = g.textFallBack
                            ? (project.setup.pcbColor || '#1e5226')
                            : isSelG
                            ? '#ffffff'
                            : isCopperGfx
                            ? getLayerColor(g.layer === 'bottom' ? 'bottom' : 'top')
                            : project.setup.silkscreenColor || '#ffffff';
                          return (
                            <g transform={`translate(${g.x1}, ${g.y1}) scale(${sx}, ${sy})`}>
                              {lines.map((ln, idx) => {
                                const szMm = Number((((ln.fontSizePx || 12) / 12) * resolveSilkTextSizeMm(project.setup.silkTextSize) * 1.45).toFixed(3));
                                return (
                                  <text
                                    key={`pt-${idx}`}
                                    x={0}
                                    y={idx * szMm * 1.25}
                                    fontSize={szMm}
                                    fontFamily={resolveSilkFontCss(ln.fontFamily || project.setup.silkTextFont)}
                                    fontWeight={ln.bold ? 'bold' : '600'}
                                    fontStyle={ln.italic ? 'italic' : 'normal'}
                                    textDecoration={ln.underline ? 'underline' : 'none'}
                                    textAnchor={ln.align === 'center' ? 'middle' : ln.align === 'right' ? 'end' : 'start'}
                                    fill={textFill}
                                  >
                                    {ln.text}
                                  </text>
                                );
                              })}
                            </g>
                          );
                        })()}
                        {g.kind === 'line' && (
                          <line
                            x1={g.x1}
                            y1={g.y1}
                            x2={g.x2}
                            y2={g.y2}
                            stroke={col}
                            strokeWidth={strokeW}
                            strokeLinecap="round"
                          />
                        )}
                        {isSelG && g.kind === 'rect' && (() => {
                          const rx0 = Math.min(g.x1, g.x2);
                          const rx1 = Math.max(g.x1, g.x2);
                          const ry0 = Math.min(g.y1, g.y2);
                          const ry1 = Math.max(g.y1, g.y2);
                          return (
                            <>
                              <line x1={rx0} y1={ry0} x2={rx0} y2={ry1} stroke="transparent" strokeWidth={1.6} pointerEvents="stroke" onPointerDown={startHandle('edge_l')} className="cursor-ew-resize" />
                              <line x1={rx1} y1={ry0} x2={rx1} y2={ry1} stroke="transparent" strokeWidth={1.6} pointerEvents="stroke" onPointerDown={startHandle('edge_r')} className="cursor-ew-resize" />
                              <line x1={rx0} y1={ry0} x2={rx1} y2={ry0} stroke="transparent" strokeWidth={1.6} pointerEvents="stroke" onPointerDown={startHandle('edge_t')} className="cursor-ns-resize" />
                              <line x1={rx0} y1={ry1} x2={rx1} y2={ry1} stroke="transparent" strokeWidth={1.6} pointerEvents="stroke" onPointerDown={startHandle('edge_b')} className="cursor-ns-resize" />
                              <circle cx={rx0} cy={ry0} r={0.58} fill="#ffffff" stroke="#0f172a" strokeWidth={0.18} pointerEvents="all" onPointerDown={startHandle('corner_tl')} className="cursor-nwse-resize" />
                              <circle cx={rx1} cy={ry0} r={0.58} fill="#ffffff" stroke="#0f172a" strokeWidth={0.18} pointerEvents="all" onPointerDown={startHandle('corner_tr')} className="cursor-nesw-resize" />
                              <circle cx={rx0} cy={ry1} r={0.58} fill="#ffffff" stroke="#0f172a" strokeWidth={0.18} pointerEvents="all" onPointerDown={startHandle('corner_bl')} className="cursor-nesw-resize" />
                              <circle cx={rx1} cy={ry1} r={0.58} fill="#ffffff" stroke="#0f172a" strokeWidth={0.18} pointerEvents="all" onPointerDown={startHandle('corner_br')} className="cursor-nwse-resize" />
                            </>
                          );
                        })()}
                        {isSelG && g.kind === 'circle' && (() => {
                          const r = Math.max(0.2, Math.hypot(g.x2 - g.x1, g.y2 - g.y1));
                          return (
                            <>
                              <circle cx={g.x1} cy={g.y1} r={r} fill="none" stroke="transparent" strokeWidth={1.6} pointerEvents="stroke" onPointerDown={startHandle('circle_r')} className="cursor-ew-resize" />
                              <circle cx={g.x1 + r} cy={g.y1} r={0.58} fill="#ffffff" stroke="#0f172a" strokeWidth={0.18} pointerEvents="all" onPointerDown={startHandle('circle_r')} className="cursor-ew-resize" />
                              <circle cx={g.x1 - r} cy={g.y1} r={0.58} fill="#ffffff" stroke="#0f172a" strokeWidth={0.18} pointerEvents="all" onPointerDown={startHandle('circle_r')} className="cursor-ew-resize" />
                              <circle cx={g.x1} cy={g.y1 + r} r={0.58} fill="#ffffff" stroke="#0f172a" strokeWidth={0.18} pointerEvents="all" onPointerDown={startHandle('circle_r')} className="cursor-ns-resize" />
                              <circle cx={g.x1} cy={g.y1 - r} r={0.58} fill="#ffffff" stroke="#0f172a" strokeWidth={0.18} pointerEvents="all" onPointerDown={startHandle('circle_r')} className="cursor-ns-resize" />
                            </>
                          );
                        })()}
                        {isSelG && g.kind === 'poly' && g.points && g.points.map((pt, idx) => (
                          <circle
                            key={`pcb_pt_${idx}`}
                            cx={pt.x}
                            cy={pt.y}
                            r={0.55}
                            fill="#ffffff"
                            stroke="#0f172a"
                            strokeWidth={0.18}
                            onPointerDown={startHandle('poly_pt', idx)}
                            className="cursor-move"
                          />
                        ))}
                        {isSelG && g.kind === 'arc' && (
                          <>
                            <circle
                              cx={g.x1}
                              cy={g.y1}
                              r={0.55}
                              fill="#ffffff"
                              stroke="#0f172a"
                              strokeWidth={0.18}
                              onPointerDown={startHandle('arc_start')}
                              className="cursor-move"
                            />
                            <circle
                              cx={g.x2}
                              cy={g.y2}
                              r={0.55}
                              fill="#ffffff"
                              stroke="#0f172a"
                              strokeWidth={0.18}
                              onPointerDown={startHandle('arc_end')}
                              className="cursor-move"
                            />
                          </>
                        )}
                        {isSelG && g.kind === 'line' && (
                          <>
                            <circle
                              cx={g.x1}
                              cy={g.y1}
                              r={0.55}
                              fill="#ffffff"
                              stroke="#0f172a"
                              strokeWidth={0.18}
                              onPointerDown={startHandle('p1')}
                              className="cursor-nwse-resize"
                            />
                            <circle
                              cx={g.x2}
                              cy={g.y2}
                              r={0.55}
                              fill="#ffffff"
                              stroke="#0f172a"
                              strokeWidth={0.18}
                              onPointerDown={startHandle('p2')}
                              className="cursor-nwse-resize"
                            />
                          </>
                        )}
                      </g>
                    );
                  };

                  return (
                    <>
                      <g clipPath="url(#pcb-board-clip)">
                        {silkGraphics.map(renderPcbGraphicItem)}
                      </g>
                      <g>{outlineGraphics.map(renderPcbGraphicItem)}</g>
                    </>
                  );
                })()}

                {/* Copper Traces (Click in Select mode opens TraceActionDialog; Exposed = Gold Copper; Single-layer top = bare jump wires) */}
                {project.traces.map(tr => {
                  if (!isLayerVisible(tr.layer)) return null;
                  const ptsStr = tr.points.map(p => `${p.x},${p.y}`).join(' ');
                  const isSelTr = selectedTraceId === tr.id;
                  const isMovingThis = movingTraceId === tr.id;
                  const isJumper = Boolean(
                    tr.isJumperWire || (project.setup.boardMode === 'single_layer' && tr.layer === 'top')
                  );
                  const w = Math.max(0.2, tr.widthMm);
                  const baseCol = isMovingThis
                    ? '#38bdf8'
                    : isSelTr
                    ? '#ffffff'
                    : isJumper
                    ? '#cbd5e1'
                    : tr.exposed
                    ? '#fbbf24'
                    : getLayerColor(tr.layer);
                  const pStart = tr.points[0];
                  const pEnd = tr.points[tr.points.length - 1];
                  const midX = pStart && pEnd ? (pStart.x + pEnd.x) / 2 : 0;
                  const midY = pStart && pEnd ? (pStart.y + pEnd.y) / 2 : 0;
                  const renderTeardrop = (ptA: { x: number; y: number }, ptB: { x: number; y: number }, key: string) => {
                    if (!project.setup.applyTeardrops || isJumper) return null;
                    const dx = ptB.x - ptA.x;
                    const dy = ptB.y - ptA.y;
                    const d = Math.hypot(dx, dy);
                    if (d < 0.25) return null;
                    const ux = dx / d;
                    const uy = dy / d;
                    const nx = -uy;
                    const ny = ux;
                    const tLen = Math.min(d * 0.45, Math.max(0.65, w * 2.1));
                    const halfBase = Math.max(w * 0.95, 0.42);
                    const apexX = ptA.x + ux * tLen;
                    const apexY = ptA.y + uy * tLen;
                    return (
                      <polygon
                        key={key}
                        points={`${ptA.x + nx * halfBase},${ptA.y + ny * halfBase} ${ptA.x - nx * halfBase},${ptA.y - ny * halfBase} ${apexX},${apexY}`}
                        fill={baseCol}
                        pointerEvents="none"
                      />
                    );
                  };
                  return (
                    <g
                      key={tr.id}
                      onDoubleClick={e => {
                        if (activeTool !== 'select') return;
                        e.stopPropagation();
                        setSelectedTraceId(tr.id);
                        setSelectedTraceIds([tr.id]);
                        setMovingTraceId(tr.id);
                        flashBanner('Drag and move active — hover a line/corner to slide perpendicularly, click outside to finish');
                      }}
                      onPointerMove={e => {
                        if (!isMovingThis || !pcbSvgRef.current) return;
                        const pt = svgPointFromEvent(pcbSvgRef.current, e.clientX, e.clientY);
                        for (let ci = 1; ci < tr.points.length - 1; ci++) {
                          if (Math.hypot(pt.x - tr.points[ci].x, pt.y - tr.points[ci].y) < 0.7) {
                            setTraceHoverCursor('move');
                            return;
                          }
                        }
                        for (let si = 0; si < tr.points.length - 1; si++) {
                          const a = tr.points[si];
                          const b = tr.points[si + 1];
                          const vx = b.x - a.x;
                          const vy = b.y - a.y;
                          const l2 = vx * vx + vy * vy;
                          if (l2 < 1e-4) continue;
                          const t = Math.max(0, Math.min(1, ((pt.x - a.x) * vx + (pt.y - a.y) * vy) / l2));
                          if (Math.hypot(pt.x - (a.x + t * vx), pt.y - (a.y + t * vy)) < 0.85) {
                            setTraceHoverCursor(Math.abs(vx) >= Math.abs(vy) ? 'ns-resize' : 'ew-resize');
                            return;
                          }
                        }
                        setTraceHoverCursor('move');
                      }}
                      onPointerLeave={() => {
                        if (isMovingThis) setTraceHoverCursor(null);
                      }}
                      onPointerDown={e => {
                        if (e.shiftKey || activeTool !== 'select') return;
                        if (e.button === 2) {
                          e.stopPropagation();
                          return;
                        }
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        if (e.ctrlKey || e.metaKey) {
                          setSelectedTraceIds(prev => {
                            if (prev.includes(tr.id)) return prev.filter(id => id !== tr.id);
                            if (prev.length >= 8) {
                              flashBanner('Maximum 8 traces can be selected for multiple trace routing');
                              return prev;
                            }
                            return [...prev, tr.id];
                          });
                          setSelectedTraceId(tr.id);
                          return;
                        }
                        setSelectedTraceId(tr.id);
                        setSelectedTraceIds([tr.id]);
                        setSelectedIds([]);
                        setSelectedPadId(null);
                        setSelectedViaIds([]);
                        setSelectedGraphicId(null);
                        setTraceActionMenu(null);
                        if (movingTraceId === tr.id && tr.points.length >= 2) {
                          const pt = svgPointFromEvent(pcbSvgRef.current, e.clientX, e.clientY);
                          let hitCorner: number | undefined;
                          let hitSeg: number | undefined;
                          let isHoriz: boolean | undefined;
                          for (let ci = 1; ci < tr.points.length - 1; ci++) {
                            if (Math.hypot(pt.x - tr.points[ci].x, pt.y - tr.points[ci].y) < 0.75) {
                              hitCorner = ci;
                              break;
                            }
                          }
                          if (hitCorner === undefined) {
                            for (let si = 0; si < tr.points.length - 1; si++) {
                              const a = tr.points[si];
                              const b = tr.points[si + 1];
                              const vx = b.x - a.x;
                              const vy = b.y - a.y;
                              const l2 = vx * vx + vy * vy;
                              if (l2 < 1e-4) continue;
                              const t = Math.max(0, Math.min(1, ((pt.x - a.x) * vx + (pt.y - a.y) * vy) / l2));
                              if (Math.hypot(pt.x - (a.x + t * vx), pt.y - (a.y + t * vy)) < 1.0) {
                                hitSeg = si;
                                isHoriz = Math.abs(vx) >= Math.abs(vy);
                                break;
                              }
                            }
                          }
                          setTraceDragState({
                            traceId: tr.id,
                            startSvgX: pt.x,
                            startSvgY: pt.y,
                            origPoints: tr.points.map(p => ({ ...p })),
                            pinStartFixed: isPointAnchoredToPin(tr.points[0]),
                            pinEndFixed: isPointAnchoredToPin(tr.points[tr.points.length - 1]),
                            segmentIndex: hitSeg,
                            cornerIndex: hitCorner,
                            isHorizSeg: isHoriz,
                          });
                        }
                      }}
                      onContextMenu={e => {
                        if (activeTool !== 'select' && activeTool !== 'trace') return;
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedTraceId(tr.id);
                        setSelectedTraceIds(prev => (prev.includes(tr.id) ? prev : [tr.id]));
                        setSelectedIds([]);
                        setSelectedPadId(null);
                        setSelectedViaIds([]);
                        setSelectedGraphicId(null);
                        setTraceActionMenu({ traceId: tr.id, x: e.clientX, y: e.clientY });
                      }}
                      style={isMovingThis && traceHoverCursor ? { cursor: traceHoverCursor } : undefined}
                      className={
                        isMovingThis
                          ? 'cursor-move'
                          : activeTool === 'select'
                          ? 'cursor-pointer'
                          : ''
                      }
                    >
                      {tr.points.length >= 2 && isPointAnchoredToPin(pStart) && renderTeardrop(pStart, tr.points[1], `td_s_${tr.id}`)}
                      {tr.points.length >= 2 && isPointAnchoredToPin(pEnd) && renderTeardrop(pEnd, tr.points[tr.points.length - 2], `td_e_${tr.id}`)}
                      {isJumper && pStart && pEnd && (
                        <line
                          x1={pStart.x}
                          y1={pStart.y}
                          x2={pEnd.x}
                          y2={pEnd.y}
                          stroke={project.setup.silkscreenColor || '#ffffff'}
                          strokeWidth={0.18}
                          strokeDasharray="0.9 0.5"
                          pointerEvents="none"
                        />
                      )}
                      <polyline
                        points={ptsStr}
                        fill="none"
                        stroke={baseCol}
                        strokeWidth={isJumper ? Math.max(0.28, w * 0.9) : w}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <polyline
                        points={ptsStr}
                        fill="none"
                        stroke={isJumper ? '#ffffff' : tr.exposed ? '#fef08a' : '#ffffff'}
                        strokeOpacity={isSelTr || isMovingThis ? 0.85 : isJumper ? 0.72 : tr.exposed ? 0.55 : 0.18}
                        strokeWidth={Math.max(0.05, w * 0.28)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        pointerEvents="none"
                      />
                      {/* Naturally exposed (resist-free) trace edge shoulder where trace enters a pad */}
                      {!isJumper && !isSelTr && !isMovingThis && tr.points.length >= 2 && (
                        <>
                          {isPointAnchoredToPin(pStart) && (() => {
                            const dx = tr.points[1].x - pStart.x;
                            const dy = tr.points[1].y - pStart.y;
                            const d = Math.hypot(dx, dy);
                            if (d < 0.05) return null;
                            const eLen = Math.min(d, 0.7);
                            return (
                              <line
                                x1={pStart.x}
                                y1={pStart.y}
                                x2={pStart.x + (dx / d) * eLen}
                                y2={pStart.y + (dy / d) * eLen}
                                stroke="#eab308"
                                strokeWidth={w * 1.04}
                                strokeLinecap="round"
                                pointerEvents="none"
                              />
                            );
                          })()}
                          {isPointAnchoredToPin(pEnd) && (() => {
                            const prev = tr.points[tr.points.length - 2];
                            const dx = prev.x - pEnd.x;
                            const dy = prev.y - pEnd.y;
                            const d = Math.hypot(dx, dy);
                            if (d < 0.05) return null;
                            const eLen = Math.min(d, 0.7);
                            return (
                              <line
                                x1={pEnd.x}
                                y1={pEnd.y}
                                x2={pEnd.x + (dx / d) * eLen}
                                y2={pEnd.y + (dy / d) * eLen}
                                stroke="#eab308"
                                strokeWidth={w * 1.04}
                                strokeLinecap="round"
                                pointerEvents="none"
                              />
                            );
                          })()}
                        </>
                      )}
                      {isJumper && (
                        <text
                          x={midX}
                          y={midY - 0.85}
                          textAnchor="middle"
                          fontSize={1.35}
                          fontWeight="bold"
                          fontFamily="monospace"
                          fill={project.setup.silkscreenColor || '#ffffff'}
                          pointerEvents="none"
                        >
                          {tr.jumperRef || 'J1'}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Dynamic trace preview, weaving A* ghost, snap target, and blocked 'X' are rendered on PcbTraceRouterOverlay */}

                {/* Thin Solid (Full) Connection Airwires (Ratsnest) */}
                {ratsnestLinks.map((link, idx) => (
                  <line
                    key={`${link.netName}_${idx}`}
                    x1={link.fromX}
                    y1={link.fromY}
                    x2={link.toX}
                    y2={link.toY}
                    stroke="#fde047"
                    strokeWidth={0.085}
                    strokeOpacity={0.92}
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                ))}

                {/* Placed PCB Components (Selected = White Highlight; suppressed while routing) */}
                {project.components.map(comp => {
                  const isRouting = activeTool === 'trace';
                  const isSel = !isRouting && selectedIds.includes(comp.instanceId);
                  const padColor = isSel
                    ? '#ffffff'
                    : comp.pcbLayer === 'bottom'
                    ? getLayerColor('bottom')
                    : getLayerColor('top');
                  const showCompLayer = isLayerVisible(comp.pcbLayer);
                  const pads = comp.pads || [];
                  const minX = pads.length ? Math.min(...pads.map(p => p.x - p.width / 2)) : -3;
                  const maxX = pads.length ? Math.max(...pads.map(p => p.x + p.width / 2)) : 3;
                  const minY = pads.length ? Math.min(...pads.map(p => p.y - p.height / 2)) : -3;
                  const maxY = pads.length ? Math.max(...pads.map(p => p.y + p.height / 2)) : 3;
                  const nonThermalPads = pads.filter(p => !p.isThermalPad);
                  const firstPad = nonThermalPads[0];

                  const matchedLib = libCompById.get(comp.componentId);
                  const pkgDims = matchedLib?.packageSpec?.dimensions;
                  const outlineW =
                    pkgDims?.D && pkgDims.D > 0.3 ? pkgDims.D : maxX - minX + 0.5;
                  const outlineH =
                    pkgDims?.E && pkgDims.E > 0.3 ? pkgDims.E : maxY - minY + 0.5;
                  const outlineX =
                    pkgDims?.D && pkgDims.D > 0.3 ? -outlineW / 2 : minX - 0.25;
                  const outlineY =
                    pkgDims?.E && pkgDims.E > 0.3 ? -outlineH / 2 : minY - 0.25;
                  const silkStrokeColor = isSel
                    ? '#ffffff'
                    : project.setup.silkscreenColor || '#ffffff';

                  const fpStyle = resolveFootprintStyle(
                    matchedLib?.packageSpec?.family,
                    comp.packageType
                  );

                  const pcbOrig = dragMoveState?.scope === 'pcb'
                    ? dragMoveState.origPositions.find(o => o.id === comp.instanceId)
                    : undefined;
                  const renderPcbX = pcbOrig ? snapPcb(pcbOrig.x + dragMoveState!.dx) : comp.pcbX;
                  const renderPcbY = pcbOrig ? snapPcb(pcbOrig.y + dragMoveState!.dy) : comp.pcbY;
                  const hitX = Math.min(minX, outlineX) - 0.5;
                  const hitY = Math.min(minY, outlineY) - 0.5;
                  const hitW = Math.max(maxX, outlineX + outlineW) + 0.5 - hitX;
                  const hitH = Math.max(maxY, outlineY + outlineH) + 0.5 - hitY;

                  return (
                    <g
                      key={comp.instanceId}
                      ref={node => {
                        const k = `pcb:${comp.instanceId}`;
                        if (node) compGroupRefs.current.set(k, node);
                        else compGroupRefs.current.delete(k);
                      }}
                      transform={`translate(${renderPcbX}, ${renderPcbY}) rotate(${comp.pcbRotation})`}
                      onPointerDown={e => {
                        if (e.button === 2) {
                          e.stopPropagation();
                          return;
                        }
                        if (e.button !== 0 || e.shiftKey) return;
                        if (activeTool !== 'select' && !moveModeActive) return;
                        e.stopPropagation();
                        const multiIds = e.ctrlKey
                          ? Array.from(new Set([...selectedIds, comp.instanceId]))
                          : selectedIds.includes(comp.instanceId)
                          ? selectedIds
                          : [comp.instanceId];
                        setSelectedIds(multiIds);
                        setSelectedTraceId(null);
                        setSelectedViaIds([]);
                        setTraceActionMenu(null);
                        setCompContextMenu(null);

                        if (activeTool === 'select' || moveModeActive || e.detail === 2) {
                          const pt = svgPointFromEvent(pcbSvgRef.current, e.clientX, e.clientY);
                          const origPositions = project.components
                            .filter(c => multiIds.includes(c.instanceId))
                            .map(c => ({ id: c.instanceId, x: c.pcbX, y: c.pcbY, rot: c.pcbRotation }));
                          setDragMoveState({
                            scope: 'pcb',
                            startSvgX: pt.x,
                            startSvgY: pt.y,
                            dx: 0,
                            dy: 0,
                            origPositions,
                          });
                        }
                      }}
                      onContextMenu={e => {
                        if (activeTool === 'trace' || activeTool === 'place_component' || activeTool === 'place_custom_pad' || Boolean(zoneDrawTarget) || pcbBorderMode) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedIds([comp.instanceId]);
                        setSelectedTraceId(null);
                        setSelectedPadId(null);
                        setSelectedViaIds([]);
                        setSelectedGraphicId(null);
                        setTraceActionMenu(null);
                        setCompContextMenu({
                          instanceId: comp.instanceId,
                          x: Math.min(e.clientX, Math.max(12, window.innerWidth - 210)),
                          y: Math.min(e.clientY, Math.max(12, window.innerHeight - 180)),
                        });
                      }}
                      className={activeTool === 'trace' ? '' : 'cursor-move'}
                    >
                      {/* Full interior hitbox so clicking/dragging/right-clicking anywhere on component works reliably */}
                      <rect
                        x={hitX}
                        y={hitY}
                        width={hitW}
                        height={hitH}
                        fill="rgba(0,0,0,0.001)"
                        stroke={isSel ? '#38bdf8' : 'none'}
                        strokeWidth={isSel ? 0.14 : 0}
                        strokeDasharray={isSel ? '0.6 0.4' : undefined}
                        pointerEvents={isRouting ? 'none' : 'all'}
                      />
                      {isLayerVisible('silkTop') && (
                        <>
                          {(() => {
                            const sw = isSel ? 0.22 : 0.13;
                            const padMargin = 0.28;
                            if (fpStyle === 'A') {
                              const xL = Math.min(outlineX, minX - padMargin);
                              const xR = Math.max(outlineX + outlineW, maxX + padMargin);
                              const yT = Math.min(outlineY, minY - padMargin);
                              const yB = Math.max(outlineY + outlineH, maxY + padMargin);
                              const arm = Math.max(0.22, Math.min(0.65, (xR - xL) * 0.24));
                              return (
                                <g fill="none" stroke={silkStrokeColor} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
                                  <path d={`M ${xL + arm} ${yT} L ${xL} ${yT} L ${xL} ${yB} L ${xL + arm} ${yB}`} />
                                  <path d={`M ${xR - arm} ${yT} L ${xR} ${yT} L ${xR} ${yB} L ${xR - arm} ${yB}`} />
                                </g>
                              );
                            }
                            if (fpStyle === 'B') {
                              const xL = minX - padMargin - 0.12;
                              const xR = maxX + padMargin;
                              const yT = Math.min(outlineY, minY - padMargin);
                              const yB = Math.max(outlineY + outlineH, maxY + padMargin);
                              const arm = Math.max(0.24, Math.min(0.7, (xR - xL) * 0.24));
                              return (
                                <g fill="none" stroke={silkStrokeColor} strokeLinecap="round" strokeLinejoin="round">
                                  <line x1={xL} y1={yT - 0.08} x2={xL} y2={yB + 0.08} strokeWidth={sw * 2.5} />
                                  <line x1={xL} y1={yT} x2={xL + arm * 1.15} y2={yT} strokeWidth={sw} />
                                  <line x1={xL} y1={yB} x2={xL + arm * 1.15} y2={yB} strokeWidth={sw} />
                                  <path d={`M ${xR - arm} ${yT} L ${xR} ${yT} L ${xR} ${yB} L ${xR - arm} ${yB}`} strokeWidth={sw} />
                                </g>
                              );
                            }
                            if (fpStyle === 'C') {
                              const sortedPads = [...pads].sort((a, b) => a.x - b.x);
                              const lIn = sortedPads[0] ? sortedPads[0].x + sortedPads[0].width / 2 : -0.35;
                              const rIn = sortedPads[1] ? sortedPads[1].x - sortedPads[1].width / 2 : 0.35;
                              const midX = (lIn + rIn) / 2;
                              const halfBar = Math.max(0.18, (rIn - lIn) * 0.42);
                              const edgeY = Math.max(outlineH / 2 + 0.14, maxY + 0.18);
                              return (
                                <g fill="none" stroke={silkStrokeColor} strokeWidth={sw * 1.15} strokeLinecap="round">
                                  <line x1={midX - halfBar} y1={-edgeY} x2={midX + halfBar} y2={-edgeY} />
                                  <line x1={midX - halfBar} y1={edgeY} x2={midX + halfBar} y2={edgeY} />
                                </g>
                              );
                            }
                            if (fpStyle === 'D') {
                              const xL = Math.min(outlineX, minX - 0.55);
                              const xR = Math.max(outlineX + outlineW, maxX + 0.55);
                              const yT = Math.min(outlineY, minY - 1.55);
                              const yB = Math.max(outlineY + outlineH, maxY + 0.55);
                              const tabH = Math.max(0.65, Math.min(1.4, (yB - yT) * 0.22));
                              return (
                                <g>
                                  <rect x={xL} y={yT} width={xR - xL} height={yB - yT} rx={0.4} fill="none" stroke={silkStrokeColor} strokeWidth={sw} />
                                  <rect x={xL} y={yT} width={xR - xL} height={tabH} rx={0.2} fill={silkStrokeColor} />
                                </g>
                              );
                            }
                            if (fpStyle === 'E') {
                              const xFlat = Math.max(maxX + 0.55, 1.45);
                              const yTop = Math.min(minY - 0.85, -2.3);
                              const yBot = Math.max(maxY + 0.85, 2.3);
                              const rY = (yBot - yTop) / 2;
                              const rX = Math.max(rY * 0.92, xFlat - minX + 1.25);
                              const xMid = xFlat - rX * 0.28;
                              return (
                                <path
                                  d={`M ${xFlat} ${yTop} L ${xMid} ${yTop} A ${rX} ${rY} 0 0 0 ${xMid} ${yBot} L ${xFlat} ${yBot} Z`}
                                  fill="none"
                                  stroke={silkStrokeColor}
                                  strokeWidth={sw}
                                  strokeLinejoin="round"
                                />
                              );
                            }
                            if (fpStyle === 'F') {
                              const r = Math.max(outlineW / 2, outlineH / 2, Math.abs(minX) + 0.5, Math.abs(maxX) + 0.5, Math.abs(minY) + 0.5, Math.abs(maxY) + 0.5);
                              return (
                                <g>
                                  <path d={`M 0 -${r} A ${r} ${r} 0 0 0 0 ${r} Z`} fill={silkStrokeColor} fillOpacity={0.92} />
                                  <circle cx={0} cy={0} r={r} fill="none" stroke={silkStrokeColor} strokeWidth={sw} />
                                  <text x={r * 0.52} y={-r * 0.44} fill={silkStrokeColor} fontSize={Math.max(0.85, r * 0.28)} fontWeight="bold" textAnchor="middle">
                                    +
                                  </text>
                                </g>
                              );
                            }
                            if (fpStyle === 'G') {
                              const sortedPads = [...pads].sort((a, b) => a.x - b.x);
                              const lEdge = sortedPads[0] ? sortedPads[0].x + sortedPads[0].width / 2 : -1.4;
                              const rEdge = sortedPads[1] ? sortedPads[1].x - sortedPads[1].width / 2 : 1.4;
                              const plateX = Math.max(0.28, Math.min(0.6, (rEdge - lEdge) * 0.18));
                              const plateH = Math.max(0.75, outlineH * 0.35);
                              const rx = Math.max(outlineW / 2 + 0.4, Math.abs(maxX) + 0.9);
                              const ry = Math.max(outlineH / 2 + 0.3, 1.5);
                              return (
                                <g fill="none" stroke={silkStrokeColor} strokeLinecap="round">
                                  <rect x={-rx} y={-ry} width={rx * 2} height={ry * 2} rx={ry} strokeWidth={sw * 0.8} opacity={0.65} />
                                  <line x1={lEdge + 0.25} y1={0} x2={-plateX} y2={0} strokeWidth={sw} />
                                  <line x1={-plateX} y1={-plateH} x2={-plateX} y2={plateH} strokeWidth={sw * 1.25} />
                                  <line x1={plateX} y1={-plateH} x2={plateX} y2={plateH} strokeWidth={sw * 1.25} />
                                  <line x1={plateX} y1={0} x2={rEdge - 0.25} y2={0} strokeWidth={sw} />
                                </g>
                              );
                            }
                            if (fpStyle === 'PKO') {
                              // Footprint A: Circle silkscreen enclosing 2 round THT pads horizontally
                              const r = Math.max(outlineW / 2, outlineH / 2, Math.abs(minX) + 0.65, Math.abs(maxX) + 0.65, Math.abs(minY) + 0.65, Math.abs(maxY) + 0.65);
                              return (
                                <circle cx={0} cy={0} r={r} fill="none" stroke={silkStrokeColor} strokeWidth={sw * 1.2} />
                              );
                            }
                            if (fpStyle === 'TOROID') {
                              // Standing Mix-26 vertical toroid inductor silkscreen outline
                              const rx = Math.max(outlineW / 2, Math.abs(maxX) + 0.9);
                              const ry = Math.max(outlineH / 2, Math.abs(maxY) + 0.9);
                              return (
                                <g fill="none" stroke={silkStrokeColor} strokeWidth={sw * 1.15}>
                                  <rect x={-rx} y={-ry} width={rx * 2} height={ry * 2} rx={Math.min(1.4, ry * 0.35)} />
                                  <line x1={-rx + 0.5} y1={-ry * 0.35} x2={rx - 0.5} y2={-ry * 0.35} strokeDasharray="0.9 0.7" opacity={0.55} strokeWidth={sw * 0.85} />
                                  <line x1={-rx + 0.5} y1={ry * 0.35} x2={rx - 0.5} y2={ry * 0.35} strokeDasharray="0.9 0.7" opacity={0.55} strokeWidth={sw * 0.85} />
                                </g>
                              );
                            }
                            if (fpStyle === 'TBLOCK') {
                              // Footprint B: Rectangle with small cut-off front strip enclosing N round pads
                              const xL = Math.min(outlineX, minX - 1.1);
                              const xR = Math.max(outlineX + outlineW, maxX + 1.1);
                              const yT = Math.min(outlineY, minY - 1.2);
                              const yB = Math.max(outlineY + outlineH, maxY + 1.4);
                              const h = yB - yT;
                              const divY = yB - Math.max(1.2, h * 0.22);
                              return (
                                <g fill="none" stroke={silkStrokeColor} strokeWidth={sw * 1.15} strokeLinejoin="round">
                                  <rect x={xL} y={yT} width={xR - xL} height={h} />
                                  <line x1={xL} y1={divY} x2={xR} y2={divY} />
                                </g>
                              );
                            }
                            if (fpStyle === 'TANT') {
                              // Footprint C: Cathode/positive pad fully surrounded by rounded-rect silkscreen border
                              const p0 = pads[0];
                              if (p0) {
                                const m = 0.28;
                                const rw = p0.width + m * 2;
                                const rh = p0.height + m * 2;
                                return (
                                  <rect
                                    x={p0.x - rw / 2}
                                    y={p0.y - rh / 2}
                                    width={rw}
                                    height={rh}
                                    rx={Math.min(0.45, Math.min(rw, rh) * 0.26)}
                                    fill="none"
                                    stroke={silkStrokeColor}
                                    strokeWidth={sw * 1.25}
                                  />
                                );
                              }
                            }
                            if (fpStyle === 'DIODE_SMD_U') {
                              // Footprint D: Cathode pad half-way surrounded by a U-shaped rounded-corner silkscreen mark
                              const p0 = pads[0];
                              const p1 = pads[1];
                              if (p0 && p1) {
                                const m = 0.28;
                                const hw = p0.width / 2 + m;
                                const hh = p0.height / 2 + m;
                                const r = Math.min(0.35, Math.min(hw, hh) * 0.45);
                                const isHoriz = Math.abs(p1.x - p0.x) >= Math.abs(p1.y - p0.y);
                                if (isHoriz) {
                                  const dir = p0.x <= p1.x ? -1 : 1; // outer direction
                                  const ox = p0.x + dir * hw;
                                  const d = `M ${p0.x} ${p0.y - hh} L ${ox - dir * r} ${p0.y - hh} Q ${ox} ${p0.y - hh} ${ox} ${p0.y - hh + r} L ${ox} ${p0.y + hh - r} Q ${ox} ${p0.y + hh} ${ox - dir * r} ${p0.y + hh} L ${p0.x} ${p0.y + hh}`;
                                  return <path d={d} fill="none" stroke={silkStrokeColor} strokeWidth={sw * 1.25} strokeLinecap="round" strokeLinejoin="round" />;
                                }
                                const dir = p0.y <= p1.y ? -1 : 1;
                                const oy = p0.y + dir * hh;
                                const d = `M ${p0.x - hw} ${p0.y} L ${p0.x - hw} ${oy - dir * r} Q ${p0.x - hw} ${oy} ${p0.x - hw + r} ${oy} L ${p0.x + hw - r} ${oy} Q ${p0.x + hw} ${oy} ${p0.x + hw} ${oy - dir * r} L ${p0.x + hw} ${p0.y}`;
                                return <path d={d} fill="none" stroke={silkStrokeColor} strokeWidth={sw * 1.25} strokeLinecap="round" strokeLinejoin="round" />;
                              }
                            }
                            if (fpStyle === 'SIL_BOX' || fpStyle === 'DIL_BOX') {
                              // Footprints E (SIL) & F (DIL): tight rectangle framing all rows of round THT pads
                              const padOff = 0.52;
                              const xL = Math.min(outlineX, minX - padOff);
                              const xR = Math.max(outlineX + outlineW, maxX + padOff);
                              const yT = Math.min(outlineY, minY - padOff);
                              const yB = Math.max(outlineY + outlineH, maxY + padOff);
                              return (
                                <rect x={xL} y={yT} width={xR - xL} height={yB - yT} fill="none" stroke={silkStrokeColor} strokeWidth={sw * 1.15} strokeLinejoin="round" />
                              );
                            }
                            if (fpStyle === 'LED_THT_D') {
                              // Footprint G: D-shaped circle (flat vertical cut on left -X cathode side)
                              const r = Math.max(outlineW / 2, outlineH / 2, Math.abs(minX) + 0.55, Math.abs(maxX) + 0.55);
                              const flatX = -r * 0.78;
                              const dy = Math.sqrt(Math.max(0, r * r - flatX * flatX));
                              return (
                                <path
                                  d={`M ${flatX} ${-dy} A ${r} ${r} 0 1 1 ${flatX} ${dy} Z`}
                                  fill="none"
                                  stroke={silkStrokeColor}
                                  strokeWidth={sw * 1.2}
                                  strokeLinejoin="round"
                                />
                              );
                            }
                            if (fpStyle === 'RES_AXIAL_H' || fpStyle === 'DIODE_AXIAL_I') {
                              // Footprints H (resistor) & I (diode with filled left cathode band)
                              const sortedPads = [...pads].sort((a, b) => a.x - b.x);
                              const lIn = sortedPads[0] ? sortedPads[0].x + sortedPads[0].width / 2 : minX;
                              const rIn = sortedPads[1] ? sortedPads[1].x - sortedPads[1].width / 2 : maxX;
                              const gap = Math.max(1.2, rIn - lIn);
                              const bw = Math.max(1.0, gap * 0.62);
                              const bh = Math.max(1.0, Math.min(outlineH > 0.3 ? outlineH : bw * 0.42, bw * 0.56));
                              const bandW = bw * 0.24;
                              return (
                                <g fill="none" stroke={silkStrokeColor} strokeWidth={sw * 1.15} strokeLinecap="round" strokeLinejoin="round">
                                  <line x1={lIn + 0.15} y1={0} x2={-bw / 2} y2={0} />
                                  <line x1={bw / 2} y1={0} x2={rIn - 0.15} y2={0} />
                                  <rect x={-bw / 2} y={-bh / 2} width={bw} height={bh} />
                                  {fpStyle === 'DIODE_AXIAL_I' && (
                                    <rect x={-bw / 2} y={-bh / 2} width={bandW} height={bh} fill={silkStrokeColor} />
                                  )}
                                </g>
                              );
                            }
                            if (fpStyle === 'CBB_J') {
                              // Footprint J: rounded-rect body containing non-polarized capacitor symbol (-| |-)
                              const sortedPads = [...pads].sort((a, b) => a.x - b.x);
                              const lIn = sortedPads[0] ? sortedPads[0].x + sortedPads[0].width / 2 : minX;
                              const rIn = sortedPads[1] ? sortedPads[1].x - sortedPads[1].width / 2 : maxX;
                              const bw = Math.max(2.6, (rIn - lIn) * 0.78);
                              const bh = Math.max(2.2, Math.min(outlineH * 0.9, bw * 0.65));
                              const pOff = Math.max(0.26, Math.min(0.55, bw * 0.08));
                              const pH = Math.max(0.6, bh * 0.34);
                              return (
                                <g fill="none" stroke={silkStrokeColor} strokeWidth={sw * 1.15} strokeLinecap="round" strokeLinejoin="round">
                                  <rect x={-bw / 2} y={-bh / 2} width={bw} height={bh} rx={Math.min(0.65, bh * 0.22)} />
                                  <line x1={-bw * 0.34} y1={0} x2={-pOff} y2={0} />
                                  <line x1={-pOff} y1={-pH} x2={-pOff} y2={pH} strokeWidth={sw * 1.35} />
                                  <line x1={pOff} y1={-pH} x2={pOff} y2={pH} strokeWidth={sw * 1.35} />
                                  <line x1={pOff} y1={0} x2={bw * 0.34} y2={0} />
                                </g>
                              );
                            }
                            if (fpStyle === 'CAP_ALU_K') {
                              // Footprint K: top & bottom angled/chamfered silkscreen lines (beveled left corners, straight right corners)
                              const xL = Math.min(outlineX, minX - 0.15);
                              const xR = Math.max(outlineX + outlineW, maxX + 0.2);
                              const yT = Math.min(outlineY, minY - 0.35);
                              const yB = Math.max(outlineY + outlineH, maxY + 0.35);
                              const ch = Math.max(0.65, Math.min(1.8, (xR - xL) * 0.26));
                              const yMidPadT = Math.min(-0.6, minY * 0.6);
                              const yMidPadB = Math.max(0.6, maxY * 0.6);
                              return (
                                <g fill="none" stroke={silkStrokeColor} strokeWidth={sw * 1.2} strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points={`${xL},${yMidPadT} ${xL + ch},${yT} ${xR},${yT} ${xR},${yMidPadT}`} />
                                  <polyline points={`${xL},${yMidPadB} ${xL + ch},${yB} ${xR},${yB} ${xR},${yMidPadB}`} />
                                </g>
                              );
                            }

                            const arm = Math.max(0.28, Math.min(outlineW, outlineH) * 0.22);
                            const xL = outlineX;
                            const xR = outlineX + outlineW;
                            const yT = outlineY;
                            const yB = outlineY + outlineH;
                            return (
                              <g
                                fill="none"
                                stroke={silkStrokeColor}
                                strokeWidth={sw}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d={`M ${xL} ${yT + arm} L ${xL} ${yT} L ${xL + arm} ${yT}`} />
                                <path d={`M ${xR - arm} ${yT} L ${xR} ${yT} L ${xR} ${yT + arm}`} />
                                <path d={`M ${xL} ${yB - arm} L ${xL} ${yB} L ${xL + arm} ${yB}`} />
                                <path d={`M ${xR - arm} ${yB} L ${xR} ${yB} L ${xR} ${yB - arm}`} />
                              </g>
                            );
                          })()}
                          {firstPad && fpStyle === 'STANDARD' && (
                            <circle
                              cx={firstPad.x + (firstPad.x < 0 ? -firstPad.width / 2 - 0.35 : firstPad.width / 2 + 0.35)}
                              cy={firstPad.y}
                              r={0.18}
                              fill={silkStrokeColor}
                            />
                          )}
                          {project.setup.includeReferences !== false && (() => {
                            const refX = comp.pcbRefDx ?? 0;
                            const refY = Math.min(minY, outlineY) - 0.85 + (comp.pcbRefDy ?? 0);
                            const silkFontSz = resolveSilkTextSizeMm(project.setup.silkTextSize);
                            const silkFamily = resolveSilkFontCss(project.setup.silkTextFont);
                            const labelText = comp.designator || 'U?';
                            const hitW = Math.max(2.6, labelText.length * silkFontSz * 0.72 + 1.0);
                            const hitH = silkFontSz + 0.9;
                            const isDraggingThisLabel =
                              labelDragState?.instanceId === comp.instanceId &&
                              labelDragState.field === 'pcbRef';
                            return (
                              <g
                                onPointerDown={e => {
                                  if (activeTool === 'trace' || e.button !== 0 || e.shiftKey) return;
                                  e.stopPropagation();
                                  setSelectedIds([comp.instanceId]);
                                  setSelectedTraceId(null);
                                  const pt = svgPointFromEvent(pcbSvgRef.current, e.clientX, e.clientY);
                                  setLabelDragState({
                                    instanceId: comp.instanceId,
                                    field: 'pcbRef',
                                    startSvgX: pt.x,
                                    startSvgY: pt.y,
                                    origDx: comp.pcbRefDx ?? 0,
                                    origDy: comp.pcbRefDy ?? 0,
                                    rotationDeg: comp.pcbRotation,
                                  });
                                }}
                                className={activeTool === 'trace' ? '' : 'cursor-grab active:cursor-grabbing'}
                              >
                                <rect
                                  x={refX - hitW / 2}
                                  y={refY - silkFontSz * 0.95}
                                  width={hitW}
                                  height={hitH}
                                  rx={0.22}
                                  fill="transparent"
                                  stroke={isDraggingThisLabel || isSel ? '#38bdf8' : 'none'}
                                  strokeDasharray={isDraggingThisLabel || isSel ? '0.35 0.25' : undefined}
                                  strokeWidth={0.09}
                                />
                                <text
                                  x={refX}
                                  y={refY}
                                  textAnchor="middle"
                                  fontSize={silkFontSz}
                                  fontFamily={silkFamily}
                                  fontWeight="700"
                                  letterSpacing={0.08}
                                  fill={silkStrokeColor}
                                  stroke={silkStrokeColor}
                                  strokeWidth={0.045}
                                  paintOrder="stroke"
                                >
                                  {labelText}
                                </text>
                              </g>
                            );
                          })()}
                          {project.setup.includePartValues !== false && comp.showPcbValue !== false && (() => {
                            const valX = comp.pcbValDx ?? 0;
                            const valFontSz = Number((resolveSilkTextSizeMm(project.setup.silkTextSize) * 0.78).toFixed(3));
                            const valY = Math.max(maxY, outlineY + outlineH) + valFontSz + 0.45 + (comp.pcbValDy ?? 0);
                            const silkFamily = resolveSilkFontCss(project.setup.silkTextFont);
                            const valText = comp.name.slice(0, 14);
                            const hitW = Math.max(3.0, valText.length * valFontSz * 0.68 + 0.9);
                            const hitH = valFontSz + 0.55;
                            return (
                              <g
                                onPointerDown={e => {
                                  if (activeTool === 'trace' || e.button !== 0 || e.shiftKey) return;
                                  e.stopPropagation();
                                  setSelectedIds([comp.instanceId]);
                                  setSelectedTraceId(null);
                                  const pt = svgPointFromEvent(pcbSvgRef.current, e.clientX, e.clientY);
                                  setLabelDragState({
                                    instanceId: comp.instanceId,
                                    field: 'pcbVal',
                                    startSvgX: pt.x,
                                    startSvgY: pt.y,
                                    origDx: comp.pcbValDx ?? 0,
                                    origDy: comp.pcbValDy ?? 0,
                                    rotationDeg: comp.pcbRotation,
                                  });
                                }}
                                className={activeTool === 'trace' ? '' : 'cursor-grab active:cursor-grabbing'}
                              >
                                <rect
                                  x={valX - hitW / 2}
                                  y={valY - valFontSz * 0.95}
                                  width={hitW}
                                  height={hitH}
                                  fill="transparent"
                                />
                                <text
                                  x={valX}
                                  y={valY}
                                  textAnchor="middle"
                                  fontSize={valFontSz}
                                  fontFamily={silkFamily}
                                  fontWeight="600"
                                  letterSpacing={0.05}
                                  fill={silkStrokeColor}
                                >
                                  {valText}
                                </text>
                              </g>
                            );
                          })()}
                        </>
                      )}

                      {showCompLayer &&
                        pads.map(pad => {
                          const rx = pad.cornerRadius ?? Math.min(pad.width, pad.height) * 0.1;
                          const isTht = pad.type === 'tht';
                          const isActiveNetPad =
                            isRouting && activeTraceNetPadKeys.has(`${comp.instanceId}:${pad.number}`);
                          const isRoutedPad = routedPadKeySet.has(`${comp.instanceId}:${pad.number}`);
                          const padHighlighted = isSel || isActiveNetPad;
                          const fillTone = padHighlighted ? '#ffffff' : isTht || isRoutedPad ? '#eab308' : padColor;
                          const labelFont = Math.max(0.22, Math.min(pad.width, pad.height) * (pad.shape === 'round' ? 0.36 : 0.46));
                          if (pad.shape === 'round') {
                            return (
                              <g key={String(pad.number)}>
                                <circle
                                  cx={pad.x}
                                  cy={pad.y}
                                  r={pad.width / 2}
                                  fill={fillTone}
                                  stroke={isActiveNetPad ? '#bae6fd' : isTht ? '#16a34a' : 'none'}
                                  strokeWidth={isActiveNetPad ? 0.16 : isTht ? 0.12 : 0}
                                />
                                {isTht && (
                                  <circle
                                    cx={pad.x}
                                    cy={pad.y}
                                    r={pad.width * ((matchedLib?.packageSpec?.family === 'MOV' || (comp.packageType || '').toUpperCase().startsWith('MOV-')) ? 0.36 : 0.27)}
                                    fill="#3b485c"
                                  />
                                )}
                                {pcbZoom >= 1.15 && !isTht && (
                                  <text
                                    x={pad.x}
                                    y={pad.y + labelFont * 0.34}
                                    textAnchor="middle"
                                    fontSize={labelFont}
                                    fontWeight="bold"
                                    fill={padHighlighted ? '#0f172a' : '#f8fafc'}
                                    pointerEvents="none"
                                  >
                                    {pad.number}
                                  </text>
                                )}
                              </g>
                            );
                          }
                          if (pad.isThermalPad || pad.shape === 'chamfer_rect') {
                            const isOctPad = pad.shape === 'chamfer_rect' && !pad.isThermalPad;
                            const sScale = isOctPad ? 1.12 : 1;
                            const hw = (pad.width / 2) * sScale;
                            const hh = (pad.height / 2) * sScale;
                            const ch = Math.min(pad.width * sScale, pad.height * sScale) * (isOctPad ? 0.292893 : 0.22);
                            const d = isOctPad
                              ? `M ${pad.x - hw + ch} ${pad.y - hh} L ${pad.x + hw - ch} ${pad.y - hh} L ${pad.x + hw} ${
                                  pad.y - hh + ch
                                } L ${pad.x + hw} ${pad.y + hh - ch} L ${pad.x + hw - ch} ${pad.y + hh} L ${
                                  pad.x - hw + ch
                                } ${pad.y + hh} L ${pad.x - hw} ${pad.y + hh - ch} L ${pad.x - hw} ${
                                  pad.y - hh + ch
                                } Z`
                              : `M ${pad.x - hw + ch} ${pad.y - hh} L ${pad.x + hw} ${pad.y - hh} L ${
                                  pad.x + hw
                                } ${pad.y + hh} L ${pad.x - hw} ${pad.y + hh} L ${pad.x - hw} ${pad.y - hh + ch} Z`;
                            return (
                              <g key={String(pad.number)}>
                                <path
                                  d={d}
                                  fill={fillTone}
                                  stroke={isActiveNetPad ? '#bae6fd' : 'none'}
                                  strokeWidth={isActiveNetPad ? 0.16 : 0}
                                />
                                {isOctPad && isTht && (
                                  <circle
                                    cx={pad.x}
                                    cy={pad.y}
                                    r={Math.min(pad.width, pad.height) * 0.27}
                                    fill="#3b485c"
                                  />
                                )}
                                {pcbZoom >= 1.0 && !isTht && (
                                  <text
                                    x={pad.x}
                                    y={pad.y + labelFont * 0.25}
                                    textAnchor="middle"
                                    fontSize={Math.min(1.1, labelFont * 0.65)}
                                    fontWeight="bold"
                                    fill={padHighlighted ? '#0f172a' : '#f8fafc'}
                                    pointerEvents="none"
                                  >
                                    {pad.isThermalPad ? 'EP' : pad.number}
                                  </text>
                                )}
                              </g>
                            );
                          }
                          return (
                            <g key={String(pad.number)}>
                              <rect
                                x={pad.x - pad.width / 2}
                                y={pad.y - pad.height / 2}
                                width={pad.width}
                                height={pad.height}
                                rx={rx}
                                ry={rx}
                                fill={fillTone}
                                stroke={isTht ? '#16a34a' : 'none'}
                                strokeWidth={isTht ? 0.12 : 0}
                              />
                              {isTht && (
                                <circle
                                  cx={pad.x}
                                  cy={pad.y}
                                  r={Math.min(pad.width, pad.height) * 0.25}
                                  fill="#3b485c"
                                />
                              )}
                              {pcbZoom >= 1.15 && !isTht && (
                                <text
                                  x={pad.x}
                                  y={pad.y + labelFont * 0.34}
                                  textAnchor="middle"
                                  fontSize={labelFont}
                                  fontWeight="bold"
                                  fill={padHighlighted ? '#0f172a' : '#f8fafc'}
                                  pointerEvents="none"
                                >
                                  {pad.number}
                                </text>
                              )}
                            </g>
                          );
                        })}
                    </g>
                  );
                })}

                {/* Standalone Custom Pads (Click & Drag to move; Right-Click does nothing) */}
                {project.customPads.map(cp => {
                  const isActiveNetPad =
                    activeTool === 'trace' &&
                    isSpecificNetName(activeTraceNet) &&
                    isSameNetName(activeTraceNet, cp.label || '');
                  const isSel = (activeTool !== 'trace' && selectedPadId === cp.id) || isActiveNetPad;
                  const isRoutedCp = routedPadKeySet.has(`cp:${cp.id}`);
                  const fillCol = isSel ? '#ffffff' : isRoutedCp ? '#eab308' : getLayerColor(cp.layer);
                  const drillR = cp.drillRadiusMm ?? Math.min(cp.width, cp.height) * 0.25;
                  return (
                    <g
                      key={cp.id}
                      ref={node => {
                        if (node) customPadRefs.current.set(cp.id, node);
                        else customPadRefs.current.delete(cp.id);
                      }}
                      transform={`translate(${cp.x}, ${cp.y})`}
                      onPointerDown={e => {
                        if (activeTool === 'trace' || e.button !== 0 || e.shiftKey) return;
                        e.stopPropagation();
                        setSelectedPadId(cp.id);
                        setSelectedIds([]);
                        setSelectedGraphicId(null);
                        const pt = svgPointFromEvent(pcbSvgRef.current, e.clientX, e.clientY);
                        setPadDragState({
                          padId: cp.id,
                          startSvgX: pt.x,
                          startSvgY: pt.y,
                          origX: cp.x,
                          origY: cp.y,
                          dx: 0,
                          dy: 0,
                        });
                      }}
                      onContextMenu={e => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      className={activeTool === 'trace' ? '' : 'cursor-move'}
                    >
                      {cp.shape === 'round' ? (
                        <circle cx={0} cy={0} r={Math.min(cp.width, cp.height) / 2} fill={fillCol} />
                      ) : cp.shape === 'chamfer_rect' ? (
                        (() => {
                          const cw = cp.width;
                          const chH = cp.height;
                          const ch = Math.min(cw, chH) * 0.292893;
                          return (
                            <path
                              d={`M ${-cw / 2 + ch} ${-chH / 2} L ${cw / 2 - ch} ${
                                -chH / 2
                              } L ${cw / 2} ${-chH / 2 + ch} L ${cw / 2} ${
                                chH / 2 - ch
                              } L ${cw / 2 - ch} ${chH / 2} L ${-cw / 2 + ch} ${
                                chH / 2
                              } L ${-cw / 2} ${chH / 2 - ch} L ${-cw / 2} ${
                                -chH / 2 + ch
                              } Z`}
                              fill={isSel ? '#ffffff' : fillCol}
                              stroke="none"
                            />
                          );
                        })()
                      ) : cp.shape === 'slot' ? (
                        <rect
                          x={-cp.width / 2}
                          y={-cp.height / 2}
                          width={cp.width}
                          height={cp.height}
                          rx={cp.height / 2}
                          ry={cp.height / 2}
                          fill={fillCol}
                        />
                      ) : (
                        <rect
                          x={-cp.width / 2}
                          y={-cp.height / 2}
                          width={cp.width}
                          height={cp.height}
                          rx={
                            cp.shape === 'oblong'
                              ? Math.min(cp.width, cp.height) * 0.495
                              : Math.min(cp.width, cp.height) * ((cp.cornerRadiusPct ?? 10) / 100)
                          }
                          ry={
                            cp.shape === 'oblong'
                              ? Math.min(cp.width, cp.height) * 0.495
                              : Math.min(cp.width, cp.height) * ((cp.cornerRadiusPct ?? 10) / 100)
                          }
                          fill={fillCol}
                        />
                      )}
                      {(cp.mountType === 'tht' || (cp.drillRadiusMm ?? 0) > 0) &&
                        (cp.shape === 'slot' ? (
                          (() => {
                            const holeH = Math.min(drillR * 2, cp.height * 0.85);
                            const holeR = holeH / 2;
                            const holeLen = Math.max(
                              holeH + 0.14,
                              Math.min(cp.width - 0.24, cp.width - Math.max(0.24, cp.height - holeH))
                            );
                            const innerPad = Math.min(0.12, holeH * 0.16);
                            return (
                              <g>
                                <rect
                                  x={-holeLen / 2}
                                  y={-holeR}
                                  width={holeLen}
                                  height={holeH}
                                  rx={holeR}
                                  ry={holeR}
                                  fill="#090e1a"
                                  stroke="#1e293b"
                                  strokeWidth={Math.max(0.06, holeH * 0.09)}
                                />
                                <rect
                                  x={-holeLen / 2 + innerPad}
                                  y={-holeR + innerPad}
                                  width={Math.max(0.12, holeLen - innerPad * 2)}
                                  height={Math.max(0.12, holeH - innerPad * 2)}
                                  rx={Math.max(0.06, holeR - innerPad)}
                                  ry={Math.max(0.06, holeR - innerPad)}
                                  fill="#02050a"
                                />
                              </g>
                            );
                          })()
                        ) : (
                          <circle
                            cx={0}
                            cy={0}
                            r={Math.min(drillR, Math.min(cp.width, cp.height) * 0.44)}
                            fill="#090e1a"
                            stroke="#1e293b"
                            strokeWidth={0.05}
                          />
                        ))}
                      {/* 2D Midpoint Stitching Vias on THT Round & Slot pads */}
                      {cp.mountType === 'tht' &&
                        cp.addStitches &&
                        (cp.shape === 'round' || cp.shape === 'slot') &&
                        computePadStitchOffsets({
                          shape: cp.shape,
                          widthMm: cp.width,
                          heightMm: cp.height,
                          drillRadiusMm: drillR,
                          stitchCount: cp.stitchCount || (cp.shape === 'slot' ? 8 : 6),
                        }).map((st, sIdx) => {
                          const ringW = Math.max(0.18, Math.min(cp.width, cp.height) / 2 - drillR);
                          const stOuter = Math.max(0.11, Math.min(0.24, ringW * 0.26));
                          return (
                            <g key={`st-${sIdx}`} transform={`translate(${st.x}, ${st.y})`} pointerEvents="none">
                              <circle r={stOuter} fill="#facc15" stroke="#0f172a" strokeWidth={0.04} />
                              <circle r={stOuter * 0.52} fill="#3b485c" />
                            </g>
                          );
                        })}
                    </g>
                  );
                })}

                {/* Vias (Click/Drag to move, Ctrl+Click Multi-select + Via Styles dialog) */}
                {project.vias.map(v => {
                  const isActiveNetVia =
                    activeTool === 'trace' &&
                    isSpecificNetName(activeTraceNet) &&
                    isSameNetName(activeTraceNet, v.netName || '');
                  const isSelV = (activeTool !== 'trace' && selectedViaIds.includes(v.id)) || isActiveNetVia;
                  return (
                    <g
                      key={v.id}
                      ref={node => {
                        if (node) viaGroupRefs.current.set(v.id, node);
                        else viaGroupRefs.current.delete(v.id);
                      }}
                      transform={`translate(${v.x}, ${v.y})`}
                      onPointerDown={e => {
                        if (e.shiftKey || activeTool === 'trace' || e.button !== 0) return;
                        e.stopPropagation();
                        setSelectedIds([]);
                        setSelectedPadId(null);
                        setSelectedTraceId(null);
                        setSelectedGraphicId(null);
                        setTraceActionMenu(null);
                        if (e.ctrlKey) {
                          setSelectedViaIds(prev =>
                            prev.includes(v.id) ? prev.filter(id => id !== v.id) : [...prev, v.id]
                          );
                          return;
                        }
                        const activeIds = selectedViaIds.includes(v.id) ? selectedViaIds : [v.id];
                        setSelectedViaIds(activeIds);
                        if (activeTool === 'select' || moveModeActive) {
                          const pt = svgPointFromEvent(pcbSvgRef.current, e.clientX, e.clientY);
                          setViaDragState({
                            startSvgX: pt.x,
                            startSvgY: pt.y,
                            origVias: project.vias
                              .filter(item => activeIds.includes(item.id))
                              .map(item => ({ id: item.id, x: item.x, y: item.y })),
                          });
                        }
                      }}
                      onContextMenu={e => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (project.setup.boardMode === 'flexible' && project.setup.layerCount === 1) {
                          flashBanner('Vias are disabled on 1-layer Flexible PCB');
                          return;
                        }
                        const activeIds = selectedViaIds.includes(v.id) ? selectedViaIds : [v.id];
                        setSelectedViaIds(activeIds);
                        setOpenMenu(null);
                        setIsViaStyleDialogOpen(true);
                      }}
                      className={
                        activeTool === 'trace' ? '' : isSelV ? 'cursor-move' : 'cursor-pointer'
                      }
                    >
                      <circle
                        cx={0}
                        cy={0}
                        r={v.outerMm / 2}
                        fill={isSelV ? '#ffffff' : '#eab308'}
                        stroke={isSelV ? '#38bdf8' : 'none'}
                        strokeWidth={0.2}
                      />
                      <circle cx={0} cy={0} r={v.drillMm / 2} fill="#3b485c" />
                    </g>
                  );
                })}

                {/* Endpoint Snap Highlights when drawing PCB Board Outlines or Silkscreen Lines / Arcs / Polylines */}
                {(activeTool === 'line' || activeTool === 'arc' || activeTool === 'poly') &&
                  project.graphics
                    .filter(
                      g =>
                        g.scope === 'pcb' &&
                        Boolean(g.isBoardOutline) === pcbBorderMode &&
                        (g.kind === 'line' || g.kind === 'arc' || g.kind === 'poly')
                    )
                    .map(g => {
                      const pA = g.kind === 'poly' && g.points?.length ? g.points[0] : { x: g.x1, y: g.y1 };
                      const pB =
                        g.kind === 'poly' && g.points?.length ? g.points[g.points.length - 1] : { x: g.x2, y: g.y2 };
                      return (
                        <g key={`snap_ep_${g.id}`} pointerEvents="none">
                          <circle cx={pA.x} cy={pA.y} r={0.55} fill="none" stroke="#38bdf8" strokeWidth={0.16} />
                          <circle cx={pB.x} cy={pB.y} r={0.55} fill="none" stroke="#38bdf8" strokeWidth={0.16} />
                        </g>
                      );
                    })}

                {/* Shape / Board Border / Copper Zone / Yellow Meter Rule Live Drag Preview */}
                {shapeDraft && (() => {
                  if (activeTool === 'dimension') {
                    const dx = shapeDraft.x2 - shapeDraft.x1;
                    const dy = shapeDraft.y2 - shapeDraft.y1;
                    const lenMm = Math.hypot(dx, dy);
                    const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
                    return (
                      <g pointerEvents="none" transform={`translate(${shapeDraft.x1}, ${shapeDraft.y1}) rotate(${ang})`}>
                        <rect x={0} y={-1.2} width={Math.max(0.5, lenMm)} height={2.4} rx={0.22} fill="#facc15" fillOpacity={0.78} stroke="#a16207" strokeWidth={0.14} />
                        <text x={lenMm / 2} y={0.42} textAnchor="middle" fontSize={1.0} fontWeight="bold" fill="#0f172a">
                          {lenMm.toFixed(1)}mm
                        </text>
                      </g>
                    );
                  }
                  const strokeCol = zoneDrawTarget ? '#f59e0b' : '#fef08a';
                  const dash = zoneDrawTarget ? '0.9 0.6' : undefined;
                  if (activeTool === 'circle') {
                    return (
                      <circle
                        cx={shapeDraft.x1}
                        cy={shapeDraft.y1}
                        r={Math.max(0.2, Math.hypot(shapeDraft.x2 - shapeDraft.x1, shapeDraft.y2 - shapeDraft.y1))}
                        fill={zoneDrawTarget ? '#facc15' : 'none'}
                        fillOpacity={zoneDrawTarget ? 0.12 : 0}
                        stroke={strokeCol}
                        strokeDasharray={dash}
                        strokeWidth={0.32}
                      />
                    );
                  }
                  if (activeTool === 'arc') {
                    const cx = shapeDraft.arcCx ?? shapeDraft.x1;
                    const cy = shapeDraft.arcCy ?? shapeDraft.y1;
                    if (shapeDraft.arcStep === 'radius') {
                      const r = Math.hypot(shapeDraft.x2 - cx, shapeDraft.y2 - cy);
                      return (
                        <g pointerEvents="none">
                          <circle cx={cx} cy={cy} r={0.45} fill={strokeCol} />
                          <line x1={cx} y1={cy} x2={shapeDraft.x2} y2={shapeDraft.y2} stroke={strokeCol} strokeDasharray="0.7 0.5" strokeWidth={0.22} />
                          {r > 0.3 && (
                            <circle cx={cx} cy={cy} r={r} fill="none" stroke={strokeCol} strokeOpacity={0.38} strokeDasharray="0.7 0.5" strokeWidth={0.18} />
                          )}
                        </g>
                      );
                    }
                    return (
                      <g pointerEvents="none">
                        <circle cx={cx} cy={cy} r={0.4} fill={strokeCol} />
                        <line x1={cx} y1={cy} x2={shapeDraft.x1} y2={shapeDraft.y1} stroke={strokeCol} strokeOpacity={0.4} strokeDasharray="0.6 0.4" strokeWidth={0.16} />
                        <line x1={cx} y1={cy} x2={shapeDraft.x2} y2={shapeDraft.y2} stroke={strokeCol} strokeOpacity={0.4} strokeDasharray="0.6 0.4" strokeWidth={0.16} />
                        <path
                          d={buildArcSvgPathD({
                            x1: shapeDraft.x1,
                            y1: shapeDraft.y1,
                            x2: shapeDraft.x2,
                            y2: shapeDraft.y2,
                            arcCx: shapeDraft.arcCx,
                            arcCy: shapeDraft.arcCy,
                            arcRadius: shapeDraft.arcRadius,
                            arcStartAngle: shapeDraft.arcStartAngle,
                            arcEndAngle: shapeDraft.arcEndAngle,
                            arcClockwise: shapeDraft.arcClockwise,
                          })}
                          fill="none"
                          stroke={strokeCol}
                          strokeDasharray={dash}
                          strokeWidth={0.32}
                          strokeLinecap="round"
                        />
                      </g>
                    );
                  }
                  if (activeTool === 'line') {
                    return (
                      <line
                        x1={shapeDraft.x1}
                        y1={shapeDraft.y1}
                        x2={shapeDraft.x2}
                        y2={shapeDraft.y2}
                        stroke={strokeCol}
                        strokeWidth={0.32}
                        strokeLinecap="round"
                      />
                    );
                  }
                  if (activeTool === 'poly' && shapeDraft.pts) {
                    const cursorPt = mouseSvgPos
                      ? getConstructPoint(mouseSvgPos, 'pcb', shapeDraft.pts[shapeDraft.pts.length - 1], shapeDraft.pts)
                      : { x: shapeDraft.x2, y: shapeDraft.y2 };
                    return (
                      <g pointerEvents="none">
                        <path
                          d={buildPolySvgPathD([...shapeDraft.pts, cursorPt], shapeDraft.arcIndices, false)}
                          fill="none"
                          stroke={strokeCol}
                          strokeWidth={0.32}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        {shapeDraft.pts.map((pt, idx) => (
                          <circle key={`pcb_dp_${idx}`} cx={pt.x} cy={pt.y} r={0.4} fill={strokeCol} stroke="#ca8a04" strokeWidth={0.08} />
                        ))}
                      </g>
                    );
                  }
                  return (
                    <rect
                      x={Math.min(shapeDraft.x1, shapeDraft.x2)}
                      y={Math.min(shapeDraft.y1, shapeDraft.y2)}
                      width={Math.abs(shapeDraft.x2 - shapeDraft.x1)}
                      height={Math.abs(shapeDraft.y2 - shapeDraft.y1)}
                      fill={zoneDrawTarget ? '#facc15' : 'none'}
                      fillOpacity={zoneDrawTarget ? 0.12 : 0}
                      stroke={strokeCol}
                      strokeDasharray={dash}
                      strokeWidth={0.32}
                    />
                  );
                })()}

                {/* Faint Carried-on-Cursor Ghost Preview on PCB (Component, Custom Pad, Via) */}
                {mouseSvgPos && activeTool === 'place_component' && carriedComponent && carriedComponent.packageType !== 'POWER-SYM' && (() => {
                  const gx = snapPcb(mouseSvgPos.x);
                  const gy = snapPcb(mouseSvgPos.y);
                  const pads = carriedComponent.pads || [];
                  const minX = pads.length ? Math.min(...pads.map(p => p.x - p.width / 2)) : -3;
                  const maxX = pads.length ? Math.max(...pads.map(p => p.x + p.width / 2)) : 3;
                  const minY = pads.length ? Math.min(...pads.map(p => p.y - p.height / 2)) : -3;
                  const maxY = pads.length ? Math.max(...pads.map(p => p.y + p.height / 2)) : 3;
                  const col = getLayerColor(activeLayer === 'bottom' ? 'bottom' : 'top');
                  const pkgDims = libCompById.get(carriedComponent.id)?.packageSpec?.dimensions;
                  const outlineW =
                    pkgDims?.D && pkgDims.D > 0.3 ? pkgDims.D : maxX - minX + 0.5;
                  const outlineH =
                    pkgDims?.E && pkgDims.E > 0.3 ? pkgDims.E : maxY - minY + 0.5;
                  const outlineX =
                    pkgDims?.D && pkgDims.D > 0.3 ? -outlineW / 2 : minX - 0.25;
                  const outlineY =
                    pkgDims?.E && pkgDims.E > 0.3 ? -outlineH / 2 : minY - 0.25;
                  const arm = Math.max(0.28, Math.min(outlineW, outlineH) * 0.22);
                  const xL = outlineX;
                  const xR = outlineX + outlineW;
                  const yT = outlineY;
                  const yB = outlineY + outlineH;
                  return (
                    <g transform={`translate(${gx}, ${gy})`} opacity={0.45} pointerEvents="none">
                      <g
                        fill="none"
                        stroke={project.setup.silkscreenColor || '#ffffff'}
                        strokeWidth={0.12}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d={`M ${xL} ${yT + arm} L ${xL} ${yT} L ${xL + arm} ${yT}`} />
                        <path d={`M ${xR - arm} ${yT} L ${xR} ${yT} L ${xR} ${yT + arm}`} />
                        <path d={`M ${xL} ${yB - arm} L ${xL} ${yB} L ${xL + arm} ${yB}`} />
                        <path d={`M ${xR - arm} ${yB} L ${xR} ${yB} L ${xR} ${yB - arm}`} />
                      </g>
                      <text
                        x={0}
                        y={minY - 0.85}
                        textAnchor="middle"
                        fontSize={resolveSilkTextSizeMm(project.setup.silkTextSize)}
                        fontFamily={resolveSilkFontCss(project.setup.silkTextFont)}
                        fontWeight="bold"
                        fill="#ffffff"
                      >
                        {getNextDesignator(carriedComponent, project.components)}
                      </text>
                      {pads.map(pad => (
                        pad.shape === 'round' ? (
                          <circle key={String(pad.number)} cx={pad.x} cy={pad.y} r={pad.width / 2} fill={col} />
                        ) : (
                          <rect
                            key={String(pad.number)}
                            x={pad.x - pad.width / 2}
                            y={pad.y - pad.height / 2}
                            width={pad.width}
                            height={pad.height}
                            rx={pad.cornerRadius ?? Math.min(pad.width, pad.height) * 0.1}
                            fill={col}
                          />
                        )
                      ))}
                    </g>
                  );
                })()}

                {mouseSvgPos && activeTool === 'place_custom_pad' && pendingPadPreset && (() => {
                  const gx = snapPcb(mouseSvgPos.x);
                  const gy = snapPcb(mouseSvgPos.y);
                  const col = getLayerColor(pendingPadPreset.mountType === 'tht' ? 'top' : activeLayer);
                  const drillR = pendingPadPreset.drillRadiusMm ?? 0.4;
                  const rxGhost =
                    pendingPadPreset.shape === 'slot' || pendingPadPreset.shape === 'oblong'
                      ? Math.min(pendingPadPreset.lengthMm, pendingPadPreset.breadthMm) * 0.495
                      : Math.min(pendingPadPreset.lengthMm, pendingPadPreset.breadthMm) *
                        ((pendingPadPreset.radiusPct ?? 10) / 100);
                  const slotHoleLen = Math.max(
                    drillR * 2.2,
                    pendingPadPreset.lengthMm - Math.max(0.2, pendingPadPreset.breadthMm - drillR * 2)
                  );
                  return (
                    <g transform={`translate(${gx}, ${gy})`} opacity={0.45} pointerEvents="none">
                      {pendingPadPreset.shape === 'round' ? (
                        <circle
                          cx={0}
                          cy={0}
                          r={Math.min(pendingPadPreset.lengthMm, pendingPadPreset.breadthMm) / 2}
                          fill={col}
                        />
                      ) : pendingPadPreset.shape === 'chamfer_rect' ? (
                        (() => {
                          const cw = pendingPadPreset.lengthMm;
                          const chH = pendingPadPreset.breadthMm;
                          const ch = Math.min(cw, chH) * 0.292893;
                          return (
                            <path
                              d={`M ${-cw / 2 + ch} ${-chH / 2} L ${cw / 2 - ch} ${-chH / 2} L ${cw / 2} ${-chH / 2 + ch} L ${cw / 2} ${chH / 2 - ch} L ${cw / 2 - ch} ${chH / 2} L ${-cw / 2 + ch} ${chH / 2} L ${-cw / 2} ${chH / 2 - ch} L ${-cw / 2} ${-chH / 2 + ch} Z`}
                              fill={col}
                            />
                          );
                        })()
                      ) : (
                        <rect
                          x={-pendingPadPreset.lengthMm / 2}
                          y={-pendingPadPreset.breadthMm / 2}
                          width={pendingPadPreset.lengthMm}
                          height={pendingPadPreset.breadthMm}
                          rx={rxGhost}
                          ry={rxGhost}
                          fill={col}
                        />
                      )}
                      {(pendingPadPreset.mountType === 'tht' || (pendingPadPreset.drillRadiusMm ?? 0) > 0) &&
                        (pendingPadPreset.shape === 'slot' ? (
                          <rect
                            x={-slotHoleLen / 2}
                            y={-drillR}
                            width={slotHoleLen}
                            height={drillR * 2}
                            rx={drillR}
                            ry={drillR}
                            fill="#070b14"
                            stroke="#1e293b"
                            strokeWidth={0.07}
                          />
                        ) : (
                          <circle cx={0} cy={0} r={drillR} fill="#070b14" stroke="#1e293b" strokeWidth={0.05} />
                        ))}
                    </g>
                  );
                })()}

                {mouseSvgPos && activeTool === 'via' && (() => {
                  const gx = snapPcb(mouseSvgPos.x);
                  const gy = snapPcb(mouseSvgPos.y);
                  return (
                    <g transform={`translate(${gx}, ${gy})`} opacity={0.45} pointerEvents="none">
                      <circle cx={0} cy={0} r={(project.setup.viaDrillMm * 2.1) / 2} fill="#eab308" />
                      <circle cx={0} cy={0} r={project.setup.viaDrillMm / 2} fill="#1e293b" />
                    </g>
                  );
                })()}

                {/* Marquee Box */}
                {marqueeState && (
                  <rect
                    x={Math.min(marqueeState.x1, marqueeState.x2)}
                    y={Math.min(marqueeState.y1, marqueeState.y2)}
                    width={Math.abs(marqueeState.x2 - marqueeState.x1)}
                    height={Math.abs(marqueeState.y2 - marqueeState.y1)}
                    fill="#ffffff"
                    fillOpacity={0.12}
                    stroke="#ffffff"
                    strokeDasharray="1 0.8"
                    strokeWidth={0.25}
                  />
                )}
              </svg>
              <PcbTraceRouterOverlay
                ref={routerOverlayRef}
                width={pcbWorkspaceBounds.width * 6 * pcbZoom}
                height={pcbWorkspaceBounds.height * 6 * pcbZoom}
                viewBox={`${pcbWorkspaceBounds.minX} ${pcbWorkspaceBounds.minY} ${pcbWorkspaceBounds.width} ${pcbWorkspaceBounds.height}`}
                traceWidthMm={project.setup.traceWidthMm}
                layerColor={getLayerColor(activeLayer)}
                multiGhostPaths={
                  multiRouteActive && mouseSvgPos && multiRouteOrigins.length > 0
                    ? computeMultiRoutePaths(
                        multiRouteOrigins,
                        mouseSvgPos,
                        project.setup.traceWidthMm,
                        project.setup.traceToTraceClearanceMm ?? project.setup.clearanceMm ?? 0.2
                      ).map(pts => ({ points: pts }))
                    : undefined
                }
              />
                </div>
              </div>
            </div>
          )}

          {/* SECTION 3: 3D BOARD VIEW */}
          {activeSection === '3d' && (
            <div className="flex-1 overflow-hidden">
              <PcbCanvas3DView
                project={project}
                libraryComponents={libraryComponents}
                externalZoomTrigger={zoom3dTrigger}
              />
            </div>
          )}

          {/* Side Left/Right Page or PCB Navigation Arrows (when 2+ pages or 2+ PCBs exist) */}
          {activeSection === 'schematic' && schPages.length >= 2 && (
            <>
              <button
                type="button"
                onClick={() => handleStepSchematicPage(-1)}
                title="Previous Schematic Page"
                className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-7 h-12 rounded-lg bg-white/95 hover:bg-white border border-slate-500 shadow-md flex items-center justify-center text-slate-800 cursor-pointer transition"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleStepSchematicPage(1)}
                title="Next Schematic Page"
                className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-7 h-12 rounded-lg bg-white/95 hover:bg-white border border-slate-500 shadow-md flex items-center justify-center text-slate-800 cursor-pointer transition"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}
          {(activeSection === 'pcb' || activeSection === '3d') && pcbBoards.length >= 2 && (
            <>
              <button
                type="button"
                onClick={() => handleStepPcbBoard(-1)}
                title="Previous PCB Board"
                className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-7 h-12 rounded-lg bg-white/95 hover:bg-white border border-slate-500 shadow-md flex items-center justify-center text-slate-800 cursor-pointer transition"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleStepPcbBoard(1)}
                title="Next PCB Board"
                className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-7 h-12 rounded-lg bg-white/95 hover:bg-white border border-slate-500 shadow-md flex items-center justify-center text-slate-800 cursor-pointer transition"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Bottom-Left Pages / PCBs Display Box */}
          <div
            className={`absolute ${
              activeSection === '3d' ? 'bottom-3 left-3' : 'bottom-2 left-2'
            } z-20 max-w-xs bg-white/95 border border-slate-500 rounded-md shadow-sm px-2 py-1 text-[11px] text-slate-800`}
          >
            {activeSection === 'schematic' ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1 font-bold text-slate-600 pr-1 border-r border-slate-300">
                  <FileText className="w-3 h-3 text-[#0e6b87]" />
                  <span>Pages</span>
                </span>
                {schPages.map(pg => {
                  const isAct = pg.id === activeSchPageId;
                  return (
                    <button
                      key={pg.id}
                      type="button"
                      onClick={() => handleSwitchSchematicPage(pg.id)}
                      title={`${pg.name} (${pg.pageSize})`}
                      className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer transition ${
                        isAct
                          ? 'bg-[#0e6b87] text-white'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {pg.name} ({pg.pageSize})
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1 font-bold text-slate-600 pr-1 border-r border-slate-300">
                  <Layers className="w-3 h-3 text-[#117a49]" />
                  <span>PCBs</span>
                </span>
                {pcbBoards.map(brd => {
                  const isAct = brd.id === activePcbBoardId;
                  return (
                    <button
                      key={brd.id}
                      type="button"
                      onClick={() => handleSwitchPcbBoard(brd.id)}
                      title={`Switch to ${brd.name}`}
                      className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer transition ${
                        isAct
                          ? 'bg-[#117a49] text-white'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {brd.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom-Right Icon-Only Zoom Bar (hidden in 3D view where the 3D HUD handles zoom & fit) */}
          {activeSection !== '3d' && (
            <div className="absolute bottom-2 right-2 z-20 flex items-center bg-white border border-slate-500 shadow-sm divide-x divide-slate-400 text-slate-800">
              <button
                type="button"
                onClick={() => handleZoomControl('in')}
                title="Zoom In"
                className="p-1.5 hover:bg-slate-100 cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleZoomControl('fit')}
                title="Fit View"
                className="p-1.5 hover:bg-slate-100 cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleZoomControl('out')}
                title="Zoom Out"
                className="p-1.5 hover:bg-slate-100 cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </main>

        {/* PERMANENT RIGHT SIDEBAR: Active Layers Bar (PCB only) + Box 7 Unified Construction Tools Bar */}
        <aside className="w-12 border-l border-slate-400 bg-white flex flex-col justify-between items-center py-2 shrink-0 z-20">
          {activeSection === 'pcb' ? (
            <div className="flex flex-col items-center gap-1 w-full px-1">
              {project.setup.layers.map((layer, idx) => {
                const isCopper = isCopperLayerId(layer.id);
                const shortCode =
                  layer.id === 'top'
                    ? 'T'
                    : layer.id === 'bottom'
                    ? 'B'
                    : layer.id.startsWith('inner')
                    ? layer.id.replace('inner', '')
                    : layer.id === 'silkTop'
                    ? 'S'
                    : layer.id === 'maskTop'
                    ? 'M'
                    : 'O';
                return (
                  <React.Fragment key={layer.id}>
                    {idx === 2 && <div className="w-9 border-t border-slate-300 my-0.5" />}
                    <div className="w-full flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (activeTool === 'trace') {
                            if (!isCopper) {
                              flashBanner('Select a copper layer (Top, Bottom, Inner1, Inner2) to route traces');
                              return;
                            }
                            if (activeLayer !== layer.id) {
                              const rm = routerStateMachineRef.current;
                              if (tracePoints.length >= 2) {
                                const tail = tracePoints[tracePoints.length - 1];
                                const viaNet = activeTraceNet || 'NET';
                                const hasViaAtTail = project.vias.some(
                                  v => Math.hypot(v.x - tail.x, v.y - tail.y) <= 0.22
                                );
                                const viaToAdd = hasViaAtTail
                                  ? []
                                  : [
                                      {
                                        id: `via_${Date.now()}`,
                                        x: tail.x,
                                        y: tail.y,
                                        drillMm: project.setup.viaDrillMm,
                                        outerMm: project.setup.viaDrillMm * 2.1,
                                        netName: viaNet,
                                      },
                                    ];
                                commitProject({
                                  ...project,
                                  traces: [
                                    ...project.traces,
                                    {
                                      id: `tr_${Date.now()}`,
                                      netName: viaNet,
                                      layer: activeLayer,
                                      widthMm: project.setup.traceWidthMm,
                                      cornerStyle: project.setup.traceCornerStyle || 'miter45',
                                      points: tracePoints,
                                    },
                                  ],
                                  vias: [...project.vias, ...viaToAdd],
                                });
                                setTracePoints([tail]);
                                rm.syncExternalDraft([tail], layer.id, activeTraceNet);
                                routerOverlayRef.current?.pushSnapshot(rm.getSnapshot());
                              } else if (tracePoints.length === 1) {
                                rm.syncExternalDraft(tracePoints, layer.id, activeTraceNet);
                                routerOverlayRef.current?.pushSnapshot(rm.getSnapshot());
                              }
                            }
                          }
                          setActiveLayer(layer.id);
                          if (activeTool === 'trace') {
                            flashBanner(`Routing layer: ${layer.name} (all board items kept visible)`);
                          }
                        }}
                        title={`${layer.name} — Click to switch active layer`}
                        className={`flex-1 h-5 rounded-xs border flex items-center justify-center text-[9px] font-bold text-white shadow-2xs cursor-pointer transition ${
                          activeLayer === layer.id
                            ? 'ring-2 ring-slate-900 border-white scale-105'
                            : 'border-slate-500 opacity-90 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: layer.color, textShadow: '0 1px 1px rgba(0,0,0,0.65)' }}
                      >
                        {shortCode}
                      </button>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          if (activeTool === 'trace') {
                            flashBanner('Layer visibility lock active while routing — exit trace mode to hide layers');
                            return;
                          }
                          toggleLayerVisible(layer.id);
                        }}
                        title={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                        className="w-4 h-5 flex items-center justify-center rounded-xs text-slate-600 hover:bg-slate-200 cursor-pointer shrink-0"
                      >
                        {layer.visible ? (
                          <Eye className="w-2.5 h-2.5" />
                        ) : (
                          <EyeOff className="w-2.5 h-2.5 opacity-45" />
                        )}
                      </button>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          ) : (
            <div />
          )}

          {/* BOX 7: Unified Construction Tools Toolbar (Rect, Circle, Arc, Polyline, Straight Line) */}
          <div className="w-8 border border-slate-300 rounded-md p-0.5 flex flex-col items-center gap-1 bg-white">
            <button
              type="button"
              onClick={() => pickTool('rect')}
              title="Rectangle Tool"
              className={`w-7 h-7 rounded flex items-center justify-center cursor-pointer ${box7BtnStyle(
                'rect'
              )}`}
            >
              <img
                src="/assets/aistudio/construction-square_button_43ea756f.png"
                alt="Rectangle"
                className="w-4 h-4 object-contain"
              />
            </button>
            <button
              type="button"
              onClick={() => pickTool('circle')}
              title="Circle Tool"
              className={`w-7 h-7 rounded flex items-center justify-center cursor-pointer ${box7BtnStyle(
                'circle'
              )}`}
            >
              <img
                src="/assets/aistudio/construction-circle_button_3a9d0d47.png"
                alt="Circle"
                className="w-4 h-4 object-contain"
              />
            </button>
            <button
              type="button"
              onClick={() => pickTool('arc')}
              title="Arch Tool (Center -> Radius -> Sweep)"
              className={`w-7 h-7 rounded flex items-center justify-center cursor-pointer ${box7BtnStyle(
                'arc'
              )}`}
            >
              <img
                src="/assets/aistudio/constructio-arch_button_a578f125.png"
                alt="Arch"
                className="w-4 h-4 object-contain"
              />
            </button>
            <button
              type="button"
              onClick={() => pickTool('poly')}
              title="Poly line Tool (Double-click to finish)"
              className={`w-7 h-7 rounded flex items-center justify-center cursor-pointer ${box7BtnStyle(
                'poly'
              )}`}
            >
              <img
                src="/assets/aistudio/construction-poly_line_button_4ffe1bac.png"
                alt="Poly line"
                className="w-4 h-4 object-contain"
              />
            </button>
            <button
              type="button"
              onClick={() => pickTool('line')}
              title="Line Tool"
              className={`w-7 h-7 rounded flex items-center justify-center cursor-pointer ${box7BtnStyle(
                'line'
              )}`}
            >
              <img
                src="/assets/aistudio/construction-line_button_6666aab4.png"
                alt="Line"
                className="w-4 h-4 object-contain"
              />
            </button>
          </div>
        </aside>
      </div>

      {/* PCB Component Right-Click Context Menu (Change layer: Top/Bottom only) */}
      {compContextMenu && (() => {
        const targetComp = project.components.find(c => c.instanceId === compContextMenu.instanceId);
        if (!targetComp) return null;
        return (
          <div
            style={{ left: `${compContextMenu.x}px`, top: `${compContextMenu.y}px` }}
            onClick={e => e.stopPropagation()}
            className="fixed z-50 w-48 bg-white border-2 border-[#1e3a8a] rounded-xl shadow-2xl p-2 text-xs font-semibold text-slate-800 space-y-2"
          >
            <div className="px-1 text-[11px] font-bold text-[#1e3a8a] truncate">
              {targetComp.designator} · {targetComp.name}
            </div>
            <div className="space-y-1">
              <label className="block px-1 text-[10px] font-semibold text-slate-500">
                Change layer
              </label>
              <select
                value={targetComp.pcbLayer === 'bottom' ? 'bottom' : 'top'}
                onChange={e => {
                  const nextLayer = e.target.value === 'bottom' ? 'bottom' : 'top';
                  commitProject({
                    ...project,
                    components: project.components.map(c =>
                      c.instanceId === targetComp.instanceId ? { ...c, pcbLayer: nextLayer } : c
                    ),
                  });
                  setCompContextMenu(null);
                  flashBanner(`Moved ${targetComp.designator} to ${nextLayer === 'bottom' ? 'Bottom layer' : 'Top layer'}`);
                }}
                className="w-full h-7 px-2 border border-slate-300 rounded-md bg-white text-xs text-slate-800 cursor-pointer"
              >
                <option value="top">Top layer</option>
                <option value="bottom">Bottom layer</option>
              </select>
            </div>
            <div className="border-t border-slate-200 pt-1 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  commitProject({
                    ...project,
                    components: project.components.map(c =>
                      c.instanceId === targetComp.instanceId
                        ? { ...c, pcbRotation: (c.pcbRotation + 90) % 360 }
                        : c
                    ),
                  });
                  setCompContextMenu(null);
                }}
                className="w-full text-left px-2 py-1 rounded hover:bg-blue-50 text-slate-800 cursor-pointer"
              >
                Rotate 90°
              </button>
              <button
                type="button"
                onClick={() => {
                  commitProject({
                    ...project,
                    components: project.components.filter(c => c.instanceId !== targetComp.instanceId),
                  });
                  setSelectedIds([]);
                  setCompContextMenu(null);
                  flashBanner(`Deleted ${targetComp.designator}`);
                }}
                className="w-full text-left px-2 py-1 rounded hover:bg-red-50 text-red-700 cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        );
      })()}

      {/* Sidebar Custom Pad Preset Right-Click Context Menu (Edit & Delete) */}
      {padPresetContextMenu && (
        <div
          style={{ left: `${padPresetContextMenu.x}px`, top: `${padPresetContextMenu.y}px` }}
          onClick={e => e.stopPropagation()}
          className="fixed z-50 w-40 bg-white border-2 border-[#1e3a8a] rounded-xl shadow-2xl py-1 text-xs font-semibold text-slate-800"
        >
          <button
            type="button"
            onClick={() => {
              const pr = padPresetContextMenu.preset;
              setPadPresetContextMenu(null);
              setOpenPadBaseKind(null);
              setPadEditorState({
                isOpen: true,
                targetPresetId: pr.id,
                preset: pr,
              });
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-blue-50 text-slate-800 cursor-pointer"
          >
            Edit Pad
          </button>
          <button
            type="button"
            onClick={() => {
              const targetId = padPresetContextMenu.preset.id;
              const targetName = padPresetContextMenu.preset.name;
              const isSlot = padPresetContextMenu.preset.baseKind === 'tht_slot';
              const nextPresets = (project.customPadPresets || []).filter(p => p.id !== targetId);
              saveGlobalCustomPadPresets(nextPresets);
              if (isSlot) {
                setSharedCloudSlots(prev => prev.filter(p => p.id !== targetId));
                deleteSharedSlotFromCloud(targetId).catch(() => {});
              }
              commitProject({
                ...project,
                customPadPresets: nextPresets,
              });
              setPadPresetContextMenu(null);
              flashBanner(`Deleted custom pad "${targetName}"`);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-red-50 text-red-700 cursor-pointer"
          >
            Delete Pad
          </button>
        </div>
      )}

      {/* Modals */}
      <PcbPartLibraryModal
        isOpen={isLibModalOpen}
        components={libraryComponents}
        onPlaceComponent={handlePlaceLibraryComponent}
        onOverrideComponentFootprint={(componentId, pkg: StoredPackageDefinition) => {
          const updatedComps = project.components.map(c =>
            c.componentId === componentId
              ? {
                  ...c,
                  packageType: pkg.packageName,
                  pads: pkg.pads,
                }
              : c
          );
          commitProject({ ...project, components: updatedComps });
          flashBanner(`Switched footprint to ${pkg.packageName} in active project`);
        }}
        onClose={() => setIsLibModalOpen(false)}
      />

      {textEditorState && (() => {
        const editingGfx = textEditorState.targetGraphicId
          ? project.graphics.find(g => g.id === textEditorState.targetGraphicId)
          : undefined;
        return (
          <TextEditorDialog
            isOpen={textEditorState.isOpen}
            scope={textEditorState.scope}
            initialText={editingGfx?.text || ''}
            initialLines={editingGfx?.textLines?.map(l => ({
              text: l.text,
              align: l.align,
              bold: Boolean(l.bold),
              italic: Boolean(l.italic),
              underline: Boolean(l.underline),
              fontSizePx: l.fontSizePx || 12,
              fontFamily: l.fontFamily || 'Mogan Gothic',
            }))}
            initialGraphicType={editingGfx?.graphicType || 'silkscreen'}
            initialLayer={editingGfx?.layer === 'bottom' ? 'bottom' : 'top'}
            initialMirrorX={Boolean(editingGfx?.mirrorX)}
            initialMirrorY={Boolean(editingGfx?.mirrorY)}
            initialTextFallBack={Boolean(editingGfx?.textFallBack)}
            onCancel={() => setTextEditorState(null)}
            onDelete={
              editingGfx
                ? () => {
                    commitProject({
                      ...project,
                      graphics: project.graphics.filter(g => g.id !== editingGfx.id),
                    });
                    setTextEditorState(null);
                  }
                : undefined
            }
            onConfirm={vals => {
              if (editingGfx) {
                commitProject({
                  ...project,
                  graphics: project.graphics.map(g =>
                    g.id === editingGfx.id
                      ? {
                          ...g,
                          text: vals.text,
                          textLines: vals.textLines,
                          fontSizePx: vals.fontSizePx,
                          fontFamily: vals.fontFamily,
                          graphicType: vals.graphicType,
                          layer: vals.layer,
                          mirrorX: vals.mirrorX,
                          mirrorY: vals.mirrorY,
                          textFallBack: vals.textFallBack,
                        }
                      : g
                  ),
                });
              } else {
                const newGfx: PcbGraphicItem = {
                  id: `gfx_${Date.now()}`,
                  scope: textEditorState.scope,
                  schematicPageId: textEditorState.scope === 'schematic' ? activeSchPageId : undefined,
                  kind: 'text',
                  layer: textEditorState.scope === 'pcb' ? vals.layer : 'silkTop',
                  x1: textEditorState.x,
                  y1: textEditorState.y,
                  x2: textEditorState.x + (textEditorState.scope === 'pcb' ? 14 : 80),
                  y2: textEditorState.y,
                  text: vals.text,
                  textLines: vals.textLines,
                  fontSizePx: vals.fontSizePx,
                  fontFamily: vals.fontFamily,
                  graphicType: vals.graphicType,
                  mirrorX: vals.mirrorX,
                  mirrorY: vals.mirrorY,
                  textFallBack: vals.textFallBack,
                };
                commitProject({
                  ...project,
                  graphics: [...project.graphics, newGfx],
                });
              }
              setTextEditorState(null);
              flashBanner('Text updated');
            }}
          />
        );
      })()}

      <RuleCheckModal
        isOpen={isRuleCheckOpen}
        mode={activeSection === 'pcb' ? 'pcb' : 'schematic'}
        seriousErrors={checkResults.seriousErrors}
        warnings={checkResults.warnings}
        onClose={() => setIsRuleCheckOpen(false)}
      />

      {padEditorState && (
        <EditCreatePadModal
          isOpen={padEditorState.isOpen}
          initialBaseKind={padEditorState.preset.baseKind}
          initialName={padEditorState.preset.name}
          initialLength={padEditorState.preset.lengthMm}
          initialBreadth={padEditorState.preset.breadthMm}
          initialRadiusPct={padEditorState.preset.radiusPct}
          initialChamferPct={padEditorState.preset.chamferPct}
          initialOuterRadius={padEditorState.preset.outerRadiusMm}
          initialDrillRadius={padEditorState.preset.drillRadiusMm}
          initialAddStitches={padEditorState.preset.addStitches}
          initialStitchCount={padEditorState.preset.stitchCount}
          onDelete={
            padEditorState.targetPresetId || padEditorState.targetPadId
              ? () => {
                  const delPresetId = padEditorState.targetPresetId;
                  const delPadId = padEditorState.targetPadId;
                  const isSlot = padEditorState.preset.baseKind === 'tht_slot';
                  const nextPresets = delPresetId
                    ? (project.customPadPresets || []).filter(p => p.id !== delPresetId)
                    : project.customPadPresets || [];
                  if (delPresetId) {
                    saveGlobalCustomPadPresets(nextPresets);
                    if (isSlot) {
                      setSharedCloudSlots(prev => prev.filter(p => p.id !== delPresetId));
                      deleteSharedSlotFromCloud(delPresetId).catch(() => {});
                    }
                  }
                  commitProject({
                    ...project,
                    customPadPresets: nextPresets,
                    customPads: delPadId
                      ? project.customPads.filter(p => p.id !== delPadId)
                      : project.customPads,
                  });
                  setPadEditorState(null);
                  flashBanner(`Deleted pad "${padEditorState.preset.name || 'Pad'}"`);
                }
              : undefined
          }
          onCancel={() => setPadEditorState(null)}
          onConfirm={newPreset => {
            const presetId = padEditorState.targetPresetId || `preset_${Date.now()}`;
            const presetEntry: PcbCustomPadPreset = {
              id: presetId,
              ...newPreset,
            };
            const existingPresets = project.customPadPresets || [];
            const nextPresets = padEditorState.targetPresetId
              ? existingPresets.map(p => (p.id === padEditorState.targetPresetId ? presetEntry : p))
              : [...existingPresets, presetEntry];
            saveGlobalCustomPadPresets(nextPresets);
            if (presetEntry.baseKind === 'tht_slot') {
              setSharedCloudSlots(prev => {
                const exists = prev.some(s => s.id === presetEntry.id);
                return exists ? prev.map(s => (s.id === presetEntry.id ? presetEntry : s)) : [...prev, presetEntry];
              });
              syncSharedSlotToCloud(presetEntry).catch(() => {});
            }
            commitProject({
              ...project,
              customPadPresets: nextPresets,
              customPads: project.customPads.map(p =>
                p.id === padEditorState.targetPadId
                  ? {
                      ...p,
                      baseKind: presetEntry.baseKind,
                      mountType: presetEntry.mountType,
                      shape: presetEntry.shape,
                      label: presetEntry.name,
                      width: presetEntry.lengthMm,
                      height: presetEntry.breadthMm,
                      cornerRadiusPct: presetEntry.radiusPct,
                      chamferPct: presetEntry.chamferPct,
                      drillRadiusMm: presetEntry.drillRadiusMm,
                      addStitches: presetEntry.addStitches,
                      stitchCount: presetEntry.stitchCount,
                    }
                  : p
              ),
            });
            setPadEditorState(null);
            flashBanner(
              presetEntry.baseKind === 'tht_slot'
                ? `${padEditorState.targetPresetId ? 'Updated' : 'Created'} slot "${presetEntry.name}" & synced to shared library`
                : padEditorState.targetPresetId
                ? `Updated custom pad "${presetEntry.name}"`
                : `Created custom pad "${presetEntry.name}"`
            );
          }}
        />
      )}

      {/* Schematic Blank-Page Right-Click Context Menu */}
      {schematicContextMenu && (
        <div
          style={{
            left: `${Math.min(typeof window !== 'undefined' ? window.innerWidth - 230 : 800, Math.max(12, schematicContextMenu.x))}px`,
            top: `${Math.min(typeof window !== 'undefined' ? window.innerHeight - 210 : 500, Math.max(48, schematicContextMenu.y))}px`,
          }}
          onClick={e => e.stopPropagation()}
          className="fixed z-50 w-56 bg-white border-2 border-slate-500 rounded-2xl shadow-2xl p-2 text-sm text-slate-900 space-y-0.5 select-none"
        >
          <button
            type="button"
            onClick={() => {
              setSchematicContextMenu(null);
              setIsSchematicEditOpen(true);
            }}
            className="w-full text-left px-3 py-2 rounded-lg hover:bg-sky-50 font-medium cursor-pointer"
          >
            Change schematic page
          </button>
          <button
            type="button"
            onClick={() => {
              setSchematicContextMenu(null);
              setSchematicArchiveItems(loadSchematicArchive());
              setIsSchematicArchiveOpen(true);
            }}
            className="w-full text-left px-3 py-2 rounded-lg hover:bg-sky-50 font-medium cursor-pointer"
          >
            Import schematic
          </button>
          <button
            type="button"
            onClick={() => {
              setSchematicContextMenu(null);
              onSaveProject(project);
              flashBanner('Schematic saved');
            }}
            className="w-full text-left px-3 py-2 rounded-lg hover:bg-sky-50 font-medium cursor-pointer"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              setSchematicContextMenu(null);
              setActiveSection('pcb');
            }}
            className="w-full text-left px-3 py-2 rounded-lg hover:bg-sky-50 font-medium cursor-pointer"
          >
            Open PCB layout editor
          </button>
        </div>
      )}

      {/* User Schematic Circuit Archive Modal (opened by 'Import schematic') */}
      {isSchematicArchiveOpen && (
        <div
          onClick={() => setIsSchematicArchiveOpen(false)}
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-2xl bg-white border-2 border-[#1e3a8a] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
          >
            <div className="px-4 py-3 bg-[#1e3a8a] text-white flex items-center justify-between">
              <div className="font-bold text-sm">Schematic Circuit Archive</div>
              <button
                type="button"
                onClick={() => setIsSchematicArchiveOpen(false)}
                className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 text-xs text-slate-800">
              {schematicArchiveItems.length === 0 ? (
                <div className="p-6 text-center rounded-xl bg-slate-50 border border-dashed border-slate-300 text-slate-600">
                  No saved schematic circuits yet. Open any component details, choose{' '}
                  <strong>Create schematic circuit</strong> in the CompShare Bot, and click{' '}
                  <strong>Save to Archive</strong> or <strong>Recreate</strong>.
                </div>
              ) : (
                schematicArchiveItems.map(item => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl border border-slate-300 bg-slate-50 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900 truncate">
                        {item.componentName} — {item.topologyTitle}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {item.packageType} · {item.targetCad} · Updated{' '}
                        {new Date(item.updatedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const newComp: PcbPlacedComponent = {
                            instanceId: `comp_${Date.now()}`,
                            componentId: item.componentSnapshot.id,
                            designator: getNextDesignator(item.componentSnapshot as ElectronicComponent, project.components),
                            name: item.componentSnapshot.name,
                            packageType: item.componentSnapshot.packageType,
                            schX: 180 + (project.components.length % 5) * 42,
                            schY: 140 + Math.floor(project.components.length / 5) * 42,
                            schRotation: 0,
                            schematicPageId: activeSchPageId,
                            pcbX: project.setup.boardWidthMm / 2,
                            pcbY: project.setup.boardHeightMm / 2,
                            pcbRotation: 0,
                            pcbLayer: 'top',
                            pins: item.componentSnapshot.pins || [],
                            pads: item.componentSnapshot.pads || [],
                          };
                          commitProject({
                            ...project,
                            components: [...project.components, newComp],
                          });
                          setIsSchematicArchiveOpen(false);
                          flashBanner(`Imported ${item.componentName} (${item.topologyTitle}) onto schematic`);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#1e3a8a] hover:bg-blue-900 text-white font-bold cursor-pointer"
                      >
                        Import
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSchematicArchiveItems(deleteSchematicArchiveEntry(item.id));
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-300 text-red-700 font-bold cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {traceActionMenu && (() => {
        const selectedTr = project.traces.find(t => t.id === traceActionMenu.traceId) || null;
        const effectiveSelIds =
          selectedTraceIds.length > 0 && selectedTraceIds.includes(traceActionMenu.traceId)
            ? selectedTraceIds
            : [traceActionMenu.traceId];
        return (
          <TraceActionDialog
            trace={selectedTr}
            position={{ x: traceActionMenu.x, y: traceActionMenu.y }}
            availableSizes={traceWidths}
            copperLayers={project.setup.layers.filter(l => isCopperLayerId(l.id))}
            selectedCount={effectiveSelIds.length}
            delayLineActive={delayLineTargetMm !== null}
            delayTargetLengthMm={delayLineTargetMm}
            pushModeActive={pushModeActive}
            multiRouteActive={multiRouteActive}
            multiRouteCount={multiRouteOrigins.length || effectiveSelIds.length}
            onClose={() => setTraceActionMenu(null)}
            onStartDrag={traceId => {
              setTraceActionMenu(null);
              setSelectedTraceId(traceId);
              setSelectedTraceIds([traceId]);
              setMovingTraceId(traceId);
              flashBanner('Drag and move active — drag any straight segment perpendicularly or corner vertex (click empty space to release)');
            }}
            onChangeSize={(traceId, widthMm) => {
              const idSet = new Set(effectiveSelIds.includes(traceId) ? effectiveSelIds : [traceId]);
              commitProject({
                ...project,
                traces: project.traces.map(t => (idSet.has(t.id) ? { ...t, widthMm } : t)),
              });
              flashBanner(`Trace width set to ${widthMm}mm`);
            }}
            onChangeLayer={(traceId, layer) => {
              const idSet = new Set(effectiveSelIds.includes(traceId) ? effectiveSelIds : [traceId]);
              commitProject({
                ...project,
                traces: project.traces.map(t => (idSet.has(t.id) ? { ...t, layer } : t)),
              });
              const layerName = project.setup.layers.find(l => l.id === layer)?.name || layer;
              flashBanner(`Moved ${idSet.size} trace(s) to ${layerName}`);
            }}
            onToggleDelayLine={traceId => {
              if (delayLineTargetMm !== null && delayLineRefTraceId === traceId) {
                setDelayLineTargetMm(null);
                setDelayLineRefTraceId(null);
                flashBanner('Same length / delay line deactivated');
              } else {
                const refTr = project.traces.find(t => t.id === traceId);
                if (!refTr) return;
                const refLen = computeTraceLengthMm(refTr.points);
                setDelayLineTargetMm(refLen);
                setDelayLineRefTraceId(traceId);
                // Immediately match any other selected traces shorter than the reference length
                const clearMm = project.setup.traceToTraceClearanceMm ?? project.setup.clearanceMm ?? 0.2;
                const matched = project.traces.map(t => {
                  if (effectiveSelIds.includes(t.id) && t.id !== traceId) {
                    const mPts = applyDelayLineMeander(t.points, refLen, t.widthMm, clearMm);
                    return { ...t, points: mPts };
                  }
                  return t;
                });
                commitProject({ ...project, traces: matched });
                flashBanner(`Delay line active — target length ${refLen.toFixed(1)}mm (route shorter traces to auto-meander)`);
              }
              setTraceActionMenu(null);
            }}
            onTogglePushMode={() => {
              setPushModeActive(prev => {
                const next = !prev;
                flashBanner(
                  next
                    ? 'Push mode ON — routing will push neighboring traces apart using Trace-to-Trace clearance'
                    : 'Push mode OFF'
                );
                return next;
              });
              setTraceActionMenu(null);
            }}
            onToggleMultiRoute={() => {
              if (multiRouteActive) {
                setMultiRouteActive(false);
                setMultiRouteOrigins([]);
                flashBanner('Multiple trace route deactivated');
              } else {
                const origins = effectiveSelIds
                  .slice(0, 8)
                  .map(id => project.traces.find(t => t.id === id))
                  .filter((t): t is NonNullable<typeof t> => Boolean(t && t.points.length > 0))
                  .map(t => ({
                    x: t.points[t.points.length - 1].x,
                    y: t.points[t.points.length - 1].y,
                    netName: t.netName || 'NET',
                  }));
                setMultiRouteOrigins(origins);
                setMultiRouteActive(true);
                setActiveTool('trace');
                flashBanner(`Multiple trace route active (${origins.length}/8 traces) — move cursor to preview parallel paths`);
              }
              setTraceActionMenu(null);
            }}
            onToggleExposed={traceId => {
              const target = project.traces.find(t => t.id === traceId);
              commitProject({
                ...project,
                traces: project.traces.map(t =>
                  t.id === traceId ? { ...t, exposed: !t.exposed } : t
                ),
              });
              flashBanner(target?.exposed ? 'Soldermask resist restored over trace' : 'Trace exposed (resist removed)');
            }}
            onDelete={traceId => {
              const idSet = new Set(effectiveSelIds.includes(traceId) ? effectiveSelIds : [traceId]);
              commitProject({
                ...project,
                traces: project.traces.filter(t => !idSet.has(t.id)),
              });
              setSelectedTraceId(null);
              setSelectedTraceIds([]);
              setMovingTraceId(null);
              setTraceActionMenu(null);
              flashBanner(`Deleted ${idSet.size} trace(s)`);
            }}
          />
        );
      })()}

      {dimModalGraphicId && (() => {
        const targetGraphic = project.graphics.find(
          g => g.id === dimModalGraphicId && (g.kind === 'rect' || g.kind === 'circle' || g.kind === 'arc')
        );
        if (!targetGraphic) return null;
        const initW = Math.abs(targetGraphic.x2 - targetGraphic.x1) || 40;
        const initH = Math.abs(targetGraphic.y2 - targetGraphic.y1) || 30;
        const initR =
          targetGraphic.kind === 'circle'
            ? Math.hypot(targetGraphic.x2 - targetGraphic.x1, targetGraphic.y2 - targetGraphic.y1) || 20
            : targetGraphic.kind === 'arc'
            ? targetGraphic.arcRadius ||
              Math.max(1, Math.hypot(targetGraphic.x2 - targetGraphic.x1, targetGraphic.y2 - targetGraphic.y1) * 0.5)
            : targetGraphic.cornerRadiusMm || 0;
        return (
          <BoardOutlineDimensionModal
            isOpen={true}
            kind={targetGraphic.kind === 'circle' ? 'circle' : targetGraphic.kind === 'arc' ? 'arc' : 'rect'}
            scope={targetGraphic.scope}
            unitLabel={targetGraphic.scope === 'pcb' ? 'mm' : 'units'}
            initialLengthMm={initW}
            initialBreadthMm={initH}
            initialRadiusMm={initR}
            initialBorderSizePx={
              targetGraphic.strokeWidthMm
                ? targetGraphic.scope === 'pcb'
                  ? Math.round(targetGraphic.strokeWidthMm / 0.04)
                  : Math.round(targetGraphic.strokeWidthMm * 5)
                : 8
            }
            initialApplication={targetGraphic.application || 'non_solid'}
            initialGraphicType={targetGraphic.graphicType || 'silkscreen'}
            initialLayer={targetGraphic.layer === 'bottom' ? 'bottom' : 'top'}
            initialMirrorX={Boolean(targetGraphic.mirrorX)}
            initialMirrorY={Boolean(targetGraphic.mirrorY)}
            onCancel={() => setDimModalGraphicId(null)}
            onDelete={() => {
              commitProject({
                ...project,
                graphics: project.graphics.filter(g => g.id !== targetGraphic.id),
              });
              setDimModalGraphicId(null);
              setSelectedGraphicId(null);
            }}
            onConfirm={({
              lengthMm,
              breadthMm,
              radiusMm,
              borderSizePx,
              application,
              graphicType,
              layer,
              mirrorX,
              mirrorY,
            }) => {
              const strokeMm =
                targetGraphic.scope === 'pcb'
                  ? Number((borderSizePx * 0.04).toFixed(3))
                  : Number((borderSizePx / 5).toFixed(2));
              commitProject({
                ...project,
                graphics: project.graphics.map(g => {
                  if (g.id !== targetGraphic.id) return g;
                  const common = {
                    strokeWidthMm: strokeMm,
                    application,
                    graphicType,
                    layer: targetGraphic.scope === 'pcb' ? layer : g.layer,
                    mirrorX,
                    mirrorY,
                  };
                  if (g.kind === 'circle') {
                    return {
                      ...g,
                      ...common,
                      x2: Number((g.x1 + radiusMm).toFixed(3)),
                      y2: g.y1,
                    };
                  }
                  if (g.kind === 'arc') {
                    const cx = g.arcCx ?? (g.x1 + g.x2) / 2;
                    const cy = g.arcCy ?? (g.y1 + g.y2) / 2;
                    const a0 = g.arcStartAngle ?? Math.atan2(g.y1 - cy, g.x1 - cx);
                    const a1 = g.arcEndAngle ?? Math.atan2(g.y2 - cy, g.x2 - cx);
                    return {
                      ...g,
                      ...common,
                      arcCx: cx,
                      arcCy: cy,
                      arcRadius: radiusMm,
                      arcStartAngle: a0,
                      arcEndAngle: a1,
                      x1: Number((cx + Math.cos(a0) * radiusMm).toFixed(3)),
                      y1: Number((cy + Math.sin(a0) * radiusMm).toFixed(3)),
                      x2: Number((cx + Math.cos(a1) * radiusMm).toFixed(3)),
                      y2: Number((cy + Math.sin(a1) * radiusMm).toFixed(3)),
                    };
                  }
                  const cx = (g.x1 + g.x2) / 2;
                  const cy = (g.y1 + g.y2) / 2;
                  return {
                    ...g,
                    ...common,
                    x1: Number((cx - lengthMm / 2).toFixed(3)),
                    x2: Number((cx + lengthMm / 2).toFixed(3)),
                    y1: Number((cy - breadthMm / 2).toFixed(3)),
                    y2: Number((cy + breadthMm / 2).toFixed(3)),
                    cornerRadiusMm: Number(Math.min(radiusMm, lengthMm / 2, breadthMm / 2).toFixed(3)),
                  };
                }),
              });
              setDimModalGraphicId(null);
              flashBanner('Updated shape properties');
            }}
          />
        );
      })()}

      {netTieEditId && (() => {
        const targetPort = project.powerPorts.find(
          p => p.id === netTieEditId && p.kind === 'NET_TIE'
        );
        if (!targetPort) return null;
        return (
          <NetTieDialog
            isOpen={true}
            initialName={targetPort.label || 'NET1'}
            onCancel={() => setNetTieEditId(null)}
            onConfirm={netName => {
              commitProject({
                ...project,
                powerPorts: project.powerPorts.map(p =>
                  p.id === targetPort.id ? { ...p, label: netName } : p
                ),
              });
              setNetTieEditId(null);
              flashBanner(`Net Tie updated to "${netName}"`);
            }}
          />
        );
      })()}

      {(() => {
        const editingZone = editingZoneId
          ? project.zones.find(z => z.id === editingZoneId)
          : undefined;
        const copperLayers = project.setup.layers
          .filter(l => isCopperLayerId(l.id))
          .map(l => ({ id: l.id, name: l.name, color: l.color }));
        const existingZoneLayers = Array.from(
          new Set(project.zones.filter(z => !z.isCutout).map(z => z.layer))
        );
        const isZoneDialogOpen = Boolean(pendingZoneRect || editingZone);
        if (!isZoneDialogOpen) return null;

        return (
          <ZoneNetDialog
            isOpen={true}
            nets={availableNetNames}
            copperLayers={copperLayers}
            existingZoneLayers={existingZoneLayers}
            isEditingExisting={Boolean(editingZone)}
            initialLayer={editingZone?.layer || (zoneDrawTarget && zoneDrawTarget.layer !== 'cutout' ? zoneDrawTarget.layer : 'top')}
            initialNetName={editingZone?.netName || 'GND'}
            initialApplication={editingZone?.isCutout ? 'remover' : 'zone'}
            initialClearanceMm={editingZone?.clearanceMm ?? 0.2}
            initialApplyStitches={Boolean(editingZone?.applyStitches)}
            initialStitchPitchMm={editingZone?.stitchPitchMm ?? 3}
            initialStitchStyle={editingZone?.stitchStyle || 'square'}
            onCancel={() => {
              setPendingZoneRect(null);
              setEditingZoneId(null);
            }}
            onDelete={
              editingZone
                ? () => {
                    commitProject({
                      ...project,
                      zones: project.zones.filter(z => z.id !== editingZone.id),
                    });
                    setEditingZoneId(null);
                    setSelectedZoneId(null);
                  }
                : undefined
            }
            onConfirm={res => {
              const targetRect = editingZone
                ? {
                    x: editingZone.x,
                    y: editingZone.y,
                    width: editingZone.width,
                    height: editingZone.height,
                    shapeKind: editingZone.shapeKind || 'rect',
                    points: editingZone.points,
                  }
                : pendingZoneRect;
              if (!targetRect) return;

              const updatedZone: PcbZone = {
                id: editingZone?.id || `zone_${Date.now()}`,
                layer: res.layer,
                netName: res.netName,
                x: targetRect.x,
                y: targetRect.y,
                width: targetRect.width,
                height: targetRect.height,
                shapeKind: targetRect.shapeKind,
                points: targetRect.points,
                isCutout: res.application === 'remover',
                clearanceMm: res.clearanceMm,
                applyStitches: res.applyStitches,
                stitchPitchMm: res.stitchPitchMm,
                stitchStyle: res.stitchStyle,
              };

              // Optional stitching vias: never mandatory, never blocks zone pour; strict 3mm clearance from pads/traces/holes/vias
              const outers =
                pcbOutlineAnalysis.outerContours.length > 0
                  ? pcbOutlineAnalysis.outerContours
                  : [makeRectPoly(0, 0, project.setup.boardWidthMm, project.setup.boardHeightMm)];
              const cutouts = pcbOutlineAnalysis.cutoutHoles;
              const nonZoneStitchVias = project.vias.filter(
                v =>
                  !(
                    (v.styleName === 'Stitch Via' || v.id.startsWith('via_stitch_')) &&
                    (v.zoneId === updatedZone.id ||
                      (!v.zoneId && pointInPolygon(v.x, v.y, getZoneBoundaryPoints(updatedZone))))
                  )
              );
              const nextZones = editingZone
                ? project.zones.map(z => (z.id === editingZone.id ? updatedZone : z))
                : [...project.zones, updatedZone];
              let nextVias = nonZoneStitchVias;
              if (res.applyStitches && res.application === 'zone') {
                const nonStitchOnly = nonZoneStitchVias.filter(
                  v => v.styleName !== 'Stitch Via' && !v.id.startsWith('via_stitch_')
                );
                const fresh = generateZoneStitchVias(
                  project,
                  updatedZone,
                  outers,
                  cutouts,
                  nonStitchOnly
                );
                nextVias = [...nonZoneStitchVias, ...fresh];
              }

              commitProject({
                ...project,
                zones: nextZones,
                vias: nextVias,
              });
              setPendingZoneRect(null);
              setEditingZoneId(null);
              flashBanner(
                res.application === 'remover'
                  ? `Applied copper remover on ${res.layer}`
                  : `Applied ${res.layer} plane (${res.netName})${res.applyStitches ? ' with optional stitching vias (3mm clear)' : ''}`
              );
            }}
          />
        );
      })()}

      <CustomTraceWidthModal
        isOpen={isCustomTraceModalOpen}
        onCancel={() => setIsCustomTraceModalOpen(false)}
        onConfirm={widthMm => {
          const existing = project.setup.customTraceSizesMm || [0.2, 0.35, 0.5, 0.8, 1.0, 1.5];
          const merged = Array.from(new Set([...existing, widthMm])).sort((a, b) => a - b);
          commitProject({
            ...project,
            setup: {
              ...project.setup,
              traceWidthMm: widthMm,
              customTraceSizesMm: merged,
            },
          });
          setIsCustomTraceModalOpen(false);
          flashBanner(`Trace size ${widthMm}mm added & selected`);
        }}
      />

      {(() => {
        const firstSelVia = project.vias.find(v => selectedViaIds.includes(v.id));
        const copperLayers = project.setup.layers
          .filter(l => isCopperLayerId(l.id))
          .map(l => ({ id: l.id, name: l.name, color: l.color }));
        return (
          <ViaStyleDialog
            isOpen={isViaStyleDialogOpen && selectedViaIds.length > 0}
            selectedCount={selectedViaIds.length}
            initialOuterMm={firstSelVia?.outerMm ?? project.setup.viaDrillMm * 2.0}
            initialDrillMm={firstSelVia?.drillMm ?? project.setup.viaDrillMm}
            copperLayers={copperLayers}
            initialLayers={firstSelVia?.layers}
            presets={VIA_STYLE_PRESETS}
            onCancel={() => setIsViaStyleDialogOpen(false)}
            onDelete={() => {
              const vSet = new Set(selectedViaIds);
              commitProject({
                ...project,
                vias: project.vias.filter(v => !vSet.has(v.id)),
              });
              setSelectedViaIds([]);
              setIsViaStyleDialogOpen(false);
              flashBanner(`Deleted ${vSet.size} via(s)`);
            }}
            onApply={style => {
              const vSet = new Set(selectedViaIds);
              commitProject({
                ...project,
                vias: project.vias.map(v =>
                  vSet.has(v.id)
                    ? {
                        ...v,
                        outerMm: style.outerMm,
                        drillMm: style.drillMm,
                        styleName: style.name,
                        layers: style.layers,
                        startLayer: style.startLayer,
                        endLayer: style.endLayer,
                      }
                    : v
                ),
              });
              setIsViaStyleDialogOpen(false);
              flashBanner(
                `Applied ${style.drillMm}mm via (${style.layers.length} layers) to ${selectedViaIds.length} via(s)`
              );
            }}
          />
        );
      })()}

      <EditSchematicDialog
        isOpen={isSchematicEditOpen}
        project={project}
        onClose={() => setIsSchematicEditOpen(false)}
        onSave={(draft: SchematicEditDraft) => {
          const updatedPages = schPages.map(p =>
            p.id === activeSchPageId ? { ...p, pageSize: draft.pageSize } : p
          );
          commitProject({
            ...project,
            name: draft.name,
            description: draft.description,
            version: draft.version,
            company: draft.company,
            schematicPageSize: draft.pageSize,
            schematicPages: updatedPages,
          });
          flashBanner(`Updated Schematic Details (${draft.pageSize})`);
        }}
        onCreateNewPage={(pageName: string, currentDraft: SchematicEditDraft) => {
          const newPageId = `sch_page_${Date.now()}`;
          const updatedPages = [
            ...schPages.map(p =>
              p.id === activeSchPageId ? { ...p, pageSize: currentDraft.pageSize } : p
            ),
            {
              id: newPageId,
              name: pageName,
              pageSize: currentDraft.pageSize,
            },
          ];
          clearTransientSelections();
          commitProject({
            ...project,
            name: currentDraft.name,
            description: currentDraft.description,
            version: currentDraft.version,
            company: currentDraft.company,
            schematicPageSize: currentDraft.pageSize,
            activeSchematicPageId: newPageId,
            schematicPages: updatedPages,
          });
          flashBanner(`Opened new schematic page "${pageName}"`);
        }}
      />

      <EditSetupDialog
        isOpen={isEditOpen}
        setup={project.setup}
        projectName={project.name}
        boardCount={pcbBoards.length}
        onClose={() => setIsEditOpen(false)}
        onSave={(nextSetup: PcbSetupConfig) => {
          const updatedBoards = pcbBoards.map(b =>
            b.id === activePcbBoardId ? { ...b, setup: nextSetup } : b
          );
          const jRes = applySingleLayerJumpers(nextSetup, project.traces, project.vias);
          if (nextSetup.layerCount === 1 && activeLayer !== 'top') {
            setActiveLayer('top');
          }
          commitProject({
            ...project,
            setup: nextSetup,
            traces: jRes.traces,
            vias: jRes.vias,
            pcbBoards: updatedBoards,
          });
          flashBanner(
            nextSetup.boardMode === 'single_layer'
              ? 'Single Layer PCB enabled — top traces converted to bare jump wires'
              : nextSetup.boardMode === 'flexible'
              ? `Flexible PCB (${nextSetup.boardThickness}, ${nextSetup.layerCount} layer${nextSetup.layerCount === 1 ? '' : 's'}) saved`
              : 'Updated PCB Setup & Layer Stack'
          );
        }}
        onCreateNewPcb={(boardName: string, currentSetup: PcbSetupConfig) => {
          const withSetup: PcbProject = {
            ...project,
            setup: currentSetup,
            pcbBoards: pcbBoards.map(b =>
              b.id === activePcbBoardId ? { ...b, setup: currentSetup } : b
            ),
          };
          clearTransientSelections();
          const created = createPcbBoardInProject(withSetup, boardName, currentSetup);
          commitProject(created);
          flashBanner(`Created & opened new PCB "${boardName}"`);
        }}
      />

      <SpecificationsDialog
        isOpen={isSpecsOpen}
        setup={project.setup}
        onClose={() => setIsSpecsOpen(false)}
        onSave={(nextSetup: PcbSetupConfig) => {
          commitProject({ ...project, setup: nextSetup });
          flashBanner('Saved Board Specifications');
        }}
      />
    </div>
  );
};
