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
    | 'SOP'
    | 'SOT'
    | 'DIP'
    | 'TSSOP'
    | 'TO';
  mountType: 'SMT' | 'Through-Hole' | 'BGA';
  totalPins: number;
  pinsPerSide?: number;
  bgaRows?: number;
  bgaCols?: number;
  zigzagPattern?: boolean;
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
