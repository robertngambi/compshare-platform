export type CADSoftware =
  | 'KiCad'
  | 'Proteus professional'
  | 'Altium Designer'
  | 'Autodesk EAGLE'
  | 'Cadence OrCAD'
  | 'Siemens PADS'
  | 'DesignSpark PCB'
  | 'DipTrace'
  | 'Fritzing'
  | 'LibrePCB'
  | 'CircuitMaker'
  | 'Pulsonix'
  | 'TARGET 3001!'
  | 'Siemens Xpedition'
  | 'Zuken CR-8000'
  | 'Sprint-Layout'
  | 'CompShare Format (.csf)';

export type ChipFormFactor =
  | 'standard_ic'
  | 'module_shielded'
  | 'bga_bare_die'
  | 'bga_cpu_x64';

export interface PinDefinition {
  number: string | number;
  name: string;
  type: 'input' | 'output' | 'bidirectional' | 'power' | 'passive';
  side: 'left' | 'right' | 'top' | 'bottom';
}

export interface PadDefinition {
  number: string | number;
  x: number;
  y: number;
  width: number;
  height: number;
  shape: 'rect' | 'round' | 'oval' | 'chamfer_rect' | 'oblong';
  type: 'smd' | 'tht';
  cornerRadius?: number;
  isThermalPad?: boolean;
  /** Optional row tier when package uses dual concentric/staggered pad rows (e.g. DR-QFN) */
  rowTier?: 'outer' | 'inner';
}

export interface PackageDimensions {
  /** Chip body width in mm (D) */
  D: number;
  /** Chip body length in mm (E) */
  E: number;
  /** Chip thickness / height in mm (A / H) - 0.8 to 1.0mm for QFN/QFP/BGA */
  H: number;
  /** Pad/pin length in mm (L) */
  L: number;
  /** Pad/pin breadth in mm (b) */
  b: number;
  /** Pad pitch center-to-center in mm (e) */
  e: number;
  /** Inter-pad edge gap in mm */
  gap: number;
  /** Outer span width across opposing pad centers in mm (C) */
  C: number;
  /** Center thermal pad width/height in mm (E2 / W) */
  E2?: number;
  W?: number;
  /** Other optional datasheet dimension (Z) */
  Z?: number;
  /** Corner radius ratio (default 0.10 = 10% of breadth) */
  cornerRadiusRatio: number;
  /** Whether dimensions came from actual flipped chip drawing (triggers +35% missing length restoration) */
  derivedFromChipDimensions?: boolean;
  /** Visual origin indicator: flipped_chip (cut pads + right-side index) vs real_footprint (top-left index, no scaling) */
  datasheetViewType?: 'flipped_chip' | 'real_footprint';
  /** True when a quad package uses a staggered inner second line of pads positioned in the outer pad gaps (DR-QFN) */
  dualRow?: boolean;
  /** Radial inward center-to-center distance (eR) from outer pad row to inner staggered pad row in mm */
  innerRowOffsetMm?: number;
  /** Center-to-center pitch along the inner staggered pad row in mm */
  innerRowPitchMm?: number;
  /** Inner row pad length (L1) in mm */
  innerRowPadLenMm?: number;
  /** Inner row pad breadth (b1) in mm */
  innerRowPadBreadthMm?: number;
}

export interface DRCReport {
  passed: boolean;
  minPadGapMm: number;
  thermalClearanceMm?: number;
  silkscreenClearanceMm: number;
  warnings: string[];
  errors: string[];
  touchingPairs?: Array<{ a: string | number; b: string | number; clearanceMm: number }>;
  summary: string;
  irregularPadWarning?: string;
  estimatedFromPartialData?: boolean;
}

export interface StoredPackageDefinition {
  id: string;
  packageName: string;
  family:
    | 'QFN'
    | 'QFP'
    | 'BGA'
    | 'BGA-ZIGZAG'
    | 'PGA'
    | 'PLCC'
    | 'MLF'
    | 'SOIC'
    | 'SSOP'
    | 'SOP'
    | 'SOT'
    | 'DIP'
    | 'SDIP'
    | 'TSSOP'
    | 'TO'
    | 'SIL'
    | 'CAP'
    | 'RES'
    | 'IND'
    | 'DIODE'
    | 'LED'
    | 'CAP_DISK'
    | 'CAP_POL'
    | 'CAP_ALU'
    | 'XTAL'
    | 'TACT'
    | 'DISP7'
    | 'DISP188'
    | 'LED_THT'
    | 'RES_AXIAL'
    | 'DIODE_AXIAL'
    | 'IND_MOLDED'
    | 'CAP_CBB21'
    | 'CAP_TANT'
    | 'POGO'
    | 'FEM_HDR'
    | 'IND_DRUM_SMD'
    | 'IND_CDR_SMD'
    | 'IND_DRUM_THT'
    | 'TBLOCK'
    | 'MOV'
    | 'POT'
    | 'USB'
    | 'XFMR_EE'
    | 'CMC_UU'
    | 'IND_TOROID';
  footprintStyle?:
    | 'A'
    | 'B'
    | 'C'
    | 'D'
    | 'E'
    | 'F'
    | 'G'
    | 'PKO'
    | 'TBLOCK'
    | 'TANT'
    | 'DIODE_SMD_U'
    | 'SIL_BOX'
    | 'DIL_BOX'
    | 'LED_THT_D'
    | 'RES_AXIAL_H'
    | 'DIODE_AXIAL_I'
    | 'CBB_J'
    | 'CAP_ALU_K'
    | 'TOROID';
  mountType: 'SMT' | 'Through-Hole' | 'BGA';
  totalPins: number;
  pinsPerSide?: number;
  bgaRows?: number;
  bgaCols?: number;
  zigzagPattern?: boolean;
  /** BGA/PGA ball/pin coordinates explicitly omitted (+, x, or empty cells in datasheet ball map) */
  bgaExcludedBalls?: string[];
  hasDualRow?: boolean;
  dualRowSides?: Array<'left' | 'bottom' | 'right' | 'top'>;
  hasIrregularPads?: boolean;
  irregularPadWarning?: string;
  formFactor?: ChipFormFactor;
  dimensions: PackageDimensions;
  pads: PadDefinition[];
  drc: DRCReport;
  createdAt: number;
  sourceComponent?: string;
}

export interface ElectronicComponent {
  id: string;
  name: string;
  folderName: string;
  fileName: string;
  origin: string;
  manufacturer?: string;
  category?: string;
  subCategory?: string;
  formFactor?: ChipFormFactor;
  isCpuOrX64?: boolean;
  createdBySoftware?: boolean;
  mountType?: 'SMT' | 'Through-Hole' | 'BGA';
  sourceSoftware: CADSoftware | string;
  destinationSoftware: CADSoftware | string;
  size: string; // e.g. "504.7K"
  sizeBytes: number;
  type: 'Imported' | 'Converted';
  conversionDate: string; // YYYY-MM-DD
  conversionTimestamp: number;
  ownerId: string; // user id
  ownerName: string;
  customImage?: string; // data URL or path replacing folder icon
  description: string;
  applicationNotes?: string;
  datasheetName?: string;
  datasheetUrl?: string;
  packageType: string;
  packageSpec?: StoredPackageDefinition;
  availablePackages?: StoredPackageDefinition[];
  appearance3d?: string;
  pins: PinDefinition[];
  pads: PadDefinition[];
  filesIncluded?: string[];
  ercVerified?: boolean;
  drcReport?: DRCReport;
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  companyName: string;
  country: string;
  avatarUrl: string;
  lastLoginTimestamp: number;
  provider: 'email' | 'google' | 'apple';
  role?: 'admin' | 'user';
}

export interface ChatReaction {
  type: 'heart' | 'reply' | 'thumbs';
  count: number;
  userReacted?: boolean;
}

export interface ChatMessage {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  dateLabel: string;
  time: string;
  timestamp: number;
  content: string;
  replyTo?: {
    authorName: string;
    text: string;
  };
  reactions: {
    heart: number;
    replies: number;
  };
  attachedComponentId?: string;
  isCurrentUser?: boolean;
}

export type ThemeBottomColor = 'blue' | 'black' | 'orange' | 'green' | 'brown';

export interface PlatformStats {
  subscribers: number;
  online: number;
  totalImported: number;
  totalConverted: number;
}

export type PcbLayerId =
  | 'top'
  | 'bottom'
  | 'inner1'
  | 'inner2'
  | 'inner3'
  | 'inner4'
  | 'inner5'
  | 'inner6'
  | 'inner7'
  | 'inner8'
  | 'silkTop'
  | 'silkBottom'
  | 'maskTop'
  | 'outline';

export interface PcbLayerConfig {
  id: PcbLayerId;
  name: string;
  color: string;
  thickness: string;
  visible: boolean;
}

export type TraceCornerStyle = 'miter45' | 'ortho90' | 'curved';
export type GridDisplayMode = 'lines' | 'dots' | 'off';

export interface PcbCustomPadPreset {
  id: string;
  baseKind:
    | 'tht_rect'
    | 'tht_chamfer'
    | 'tht_round'
    | 'tht_slot'
    | 'smd_rect'
    | 'smd_chamfer'
    | 'smd_round';
  name: string;
  mountType: 'tht' | 'smd';
  shape: 'rect' | 'round' | 'oblong' | 'chamfer_rect' | 'slot';
  lengthMm: number;
  breadthMm: number;
  radiusPct?: number;
  chamferPct?: number;
  outerRadiusMm?: number;
  drillRadiusMm?: number;
  addStitches?: boolean;
  stitchCount?: number;
}

export type SchematicPageSize = 'A4' | 'A3' | 'A2' | 'A1';

export interface PcbSetupConfig {
  layerCount: 1 | 2 | 3 | 4 | 6 | 8 | 10;
  boardThickness: string;
  copperThickness: string;
  pcbColor: string;
  boardColorMode?: 'default_yellow' | 'resist_color';
  silkscreenColor: string;
  silkTextSize: string;
  silkTextFont: string;
  includeReferences?: boolean;
  includePartValues?: boolean;
  applyTeardrops?: boolean;
  boardMode: 'single_layer' | 'standard' | 'flexible';
  boardWidthMm: number;
  boardHeightMm: number;
  traceWidthMm: number;
  customTraceSizesMm?: number[];
  traceCornerStyle?: TraceCornerStyle;
  clearanceMm: number;
  padToTraceClearanceMm?: number;
  traceToTraceClearanceMm?: number;
  zonalClearanceMm?: number;
  maskClearanceMm?: number;
  viaDrillMm: number;
  layers: PcbLayerConfig[];
}

export interface PcbPlacedComponent {
  instanceId: string;
  componentId: string;
  schematicPageId?: string;
  designator: string;
  name: string;
  packageType: string;
  schX: number;
  schY: number;
  schRotation: number;
  schRefDx?: number;
  schRefDy?: number;
  schValDx?: number;
  schValDy?: number;
  pcbX: number;
  pcbY: number;
  pcbRotation: number;
  pcbLayer: 'top' | 'bottom';
  pcbRefDx?: number;
  pcbRefDy?: number;
  pcbValDx?: number;
  pcbValDy?: number;
  showPcbValue?: boolean;
  pins: PinDefinition[];
  pads: PadDefinition[];
}

export interface PcbWire {
  id: string;
  schematicPageId?: string;
  netName: string;
  points: Array<{ x: number; y: number }>;
  fromInstanceId?: string;
  fromPin?: string | number;
  toInstanceId?: string;
  toPin?: string | number;
}

export interface PcbPowerPort {
  id: string;
  schematicPageId?: string;
  kind: 'VCC' | 'GND' | 'NC' | 'PIN' | 'NET_TIE';
  label: string;
  x: number;
  y: number;
  rotation?: number;
}

export interface PcbTrace {
  id: string;
  netName: string;
  layer: PcbLayerId;
  widthMm: number;
  cornerStyle?: TraceCornerStyle;
  exposed?: boolean;
  isJumperWire?: boolean;
  jumperRef?: string;
  points: Array<{ x: number; y: number }>;
}

export interface PcbVia {
  id: string;
  x: number;
  y: number;
  drillMm: number;
  outerMm: number;
  netName?: string;
  styleName?: string;
  startLayer?: PcbLayerId;
  endLayer?: PcbLayerId;
  layers?: PcbLayerId[];
  zoneId?: string;
}

export interface PcbZone {
  id: string;
  layer: PcbLayerId;
  netName: string;
  x: number;
  y: number;
  width: number;
  height: number;
  shapeKind?: 'rect' | 'circle' | 'poly';
  points?: Array<{ x: number; y: number }>;
  isCutout?: boolean;
  clearanceMm?: number;
  applyStitches?: boolean;
  stitchPitchMm?: number;
  stitchStyle?: 'square' | 'staggered';
}

export interface PcbCustomPad {
  id: string;
  x: number;
  y: number;
  mountType: 'tht' | 'smd';
  shape: 'rect' | 'round' | 'oblong' | 'chamfer_rect' | 'slot';
  width: number;
  height: number;
  cornerRadiusPct?: number;
  chamferPct?: number;
  drillRadiusMm?: number;
  layer: PcbLayerId;
  label?: string;
  baseKind?: PcbCustomPadPreset['baseKind'];
  addStitches?: boolean;
  stitchCount?: number;
}

export interface PcbGraphicItem {
  id: string;
  scope: 'schematic' | 'pcb';
  schematicPageId?: string;
  kind: 'rect' | 'circle' | 'arc' | 'line' | 'poly' | 'text' | 'dimension';
  layer: PcbLayerId;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cornerRadiusMm?: number;
  points?: Array<{ x: number; y: number }>;
  arcCx?: number;
  arcCy?: number;
  arcRadius?: number;
  arcStartAngle?: number;
  arcEndAngle?: number;
  arcClockwise?: boolean;
  polyArcIndices?: number[];
  isClosed?: boolean;
  isBoardOutline?: boolean;
  strokeWidthMm?: number;
  text?: string;
  rotation?: number;
  application?: 'non_solid' | 'solid';
  graphicType?: 'silkscreen' | 'copper';
  mirrorX?: boolean;
  mirrorY?: boolean;
  fontSizePx?: number;
  fontFamily?: string;
  textFallBack?: boolean;
  textLines?: Array<{
    text: string;
    align: 'left' | 'center' | 'right';
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    fontSizePx?: number;
    fontFamily?: string;
  }>;
}

export interface SchematicPageInfo {
  id: string;
  name: string;
  pageSize: SchematicPageSize;
}

export interface PcbComponentPlacementSnapshot {
  pcbX: number;
  pcbY: number;
  pcbRotation: number;
  pcbLayer: 'top' | 'bottom';
  pcbRefDx?: number;
  pcbRefDy?: number;
  pcbValDx?: number;
  pcbValDy?: number;
  showPcbValue?: boolean;
}

export interface PcbBoardDocument {
  id: string;
  name: string;
  setup: PcbSetupConfig;
  traces: PcbTrace[];
  vias: PcbVia[];
  zones: PcbZone[];
  customPads: PcbCustomPad[];
  graphics: PcbGraphicItem[];
  placements: Record<string, PcbComponentPlacementSnapshot>;
}

export interface PcbProject {
  id: string;
  name: string;
  description: string;
  version?: string;
  company?: string;
  schematicPageSize?: SchematicPageSize;
  activeSchematicPageId?: string;
  schematicPages?: SchematicPageInfo[];
  activePcbBoardId?: string;
  pcbBoards?: PcbBoardDocument[];
  createdAt: number;
  updatedAt: number;
  setup: PcbSetupConfig;
  components: PcbPlacedComponent[];
  wires: PcbWire[];
  powerPorts: PcbPowerPort[];
  traces: PcbTrace[];
  vias: PcbVia[];
  zones: PcbZone[];
  customPads: PcbCustomPad[];
  customPadPresets?: PcbCustomPadPreset[];
  graphics: PcbGraphicItem[];
}
