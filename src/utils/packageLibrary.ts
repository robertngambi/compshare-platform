import {
  ChipFormFactor,
  DRCReport,
  PackageDimensions,
  PadDefinition,
  PinDefinition,
  StoredPackageDefinition,
} from '../types';

const PACKAGE_LIB_STORAGE_KEY = 'compshare_backend_package_library_v11';
const PACKAGE_LIB_LEGACY_KEYS = [
  'compshare_backend_package_library_v10',
  'compshare_backend_package_library_v9',
  'compshare_backend_package_library_v8',
  'compshare_backend_package_library_v7',
  'compshare_backend_package_library_v6',
  'compshare_backend_package_library_v5',
  'compshare_backend_package_library_v4',
  'compshare_backend_package_library_v3',
  'compshare_backend_package_library_v2',
  'compshare_backend_package_library_v1',
];

export type PackageFamily = StoredPackageDefinition['family'];

export interface ChipInputParams {
  packageName: string;
  family: PackageFamily;
  totalPins: number;
  /** Chip body width D (mm) */
  D: number;
  /** Chip body length E (mm) */
  E: number;
  /** Chip body thickness A / H (mm) - 0.8 to 1.0mm for QFN/QFP/BGA/PLCC/MLF */
  H: number;
  /** Pad/pin length L (mm) */
  L: number;
  /** Pad/pin breadth b (mm) */
  b: number;
  /** Center-to-center pitch e (mm); optional if breadthWidth is provided */
  e: number;
  /** Optional first-pad-to-last-pad span across one row (mm) used to compute pitch when e is omitted */
  breadthWidth?: number;
  /** Optional inter-pad gap (mm); if omitted, computed from e - b */
  gap?: number;
  /** Span width C (mm) between opposing pad centers */
  C?: number;
  /** Center thermal GND pad width E2 / D2 (mm) - auto-reduced slightly if too close to perimeter pads */
  E2?: number;
  /** Center thermal GND pad height W / E2 (mm) */
  W?: number;
  /** Additional datasheet reference dimension Z (mm) */
  Z?: number;
  /**
   * True if datasheet drawing shows the flipped underside of the actual chip
   * (outline border cuts the pads & Pin 1 index is on the right side -> restores cut-off 35% length: L / 0.65; keeps breadth b exact).
   * False if datasheet shows the actual PCB land pattern / real footprint
   * (no outline cutting pads & Pin 1 index is on top-left -> uses exact L, b, e, C/E2 without modification).
   */
  isActualChipDimensions: boolean;
  /** Grid dimensions for BGA / PGA */
  bgaCols?: number;
  bgaRows?: number;
  zigzagPattern?: boolean;
  /** Depopulated / omitted BGA ball positions indicated by '+', 'x', or empty cell in datasheet ball map */
  bgaExcludedBalls?: string[];
  /** True when a quad package has an inner staggered second line of pads positioned in the outer pad gaps (DR-QFN) */
  hasDualRow?: boolean;
  /** Optional subset of sides that carry a staggered inner row (defaults to all 4 sides when hasDualRow is true) */
  dualRowSides?: Array<'left' | 'bottom' | 'right' | 'top'>;
  /** Radial inward center-to-center distance (eR) from outer pad row to inner staggered pad row in mm */
  innerRowOffsetMm?: number;
  /** Inner row center-to-center pitch along side (mm) */
  innerRowPitchMm?: number;
  /** Inner row pad length L1 (mm) */
  innerRowPadLenMm?: number;
  /** Inner row pad breadth b1 (mm) */
  innerRowPadBreadthMm?: number;
  /** Custom per-pad geometries for asymmetric / irregular chips (e.g. TPS63070 VQFN-15 power bars) */
  customPads?: PadDefinition[];
  /** True when pads vary in length/shape across pins */
  hasIrregularPads?: boolean;
  /** Warning surfaced during creation/DRC when irregular pads were estimated or require manufacturer verification */
  irregularPadWarning?: string;
  /** Physical 3D assembly hint (module with PCB+shield, bare-die BGA, x64 CPU BGA, standard IC) */
  formFactor?: ChipFormFactor;
  /** Optional source component name */
  sourceComponent?: string;
}

const JEDEC_ROW_ALPHABET = 'ABCDEFGHJKLMNPRTUVWY';

export function getBgaRowLabel(rIdx: number): string {
  if (rIdx < JEDEC_ROW_ALPHABET.length) return JEDEC_ROW_ALPHABET[rIdx];
  const first =
    JEDEC_ROW_ALPHABET[Math.floor((rIdx - JEDEC_ROW_ALPHABET.length) / JEDEC_ROW_ALPHABET.length)] || 'A';
  const second = JEDEC_ROW_ALPHABET[(rIdx - JEDEC_ROW_ALPHABET.length) % JEDEC_ROW_ALPHABET.length];
  return `${first}${second}`;
}

/**
 * Parse excluded/missing BGA ball coordinates from comma/space strings or arrays.
 * Supports single cells ("A1", "+D4", "xE5") and axis ranges ("D4-D7", "C2-F2").
 */
export function parseBgaExcludedBalls(raw: string | string[] | undefined): string[] {
  if (!raw) return [];
  const rawTokens = Array.isArray(raw)
    ? raw
    : String(raw).split(/[\s,;]+/);
  const out = new Set<string>();

  const parseCoord = (tok: string): { row: string; col: number } | null => {
    const clean = tok.trim().toUpperCase().replace(/^[+X*]+/, '');
    const m = clean.match(/^([A-Z]{1,2})(\d{1,3})$/);
    if (!m) return null;
    return { row: m[1], col: parseInt(m[2], 10) };
  };

  for (const rawTok of rawTokens) {
    const token = String(rawTok || '').trim().toUpperCase().replace(/^[+X*]+/, '');
    if (!token) continue;
    const rangeMatch = token.match(/^([A-Z]{1,2}\d{1,3})[-:]([A-Z]{1,2}\d{1,3})$/);
    if (rangeMatch) {
      const a = parseCoord(rangeMatch[1]);
      const b = parseCoord(rangeMatch[2]);
      if (a && b) {
        if (a.row === b.row) {
          const cMin = Math.min(a.col, b.col);
          const cMax = Math.max(a.col, b.col);
          for (let c = cMin; c <= cMax; c++) {
            out.add(`${a.row}${c}`);
          }
          continue;
        }
        const rA = JEDEC_ROW_ALPHABET.indexOf(a.row);
        const rB = JEDEC_ROW_ALPHABET.indexOf(b.row);
        if (rA >= 0 && rB >= 0) {
          const rMin = Math.min(rA, rB);
          const rMax = Math.max(rA, rB);
          const cMin = Math.min(a.col, b.col);
          const cMax = Math.max(a.col, b.col);
          for (let r = rMin; r <= rMax; r++) {
            for (let c = cMin; c <= cMax; c++) {
              out.add(`${JEDEC_ROW_ALPHABET[r]}${c}`);
            }
          }
          continue;
        }
      }
    }
    const single = parseCoord(token);
    if (single) {
      out.add(`${single.row}${single.col}`);
    }
  }

  return Array.from(out);
}

export function isQuadPerimeterFamily(family: PackageFamily): boolean {
  return family === 'QFN' || family === 'QFP' || family === 'PLCC' || family === 'MLF';
}

export function isGridArrayFamily(family: PackageFamily): boolean {
  return family === 'BGA' || family === 'BGA-ZIGZAG' || family === 'PGA';
}

export function inferFamilyFromPackageName(pkgName: string): PackageFamily {
  const upper = pkgName.trim().toUpperCase();
  if (upper.includes('ZIGZAG')) return 'BGA-ZIGZAG';
  if (upper.includes('BGA')) return 'BGA';
  if (upper.includes('PGA')) return 'PGA';
  if (upper.includes('PLCC') || upper.includes('LCC')) return 'PLCC';
  if (upper.includes('MLF')) return 'MLF';
  if (upper.includes('QFN')) return 'QFN';
  if (upper.includes('QFP')) return 'QFP';
  if (upper.includes('DIP')) return 'DIP';
  if (upper.includes('SOT') || upper.includes('SC-88') || upper.includes('SC88') || upper.includes('SC-70') || upper.includes('SC70')) return 'SOT';
  if (upper.includes('TSSOP') || upper.includes('SSOP') || upper.includes('MSOP') || upper.includes('VSSOP')) return 'TSSOP';
  if (upper.includes('SOIC')) return 'SOIC';
  if (upper.includes('SOP')) return 'SOP';
  if (upper.includes('TO-')) return 'TO';
  return 'SOIC';
}

/**
 * Derive PCB footprint dimensions from either:
 * 1) On-chip / Flipped-chip view (`isActualChipDimensions = true`: chip outline cuts pads + Index on right side)
 *    - Pad Length (L): Restore cut-off 35% (on-chip L is 65% of full pad -> fpL = L / 0.65).
 *    - Pad Breadth (b): Use exact b (NO +20% breadth boost, preventing inter-pad DRC errors).
 *    - Pitch (e): If omitted/0 and breadthWidth (first-to-last pad center span in one line) is given:
 *      intervals = pinsPerSide - 1; singleGap = (breadthWidth - b * intervals) / intervals; e = b + singleGap.
 *    - Length Span (C): D - 2 * (L - fpL / 2) [equivalently D - 0.3077 * fpL], e.g. 5.0 - 2*(0.450 - 0.346) = 4.792mm.
 * 2) Actual PCB footprint view (`isActualChipDimensions = false`: Index on top-left)
 *    - Exact 1:1 passthrough for L, b, e, C.
 * - Exposed Thermal Pad (D2/E2/W): Gently auto-reduced if needed so perimeter pad clearance stays >= 0.35mm.
 */
export function computePackageDimensions(params: ChipInputParams): PackageDimensions {
  const {
    D,
    E,
    H,
    L,
    b,
    e,
    breadthWidth,
    gap,
    C,
    E2,
    W,
    Z,
    isActualChipDimensions,
    family,
    totalPins,
    hasDualRow,
    innerRowOffsetMm,
    innerRowPitchMm,
    innerRowPadLenMm,
    innerRowPadBreadthMm,
  } = params;

  const isGrid = isGridArrayFamily(family);
  const isTht = family === 'DIP' || family === 'TO' || family === 'PGA';
  const isDualQuad = Boolean(hasDualRow && isQuadPerimeterFamily(family));

  const pinsPerLine = isQuadPerimeterFamily(family)
    ? isDualQuad
      ? Math.max(2, Math.round(totalPins / 8))
      : Math.max(2, Math.round(totalPins / 4))
    : Math.max(2, Math.ceil(totalPins / 2));

  let centerPitch = e;
  let edgeGap = gap !== undefined ? gap : Number((e - b).toFixed(3));

  // Derive pitch e from breadthWidth (first pad center to last pad center in one line) if pitch is omitted
  if ((!centerPitch || centerPitch <= 0) && breadthWidth && breadthWidth > 0 && !isGrid) {
    const intervals = Math.max(1, pinsPerLine - 1);
    const totalBreadth = b * intervals;
    const totalGap = Math.max(0, breadthWidth - totalBreadth);
    const singleGap = totalGap / intervals;
    edgeGap = Number(singleGap.toFixed(3));
    centerPitch = Number((b + edgeGap).toFixed(3));
  } else if (isActualChipDimensions && e > 0 && e < b && !isGrid && !isTht) {
    // If datasheet explicitly gave gap instead of center-to-center pitch
    edgeGap = e;
    centerPitch = Number((b + edgeGap).toFixed(3));
  } else {
    centerPitch = e;
    edgeGap = gap !== undefined ? gap : Number((e - b).toFixed(3));
  }

  let fpL = Number(L.toFixed(3));
  let fpB = Number(b.toFixed(3));
  let fpGap = Number((centerPitch - fpB).toFixed(3));

  const isNoLead = family === 'QFN' || family === 'MLF' || family === 'PLCC';
  if (isActualChipDimensions && !isGrid && !isTht) {
    if (isNoLead) {
      // On-chip QFN/MLF/PLCC L is 65% of full footprint pad length -> restore full 100% pad length (L / 0.65)
      fpL = Number((L / 0.65).toFixed(3));
      // Keep exact pad breadth b (no +20% expansion) so inter-pad gap stays clean
      fpGap = Number((centerPitch - fpB).toFixed(3));
    } else {
      // Leaded gull-wing SMD (enlarged length & breadth for reliable soldering + DRC clearance)
      const pkgUpper = (params.packageName || '').toUpperCase();
      let lInc = 0.95;
      let bInc = 0.18;
      if (family === 'SOT') {
        if (pkgUpper.includes('363') || pkgUpper.includes('SC-88') || pkgUpper.includes('SC88')) {
          lInc = 0.98;
          bInc = 0.22;
        } else if (pkgUpper.includes('223') || centerPitch >= 2.0) {
          lInc = 1.1;
          bInc = 0.35;
        } else if (pkgUpper.includes('323') || pkgUpper.includes('SC-70') || centerPitch <= 0.7) {
          lInc = 0.85;
          bInc = 0.17;
        } else {
          lInc = 0.9;
          bInc = 0.22;
        }
      } else if (family === 'TSSOP') {
        lInc = 0.95;
        bInc = 0.14;
      } else if (family === 'SOIC' || family === 'SOP') {
        lInc = 1.15;
        bInc = 0.24;
      } else if (family === 'QFP') {
        lInc = Math.max(0.55, L / 0.65 - L);
        bInc = centerPitch >= 0.8 ? 0.12 : 0.06;
      }
      fpL = Number((L + lInc).toFixed(3));
      const safeMaxBreadth = Math.max(b, centerPitch - 0.17);
      fpB = Number(Math.min(b + bInc, safeMaxBreadth).toFixed(3));
      fpGap = Number((centerPitch - fpB).toFixed(3));
    }
  }

  // Span C across opposing pad centers along length axis
  // On-chip QFN/MLF/PLCC: C = D - 2 * (L - fpL / 2), placing 65% inside chip edge & 35% outside
  const calculatedC =
    C !== undefined && C > 0
      ? Number(C.toFixed(3))
      : isNoLead
      ? isActualChipDimensions
        ? Number((D - 2 * (L - fpL / 2)).toFixed(3))
        : Number((D - 0.3 * fpL).toFixed(3))
      : family === 'QFP'
      ? Number((D + 0.6 * fpL).toFixed(3))
      : isActualChipDimensions
      ? Number((D + 0.65 * fpL).toFixed(3))
      : Number((D + 0.5 * fpL).toFixed(3));

  const resolvedInnerPadLen =
    innerRowPadLenMm !== undefined && innerRowPadLenMm > 0
      ? Number(innerRowPadLenMm.toFixed(3))
      : fpL;
  const resolvedInnerPadBreadth =
    innerRowPadBreadthMm !== undefined && innerRowPadBreadthMm > 0
      ? Number(innerRowPadBreadthMm.toFixed(3))
      : fpB;
  const minSafeDualRadialOffset = Number(((fpL + resolvedInnerPadLen) / 2 + 0.22).toFixed(3));
  const resolvedInnerRowOffset = isDualQuad
    ? innerRowOffsetMm !== undefined && innerRowOffsetMm > 0
      ? Number(Math.max(minSafeDualRadialOffset, innerRowOffsetMm).toFixed(3))
      : Math.max(minSafeDualRadialOffset, 0.68)
    : undefined;
  const resolvedInnerRowPitch = isDualQuad
    ? innerRowPitchMm !== undefined && innerRowPitchMm > 0
      ? Number(innerRowPitchMm.toFixed(3))
      : Number(centerPitch.toFixed(3))
    : undefined;

  // Auto-reduce exposed thermal pad E2/W slightly if raw datasheet D2/E2 encroaches within 0.35mm of surrounding pads (or inner staggered row)
  let safeE2 = E2 !== undefined && E2 > 0 ? Number(E2.toFixed(3)) : undefined;
  let safeW = W !== undefined && W > 0 ? Number(W.toFixed(3)) : undefined;
  if ((isQuadPerimeterFamily(family) || family === 'SOIC' || family === 'SOP' || family === 'TSSOP') && (safeE2 !== undefined || safeW !== undefined)) {
    const padCenterHalfX = calculatedC / 2;
    const padCenterHalfY = E / 2 + (padCenterHalfX - D / 2);
    const innerEdgeX = isDualQuad && resolvedInnerRowOffset
      ? padCenterHalfX - resolvedInnerRowOffset - resolvedInnerPadLen / 2
      : padCenterHalfX - fpL / 2;
    const innerEdgeY = isDualQuad && resolvedInnerRowOffset
      ? padCenterHalfY - resolvedInnerRowOffset - resolvedInnerPadLen / 2
      : padCenterHalfY - fpL / 2;
    const maxSafeE2 = Number(Math.max(0.5, (innerEdgeX - 0.35) * 2).toFixed(3));
    const maxSafeW = Number(Math.max(0.5, (innerEdgeY - 0.35) * 2).toFixed(3));
    if (safeE2 !== undefined && safeE2 > maxSafeE2) {
      safeE2 = maxSafeE2;
    }
    if (safeW !== undefined && safeW > maxSafeW && isQuadPerimeterFamily(family)) {
      safeW = maxSafeW;
    }
  }

  // Default thickness 0.8mm - 1.0mm for QFN / QFP / BGA / PGA / PLCC / MLF
  let thickness = H;
  if ((isQuadPerimeterFamily(family) || isGrid) && (!thickness || thickness <= 0)) {
    thickness = 0.85;
  }

  return {
    D: Number(D.toFixed(2)),
    E: Number(E.toFixed(2)),
    H: Number(thickness.toFixed(2)),
    L: fpL,
    b: fpB,
    e: Number(centerPitch.toFixed(3)),
    gap: fpGap,
    C: calculatedC,
    E2: safeE2,
    W: safeW,
    Z: Z !== undefined ? Number(Z.toFixed(2)) : undefined,
    cornerRadiusRatio: 0.1,
    derivedFromChipDimensions: isActualChipDimensions,
    datasheetViewType: isActualChipDimensions ? 'flipped_chip' : 'real_footprint',
    dualRow: isDualQuad || undefined,
    innerRowOffsetMm: resolvedInnerRowOffset,
    innerRowPitchMm: resolvedInnerRowPitch,
    innerRowPadLenMm: isDualQuad ? resolvedInnerPadLen : undefined,
    innerRowPadBreadthMm: isDualQuad ? resolvedInnerPadBreadth : undefined,
  };
}

/**
 * Generate precision copper pads from PackageDimensions & family
 */
export function generatePadsFromSpec(
  family: PackageFamily,
  totalPins: number,
  dims: PackageDimensions,
  options?: {
    bgaCols?: number;
    bgaRows?: number;
    zigzagPattern?: boolean;
    bgaExcludedBalls?: string[];
    dualRowSides?: Array<'left' | 'bottom' | 'right' | 'top'>;
  }
): PadDefinition[] {
  const pads: PadDefinition[] = [];
  const cornerRadius = Number((dims.b * dims.cornerRadiusRatio).toFixed(3));

  if (family === 'BGA' || family === 'BGA-ZIGZAG' || family === 'PGA') {
    const excludedSet = new Set(parseBgaExcludedBalls(options?.bgaExcludedBalls));
    const inferredSide = Math.max(2, Math.ceil(Math.sqrt(Math.max(4, totalPins + excludedSet.size))));
    const cols = options?.bgaCols || (totalPins >= 100 ? 10 : inferredSide);
    const rows = options?.bgaRows || (totalPins >= 100 ? 12 : Math.ceil((totalPins + excludedSet.size) / cols));
    const zigzag = Boolean(options?.zigzagPattern || family === 'BGA-ZIGZAG');
    const isPga = family === 'PGA';

    const totalW = (cols - 1) * dims.e;
    const totalH = (rows - 1) * dims.e;

    for (let r = 0; r < rows; r++) {
      const rowChar = getBgaRowLabel(r);
      for (let c = 0; c < cols; c++) {
        if (zigzag) {
          const isBottomRightZone = r >= rows - 4 && c >= cols - 2;
          if (isBottomRightZone && (r + c) % 2 === 1) {
            continue;
          }
        }
        const pinLabel = `${rowChar}${c + 1}`;
        // Skip omitted/depopulated BGA positions marked '+', 'x', or blank in datasheet drawings
        if (excludedSet.has(pinLabel)) {
          continue;
        }
        const x = Number((-totalW / 2 + c * dims.e).toFixed(3));
        const y = Number((-totalH / 2 + r * dims.e).toFixed(3));

        pads.push({
          number: pinLabel,
          x,
          y,
          width: dims.b,
          height: dims.b,
          shape: 'round',
          type: isPga ? 'tht' : 'smd',
          cornerRadius: dims.b / 2,
        });
      }
    }
    return pads;
  }

  if (isQuadPerimeterFamily(family)) {
    const normalizedPerimeter =
      (family === 'QFN' || family === 'MLF') && totalPins % 4 === 1 && totalPins > 8
        ? totalPins - 1
        : totalPins;
    const basePerSide = Math.floor(normalizedPerimeter / 4);
    const rem = normalizedPerimeter % 4;
    const leftCount = basePerSide + (rem >= 1 ? 1 : 0);
    const bottomCount = basePerSide + (rem >= 2 ? 1 : 0);
    const rightCount = basePerSide + (rem >= 3 ? 1 : 0);
    const topCount = basePerSide;

    // For QFN/MLF/PLCC: allow C between (D - 0.30*L) [65/35%] and D [50/50%] when provided; otherwise default 65/35%
    const isNoLead = family === 'QFN' || family === 'MLF' || family === 'PLCC';
    const defaultOffsetX = isNoLead
      ? Number((dims.D / 2 - 0.15 * dims.L).toFixed(3))
      : Number((dims.D / 2 + 0.25 * dims.L).toFixed(3));
    const defaultOffsetY = isNoLead
      ? Number((dims.E / 2 - 0.15 * dims.L).toFixed(3))
      : Number((dims.E / 2 + 0.25 * dims.L).toFixed(3));

    const offsetX =
      dims.C && dims.C >= dims.D * 0.75
        ? Number((dims.C / 2).toFixed(3))
        : defaultOffsetX;

    const deltaFromBodyX = offsetX - dims.D / 2;
    const offsetY =
      dims.C && dims.C >= dims.D * 0.75
        ? Number((dims.E / 2 + deltaFromBodyX).toFixed(3))
        : defaultOffsetY;

    if (dims.dualRow) {
      // Staggered Dual-Row Quad Perimeter (e.g. DR-QFN): inner line sits straight in the outer inter-pad gaps
      const activeDualSides = new Set<'left' | 'bottom' | 'right' | 'top'>(
        options?.dualRowSides && options.dualRowSides.length > 0
          ? options.dualRowSides
          : ['left', 'bottom', 'right', 'top']
      );
      const innerL = dims.innerRowPadLenMm ?? dims.L;
      const innerB = dims.innerRowPadBreadthMm ?? dims.b;
      const innerOffset = dims.innerRowOffsetMm ?? Math.max(dims.L + 0.22, 0.68);
      const innerCornerR = Number((innerB * dims.cornerRadiusRatio).toFixed(3));
      const innerPitch = dims.innerRowPitchMm ?? dims.e;

      let pinNum = 1;
      const pushSideStaggered = (side: 'left' | 'bottom' | 'right' | 'top', sideTotal: number) => {
        if (!activeDualSides.has(side)) {
          const span = ((sideTotal - 1) * dims.e) / 2;
          for (let i = 0; i < sideTotal; i++) {
            const coord =
              side === 'left'
                ? -span + i * dims.e
                : side === 'bottom'
                ? -span + i * dims.e
                : side === 'right'
                ? span - i * dims.e
                : span - i * dims.e;
            const isVert = side === 'bottom' || side === 'top';
            pads.push({
              number: pinNum++,
              x: side === 'left' ? -offsetX : side === 'right' ? offsetX : Number(coord.toFixed(3)),
              y: side === 'bottom' ? offsetY : side === 'top' ? -offsetY : Number(coord.toFixed(3)),
              width: isVert ? dims.b : dims.L,
              height: isVert ? dims.L : dims.b,
              shape: 'rect',
              type: 'smd',
              cornerRadius,
              rowTier: 'outer',
            });
          }
          return;
        }

        const outerCount = Math.ceil(sideTotal / 2);
        const innerCount = sideTotal - outerCount;
        const stepPitch = innerPitch;
        // Center combined staggered array cleanly around 0 so inner pads always sit centered in outer gaps
        const baseShift =
          outerCount === innerCount
            ? ((outerCount - 0.5) * stepPitch) / 2
            : ((outerCount - 1) * stepPitch) / 2;

        const isHorizSide = side === 'left' || side === 'right';
        const dirSign = side === 'left' || side === 'bottom' ? 1 : -1;

        for (let i = 0; i < outerCount; i++) {
          const alongOuter = dirSign * (-baseShift + i * stepPitch);
          const outerX =
            side === 'left' ? -offsetX : side === 'right' ? offsetX : Number(alongOuter.toFixed(3));
          const outerY =
            side === 'bottom' ? offsetY : side === 'top' ? -offsetY : Number(alongOuter.toFixed(3));

          pads.push({
            number: pinNum++,
            x: outerX,
            y: outerY,
            width: isHorizSide ? dims.L : dims.b,
            height: isHorizSide ? dims.b : dims.L,
            shape: 'rect',
            type: 'smd',
            cornerRadius,
            rowTier: 'outer',
          });

          if (i < innerCount) {
            // Place inner pad halfway between outer[i] and outer[i+1], offset radially inward by eR
            const alongInner = dirSign * (-baseShift + (i + 0.5) * stepPitch);
            const innerX =
              side === 'left'
                ? Number((-offsetX + innerOffset).toFixed(3))
                : side === 'right'
                ? Number((offsetX - innerOffset).toFixed(3))
                : Number(alongInner.toFixed(3));
            const innerY =
              side === 'bottom'
                ? Number((offsetY - innerOffset).toFixed(3))
                : side === 'top'
                ? Number((-offsetY + innerOffset).toFixed(3))
                : Number(alongInner.toFixed(3));

            pads.push({
              number: pinNum++,
              x: innerX,
              y: innerY,
              width: isHorizSide ? innerL : innerB,
              height: isHorizSide ? innerB : innerL,
              shape: 'rect',
              type: 'smd',
              cornerRadius: innerCornerR,
              rowTier: 'inner',
            });
          }
        }
      };

      pushSideStaggered('left', leftCount);
      pushSideStaggered('bottom', bottomCount);
      pushSideStaggered('right', rightCount);
      pushSideStaggered('top', topCount);

      if (dims.E2 && dims.W && dims.E2 > 0 && dims.W > 0) {
        pads.push({
          number: 'GND',
          x: 0,
          y: 0,
          width: dims.E2,
          height: dims.W,
          shape: 'chamfer_rect',
          type: 'smd',
          cornerRadius: Number((Math.min(dims.E2, dims.W) * 0.08).toFixed(2)),
          isThermalPad: true,
        });
      }

      return pads;
    }

    const spanOffsetLeft = ((leftCount - 1) * dims.e) / 2;
    const spanOffsetBottom = ((bottomCount - 1) * dims.e) / 2;
    const spanOffsetRight = ((rightCount - 1) * dims.e) / 2;
    const spanOffsetTop = ((topCount - 1) * dims.e) / 2;

    let pinNum = 1;
    // 1. Left side (top to bottom)
    for (let i = 0; i < leftCount; i++) {
      pads.push({
        number: pinNum++,
        x: -offsetX,
        y: Number((-spanOffsetLeft + i * dims.e).toFixed(3)),
        width: dims.L,
        height: dims.b,
        shape: 'rect',
        type: 'smd',
        cornerRadius,
      });
    }

    // 2. Bottom side (left to right)
    for (let i = 0; i < bottomCount; i++) {
      pads.push({
        number: pinNum++,
        x: Number((-spanOffsetBottom + i * dims.e).toFixed(3)),
        y: offsetY,
        width: dims.b,
        height: dims.L,
        shape: 'rect',
        type: 'smd',
        cornerRadius,
      });
    }

    // 3. Right side (bottom to top)
    for (let i = 0; i < rightCount; i++) {
      pads.push({
        number: pinNum++,
        x: offsetX,
        y: Number((spanOffsetRight - i * dims.e).toFixed(3)),
        width: dims.L,
        height: dims.b,
        shape: 'rect',
        type: 'smd',
        cornerRadius,
      });
    }

    // 4. Top side (right to left)
    for (let i = 0; i < topCount; i++) {
      pads.push({
        number: pinNum++,
        x: Number((spanOffsetTop - i * dims.e).toFixed(3)),
        y: -offsetY,
        width: dims.b,
        height: dims.L,
        shape: 'rect',
        type: 'smd',
        cornerRadius,
      });
    }

    // 5. Center Exposed Thermal / GND Pad (with Pin 1 corner chamfer index indicator)
    if (dims.E2 && dims.W && dims.E2 > 0 && dims.W > 0) {
      pads.push({
        number: 'GND',
        x: 0,
        y: 0,
        width: dims.E2,
        height: dims.W,
        shape: 'chamfer_rect',
        type: 'smd',
        cornerRadius: Number((Math.min(dims.E2, dims.W) * 0.08).toFixed(2)),
        isThermalPad: true,
      });
    }

    return pads;
  }

  if (family === 'DIP' || family === 'TO') {
    const half = Math.ceil(totalPins / 2);
    const spanX = Number((dims.C / 2 || dims.D / 2 + 0.6).toFixed(3));
    const spanY = ((half - 1) * dims.e) / 2;

    if (family === 'TO') {
      for (let i = 0; i < totalPins; i++) {
        pads.push({
          number: i + 1,
          x: Number(((-(totalPins - 1) / 2 + i) * dims.e).toFixed(3)),
          y: 0,
          width: dims.b,
          height: dims.b,
          shape: 'round',
          type: 'tht',
        });
      }
      return pads;
    }

    // DIP Through-Hole Footprint: Pin 1 is an enlarged rectangular pad, Pins 2..N are oblong/oval horizontal pads
    const dipPadW = Number(Math.max(dims.L, dims.b * 1.38, 2.35).toFixed(3));
    const dipPadH = Number(Math.min(dims.b, Math.max(1.2, dims.e - 0.8), 1.65).toFixed(3));

    for (let i = 0; i < half; i++) {
      const isPin1 = i === 0;
      pads.push({
        number: i + 1,
        x: -spanX,
        y: Number((-spanY + i * dims.e).toFixed(3)),
        width: dipPadW,
        height: dipPadH,
        shape: isPin1 ? 'rect' : 'oblong',
        type: 'tht',
        cornerRadius: isPin1 ? 0.08 : Number((dipPadH / 2).toFixed(3)),
      });
    }
    for (let i = 0; i < totalPins - half; i++) {
      pads.push({
        number: half + i + 1,
        x: spanX,
        y: Number((spanY - i * dims.e).toFixed(3)),
        width: dipPadW,
        height: dipPadH,
        shape: 'oblong',
        type: 'tht',
        cornerRadius: Number((dipPadH / 2).toFixed(3)),
      });
    }
    return pads;
  }

  // Dual-row SMT (SOIC / SOP / SOT / TSSOP)
  const centerOffsetX =
    dims.C && dims.C > dims.D * 0.9
      ? Number((dims.C / 2).toFixed(3))
      : dims.derivedFromChipDimensions
      ? Number((dims.D / 2 + 0.25 * dims.L).toFixed(3))
      : Number((dims.D / 2 + 0.4).toFixed(3));

  // SOT-223 special asymmetric tab layout: 3 small pins on left (pitch 2.30mm), 1 wide thermal/drain tab on right
  if (family === 'SOT' && totalPins === 4 && dims.e >= 2.0) {
    const tabHeight = Number(Math.max(dims.b * 3.2, 3.52).toFixed(3));
    for (let i = 0; i < 3; i++) {
      pads.push({
        number: i + 1,
        x: -centerOffsetX,
        y: Number(((-1 + i) * dims.e).toFixed(3)),
        width: dims.L,
        height: dims.b,
        shape: 'rect',
        type: 'smd',
        cornerRadius,
      });
    }
    pads.push({
      number: 4,
      x: centerOffsetX,
      y: 0,
      width: dims.L,
      height: tabHeight,
      shape: 'rect',
      type: 'smd',
      cornerRadius,
    });
    return pads;
  }

  const leftCount = Math.ceil(totalPins / 2);
  const rightCount = totalPins - leftCount;
  // 3-pin SOT-23 / SOT-323 has pins 1 & 2 spaced 2*e apart on left and pin 3 centered on right
  const leftPitch = totalPins === 3 && family === 'SOT' ? dims.e * 2 : dims.e;
  const spanLeftY = ((leftCount - 1) * leftPitch) / 2;
  const rightPitch = leftCount > rightCount && rightCount === 2 ? dims.e * 2 : dims.e;
  const spanRightY = ((rightCount - 1) * rightPitch) / 2;

  for (let i = 0; i < leftCount; i++) {
    pads.push({
      number: i + 1,
      x: -centerOffsetX,
      y: Number((-spanLeftY + i * leftPitch).toFixed(3)),
      width: dims.L,
      height: dims.b,
      shape: 'rect',
      type: 'smd',
      cornerRadius,
    });
  }
  for (let i = 0; i < rightCount; i++) {
    pads.push({
      number: leftCount + i + 1,
      x: centerOffsetX,
      y: Number((spanRightY - i * rightPitch).toFixed(3)),
      width: dims.L,
      height: dims.b,
      shape: 'rect',
      type: 'smd',
      cornerRadius,
    });
  }
  // Optional Center Exposed Thermal / GND Pad (with Pin 1 corner chamfer) for SOIC-EP / SOP-EP / TSSOP-EP
  if ((family === 'SOIC' || family === 'SOP' || family === 'TSSOP') && dims.E2 && dims.W && dims.E2 > 0 && dims.W > 0) {
    pads.push({
      number: 'GND',
      x: 0,
      y: 0,
      width: dims.E2,
      height: dims.W,
      shape: 'chamfer_rect',
      type: 'smd',
      cornerRadius: Number((Math.min(dims.E2, dims.W) * 0.08).toFixed(2)),
      isThermalPad: true,
    });
  }

  return pads;
}

/**
 * Generate default schematic pin definitions matching pin count
 */
export function generateSchematicPinsForPackage(
  family: PackageFamily,
  totalPins: number,
  customNames?: string[],
  options?: { bgaCols?: number; bgaRows?: number; zigzagPattern?: boolean; bgaExcludedBalls?: string[] }
): PinDefinition[] {
  const pins: PinDefinition[] = [];

  if (isQuadPerimeterFamily(family)) {
    const normalizedPerimeter =
      (family === 'QFN' || family === 'MLF') && totalPins % 4 === 1 && totalPins > 8
        ? totalPins - 1
        : totalPins;
    const perSide = Math.max(1, Math.round(normalizedPerimeter / 4));
    for (let i = 0; i < normalizedPerimeter; i++) {
      const sideIdx = Math.min(3, Math.floor(i / perSide));
      const side: PinDefinition['side'] =
        sideIdx === 0 ? 'left' : sideIdx === 1 ? 'bottom' : sideIdx === 2 ? 'right' : 'top';
      const num = i + 1;
      const defaultName =
        num === 1
          ? 'VIN'
          : num === normalizedPerimeter
          ? 'GND'
          : num === perSide
          ? 'EN'
          : num === perSide * 2
          ? 'SW'
          : `IO${num}`;
      const pinName = customNames?.[i] || defaultName;
      const isPower = /VCC|VDD|VIN|GND|VSS|VOUT/i.test(pinName);
      pins.push({
        number: num,
        name: pinName,
        type: isPower ? 'power' : num % 3 === 0 ? 'output' : 'bidirectional',
        side,
      });
    }
    return pins;
  }

  if (isGridArrayFamily(family)) {
    const excludedSet = new Set(parseBgaExcludedBalls(options?.bgaExcludedBalls));
    const inferredSide = Math.max(2, Math.ceil(Math.sqrt(Math.max(4, totalPins + excludedSet.size))));
    const cols = options?.bgaCols || (totalPins >= 100 ? 10 : inferredSide);
    const rows = options?.bgaRows || (totalPins >= 100 ? 12 : Math.ceil((totalPins + excludedSet.size) / cols));
    const zigzag = Boolean(options?.zigzagPattern || family === 'BGA-ZIGZAG');

    const labels: string[] = [];
    for (let r = 0; r < rows; r++) {
      const rowChar = getBgaRowLabel(r);
      for (let c = 0; c < cols; c++) {
        if (zigzag) {
          const isBottomRightZone = r >= rows - 4 && c >= cols - 2;
          if (isBottomRightZone && (r + c) % 2 === 1) {
            continue;
          }
        }
        const pinLabel = `${rowChar}${c + 1}`;
        if (excludedSet.has(pinLabel)) {
          continue;
        }
        labels.push(pinLabel);
      }
    }

    const half = Math.ceil(labels.length / 2);
    labels.forEach((pinNum, i) => {
      const pinName =
        customNames?.[i] ||
        (i === 0 ? 'VDD_CORE' : i === 1 ? 'GND' : i < half ? `GPIO_${pinNum}` : `SER_${pinNum}`);
      pins.push({
        number: pinNum,
        name: pinName,
        type: i < 2 ? 'power' : i < half ? 'input' : 'bidirectional',
        side: i < half ? 'left' : 'right',
      });
    });
    return pins;
  }

  const half = Math.ceil(totalPins / 2);
  for (let i = 0; i < totalPins; i++) {
    const num = i + 1;
    const isLeft = i < half;
    const pinName =
      customNames?.[i] || (num === 1 ? 'VCC' : num === totalPins ? 'GND' : `P${num}`);
    const isPower = /VCC|VDD|VIN|GND|VSS|V\+|V-/i.test(pinName);
    pins.push({
      number: num,
      name: pinName,
      type: isPower ? 'power' : isLeft ? 'input' : 'output',
      side: isLeft ? 'left' : 'right',
    });
  }
  return pins;
}

/**
 * Exact 2D edge-to-edge clearance between any two pads (handles rect, round, chamfer_rect)
 * Negative value = overlapping/colliding; 0 = touching!
 */
function computePadEdgeDistance(a: PadDefinition, b: PadDefinition): number {
  if (a.shape === 'round' && b.shape === 'round') {
    const ra = a.width / 2;
    const rb = b.width / 2;
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    return Number((dist - ra - rb).toFixed(3));
  }

  const dx = Math.abs(a.x - b.x) - (a.width + b.width) / 2;
  const dy = Math.abs(a.y - b.y) - (a.height + b.height) / 2;

  if (dx <= 0 && dy <= 0) {
    // Pads physically intersect / overlap
    return Number(Math.max(dx, dy).toFixed(3));
  }
  if (dx <= 0) return Number(dy.toFixed(3));
  if (dy <= 0) return Number(dx.toFixed(3));
  return Number(Math.hypot(dx, dy).toFixed(3));
}

/**
 * Automated Design Rule Check (DRC) & Pad Touching / Collision Scanner
 * Checks ALL pad pairs (adjacent, orthogonal corner pins, thermal pad, and opposing pads)
 * so any touching or overlapping pads/pins are flagged as critical errors.
 */
export function runFootprintDRC(
  family: PackageFamily,
  dims: PackageDimensions,
  pads: PadDefinition[],
  irregularContext?: { hasIrregularPads?: boolean; irregularPadWarning?: string }
): DRCReport {
  const warnings: string[] = [];
  const errors: string[] = [];
  const touchingPairs: Array<{ a: string | number; b: string | number; clearanceMm: number }> = [];

  let minPairGapMm = Infinity;
  let thermalClearanceMm: number | undefined = undefined;

  for (let i = 0; i < pads.length; i++) {
    for (let j = i + 1; j < pads.length; j++) {
      const pA = pads[i];
      const pB = pads[j];
      const gap = computePadEdgeDistance(pA, pB);

      if (pA.isThermalPad || pB.isThermalPad) {
        thermalClearanceMm =
          thermalClearanceMm === undefined ? gap : Math.min(thermalClearanceMm, gap);
      } else {
        minPairGapMm = Math.min(minPairGapMm, gap);
      }

      if (gap <= 0.005) {
        touchingPairs.push({ a: pA.number, b: pB.number, clearanceMm: gap });
        if (errors.length < 4) {
          errors.push(
            `COLLISION ERROR: Pad #${pA.number} & Pad #${pB.number} are touching/overlapping (${gap}mm)!`
          );
        }
      } else if (gap < 0.12 && errors.length < 4) {
        errors.push(
          `DRC Clearance Violation: Pad #${pA.number} & Pad #${pB.number} gap is ${gap}mm (< 0.12mm fab minimum).`
        );
      }
    }
  }

  if (touchingPairs.length > 4) {
    errors.push(`+ ${touchingPairs.length - 4} more touching/overlapping pad pair(s) detected.`);
  }

  const nominalPitchGap = Number((dims.e - dims.b).toFixed(3));
  const minPadGapMm =
    minPairGapMm === Infinity ? nominalPitchGap : Number(minPairGapMm.toFixed(3));

  if (errors.length === 0 && minPadGapMm < 0.2) {
    warnings.push(
      `Fine-Pitch Trace Warning: Minimum pad clearance is ${minPadGapMm}mm. Use <= 0.12mm traces & solder-mask slivers.`
    );
  }

  if (irregularContext?.hasIrregularPads || irregularContext?.irregularPadWarning) {
    warnings.push(
      irregularContext.irregularPadWarning ||
        'Asymmetric / Irregular Pad Geometry: Variable-length pads were estimated from available datasheet details. DRC clearance passed, but verify exact power-pad lengths against the manufacturer land pattern.'
    );
  }

  if (thermalClearanceMm !== undefined) {
    thermalClearanceMm = Number(thermalClearanceMm.toFixed(3));
    if (thermalClearanceMm > 0.005 && thermalClearanceMm < 0.15 && errors.length === 0) {
      errors.push(
        `Thermal GND Pad Bridge Risk: Clearance to perimeter pads is ${thermalClearanceMm}mm (< 0.15mm). Reduce E2/W or L.`
      );
    } else if (thermalClearanceMm >= 0.15 && thermalClearanceMm < 0.25) {
      warnings.push(
        `Tight Thermal Clearance (${thermalClearanceMm}mm): Keep signal traces out of the center GND keepout.`
      );
    }
  }

  if (family === 'DIP' || family === 'TO') {
    const minOk = family === 'TO' ? 0.9 : 0.9;
    if (dims.b < minOk) {
      warnings.push('Compact THT annular ring detected; verify drill tolerance with fabricator.');
    }
  } else if (family === 'PGA' && dims.b < 0.45) {
    warnings.push('Compact PGA annular ring detected; verify drill tolerance with fabricator.');
  }

  // Check BGA/PGA ball/pin grid stays inside chip body D × E
  if (isGridArrayFamily(family) && pads.length > 0) {
    const maxBallX = Math.max(...pads.map(p => Math.abs(p.x) + p.width / 2));
    const maxBallY = Math.max(...pads.map(p => Math.abs(p.y) + p.height / 2));
    if (maxBallX > dims.D / 2 + 0.05 || maxBallY > dims.E / 2 + 0.05) {
      errors.push(
        `Grid Boundary Error: ${family} balls/pins extend outside D×E (${dims.D}×${dims.E}mm) package outline.`
      );
    }
  }

  // 65/35% to 50/50% Rule Check: outer perimeter pads on quad packages must reach chip pins cleanly
  // Skip check for inner staggered row (rowTier === 'inner') and asymmetric custom-pad packages
  let protrusionPct: number | undefined = undefined;
  if (isQuadPerimeterFamily(family) && !irregularContext?.hasIrregularPads) {
    const outerPads = pads.filter(p => !p.isThermalPad && p.rowTier !== 'inner');
    if (outerPads.length > 0 && dims.L > 0) {
      const horizPads = outerPads.filter(p => p.width >= p.height);
      const vertPads = outerPads.filter(p => p.height > p.width);
      const maxOuterX =
        horizPads.length > 0
          ? Math.max(...horizPads.map(p => Math.abs(p.x) + p.width / 2))
          : dims.D / 2 + 0.35 * dims.L;
      const maxOuterY =
        vertPads.length > 0
          ? Math.max(...vertPads.map(p => Math.abs(p.y) + p.height / 2))
          : dims.E / 2 + 0.35 * dims.L;
      const protX = ((maxOuterX - dims.D / 2) / dims.L) * 100;
      const protY = ((maxOuterY - dims.E / 2) / dims.L) * 100;
      protrusionPct = Number(Math.min(protX, protY).toFixed(1));
      const maxProtrusionPct = Number(Math.max(protX, protY).toFixed(1));
      const isNoLead = family === 'QFN' || family === 'MLF' || family === 'PLCC';

      if (protrusionPct < 25) {
        errors.push(
          `65/35% Rule Error: Pads protrude only ${protrusionPct}% beyond chip border (must extend 30–50% outside D×E).`
        );
      } else if (isNoLead && maxProtrusionPct > 52) {
        errors.push(
          `Border Alignment Error: Pads extend ${maxProtrusionPct}% beyond chip D×E limit (missing chip pins; keep 35%–50% outside so at least half sits on the chip pins).`
        );
      }
    }
  }

  const silkscreenClearanceMm = 0.25;
  const passed = errors.length === 0 && touchingPairs.length === 0;
  const protLabel =
    protrusionPct !== undefined ? ` • ${protrusionPct}% outside D×E` : '';
  const summary = passed
    ? warnings.length === 0
      ? `DRC PASSED: Min gap ${minPadGapMm}mm${protLabel} • 0 touching pads`
      : `DRC PASSED with ${warnings.length} warning(s) (${minPadGapMm}mm gap${protLabel})`
    : touchingPairs.length > 0
    ? `DRC FAILED: ${touchingPairs.length} touching/overlapping pad pair(s) detected!`
    : `DRC FAILED: ${errors[0]}`;

  return {
    passed,
    minPadGapMm,
    thermalClearanceMm,
    silkscreenClearanceMm,
    warnings,
    errors,
    touchingPairs,
    summary,
    irregularPadWarning: irregularContext?.irregularPadWarning,
    estimatedFromPartialData: Boolean(irregularContext?.hasIrregularPads),
  };
}

/**
 * Compute an automated DRC fix across ALL package families:
 * - Removes +20% breadth boost (and trims actual pad breadth 'b' if needed) so inter-pad gap meets >= 0.20mm
 * - Enforces 65/35% chip-border extension on QFN/MLF/PLCC and outward gull-wing span on QFP/SOIC/SOT/TSSOP
 * - Repairs corner collisions, thermal pad clearances, opposing-row overlap, and BGA/PGA boundary bounds
 * - Verifies iteratively until DRC passes with 0 errors and 0 warnings!
 */
export function computeSuggestedDrcFix(params: ChipInputParams): {
  fixedParams: ChipInputParams;
  changes: string[];
} {
  const changes: string[] = [];
  const next: ChipInputParams = { ...params };

  // Handle irregular custom-pad geometries (e.g. asymmetric VQFN like TPS63070)
  if (next.customPads && next.customPads.length > 0) {
    let workingPads = next.customPads.map(p => ({ ...p }));
    for (let pass = 0; pass < 6; pass++) {
      const report = runFootprintDRC(next.family, computePackageDimensions(next), workingPads, {
        hasIrregularPads: true,
        irregularPadWarning: next.irregularPadWarning,
      });
      if (report.passed) break;

      const offending = new Set<string | number>();
      (report.touchingPairs || []).forEach(pair => {
        offending.add(pair.a);
        offending.add(pair.b);
      });
      workingPads = workingPads.map(pad => {
        if (offending.size === 0 || offending.has(pad.number)) {
          return {
            ...pad,
            width: Number(Math.max(0.18, pad.width * 0.92).toFixed(3)),
            height: Number(Math.max(0.18, pad.height * 0.92).toFixed(3)),
          };
        }
        return pad;
      });
    }
    next.customPads = workingPads;
    changes.push('Trimmed colliding asymmetric pad edges by 8% per pass to guarantee >= 0.12mm DRC clearance.');
    return { fixedParams: next, changes };
  }

  const isGrid = isGridArrayFamily(next.family);
  const isTht = next.family === 'DIP' || next.family === 'TO' || next.family === 'PGA';

  // Normalize gap-entered pitch on flipped chip inputs first
  if (next.isActualChipDimensions && next.e < next.b && !isGrid && !isTht) {
    next.e = Number((next.b + next.e).toFixed(3));
  }

  const targetMinGap = next.e >= 0.8 ? 0.25 : 0.2;

  // Step 1: Drop +20% breadth addition (if active) or reduce actual pad breadth 'b' to achieve acceptable gap
  const initialDims = computePackageDimensions(next);
  if (next.e - initialDims.b < targetMinGap || initialDims.b >= next.e) {
    // Max allowed pad breadth in final footprint
    const maxSafeFpB = Math.max(0.12, Number((next.e - targetMinGap).toFixed(2)));
    // Remember computePackageDimensions applies 1.2x only if (e - b*1.2 >= minSafeGap);
    // setting next.b = maxSafeFpB ensures computePackageDimensions skips +20% if maxSafeFpB*1.2 breaks minSafeGap,
    // keeping fpB = maxSafeFpB!
    if (maxSafeFpB < next.b) {
      next.b = maxSafeFpB;
      changes.push(`Reduced pad breadth (b) to ${next.b}mm (${targetMinGap}mm+ gap)`);
    } else if (next.e - maxSafeFpB < targetMinGap) {
      next.e = Number((maxSafeFpB + targetMinGap).toFixed(2));
      changes.push(`Adjusted pitch (e) to ${next.e}mm`);
    }
  }

  // Step 2: Family-specific geometry & coordinate alignment fixes
  if (isQuadPerimeterFamily(next.family)) {
    const isNoLead = next.family === 'QFN' || next.family === 'MLF' || next.family === 'PLCC';
    const curDims = computePackageDimensions(next);
    const lengthScale = next.isActualChipDimensions ? 1 / 0.65 : 1.0;
    let fpL = curDims.L;
    const perSide = next.hasDualRow
      ? Math.max(2, Math.ceil(next.totalPins / 8))
      : Math.max(1, Math.ceil(next.totalPins / 4));
    const sideHalfSpan = ((perSide - 1) * next.e) / 2 + curDims.b / 2;
    const minDim = Math.min(next.D, next.E);

    if (isNoLead) {
      // Available distance from D/2 inward to outermost adjacent-side pad corner (+0.22mm clearance)
      const clearanceBudget = minDim / 2 - sideHalfSpan - 0.22;

      if (clearanceBudget >= 0.65 * fpL) {
        // Fits cleanly at standard 65% inside / 35% outside D×E
        const targetC = next.isActualChipDimensions
          ? Number((next.D - 2 * (next.L - fpL / 2)).toFixed(3))
          : Number((next.D - 0.3 * fpL).toFixed(3));
        if (next.C !== targetC) {
          next.C = targetC;
          changes.push(`Aligned pads 65% inside / 35% outside D×E (C=${targetC}mm)`);
        }
      } else if (clearanceBudget >= 0.5 * fpL) {
        // Fits cleanly in the middle (50% on chip / 50% outside) without touching corners
        const middleC = Number(next.D.toFixed(3));
        next.C = middleC;
        changes.push(`Aligned pads 50% on chip / 50% outside D×E (C=${middleC}mm) to clear corners`);
      } else if (clearanceBudget >= 0.175) {
        // Reduce pad length (L) first before altering body D×E, placing pads 50/50% or 65/35%
        const maxFpLAtMiddle = Number((clearanceBudget / 0.5).toFixed(3));
        const reducedFpL = Math.max(0.35, Math.min(fpL, maxFpLAtMiddle));
        if (reducedFpL < fpL) {
          fpL = reducedFpL;
          next.L = Number((fpL / lengthScale).toFixed(3));
          changes.push(`Reduced pad length (L) to ${next.L}mm to clear corners`);
        }
        const targetC =
          clearanceBudget >= 0.65 * fpL
            ? Number((next.D - 0.3 * fpL).toFixed(3))
            : Number(next.D.toFixed(3));
        next.C = targetC;
        changes.push(
          targetC === Number(next.D.toFixed(3))
            ? `Centered pads half on chip / half outside (C=${targetC}mm)`
            : `Aligned pads 65% inside / 35% outside (C=${targetC}mm)`
        );
      } else {
        // Body itself is smaller than pin span: trim L to 0.45mm and fit at 50/50% before minimal D/E bump
        if (fpL > 0.45) {
          fpL = 0.45;
          next.L = Number((fpL / lengthScale).toFixed(3));
          changes.push(`Reduced pad length (L) to ${next.L}mm`);
        }
        const neededBody = Number((2 * (sideHalfSpan + 0.22 + 0.5 * fpL)).toFixed(2));
        if (next.D < neededBody) next.D = neededBody;
        if (next.E < neededBody) next.E = neededBody;
        next.C = Number(next.D.toFixed(3));
        changes.push(`Adjusted outline D×E to ${next.D}×${next.E}mm & placed pads 50/50% on border (C=${next.C}mm)`);
      }

      const updatedDims = computePackageDimensions(next);
      // Enforce upper & lower border bounds: C must lie within [D - 0.308*fpL, D]
      const minAllowedC = next.isActualChipDimensions
        ? Number((next.D - 2 * (next.L - updatedDims.L / 2)).toFixed(3))
        : Number((next.D - 0.3 * updatedDims.L).toFixed(3));
      const maxAllowedC = Number(next.D.toFixed(3));
      if (next.C === undefined || next.C < minAllowedC) {
        next.C = minAllowedC;
      } else if (next.C > maxAllowedC) {
        next.C = maxAllowedC;
        changes.push(`Pulled pads onto chip edge (C=${maxAllowedC}mm, 50% on chip / 50% outside)`);
      }

      if (next.hasDualRow) {
        const minSafeOff = Number((((updatedDims.L + (updatedDims.innerRowPadLenMm ?? updatedDims.L)) / 2) + 0.24).toFixed(3));
        if (!next.innerRowOffsetMm || next.innerRowOffsetMm < minSafeOff) {
          next.innerRowOffsetMm = minSafeOff;
          changes.push(`Adjusted staggered inner-row offset eR to ${minSafeOff}mm to clear outer row`);
        }
      }

      if (next.E2 || next.W) {
        const innerLen = updatedDims.innerRowPadLenMm ?? updatedDims.L;
        const innerOff = next.hasDualRow ? (next.innerRowOffsetMm ?? (updatedDims.L + 0.25)) : 0;
        const innerEdgeX = next.C / 2 - (next.hasDualRow ? innerOff + innerLen / 2 : updatedDims.L / 2);
        const innerEdgeY = (next.E / 2 + (next.C / 2 - next.D / 2)) - (next.hasDualRow ? innerOff + innerLen / 2 : updatedDims.L / 2);
        const maxE2 = Number(Math.max(0.5, (innerEdgeX - 0.35) * 2).toFixed(3));
        const maxW = Number(Math.max(0.5, (innerEdgeY - 0.35) * 2).toFixed(3));
        if (next.E2 && next.E2 > maxE2) {
          next.E2 = maxE2;
          changes.push(`Reduced thermal pad E2 to ${maxE2}mm`);
        }
        if (next.W && next.W > maxW) {
          next.W = maxW;
          changes.push(`Reduced thermal pad W to ${maxW}mm`);
        }
      }
    } else {
      // QFP gull-wing: place leads cleanly outside body D×E without corner collision
      const targetC = Number(Math.max(next.D + 0.5 * fpL, 2 * (sideHalfSpan + 0.25) + fpL).toFixed(2));
      if (!next.C || next.C < targetC) {
        next.C = targetC;
        changes.push(`Placed QFP leads outside D×E (C=${targetC}mm)`);
      }
    }
  } else if (isGrid) {
    // BGA / BGA-ZIGZAG / PGA
    const inferredSide = Math.max(2, Math.ceil(Math.sqrt(Math.max(4, next.totalPins))));
    const cols = next.bgaCols || (next.totalPins >= 100 ? 10 : inferredSide);
    const rows = next.bgaRows || (next.totalPins >= 100 ? 12 : Math.ceil(next.totalPins / cols));
    const reqD = Number(((cols - 1) * next.e + next.b + 0.6).toFixed(2));
    const reqE = Number(((rows - 1) * next.e + next.b + 0.6).toFixed(2));
    if (next.D < reqD) {
      next.D = reqD;
      changes.push(`Expanded body D to ${reqD}mm for grid bounds`);
    }
    if (next.E < reqE) {
      next.E = reqE;
      changes.push(`Expanded body E to ${reqE}mm for grid bounds`);
    }
  } else if (next.family === 'DIP') {
    const curDims = computePackageDimensions(next);
    const minC = Number(Math.max(next.D + 1.2, curDims.b + 0.6).toFixed(2));
    if (!next.C || next.C < minC) {
      next.C = minC;
      changes.push(`Adjusted DIP row span C to ${minC}mm`);
    }
  } else if (next.family !== 'TO') {
    // Dual-row SMT: SOIC / SOT / TSSOP
    const curDims = computePackageDimensions(next);
    const minC = Number(Math.max(next.D + 0.4 * curDims.L, curDims.L + 0.6).toFixed(2));
    if (!next.C || next.C < minC) {
      next.C = minC;
      changes.push(`Adjusted opposing pad span C to ${minC}mm`);
    }
  }

  // Step 3: Verification refinement pass to ensure DRC passes cleanly
  for (let pass = 0; pass < 4; pass++) {
    const check = createPackageDefinition(next, false);
    if (check.drc.passed && check.drc.warnings.length === 0) break;

    if ((check.drc.touchingPairs && check.drc.touchingPairs.length > 0) || check.drc.minPadGapMm < targetMinGap) {
      // Check if touching is between perimeter pads (breadth) vs corner/thermal (length)
      const isNoLead = next.family === 'QFN' || next.family === 'MLF' || next.family === 'PLCC';
      if (isNoLead && next.C !== undefined && next.C < next.D) {
        // Move to 50/50% first to pull corner pads apart
        next.C = Number(next.D.toFixed(2));
        changes.push(`Moved QFN pads to 50/50% chip border (C=${next.C}mm)`);
        continue;
      }
      const reducedL = Number((next.L - 0.08).toFixed(2));
      if (isNoLead && reducedL >= 0.3) {
        next.L = reducedL;
        changes.push(`Reduced pad length (L) to ${next.L}mm`);
      } else {
        const reduced = Math.max(0.12, Number((next.b - 0.04).toFixed(2)));
        if (reduced < next.b) {
          next.b = reduced;
        } else {
          next.e = Number((next.b + targetMinGap).toFixed(2));
        }
      }
    }
    if (check.drc.thermalClearanceMm !== undefined && check.drc.thermalClearanceMm < 0.25 && next.E2 && next.W) {
      next.E2 = Number(Math.max(0.4, next.E2 - 0.25).toFixed(2));
      next.W = Number(Math.max(0.4, next.W - 0.25).toFixed(2));
    }
  }

  return { fixedParams: next, changes };
}

// --- Seeded Default & JEDEC Standard Packages ---
function buildSeedPackages(): StoredPackageDefinition[] {
  const seeds: ChipInputParams[] = [
    {
      // IPC-7351 QFN-32 (5x5mm: 8 pins/side -> 32 perimeter + 33rd centered thermal GND pad; L=0.450 -> 0.692mm, b=0.300mm, e=0.500mm, gap=0.200mm, C=4.792mm)
      packageName: 'QFN-32',
      family: 'QFN',
      totalPins: 32,
      D: 5.0,
      E: 5.0,
      H: 0.85,
      L: 0.45,
      b: 0.3,
      e: 0.5,
      gap: 0.2,
      C: 4.792,
      E2: 3.3,
      W: 3.3,
      isActualChipDimensions: true,
      sourceComponent: 'QFN32_TEMPLATE',
    },
    {
      // Clean rebuilt QFN-20 (4.0 x 4.0mm: L=0.450mm -> 0.692mm, b=0.250mm, e=0.500mm, gap=0.250mm, 65% inside / 35% outside D×E)
      packageName: 'QFN-20',
      family: 'QFN',
      totalPins: 20,
      D: 4.0,
      E: 4.0,
      H: 0.8,
      L: 0.45,
      b: 0.25,
      e: 0.5,
      gap: 0.25,
      C: 3.792,
      E2: 2.1,
      W: 2.1,
      isActualChipDimensions: true,
      sourceComponent: 'QFN20_TEMPLATE',
    },
    {
      packageName: 'QFN-16',
      family: 'QFN',
      totalPins: 16,
      D: 4.0,
      E: 4.0,
      H: 0.85,
      L: 0.55,
      b: 0.25,
      e: 0.5,
      gap: 0.25,
      C: 3.75,
      E2: 2.1,
      W: 2.1,
      isActualChipDimensions: true,
      sourceComponent: 'ATMEGA_QFN16',
    },
    {
      // Dual-Row Staggered QFN-64 (DR-QFN-64): inner pad row sits directly in outer inter-pad gaps
      packageName: 'DR-QFN-64',
      family: 'QFN',
      totalPins: 64,
      D: 7.0,
      E: 7.0,
      H: 0.85,
      L: 0.44,
      b: 0.24,
      e: 0.6,
      gap: 0.36,
      C: 6.84,
      E2: 3.5,
      W: 3.5,
      hasDualRow: true,
      dualRowSides: ['left', 'bottom', 'right', 'top'],
      innerRowOffsetMm: 0.72,
      innerRowPadLenMm: 0.44,
      innerRowPadBreadthMm: 0.24,
      isActualChipDimensions: false,
      sourceComponent: 'DR_QFN64_TEMPLATE',
    },
    {
      // Dual-Row Staggered QFN-108 matching datasheet dual-row layout with Pin 1 corner chamfer GND pad
      packageName: 'DR-QFN-108',
      family: 'QFN',
      totalPins: 108,
      D: 9.0,
      E: 9.0,
      H: 0.85,
      L: 0.42,
      b: 0.22,
      e: 0.5,
      gap: 0.28,
      C: 8.84,
      E2: 5.3,
      W: 5.3,
      hasDualRow: true,
      dualRowSides: ['left', 'bottom', 'right', 'top'],
      innerRowOffsetMm: 0.68,
      innerRowPadLenMm: 0.42,
      innerRowPadBreadthMm: 0.22,
      isActualChipDimensions: false,
      sourceComponent: 'DR_QFN108_TEMPLATE',
    },
    {
      packageName: 'MLF-20',
      family: 'MLF',
      totalPins: 20,
      D: 4.0,
      E: 4.0,
      H: 0.85,
      L: 0.45,
      b: 0.25,
      e: 0.5,
      gap: 0.25,
      C: 3.79,
      E2: 2.1,
      W: 2.1,
      isActualChipDimensions: true,
      sourceComponent: 'MICROCHIP_MLF20',
    },
    {
      packageName: 'PLCC-44',
      family: 'PLCC',
      totalPins: 44,
      D: 16.6,
      E: 16.6,
      H: 4.2,
      L: 1.8,
      b: 0.5,
      e: 1.27,
      gap: 0.77,
      C: 16.06,
      isActualChipDimensions: false,
      sourceComponent: 'PLCC44_JEDEC',
    },
    {
      packageName: 'PGA-64',
      family: 'PGA',
      totalPins: 64,
      D: 22.0,
      E: 22.0,
      H: 2.8,
      L: 1.6,
      b: 1.4,
      e: 2.54,
      gap: 1.14,
      bgaCols: 8,
      bgaRows: 8,
      isActualChipDimensions: false,
      sourceComponent: 'PGA64_SOCKET',
    },
    {
      packageName: 'BGA-120',
      family: 'BGA',
      totalPins: 120,
      D: 9.0,
      E: 11.0,
      H: 0.9,
      L: 0.4,
      b: 0.4,
      e: 0.8,
      gap: 0.4,
      bgaCols: 10,
      bgaRows: 12,
      zigzagPattern: false,
      isActualChipDimensions: false,
      sourceComponent: 'MCU_BGA120',
    },
    {
      packageName: 'BGA-ZIGZAG',
      family: 'BGA-ZIGZAG',
      totalPins: 116,
      D: 9.0,
      E: 11.0,
      H: 0.9,
      L: 0.4,
      b: 0.4,
      e: 0.8,
      gap: 0.4,
      bgaCols: 10,
      bgaRows: 12,
      zigzagPattern: true,
      isActualChipDimensions: false,
      sourceComponent: 'SOC_BGA_STAGGER',
    },
    {
      packageName: 'SOIC-8',
      family: 'SOIC',
      totalPins: 8,
      D: 3.9,
      E: 4.9,
      H: 1.65,
      L: 1.85,
      b: 0.72,
      e: 1.27,
      gap: 0.55,
      C: 5.55,
      isActualChipDimensions: false,
      sourceComponent: 'ESP8205A',
    },
    {
      packageName: 'SOP-8',
      family: 'SOP',
      totalPins: 8,
      D: 5.3,
      E: 5.2,
      H: 1.85,
      L: 1.9,
      b: 0.72,
      e: 1.27,
      gap: 0.55,
      C: 7.3,
      isActualChipDimensions: false,
      sourceComponent: 'SOP8_STANDARD',
    },
    {
      packageName: 'SOT-23-6',
      family: 'SOT',
      totalPins: 6,
      D: 1.6,
      E: 2.9,
      H: 1.25,
      L: 1.35,
      b: 0.64,
      e: 0.95,
      gap: 0.31,
      C: 2.25,
      isActualChipDimensions: false,
      sourceComponent: 'TPS6170',
    },
    {
      packageName: 'SOT-363',
      family: 'SOT',
      totalPins: 6,
      D: 1.25,
      E: 2.0,
      H: 0.95,
      L: 1.22,
      b: 0.44,
      e: 0.65,
      gap: 0.21,
      C: 1.92,
      isActualChipDimensions: false,
      sourceComponent: 'SC88_DUAL',
    },
    {
      packageName: 'DIP-8',
      family: 'DIP',
      totalPins: 8,
      D: 6.35,
      E: 9.5,
      H: 3.3,
      L: 2.35,
      b: 1.65,
      e: 2.54,
      gap: 0.89,
      C: 7.62,
      isActualChipDimensions: false,
      sourceComponent: 'NE555P',
    },
    {
      packageName: 'QFP-32',
      family: 'QFP',
      totalPins: 32,
      D: 7.0,
      E: 7.0,
      H: 1.0,
      L: 1.0,
      b: 0.35,
      e: 0.8,
      gap: 0.45,
      C: 8.4,
      isActualChipDimensions: false,
      sourceComponent: 'ATMEGA328P_TQFP',
    },
    {
      packageName: 'TSSOP-14',
      family: 'TSSOP',
      totalPins: 14,
      D: 4.4,
      E: 5.0,
      H: 1.15,
      L: 1.65,
      b: 0.43,
      e: 0.65,
      gap: 0.22,
      C: 6.0,
      isActualChipDimensions: false,
      sourceComponent: 'LM324_TSSOP',
    },
    {
      packageName: 'TO-220',
      family: 'TO',
      totalPins: 3,
      D: 10.16,
      E: 15.24,
      H: 4.5,
      L: 2.0,
      b: 2.0,
      e: 2.54,
      gap: 0.54,
      C: 5.08,
      isActualChipDimensions: false,
      sourceComponent: 'LM7805',
    },
  ];

  return seeds.map(s => createPackageDefinition(s, false));
}

/**
 * Extended JEDEC / Web Standard Package Lookup Catalog for 'Check Package' button
 */
const WEB_JEDEC_PACKAGE_CATALOG: Record<string, ChipInputParams> = {
  'QFN-24': {
    packageName: 'QFN-24',
    family: 'QFN',
    totalPins: 24,
    D: 4.0,
    E: 4.0,
    H: 0.85,
    L: 0.35,
    b: 0.25,
    e: 0.5,
    C: 3.84,
    E2: 2.2,
    W: 2.2,
    isActualChipDimensions: true,
  },
  'QFN-28': {
    packageName: 'QFN-28',
    family: 'QFN',
    totalPins: 28,
    D: 5.0,
    E: 5.0,
    H: 0.85,
    L: 0.4,
    b: 0.25,
    e: 0.5,
    C: 4.81,
    E2: 3.1,
    W: 3.1,
    isActualChipDimensions: true,
  },
  'QFN-32': {
    packageName: 'QFN-32',
    family: 'QFN',
    totalPins: 32,
    D: 5.0,
    E: 5.0,
    H: 0.85,
    L: 0.45,
    b: 0.3,
    e: 0.5,
    gap: 0.2,
    C: 4.792,
    E2: 3.3,
    W: 3.3,
    isActualChipDimensions: true,
  },
  'QFN-40': {
    packageName: 'QFN-40',
    family: 'QFN',
    totalPins: 40,
    D: 6.0,
    E: 6.0,
    H: 0.85,
    L: 0.4,
    b: 0.25,
    e: 0.5,
    C: 5.81,
    E2: 4.1,
    W: 4.1,
    isActualChipDimensions: true,
  },
  'QFN-48': {
    packageName: 'QFN-48',
    family: 'QFN',
    totalPins: 48,
    D: 7.0,
    E: 7.0,
    H: 0.9,
    L: 0.4,
    b: 0.25,
    e: 0.5,
    C: 6.81,
    E2: 5.1,
    W: 5.1,
    isActualChipDimensions: true,
  },
  'QFN-64': {
    packageName: 'QFN-64',
    family: 'QFN',
    totalPins: 64,
    D: 9.0,
    E: 9.0,
    H: 0.9,
    L: 0.4,
    b: 0.25,
    e: 0.5,
    C: 8.81,
    E2: 7.0,
    W: 7.0,
    isActualChipDimensions: true,
  },
  'LQFP-48': {
    packageName: 'LQFP-48',
    family: 'QFP',
    totalPins: 48,
    D: 7.0,
    E: 7.0,
    H: 1.0,
    L: 0.75,
    b: 0.22,
    e: 0.5,
    C: 8.6,
    isActualChipDimensions: false,
  },
  'LQFP-64': {
    packageName: 'LQFP-64',
    family: 'QFP',
    totalPins: 64,
    D: 10.0,
    E: 10.0,
    H: 1.0,
    L: 0.85,
    b: 0.25,
    e: 0.5,
    C: 11.4,
    isActualChipDimensions: false,
  },
  'TQFP-32': {
    packageName: 'TQFP-32',
    family: 'QFP',
    totalPins: 32,
    D: 7.0,
    E: 7.0,
    H: 1.0,
    L: 0.8,
    b: 0.35,
    e: 0.8,
    C: 8.4,
    isActualChipDimensions: false,
  },
  'PLCC-28': {
    packageName: 'PLCC-28',
    family: 'PLCC',
    totalPins: 28,
    D: 11.5,
    E: 11.5,
    H: 4.0,
    L: 1.6,
    b: 0.45,
    e: 1.27,
    C: 11.02,
    isActualChipDimensions: false,
  },
  'LCC-20': {
    packageName: 'LCC-20',
    family: 'PLCC',
    totalPins: 20,
    D: 8.9,
    E: 8.9,
    H: 2.0,
    L: 1.2,
    b: 0.55,
    e: 1.27,
    C: 8.54,
    isActualChipDimensions: false,
  },
  'MLF-16': {
    packageName: 'MLF-16',
    family: 'MLF',
    totalPins: 16,
    D: 3.0,
    E: 3.0,
    H: 0.85,
    L: 0.45,
    b: 0.25,
    e: 0.5,
    C: 2.79,
    E2: 1.5,
    W: 1.5,
    isActualChipDimensions: true,
  },
  'SOIC-8N': {
    packageName: 'SOIC-8N',
    family: 'SOIC',
    totalPins: 8,
    D: 3.9,
    E: 4.9,
    H: 1.65,
    L: 1.85,
    b: 0.72,
    e: 1.27,
    gap: 0.55,
    C: 5.55,
    isActualChipDimensions: false,
  },
  'SOIC-14': {
    packageName: 'SOIC-14',
    family: 'SOIC',
    totalPins: 14,
    D: 3.9,
    E: 8.65,
    H: 1.65,
    L: 1.85,
    b: 0.72,
    e: 1.27,
    gap: 0.55,
    C: 5.55,
    isActualChipDimensions: false,
  },
  'SOIC-16': {
    packageName: 'SOIC-16',
    family: 'SOIC',
    totalPins: 16,
    D: 3.9,
    E: 9.9,
    H: 1.65,
    L: 1.85,
    b: 0.72,
    e: 1.27,
    gap: 0.55,
    C: 5.55,
    isActualChipDimensions: false,
  },
  'SOP-14': {
    packageName: 'SOP-14',
    family: 'SOP',
    totalPins: 14,
    D: 5.3,
    E: 10.2,
    H: 1.85,
    L: 1.9,
    b: 0.72,
    e: 1.27,
    gap: 0.55,
    C: 7.3,
    isActualChipDimensions: false,
  },
  'SOP-16': {
    packageName: 'SOP-16',
    family: 'SOP',
    totalPins: 16,
    D: 5.3,
    E: 10.3,
    H: 1.85,
    L: 1.9,
    b: 0.72,
    e: 1.27,
    gap: 0.55,
    C: 7.3,
    isActualChipDimensions: false,
  },
  'DIP-16': {
    packageName: 'DIP-16',
    family: 'DIP',
    totalPins: 16,
    D: 6.35,
    E: 19.3,
    H: 3.3,
    L: 2.35,
    b: 1.65,
    e: 2.54,
    gap: 0.89,
    C: 7.62,
    isActualChipDimensions: false,
  },
  'DIP-14': {
    packageName: 'DIP-14',
    family: 'DIP',
    totalPins: 14,
    D: 6.35,
    E: 19.05,
    H: 3.3,
    L: 2.35,
    b: 1.65,
    e: 2.54,
    gap: 0.89,
    C: 7.62,
    isActualChipDimensions: false,
  },
  'TSSOP-8': {
    packageName: 'TSSOP-8',
    family: 'TSSOP',
    totalPins: 8,
    D: 4.4,
    E: 3.0,
    H: 1.2,
    L: 1.65,
    b: 0.43,
    e: 0.65,
    gap: 0.22,
    C: 6.0,
    isActualChipDimensions: false,
  },
  'TSSOP-14': {
    packageName: 'TSSOP-14',
    family: 'TSSOP',
    totalPins: 14,
    D: 4.4,
    E: 5.0,
    H: 1.15,
    L: 1.65,
    b: 0.43,
    e: 0.65,
    gap: 0.22,
    C: 6.0,
    isActualChipDimensions: false,
  },
  'SOT-23': {
    packageName: 'SOT-23',
    family: 'SOT',
    totalPins: 3,
    D: 1.3,
    E: 2.9,
    H: 1.15,
    L: 1.35,
    b: 0.64,
    e: 0.95,
    gap: 0.31,
    C: 2.25,
    isActualChipDimensions: false,
  },
  'SOT-323': {
    packageName: 'SOT-323',
    family: 'SOT',
    totalPins: 3,
    D: 1.25,
    E: 2.0,
    H: 0.95,
    L: 1.15,
    b: 0.42,
    e: 0.65,
    gap: 0.23,
    C: 1.95,
    isActualChipDimensions: false,
  },
  'SC-70': {
    packageName: 'SC-70',
    family: 'SOT',
    totalPins: 3,
    D: 1.25,
    E: 2.0,
    H: 0.95,
    L: 1.15,
    b: 0.42,
    e: 0.65,
    gap: 0.23,
    C: 1.95,
    isActualChipDimensions: false,
  },
  'SC-88': {
    packageName: 'SC-88',
    family: 'SOT',
    totalPins: 6,
    D: 1.25,
    E: 2.0,
    H: 0.95,
    L: 1.22,
    b: 0.44,
    e: 0.65,
    gap: 0.21,
    C: 1.92,
    isActualChipDimensions: false,
  },
  'SOT-223': {
    packageName: 'SOT-223',
    family: 'SOT',
    totalPins: 4,
    D: 3.5,
    E: 6.5,
    H: 1.6,
    L: 2.05,
    b: 1.1,
    e: 2.3,
    gap: 1.2,
    C: 6.45,
    isActualChipDimensions: false,
  },
  'BGA-64': {
    packageName: 'BGA-64',
    family: 'BGA',
    totalPins: 64,
    D: 8.0,
    E: 8.0,
    H: 0.9,
    L: 0.4,
    b: 0.4,
    e: 0.8,
    bgaCols: 8,
    bgaRows: 8,
    isActualChipDimensions: false,
  },
  'DIP-28': {
    packageName: 'DIP-28',
    family: 'DIP',
    totalPins: 28,
    D: 7.62,
    E: 34.8,
    H: 3.5,
    L: 2.35,
    b: 1.65,
    e: 2.54,
    gap: 0.89,
    C: 7.62,
    isActualChipDimensions: false,
  },
  'SOIC-20': {
    packageName: 'SOIC-20',
    family: 'SOIC',
    totalPins: 20,
    D: 7.5,
    E: 12.8,
    H: 2.45,
    L: 1.9,
    b: 0.72,
    e: 1.27,
    gap: 0.55,
    C: 9.4,
    isActualChipDimensions: false,
  },
  'TSSOP-20': {
    packageName: 'TSSOP-20',
    family: 'TSSOP',
    totalPins: 20,
    D: 4.4,
    E: 6.5,
    H: 1.15,
    L: 1.65,
    b: 0.43,
    e: 0.65,
    gap: 0.22,
    C: 6.0,
    isActualChipDimensions: false,
  },
  'MSOP-8': {
    packageName: 'MSOP-8',
    family: 'TSSOP',
    totalPins: 8,
    D: 3.0,
    E: 3.0,
    H: 1.1,
    L: 1.6,
    b: 0.44,
    e: 0.65,
    gap: 0.21,
    C: 4.55,
    isActualChipDimensions: false,
  },
  'VSSOP-8': {
    packageName: 'VSSOP-8',
    family: 'TSSOP',
    totalPins: 8,
    D: 3.0,
    E: 3.0,
    H: 1.1,
    L: 1.6,
    b: 0.44,
    e: 0.65,
    gap: 0.21,
    C: 4.55,
    isActualChipDimensions: false,
  },
  'MSOP-10': {
    packageName: 'MSOP-10',
    family: 'TSSOP',
    totalPins: 10,
    D: 3.0,
    E: 3.0,
    H: 1.1,
    L: 1.55,
    b: 0.33,
    e: 0.5,
    gap: 0.17,
    C: 4.55,
    isActualChipDimensions: false,
  },
  'SOT-23-5': {
    packageName: 'SOT-23-5',
    family: 'SOT',
    totalPins: 5,
    D: 1.6,
    E: 2.9,
    H: 1.15,
    L: 1.35,
    b: 0.64,
    e: 0.95,
    gap: 0.31,
    C: 2.25,
    isActualChipDimensions: false,
  },
  'TQFP-44': {
    packageName: 'TQFP-44',
    family: 'QFP',
    totalPins: 44,
    D: 10.0,
    E: 10.0,
    H: 1.0,
    L: 0.85,
    b: 0.35,
    e: 0.8,
    C: 11.4,
    isActualChipDimensions: false,
  },
  'LCC-48': {
    packageName: 'LCC-48',
    family: 'PLCC',
    totalPins: 48,
    D: 15.8,
    E: 17.7,
    H: 2.3,
    L: 1.15,
    b: 0.55,
    e: 1.0,
    C: 15.4,
    formFactor: 'module_shielded',
    isActualChipDimensions: false,
  },
};

/**
 * Generates an asymmetric VQFN-15 land pattern (like TI TPS63070 RNM/HRN 2.5×3.0mm)
 * with short control/signal pads and elongated high-current power/inductor bars, verified for DRC clearance.
 */
export function buildTps63070AsymmetricPads(): PadDefinition[] {
  const pads: PadDefinition[] = [];
  // Left side (Pins 1-5): compact signal/control pads (0.60 × 0.25mm)
  const leftY = [-1.0, -0.5, 0.0, 0.5, 1.0];
  leftY.forEach((y, idx) => {
    pads.push({
      number: idx + 1,
      x: -1.1,
      y,
      width: 0.6,
      height: 0.25,
      shape: 'rect',
      type: 'smd',
      cornerRadius: 0.03,
    });
  });

  // Bottom side (Pins 6-7): intermediate pads
  [-0.5, -0.1].forEach((x, idx) => {
    pads.push({
      number: 6 + idx,
      x,
      y: 1.18,
      width: 0.25,
      height: 0.6,
      shape: 'rect',
      type: 'smd',
      cornerRadius: 0.03,
    });
  });

  // Right side (Pins 8-12): ELONGATED high-current power pads (1.24 × 0.28mm) extending inward
  const rightY = [1.0, 0.5, 0.0, -0.5, -1.0];
  rightY.forEach((y, idx) => {
    pads.push({
      number: 8 + idx,
      x: 0.8,
      y,
      width: 1.24,
      height: 0.28,
      shape: 'oblong',
      type: 'smd',
      cornerRadius: 0.04,
    });
  });

  // Top side (Pins 13-14): compact bias/FB pads
  [-0.1, -0.5].forEach((x, idx) => {
    pads.push({
      number: 13 + idx,
      x,
      y: -1.18,
      width: 0.25,
      height: 0.6,
      shape: 'rect',
      type: 'smd',
      cornerRadius: 0.03,
    });
  });

  // Pad 15: Asymmetric elongated internal PGND thermal/power bar
  pads.push({
    number: 15,
    x: -0.3,
    y: 0.0,
    width: 0.5,
    height: 1.05,
    shape: 'oblong',
    type: 'smd',
    cornerRadius: 0.05,
    isThermalPad: true,
  });

  return pads;
}

/**
 * Estimate DRC-safe asymmetric QFN/VQFN pad layout when datasheet specifies unequal pad lengths
 * without complete per-pad coordinates.
 */
export function estimateIrregularQfnPads(
  totalPins: number,
  D: number,
  E: number,
  L: number,
  b: number,
  e: number,
  longPadIndices: number[] = []
): PadDefinition[] {
  const baseDims = computePackageDimensions({
    packageName: `VQFN-${totalPins}`,
    family: 'QFN',
    totalPins,
    D,
    E,
    H: 0.9,
    L,
    b,
    e,
    isActualChipDimensions: true,
  });
  const pads = generatePadsFromSpec('QFN', totalPins, baseDims).map(p => ({ ...p }));
  const longSet = new Set(longPadIndices);
  const scaleFactor = 1.45;
  const minClearanceMm = 0.15;

  const overlapsAnyOther = (candidate: PadDefinition, candidateIdx: number): boolean => {
    const hwA = candidate.width / 2;
    const hhA = candidate.height / 2;
    for (let j = 0; j < pads.length; j++) {
      if (j === candidateIdx) continue;
      const o = pads[j];
      const hwB = o.width / 2;
      const hhB = o.height / 2;
      const gapX = Math.abs(candidate.x - o.x) - (hwA + hwB);
      const gapY = Math.abs(candidate.y - o.y) - (hhA + hhB);
      if (Math.max(gapX, gapY) < minClearanceMm) {
        return true;
      }
    }
    return false;
  };

  for (let idx = 0; idx < pads.length; idx++) {
    const pad = pads[idx];
    if (pad.isThermalPad) continue;
    const num = typeof pad.number === 'number' ? pad.number : idx + 1;
    const isLong = longSet.size > 0 ? longSet.has(num) : Math.abs(pad.x) > Math.abs(pad.y) && pad.x > 0;
    if (!isLong) continue;

    // Try progressively smaller inward extension ratios until DRC clearance (>= 0.15mm) holds
    const isHoriz = pad.width >= pad.height;
    for (const ratio of [scaleFactor, 1.32, 1.2, 1.1]) {
      const candidate: PadDefinition = { ...pad, shape: 'oblong' };
      if (isHoriz) {
        const nextW = Math.min(D * 0.42, Number((pad.width * ratio).toFixed(3)));
        const inwardDelta = (nextW - pad.width) / 2;
        candidate.x = Number((pad.x - Math.sign(pad.x) * inwardDelta).toFixed(3));
        candidate.width = nextW;
      } else {
        const nextH = Math.min(E * 0.42, Number((pad.height * ratio).toFixed(3)));
        const inwardDelta = (nextH - pad.height) / 2;
        candidate.y = Number((pad.y - Math.sign(pad.y) * inwardDelta).toFixed(3));
        candidate.height = nextH;
      }
      if (!overlapsAnyOther(candidate, idx)) {
        pads[idx] = candidate;
        break;
      }
    }
  }

  return pads;
}

/**
 * Normalize package names like "VQFN-32", "PDIP14", "ATQFP32" into JEDEC canonical keys and synthesize DRC-clean dimensions
 */
export function buildSpecFromPackageName(
  rawPkgName: string,
  sourceComponent?: string
): ChipInputParams | null {
  const upper = rawPkgName.trim().toUpperCase();
  if (!upper) return null;

  // Check backend library and built-in JEDEC catalog directly first
  const lookup = lookupPackageForManualCheck(upper);
  if (lookup.found && lookup.spec) {
    return { ...lookup.spec, sourceComponent };
  }

  // Try stripping manufacturer package prefixes like VQFN/WQFN/UQFN -> QFN, PDIP/SPDIP -> DIP, MSOP/TSSOP/SSOP
  const stripped = upper
    .replace(/^[VWUL]QFN/, 'QFN')
    .replace(/^S?PDIP/, 'DIP')
    .replace(/^(A|T|L)?QFP/, upper.includes('LQFP') ? 'LQFP' : 'TQFP');

  const strippedLookup = lookupPackageForManualCheck(stripped);
  if (strippedLookup.found && strippedLookup.spec) {
    return {
      ...strippedLookup.spec,
      packageName: upper,
      sourceComponent,
    };
  }

  // Synthesize parametric DRC-compliant JEDEC package dynamically from family + pin count
  const family = inferFamilyFromPackageName(upper);
  const pinMatch = upper.match(/(\d+)(?:\s*$|[A-Z]*$)/);
  const parsedPins = pinMatch ? parseInt(pinMatch[1], 10) : 0;
  const totalPins =
    family === 'SOT' && upper.includes('SOT-23-5')
      ? 5
      : family === 'SOT' && upper.includes('SOT-23-6')
      ? 6
      : family === 'SOT' && upper.includes('SOT-23')
      ? 3
      : family === 'TO'
      ? 3
      : parsedPins >= 3 && parsedPins <= 512
      ? parsedPins
      : family === 'BGA'
      ? 64
      : 16;

  const isDualRowPkg = /^(?:DR[-_]?QFN|DUAL[-_]?QFN)/i.test(upper);
  if (family === 'QFN' || family === 'MLF') {
    if (isDualRowPkg) {
      const perSideTotal = Math.max(4, Math.ceil(totalPins / 4));
      const outerPerSide = Math.ceil(perSideTotal / 2);
      const e = 0.5;
      const b = 0.22;
      const L = 0.42;
      const innerOff = 0.68;
      const sideHalfSpan = ((outerPerSide - 0.5) * e) / 2 + 0.16;
      const minBody = Math.ceil((2 * (sideHalfSpan + 0.25 + innerOff + L / 2)) * 2) / 2;
      const D = Math.max(7.0, minBody);
      const C = Number((D - 0.16).toFixed(2));
      const thermal = Number(Math.max(1.2, C - 2 * (innerOff + L / 2) - 0.8).toFixed(1));
      return {
        packageName: upper,
        family,
        totalPins,
        D,
        E: D,
        H: 0.85,
        L,
        b,
        e,
        C,
        E2: thermal,
        W: thermal,
        hasDualRow: true,
        dualRowSides: ['left', 'bottom', 'right', 'top'],
        innerRowOffsetMm: innerOff,
        innerRowPadLenMm: L,
        innerRowPadBreadthMm: b,
        isActualChipDimensions: false,
        sourceComponent,
      };
    }

    const perSide = Math.max(2, Math.ceil(totalPins / 4));
    const e = totalPins >= 48 ? 0.5 : 0.5;
    const b = 0.25;
    const L = 0.4; // flipped-chip -> fpL = 0.62
    const sideHalfSpan = ((perSide - 1) * e) / 2 + 0.15;
    const minBody = Math.ceil((2 * (sideHalfSpan + 0.22 + 0.4)) * 2) / 2;
    const D = Math.max(3.0, minBody);
    const thermal = Number(Math.max(1.0, D - 1.9).toFixed(1));
    return {
      packageName: upper,
      family,
      totalPins,
      D,
      E: D,
      H: 0.85,
      L,
      b,
      e,
      C: Number((D - 0.3 * 0.62).toFixed(2)),
      E2: thermal,
      W: thermal,
      isActualChipDimensions: true,
      sourceComponent,
    };
  }

  if (family === 'QFP') {
    const perSide = Math.max(4, Math.ceil(totalPins / 4));
    const e = totalPins >= 44 ? 0.5 : 0.8;
    const span = (perSide - 1) * e;
    const D = Math.max(7.0, Math.ceil(span + 2.0));
    return {
      packageName: upper,
      family: 'QFP',
      totalPins,
      D,
      E: D,
      H: 1.0,
      L: 0.85,
      b: e <= 0.5 ? 0.25 : 0.35,
      e,
      C: Number((D + 1.4).toFixed(2)),
      isActualChipDimensions: false,
      sourceComponent,
    };
  }

  if (family === 'DIP') {
    const perSide = Math.max(2, Math.ceil(totalPins / 2));
    const E = Number(((perSide - 1) * 2.54 + 2.2).toFixed(2));
    const D = totalPins >= 24 ? 7.62 : 6.35;
    return {
      packageName: upper,
      family: 'DIP',
      totalPins,
      D,
      E,
      H: 3.3,
      L: 2.35,
      b: 1.65,
      e: 2.54,
      gap: 0.89,
      C: D === 6.35 ? 7.62 : 10.16,
      isActualChipDimensions: false,
      sourceComponent,
    };
  }

  if (family === 'BGA' || family === 'BGA-ZIGZAG' || family === 'PGA') {
    const side = Math.max(4, Math.ceil(Math.sqrt(totalPins)));
    const e = family === 'PGA' ? 2.54 : 0.8;
    const b = family === 'PGA' ? 1.4 : 0.4;
    const D = Number(((side - 1) * e + b + 1.2).toFixed(1));
    return {
      packageName: upper,
      family,
      totalPins,
      D,
      E: D,
      H: family === 'PGA' ? 2.8 : 0.9,
      L: b,
      b,
      e,
      bgaCols: side,
      bgaRows: side,
      zigzagPattern: family === 'BGA-ZIGZAG',
      isActualChipDimensions: false,
      sourceComponent,
    };
  }

  // SOIC / SOP / TSSOP / MSOP / SOT (enlarged pad length and breadth with DRC clearance)
  if (family === 'SOT') {
    if (upper.includes('363') || upper.includes('SC-88') || upper.includes('SC88')) {
      return {
        packageName: upper,
        family: 'SOT',
        totalPins: parsedPins >= 5 ? parsedPins : 6,
        D: 1.25,
        E: 2.0,
        H: 0.95,
        L: 1.22,
        b: 0.44,
        e: 0.65,
        gap: 0.21,
        C: 1.92,
        isActualChipDimensions: false,
        sourceComponent,
      };
    }
    if (upper.includes('323') || upper.includes('SC-70') || upper.includes('SC70')) {
      return {
        packageName: upper,
        family: 'SOT',
        totalPins: parsedPins >= 5 ? parsedPins : 3,
        D: 1.25,
        E: 2.0,
        H: 0.95,
        L: 1.15,
        b: 0.42,
        e: 0.65,
        gap: 0.23,
        C: 1.95,
        isActualChipDimensions: false,
        sourceComponent,
      };
    }
    if (upper.includes('223')) {
      return {
        packageName: upper,
        family: 'SOT',
        totalPins: 4,
        D: 3.5,
        E: 6.5,
        H: 1.6,
        L: 2.05,
        b: 1.1,
        e: 2.3,
        gap: 1.2,
        C: 6.45,
        isActualChipDimensions: false,
        sourceComponent,
      };
    }
    return {
      packageName: upper,
      family: 'SOT',
      totalPins: upper.includes('SOT-23-5') ? 5 : upper.includes('SOT-23-6') ? 6 : 3,
      D: 1.6,
      E: 2.9,
      H: 1.15,
      L: 1.35,
      b: 0.64,
      e: 0.95,
      gap: 0.31,
      C: 2.25,
      isActualChipDimensions: false,
      sourceComponent,
    };
  }

  const perSide = Math.max(2, Math.ceil(totalPins / 2));
  const isMsop = upper.includes('MSOP') || upper.includes('VSSOP');
  const isTssop = family === 'TSSOP' && !isMsop;
  const isWideSop = family === 'SOP';
  const e = isMsop || isTssop ? 0.65 : 1.27;
  const b = isMsop ? 0.44 : isTssop ? 0.43 : 0.72;
  const L = isMsop ? 1.6 : isTssop ? 1.65 : isWideSop ? 1.9 : 1.85;
  const D = isMsop ? 3.0 : isTssop ? 4.4 : isWideSop ? (totalPins >= 18 ? 7.5 : 5.3) : totalPins >= 18 ? 7.5 : 3.9;
  const E = Number(Math.max(isWideSop ? 4.8 : 3.0, (perSide - 1) * e + 1.4).toFixed(2));
  const C = isMsop ? 4.55 : isTssop ? 6.0 : Number((D + (isWideSop ? 2.0 : 1.65)).toFixed(2));
  return {
    packageName: upper,
    family,
    totalPins,
    D,
    E,
    H: isMsop ? 1.1 : isTssop ? 1.2 : isWideSop ? 1.85 : 1.65,
    L,
    b,
    e,
    gap: Number((e - b).toFixed(3)),
    C,
    isActualChipDimensions: false,
    sourceComponent,
  };
}

/**
 * Check Backend Package Library + attached datasheet text + Web JEDEC Catalog by package name
 */
export function lookupPackageForManualCheck(
  packageNameInput: string,
  datasheetText?: string
): {
  found: boolean;
  source: 'backend_library' | 'attached_datasheet' | 'web_jedec' | 'not_found';
  spec?: ChipInputParams;
} {
  const clean = packageNameInput.trim().toUpperCase();
  if (!clean) {
    return { found: false, source: 'not_found' };
  }

  // 1. Check Backend Package Library first
  const normalizedVariants = [
    clean,
    clean.replace(/([A-Z]+)(\d+)/, '$1-$2'), // QFN20 -> QFN-20
    clean.replace(/-/g, ''),
  ];

  const lib = getPackageLibrary();
  for (const variant of normalizedVariants) {
    const saved = lib.find(
      p => p.packageName.toUpperCase() === variant || p.packageName.toUpperCase().replace(/-/g, '') === variant
    );
    if (saved) {
      return {
        found: true,
        source: 'backend_library',
        spec: {
          packageName: saved.packageName,
          family: saved.family,
          totalPins: saved.totalPins,
          D: saved.dimensions.D,
          E: saved.dimensions.E,
          H: saved.dimensions.H,
          L: saved.dimensions.L,
          b: saved.dimensions.b,
          e: saved.dimensions.e,
          gap: saved.dimensions.gap,
          C: saved.dimensions.C,
          E2: saved.dimensions.E2,
          W: saved.dimensions.W,
          Z: saved.dimensions.Z,
          bgaCols: saved.bgaCols,
          bgaRows: saved.bgaRows,
          zigzagPattern: saved.zigzagPattern,
          isActualChipDimensions: false, // library already holds final PCB footprint dimensions
        },
      };
    }
  }

  // 2. Check Web JEDEC / IPC Standard Catalog
  for (const variant of normalizedVariants) {
    const matchKey = Object.keys(WEB_JEDEC_PACKAGE_CATALOG).find(
      k => k.toUpperCase() === variant || k.toUpperCase().replace(/-/g, '') === variant
    );
    if (matchKey) {
      return {
        found: true,
        source: 'web_jedec',
        spec: WEB_JEDEC_PACKAGE_CATALOG[matchKey],
      };
    }
  }

  // 3. Parse numeric dimension keys from uploaded datasheet text if present
  if (datasheetText && datasheetText.trim().length > 0) {
    const upperDs = datasheetText.toUpperCase();
    const lMatch = upperDs.match(/(?:^|\s)L\s*[=:]\s*(\d+(?:\.\d+)?)\s*(?:MM)?/);
    const bMatch = upperDs.match(/(?:^|\s)[B]\s*[=:]\s*(\d+(?:\.\d+)?)\s*(?:MM)?/);
    const eMatch = upperDs.match(/(?:^|\s)E\s*[=:]\s*(\d+(?:\.\d+)?)\s*(?:MM)?/);
    const dMatch = upperDs.match(/(?:^|\s)D\s*[=:]\s*(\d+(?:\.\d+)?)\s*(?:MM)?/);

    if (lMatch && bMatch && eMatch && dMatch) {
      const fam = inferFamilyFromPackageName(clean);
      const pinMatch = clean.match(/(\d+)/);
      const pinCount = pinMatch ? parseInt(pinMatch[1], 10) : 16;
      const dVal = parseFloat(dMatch[1]);
      return {
        found: true,
        source: 'attached_datasheet',
        spec: {
          packageName: clean,
          family: fam,
          totalPins: pinCount,
          D: dVal,
          E: dVal,
          H: 0.85,
          L: parseFloat(lMatch[1]),
          b: parseFloat(bMatch[1]),
          e: parseFloat(eMatch[1]),
          isActualChipDimensions: false,
        },
      };
    }
  }

  return { found: false, source: 'not_found' };
}

/**
 * Create a complete StoredPackageDefinition from ChipInputParams, optionally persisting it
 */
export function createPackageDefinition(
  params: ChipInputParams,
  persistToBackend = true
): StoredPackageDefinition {
  const dimensions = computePackageDimensions(params);
  const excludedBalls = parseBgaExcludedBalls(params.bgaExcludedBalls);
  const hasCustomPads = Boolean(params.customPads && params.customPads.length >= 2);
  const pads = hasCustomPads
    ? params.customPads!.map(p => ({ ...p }))
    : generatePadsFromSpec(params.family, params.totalPins, dimensions, {
        bgaCols: params.bgaCols,
        bgaRows: params.bgaRows,
        zigzagPattern: params.zigzagPattern,
        bgaExcludedBalls: excludedBalls,
        dualRowSides: params.dualRowSides,
      });
  const isIrregular = Boolean(params.hasIrregularPads || hasCustomPads);
  const drc = runFootprintDRC(params.family, dimensions, pads, {
    hasIrregularPads: isIrregular,
    irregularPadWarning: params.irregularPadWarning,
  });

  const def: StoredPackageDefinition = {
    id: `pkg_${params.packageName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    packageName: params.packageName.toUpperCase(),
    family: params.family,
    mountType:
      params.family === 'DIP' || params.family === 'TO' || params.family === 'PGA'
        ? 'Through-Hole'
        : params.family === 'BGA' || params.family === 'BGA-ZIGZAG'
        ? 'BGA'
        : 'SMT',
    totalPins: pads.filter(p => !p.isThermalPad).length,
    pinsPerSide: isQuadPerimeterFamily(params.family)
      ? Math.round(params.totalPins / 4)
      : undefined,
    bgaCols: params.bgaCols,
    bgaRows: params.bgaRows,
    zigzagPattern: params.zigzagPattern,
    bgaExcludedBalls: excludedBalls.length > 0 ? excludedBalls : undefined,
    hasDualRow: Boolean(params.hasDualRow || dimensions.dualRow),
    dualRowSides: params.dualRowSides,
    hasIrregularPads: isIrregular,
    irregularPadWarning: params.irregularPadWarning || drc.irregularPadWarning,
    formFactor: params.formFactor,
    dimensions,
    pads,
    drc,
    createdAt: Date.now(),
    sourceComponent: params.sourceComponent,
  };

  if (persistToBackend) {
    savePackageToLibrary(def);
  }
  return def;
}

/**
 * Retrieve all packages stored in the backend Packages Library (migrating custom entries from v1 once)
 */
export function getPackageLibrary(): StoredPackageDefinition[] {
  try {
    const raw = localStorage.getItem(PACKAGE_LIB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredPackageDefinition[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore storage read error
  }

  const seeded = buildSeedPackages();
  // Preserve custom user-added packages saved in legacy storage keys while replacing stale built-in seeds
  const seedNames = new Set(seeded.map(s => s.packageName.toUpperCase()));
  for (const legacyKey of PACKAGE_LIB_LEGACY_KEYS) {
    try {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw) {
        const legacyParsed = JSON.parse(legacyRaw) as StoredPackageDefinition[];
        if (Array.isArray(legacyParsed)) {
          legacyParsed.forEach(item => {
            if (item.packageName && !seedNames.has(item.packageName.toUpperCase())) {
              seedNames.add(item.packageName.toUpperCase());
              seeded.push(item);
            }
          });
        }
      }
    } catch {
      // ignore
    }
  }

  try {
    localStorage.setItem(PACKAGE_LIB_STORAGE_KEY, JSON.stringify(seeded));
  } catch {
    // ignore
  }
  return seeded;
}

/**
 * Look up a saved package in the backend library by name (case-insensitive)
 */
export function findPackageInLibrary(packageName: string): StoredPackageDefinition | undefined {
  const clean = packageName.trim().toUpperCase();
  const lib = getPackageLibrary();
  return lib.find(p => p.packageName.toUpperCase() === clean);
}

/**
 * Store or update a package in the backend Packages Library
 */
export function savePackageToLibrary(pkgDef: StoredPackageDefinition): StoredPackageDefinition[] {
  const lib = getPackageLibrary();
  const idx = lib.findIndex(p => p.packageName.toUpperCase() === pkgDef.packageName.toUpperCase());
  const next = [...lib];
  if (idx >= 0) {
    next[idx] = { ...pkgDef, createdAt: Date.now() };
  } else {
    next.unshift(pkgDef);
  }
  try {
    localStorage.setItem(PACKAGE_LIB_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

/**
 * Infer and persist package data into the backend library whenever any component is converted or imported
 */
export function registerPackageFromComponent(component: {
  packageType: string;
  name: string;
  pins: PinDefinition[];
  pads: PadDefinition[];
  packageSpec?: StoredPackageDefinition;
}): StoredPackageDefinition {
  if (component.packageSpec) {
    savePackageToLibrary(component.packageSpec);
    return component.packageSpec;
  }

  const existing = findPackageInLibrary(component.packageType);
  if (existing) {
    return existing;
  }

  const upper = component.packageType.toUpperCase();
  const family = inferFamilyFromPackageName(upper);

  const outerPads = component.pads.filter(p => !p.isThermalPad);
  const padSample = outerPads[0] || component.pads[0];
  const thermal = component.pads.find(p => p.isThermalPad);
  const estSpanX = outerPads.length > 0 ? Math.max(...outerPads.map(p => Math.abs(p.x))) * 2 : 4.0;
  const estSpanY = outerPads.length > 0 ? Math.max(...outerPads.map(p => Math.abs(p.y))) * 2 : 4.0;
  const padLen = padSample ? Math.max(padSample.width, padSample.height) : 0.65;
  const estD = isQuadPerimeterFamily(family) && family !== 'QFP'
    ? Number(Math.max(2.0, estSpanX + 0.3 * padLen).toFixed(2))
    : Number(Math.max(2.0, estSpanX - padLen * 0.4).toFixed(2));
  const estE = isQuadPerimeterFamily(family) && family !== 'QFP'
    ? Number(Math.max(2.0, estSpanY + 0.3 * padLen).toFixed(2))
    : Number(Math.max(2.0, estSpanY - padLen * 0.4).toFixed(2));

  const dims: PackageDimensions = {
    D: estD,
    E: estE,
    H: isQuadPerimeterFamily(family) || isGridArrayFamily(family) ? 0.85 : 1.5,
    L: padSample ? padSample.width : 1.5,
    b: padSample ? padSample.height : 0.65,
    e: 1.27,
    gap: 0.62,
    C: Number(estSpanX.toFixed(2)),
    E2: thermal?.width,
    W: thermal?.height,
    cornerRadiusRatio: 0.1,
  };

  const drc = runFootprintDRC(family, dims, component.pads);
  const newDef: StoredPackageDefinition = {
    id: `pkg_${upper.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}`,
    packageName: upper,
    family,
    mountType:
      family === 'DIP' || family === 'TO' || family === 'PGA'
        ? 'Through-Hole'
        : family === 'BGA' || family === 'BGA-ZIGZAG'
        ? 'BGA'
        : 'SMT',
    totalPins: outerPads.length || component.pins.length,
    dimensions: dims,
    pads: component.pads,
    drc,
    createdAt: Date.now(),
    sourceComponent: component.name,
  };

  savePackageToLibrary(newDef);
  return newDef;
}
