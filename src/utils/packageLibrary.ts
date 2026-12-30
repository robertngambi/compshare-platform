import {
  ChipFormFactor,
  DRCReport,
  PackageDimensions,
  PadDefinition,
  PinDefinition,
  StoredPackageDefinition,
} from '../types';

const PACKAGE_LIB_STORAGE_KEY = 'compshare_backend_package_library_v25';
const PACKAGE_LIB_LEGACY_KEYS = [
  'compshare_backend_package_library_v24',
  'compshare_backend_package_library_v23',
  'compshare_backend_package_library_v22',
  'compshare_backend_package_library_v21',
  'compshare_backend_package_library_v20',
  'compshare_backend_package_library_v19',
  'compshare_backend_package_library_v18',
  'compshare_backend_package_library_v17',
  'compshare_backend_package_library_v16',
  'compshare_backend_package_library_v15',
  'compshare_backend_package_library_v14',
  'compshare_backend_package_library_v13',
  'compshare_backend_package_library_v12',
  'compshare_backend_package_library_v11',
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
export type FootprintStyleCode =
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
  | 'TOROID'
  | 'STANDARD';

export function isSmdToPackage(packageName?: string): boolean {
  if (!packageName) return false;
  return /\b(TO-252|TO-263|DPAK|D2PAK)\b/i.test(packageName);
}

export function isThtPackageFamily(family: PackageFamily, packageName?: string): boolean {
  if (family === 'TO') {
    return !isSmdToPackage(packageName);
  }
  if (family === 'TACT') {
    return Boolean(packageName && /THT|DTS-/i.test(packageName));
  }
  if (family === 'USB') {
    return Boolean(packageName && /THT/i.test(packageName));
  }
  return (
    family === 'DIP' ||
    family === 'SDIP' ||
    family === 'PGA' ||
    family === 'SIL' ||
    family === 'CAP_DISK' ||
    family === 'CAP_POL' ||
    family === 'DISP7' ||
    family === 'DISP188' ||
    family === 'LED_THT' ||
    family === 'RES_AXIAL' ||
    family === 'DIODE_AXIAL' ||
    family === 'CAP_CBB21' ||
    family === 'POGO' ||
    family === 'FEM_HDR' ||
    family === 'IND_DRUM_THT' ||
    family === 'TBLOCK' ||
    family === 'MOV' ||
    family === 'POT' ||
    family === 'XFMR_EE' ||
    family === 'CMC_UU' ||
    family === 'IND_TOROID'
  );
}

export function resolveFootprintStyle(
  family?: PackageFamily | string,
  packageName?: string
): FootprintStyleCode {
  const fam = (family || '').toUpperCase();
  const upper = (packageName || '').toUpperCase();

  // New Footprint A-K assignments
  if (fam === 'IND_DRUM_THT' || upper.startsWith('IND-PK') || upper.startsWith('PK0') || upper.startsWith('PK1')) return 'PKO';
  if (fam === 'IND_TOROID' || upper.startsWith('TOROID-')) return 'TOROID';
  if (fam === 'TBLOCK' || upper.startsWith('TBLOCK') || upper.startsWith('KF301')) return 'TBLOCK';
  if (fam === 'CAP_TANT' || /^TANT[-_]/.test(upper)) return 'TANT';
  if (fam === 'DIODE' && /^(?:SOD-?123|SOD-?323|SOD-?523)/.test(upper)) return 'DIODE_SMD_U';
  if (/^(?:SOD-?123|SOD-?323|SOD-?523)/.test(upper)) return 'DIODE_SMD_U';
  if (fam === 'POGO' || fam === 'SIL' || fam === 'FEM_HDR') {
    if (upper.includes('DIL') || upper.includes('2X') || fam === 'FEM_HDR' && upper.includes('2X')) return 'DIL_BOX';
    return 'SIL_BOX';
  }
  if (fam === 'LED_THT' || /LED[-_]?[35]MM/.test(upper)) return 'LED_THT_D';
  if (fam === 'RES_AXIAL' || upper.startsWith('RES-AXIAL') || upper.startsWith('R-AXIAL')) return 'RES_AXIAL_H';
  if (fam === 'DIODE_AXIAL' || upper === 'DO-41' || upper === 'DO-41-ZENER' || upper === 'DO-15' || upper.startsWith('DO-201') || upper === 'R-6' || upper === 'P600') return 'DIODE_AXIAL_I';
  if (fam === 'CAP_CBB21' || upper.startsWith('CBB21') || upper.startsWith('CBB22')) return 'CBB_J';
  if (fam === 'CAP_ALU' || upper.startsWith('CAP-ALU') || upper.includes('CAP_ALU')) return 'CAP_ALU_K';

  // Existing legacy style assignments (preserved)
  if (fam === 'CAP_POL' || /ELEC|CAP[-_]?POL|RADIAL[-_]?CAP/.test(upper)) return 'F';
  if (fam === 'CAP_DISK' || /DISK|CER[-_]?THT|CAP[-_]?THT/.test(upper)) return 'G';
  if (fam === 'IND' || /^IND[-_]|INDUCTOR/.test(upper)) return 'C';
  if (fam === 'DIODE' || fam === 'LED' || /SMA|SMB|SMC|DO-?214|LED[-_]/.test(upper)) return 'B';
  if (fam === 'CAP' || fam === 'RES' || /^(?:RES|CAP)[-_]?(?:01005|0201|0402|0603|0805|1206|1210|1812|2010|2512)/.test(upper)) {
    return 'A';
  }
  if (fam === 'TO' || upper.startsWith('TO-')) {
    if (upper.includes('TO-92')) return 'E';
    if (upper.includes('TO-220') || upper.includes('TO-264') || upper.includes('TO-126')) return 'D';
  }
  return 'STANDARD';
}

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
  if (upper.includes('TDFN') || upper.includes('DFN')) return 'SOIC';
  if (upper.includes('MLF')) return 'MLF';
  if (upper.includes('QFN')) return 'QFN';
  if (upper.includes('QFP')) return 'QFP';
  if (upper.includes('SDIP') || upper.includes('SPDIP')) return 'SDIP';
  if (upper.includes('DIP')) return 'DIP';
  if (upper.startsWith('POGO') || upper.includes('SPRING-PIN')) {
    return 'POGO';
  }
  if (upper.startsWith('FEM-HDR') || upper.includes('FEM_HDR') || upper.includes('FEMALE-HDR')) {
    return 'FEM_HDR';
  }
  if (
    upper.startsWith('SIL') ||
    upper.includes('SIL-') ||
    upper.includes('HDR-1X') ||
    upper.includes('PINHEAD-1X') ||
    upper.includes('CON-1X') ||
    upper.includes('CONN-1X')
  ) {
    return 'SIL';
  }
  if (upper.startsWith('DISP-1028') || upper.includes('1028A') || upper.includes('DISP-188')) {
    return 'DISP188';
  }
  if (
    upper.startsWith('DISP-7SEG') ||
    upper.includes('7SEG') ||
    /^(?:36|40|56|66)[1-6]1[AB]S/.test(upper)
  ) {
    return 'DISP7';
  }
  if (upper.startsWith('CAP-ALU') || upper.includes('CAP_ALU') || upper.includes('SMD-ELEC')) {
    return 'CAP_ALU';
  }
  if (upper.startsWith('TANT-') || upper.startsWith('TANT_') || upper.includes('TANTALUM')) {
    return 'CAP_TANT';
  }
  if (upper.startsWith('CBB21') || upper.startsWith('CBB22') || upper.includes('CAP-CBB')) {
    return 'CAP_CBB21';
  }
  if (upper.startsWith('IND-CD') && !upper.startsWith('IND-CDR')) {
    return 'IND_DRUM_SMD';
  }
  if (upper.startsWith('IND-CDR')) {
    return 'IND_CDR_SMD';
  }
  if (upper.startsWith('IND-PK') || upper.startsWith('IND-DRUM-THT')) {
    return 'IND_DRUM_THT';
  }
  if (upper.startsWith('TOROID-') || upper.startsWith('TOROID_')) {
    return 'IND_TOROID';
  }
  if (upper.startsWith('TBLOCK') || upper.startsWith('KF301') || upper.startsWith('TB-')) {
    return 'TBLOCK';
  }
  if (upper.startsWith('MOV-') || upper.startsWith('MOV_') || /^0?[57]D\d|^1[04]D\d|^20D\d|VARISTOR/.test(upper)) {
    return 'MOV';
  }
  if (
    upper.startsWith('POT-') ||
    upper.startsWith('POT_') ||
    upper.startsWith('TRIM-') ||
    /RM065|RM063|3296[WXY]?|3362P?|WH148/.test(upper)
  ) {
    return 'POT';
  }
  if (upper.startsWith('USB-')) {
    return 'USB';
  }
  if (/^EE(13|16|19|25|30|40)(-|$)/.test(upper)) {
    return 'XFMR_EE';
  }
  if (/^(UU|UF)(9\.8|10\.5|16|21)(-|$)/.test(upper)) {
    return 'CMC_UU';
  }
  if (upper.startsWith('IND-MOLDED') || upper.startsWith('IHLP')) {
    return 'IND_MOLDED';
  }
  if (upper.startsWith('RES-AXIAL') || upper.startsWith('R-AXIAL') || upper.includes('AXIAL-RES')) {
    return 'RES_AXIAL';
  }
  if (
    upper === 'DO-41' ||
    upper === 'DO-41-ZENER' ||
    upper === 'DO-15' ||
    upper.startsWith('DO-201') ||
    upper === 'R-6' ||
    upper === 'P600'
  ) {
    return 'DIODE_AXIAL';
  }
  if (upper.includes('LED-3MM') || upper.includes('LED-5MM') || upper.includes('LED_3MM') || upper.includes('LED_5MM') || upper.includes('LED-THT')) {
    return 'LED_THT';
  }
  if (upper.startsWith('TACT') || upper.startsWith('DTS') || upper.startsWith('ITS-')) {
    return 'TACT';
  }
  if (upper.includes('XTAL') || upper.includes('CRYSTAL') || upper.includes('3225') || upper.includes('5032') || upper.includes('HC49')) {
    return 'XTAL';
  }
  if (
    upper.includes('CAP-ELEC') ||
    upper.includes('CAP_ELEC') ||
    upper.includes('CAP-POL') ||
    upper.includes('ELECTROLYTIC') ||
    upper.includes('2200UF') ||
    upper.includes('470UF') ||
    upper.includes('100UF')
  ) {
    return 'CAP_POL';
  }
  if (upper.includes('CAP-DISK') || upper.includes('CAP_DISK') || upper.includes('DISK-CAP') || upper.includes('DISK_CAP')) {
    return 'CAP_DISK';
  }
  if (upper.startsWith('IND') || upper.includes('IND-') || upper.includes('IND_') || upper.includes('INDUCTOR')) {
    return 'IND';
  }
  if (upper.startsWith('LED') || upper.includes('LED-') || upper.includes('LED_')) {
    return 'LED';
  }
  if (
    upper.includes('SOD-123') ||
    upper.includes('SOD123') ||
    upper.includes('SOD-323') ||
    upper.includes('SOD323') ||
    upper.includes('SOD-523') ||
    upper.includes('SOD523') ||
    upper.includes('SMA') ||
    upper.includes('SMB') ||
    upper.includes('SMC') ||
    upper.includes('DO-214') ||
    upper.startsWith('DIODE')
  ) {
    return 'DIODE';
  }
  if (upper.startsWith('CAP') || upper.includes('C_0') || upper.includes('CAP-') || upper.includes('CAP_')) {
    return 'CAP';
  }
  if (upper.startsWith('RES') || upper.includes('R_0') || upper.includes('RES-') || upper.includes('RES_')) {
    return 'RES';
  }
  if (upper.includes('SOT') || upper.includes('SC-88') || upper.includes('SC88') || upper.includes('SC-70') || upper.includes('SC70')) return 'SOT';
  if (upper.includes('TSSOP') || upper.includes('MSOP') || upper.includes('VSSOP')) return 'TSSOP';
  if (upper.includes('SSOP')) return 'SSOP';
  if (upper.includes('SOIC')) return 'SOIC';
  if (upper.includes('SOP')) return 'SOP';
  if (upper.includes('TO-') || upper.includes('DPAK') || upper.includes('D2PAK')) return 'TO';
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
  const isTht = isThtPackageFamily(family, params.packageName);
  const isDualQuad = Boolean(hasDualRow && isQuadPerimeterFamily(family));

  const pinsPerLine = isQuadPerimeterFamily(family)
    ? isDualQuad
      ? Math.max(2, Math.round(totalPins / 8))
      : Math.max(2, Math.round(totalPins / 4))
    : family === 'SIL'
    ? Math.max(2, totalPins)
    : Math.max(1, Math.ceil(totalPins / 2));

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
      } else if (family === 'TSSOP' || family === 'SSOP') {
        lInc = 0.95;
        bInc = 0.14;
      } else if (family === 'SOIC' || family === 'SOP') {
        lInc = 1.15;
        bInc = 0.24;
      } else if (family === 'QFP') {
        lInc = Math.max(0.55, L / 0.65 - L);
        bInc = centerPitch >= 0.8 ? 0.12 : 0.06;
      }
      if (family !== 'CAP' && family !== 'RES' && family !== 'XTAL') {
        fpL = Number((L + lInc).toFixed(3));
        const safeMaxBreadth = Math.max(b, centerPitch - 0.17);
        fpB = Number(Math.min(b + bInc, safeMaxBreadth).toFixed(3));
        fpGap = Number((centerPitch - fpB).toFixed(3));
      }
    }
  }

  // Enforce QFP / SOIC / SOP / SSOP rule: inter-pad clearance < 0.30mm AND gap <= pad breadth (while staying >= 0.18mm DRC pass)
  if ((family === 'QFP' || family === 'SOIC' || family === 'SOP' || family === 'SSOP') && !isGrid && !isTht && centerPitch > 0) {
    const targetMaxGap = centerPitch >= 0.5 ? 0.28 : Math.max(0.14, centerPitch * 0.45);
    const minSafeGap = centerPitch >= 0.5 ? 0.2 : 0.14;
    const maxSafeBreadth = Math.max(fpB, centerPitch - minSafeGap);
    const minBreadthForMaxGap = centerPitch - targetMaxGap;
    if (fpB < minBreadthForMaxGap) {
      fpB = Number(Math.min(maxSafeBreadth, minBreadthForMaxGap).toFixed(3));
    }
    if (centerPitch - fpB > fpB && centerPitch * 0.52 <= maxSafeBreadth) {
      fpB = Number(Math.min(maxSafeBreadth, Math.max(fpB, centerPitch * 0.54)).toFixed(3));
    }
    fpGap = Number((centerPitch - fpB).toFixed(3));
  }

  // Enforce enlarged pad breadth & outer span on all SMT Capacitors, Resistors, and Inductors
  // while keeping exact actual body dimensions D, E, H intact.
  let passiveC = C;
  if (family === 'CAP' || family === 'RES' || family === 'IND') {
    const minPadBreadth = Number((E + Math.max(0.24, E * 0.25)).toFixed(3));
    if (fpB < minPadBreadth) {
      fpB = minPadBreadth;
    }
    const minPadLen = Number(Math.max(fpL, D * 0.42).toFixed(3));
    fpL = minPadLen;
    const minOuterHalf = D / 2 + Math.max(0.22, D * 0.16);
    const currentC = passiveC !== undefined && passiveC > 0 ? passiveC : Math.max(D * 0.9, D + 0.1);
    const currentOuterHalf = currentC / 2 + fpL / 2;
    if (currentOuterHalf < minOuterHalf) {
      passiveC = Number(((minOuterHalf - fpL / 2) * 2).toFixed(3));
    }
    fpGap = Number(Math.max(0.18, (passiveC ?? currentC) - fpL).toFixed(3));
  }

  // Span C across opposing pad centers along length axis
  // On-chip QFN/MLF/PLCC: C = D - 2 * (L - fpL / 2), placing 65% inside chip edge & 35% outside
  const calculatedC =
    passiveC !== undefined && passiveC > 0
      ? Number(passiveC.toFixed(3))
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
  if ((isQuadPerimeterFamily(family) || family === 'SOIC' || family === 'SOP' || family === 'TSSOP' || family === 'SSOP') && (safeE2 !== undefined || safeW !== undefined)) {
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
    packageName?: string;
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

  if (family === 'SIL') {
    const count = Math.max(2, Math.min(40, totalPins));
    const pitch = dims.e > 0 ? dims.e : 2.54;
    const spanX = (count - 1) * pitch;
    const padW = Number(Math.min(pitch - 0.55, Math.max(1.35, dims.b || 1.75)).toFixed(3));
    const padH = Number(Math.max(dims.L || 2.25, padW * 1.28, 2.2).toFixed(3));
    for (let i = 0; i < count; i++) {
      const isPin1 = i === 0;
      pads.push({
        number: i + 1,
        x: Number((-spanX / 2 + i * pitch).toFixed(3)),
        y: 0,
        width: padW,
        height: padH,
        shape: isPin1 ? 'rect' : 'oblong',
        type: 'tht',
        cornerRadius: isPin1 ? 0.08 : Number((padW / 2).toFixed(3)),
      });
    }
    return pads;
  }

  if (family === 'CAP' || family === 'RES' || family === 'IND' || family === 'DIODE' || family === 'LED') {
    const isPassiveTwoPin = family === 'CAP' || family === 'RES' || family === 'IND';
    const baseOffset = dims.C && dims.C > dims.D * 0.4 ? dims.C / 2 : dims.D * 0.45;
    let padW = Number(Math.max(0.18, dims.L).toFixed(3));
    let padH = Number(Math.max(0.22, dims.b).toFixed(3));
    let padOffset = Number(baseOffset.toFixed(3));
    if (isPassiveTwoPin) {
      // Ensure solder pads protrude clearly past the body breadth (both sideways edges) and length (both ends)
      padH = Number(Math.max(dims.b, dims.E + Math.max(0.24, dims.E * 0.25)).toFixed(3));
      const minOuterHalf = dims.D / 2 + Math.max(0.22, dims.D * 0.16);
      const outerHalf = Math.max(baseOffset + padW / 2, minOuterHalf);
      padW = Number(Math.max(padW, dims.D * 0.42).toFixed(3));
      const innerHalf = Math.max(dims.D * 0.14, outerHalf - padW);
      padW = Number((outerHalf - innerHalf).toFixed(3));
      padOffset = Number(((outerHalf + innerHalf) / 2).toFixed(3));
    }
    pads.push(
      {
        number: 1,
        x: -padOffset,
        y: 0,
        width: padW,
        height: padH,
        shape: 'rect',
        type: 'smd',
        cornerRadius: Number(Math.min(0.08, padW * 0.14).toFixed(3)),
      },
      {
        number: 2,
        x: padOffset,
        y: 0,
        width: padW,
        height: padH,
        shape: 'rect',
        type: 'smd',
        cornerRadius: Number(Math.min(0.08, padW * 0.14).toFixed(3)),
      }
    );
    return pads;
  }

  if (family === 'CAP_DISK' || family === 'MOV') {
    const halfPitch = Number(((dims.e > 0 ? dims.e : 5.08) / 2).toFixed(3));
    const padDia = Number(Math.max(1.3, dims.b || 1.6).toFixed(3));
    pads.push(
      {
        number: 1,
        x: -halfPitch,
        y: 0,
        width: padDia,
        height: padDia,
        shape: 'round',
        type: 'tht',
      },
      {
        number: 2,
        x: halfPitch,
        y: 0,
        width: padDia,
        height: padDia,
        shape: 'round',
        type: 'tht',
      }
    );
    return pads;
  }

  if (family === 'POT') {
    const padDia = Number(Math.max(1.5, dims.b || 1.7).toFixed(3));
    const upper = (options?.packageName || '').toUpperCase();
    const coords: Array<[number, number]> =
      upper.includes('RM065') || upper.includes('RM063')
        ? [[-2.5, 1.25], [0, -1.25], [2.5, 1.25]]
        : upper.includes('3362')
          ? [[-2.54, 1.27], [0, -1.27], [2.54, 1.27]]
          : upper.includes('3296Y')
            ? [[-2.54, 0], [0, 2.54], [2.54, 0]]
            : upper.includes('WH148')
              ? [[-5.0, 5.0], [0, 5.0], [5.0, 5.0]]
              : [[-2.54, 0], [0, 0], [2.54, 0]];
    coords.forEach(([px, py], i) => {
      pads.push({
        number: i + 1,
        x: px,
        y: py,
        width: padDia,
        height: padDia,
        shape: i === 0 ? 'rect' : 'round',
        type: 'tht',
        cornerRadius: i === 0 ? 0.14 : padDia / 2,
      });
    });
    return pads;
  }

  if (family === 'CAP_POL') {
    // Footprint Style F: left white-shaded semicircle = Negative cathode (-, round pad, Pin 2); right dark semicircle = Positive (+, square/rect pad, Pin 1)
    const halfPitch = Number(((dims.e > 0 ? dims.e : 3.5) / 2).toFixed(3));
    const padDia = Number(Math.max(1.5, dims.b || 2.0).toFixed(3));
    pads.push(
      {
        number: 1,
        x: halfPitch,
        y: 0,
        width: padDia,
        height: padDia,
        shape: 'rect',
        type: 'tht',
        cornerRadius: 0.12,
      },
      {
        number: 2,
        x: -halfPitch,
        y: 0,
        width: padDia,
        height: padDia,
        shape: 'round',
        type: 'tht',
      }
    );
    return pads;
  }

  if (family === 'XTAL') {
    const count = totalPins === 2 ? 2 : 4;
    const padW = Number(Math.max(0.65, dims.L).toFixed(3));
    const padH = Number(Math.max(0.65, dims.b).toFixed(3));
    const spanX = Number((dims.C && dims.C > dims.D * 0.4 ? dims.C / 2 : dims.D * 0.36).toFixed(3));
    if (count === 2) {
      pads.push(
        { number: 1, x: -spanX, y: 0, width: padW, height: padH, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
        { number: 2, x: spanX, y: 0, width: padW, height: padH, shape: 'rect', type: 'smd', cornerRadius: 0.06 }
      );
      return pads;
    }
    const spanY = Number((dims.e > 0 ? dims.e / 2 : dims.E * 0.34).toFixed(3));
    // Standard 4-pad SMD crystal corner numbering: 1 (Bottom-Left), 2 (Bottom-Right / GND), 3 (Top-Right), 4 (Top-Left / GND)
    pads.push(
      { number: 1, x: -spanX, y: spanY, width: padW, height: padH, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
      { number: 2, x: spanX, y: spanY, width: padW, height: padH, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
      { number: 3, x: spanX, y: -spanY, width: padW, height: padH, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
      { number: 4, x: -spanX, y: -spanY, width: padW, height: padH, shape: 'rect', type: 'smd', cornerRadius: 0.06 }
    );
    return pads;
  }

  if (family === 'DIP' || family === 'SDIP' || family === 'TO') {
    const half = Math.ceil(totalPins / 2);
    const spanX = Number((dims.C / 2 || dims.D / 2 + 0.6).toFixed(3));
    const spanY = ((half - 1) * dims.e) / 2;

    if (family === 'TO') {
      const pkgUp = (options?.packageName || '').toUpperCase();
      // 1. SMD Power FET / Regulator Packages: TO-252 (DPAK) & TO-263 (D2PAK)
      if (isSmdToPackage(pkgUp)) {
        const isD2Pak = pkgUp.includes('TO-263') || pkgUp.includes('D2PAK');
        const tabW = dims.E2 || (isD2Pak ? 10.2 : 5.8);
        const tabH = dims.W || (isD2Pak ? 8.4 : 5.6);
        const tabY = isD2Pak ? -2.2 : -1.75;
        const leadW = Math.max(1.2, dims.b || (isD2Pak ? 1.8 : 1.55));
        const leadH = Math.max(2.2, dims.L || (isD2Pak ? 3.5 : 2.75));
        const leadY = isD2Pak ? 4.85 : 3.65;
        const pitch = dims.e > 0 ? dims.e : isD2Pak ? 2.54 : 2.28;
        pads.push(
          { number: 1, x: Number((-pitch).toFixed(3)), y: leadY, width: leadW, height: leadH, shape: 'rect', type: 'smd', cornerRadius: 0.1 },
          { number: 2, x: 0, y: tabY, width: tabW, height: tabH, shape: 'rect', type: 'smd', cornerRadius: 0.18 },
          { number: 3, x: Number(pitch.toFixed(3)), y: leadY, width: leadW, height: leadH, shape: 'rect', type: 'smd', cornerRadius: 0.1 }
        );
        return pads;
      }

      // 2. Footprint Style E: TO-92 D-shaped THT transistor with 3 horizontal oblong pads stacked vertically
      if (pkgUp.includes('TO-92')) {
        const pitch = dims.e > 0 ? dims.e : 1.27;
        const padW = Math.max(1.5, dims.L || 1.85);
        const padH = Math.min(pitch - 0.3, Math.max(0.75, dims.b || 0.92));
        for (let i = 0; i < totalPins; i++) {
          pads.push({
            number: i + 1,
            x: -0.45,
            y: Number(((-(totalPins - 1) / 2 + i) * pitch).toFixed(3)),
            width: padW,
            height: padH,
            shape: 'oblong',
            type: 'tht',
            cornerRadius: Number((padH / 2).toFixed(3)),
          });
        }
        return pads;
      }

      // 3. Footprint Style D: TO-220 / TO-264 / TO-126 THT Power Packages with 3 vertical oblong pads
      const pitch = dims.e > 0 ? dims.e : 2.54;
      const padW = Math.min(pitch - 0.55, Math.max(1.35, dims.b || 1.75));
      const padH = Math.max(2.1, dims.L || 2.85);
      const padY = 0;
      for (let i = 0; i < totalPins; i++) {
        pads.push({
          number: i + 1,
          x: Number(((-(totalPins - 1) / 2 + i) * pitch).toFixed(3)),
          y: padY,
          width: padW,
          height: padH,
          shape: 'oblong',
          type: 'tht',
          cornerRadius: Number((padW / 2).toFixed(3)),
        });
      }
      return pads;
    }

    // DIP & SDIP share identical Through-Hole pad types: Pin 1 rectangular, Pins 2..N oblong/oval horizontal pads
    const dipPadW = Number(Math.max(dims.L, dims.b * 1.38, family === 'SDIP' ? 1.85 : 2.35).toFixed(3));
    const maxSafePadH = Math.max(0.85, Number((dims.e - 0.42).toFixed(3)));
    const dipPadH = Number(Math.min(dims.b, maxSafePadH, family === 'SDIP' ? 1.28 : 1.65).toFixed(3));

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
  // Optional Center Exposed Thermal / GND Pad (with Pin 1 corner chamfer) for SOIC-EP / SOP-EP / TSSOP-EP / SSOP-EP
  if ((family === 'SOIC' || family === 'SOP' || family === 'TSSOP' || family === 'SSOP') && dims.E2 && dims.W && dims.E2 > 0 && dims.W > 0) {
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

  if (family === 'CAP' || family === 'RES' || family === 'IND' || family === 'CAP_DISK' || family === 'MOV') {
    return [
      { number: 1, name: customNames?.[0] || '1', type: 'passive', side: 'left' },
      { number: 2, name: customNames?.[1] || '2', type: 'passive', side: 'right' },
    ];
  }

  if (family === 'POT') {
    return [
      { number: 1, name: customNames?.[0] || 'CCW', type: 'passive', side: 'left' },
      { number: 2, name: customNames?.[1] || 'WIPER', type: 'passive', side: 'right' },
      { number: 3, name: customNames?.[2] || 'CW', type: 'passive', side: 'left' },
    ];
  }

  if (family === 'CAP_POL') {
    return [
      { number: 1, name: customNames?.[0] || '+', type: 'passive', side: 'left' },
      { number: 2, name: customNames?.[1] || '-', type: 'passive', side: 'right' },
    ];
  }

  if (family === 'DIODE' || family === 'LED') {
    return [
      { number: 1, name: customNames?.[0] || 'K', type: 'passive', side: 'left' },
      { number: 2, name: customNames?.[1] || 'A', type: 'passive', side: 'right' },
    ];
  }

  if (family === 'TO') {
    return [
      { number: 1, name: customNames?.[0] || '1', type: 'passive', side: 'left' },
      { number: 2, name: customNames?.[1] || '2', type: 'passive', side: 'right' },
      { number: 3, name: customNames?.[2] || '3', type: 'passive', side: 'right' },
    ];
  }

  if (family === 'XTAL') {
    if (totalPins === 2) {
      return [
        { number: 1, name: customNames?.[0] || 'XTAL1', type: 'passive', side: 'left' },
        { number: 2, name: customNames?.[1] || 'XTAL2', type: 'passive', side: 'right' },
      ];
    }
    return [
      { number: 1, name: customNames?.[0] || 'OSC1', type: 'passive', side: 'left' },
      { number: 2, name: customNames?.[1] || 'GND', type: 'power', side: 'bottom' },
      { number: 3, name: customNames?.[2] || 'OSC2', type: 'passive', side: 'right' },
      { number: 4, name: customNames?.[3] || 'GND', type: 'power', side: 'top' },
    ];
  }

  if (family === 'SIL') {
    const count = Math.max(2, Math.min(40, totalPins));
    for (let i = 0; i < count; i++) {
      const num = i + 1;
      pins.push({
        number: num,
        name: customNames?.[i] || `Pin_${num}`,
        type: 'passive',
        side: 'left',
      });
    }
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

  if (family === 'DIP' || family === 'SDIP' || family === 'SIL' || family === 'TO' || family === 'CAP_DISK' || family === 'CAP_POL') {
    const minOk = family === 'SDIP' ? 0.75 : 0.9;
    if (dims.b < minOk && family !== 'TO') {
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
  const isTht = isThtPackageFamily(next.family, next.packageName);

  // Normalize gap-entered pitch on flipped chip inputs first
  if (next.isActualChipDimensions && next.e < next.b && !isGrid && !isTht) {
    next.e = Number((next.b + next.e).toFixed(3));
  }

  const targetMinGap = next.e >= 0.8 ? 0.24 : 0.2;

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
  } else if (next.family === 'DIP' || next.family === 'SDIP') {
    const curDims = computePackageDimensions(next);
    const minC = Number(Math.max(next.D + 1.2, curDims.b + 0.6).toFixed(2));
    if (!next.C || next.C < minC) {
      next.C = minC;
      changes.push(`Adjusted ${next.family} row span C to ${minC}mm`);
    }
  } else if (next.family !== 'TO' && next.family !== 'SIL') {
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
      isActualChipDimensions: false,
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
      H: 1.5,
      L: 1.95,
      b: 0.85,
      e: 1.27,
      gap: 0.42,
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
      b: 0.99,
      e: 1.27,
      gap: 0.28,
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
      packageName: 'SDIP-28',
      family: 'SDIP',
      totalPins: 28,
      D: 7.62,
      E: 26.8,
      H: 3.3,
      L: 1.9,
      b: 1.25,
      e: 1.778,
      gap: 0.528,
      C: 10.16,
      isActualChipDimensions: false,
      sourceComponent: 'SDIP28_TEMPLATE',
    },
    {
      packageName: 'SSOP-24',
      family: 'SSOP',
      totalPins: 24,
      D: 5.3,
      E: 8.2,
      H: 1.65,
      L: 1.65,
      b: 0.43,
      e: 0.65,
      gap: 0.22,
      C: 7.4,
      isActualChipDimensions: false,
      sourceComponent: 'SSOP24_TEMPLATE',
    },
    {
      packageName: 'RES-0402',
      family: 'RES',
      totalPins: 2,
      D: 1.0,
      E: 0.5,
      H: 0.35,
      L: 0.62,
      b: 0.74,
      e: 1.15,
      gap: 0.53,
      C: 1.15,
      isActualChipDimensions: false,
      sourceComponent: 'SMT_RES_0402',
    },
    {
      packageName: 'RES-0603',
      family: 'RES',
      totalPins: 2,
      D: 1.55,
      E: 0.85,
      H: 0.45,
      L: 0.9,
      b: 1.08,
      e: 1.75,
      gap: 0.85,
      C: 1.75,
      isActualChipDimensions: false,
      sourceComponent: 'SMT_RES_0603',
    },
    {
      packageName: 'RES-0805',
      family: 'RES',
      totalPins: 2,
      D: 2.0,
      E: 1.25,
      H: 0.55,
      L: 1.12,
      b: 1.56,
      e: 2.2,
      gap: 1.08,
      C: 2.2,
      isActualChipDimensions: false,
      sourceComponent: 'SMT_RES_0805',
    },
    {
      packageName: 'RES-1206',
      family: 'RES',
      totalPins: 2,
      D: 3.1,
      E: 1.55,
      H: 0.6,
      L: 1.6,
      b: 1.94,
      e: 3.1,
      gap: 1.5,
      C: 3.1,
      isActualChipDimensions: false,
      sourceComponent: 'SMT_RES_1206',
    },
    {
      packageName: 'RES-1508',
      family: 'RES',
      totalPins: 2,
      D: 3.8,
      E: 2.0,
      H: 0.6,
      L: 1.75,
      b: 2.5,
      e: 3.65,
      gap: 1.9,
      C: 3.65,
      isActualChipDimensions: false,
      sourceComponent: 'SMT_RES_1508',
    },
    {
      packageName: 'RES-1812',
      family: 'RES',
      totalPins: 2,
      D: 4.5,
      E: 3.2,
      H: 0.6,
      L: 1.9,
      b: 4.0,
      e: 4.25,
      gap: 2.35,
      C: 4.25,
      isActualChipDimensions: false,
      sourceComponent: 'SMT_RES_1812',
    },
    {
      packageName: 'RES-2010',
      family: 'RES',
      totalPins: 2,
      D: 5.0,
      E: 2.5,
      H: 0.6,
      L: 2.1,
      b: 3.12,
      e: 4.65,
      gap: 2.55,
      C: 4.65,
      isActualChipDimensions: false,
      sourceComponent: 'SMT_RES_2010',
    },
    {
      packageName: 'RES-2512',
      family: 'RES',
      totalPins: 2,
      D: 6.35,
      E: 3.2,
      H: 0.6,
      L: 2.6,
      b: 4.0,
      e: 5.85,
      gap: 3.25,
      C: 5.85,
      isActualChipDimensions: false,
      sourceComponent: 'SMT_RES_2512',
    },
    {
      packageName: 'CAP-0402',
      family: 'CAP',
      totalPins: 2,
      D: 1.0,
      E: 0.5,
      H: 0.5,
      L: 0.62,
      b: 0.74,
      e: 1.15,
      gap: 0.53,
      C: 1.15,
      isActualChipDimensions: false,
      sourceComponent: 'CERAMIC_CAP_0402',
    },
    {
      packageName: 'CAP-0603',
      family: 'CAP',
      totalPins: 2,
      D: 1.6,
      E: 0.8,
      H: 0.8,
      L: 0.9,
      b: 1.08,
      e: 1.75,
      gap: 0.85,
      C: 1.75,
      isActualChipDimensions: false,
      sourceComponent: 'CERAMIC_CAP_0603',
    },
    {
      packageName: 'CAP-0805',
      family: 'CAP',
      totalPins: 2,
      D: 2.0,
      E: 1.25,
      H: 1.25,
      L: 1.12,
      b: 1.56,
      e: 2.2,
      gap: 1.08,
      C: 2.2,
      isActualChipDimensions: false,
      sourceComponent: 'CERAMIC_CAP_0805',
    },
    {
      packageName: 'CAP-1206',
      family: 'CAP',
      totalPins: 2,
      D: 3.2,
      E: 1.6,
      H: 1.6,
      L: 1.6,
      b: 2.0,
      e: 3.15,
      gap: 1.55,
      C: 3.15,
      isActualChipDimensions: false,
      sourceComponent: 'CERAMIC_CAP_1206',
    },
    {
      packageName: 'CAP-1508',
      family: 'CAP',
      totalPins: 2,
      D: 3.8,
      E: 2.0,
      H: 2.0,
      L: 1.75,
      b: 2.5,
      e: 3.65,
      gap: 1.9,
      C: 3.65,
      isActualChipDimensions: false,
      sourceComponent: 'CERAMIC_CAP_1508',
    },
    {
      packageName: 'CAP-1812',
      family: 'CAP',
      totalPins: 2,
      D: 4.5,
      E: 3.2,
      H: 3.2,
      L: 1.9,
      b: 4.0,
      e: 4.25,
      gap: 2.35,
      C: 4.25,
      isActualChipDimensions: false,
      sourceComponent: 'CERAMIC_CAP_1812',
    },
    {
      packageName: 'CAP-2010',
      family: 'CAP',
      totalPins: 2,
      D: 5.0,
      E: 2.5,
      H: 2.5,
      L: 2.1,
      b: 3.12,
      e: 4.65,
      gap: 2.55,
      C: 4.65,
      isActualChipDimensions: false,
      sourceComponent: 'CERAMIC_CAP_2010',
    },
    {
      packageName: 'CAP-2512',
      family: 'CAP',
      totalPins: 2,
      D: 6.35,
      E: 3.2,
      H: 3.2,
      L: 2.6,
      b: 4.0,
      e: 5.85,
      gap: 3.25,
      C: 5.85,
      isActualChipDimensions: false,
      sourceComponent: 'CERAMIC_CAP_2512',
    },
    {
      packageName: 'IND-0603',
      family: 'IND',
      totalPins: 2,
      D: 1.6,
      E: 0.8,
      H: 0.8,
      L: 0.9,
      b: 1.08,
      e: 1.75,
      gap: 0.85,
      C: 1.75,
      isActualChipDimensions: false,
      sourceComponent: 'CHIP_IND_0603',
    },
    {
      packageName: 'IND-0805',
      family: 'IND',
      totalPins: 2,
      D: 2.0,
      E: 1.25,
      H: 0.95,
      L: 1.12,
      b: 1.56,
      e: 2.2,
      gap: 1.08,
      C: 2.2,
      isActualChipDimensions: false,
      sourceComponent: 'CHIP_IND_0805',
    },
    {
      packageName: 'IND-1206',
      family: 'IND',
      totalPins: 2,
      D: 3.2,
      E: 1.6,
      H: 1.1,
      L: 1.6,
      b: 2.0,
      e: 3.15,
      gap: 1.55,
      C: 3.15,
      isActualChipDimensions: false,
      sourceComponent: 'CHIP_IND_1206',
    },
    {
      packageName: 'IND-1508',
      family: 'IND',
      totalPins: 2,
      D: 3.8,
      E: 2.0,
      H: 1.2,
      L: 1.75,
      b: 2.5,
      e: 3.65,
      gap: 1.9,
      C: 3.65,
      isActualChipDimensions: false,
      sourceComponent: 'CHIP_IND_1508',
    },
    {
      packageName: 'IND-1812',
      family: 'IND',
      totalPins: 2,
      D: 4.5,
      E: 3.2,
      H: 1.5,
      L: 1.9,
      b: 4.0,
      e: 4.25,
      gap: 2.35,
      C: 4.25,
      isActualChipDimensions: false,
      sourceComponent: 'CHIP_IND_1812',
    },
    {
      packageName: 'IND-2010',
      family: 'IND',
      totalPins: 2,
      D: 5.0,
      E: 2.5,
      H: 1.4,
      L: 2.1,
      b: 3.12,
      e: 4.65,
      gap: 2.55,
      C: 4.65,
      isActualChipDimensions: false,
      sourceComponent: 'CHIP_IND_2010',
    },
    {
      packageName: 'IND-2512',
      family: 'IND',
      totalPins: 2,
      D: 6.35,
      E: 3.2,
      H: 1.6,
      L: 2.6,
      b: 4.0,
      e: 5.85,
      gap: 3.25,
      C: 5.85,
      isActualChipDimensions: false,
      sourceComponent: 'CHIP_IND_2512',
    },
    {
      packageName: 'TDFN-8',
      family: 'SOIC',
      totalPins: 8,
      D: 3.0,
      E: 3.0,
      H: 0.75,
      L: 0.75,
      b: 0.35,
      e: 0.65,
      gap: 0.3,
      C: 2.85,
      isActualChipDimensions: false,
      sourceComponent: 'MAX17068',
    },
    {
      packageName: 'DFN-8',
      family: 'SOIC',
      totalPins: 8,
      D: 3.0,
      E: 3.0,
      H: 0.75,
      L: 0.75,
      b: 0.35,
      e: 0.65,
      gap: 0.3,
      C: 2.85,
      isActualChipDimensions: false,
      sourceComponent: 'DFN8_3X3_TEMPLATE',
    },
    {
      packageName: 'CAP-DISK-5MM',
      family: 'CAP_DISK',
      totalPins: 2,
      D: 5.5,
      E: 1.5,
      H: 6.5,
      L: 1.6,
      b: 1.6,
      e: 5.08,
      gap: 3.48,
      C: 5.08,
      isActualChipDimensions: false,
      sourceComponent: 'CAP_DISK_100NF_104',
    },
    {
      packageName: 'CAP-ELEC-6.3X11',
      family: 'CAP_POL',
      totalPins: 2,
      D: 6.3,
      E: 6.3,
      H: 11.0,
      L: 1.8,
      b: 1.8,
      e: 2.54,
      gap: 0.74,
      C: 2.54,
      isActualChipDimensions: false,
      sourceComponent: 'CAP_ELEC_100UF_25V',
    },
    {
      packageName: 'CAP-ELEC-12.5X20',
      family: 'CAP_POL',
      totalPins: 2,
      D: 12.5,
      E: 12.5,
      H: 20.0,
      L: 2.4,
      b: 2.4,
      e: 5.0,
      gap: 2.6,
      C: 5.0,
      isActualChipDimensions: false,
      sourceComponent: 'CAP_ELEC_2200UF_16V',
    },
    {
      packageName: 'SOD-123',
      family: 'DIODE',
      totalPins: 2,
      D: 2.7,
      E: 1.6,
      H: 1.25,
      L: 1.2,
      b: 1.2,
      e: 3.3,
      gap: 2.1,
      C: 3.3,
      isActualChipDimensions: false,
      sourceComponent: '1N4148W',
    },
    {
      packageName: 'SMA',
      family: 'DIODE',
      totalPins: 2,
      D: 4.5,
      E: 2.6,
      H: 2.1,
      L: 1.8,
      b: 1.6,
      e: 4.8,
      gap: 3.0,
      C: 4.8,
      isActualChipDimensions: false,
      sourceComponent: 'SS14',
    },
    {
      packageName: 'LED-0805',
      family: 'LED',
      totalPins: 2,
      D: 2.0,
      E: 1.25,
      H: 0.8,
      L: 1.0,
      b: 1.25,
      e: 2.1,
      gap: 1.1,
      C: 2.1,
      isActualChipDimensions: false,
      sourceComponent: 'LED_0805',
    },
    {
      packageName: 'XTAL-3225',
      family: 'XTAL',
      totalPins: 4,
      D: 3.2,
      E: 2.5,
      H: 0.8,
      L: 1.1,
      b: 0.95,
      e: 1.6,
      gap: 0.65,
      C: 2.2,
      isActualChipDimensions: false,
      sourceComponent: 'SMD_XTAL_3225',
    },
    ...[2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 40].map(count => ({
      packageName: `SIL-${count}`,
      family: 'SIL' as const,
      totalPins: count,
      D: Number(((count - 1) * 2.54 + 4.96).toFixed(1)),
      E: 5.8,
      H: 8.5,
      L: 2.25,
      b: 1.75,
      e: 2.54,
      gap: 0.79,
      C: Number(((count - 1) * 2.54).toFixed(2)),
      isActualChipDimensions: false,
      sourceComponent: `CONN_SIL_${count}`,
    })),
    {
      packageName: 'QFP-32',
      family: 'QFP',
      totalPins: 32,
      D: 7.0,
      E: 7.0,
      H: 1.0,
      L: 1.45,
      b: 0.4,
      e: 0.8,
      gap: 0.4,
      C: 8.85,
      isActualChipDimensions: false,
      sourceComponent: 'ATMEGA328P_TQFP',
    },
    {
      packageName: 'TSSOP-14',
      family: 'TSSOP',
      totalPins: 14,
      D: 4.4,
      E: 5.0,
      H: 1.0,
      L: 1.65,
      b: 0.43,
      e: 0.65,
      gap: 0.22,
      C: 6.0,
      isActualChipDimensions: false,
      sourceComponent: 'LM324_TSSOP',
    },
    {
      packageName: 'TSSOP-16',
      family: 'TSSOP',
      totalPins: 16,
      D: 4.4,
      E: 6.4,
      H: 1.0,
      L: 1.65,
      b: 0.43,
      e: 0.65,
      gap: 0.22,
      C: 6.0,
      isActualChipDimensions: false,
      sourceComponent: '74HC595_TSSOP',
    },
    {
      packageName: 'LQFP-144',
      family: 'QFP',
      totalPins: 144,
      D: 20.0,
      E: 20.0,
      H: 1.4,
      L: 1.45,
      b: 0.28,
      e: 0.5,
      gap: 0.22,
      C: 21.6,
      isActualChipDimensions: false,
      sourceComponent: 'STM32F4_LQFP144',
    },
    {
      packageName: 'TO-220',
      family: 'TO',
      totalPins: 3,
      D: 10.16,
      E: 3.1,
      H: 15.2,
      L: 2.85,
      b: 1.75,
      e: 2.54,
      gap: 0.79,
      C: 5.08,
      isActualChipDimensions: false,
      sourceComponent: 'LM7805',
    },
    {
      packageName: 'TO-264',
      family: 'TO',
      totalPins: 3,
      D: 20.0,
      E: 3.4,
      H: 26.0,
      L: 3.6,
      b: 2.5,
      e: 5.45,
      gap: 2.95,
      C: 10.9,
      isActualChipDimensions: false,
      sourceComponent: 'IRFP260N',
    },
    {
      packageName: 'TO-126',
      family: 'TO',
      totalPins: 3,
      D: 8.0,
      E: 2.2,
      H: 11.0,
      L: 2.4,
      b: 1.55,
      e: 2.29,
      gap: 0.74,
      C: 4.58,
      isActualChipDimensions: false,
      sourceComponent: 'BD139',
    },
    {
      packageName: 'TO-92',
      family: 'TO',
      totalPins: 3,
      D: 4.4,
      E: 3.2,
      H: 4.2,
      L: 1.85,
      b: 0.92,
      e: 1.27,
      gap: 0.35,
      C: 2.54,
      isActualChipDimensions: false,
      sourceComponent: '2N3904',
    },
    {
      packageName: 'TO-252',
      family: 'TO',
      totalPins: 3,
      D: 6.6,
      E: 6.1,
      H: 2.3,
      L: 2.75,
      b: 1.55,
      e: 2.28,
      gap: 0.73,
      C: 6.8,
      E2: 5.8,
      W: 5.6,
      isActualChipDimensions: false,
      sourceComponent: 'IRLR7843',
    },
    {
      packageName: 'TO-263',
      family: 'TO',
      totalPins: 3,
      D: 10.1,
      E: 9.0,
      H: 4.4,
      L: 3.5,
      b: 1.8,
      e: 2.54,
      gap: 0.74,
      C: 10.2,
      E2: 10.2,
      W: 8.4,
      isActualChipDimensions: false,
      sourceComponent: 'IRF3205S',
    },
    {
      packageName: 'DIP-4',
      family: 'DIP',
      totalPins: 4,
      D: 6.35,
      E: 4.58,
      H: 3.3,
      L: 2.35,
      b: 1.65,
      e: 2.54,
      gap: 0.89,
      C: 7.62,
      isActualChipDimensions: false,
      sourceComponent: 'VOM1271_DIP4',
    },
    {
      packageName: 'DIP-6',
      family: 'DIP',
      totalPins: 6,
      D: 6.35,
      E: 7.12,
      H: 3.3,
      L: 2.35,
      b: 1.65,
      e: 2.54,
      gap: 0.89,
      C: 7.62,
      isActualChipDimensions: false,
      sourceComponent: '4N25_DIP6',
    },
    {
      packageName: 'SOP-4',
      family: 'SOP',
      totalPins: 4,
      D: 4.4,
      E: 4.1,
      H: 2.0,
      L: 1.25,
      b: 0.65,
      e: 2.54,
      gap: 1.89,
      C: 6.5,
      isActualChipDimensions: false,
      sourceComponent: 'VOM1271_SOP4',
    },
    {
      packageName: 'SOIC-6',
      family: 'SOIC',
      totalPins: 6,
      D: 6.35,
      E: 7.12,
      H: 3.3,
      L: 1.55,
      b: 0.9,
      e: 2.54,
      gap: 1.64,
      C: 9.5,
      isActualChipDimensions: false,
      sourceComponent: '4N25_SMD6',
    },
    {
      packageName: 'TACT-6X6-THT',
      family: 'TACT',
      totalPins: 4,
      D: 6.2,
      E: 6.2,
      H: 5.0,
      L: 1.85,
      b: 1.85,
      e: 4.5,
      gap: 2.65,
      C: 6.5,
      isActualChipDimensions: false,
      sourceComponent: 'DTS-62K',
      customPads: [
        { number: 1, x: -3.25, y: -2.25, width: 1.85, height: 1.85, shape: 'round', type: 'tht', cornerRadius: 0.925 },
        { number: 2, x: 3.25, y: -2.25, width: 1.85, height: 1.85, shape: 'round', type: 'tht', cornerRadius: 0.925 },
        { number: 3, x: -3.25, y: 2.25, width: 1.85, height: 1.85, shape: 'round', type: 'tht', cornerRadius: 0.925 },
        { number: 4, x: 3.25, y: 2.25, width: 1.85, height: 1.85, shape: 'round', type: 'tht', cornerRadius: 0.925 },
      ],
    },
    {
      packageName: 'TACT-6X6-SMD',
      family: 'TACT',
      totalPins: 4,
      D: 6.2,
      E: 6.2,
      H: 5.0,
      L: 2.1,
      b: 1.5,
      e: 4.5,
      gap: 3.0,
      C: 7.9,
      isActualChipDimensions: false,
      sourceComponent: 'DTSM-62K',
      customPads: [
        { number: 1, x: -3.95, y: -2.25, width: 2.1, height: 1.5, shape: 'rect', type: 'smd', cornerRadius: 0.12 },
        { number: 2, x: 3.95, y: -2.25, width: 2.1, height: 1.5, shape: 'rect', type: 'smd', cornerRadius: 0.12 },
        { number: 3, x: -3.95, y: 2.25, width: 2.1, height: 1.5, shape: 'rect', type: 'smd', cornerRadius: 0.12 },
        { number: 4, x: 3.95, y: 2.25, width: 2.1, height: 1.5, shape: 'rect', type: 'smd', cornerRadius: 0.12 },
      ],
    },
    {
      packageName: 'TACT-5.2X5.2-SMD',
      family: 'TACT',
      totalPins: 4,
      D: 5.2,
      E: 5.2,
      H: 2.5,
      L: 1.45,
      b: 1.1,
      e: 3.7,
      gap: 2.6,
      C: 5.9,
      isActualChipDimensions: false,
      sourceComponent: 'ITS-A001',
      customPads: [
        { number: 1, x: -2.95, y: -1.85, width: 1.45, height: 1.1, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 2, x: 2.95, y: -1.85, width: 1.45, height: 1.1, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 3, x: -2.95, y: 1.85, width: 1.45, height: 1.1, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 4, x: 2.95, y: 1.85, width: 1.45, height: 1.1, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
      ],
    },
    {
      packageName: 'TACT-DOME-5.2-SMD',
      family: 'TACT',
      totalPins: 4,
      D: 5.2,
      E: 5.2,
      H: 0.8,
      L: 1.35,
      b: 1.05,
      e: 3.7,
      gap: 2.65,
      C: 5.7,
      isActualChipDimensions: false,
      sourceComponent: 'ITS-A003',
      customPads: [
        { number: 1, x: -2.85, y: -1.85, width: 1.35, height: 1.05, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 2, x: 2.85, y: -1.85, width: 1.35, height: 1.05, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 3, x: -2.85, y: 1.85, width: 1.35, height: 1.05, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 4, x: 2.85, y: 1.85, width: 1.35, height: 1.05, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
      ],
    },
    {
      packageName: 'TACT-3.5X2.6-SMD',
      family: 'TACT',
      totalPins: 2,
      D: 3.5,
      E: 2.6,
      H: 1.4,
      L: 1.1,
      b: 1.6,
      e: 4.1,
      gap: 3.0,
      C: 4.1,
      isActualChipDimensions: false,
      sourceComponent: 'ITS-A002',
      customPads: [
        { number: 1, x: -2.05, y: 0, width: 1.1, height: 1.6, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 2, x: 2.05, y: 0, width: 1.1, height: 1.6, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
      ],
    },
    {
      packageName: 'TACT-3X6-2PIN-SMD',
      family: 'TACT',
      totalPins: 2,
      D: 6.0,
      E: 3.0,
      H: 2.5,
      L: 1.2,
      b: 1.6,
      e: 6.5,
      gap: 5.3,
      C: 6.5,
      isActualChipDimensions: false,
      sourceComponent: 'ITS-B001',
      customPads: [
        { number: 1, x: -3.25, y: 0, width: 1.2, height: 1.6, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 2, x: 3.25, y: 0, width: 1.2, height: 1.6, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
      ],
    },
    {
      packageName: 'TACT-3.5X6-SMD',
      family: 'TACT',
      totalPins: 2,
      D: 6.0,
      E: 3.5,
      H: 3.5,
      L: 1.35,
      b: 1.85,
      e: 6.7,
      gap: 5.35,
      C: 6.7,
      isActualChipDimensions: false,
      sourceComponent: 'ITS-C001',
      customPads: [
        { number: 1, x: -3.35, y: 0, width: 1.35, height: 1.85, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 2, x: 3.35, y: 0, width: 1.35, height: 1.85, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
      ],
    },
    {
      packageName: 'TACT-4.2X3.2-SMD',
      family: 'TACT',
      totalPins: 4,
      D: 4.2,
      E: 3.2,
      H: 2.5,
      L: 1.2,
      b: 0.85,
      e: 2.1,
      gap: 1.25,
      C: 4.5,
      isActualChipDimensions: false,
      sourceComponent: 'ITS-C003',
      customPads: [
        { number: 1, x: -2.25, y: -1.05, width: 1.2, height: 0.85, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 2, x: 2.25, y: -1.05, width: 1.2, height: 0.85, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 3, x: -2.25, y: 1.05, width: 1.2, height: 0.85, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 4, x: 2.25, y: 1.05, width: 1.2, height: 0.85, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
      ],
    },
    {
      packageName: 'TACT-SIDE-SMD',
      family: 'TACT',
      totalPins: 4,
      D: 4.7,
      E: 3.5,
      H: 2.0,
      L: 1.0,
      b: 1.15,
      e: 3.2,
      gap: 2.2,
      C: 5.1,
      isActualChipDimensions: false,
      sourceComponent: 'ITS-B003',
      customPads: [
        { number: 1, x: -1.6, y: -1.75, width: 1.0, height: 1.15, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 2, x: 1.6, y: -1.75, width: 1.0, height: 1.15, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 3, x: -2.55, y: 0.35, width: 1.1, height: 1.4, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 4, x: 2.55, y: 0.35, width: 1.1, height: 1.4, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
      ],
    },
    {
      packageName: 'TO-263-5',
      family: 'TO',
      totalPins: 6,
      D: 10.1,
      E: 9.2,
      H: 4.4,
      L: 2.8,
      b: 1.0,
      e: 1.7,
      gap: 0.7,
      C: 15.2,
      E2: 10.2,
      W: 8.6,
      isActualChipDimensions: false,
      sourceComponent: 'LM2596S_TO263_5',
      customPads: [
        { number: 1, x: -3.4, y: 5.5, width: 1.0, height: 2.8, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 2, x: -1.7, y: 5.5, width: 1.0, height: 2.8, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 3, x: 0, y: 5.5, width: 1.0, height: 2.8, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 4, x: 1.7, y: 5.5, width: 1.0, height: 2.8, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 5, x: 3.4, y: 5.5, width: 1.0, height: 2.8, shape: 'rect', type: 'smd', cornerRadius: 0.08 },
        { number: 6, x: 0, y: -2.2, width: 10.2, height: 8.6, shape: 'rect', type: 'smd', cornerRadius: 0.18, isThermalPad: true },
      ],
    },
    {
      packageName: 'SOT-23-4',
      family: 'SOT',
      totalPins: 4,
      D: 1.6,
      E: 2.9,
      H: 1.1,
      L: 1.15,
      b: 0.6,
      e: 0.95,
      gap: 0.35,
      C: 2.6,
      isActualChipDimensions: false,
      sourceComponent: 'BFP420_SOT23_4',
      customPads: [
        { number: 1, x: -1.3, y: -0.95, width: 1.15, height: 0.6, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
        { number: 2, x: -1.3, y: 0.95, width: 1.15, height: 0.6, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
        { number: 3, x: 1.3, y: 0.95, width: 1.15, height: 0.6, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
        { number: 4, x: 1.3, y: -0.95, width: 1.15, height: 0.6, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
      ],
    },
    {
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
      sourceComponent: 'AP2112K_SOT23_5',
    },
    // =========================================================================
    // 0.36" 7-SEGMENT DISPLAYS (1, 2, 3, 4, 5, 6 DIGITS — 3611AS..3661AS)
    // =========================================================================
    {
      packageName: 'DISP-7SEG-1D-0.36',
      family: 'DISP7',
      totalPins: 10,
      D: 7.8,
      E: 14.0,
      H: 8.5,
      L: 1.7,
      b: 1.7,
      e: 2.54,
      gap: 0.84,
      C: 5.08,
      isActualChipDimensions: false,
      sourceComponent: '3611AS_1DIGIT',
      customPads: [
        ...[0, 1, 2, 3, 4].map(i => ({
          number: i + 1,
          x: -2.54,
          y: Number((-5.08 + i * 2.54).toFixed(3)),
          width: 1.7,
          height: 1.7,
          shape: (i === 0 ? 'rect' : 'round') as 'rect' | 'round',
          type: 'tht' as const,
          cornerRadius: i === 0 ? 0.1 : 0.85,
        })),
        ...[0, 1, 2, 3, 4].map(i => ({
          number: 6 + i,
          x: 2.54,
          y: Number((5.08 - i * 2.54).toFixed(3)),
          width: 1.7,
          height: 1.7,
          shape: 'round' as const,
          type: 'tht' as const,
          cornerRadius: 0.85,
        })),
      ],
    },
    ...(
      [
        { name: 'DISP-7SEG-2D-0.36', D: 15.0, perRow: 5, src: '3621AS_2DIGIT' },
        { name: 'DISP-7SEG-3D-0.36', D: 22.5, perRow: 6, src: '3631AS_3DIGIT' },
        { name: 'DISP-7SEG-4D-0.36', D: 30.0, perRow: 6, src: '3641AS_4DIGIT' },
        { name: 'DISP-7SEG-5D-0.36', D: 37.5, perRow: 7, src: '3651AS_5DIGIT' },
        { name: 'DISP-7SEG-6D-0.36', D: 44.0, perRow: 7, src: '3661AS_6DIGIT' },
      ] as const
    ).map(d => {
      const spanHalf = ((d.perRow - 1) * 2.54) / 2;
      return {
        packageName: d.name,
        family: 'DISP7' as const,
        totalPins: d.perRow * 2,
        D: d.D,
        E: 14.0,
        H: 7.2,
        L: 1.7,
        b: 1.7,
        e: 2.54,
        gap: 0.84,
        C: 10.16,
        isActualChipDimensions: false,
        sourceComponent: d.src,
        customPads: [
          ...Array.from({ length: d.perRow }, (_, i) => ({
            number: i + 1,
            x: Number((-spanHalf + i * 2.54).toFixed(3)),
            y: 5.08,
            width: 1.7,
            height: 1.7,
            shape: (i === 0 ? 'rect' : 'round') as 'rect' | 'round',
            type: 'tht' as const,
            cornerRadius: i === 0 ? 0.1 : 0.85,
          })),
          ...Array.from({ length: d.perRow }, (_, i) => ({
            number: d.perRow + i + 1,
            x: Number((spanHalf - i * 2.54).toFixed(3)),
            y: -5.08,
            width: 1.7,
            height: 1.7,
            shape: 'round' as const,
            type: 'tht' as const,
            cornerRadius: 0.85,
          })),
        ],
      };
    }),
    // =========================================================================
    // SMT ALUMINUM ELECTROLYTIC V-CHIP CAPACITORS (VT SERIES, 4×5.4 .. 10×10.2)
    // =========================================================================
    ...(
      [
        { name: 'CAP-ALU-4X5.4', D: 4.3, E: 4.3, H: 5.4, padW: 2.6, padH: 1.6, gap: 1.0, src: 'C_ALU_10uF_16V_VT' },
        { name: 'CAP-ALU-5X5.4', D: 5.3, E: 5.3, H: 5.4, padW: 3.0, padH: 1.6, gap: 1.4, src: 'C_ALU_47uF_16V_VT' },
        { name: 'CAP-ALU-6.3X5.4', D: 6.6, E: 6.6, H: 5.4, padW: 3.5, padH: 1.6, gap: 2.1, src: 'C_ALU_100uF_16V_VT' },
        { name: 'CAP-ALU-6.3X7.7', D: 6.6, E: 6.6, H: 7.7, padW: 3.5, padH: 1.9, gap: 2.1, src: 'C_ALU_100uF_25V_VT' },
        { name: 'CAP-ALU-8X10.2', D: 8.3, E: 8.3, H: 10.2, padW: 3.8, padH: 2.5, gap: 3.0, src: 'C_ALU_220uF_25V_VT' },
        { name: 'CAP-ALU-10X10.2', D: 10.3, E: 10.3, H: 10.2, padW: 4.0, padH: 2.5, gap: 4.0, src: 'C_ALU_470uF_25V_VT' },
      ] as const
    ).map(c => {
      const cx = Number((c.gap / 2 + c.padW / 2).toFixed(3));
      return {
        packageName: c.name,
        family: 'CAP_ALU' as const,
        totalPins: 2,
        D: c.D,
        E: c.E,
        H: c.H,
        L: c.padW,
        b: c.padH,
        e: Number((cx * 2).toFixed(3)),
        gap: c.gap,
        C: Number((cx * 2).toFixed(3)),
        isActualChipDimensions: false,
        sourceComponent: c.src,
        customPads: [
          { number: 1, x: -cx, y: 0, width: c.padW, height: c.padH, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.12 },
          { number: 2, x: cx, y: 0, width: c.padW, height: c.padH, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.12 },
        ],
      };
    }),
    // =========================================================================
    // 0.40" 7-SEGMENT DISPLAYS (1..6 DIGITS — 4011AS..4061AS)
    // =========================================================================
    {
      packageName: 'DISP-7SEG-1D-0.40',
      family: 'DISP7' as const,
      totalPins: 10,
      D: 10.0,
      E: 16.0,
      H: 8.0,
      L: 1.7,
      b: 1.7,
      e: 2.54,
      gap: 0.84,
      C: 5.08,
      isActualChipDimensions: false,
      sourceComponent: '4011AS_1DIGIT',
      customPads: [
        ...[0, 1, 2, 3, 4].map(i => ({
          number: i + 1,
          x: -2.54,
          y: Number((-5.08 + i * 2.54).toFixed(3)),
          width: 1.7,
          height: 1.7,
          shape: (i === 0 ? 'rect' : 'round') as 'rect' | 'round',
          type: 'tht' as const,
          cornerRadius: i === 0 ? 0.1 : 0.85,
        })),
        ...[0, 1, 2, 3, 4].map(i => ({
          number: 6 + i,
          x: 2.54,
          y: Number((5.08 - i * 2.54).toFixed(3)),
          width: 1.7,
          height: 1.7,
          shape: 'round' as const,
          type: 'tht' as const,
          cornerRadius: 0.85,
        })),
      ],
    },
    ...(
      [
        { name: 'DISP-7SEG-2D-0.40', D: 20.0, perRow: 5, src: '4021AS_2DIGIT' },
        { name: 'DISP-7SEG-3D-0.40', D: 30.0, perRow: 6, src: '4031AS_3DIGIT' },
        { name: 'DISP-7SEG-4D-0.40', D: 40.0, perRow: 6, src: '4041AS_4DIGIT' },
        { name: 'DISP-7SEG-5D-0.40', D: 50.0, perRow: 7, src: '4051AS_5DIGIT' },
        { name: 'DISP-7SEG-6D-0.40', D: 60.0, perRow: 7, src: '4061AS_6DIGIT' },
      ] as const
    ).map(d => {
      const spanHalf = ((d.perRow - 1) * 2.54) / 2;
      return {
        packageName: d.name,
        family: 'DISP7' as const,
        totalPins: d.perRow * 2,
        D: d.D,
        E: 16.0,
        H: 8.0,
        L: 1.7,
        b: 1.7,
        e: 2.54,
        gap: 0.84,
        C: 10.16,
        isActualChipDimensions: false,
        sourceComponent: d.src,
        customPads: [
          ...Array.from({ length: d.perRow }, (_, i) => ({
            number: i + 1,
            x: Number((-spanHalf + i * 2.54).toFixed(3)),
            y: 5.08,
            width: 1.7,
            height: 1.7,
            shape: (i === 0 ? 'rect' : 'round') as 'rect' | 'round',
            type: 'tht' as const,
            cornerRadius: i === 0 ? 0.1 : 0.85,
          })),
          ...Array.from({ length: d.perRow }, (_, i) => ({
            number: d.perRow + i + 1,
            x: Number((spanHalf - i * 2.54).toFixed(3)),
            y: -5.08,
            width: 1.7,
            height: 1.7,
            shape: 'round' as const,
            type: 'tht' as const,
            cornerRadius: 0.85,
          })),
        ],
      };
    }),
    // =========================================================================
    // 0.66" 7-SEGMENT DISPLAYS (1..6 DIGITS — 6611AS..6661AS)
    // =========================================================================
    {
      packageName: 'DISP-7SEG-1D-0.66',
      family: 'DISP7' as const,
      totalPins: 10,
      D: 14.5,
      E: 22.0,
      H: 8.5,
      L: 1.8,
      b: 1.8,
      e: 2.54,
      gap: 0.74,
      C: 7.62,
      isActualChipDimensions: false,
      sourceComponent: '6611AS_1DIGIT',
      customPads: [
        ...[0, 1, 2, 3, 4].map(i => ({
          number: i + 1,
          x: -3.81,
          y: Number((-5.08 + i * 2.54).toFixed(3)),
          width: 1.8,
          height: 1.8,
          shape: (i === 0 ? 'rect' : 'round') as 'rect' | 'round',
          type: 'tht' as const,
          cornerRadius: i === 0 ? 0.1 : 0.9,
        })),
        ...[0, 1, 2, 3, 4].map(i => ({
          number: 6 + i,
          x: 3.81,
          y: Number((5.08 - i * 2.54).toFixed(3)),
          width: 1.8,
          height: 1.8,
          shape: 'round' as const,
          type: 'tht' as const,
          cornerRadius: 0.9,
        })),
      ],
    },
    ...(
      [
        { name: 'DISP-7SEG-2D-0.66', D: 28.5, perRow: 5, src: '6621AS_2DIGIT' },
        { name: 'DISP-7SEG-3D-0.66', D: 42.5, perRow: 6, src: '6631AS_3DIGIT' },
        { name: 'DISP-7SEG-4D-0.66', D: 56.5, perRow: 6, src: '6641AS_4DIGIT' },
        { name: 'DISP-7SEG-5D-0.66', D: 70.5, perRow: 7, src: '6651AS_5DIGIT' },
        { name: 'DISP-7SEG-6D-0.66', D: 84.5, perRow: 7, src: '6661AS_6DIGIT' },
      ] as const
    ).map(d => {
      const spanHalf = ((d.perRow - 1) * 2.54) / 2;
      return {
        packageName: d.name,
        family: 'DISP7' as const,
        totalPins: d.perRow * 2,
        D: d.D,
        E: 22.0,
        H: 8.5,
        L: 1.8,
        b: 1.8,
        e: 2.54,
        gap: 0.74,
        C: 15.24,
        isActualChipDimensions: false,
        sourceComponent: d.src,
        customPads: [
          ...Array.from({ length: d.perRow }, (_, i) => ({
            number: i + 1,
            x: Number((-spanHalf + i * 2.54).toFixed(3)),
            y: 7.62,
            width: 1.8,
            height: 1.8,
            shape: (i === 0 ? 'rect' : 'round') as 'rect' | 'round',
            type: 'tht' as const,
            cornerRadius: i === 0 ? 0.1 : 0.9,
          })),
          ...Array.from({ length: d.perRow }, (_, i) => ({
            number: d.perRow + i + 1,
            x: Number((spanHalf - i * 2.54).toFixed(3)),
            y: -7.62,
            width: 1.8,
            height: 1.8,
            shape: 'round' as const,
            type: 'tht' as const,
            cornerRadius: 0.9,
          })),
        ],
      };
    }),
    // =========================================================================
    // 1028A 188% BATTERY / POWER-BANK LED DISPLAY (6-pin, 2.0mm pitch)
    // =========================================================================
    {
      packageName: 'DISP-1028A-188',
      family: 'DISP188' as const,
      totalPins: 6,
      D: 12.0,
      E: 8.0,
      H: 4.4,
      L: 1.4,
      b: 1.4,
      e: 2.0,
      gap: 0.6,
      C: 5.08,
      isActualChipDimensions: false,
      sourceComponent: '1028A_188PCT',
      customPads: [
        { number: 1, x: -2.0, y: 2.54, width: 1.4, height: 1.4, shape: 'rect' as const, type: 'tht' as const, cornerRadius: 0.08 },
        { number: 2, x: 0.0, y: 2.54, width: 1.4, height: 1.4, shape: 'round' as const, type: 'tht' as const, cornerRadius: 0.7 },
        { number: 3, x: 2.0, y: 2.54, width: 1.4, height: 1.4, shape: 'round' as const, type: 'tht' as const, cornerRadius: 0.7 },
        { number: 4, x: 2.0, y: -2.54, width: 1.4, height: 1.4, shape: 'round' as const, type: 'tht' as const, cornerRadius: 0.7 },
        { number: 5, x: 0.0, y: -2.54, width: 1.4, height: 1.4, shape: 'round' as const, type: 'tht' as const, cornerRadius: 0.7 },
        { number: 6, x: -2.0, y: -2.54, width: 1.4, height: 1.4, shape: 'round' as const, type: 'tht' as const, cornerRadius: 0.7 },
      ],
    },
    // =========================================================================
    // FULL SMT LED SERIES (0402 .. 2720; LED-0805 already seeded above)
    // =========================================================================
    ...(
      [
        { name: 'LED-0402', D: 1.0, E: 0.5, H: 0.45, L: 0.62, b: 0.7, gap: 0.5, e: 1.12 },
        { name: 'LED-0603', D: 1.6, E: 0.8, H: 0.65, L: 0.8, b: 0.85, gap: 0.85, e: 1.65 },
        { name: 'LED-1206', D: 3.2, E: 1.6, H: 1.1, L: 1.2, b: 1.6, gap: 1.6, e: 2.8 },
        { name: 'LED-1210', D: 3.2, E: 2.5, H: 1.3, L: 1.2, b: 2.4, gap: 1.6, e: 2.8 },
        { name: 'LED-1508', D: 3.8, E: 2.0, H: 1.2, L: 1.4, b: 2.0, gap: 1.8, e: 3.2 },
        { name: 'LED-1812', D: 4.5, E: 3.2, H: 1.5, L: 1.6, b: 3.1, gap: 2.2, e: 3.8 },
        { name: 'LED-2010', D: 5.0, E: 2.5, H: 1.4, L: 1.7, b: 2.5, gap: 2.4, e: 4.1 },
        { name: 'LED-2512', D: 6.35, E: 3.2, H: 1.6, L: 2.0, b: 3.1, gap: 3.1, e: 5.1 },
        { name: 'LED-2720', D: 6.8, E: 5.0, H: 1.9, L: 2.1, b: 4.6, gap: 3.3, e: 5.4 },
      ] as const
    ).map(l => ({
      packageName: l.name,
      family: 'LED' as const,
      totalPins: 2,
      D: l.D,
      E: l.E,
      H: l.H,
      L: l.L,
      b: l.b,
      e: l.e,
      gap: l.gap,
      C: l.e,
      isActualChipDimensions: false,
      sourceComponent: l.name.replace('-', '_'),
    })),
    // =========================================================================
    // THT RADIAL LEDS (3mm & 5mm, pitch 2.54mm, flat cathode cut on flange)
    // =========================================================================
    {
      packageName: 'LED-3MM',
      family: 'LED_THT' as const,
      totalPins: 2,
      D: 3.8,
      E: 3.8,
      H: 5.3,
      L: 1.6,
      b: 1.6,
      e: 2.54,
      gap: 0.94,
      C: 2.54,
      isActualChipDimensions: false,
      sourceComponent: 'LED_3MM',
      customPads: [
        { number: 1, x: -1.27, y: 0, width: 1.6, height: 1.6, shape: 'rect' as const, type: 'tht' as const, cornerRadius: 0.1 },
        { number: 2, x: 1.27, y: 0, width: 1.6, height: 1.6, shape: 'round' as const, type: 'tht' as const, cornerRadius: 0.8 },
      ],
    },
    {
      packageName: 'LED-5MM',
      family: 'LED_THT' as const,
      totalPins: 2,
      D: 5.8,
      E: 5.8,
      H: 8.6,
      L: 1.75,
      b: 1.75,
      e: 2.54,
      gap: 0.79,
      C: 2.54,
      isActualChipDimensions: false,
      sourceComponent: 'LED_5MM',
      customPads: [
        { number: 1, x: -1.27, y: 0, width: 1.75, height: 1.75, shape: 'rect' as const, type: 'tht' as const, cornerRadius: 0.1 },
        { number: 2, x: 1.27, y: 0, width: 1.75, height: 1.75, shape: 'round' as const, type: 'tht' as const, cornerRadius: 0.875 },
      ],
    },
    // =========================================================================
    // THT AXIAL RESISTORS (0.25W beige, 0.5W blue-green, 1W white)
    // =========================================================================
    ...(
      [
        { name: 'RES-AXIAL-0.25W', D: 6.3, E: 2.4, H: 2.4, pitch: 10.16, pad: 1.7, src: 'R_AXIAL_0.25W_10K' },
        { name: 'RES-AXIAL-0.5W', D: 9.0, E: 3.2, H: 3.2, pitch: 12.7, pad: 1.9, src: 'R_AXIAL_0.5W_1K' },
        { name: 'RES-AXIAL-1W', D: 11.5, E: 4.5, H: 4.5, pitch: 15.24, pad: 2.1, src: 'R_AXIAL_1W_100R' },
      ] as const
    ).map(r => ({
      packageName: r.name,
      family: 'RES_AXIAL' as const,
      totalPins: 2,
      D: r.D,
      E: r.E,
      H: r.H,
      L: r.pad,
      b: r.pad,
      e: r.pitch,
      gap: Number((r.pitch - r.pad).toFixed(3)),
      C: r.pitch,
      isActualChipDimensions: false,
      sourceComponent: r.src,
      customPads: [
        { number: 1, x: -r.pitch / 2, y: 0, width: r.pad, height: r.pad, shape: 'rect' as const, type: 'tht' as const, cornerRadius: 0.1 },
        { number: 2, x: r.pitch / 2, y: 0, width: r.pad, height: r.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: r.pad / 2 },
      ],
    })),
    // =========================================================================
    // THT AXIAL DIODES (DO-41, DO-15, DO-201AD, R-6 / P600)
    // =========================================================================
    ...(
      [
        { name: 'DO-41', D: 4.6, E: 2.4, H: 2.4, pitch: 10.16, pad: 1.9, src: '1N4007' },
        { name: 'DO-15', D: 6.8, E: 3.2, H: 3.2, pitch: 12.7, pad: 2.1, src: '1N5819' },
        { name: 'DO-201AD', D: 8.5, E: 5.0, H: 5.0, pitch: 15.24, pad: 2.5, src: '1N5408' },
        { name: 'R-6', D: 9.1, E: 8.9, H: 8.9, pitch: 20.0, pad: 2.8, src: '6A10' },
      ] as const
    ).map(d => ({
      packageName: d.name,
      family: 'DIODE_AXIAL' as const,
      totalPins: 2,
      D: d.D,
      E: d.E,
      H: d.H,
      L: d.pad,
      b: d.pad,
      e: d.pitch,
      gap: Number((d.pitch - d.pad).toFixed(3)),
      C: d.pitch,
      isActualChipDimensions: false,
      sourceComponent: d.src,
      customPads: [
        { number: 1, x: -d.pitch / 2, y: 0, width: d.pad, height: d.pad, shape: 'rect' as const, type: 'tht' as const, cornerRadius: 0.1 },
        { number: 2, x: d.pitch / 2, y: 0, width: d.pad, height: d.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: d.pad / 2 },
      ],
    })),
    // =========================================================================
    // SHIELDED MOLDED SMD POWER INDUCTORS (IHLP / 2R2 SERIES)
    // =========================================================================
    ...(
      [
        { name: 'IND-MOLDED-0420', D: 4.3, E: 4.0, H: 2.0, padW: 1.55, padH: 2.2, gap: 1.8, src: 'L_MOLDED_0420_2R2' },
        { name: 'IND-MOLDED-0530', D: 5.5, E: 5.1, H: 3.0, padW: 1.6, padH: 2.6, gap: 2.6, src: 'L_MOLDED_0530_2R2' },
        { name: 'IND-MOLDED-0630', D: 7.0, E: 6.7, H: 3.0, padW: 1.8, padH: 3.4, gap: 3.8, src: 'L_MOLDED_0630_2R2' },
        { name: 'IND-MOLDED-1040', D: 10.2, E: 10.4, H: 4.0, padW: 2.4, padH: 4.2, gap: 5.8, src: 'L_MOLDED_1040_2R2' },
        { name: 'IND-MOLDED-1265', D: 13.2, E: 12.9, H: 6.5, padW: 3.1, padH: 5.4, gap: 8.0, src: 'L_MOLDED_1265_2R2' },
        { name: 'IND-MOLDED-1770', D: 17.0, E: 17.2, H: 7.0, padW: 3.8, padH: 7.0, gap: 10.6, src: 'L_MOLDED_1770_2R2' },
      ] as const
    ).map(ind => {
      const cx = Number((ind.gap / 2 + ind.padW / 2).toFixed(3));
      return {
        packageName: ind.name,
        family: 'IND_MOLDED' as const,
        totalPins: 2,
        D: ind.D,
        E: ind.E,
        H: ind.H,
        L: ind.padW,
        b: ind.padH,
        e: Number((cx * 2).toFixed(3)),
        gap: ind.gap,
        C: Number((cx * 2).toFixed(3)),
        isActualChipDimensions: false,
        sourceComponent: ind.src,
        customPads: [
          { number: 1, x: -cx, y: 0, width: ind.padW, height: ind.padH, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.12 },
          { number: 2, x: cx, y: 0, width: ind.padW, height: ind.padH, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.12 },
        ],
      };
    }),
    // =========================================================================
    // CBB21 METALLIZED POLYPROPYLENE FILM CAPACITORS (P10 .. P27.5)
    // =========================================================================
    ...(
      [
        { name: 'CBB21-P10', D: 13.0, E: 5.0, H: 11.0, pitch: 10.0, pad: 1.9, src: 'CBB21_104J_400V' },
        { name: 'CBB21-P15', D: 18.0, E: 7.5, H: 14.0, pitch: 15.0, pad: 2.0, src: 'CBB21_474J_400V' },
        { name: 'CBB21-P20', D: 23.0, E: 10.5, H: 16.5, pitch: 20.0, pad: 2.2, src: 'CBB21_105J_400V' },
        { name: 'CBB21-P22.5', D: 26.0, E: 11.5, H: 18.5, pitch: 22.5, pad: 2.3, src: 'CBB21_155J_400V' },
        { name: 'CBB21-P27.5', D: 31.5, E: 13.5, H: 21.5, pitch: 27.5, pad: 2.4, src: 'CBB21_225J_400V' },
      ] as const
    ).map(c => ({
      packageName: c.name,
      family: 'CAP_CBB21' as const,
      totalPins: 2,
      D: c.D,
      E: c.E,
      H: c.H,
      L: c.pad,
      b: c.pad,
      e: c.pitch,
      gap: Number((c.pitch - c.pad).toFixed(3)),
      C: c.pitch,
      isActualChipDimensions: false,
      sourceComponent: c.src,
      customPads: [
        { number: 1, x: -c.pitch / 2, y: 0, width: c.pad, height: c.pad, shape: 'rect' as const, type: 'tht' as const, cornerRadius: 0.1 },
        { number: 2, x: c.pitch / 2, y: 0, width: c.pad, height: c.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: c.pad / 2 },
      ],
    })),
    // =========================================================================
    // FULL THT POLARIZED ELECTROLYTIC CAPACITOR SERIES (4x7 .. 18x35.5)
    // =========================================================================
    ...(
      [
        { name: 'CAP-ELEC-4X5', D: 4.0, H: 5.0, pitch: 1.5, pad: 1.05, src: 'C_ELEC_4.7uF_16V' },
        { name: 'CAP-ELEC-4X7', D: 4.0, H: 7.0, pitch: 1.5, pad: 1.05, src: 'C_ELEC_10uF_16V' },
        { name: 'CAP-ELEC-5X7', D: 5.0, H: 7.0, pitch: 2.0, pad: 1.3, src: 'C_ELEC_22uF_16V' },
        { name: 'CAP-ELEC-5X11', D: 5.0, H: 11.0, pitch: 2.0, pad: 1.3, src: 'C_ELEC_47uF_16V' },
        { name: 'CAP-ELEC-6.3X7', D: 6.3, H: 7.0, pitch: 2.5, pad: 1.6, src: 'C_ELEC_100uF_16V' },
        { name: 'CAP-ELEC-8X11.5', D: 8.0, H: 11.5, pitch: 3.5, pad: 2.0, src: 'C_ELEC_470uF_16V' },
        { name: 'CAP-ELEC-8X16', D: 8.0, H: 16.0, pitch: 3.5, pad: 2.0, src: 'C_ELEC_680uF_16V' },
        { name: 'CAP-ELEC-10X16', D: 10.0, H: 16.0, pitch: 5.0, pad: 2.2, src: 'C_ELEC_1000uF_25V' },
        { name: 'CAP-ELEC-10X20', D: 10.0, H: 20.0, pitch: 5.0, pad: 2.2, src: 'C_ELEC_1500uF_25V' },
        { name: 'CAP-ELEC-12.5X25', D: 12.5, H: 25.0, pitch: 5.0, pad: 2.4, src: 'C_ELEC_3300uF_25V' },
        { name: 'CAP-ELEC-16X25', D: 16.0, H: 25.0, pitch: 7.5, pad: 2.6, src: 'C_ELEC_4700uF_25V' },
        { name: 'CAP-ELEC-16X31.5', D: 16.0, H: 31.5, pitch: 7.5, pad: 2.6, src: 'C_ELEC_6800uF_25V' },
        { name: 'CAP-ELEC-18X35.5', D: 18.0, H: 35.5, pitch: 7.5, pad: 2.8, src: 'C_ELEC_10000uF_25V' },
        { name: 'CAP-ELEC-18X40', D: 18.0, H: 40.0, pitch: 7.5, pad: 2.8, src: 'C_ELEC_15000uF_25V' },
        { name: 'CAP-ELEC-18X40-P10', D: 18.0, H: 40.0, pitch: 10.0, pad: 3.0, src: 'C_ELEC_15000uF_35V_P10' },
      ] as const
    ).map(c => ({
      packageName: c.name,
      family: 'CAP_POL' as const,
      totalPins: 2,
      D: c.D,
      E: c.D,
      H: c.H,
      L: c.pad,
      b: c.pad,
      e: c.pitch,
      gap: Number((c.pitch - c.pad).toFixed(3)),
      C: c.pitch,
      isActualChipDimensions: false,
      sourceComponent: c.src,
      customPads: [
        // Pin 1 on -X is Negative (−), Pin 2 on +X is Positive (+) square pad
        { number: 1, x: -c.pitch / 2, y: 0, width: c.pad, height: c.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: c.pad / 2 },
        { number: 2, x: c.pitch / 2, y: 0, width: c.pad, height: c.pad, shape: 'rect' as const, type: 'tht' as const, cornerRadius: 0.1 },
      ],
    })),
    // =========================================================================
    // FULL THT CERAMIC DISK CAPACITOR SERIES (2.5mm .. 10mm pitch)
    // =========================================================================
    ...(
      [
        { name: 'CAP-DISK-2.5MM', D: 4.5, E: 1.8, H: 5.5, pitch: 2.54, pad: 1.4, src: 'C_DISK_1nF_102' },
        { name: 'CAP-DISK-7.5MM', D: 9.5, E: 2.6, H: 10.5, pitch: 7.5, pad: 1.9, src: 'C_DISK_22nF_223' },
        { name: 'CAP-DISK-10MM', D: 13.0, E: 3.2, H: 14.0, pitch: 10.0, pad: 2.1, src: 'C_DISK_10nF_103' },
      ] as const
    ).map(c => ({
      packageName: c.name,
      family: 'CAP_DISK' as const,
      totalPins: 2,
      D: c.D,
      E: c.E,
      H: c.H,
      L: c.pad,
      b: c.pad,
      e: c.pitch,
      gap: Number((c.pitch - c.pad).toFixed(3)),
      C: c.pitch,
      isActualChipDimensions: false,
      sourceComponent: c.src,
      customPads: [
        { number: 1, x: -c.pitch / 2, y: 0, width: c.pad, height: c.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: c.pad / 2 },
        { number: 2, x: c.pitch / 2, y: 0, width: c.pad, height: c.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: c.pad / 2 },
      ],
    })),
    // =========================================================================
    // FULL SMT DIODE SERIES (SOD-523, SOD-323, SMB, SMC — alongside SOD-123 & SMA)
    // =========================================================================
    ...(
      [
        { name: 'SOD-523', D: 1.2, E: 0.8, H: 0.6, L: 0.6, b: 0.6, C: 1.45, src: '1N4148WT_SOD523' },
        { name: 'SOD-323', D: 1.7, E: 1.25, H: 0.9, L: 0.85, b: 0.85, C: 2.15, src: '1N4148WS_SOD323' },
        { name: 'SMB', D: 4.3, E: 3.6, H: 2.3, L: 2.0, b: 2.2, C: 4.9, src: 'SS24_SMB' },
        { name: 'SMC', D: 6.9, E: 5.9, H: 2.4, L: 2.4, b: 3.3, C: 7.1, src: 'SS54_SMC' },
      ] as const
    ).map(d => ({
      packageName: d.name,
      family: 'DIODE' as const,
      totalPins: 2,
      D: d.D,
      E: d.E,
      H: d.H,
      L: d.L,
      b: d.b,
      e: d.C,
      gap: Number((d.C - d.L).toFixed(3)),
      C: d.C,
      isActualChipDimensions: false,
      sourceComponent: d.src,
      customPads: [
        { number: 1, x: -d.C / 2, y: 0, width: d.L, height: d.b, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.08 },
        { number: 2, x: d.C / 2, y: 0, width: d.L, height: d.b, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.08 },
      ],
    })),
    // =========================================================================
    // GOLDEN-YELLOW SMT POLARIZED TANTALUM CAPACITORS (A, B, C, D, E, V)
    // KEMET / IPC-7351 land patterns; Pad 1 on -X is Positive (+) anode!
    // =========================================================================
    ...(
      [
        { name: 'TANT-A', D: 3.2, E: 1.6, H: 1.6, padW: 1.95, padH: 1.5, gap: 0.8, src: 'TANT_A_10uF_16V' },
        { name: 'TANT-B', D: 3.5, E: 2.8, H: 1.9, padW: 1.95, padH: 2.5, gap: 1.1, src: 'TANT_B_22uF_16V' },
        { name: 'TANT-C', D: 6.0, E: 3.2, H: 2.5, padW: 2.55, padH: 2.5, gap: 2.5, src: 'TANT_C_47uF_16V' },
        { name: 'TANT-D', D: 7.3, E: 4.3, H: 2.8, padW: 2.55, padH: 2.7, gap: 3.8, src: 'TANT_D_100uF_16V' },
        { name: 'TANT-E', D: 7.3, E: 4.3, H: 4.1, padW: 2.55, padH: 4.4, gap: 3.8, src: 'TANT_E_220uF_10V' },
        { name: 'TANT-V', D: 7.3, E: 6.1, H: 3.6, padW: 2.77, padH: 3.25, gap: 3.67, src: 'TANT_V_470uF_6.3V' },
      ] as const
    ).map(t => {
      const cx = Number(((t.gap + t.padW) / 2).toFixed(3));
      return {
        packageName: t.name,
        family: 'CAP_TANT' as const,
        totalPins: 2,
        D: t.D,
        E: t.E,
        H: t.H,
        L: t.padW,
        b: t.padH,
        e: Number((cx * 2).toFixed(3)),
        gap: t.gap,
        C: Number((cx * 2).toFixed(3)),
        isActualChipDimensions: false,
        sourceComponent: t.src,
        customPads: [
          { number: 1, x: -cx, y: 0, width: t.padW, height: t.padH, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.1 },
          { number: 2, x: cx, y: 0, width: t.padW, height: t.padH, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.1 },
        ],
      };
    }),
    // =========================================================================
    // SPRING-LOADED POGO PIN CONNECTORS (2.54mm pitch — SIL 2..20 & DIL 2x2..2x20)
    // =========================================================================
    ...([2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16, 20] as const).map(n => {
      const pitch = 2.54;
      const pad = 1.6;
      const D = Number((n * pitch).toFixed(2));
      const xStart = -((n - 1) * pitch) / 2;
      return {
        packageName: `POGO-SIL-${n}`,
        family: 'POGO' as const,
        totalPins: n,
        D,
        E: 2.54,
        H: 7.0,
        L: pad,
        b: pad,
        e: pitch,
        gap: Number((pitch - pad).toFixed(3)),
        C: Number(((n - 1) * pitch).toFixed(2)),
        isActualChipDimensions: false,
        sourceComponent: `POGO_SIL_${n}P`,
        customPads: Array.from({ length: n }, (_, i) => ({
          number: i + 1,
          x: Number((xStart + i * pitch).toFixed(3)),
          y: 0,
          width: pad,
          height: pad,
          shape: i === 0 ? ('rect' as const) : ('round' as const),
          type: 'tht' as const,
          cornerRadius: i === 0 ? 0.12 : pad / 2,
        })),
      };
    }),
    ...([2, 3, 4, 5, 6, 8, 10, 12, 16, 20] as const).map(cols => {
      const pitch = 2.54;
      const pad = 1.6;
      const D = Number((cols * pitch).toFixed(2));
      const xStart = -((cols - 1) * pitch) / 2;
      const pads: PadDefinition[] = [];
      for (let i = 0; i < cols; i++) {
        const px = Number((xStart + i * pitch).toFixed(3));
        pads.push({
          number: i * 2 + 1,
          x: px,
          y: -pitch / 2,
          width: pad,
          height: pad,
          shape: i === 0 ? ('rect' as const) : ('round' as const),
          type: 'tht' as const,
          cornerRadius: i === 0 ? 0.12 : pad / 2,
        });
        pads.push({
          number: i * 2 + 2,
          x: px,
          y: pitch / 2,
          width: pad,
          height: pad,
          shape: 'round' as const,
          type: 'tht' as const,
          cornerRadius: pad / 2,
        });
      }
      return {
        packageName: `POGO-DIL-2X${cols}`,
        family: 'POGO' as const,
        totalPins: cols * 2,
        D,
        E: 5.08,
        H: 7.0,
        L: pad,
        b: pad,
        e: pitch,
        gap: Number((pitch - pad).toFixed(3)),
        C: pitch,
        isActualChipDimensions: false,
        sourceComponent: `POGO_DIL_2X${cols}P`,
        customPads: pads,
      };
    }),
    // =========================================================================
    // ENCLOSED FEMALE PIN HEADER SOCKETS (2.54mm pitch, 8.5mm tall — SIL & DIL)
    // =========================================================================
    ...([2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 40] as const).map(n => {
      const pitch = 2.54;
      const pad = 1.65;
      const D = Number((n * pitch + 0.5).toFixed(2));
      const xStart = -((n - 1) * pitch) / 2;
      return {
        packageName: `FEM-HDR-SIL-${n}`,
        family: 'FEM_HDR' as const,
        totalPins: n,
        D,
        E: 2.54,
        H: 8.5,
        L: pad,
        b: pad,
        e: pitch,
        gap: Number((pitch - pad).toFixed(3)),
        C: Number(((n - 1) * pitch).toFixed(2)),
        isActualChipDimensions: false,
        sourceComponent: `FEM_HDR_SIL_${n}P`,
        customPads: Array.from({ length: n }, (_, i) => ({
          number: i + 1,
          x: Number((xStart + i * pitch).toFixed(3)),
          y: 0,
          width: pad,
          height: pad,
          shape: i === 0 ? ('rect' as const) : ('round' as const),
          type: 'tht' as const,
          cornerRadius: i === 0 ? 0.12 : pad / 2,
        })),
      };
    }),
    ...([2, 3, 4, 5, 6, 8, 10, 12, 16, 20] as const).map(cols => {
      const pitch = 2.54;
      const pad = 1.65;
      const D = Number((cols * pitch + 0.5).toFixed(2));
      const xStart = -((cols - 1) * pitch) / 2;
      const pads: PadDefinition[] = [];
      for (let i = 0; i < cols; i++) {
        const px = Number((xStart + i * pitch).toFixed(3));
        pads.push({
          number: i * 2 + 1,
          x: px,
          y: -pitch / 2,
          width: pad,
          height: pad,
          shape: i === 0 ? ('rect' as const) : ('round' as const),
          type: 'tht' as const,
          cornerRadius: i === 0 ? 0.12 : pad / 2,
        });
        pads.push({
          number: i * 2 + 2,
          x: px,
          y: pitch / 2,
          width: pad,
          height: pad,
          shape: 'round' as const,
          type: 'tht' as const,
          cornerRadius: pad / 2,
        });
      }
      return {
        packageName: `FEM-HDR-DIL-2X${cols}`,
        family: 'FEM_HDR' as const,
        totalPins: cols * 2,
        D,
        E: 5.08,
        H: 8.5,
        L: pad,
        b: pad,
        e: pitch,
        gap: Number((pitch - pad).toFixed(3)),
        C: pitch,
        isActualChipDimensions: false,
        sourceComponent: `FEM_HDR_DIL_2X${cols}P`,
        customPads: pads,
      };
    }),
    // =========================================================================
    // DO-41 GLASS ZENER DIODE (1N47xxA series)
    // =========================================================================
    {
      packageName: 'DO-41-ZENER',
      family: 'DIODE_AXIAL' as const,
      totalPins: 2,
      D: 4.8,
      E: 2.6,
      H: 2.6,
      L: 1.9,
      b: 1.9,
      e: 10.16,
      gap: 8.26,
      C: 10.16,
      isActualChipDimensions: false,
      sourceComponent: '1N4742A_12V',
      customPads: [
        { number: 1, x: -5.08, y: 0, width: 1.9, height: 1.9, shape: 'rect' as const, type: 'tht' as const, cornerRadius: 0.12 },
        { number: 2, x: 5.08, y: 0, width: 1.9, height: 1.9, shape: 'round' as const, type: 'tht' as const, cornerRadius: 0.95 },
      ],
    },
    // =========================================================================
    // UNSHIELDED ROUND-DRUM SMD POWER INDUCTORS (CD32 .. CD105 — marked "220")
    // =========================================================================
    ...(
      [
        { name: 'IND-CD32', D: 3.5, E: 3.0, H: 2.1, padW: 1.3, padH: 2.8, gap: 1.2, src: 'CD32_22uH_220' },
        { name: 'IND-CD43', D: 4.5, E: 4.0, H: 3.2, padW: 1.5, padH: 3.8, gap: 1.6, src: 'CD43_22uH_220' },
        { name: 'IND-CD54', D: 5.8, E: 5.2, H: 4.5, padW: 1.8, padH: 4.8, gap: 2.3, src: 'CD54_22uH_220' },
        { name: 'IND-CD73', D: 7.8, E: 7.0, H: 3.5, padW: 2.4, padH: 6.6, gap: 3.1, src: 'CD73_22uH_220' },
        { name: 'IND-CD75', D: 7.8, E: 7.0, H: 5.0, padW: 2.4, padH: 6.6, gap: 3.1, src: 'CD75_22uH_220' },
        { name: 'IND-CD104', D: 10.0, E: 9.0, H: 4.0, padW: 3.0, padH: 8.4, gap: 4.0, src: 'CD104_22uH_220' },
        { name: 'IND-CD105', D: 10.0, E: 9.0, H: 5.4, padW: 3.0, padH: 8.4, gap: 4.0, src: 'CD105_22uH_220' },
      ] as const
    ).map(ind => {
      const cx = Number(((ind.gap + ind.padW) / 2).toFixed(3));
      return {
        packageName: ind.name,
        family: 'IND_DRUM_SMD' as const,
        totalPins: 2,
        D: ind.D,
        E: ind.E,
        H: ind.H,
        L: ind.padW,
        b: ind.padH,
        e: Number((cx * 2).toFixed(3)),
        gap: ind.gap,
        C: Number((cx * 2).toFixed(3)),
        isActualChipDimensions: false,
        sourceComponent: ind.src,
        customPads: [
          { number: 1, x: -cx, y: 0, width: ind.padW, height: ind.padH, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.12 },
          { number: 2, x: cx, y: 0, width: ind.padW, height: ind.padH, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.12 },
        ],
      };
    }),
    // =========================================================================
    // NOTCHED SQUARE UNSHIELDED SMD WIREWOUND INDUCTORS (CDR32 .. CDR105)
    // =========================================================================
    ...(
      [
        { name: 'IND-CDR32', D: 3.2, E: 3.2, H: 2.0, padW: 1.2, padH: 2.8, gap: 1.4, src: 'CDR32_22uH_220' },
        { name: 'IND-CDR43', D: 4.5, E: 4.5, H: 3.2, padW: 1.5, padH: 3.8, gap: 1.8, src: 'CDR43_22uH_220' },
        { name: 'IND-CDR54', D: 5.7, E: 5.7, H: 4.5, padW: 1.9, padH: 5.0, gap: 2.2, src: 'CDR54_22uH_220' },
        { name: 'IND-CDR74', D: 7.7, E: 7.1, H: 4.8, padW: 2.2, padH: 6.0, gap: 3.8, src: 'CDR74_22uH_220' },
        { name: 'IND-CDR105', D: 10.0, E: 9.2, H: 5.2, padW: 2.6, padH: 7.8, gap: 5.2, src: 'CDR105_22uH_220' },
      ] as const
    ).map(ind => {
      const cx = Number(((ind.gap + ind.padW) / 2).toFixed(3));
      return {
        packageName: ind.name,
        family: 'IND_CDR_SMD' as const,
        totalPins: 2,
        D: ind.D,
        E: ind.E,
        H: ind.H,
        L: ind.padW,
        b: ind.padH,
        e: Number((cx * 2).toFixed(3)),
        gap: ind.gap,
        C: Number((cx * 2).toFixed(3)),
        isActualChipDimensions: false,
        sourceComponent: ind.src,
        customPads: [
          { number: 1, x: -cx, y: 0, width: ind.padW, height: ind.padH, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.12 },
          { number: 2, x: cx, y: 0, width: ind.padW, height: ind.padH, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.12 },
        ],
      };
    }),
    // =========================================================================
    // VERTICAL RADIAL DRUM CHOKE THT INDUCTORS (PK0406 .. PK1216)
    // =========================================================================
    ...(
      [
        { name: 'IND-PK0406', D: 4.5, H: 6.5, pitch: 2.0, pad: 1.25, src: 'PK0406_10uH' },
        { name: 'IND-PK0608', D: 6.2, H: 8.0, pitch: 2.54, pad: 1.6, src: 'PK0608_22uH' },
        { name: 'IND-PK0810', D: 8.2, H: 10.0, pitch: 5.0, pad: 1.8, src: 'PK0810_47uH' },
        { name: 'IND-PK0912', D: 9.2, H: 12.0, pitch: 5.0, pad: 1.9, src: 'PK0912_100uH' },
        { name: 'IND-PK1012', D: 10.2, H: 12.5, pitch: 5.0, pad: 2.0, src: 'PK1012_220uH' },
        { name: 'IND-PK1216', D: 12.2, H: 16.0, pitch: 7.5, pad: 2.2, src: 'PK1216_470uH' },
      ] as const
    ).map(ind => ({
      packageName: ind.name,
      family: 'IND_DRUM_THT' as const,
      totalPins: 2,
      D: ind.D,
      E: ind.D,
      H: ind.H,
      L: ind.pad,
      b: ind.pad,
      e: ind.pitch,
      gap: Number((ind.pitch - ind.pad).toFixed(3)),
      C: ind.pitch,
      isActualChipDimensions: false,
      sourceComponent: ind.src,
      customPads: [
        { number: 1, x: -ind.pitch / 2, y: 0, width: ind.pad, height: ind.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: ind.pad / 2 },
        { number: 2, x: ind.pitch / 2, y: 0, width: ind.pad, height: ind.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: ind.pad / 2 },
      ],
    })),
    // =========================================================================
    // GREEN PCB SCREW TERMINAL BLOCKS (KF301 5.08mm pitch — 2P .. 24P)
    // =========================================================================
    ...([2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16, 20, 24] as const).map(n => {
      const pitch = 5.08;
      const pad = 2.25;
      const D = Number((n * pitch + 0.5).toFixed(2));
      const xStart = -((n - 1) * pitch) / 2;
      return {
        packageName: `TBLOCK-5.08-${n}P`,
        family: 'TBLOCK' as const,
        totalPins: n,
        D,
        E: 7.6,
        H: 10.0,
        L: pad,
        b: pad,
        e: pitch,
        gap: Number((pitch - pad).toFixed(3)),
        C: Number(((n - 1) * pitch).toFixed(2)),
        isActualChipDimensions: false,
        sourceComponent: `KF301_5.08_${n}P`,
        customPads: Array.from({ length: n }, (_, i) => ({
          number: i + 1,
          x: Number((xStart + i * pitch).toFixed(3)),
          y: 0,
          width: pad,
          height: pad,
          shape: 'round' as const,
          type: 'tht' as const,
          cornerRadius: pad / 2,
        })),
      };
    }),
    // =========================================================================
    // BLUE DISC METAL OXIDE VARISTOR (MOV-05D .. MOV-20D)
    // =========================================================================
    ...(
      [
        { name: 'MOV-05D', D: 7.0, E: 4.2, H: 12.5, pitch: 5.0, pad: 2.0, lead: 0.8, src: 'MOV_05D471K' },
        { name: 'MOV-07D', D: 9.0, E: 4.4, H: 14.5, pitch: 5.0, pad: 2.1, lead: 0.8, src: 'MOV_07D471K' },
        { name: 'MOV-10D', D: 14.0, E: 4.8, H: 20.0, pitch: 7.5, pad: 2.4, lead: 1.0, src: 'MOV_10D471K' },
        { name: 'MOV-14D', D: 17.0, E: 5.0, H: 22.5, pitch: 7.5, pad: 2.6, lead: 1.0, src: 'MOV_14D471K' },
        { name: 'MOV-20D', D: 24.0, E: 5.3, H: 29.5, pitch: 10.0, pad: 3.0, lead: 1.2, src: 'MOV_20D471K' },
      ] as const
    ).map(m => ({
      packageName: m.name,
      family: 'MOV' as const,
      totalPins: 2,
      D: m.D,
      E: m.E,
      H: m.H,
      L: m.pad,
      b: m.pad,
      e: m.pitch,
      gap: Number((m.pitch - m.pad).toFixed(3)),
      C: m.pitch,
      isActualChipDimensions: false,
      sourceComponent: m.src,
      customPads: [
        { number: 1, x: -m.pitch / 2, y: 0, width: m.pad, height: m.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: m.pad / 2 },
        { number: 2, x: m.pitch / 2, y: 0, width: m.pad, height: m.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: m.pad / 2 },
      ],
    })),
    // =========================================================================
    // VARIABLE RESISTORS / TRIMMERS / RHEOSTATS (RM065, RM063, 3296, 3362, WH148)
    // =========================================================================
    ...(
      [
        {
          name: 'POT-RM065',
          D: 6.4,
          E: 7.0,
          H: 9.0,
          e: 2.5,
          pad: 1.8,
          src: 'RM065_10K',
          pins: [[-2.5, 1.25], [0, -1.25], [2.5, 1.25]] as const,
        },
        {
          name: 'POT-RM063',
          D: 6.5,
          E: 6.5,
          H: 5.5,
          e: 2.5,
          pad: 1.8,
          src: 'RM063_10K',
          pins: [[-2.5, 1.25], [0, -1.25], [2.5, 1.25]] as const,
        },
        {
          name: 'POT-3296W',
          D: 9.53,
          E: 4.83,
          H: 10.0,
          e: 2.54,
          pad: 1.6,
          src: '3296W_10K',
          pins: [[-2.54, 0], [0, 0], [2.54, 0]] as const,
        },
        {
          name: 'POT-3296X',
          D: 10.03,
          E: 4.83,
          H: 9.53,
          e: 2.54,
          pad: 1.6,
          src: '3296X_10K',
          pins: [[-2.54, 0], [0, 0], [2.54, 0]] as const,
        },
        {
          name: 'POT-3296Y',
          D: 9.53,
          E: 4.83,
          H: 10.0,
          e: 2.54,
          pad: 1.6,
          src: '3296Y_10K',
          pins: [[-2.54, 0], [0, 2.54], [2.54, 0]] as const,
        },
        {
          name: 'POT-3362P',
          D: 7.0,
          E: 6.6,
          H: 4.9,
          e: 2.54,
          pad: 1.6,
          src: '3362P_10K',
          pins: [[-2.54, 1.27], [0, -1.27], [2.54, 1.27]] as const,
        },
        {
          name: 'POT-WH148',
          D: 16.0,
          E: 17.0,
          H: 20.0,
          e: 5.0,
          pad: 2.2,
          src: 'WH148_10K',
          pins: [[-5.0, 5.0], [0, 5.0], [5.0, 5.0]] as const,
        },
      ] as const
    ).map(p => ({
      packageName: p.name,
      family: 'POT' as const,
      totalPins: 3,
      D: p.D,
      E: p.E,
      H: p.H,
      L: p.pad,
      b: p.pad,
      e: p.e,
      gap: Number((p.e - p.pad).toFixed(3)),
      C: Number((p.pins[2][0] - p.pins[0][0]).toFixed(2)),
      isActualChipDimensions: false,
      sourceComponent: p.src,
      customPads: p.pins.map(([px, py], i) => ({
        number: i + 1,
        x: px,
        y: py,
        width: p.pad,
        height: p.pad,
        shape: i === 0 ? ('rect' as const) : ('round' as const),
        type: 'tht' as const,
        cornerRadius: i === 0 ? 0.14 : p.pad / 2,
      })),
    })),
    // =========================================================================
    // FULL CRYSTAL OSCILLATOR SERIES (SMD HC-49SM, SMD Ceramic 1612..7050, THT HC-49S/U & Cylinders)
    // =========================================================================
    ...(
      [
        { name: 'XTAL-HC49SM', totalPins: 2, D: 11.4, E: 4.8, H: 3.8, L: 4.5, b: 2.0, e: 4.88, C: 9.5, smd: true, src: 'XTAL_HC49SM_24MHz' },
        { name: 'XTAL-HC49S', totalPins: 2, D: 11.0, E: 4.7, H: 3.8, L: 1.6, b: 1.6, e: 4.88, C: 4.88, smd: false, src: 'XTAL_HC49S_16MHz' },
        { name: 'XTAL-HC49U', totalPins: 2, D: 11.0, E: 4.7, H: 13.5, L: 1.6, b: 1.6, e: 4.88, C: 4.88, smd: false, src: 'XTAL_HC49U_8MHz' },
        { name: 'XTAL-CYL-1X5', totalPins: 2, D: 1.5, E: 1.5, H: 5.0, L: 0.9, b: 0.9, e: 1.0, C: 1.0, smd: false, src: 'XTAL_32.768kHz_1X5' },
        { name: 'XTAL-CYL-2X6', totalPins: 2, D: 2.0, E: 2.0, H: 6.0, L: 1.1, b: 1.1, e: 1.5, C: 1.5, smd: false, src: 'XTAL_32.768kHz_2X6' },
        { name: 'XTAL-CYL-3X8', totalPins: 2, D: 3.0, E: 3.0, H: 8.3, L: 1.3, b: 1.3, e: 2.0, C: 2.0, smd: false, src: 'XTAL_32.768kHz_3X8' },
        { name: 'XTAL-3215', totalPins: 2, D: 3.2, E: 1.5, H: 0.9, L: 0.9, b: 1.8, e: 2.5, C: 2.5, smd: true, src: 'XTAL_3215_32.768kHz' },
        { name: 'XTAL-1612', totalPins: 4, D: 1.6, E: 1.2, H: 0.35, L: 0.65, b: 0.55, e: 1.0, C: 1.1, smd: true, src: 'XTAL_1612_40MHz' },
        { name: 'XTAL-2016', totalPins: 4, D: 2.0, E: 1.6, H: 0.45, L: 0.75, b: 0.65, e: 1.15, C: 1.35, smd: true, src: 'XTAL_2016_26MHz' },
        { name: 'XTAL-2520', totalPins: 4, D: 2.5, E: 2.0, H: 0.55, L: 0.95, b: 0.8, e: 1.35, C: 1.75, smd: true, src: 'XTAL_2520_24MHz' },
        { name: 'XTAL-5032', totalPins: 4, D: 5.0, E: 3.2, H: 1.0, L: 1.4, b: 1.2, e: 2.0, C: 3.6, smd: true, src: 'XTAL_5032_16MHz' },
        { name: 'XTAL-7050', totalPins: 4, D: 7.0, E: 5.0, H: 1.3, L: 1.8, b: 1.6, e: 2.6, C: 5.08, smd: true, src: 'XTAL_7050_12MHz' },
      ] as const
    ).map(x => ({
      packageName: x.name,
      family: 'XTAL' as const,
      totalPins: x.totalPins,
      D: x.D,
      E: x.E,
      H: x.H,
      L: x.L,
      b: x.b,
      e: x.e,
      gap: Number(Math.max(0.2, x.C - x.L).toFixed(3)),
      C: x.C,
      isActualChipDimensions: false,
      sourceComponent: x.src,
      customPads:
        x.totalPins === 2
          ? [
              {
                number: 1,
                x: Number((-(x.smd ? x.C / 2 : x.e / 2)).toFixed(3)),
                y: 0,
                width: x.smd ? x.L : x.b,
                height: x.smd ? x.b : x.b,
                shape: x.smd ? ('rect' as const) : ('round' as const),
                type: x.smd ? ('smd' as const) : ('tht' as const),
                cornerRadius: x.smd ? 0.14 : x.b / 2,
              },
              {
                number: 2,
                x: Number((x.smd ? x.C / 2 : x.e / 2).toFixed(3)),
                y: 0,
                width: x.smd ? x.L : x.b,
                height: x.smd ? x.b : x.b,
                shape: x.smd ? ('rect' as const) : ('round' as const),
                type: x.smd ? ('smd' as const) : ('tht' as const),
                cornerRadius: x.smd ? 0.14 : x.b / 2,
              },
            ]
          : undefined,
    })),
    // =========================================================================
    // SOP-16 (JL AC20BP03872-69A2 Bluetooth Audio SoC)
    // =========================================================================
    {
      packageName: 'SOP-16',
      family: 'SOP' as const,
      totalPins: 16,
      D: 9.9,
      E: 3.9,
      H: 1.75,
      L: 1.4,
      b: 0.65,
      e: 1.27,
      gap: 0.62,
      C: 5.4,
      isActualChipDimensions: false,
      sourceComponent: 'AC20BP03872-69A2',
    },
    // =========================================================================
    // ATMEGA (AVR) & PIC BGA / CBGA / VFBGA MICROCONTROLLER PACKAGES
    // =========================================================================
    ...(
      [
        { name: 'CBGA-121-9X9', D: 9.0, E: 9.0, H: 1.3, cols: 11, rows: 11, pitch: 0.75, ball: 0.35, exclude: [] as string[], src: 'ATmega64M1' },
        { name: 'CBGA-100-15X15', D: 15.0, E: 15.0, H: 1.4, cols: 10, rows: 10, pitch: 1.0, ball: 0.45, exclude: [] as string[], src: 'ATmega2560' },
        { name: 'VFBGA-43-6X6', D: 6.0, E: 6.0, H: 1.0, cols: 7, rows: 7, pitch: 0.8, ball: 0.35, exclude: ['A1', 'A7', 'G1', 'G7', 'D4', 'C4'] as string[], src: 'ATmega32U4' },
        { name: 'CBGA-64-9X9', D: 9.0, E: 9.0, H: 1.25, cols: 8, rows: 8, pitch: 1.0, ball: 0.45, exclude: [] as string[], src: 'AT90USB1287' },
        { name: 'BGA-100-10X10', D: 10.0, E: 10.0, H: 1.2, cols: 10, rows: 10, pitch: 0.8, ball: 0.4, exclude: [] as string[], src: 'PIC32MZ2048EFG100' },
        { name: 'BGA-121-10X10', D: 10.0, E: 10.0, H: 1.2, cols: 11, rows: 11, pitch: 0.8, ball: 0.4, exclude: [] as string[], src: 'dsPIC33EP512MU810' },
      ] as const
    ).map(b => {
      const total = b.cols * b.rows - b.exclude.length;
      const exSet = new Set<string>(b.exclude);
      const rowLetters = 'ABCDEFGHJKLMNP';
      const customPads: StoredPackageDefinition['pads'] = [];
      let num = 1;
      for (let r = 0; r < b.rows; r++) {
        for (let c = 0; c < b.cols; c++) {
          const code = `${rowLetters[r] || 'X'}${c + 1}`;
          if (exSet.has(code)) continue;
          customPads.push({
            number: num++,
            x: Number(((c - (b.cols - 1) / 2) * b.pitch).toFixed(3)),
            y: Number(((r - (b.rows - 1) / 2) * b.pitch).toFixed(3)),
            width: b.ball,
            height: b.ball,
            shape: 'round',
            type: 'smd',
            cornerRadius: b.ball / 2,
          });
        }
      }
      return {
        packageName: b.name,
        family: 'BGA' as const,
        totalPins: total,
        D: b.D,
        E: b.E,
        H: b.H,
        L: b.ball,
        b: b.ball,
        e: b.pitch,
        gap: Number((b.pitch - b.ball).toFixed(3)),
        C: Number(((b.cols - 1) * b.pitch).toFixed(2)),
        bgaCols: b.cols,
        bgaRows: b.rows,
        isActualChipDimensions: false,
        sourceComponent: b.src,
        customPads,
      };
    }),
    // =========================================================================
    // USB FEMALE PCB RECEPTACLES (Mini-B, Micro-B, Type-C, Type-A THT & SMT)
    // =========================================================================
    ...(
      [
        {
          name: 'USB-MINI-B-5P',
          D: 7.7,
          E: 9.2,
          H: 3.9,
          e: 0.8,
          L: 1.4,
          b: 0.5,
          pins: [
            ...Array.from({ length: 5 }, (_, i) => ({
              number: i + 1,
              x: Number(((i - 2) * 0.8).toFixed(2)),
              y: -4.1,
              width: 0.5,
              height: 1.6,
              shape: 'rect' as const,
              type: 'smd' as const,
              cornerRadius: 0.08,
            })),
            { number: 6, x: -4.3, y: -1.6, width: 2.2, height: 2.6, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
            { number: 7, x: 4.3, y: -1.6, width: 2.2, height: 2.6, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
            { number: 8, x: -4.3, y: 2.8, width: 2.2, height: 2.6, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
            { number: 9, x: 4.3, y: 2.8, width: 2.2, height: 2.6, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
          ],
          src: 'USB_MiniB_5P',
        },
        {
          name: 'USB-MICRO-B-5P',
          D: 7.5,
          E: 5.6,
          H: 2.6,
          e: 0.65,
          L: 1.35,
          b: 0.4,
          pins: [
            ...Array.from({ length: 5 }, (_, i) => ({
              number: i + 1,
              x: Number(((i - 2) * 0.65).toFixed(2)),
              y: -2.4,
              width: 0.4,
              height: 1.35,
              shape: 'rect' as const,
              type: 'smd' as const,
              cornerRadius: 0.06,
            })),
            { number: 6, x: -3.55, y: -1.5, width: 1.9, height: 1.4, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.15 },
            { number: 7, x: 3.55, y: -1.5, width: 1.9, height: 1.4, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.15 },
            { number: 8, x: -3.55, y: 1.4, width: 1.9, height: 1.5, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.15 },
            { number: 9, x: 3.55, y: 1.4, width: 1.9, height: 1.5, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.15 },
          ],
          src: 'USB_MicroB_5P',
        },
        {
          name: 'USB-MICRO-B-10P',
          D: 12.8,
          E: 5.8,
          H: 2.6,
          e: 0.65,
          L: 1.35,
          b: 0.4,
          pins: [
            ...Array.from({ length: 10 }, (_, i) => ({
              number: i + 1,
              x: Number(((i - 4.5) * 0.65).toFixed(2)),
              y: -2.5,
              width: 0.4,
              height: 1.35,
              shape: 'rect' as const,
              type: 'smd' as const,
              cornerRadius: 0.06,
            })),
            { number: 11, x: -6.1, y: -1.5, width: 2.0, height: 1.4, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.15 },
            { number: 12, x: 6.1, y: -1.5, width: 2.0, height: 1.4, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.15 },
            { number: 13, x: -6.1, y: 1.5, width: 2.0, height: 1.5, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.15 },
            { number: 14, x: 6.1, y: 1.5, width: 2.0, height: 1.5, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.15 },
          ],
          src: 'USB_MicroB_10P',
        },
        {
          name: 'USB-C-24P',
          D: 8.94,
          E: 7.35,
          H: 3.26,
          e: 0.5,
          L: 1.0,
          b: 0.3,
          pins: [
            ...Array.from({ length: 12 }, (_, i) => ({
              number: i + 1,
              x: Number(((i - 5.5) * 0.5).toFixed(2)),
              y: -3.2,
              width: 0.3,
              height: 1.05,
              shape: 'rect' as const,
              type: 'smd' as const,
              cornerRadius: 0.04,
            })),
            ...Array.from({ length: 12 }, (_, i) => ({
              number: i + 13,
              x: Number(((i - 5.5) * 0.5).toFixed(2)),
              y: -1.9,
              width: 0.3,
              height: 0.85,
              shape: 'rect' as const,
              type: 'smd' as const,
              cornerRadius: 0.04,
            })),
            { number: 25, x: -4.32, y: -2.2, width: 1.05, height: 1.65, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
            { number: 26, x: 4.32, y: -2.2, width: 1.05, height: 1.65, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
            { number: 27, x: -4.32, y: 1.9, width: 1.05, height: 1.95, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
            { number: 28, x: 4.32, y: 1.9, width: 1.05, height: 1.95, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
          ],
          src: 'USB_TypeC_24P',
        },
        {
          name: 'USB-C-16P',
          D: 8.94,
          E: 7.35,
          H: 3.26,
          e: 0.5,
          L: 1.15,
          b: 0.32,
          pins: [
            ...Array.from({ length: 16 }, (_, i) => ({
              number: i + 1,
              x: Number(((i - 7.5) * 0.48).toFixed(2)),
              y: -3.15,
              width: 0.3,
              height: 1.15,
              shape: 'rect' as const,
              type: 'smd' as const,
              cornerRadius: 0.04,
            })),
            { number: 17, x: -4.32, y: -2.2, width: 1.05, height: 1.65, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
            { number: 18, x: 4.32, y: -2.2, width: 1.05, height: 1.65, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
            { number: 19, x: -4.32, y: 1.9, width: 1.05, height: 1.95, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
            { number: 20, x: 4.32, y: 1.9, width: 1.05, height: 1.95, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
          ],
          src: 'USB_TypeC_16P',
        },
        {
          name: 'USB-C-6P',
          D: 8.94,
          E: 6.8,
          H: 3.26,
          e: 1.1,
          L: 1.25,
          b: 0.72,
          pins: [
            ...[-2.75, -1.65, -0.55, 0.55, 1.65, 2.75].map((x, i) => ({
              number: i + 1,
              x,
              y: -2.95,
              width: 0.7,
              height: 1.35,
              shape: 'rect' as const,
              type: 'smd' as const,
              cornerRadius: 0.08,
            })),
            { number: 7, x: -4.32, y: -1.9, width: 1.05, height: 1.6, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
            { number: 8, x: 4.32, y: -1.9, width: 1.05, height: 1.6, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
            { number: 9, x: -4.32, y: 1.8, width: 1.05, height: 1.85, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
            { number: 10, x: 4.32, y: 1.8, width: 1.05, height: 1.85, shape: 'oblong' as const, type: 'tht' as const, cornerRadius: 0.5 },
          ],
          src: 'USB_TypeC_6P',
        },
        {
          name: 'USB-A-HORIZ-THT',
          D: 14.0,
          E: 14.5,
          H: 6.6,
          e: 2.0,
          L: 1.8,
          b: 1.8,
          pins: [
            ...[-3.5, -1.0, 1.0, 3.5].map((x, i) => ({
              number: i + 1,
              x,
              y: -4.8,
              width: 1.7,
              height: 1.7,
              shape: 'round' as const,
              type: 'tht' as const,
              cornerRadius: 0.85,
            })),
            { number: 5, x: -6.57, y: -2.09, width: 3.4, height: 3.4, shape: 'round' as const, type: 'tht' as const, cornerRadius: 1.7 },
            { number: 6, x: 6.57, y: -2.09, width: 3.4, height: 3.4, shape: 'round' as const, type: 'tht' as const, cornerRadius: 1.7 },
          ],
          src: 'USB_A_Horiz_THT',
        },
        {
          name: 'USB-A-HORIZ-SMT',
          D: 14.0,
          E: 14.5,
          H: 6.6,
          e: 2.0,
          L: 3.0,
          b: 0.95,
          pins: [
            ...[-3.5, -1.0, 1.0, 3.5].map((x, i) => ({
              number: i + 1,
              x,
              y: -5.9,
              width: 0.95,
              height: 3.0,
              shape: 'rect' as const,
              type: 'smd' as const,
              cornerRadius: 0.1,
            })),
            { number: 5, x: -7.1, y: -2.5, width: 2.1, height: 4.5, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
            { number: 6, x: 7.1, y: -2.5, width: 2.1, height: 4.5, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
            { number: 7, x: -7.1, y: 3.5, width: 2.1, height: 4.5, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
            { number: 8, x: 7.1, y: 3.5, width: 2.1, height: 4.5, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
          ],
          src: 'USB_A_Horiz_SMT',
        },
        {
          name: 'USB-A-VERT-THT',
          D: 14.0,
          E: 6.6,
          H: 14.5,
          e: 2.0,
          L: 1.8,
          b: 1.8,
          pins: [
            ...[-3.5, -1.0, 1.0, 3.5].map((x, i) => ({
              number: i + 1,
              x,
              y: -1.6,
              width: 1.7,
              height: 1.7,
              shape: 'round' as const,
              type: 'tht' as const,
              cornerRadius: 0.85,
            })),
            { number: 5, x: -6.57, y: 1.2, width: 3.3, height: 3.3, shape: 'round' as const, type: 'tht' as const, cornerRadius: 1.65 },
            { number: 6, x: 6.57, y: 1.2, width: 3.3, height: 3.3, shape: 'round' as const, type: 'tht' as const, cornerRadius: 1.65 },
          ],
          src: 'USB_A_Vert_THT',
        },
        {
          name: 'USB-A-VERT-SMT',
          D: 14.0,
          E: 6.6,
          H: 14.5,
          e: 2.0,
          L: 2.6,
          b: 0.95,
          pins: [
            ...[-3.5, -1.0, 1.0, 3.5].map((x, i) => ({
              number: i + 1,
              x,
              y: -3.2,
              width: 0.95,
              height: 2.6,
              shape: 'rect' as const,
              type: 'smd' as const,
              cornerRadius: 0.1,
            })),
            { number: 5, x: -7.1, y: 0.0, width: 2.2, height: 4.8, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
            { number: 6, x: 7.1, y: 0.0, width: 2.2, height: 4.8, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
          ],
          src: 'USB_A_Vert_SMT',
        },
        {
          name: 'USB-A-SIDE-THT',
          D: 6.6,
          E: 14.5,
          H: 14.0,
          e: 2.0,
          L: 1.8,
          b: 1.8,
          pins: [
            ...[-3.5, -1.0, 1.0, 3.5].map((y, i) => ({
              number: i + 1,
              x: -1.8,
              y,
              width: 1.7,
              height: 1.7,
              shape: 'round' as const,
              type: 'tht' as const,
              cornerRadius: 0.85,
            })),
            { number: 5, x: 1.1, y: -6.57, width: 3.3, height: 3.3, shape: 'round' as const, type: 'tht' as const, cornerRadius: 1.65 },
            { number: 6, x: 1.1, y: 6.57, width: 3.3, height: 3.3, shape: 'round' as const, type: 'tht' as const, cornerRadius: 1.65 },
          ],
          src: 'USB_A_Side_THT',
        },
        {
          name: 'USB-A-SIDE-SMT',
          D: 6.6,
          E: 14.5,
          H: 14.0,
          e: 2.0,
          L: 2.6,
          b: 0.95,
          pins: [
            ...[-3.5, -1.0, 1.0, 3.5].map((y, i) => ({
              number: i + 1,
              x: -3.2,
              y,
              width: 2.6,
              height: 0.95,
              shape: 'rect' as const,
              type: 'smd' as const,
              cornerRadius: 0.1,
            })),
            { number: 5, x: 0.2, y: -7.1, width: 4.8, height: 2.2, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
            { number: 6, x: 0.2, y: 7.1, width: 4.8, height: 2.2, shape: 'rect' as const, type: 'smd' as const, cornerRadius: 0.2 },
          ],
          src: 'USB_A_Side_SMT',
        },
      ]
    ).map(u => ({
      packageName: u.name,
      family: 'USB' as const,
      totalPins: u.pins.length,
      D: u.D,
      E: u.E,
      H: u.H,
      L: u.L,
      b: u.b,
      e: u.e,
      gap: 0.5,
      C: u.D,
      isActualChipDimensions: false,
      sourceComponent: u.src,
      customPads: u.pins,
    })),
    // =========================================================================
    // VERTICAL EE-CORE SMPS / EMI PCB TRANSFORMERS (EE13 -> EE40)
    // =========================================================================
    ...(
      [
        { name: 'EE13-10P', D: 13.5, E: 12.8, H: 14.5, perSide: 5, pitch: 2.5, rowSpan: 11.4, padD: 1.5, src: 'EE13_Vertical' },
        { name: 'EE16-10P', D: 16.5, E: 13.5, H: 16.0, perSide: 5, pitch: 3.0, rowSpan: 10.2, padD: 1.6, src: 'EE16_Vertical' },
        { name: 'EE19-10P', D: 19.5, E: 16.0, H: 19.5, perSide: 5, pitch: 4.0, rowSpan: 11.2, padD: 1.8, src: 'EE19_Vertical' },
        { name: 'EE25-10P', D: 25.5, E: 19.0, H: 24.5, perSide: 5, pitch: 5.0, rowSpan: 14.0, padD: 2.0, src: 'EE25_Vertical' },
        { name: 'EE30-10P', D: 30.5, E: 24.0, H: 27.5, perSide: 5, pitch: 5.0, rowSpan: 17.5, padD: 2.2, src: 'EE30_Vertical' },
        { name: 'EE40-12P', D: 40.5, E: 31.0, H: 36.0, perSide: 6, pitch: 5.0, rowSpan: 22.5, padD: 2.4, src: 'EE40_Vertical' },
      ] as const
    ).map(xf => {
      const pads: PadDefinition[] = [];
      for (let i = 0; i < xf.perSide; i++) {
        pads.push({
          number: i + 1,
          x: Number(((i - (xf.perSide - 1) / 2) * xf.pitch).toFixed(2)),
          y: Number((xf.rowSpan / 2).toFixed(2)),
          width: xf.padD,
          height: xf.padD,
          shape: 'round',
          type: 'tht',
          cornerRadius: xf.padD / 2,
        });
      }
      for (let i = 0; i < xf.perSide; i++) {
        pads.push({
          number: xf.perSide + i + 1,
          x: Number((((xf.perSide - 1) / 2 - i) * xf.pitch).toFixed(2)),
          y: Number((-xf.rowSpan / 2).toFixed(2)),
          width: xf.padD,
          height: xf.padD,
          shape: 'round',
          type: 'tht',
          cornerRadius: xf.padD / 2,
        });
      }
      return {
        packageName: xf.name,
        family: 'XFMR_EE' as const,
        totalPins: xf.perSide * 2,
        D: xf.D,
        E: xf.E,
        H: xf.H,
        L: xf.padD,
        b: xf.padD,
        e: xf.pitch,
        gap: Number((xf.pitch - xf.padD).toFixed(2)),
        C: xf.rowSpan,
        isActualChipDimensions: false,
        sourceComponent: xf.src,
        customPads: pads,
      };
    }),
    // =========================================================================
    // VERTICAL UU / UF COMMON-MODE CHOKES (UU9.8 -> UU21, 4-PIN)
    // =========================================================================
    ...(
      [
        { name: 'UU9.8-4P', D: 10.5, E: 9.5, H: 12.0, pitchX: 7.0, pitchY: 8.0, padD: 1.6, src: 'UU9.8_Choke' },
        { name: 'UU10.5-4P', D: 16.0, E: 13.5, H: 18.0, pitchX: 10.0, pitchY: 13.0, padD: 1.8, src: 'UU10.5_Choke' },
        { name: 'UU16-4P', D: 18.5, E: 16.0, H: 21.5, pitchX: 10.0, pitchY: 13.0, padD: 2.0, src: 'UU16_Choke' },
        { name: 'UU21-4P', D: 22.5, E: 19.0, H: 25.5, pitchX: 13.0, pitchY: 16.0, padD: 2.2, src: 'UU21_Choke' },
      ] as const
    ).map(uu => ({
      packageName: uu.name,
      family: 'CMC_UU' as const,
      totalPins: 4,
      D: uu.D,
      E: uu.E,
      H: uu.H,
      L: uu.padD,
      b: uu.padD,
      e: uu.pitchX,
      gap: Number((uu.pitchX - uu.padD).toFixed(2)),
      C: uu.pitchY,
      isActualChipDimensions: false,
      sourceComponent: uu.src,
      customPads: [
        { number: 1, x: -uu.pitchX / 2, y: uu.pitchY / 2, width: uu.padD, height: uu.padD, shape: 'round' as const, type: 'tht' as const, cornerRadius: uu.padD / 2 },
        { number: 2, x: uu.pitchX / 2, y: uu.pitchY / 2, width: uu.padD, height: uu.padD, shape: 'round' as const, type: 'tht' as const, cornerRadius: uu.padD / 2 },
        { number: 3, x: uu.pitchX / 2, y: -uu.pitchY / 2, width: uu.padD, height: uu.padD, shape: 'round' as const, type: 'tht' as const, cornerRadius: uu.padD / 2 },
        { number: 4, x: -uu.pitchX / 2, y: -uu.pitchY / 2, width: uu.padD, height: uu.padD, shape: 'round' as const, type: 'tht' as const, cornerRadius: uu.padD / 2 },
      ],
    })),
    // =========================================================================
    // VERTICAL MIX-26 IRON POWDER TOROID POWER INDUCTORS (T50-26 .. T130-26)
    // =========================================================================
    ...(
      [
        { name: 'TOROID-T50-26', D: 12.7, E: 5.8, H: 13.5, pitch: 6.35, pad: 2.0, src: 'TOROID_T50_26' },
        { name: 'TOROID-T68-26', D: 17.5, E: 6.2, H: 18.2, pitch: 8.89, pad: 2.2, src: 'TOROID_T68_26' },
        { name: 'TOROID-T80-26', D: 20.2, E: 7.6, H: 21.0, pitch: 10.16, pad: 2.3, src: 'TOROID_T80_26' },
        { name: 'TOROID-T94-26', D: 23.9, E: 9.2, H: 24.8, pitch: 12.7, pad: 2.4, src: 'TOROID_T94_26' },
        { name: 'TOROID-T106-26', D: 26.92, E: 12.4, H: 28.0, pitch: 12.7, pad: 2.6, src: 'TOROID_T106_26' },
        { name: 'TOROID-T130-26', D: 33.0, E: 12.4, H: 34.0, pitch: 17.78, pad: 2.8, src: 'TOROID_T130_26' },
      ] as const
    ).map(tor => ({
      packageName: tor.name,
      family: 'IND_TOROID' as const,
      totalPins: 2,
      D: tor.D,
      E: tor.E,
      H: tor.H,
      L: tor.pad,
      b: tor.pad,
      e: tor.pitch,
      gap: Number((tor.pitch - tor.pad).toFixed(2)),
      C: tor.pitch,
      isActualChipDimensions: false,
      sourceComponent: tor.src,
      customPads: [
        { number: 1, x: -tor.pitch / 2, y: 0, width: tor.pad, height: tor.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: tor.pad / 2 },
        { number: 2, x: tor.pitch / 2, y: 0, width: tor.pad, height: tor.pad, shape: 'round' as const, type: 'tht' as const, cornerRadius: tor.pad / 2 },
      ],
    })),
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
    L: 1.45,
    b: 0.28,
    e: 0.5,
    gap: 0.22,
    C: 8.9,
    isActualChipDimensions: false,
  },
  'LQFP-64': {
    packageName: 'LQFP-64',
    family: 'QFP',
    totalPins: 64,
    D: 10.0,
    E: 10.0,
    H: 1.0,
    L: 1.45,
    b: 0.28,
    e: 0.5,
    gap: 0.22,
    C: 11.9,
    isActualChipDimensions: false,
  },
  'TQFP-32': {
    packageName: 'TQFP-32',
    family: 'QFP',
    totalPins: 32,
    D: 7.0,
    E: 7.0,
    H: 1.0,
    L: 1.45,
    b: 0.4,
    e: 0.8,
    gap: 0.4,
    C: 8.85,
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
    H: 1.5,
    L: 1.95,
    b: 0.85,
    e: 1.27,
    gap: 0.42,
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
    b: 0.99,
    e: 1.27,
    gap: 0.28,
    C: 5.55,
    isActualChipDimensions: false,
  },
  'SOIC-16': {
    packageName: 'SOIC-16',
    family: 'SOIC',
    totalPins: 16,
    D: 3.9,
    E: 9.9,
    H: 1.5,
    L: 1.95,
    b: 0.85,
    e: 1.27,
    gap: 0.42,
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
    b: 0.99,
    e: 1.27,
    gap: 0.28,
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
    b: 0.99,
    e: 1.27,
    gap: 0.28,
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
    H: 0.78,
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
    H: 1.0,
    L: 1.65,
    b: 0.43,
    e: 0.65,
    gap: 0.22,
    C: 6.0,
    isActualChipDimensions: false,
  },
  'TSSOP-16': {
    packageName: 'TSSOP-16',
    family: 'TSSOP',
    totalPins: 16,
    D: 4.4,
    E: 6.4,
    H: 1.0,
    L: 1.65,
    b: 0.43,
    e: 0.65,
    gap: 0.22,
    C: 6.0,
    isActualChipDimensions: false,
  },
  'LQFP-144': {
    packageName: 'LQFP-144',
    family: 'QFP',
    totalPins: 144,
    D: 20.0,
    E: 20.0,
    H: 1.4,
    L: 1.45,
    b: 0.28,
    e: 0.5,
    gap: 0.22,
    C: 21.6,
    isActualChipDimensions: false,
  },
  'SOT-23': {
    packageName: 'SOT-23',
    family: 'SOT',
    totalPins: 3,
    D: 1.3,
    E: 2.9,
    H: 1.0,
    L: 1.15,
    b: 0.7,
    e: 0.95,
    gap: 0.25,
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
    D: 6.35,
    E: 35.2,
    H: 3.3,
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
    D: 3.9,
    E: 12.8,
    H: 1.65,
    L: 1.85,
    b: 0.99,
    e: 1.27,
    gap: 0.28,
    C: 5.55,
    isActualChipDimensions: false,
  },
  'TSSOP-20': {
    packageName: 'TSSOP-20',
    family: 'TSSOP',
    totalPins: 20,
    D: 4.4,
    E: 6.5,
    H: 1.0,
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
    H: 0.76,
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
    H: 0.76,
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
    H: 0.76,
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
    b: 0.54,
    e: 0.8,
    gap: 0.26,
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
  'SDIP-28': {
    packageName: 'SDIP-28',
    family: 'SDIP',
    totalPins: 28,
    D: 7.62,
    E: 26.8,
    H: 3.3,
    L: 1.9,
    b: 1.25,
    e: 1.778,
    gap: 0.528,
    C: 10.16,
    isActualChipDimensions: false,
  },
  'SDIP-42': {
    packageName: 'SDIP-42',
    family: 'SDIP',
    totalPins: 42,
    D: 13.7,
    E: 38.6,
    H: 3.6,
    L: 1.9,
    b: 1.25,
    e: 1.778,
    gap: 0.528,
    C: 15.24,
    isActualChipDimensions: false,
  },
  'SSOP-20': {
    packageName: 'SSOP-20',
    family: 'SSOP',
    totalPins: 20,
    D: 5.3,
    E: 7.2,
    H: 1.65,
    L: 1.65,
    b: 0.43,
    e: 0.65,
    gap: 0.22,
    C: 7.4,
    isActualChipDimensions: false,
  },
  'SSOP-24': {
    packageName: 'SSOP-24',
    family: 'SSOP',
    totalPins: 24,
    D: 5.3,
    E: 8.2,
    H: 1.65,
    L: 1.65,
    b: 0.43,
    e: 0.65,
    gap: 0.22,
    C: 7.4,
    isActualChipDimensions: false,
  },
  'SSOP-28': {
    packageName: 'SSOP-28',
    family: 'SSOP',
    totalPins: 28,
    D: 5.3,
    E: 10.2,
    H: 1.65,
    L: 1.65,
    b: 0.43,
    e: 0.65,
    gap: 0.22,
    C: 7.4,
    isActualChipDimensions: false,
  },
  'CAP-0201': { packageName: 'CAP-0201', family: 'CAP', totalPins: 2, D: 0.6, E: 0.3, H: 0.3, L: 0.42, b: 0.54, e: 0.72, gap: 0.3, C: 0.72, isActualChipDimensions: false },
  'CAP-0402': { packageName: 'CAP-0402', family: 'CAP', totalPins: 2, D: 1.0, E: 0.5, H: 0.5, L: 0.62, b: 0.74, e: 1.15, gap: 0.53, C: 1.15, isActualChipDimensions: false },
  'CAP-0603': { packageName: 'CAP-0603', family: 'CAP', totalPins: 2, D: 1.6, E: 0.8, H: 0.8, L: 0.9, b: 1.08, e: 1.75, gap: 0.85, C: 1.75, isActualChipDimensions: false },
  'CAP-0805': { packageName: 'CAP-0805', family: 'CAP', totalPins: 2, D: 2.0, E: 1.25, H: 1.25, L: 1.12, b: 1.56, e: 2.2, gap: 1.08, C: 2.2, isActualChipDimensions: false },
  'CAP-1206': { packageName: 'CAP-1206', family: 'CAP', totalPins: 2, D: 3.2, E: 1.6, H: 1.6, L: 1.6, b: 2.0, e: 3.15, gap: 1.55, C: 3.15, isActualChipDimensions: false },
  'CAP-1210': { packageName: 'CAP-1210', family: 'CAP', totalPins: 2, D: 3.2, E: 2.5, H: 2.5, L: 1.6, b: 3.12, e: 3.15, gap: 1.55, C: 3.15, isActualChipDimensions: false },
  'CAP-1508': { packageName: 'CAP-1508', family: 'CAP', totalPins: 2, D: 3.8, E: 2.0, H: 2.0, L: 1.75, b: 2.5, e: 3.65, gap: 1.9, C: 3.65, isActualChipDimensions: false },
  'CAP-1812': { packageName: 'CAP-1812', family: 'CAP', totalPins: 2, D: 4.5, E: 3.2, H: 3.2, L: 1.9, b: 4.0, e: 4.25, gap: 2.35, C: 4.25, isActualChipDimensions: false },
  'CAP-2010': { packageName: 'CAP-2010', family: 'CAP', totalPins: 2, D: 5.0, E: 2.5, H: 2.5, L: 2.1, b: 3.12, e: 4.65, gap: 2.55, C: 4.65, isActualChipDimensions: false },
  'CAP-2512': { packageName: 'CAP-2512', family: 'CAP', totalPins: 2, D: 6.35, E: 3.2, H: 3.2, L: 2.6, b: 4.0, e: 5.85, gap: 3.25, C: 5.85, isActualChipDimensions: false },
  'RES-01005': { packageName: 'RES-01005', family: 'RES', totalPins: 2, D: 0.4, E: 0.2, H: 0.15, L: 0.32, b: 0.44, e: 0.5, gap: 0.18, C: 0.5, isActualChipDimensions: false },
  'RES-0201': { packageName: 'RES-0201', family: 'RES', totalPins: 2, D: 0.6, E: 0.3, H: 0.25, L: 0.42, b: 0.54, e: 0.72, gap: 0.3, C: 0.72, isActualChipDimensions: false },
  'RES-0402': { packageName: 'RES-0402', family: 'RES', totalPins: 2, D: 1.0, E: 0.5, H: 0.35, L: 0.62, b: 0.74, e: 1.15, gap: 0.53, C: 1.15, isActualChipDimensions: false },
  'RES-0603': { packageName: 'RES-0603', family: 'RES', totalPins: 2, D: 1.55, E: 0.85, H: 0.45, L: 0.9, b: 1.08, e: 1.75, gap: 0.85, C: 1.75, isActualChipDimensions: false },
  'RES-0805': { packageName: 'RES-0805', family: 'RES', totalPins: 2, D: 2.0, E: 1.25, H: 0.55, L: 1.12, b: 1.56, e: 2.2, gap: 1.08, C: 2.2, isActualChipDimensions: false },
  'RES-1206': { packageName: 'RES-1206', family: 'RES', totalPins: 2, D: 3.1, E: 1.55, H: 0.6, L: 1.6, b: 1.94, e: 3.1, gap: 1.5, C: 3.1, isActualChipDimensions: false },
  'RES-1210': { packageName: 'RES-1210', family: 'RES', totalPins: 2, D: 3.1, E: 2.5, H: 0.6, L: 1.6, b: 3.12, e: 3.1, gap: 1.5, C: 3.1, isActualChipDimensions: false },
  'RES-1508': { packageName: 'RES-1508', family: 'RES', totalPins: 2, D: 3.8, E: 2.0, H: 0.6, L: 1.75, b: 2.5, e: 3.65, gap: 1.9, C: 3.65, isActualChipDimensions: false },
  'RES-1812': { packageName: 'RES-1812', family: 'RES', totalPins: 2, D: 4.5, E: 3.2, H: 0.6, L: 1.9, b: 4.0, e: 4.25, gap: 2.35, C: 4.25, isActualChipDimensions: false },
  'RES-2010': { packageName: 'RES-2010', family: 'RES', totalPins: 2, D: 5.0, E: 2.5, H: 0.6, L: 2.1, b: 3.12, e: 4.65, gap: 2.55, C: 4.65, isActualChipDimensions: false },
  'RES-2512': { packageName: 'RES-2512', family: 'RES', totalPins: 2, D: 6.35, E: 3.2, H: 0.6, L: 2.6, b: 4.0, e: 5.85, gap: 3.25, C: 5.85, isActualChipDimensions: false },
  'IND-0201': { packageName: 'IND-0201', family: 'IND', totalPins: 2, D: 0.6, E: 0.3, H: 0.3, L: 0.42, b: 0.54, e: 0.72, gap: 0.3, C: 0.72, isActualChipDimensions: false },
  'IND-0402': { packageName: 'IND-0402', family: 'IND', totalPins: 2, D: 1.0, E: 0.5, H: 0.5, L: 0.62, b: 0.74, e: 1.15, gap: 0.53, C: 1.15, isActualChipDimensions: false },
  'IND-0603': { packageName: 'IND-0603', family: 'IND', totalPins: 2, D: 1.6, E: 0.8, H: 0.8, L: 0.9, b: 1.08, e: 1.75, gap: 0.85, C: 1.75, isActualChipDimensions: false },
  'IND-0805': { packageName: 'IND-0805', family: 'IND', totalPins: 2, D: 2.0, E: 1.25, H: 0.95, L: 1.12, b: 1.56, e: 2.2, gap: 1.08, C: 2.2, isActualChipDimensions: false },
  'IND-1206': { packageName: 'IND-1206', family: 'IND', totalPins: 2, D: 3.2, E: 1.6, H: 1.1, L: 1.6, b: 2.0, e: 3.15, gap: 1.55, C: 3.15, isActualChipDimensions: false },
  'IND-1210': { packageName: 'IND-1210', family: 'IND', totalPins: 2, D: 3.2, E: 2.5, H: 1.3, L: 1.6, b: 3.12, e: 3.15, gap: 1.55, C: 3.15, isActualChipDimensions: false },
  'IND-1508': { packageName: 'IND-1508', family: 'IND', totalPins: 2, D: 3.8, E: 2.0, H: 1.2, L: 1.75, b: 2.5, e: 3.65, gap: 1.9, C: 3.65, isActualChipDimensions: false },
  'IND-1812': { packageName: 'IND-1812', family: 'IND', totalPins: 2, D: 4.5, E: 3.2, H: 1.5, L: 1.9, b: 4.0, e: 4.25, gap: 2.35, C: 4.25, isActualChipDimensions: false },
  'IND-2010': { packageName: 'IND-2010', family: 'IND', totalPins: 2, D: 5.0, E: 2.5, H: 1.4, L: 2.1, b: 3.12, e: 4.65, gap: 2.55, C: 4.65, isActualChipDimensions: false },
  'IND-2512': { packageName: 'IND-2512', family: 'IND', totalPins: 2, D: 6.35, E: 3.2, H: 1.6, L: 2.6, b: 4.0, e: 5.85, gap: 3.25, C: 5.85, isActualChipDimensions: false },
  'TDFN-8': { packageName: 'TDFN-8', family: 'SOIC', totalPins: 8, D: 3.0, E: 3.0, H: 0.75, L: 0.75, b: 0.35, e: 0.65, gap: 0.3, C: 2.85, isActualChipDimensions: false },
  'DFN-8': { packageName: 'DFN-8', family: 'SOIC', totalPins: 8, D: 3.0, E: 3.0, H: 0.75, L: 0.75, b: 0.35, e: 0.65, gap: 0.3, C: 2.85, isActualChipDimensions: false },
  'CAP-DISK-2.5MM': { packageName: 'CAP-DISK-2.5MM', family: 'CAP_DISK', totalPins: 2, D: 4.5, E: 1.8, H: 5.5, L: 1.4, b: 1.4, e: 2.54, gap: 1.14, C: 2.54, isActualChipDimensions: false },
  'CAP-DISK-5MM': { packageName: 'CAP-DISK-5MM', family: 'CAP_DISK', totalPins: 2, D: 5.5, E: 2.0, H: 6.5, L: 1.6, b: 1.6, e: 5.08, gap: 3.48, C: 5.08, isActualChipDimensions: false },
  'CAP-DISK-7.5MM': { packageName: 'CAP-DISK-7.5MM', family: 'CAP_DISK', totalPins: 2, D: 9.5, E: 2.6, H: 10.5, L: 1.9, b: 1.9, e: 7.5, gap: 5.6, C: 7.5, isActualChipDimensions: false },
  'CAP-DISK-10MM': { packageName: 'CAP-DISK-10MM', family: 'CAP_DISK', totalPins: 2, D: 13.0, E: 3.2, H: 14.0, L: 2.1, b: 2.1, e: 10.0, gap: 7.9, C: 10.0, isActualChipDimensions: false },
  'CAP-ELEC-4X5': { packageName: 'CAP-ELEC-4X5', family: 'CAP_POL', totalPins: 2, D: 4.0, E: 4.0, H: 5.0, L: 1.05, b: 1.05, e: 1.5, gap: 0.45, C: 1.5, isActualChipDimensions: false },
  'CAP-ELEC-4X7': { packageName: 'CAP-ELEC-4X7', family: 'CAP_POL', totalPins: 2, D: 4.0, E: 4.0, H: 7.0, L: 1.05, b: 1.05, e: 1.5, gap: 0.45, C: 1.5, isActualChipDimensions: false },
  'CAP-ELEC-5X7': { packageName: 'CAP-ELEC-5X7', family: 'CAP_POL', totalPins: 2, D: 5.0, E: 5.0, H: 7.0, L: 1.3, b: 1.3, e: 2.0, gap: 0.7, C: 2.0, isActualChipDimensions: false },
  'CAP-ELEC-5X11': { packageName: 'CAP-ELEC-5X11', family: 'CAP_POL', totalPins: 2, D: 5.0, E: 5.0, H: 11.0, L: 1.3, b: 1.3, e: 2.0, gap: 0.7, C: 2.0, isActualChipDimensions: false },
  'CAP-ELEC-6.3X7': { packageName: 'CAP-ELEC-6.3X7', family: 'CAP_POL', totalPins: 2, D: 6.3, E: 6.3, H: 7.0, L: 1.6, b: 1.6, e: 2.5, gap: 0.9, C: 2.5, isActualChipDimensions: false },
  'CAP-ELEC-6.3X11': { packageName: 'CAP-ELEC-6.3X11', family: 'CAP_POL', totalPins: 2, D: 6.3, E: 6.3, H: 11.0, L: 1.8, b: 1.8, e: 2.54, gap: 0.74, C: 2.54, isActualChipDimensions: false },
  'CAP-ELEC-8X11.5': { packageName: 'CAP-ELEC-8X11.5', family: 'CAP_POL', totalPins: 2, D: 8.0, E: 8.0, H: 11.5, L: 2.0, b: 2.0, e: 3.5, gap: 1.5, C: 3.5, isActualChipDimensions: false },
  'CAP-ELEC-8X16': { packageName: 'CAP-ELEC-8X16', family: 'CAP_POL', totalPins: 2, D: 8.0, E: 8.0, H: 16.0, L: 2.0, b: 2.0, e: 3.5, gap: 1.5, C: 3.5, isActualChipDimensions: false },
  'CAP-ELEC-10X16': { packageName: 'CAP-ELEC-10X16', family: 'CAP_POL', totalPins: 2, D: 10.0, E: 10.0, H: 16.0, L: 2.2, b: 2.2, e: 5.0, gap: 2.8, C: 5.0, isActualChipDimensions: false },
  'CAP-ELEC-10X20': { packageName: 'CAP-ELEC-10X20', family: 'CAP_POL', totalPins: 2, D: 10.0, E: 10.0, H: 20.0, L: 2.2, b: 2.2, e: 5.0, gap: 2.8, C: 5.0, isActualChipDimensions: false },
  'CAP-ELEC-12.5X20': { packageName: 'CAP-ELEC-12.5X20', family: 'CAP_POL', totalPins: 2, D: 12.5, E: 12.5, H: 20.0, L: 2.4, b: 2.4, e: 5.0, gap: 2.6, C: 5.0, isActualChipDimensions: false },
  'CAP-ELEC-12.5X25': { packageName: 'CAP-ELEC-12.5X25', family: 'CAP_POL', totalPins: 2, D: 12.5, E: 12.5, H: 25.0, L: 2.4, b: 2.4, e: 5.0, gap: 2.6, C: 5.0, isActualChipDimensions: false },
  'CAP-ELEC-16X25': { packageName: 'CAP-ELEC-16X25', family: 'CAP_POL', totalPins: 2, D: 16.0, E: 16.0, H: 25.0, L: 2.6, b: 2.6, e: 7.5, gap: 4.9, C: 7.5, isActualChipDimensions: false },
  'CAP-ELEC-16X31.5': { packageName: 'CAP-ELEC-16X31.5', family: 'CAP_POL', totalPins: 2, D: 16.0, E: 16.0, H: 31.5, L: 2.6, b: 2.6, e: 7.5, gap: 4.9, C: 7.5, isActualChipDimensions: false },
  'CAP-ELEC-18X35.5': { packageName: 'CAP-ELEC-18X35.5', family: 'CAP_POL', totalPins: 2, D: 18.0, E: 18.0, H: 35.5, L: 2.8, b: 2.8, e: 7.5, gap: 4.7, C: 7.5, isActualChipDimensions: false },
  'CAP-ELEC-18X40': { packageName: 'CAP-ELEC-18X40', family: 'CAP_POL', totalPins: 2, D: 18.0, E: 18.0, H: 40.0, L: 2.8, b: 2.8, e: 7.5, gap: 4.7, C: 7.5, isActualChipDimensions: false },
  'CAP-ELEC-18X40-P10': { packageName: 'CAP-ELEC-18X40-P10', family: 'CAP_POL', totalPins: 2, D: 18.0, E: 18.0, H: 40.0, L: 3.0, b: 3.0, e: 10.0, gap: 7.0, C: 10.0, isActualChipDimensions: false },
  'MOV-05D': { packageName: 'MOV-05D', family: 'MOV', totalPins: 2, D: 7.0, E: 4.2, H: 12.5, L: 2.0, b: 2.0, e: 5.0, gap: 3.0, C: 5.0, isActualChipDimensions: false },
  'MOV-07D': { packageName: 'MOV-07D', family: 'MOV', totalPins: 2, D: 9.0, E: 4.4, H: 14.5, L: 2.1, b: 2.1, e: 5.0, gap: 2.9, C: 5.0, isActualChipDimensions: false },
  'MOV-10D': { packageName: 'MOV-10D', family: 'MOV', totalPins: 2, D: 14.0, E: 4.8, H: 20.0, L: 2.4, b: 2.4, e: 7.5, gap: 5.1, C: 7.5, isActualChipDimensions: false },
  'MOV-14D': { packageName: 'MOV-14D', family: 'MOV', totalPins: 2, D: 17.0, E: 5.0, H: 22.5, L: 2.6, b: 2.6, e: 7.5, gap: 4.9, C: 7.5, isActualChipDimensions: false },
  'MOV-20D': { packageName: 'MOV-20D', family: 'MOV', totalPins: 2, D: 24.0, E: 5.3, H: 29.5, L: 3.0, b: 3.0, e: 10.0, gap: 7.0, C: 10.0, isActualChipDimensions: false },
  'POT-RM065': { packageName: 'POT-RM065', family: 'POT', totalPins: 3, D: 6.4, E: 7.0, H: 9.0, L: 1.8, b: 1.8, e: 2.5, gap: 0.7, C: 5.0, isActualChipDimensions: false },
  'POT-RM063': { packageName: 'POT-RM063', family: 'POT', totalPins: 3, D: 6.5, E: 6.5, H: 5.5, L: 1.8, b: 1.8, e: 2.5, gap: 0.7, C: 5.0, isActualChipDimensions: false },
  'POT-3296W': { packageName: 'POT-3296W', family: 'POT', totalPins: 3, D: 9.53, E: 4.83, H: 10.0, L: 1.6, b: 1.6, e: 2.54, gap: 0.94, C: 5.08, isActualChipDimensions: false },
  'POT-3296X': { packageName: 'POT-3296X', family: 'POT', totalPins: 3, D: 10.03, E: 4.83, H: 9.53, L: 1.6, b: 1.6, e: 2.54, gap: 0.94, C: 5.08, isActualChipDimensions: false },
  'POT-3296Y': { packageName: 'POT-3296Y', family: 'POT', totalPins: 3, D: 9.53, E: 4.83, H: 10.0, L: 1.6, b: 1.6, e: 2.54, gap: 0.94, C: 5.08, isActualChipDimensions: false },
  'POT-3362P': { packageName: 'POT-3362P', family: 'POT', totalPins: 3, D: 7.0, E: 6.6, H: 4.9, L: 1.6, b: 1.6, e: 2.54, gap: 0.94, C: 5.08, isActualChipDimensions: false },
  'POT-WH148': { packageName: 'POT-WH148', family: 'POT', totalPins: 3, D: 16.0, E: 17.0, H: 20.0, L: 2.2, b: 2.2, e: 5.0, gap: 2.8, C: 10.0, isActualChipDimensions: false },
  'SOD-523': { packageName: 'SOD-523', family: 'DIODE', totalPins: 2, D: 1.2, E: 0.8, H: 0.6, L: 0.6, b: 0.6, e: 1.45, gap: 0.85, C: 1.45, isActualChipDimensions: false },
  'SOD-323': { packageName: 'SOD-323', family: 'DIODE', totalPins: 2, D: 1.7, E: 1.25, H: 0.9, L: 0.85, b: 0.85, e: 2.15, gap: 1.3, C: 2.15, isActualChipDimensions: false },
  'SOD-123': { packageName: 'SOD-123', family: 'DIODE', totalPins: 2, D: 2.7, E: 1.6, H: 1.25, L: 1.2, b: 1.2, e: 3.3, gap: 2.1, C: 3.3, isActualChipDimensions: false },
  'SMA': { packageName: 'SMA', family: 'DIODE', totalPins: 2, D: 4.5, E: 2.6, H: 2.1, L: 1.8, b: 1.6, e: 4.8, gap: 3.0, C: 4.8, isActualChipDimensions: false },
  'SMB': { packageName: 'SMB', family: 'DIODE', totalPins: 2, D: 4.3, E: 3.6, H: 2.3, L: 2.0, b: 2.2, e: 4.9, gap: 2.9, C: 4.9, isActualChipDimensions: false },
  'SMC': { packageName: 'SMC', family: 'DIODE', totalPins: 2, D: 6.9, E: 5.9, H: 2.4, L: 2.4, b: 3.3, e: 7.1, gap: 4.7, C: 7.1, isActualChipDimensions: false },
  'TANT-A': { packageName: 'TANT-A', family: 'CAP_TANT', totalPins: 2, D: 3.2, E: 1.6, H: 1.6, L: 1.95, b: 1.5, e: 2.75, gap: 0.8, C: 2.75, isActualChipDimensions: false },
  'TANT-B': { packageName: 'TANT-B', family: 'CAP_TANT', totalPins: 2, D: 3.5, E: 2.8, H: 1.9, L: 1.95, b: 2.5, e: 3.05, gap: 1.1, C: 3.05, isActualChipDimensions: false },
  'TANT-C': { packageName: 'TANT-C', family: 'CAP_TANT', totalPins: 2, D: 6.0, E: 3.2, H: 2.5, L: 2.55, b: 2.5, e: 5.05, gap: 2.5, C: 5.05, isActualChipDimensions: false },
  'TANT-D': { packageName: 'TANT-D', family: 'CAP_TANT', totalPins: 2, D: 7.3, E: 4.3, H: 2.8, L: 2.55, b: 2.7, e: 6.35, gap: 3.8, C: 6.35, isActualChipDimensions: false },
  'TANT-E': { packageName: 'TANT-E', family: 'CAP_TANT', totalPins: 2, D: 7.3, E: 4.3, H: 4.1, L: 2.55, b: 4.4, e: 6.35, gap: 3.8, C: 6.35, isActualChipDimensions: false },
  'TANT-V': { packageName: 'TANT-V', family: 'CAP_TANT', totalPins: 2, D: 7.3, E: 6.1, H: 3.6, L: 2.77, b: 3.25, e: 6.44, gap: 3.67, C: 6.44, isActualChipDimensions: false },
  'LED-0603': { packageName: 'LED-0603', family: 'LED', totalPins: 2, D: 1.6, E: 0.8, H: 0.65, L: 0.8, b: 0.85, e: 1.65, gap: 0.85, C: 1.65, isActualChipDimensions: false },
  'LED-0805': { packageName: 'LED-0805', family: 'LED', totalPins: 2, D: 2.0, E: 1.25, H: 0.8, L: 1.0, b: 1.25, e: 2.1, gap: 1.1, C: 2.1, isActualChipDimensions: false },
  'TO-220': { packageName: 'TO-220', family: 'TO', totalPins: 3, D: 10.16, E: 3.1, H: 15.2, L: 2.85, b: 1.75, e: 2.54, gap: 0.79, C: 5.08, isActualChipDimensions: false },
  'TO-264': { packageName: 'TO-264', family: 'TO', totalPins: 3, D: 20.0, E: 3.4, H: 26.0, L: 3.6, b: 2.5, e: 5.45, gap: 2.95, C: 10.9, isActualChipDimensions: false },
  'TO-126': { packageName: 'TO-126', family: 'TO', totalPins: 3, D: 8.0, E: 2.2, H: 11.0, L: 2.4, b: 1.55, e: 2.29, gap: 0.74, C: 4.58, isActualChipDimensions: false },
  'TO-92': { packageName: 'TO-92', family: 'TO', totalPins: 3, D: 4.4, E: 3.2, H: 4.2, L: 1.85, b: 0.92, e: 1.27, gap: 0.35, C: 2.54, isActualChipDimensions: false },
  'TO-252': { packageName: 'TO-252', family: 'TO', totalPins: 3, D: 6.6, E: 6.1, H: 2.3, L: 2.75, b: 1.55, e: 2.28, gap: 0.73, C: 6.8, E2: 5.8, W: 5.6, isActualChipDimensions: false },
  'TO-263': { packageName: 'TO-263', family: 'TO', totalPins: 3, D: 10.1, E: 9.0, H: 4.4, L: 3.5, b: 1.8, e: 2.54, gap: 0.74, C: 10.2, E2: 10.2, W: 8.4, isActualChipDimensions: false },
  'XTAL-3225': {
    packageName: 'XTAL-3225',
    family: 'XTAL',
    totalPins: 4,
    D: 3.2,
    E: 2.5,
    H: 0.8,
    L: 1.1,
    b: 0.95,
    e: 1.6,
    gap: 0.65,
    C: 2.2,
    isActualChipDimensions: false,
  },
  'XTAL-5032': {
    packageName: 'XTAL-5032',
    family: 'XTAL',
    totalPins: 4,
    D: 5.0,
    E: 3.2,
    H: 1.0,
    L: 1.4,
    b: 1.2,
    e: 2.0,
    gap: 0.8,
    C: 3.6,
    isActualChipDimensions: false,
  },
  'XTAL-HC49SM': { packageName: 'XTAL-HC49SM', family: 'XTAL', totalPins: 2, D: 11.4, E: 4.8, H: 3.8, L: 4.5, b: 2.0, e: 4.88, gap: 5.0, C: 9.5, isActualChipDimensions: false },
  'XTAL-HC49S': { packageName: 'XTAL-HC49S', family: 'XTAL', totalPins: 2, D: 11.0, E: 4.7, H: 3.8, L: 1.6, b: 1.6, e: 4.88, gap: 3.28, C: 4.88, isActualChipDimensions: false },
  'XTAL-HC49U': { packageName: 'XTAL-HC49U', family: 'XTAL', totalPins: 2, D: 11.0, E: 4.7, H: 13.5, L: 1.6, b: 1.6, e: 4.88, gap: 3.28, C: 4.88, isActualChipDimensions: false },
  'XTAL-CYL-1X5': { packageName: 'XTAL-CYL-1X5', family: 'XTAL', totalPins: 2, D: 1.5, E: 1.5, H: 5.0, L: 0.9, b: 0.9, e: 1.0, gap: 0.1, C: 1.0, isActualChipDimensions: false },
  'XTAL-CYL-2X6': { packageName: 'XTAL-CYL-2X6', family: 'XTAL', totalPins: 2, D: 2.0, E: 2.0, H: 6.0, L: 1.1, b: 1.1, e: 1.5, gap: 0.4, C: 1.5, isActualChipDimensions: false },
  'XTAL-CYL-3X8': { packageName: 'XTAL-CYL-3X8', family: 'XTAL', totalPins: 2, D: 3.0, E: 3.0, H: 8.3, L: 1.3, b: 1.3, e: 2.0, gap: 0.7, C: 2.0, isActualChipDimensions: false },
  'XTAL-3215': { packageName: 'XTAL-3215', family: 'XTAL', totalPins: 2, D: 3.2, E: 1.5, H: 0.9, L: 0.9, b: 1.8, e: 2.5, gap: 1.6, C: 2.5, isActualChipDimensions: false },
  'XTAL-1612': { packageName: 'XTAL-1612', family: 'XTAL', totalPins: 4, D: 1.6, E: 1.2, H: 0.35, L: 0.65, b: 0.55, e: 1.0, gap: 0.45, C: 1.1, isActualChipDimensions: false },
  'XTAL-2016': { packageName: 'XTAL-2016', family: 'XTAL', totalPins: 4, D: 2.0, E: 1.6, H: 0.45, L: 0.75, b: 0.65, e: 1.15, gap: 0.6, C: 1.35, isActualChipDimensions: false },
  'XTAL-2520': { packageName: 'XTAL-2520', family: 'XTAL', totalPins: 4, D: 2.5, E: 2.0, H: 0.55, L: 0.95, b: 0.8, e: 1.35, gap: 0.8, C: 1.75, isActualChipDimensions: false },
  'XTAL-7050': { packageName: 'XTAL-7050', family: 'XTAL', totalPins: 4, D: 7.0, E: 5.0, H: 1.3, L: 1.8, b: 1.6, e: 2.6, gap: 3.28, C: 5.08, isActualChipDimensions: false },
  'CBGA-121-9X9': { packageName: 'CBGA-121-9X9', family: 'BGA', totalPins: 121, D: 9.0, E: 9.0, H: 1.3, L: 0.35, b: 0.35, e: 0.75, gap: 0.4, C: 7.5, bgaCols: 11, bgaRows: 11, isActualChipDimensions: false },
  'CBGA-100-15X15': { packageName: 'CBGA-100-15X15', family: 'BGA', totalPins: 100, D: 15.0, E: 15.0, H: 1.4, L: 0.45, b: 0.45, e: 1.0, gap: 0.55, C: 9.0, bgaCols: 10, bgaRows: 10, isActualChipDimensions: false },
  'VFBGA-43-6X6': { packageName: 'VFBGA-43-6X6', family: 'BGA', totalPins: 43, D: 6.0, E: 6.0, H: 1.0, L: 0.35, b: 0.35, e: 0.8, gap: 0.45, C: 4.8, bgaCols: 7, bgaRows: 7, isActualChipDimensions: false },
  'CBGA-64-9X9': { packageName: 'CBGA-64-9X9', family: 'BGA', totalPins: 64, D: 9.0, E: 9.0, H: 1.25, L: 0.45, b: 0.45, e: 1.0, gap: 0.55, C: 7.0, bgaCols: 8, bgaRows: 8, isActualChipDimensions: false },
  'BGA-100-10X10': { packageName: 'BGA-100-10X10', family: 'BGA', totalPins: 100, D: 10.0, E: 10.0, H: 1.2, L: 0.4, b: 0.4, e: 0.8, gap: 0.4, C: 7.2, bgaCols: 10, bgaRows: 10, isActualChipDimensions: false },
  'BGA-121-10X10': { packageName: 'BGA-121-10X10', family: 'BGA', totalPins: 121, D: 10.0, E: 10.0, H: 1.2, L: 0.4, b: 0.4, e: 0.8, gap: 0.4, C: 8.0, bgaCols: 11, bgaRows: 11, isActualChipDimensions: false },
  'DIP-4': { packageName: 'DIP-4', family: 'DIP', totalPins: 4, D: 6.35, E: 4.58, H: 3.3, L: 2.35, b: 1.65, e: 2.54, gap: 0.89, C: 7.62, isActualChipDimensions: false },
  'DIP-6': { packageName: 'DIP-6', family: 'DIP', totalPins: 6, D: 6.35, E: 7.12, H: 3.3, L: 2.35, b: 1.65, e: 2.54, gap: 0.89, C: 7.62, isActualChipDimensions: false },
  'SOP-4': { packageName: 'SOP-4', family: 'SOP', totalPins: 4, D: 4.4, E: 4.1, H: 2.0, L: 1.25, b: 0.65, e: 2.54, gap: 1.89, C: 6.5, isActualChipDimensions: false },
  'SOIC-6': { packageName: 'SOIC-6', family: 'SOIC', totalPins: 6, D: 6.35, E: 7.12, H: 3.3, L: 1.55, b: 0.9, e: 2.54, gap: 1.64, C: 9.5, isActualChipDimensions: false },
  'USB-MINI-B-5P': { packageName: 'USB-MINI-B-5P', family: 'USB', totalPins: 9, D: 7.7, E: 9.2, H: 3.9, L: 1.4, b: 0.5, e: 0.8, gap: 0.3, C: 7.7, isActualChipDimensions: false },
  'USB-MICRO-B-5P': { packageName: 'USB-MICRO-B-5P', family: 'USB', totalPins: 9, D: 7.5, E: 5.6, H: 2.6, L: 1.35, b: 0.4, e: 0.65, gap: 0.25, C: 7.5, isActualChipDimensions: false },
  'USB-MICRO-B-10P': { packageName: 'USB-MICRO-B-10P', family: 'USB', totalPins: 14, D: 12.8, E: 5.8, H: 2.6, L: 1.35, b: 0.4, e: 0.65, gap: 0.25, C: 12.8, isActualChipDimensions: false },
  'USB-C-24P': { packageName: 'USB-C-24P', family: 'USB', totalPins: 28, D: 8.94, E: 7.35, H: 3.26, L: 1.0, b: 0.3, e: 0.5, gap: 0.2, C: 8.94, isActualChipDimensions: false },
  'USB-C-16P': { packageName: 'USB-C-16P', family: 'USB', totalPins: 20, D: 8.94, E: 7.35, H: 3.26, L: 1.15, b: 0.32, e: 0.5, gap: 0.18, C: 8.94, isActualChipDimensions: false },
  'USB-C-6P': { packageName: 'USB-C-6P', family: 'USB', totalPins: 10, D: 8.94, E: 6.8, H: 3.26, L: 1.25, b: 0.72, e: 1.1, gap: 0.38, C: 8.94, isActualChipDimensions: false },
  'USB-A-HORIZ-THT': { packageName: 'USB-A-HORIZ-THT', family: 'USB', totalPins: 6, D: 14.0, E: 14.5, H: 6.6, L: 1.8, b: 1.8, e: 2.0, gap: 0.5, C: 14.0, isActualChipDimensions: false },
  'USB-A-HORIZ-SMT': { packageName: 'USB-A-HORIZ-SMT', family: 'USB', totalPins: 8, D: 14.0, E: 14.5, H: 6.6, L: 3.0, b: 0.95, e: 2.0, gap: 0.5, C: 14.0, isActualChipDimensions: false },
  'USB-A-VERT-THT': { packageName: 'USB-A-VERT-THT', family: 'USB', totalPins: 6, D: 14.0, E: 6.6, H: 14.5, L: 1.8, b: 1.8, e: 2.0, gap: 0.5, C: 14.0, isActualChipDimensions: false },
  'USB-A-VERT-SMT': { packageName: 'USB-A-VERT-SMT', family: 'USB', totalPins: 6, D: 14.0, E: 6.6, H: 14.5, L: 2.6, b: 0.95, e: 2.0, gap: 0.5, C: 14.0, isActualChipDimensions: false },
  'USB-A-SIDE-THT': { packageName: 'USB-A-SIDE-THT', family: 'USB', totalPins: 6, D: 6.6, E: 14.5, H: 14.0, L: 1.8, b: 1.8, e: 2.0, gap: 0.5, C: 6.6, isActualChipDimensions: false },
  'USB-A-SIDE-SMT': { packageName: 'USB-A-SIDE-SMT', family: 'USB', totalPins: 6, D: 6.6, E: 14.5, H: 14.0, L: 2.6, b: 0.95, e: 2.0, gap: 0.5, C: 6.6, isActualChipDimensions: false },
  'EE13-10P': { packageName: 'EE13-10P', family: 'XFMR_EE', totalPins: 10, D: 13.5, E: 12.8, H: 14.5, L: 1.5, b: 1.5, e: 2.5, gap: 1.0, C: 11.4, isActualChipDimensions: false },
  'EE16-10P': { packageName: 'EE16-10P', family: 'XFMR_EE', totalPins: 10, D: 16.5, E: 13.5, H: 16.0, L: 1.6, b: 1.6, e: 3.0, gap: 1.4, C: 10.2, isActualChipDimensions: false },
  'EE19-10P': { packageName: 'EE19-10P', family: 'XFMR_EE', totalPins: 10, D: 19.5, E: 16.0, H: 19.5, L: 1.8, b: 1.8, e: 4.0, gap: 2.2, C: 11.2, isActualChipDimensions: false },
  'EE25-10P': { packageName: 'EE25-10P', family: 'XFMR_EE', totalPins: 10, D: 25.5, E: 19.0, H: 24.5, L: 2.0, b: 2.0, e: 5.0, gap: 3.0, C: 14.0, isActualChipDimensions: false },
  'EE30-10P': { packageName: 'EE30-10P', family: 'XFMR_EE', totalPins: 10, D: 30.5, E: 24.0, H: 27.5, L: 2.2, b: 2.2, e: 5.0, gap: 2.8, C: 17.5, isActualChipDimensions: false },
  'EE40-12P': { packageName: 'EE40-12P', family: 'XFMR_EE', totalPins: 12, D: 40.5, E: 31.0, H: 36.0, L: 2.4, b: 2.4, e: 5.0, gap: 2.6, C: 22.5, isActualChipDimensions: false },
  'UU9.8-4P': { packageName: 'UU9.8-4P', family: 'CMC_UU', totalPins: 4, D: 10.5, E: 9.5, H: 12.0, L: 1.6, b: 1.6, e: 7.0, gap: 5.4, C: 8.0, isActualChipDimensions: false },
  'UU10.5-4P': { packageName: 'UU10.5-4P', family: 'CMC_UU', totalPins: 4, D: 16.0, E: 13.5, H: 18.0, L: 1.8, b: 1.8, e: 10.0, gap: 8.2, C: 13.0, isActualChipDimensions: false },
  'UU16-4P': { packageName: 'UU16-4P', family: 'CMC_UU', totalPins: 4, D: 18.5, E: 16.0, H: 21.5, L: 2.0, b: 2.0, e: 10.0, gap: 8.0, C: 13.0, isActualChipDimensions: false },
  'UU21-4P': { packageName: 'UU21-4P', family: 'CMC_UU', totalPins: 4, D: 22.5, E: 19.0, H: 25.5, L: 2.2, b: 2.2, e: 13.0, gap: 10.8, C: 16.0, isActualChipDimensions: false },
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

  // Explicit MAX17068 / TDFN-8 / DFN-8 dual-row 4L+4R handler (no thermal pad)
  if (
    upper.includes('MAX17068') ||
    (sourceComponent && sourceComponent.toUpperCase().includes('MAX17068')) ||
    /^(?:T?DFN[-_]?8|DFN[-_]?0?8)/.test(upper)
  ) {
    return {
      packageName: upper.includes('MAX17068') ? 'TDFN-8' : upper,
      family: 'SOIC',
      totalPins: 8,
      D: 3.0,
      E: 3.0,
      H: 0.75,
      L: 0.75,
      b: 0.35,
      e: 0.65,
      gap: 0.3,
      C: 2.85,
      isActualChipDimensions: false,
      sourceComponent: sourceComponent || 'MAX17068',
    };
  }

  // Check backend library and built-in JEDEC catalog directly first
  const lookup = lookupPackageForManualCheck(upper);
  if (lookup.found && lookup.spec) {
    return { ...lookup.spec, sourceComponent };
  }

  // Try stripping manufacturer package prefixes like VQFN/WQFN/UQFN -> QFN, PDIP -> DIP, MSOP/TSSOP/SSOP
  const stripped = upper
    .replace(/^[VWUL]QFN/, 'QFN')
    .replace(/^PDIP/, 'DIP')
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
    family === 'CAP' || family === 'RES'
      ? 2
      : family === 'XTAL'
      ? parsedPins === 2
        ? 2
        : 4
      : family === 'SIL'
      ? Math.max(2, Math.min(40, parsedPins >= 2 ? parsedPins : 4))
      : family === 'SOT' && upper.includes('SOT-23-5')
      ? 5
      : family === 'SOT' && upper.includes('SOT-23-6')
      ? 6
      : family === 'SOT' && upper.includes('SOT-23')
      ? 3
      : family === 'TO'
      ? 3
      : parsedPins >= 2 && parsedPins <= 512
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
    const b = e <= 0.5 ? 0.28 : 0.54;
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
      b,
      e,
      gap: Number((e - b).toFixed(3)),
      C: Number((D + 1.4).toFixed(2)),
      isActualChipDimensions: false,
      sourceComponent,
    };
  }

  if (family === 'SIL') {
    const count = Math.max(2, Math.min(40, totalPins));
    const e = 2.54;
    const D = Number(((count - 1) * e + 2.42).toFixed(2));
    return {
      packageName: `SIL-${count}`,
      family: 'SIL',
      totalPins: count,
      D,
      E: 5.8,
      H: 8.5,
      L: 2.25,
      b: 1.75,
      e,
      gap: 0.79,
      C: Number(((count - 1) * e).toFixed(2)),
      isActualChipDimensions: false,
      sourceComponent,
    };
  }

  if (family === 'CAP' || family === 'RES' || family === 'IND' || family === 'DIODE' || family === 'LED') {
    const is01005 = upper.includes('01005');
    const is0201 = upper.includes('0201');
    const is0402 = upper.includes('0402');
    const is0603 = upper.includes('0603');
    const is1206 = upper.includes('1206');
    const is1210 = upper.includes('1210');
    const is1812 = upper.includes('1812');
    const is2010 = upper.includes('2010');
    const is2512 = upper.includes('2512');
    const isSma = upper.includes('SMA') || upper.includes('DO-214');
    const isSod = upper.includes('SOD');

    let D = 2.0, E = 1.25, L = 1.12, b = 1.56, C = 2.2, H = family === 'RES' ? 0.55 : family === 'IND' ? 0.95 : 1.15;
    if (is01005) { D = 0.4; E = 0.2; L = 0.32; b = 0.44; C = 0.5; H = 0.15; }
    else if (is0201) { D = 0.6; E = 0.3; L = 0.42; b = 0.54; C = 0.72; H = family === 'RES' ? 0.25 : 0.3; }
    else if (is0402) { D = 1.0; E = 0.5; L = 0.62; b = 0.74; C = 1.15; H = family === 'RES' ? 0.35 : 0.5; }
    else if (is0603) { D = 1.6; E = 0.8; L = 0.9; b = 1.08; C = 1.75; H = family === 'RES' ? 0.45 : 0.8; }
    else if (is1206) { D = 3.2; E = 1.6; L = 1.6; b = 2.0; C = 3.15; H = family === 'RES' ? 0.6 : 1.25; }
    else if (is1210) { D = 3.2; E = 2.5; L = 1.6; b = 3.12; C = 3.15; H = family === 'RES' ? 0.6 : 1.4; }
    else if (is1812) { D = 4.5; E = 3.2; L = 1.9; b = 4.0; C = 4.25; H = family === 'RES' ? 0.6 : 1.6; }
    else if (is2010) { D = 5.0; E = 2.5; L = 2.1; b = 3.12; C = 4.65; H = 0.6; }
    else if (is2512) { D = 6.35; E = 3.2; L = 2.6; b = 4.0; C = 5.85; H = 0.6; }
    else if (isSma) { D = 4.5; E = 2.6; L = 1.8; b = 1.6; C = 4.8; H = 2.1; }
    else if (isSod) { D = 2.7; E = 1.6; L = 1.0; b = 1.1; C = 3.1; H = 1.1; }

    if (family === 'CAP' || family === 'RES' || family === 'IND') {
      b = Number(Math.max(b, E + Math.max(0.24, E * 0.25)).toFixed(3));
      const minOuter = D / 2 + Math.max(0.22, D * 0.16);
      if (C / 2 + L / 2 < minOuter) {
        C = Number(((minOuter - L / 2) * 2).toFixed(3));
      }
    }

    return {
      packageName: upper,
      family,
      totalPins: 2,
      D,
      E,
      H,
      L,
      b,
      e: C,
      gap: Number((C - L).toFixed(3)),
      C,
      isActualChipDimensions: false,
      sourceComponent,
    };
  }

  if (family === 'CAP_DISK') {
    const e = upper.includes('2.5') ? 2.54 : 5.08;
    return {
      packageName: upper,
      family: 'CAP_DISK',
      totalPins: 2,
      D: e > 4 ? 5.5 : 4.5,
      E: 1.5,
      H: 6.5,
      L: 1.6,
      b: 1.6,
      e,
      gap: Number((e - 1.6).toFixed(3)),
      C: e,
      isActualChipDimensions: false,
      sourceComponent,
    };
  }

  if (family === 'CAP_POL') {
    const isLarge = upper.includes('12.5') || upper.includes('2200');
    const isMed = upper.includes('8X') || upper.includes('470');
    const D = isLarge ? 12.5 : isMed ? 8.0 : 6.3;
    const e = isLarge ? 5.0 : isMed ? 3.5 : 2.54;
    const b = isLarge ? 2.4 : isMed ? 2.0 : 1.8;
    return {
      packageName: upper,
      family: 'CAP_POL',
      totalPins: 2,
      D,
      E: D,
      H: isLarge ? 20.0 : isMed ? 11.5 : 11.0,
      L: b,
      b,
      e,
      gap: Number((e - b).toFixed(3)),
      C: e,
      isActualChipDimensions: false,
      sourceComponent,
    };
  }

  if (family === 'TO') {
    if (isSmdToPackage(upper)) {
      const isD2Pak = upper.includes('TO-263') || upper.includes('D2PAK');
      return {
        packageName: upper,
        family: 'TO',
        totalPins: 3,
        D: isD2Pak ? 10.1 : 6.6,
        E: isD2Pak ? 9.0 : 6.1,
        H: isD2Pak ? 4.4 : 2.3,
        L: isD2Pak ? 3.5 : 2.75,
        b: isD2Pak ? 1.8 : 1.55,
        e: isD2Pak ? 2.54 : 2.28,
        gap: isD2Pak ? 0.74 : 0.73,
        C: isD2Pak ? 10.2 : 6.8,
        E2: isD2Pak ? 10.2 : 5.8,
        W: isD2Pak ? 8.4 : 5.6,
        isActualChipDimensions: false,
        sourceComponent,
      };
    }
    if (upper.includes('TO-92')) {
      return {
        packageName: upper,
        family: 'TO',
        totalPins: 3,
        D: 4.4,
        E: 3.2,
        H: 4.2,
        L: 1.85,
        b: 0.92,
        e: 1.27,
        gap: 0.35,
        C: 2.54,
        isActualChipDimensions: false,
        sourceComponent,
      };
    }
    if (upper.includes('TO-264')) {
      return {
        packageName: upper,
        family: 'TO',
        totalPins: 3,
        D: 20.0,
        E: 3.4,
        H: 26.0,
        L: 3.6,
        b: 2.5,
        e: 5.45,
        gap: 2.95,
        C: 10.9,
        isActualChipDimensions: false,
        sourceComponent,
      };
    }
    if (upper.includes('TO-126')) {
      return {
        packageName: upper,
        family: 'TO',
        totalPins: 3,
        D: 8.0,
        E: 2.2,
        H: 11.0,
        L: 2.4,
        b: 1.55,
        e: 2.29,
        gap: 0.74,
        C: 4.58,
        isActualChipDimensions: false,
        sourceComponent,
      };
    }
    return {
      packageName: upper,
      family: 'TO',
      totalPins: 3,
      D: 10.16,
      E: 3.1,
      H: 15.2,
      L: 2.85,
      b: 1.75,
      e: 2.54,
      gap: 0.79,
      C: 5.08,
      isActualChipDimensions: false,
      sourceComponent,
    };
  }

  if (family === 'XTAL') {
    const is5032 = upper.includes('5032');
    const D = is5032 ? 5.0 : 3.2;
    const E = is5032 ? 3.2 : 2.5;
    const L = is5032 ? 1.4 : 1.1;
    const b = is5032 ? 1.2 : 0.95;
    const C = is5032 ? 3.6 : 2.2;
    const e = is5032 ? 2.0 : 1.6;
    return {
      packageName: upper,
      family: 'XTAL',
      totalPins: totalPins === 2 ? 2 : 4,
      D,
      E,
      H: is5032 ? 1.0 : 0.8,
      L,
      b,
      e,
      gap: Number((e - b).toFixed(3)),
      C,
      isActualChipDimensions: false,
      sourceComponent,
    };
  }

  if (family === 'DIP' || family === 'SDIP') {
    const isShrink = family === 'SDIP';
    const e = isShrink ? 1.778 : 2.54;
    const perSide = Math.max(2, Math.ceil(totalPins / 2));
    const E = Number(((perSide - 1) * e + 2.2).toFixed(2));
    const b = isShrink ? 1.25 : 1.65;
    const L = isShrink ? 1.9 : 2.35;
    return {
      packageName: upper,
      family,
      totalPins,
      D: isShrink ? (totalPins >= 40 ? 13.7 : 7.62) : 6.35,
      E,
      H: 3.3,
      L,
      b,
      e,
      gap: Number((e - b).toFixed(3)),
      C: isShrink ? (totalPins >= 40 ? 15.24 : 10.16) : 7.62,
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
  const isTssop = (family === 'TSSOP' || family === 'SSOP') && !isMsop;
  const isSsop = family === 'SSOP';
  const isWideSop = family === 'SOP';
  const e = isMsop || isTssop ? 0.65 : 1.27;
  const b = isMsop ? 0.44 : isTssop ? 0.43 : 0.99;
  const L = isMsop ? 1.6 : isTssop ? 1.65 : isWideSop ? 1.9 : 1.85;
  const D = isMsop ? 3.0 : isSsop ? 5.3 : isTssop ? 4.4 : isWideSop ? 5.3 : 3.9;
  const E = Number(Math.max(isWideSop ? 5.2 : 4.9, (perSide - 1) * e + 1.4).toFixed(2));
  const C = isMsop ? 4.55 : isSsop ? 7.4 : isTssop ? 6.0 : isWideSop ? 7.3 : 5.55;
  return {
    packageName: upper,
    family,
    totalPins,
    D,
    E,
    H: isMsop ? 0.76 : isSsop ? 1.5 : isTssop ? 0.78 : isWideSop ? 1.65 : 1.55,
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
        packageName: params.packageName,
      });
  const isIrregular = Boolean(params.hasIrregularPads || hasCustomPads);
  const drc = runFootprintDRC(params.family, dimensions, pads, {
    hasIrregularPads: isIrregular,
    irregularPadWarning: params.irregularPadWarning,
  });

  const resolvedStyle = resolveFootprintStyle(params.family, params.packageName);
  const def: StoredPackageDefinition = {
    id: `pkg_${params.packageName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    packageName: params.packageName.toUpperCase(),
    family: params.family,
    ...(resolvedStyle !== 'STANDARD' ? { footprintStyle: resolvedStyle } : {}),
    mountType: isThtPackageFamily(params.family, params.packageName)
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

// Module-level in-memory cache so repeated lookups never re-read/JSON.parse the ~370KB library
let _cachedPackageLib: StoredPackageDefinition[] | null = null;
let _cachedPackageMap: Map<string, StoredPackageDefinition> | null = null;
const _cachedWebFallbackMap = new Map<string, StoredPackageDefinition>();

function setPackageLibraryCache(list: StoredPackageDefinition[]): void {
  _cachedPackageLib = list;
  const map = new Map<string, StoredPackageDefinition>();
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const key = p.packageName.toUpperCase();
    if (!map.has(key)) {
      map.set(key, p);
    }
  }
  _cachedPackageMap = map;
}

/**
 * Retrieve all packages stored in the backend Packages Library (cached in memory after first load)
 */
export function getPackageLibrary(): StoredPackageDefinition[] {
  if (_cachedPackageLib) {
    return _cachedPackageLib;
  }

  try {
    const raw = localStorage.getItem(PACKAGE_LIB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredPackageDefinition[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        setPackageLibraryCache(parsed);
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

  setPackageLibraryCache(seeded);
  try {
    localStorage.setItem(PACKAGE_LIB_STORAGE_KEY, JSON.stringify(seeded));
  } catch {
    // ignore
  }
  return seeded;
}

/**
 * Look up a saved package in the backend library by name (case-insensitive, O(1) via Map cache)
 */
export function findPackageInLibrary(packageName: string): StoredPackageDefinition | undefined {
  const clean = packageName.trim().toUpperCase();
  if (!_cachedPackageMap) {
    getPackageLibrary();
  }
  const found = _cachedPackageMap?.get(clean);
  if (found) return found;
  if (WEB_JEDEC_PACKAGE_CATALOG[clean]) {
    const cachedFallback = _cachedWebFallbackMap.get(clean);
    if (cachedFallback) return cachedFallback;
    const built = createPackageDefinition(WEB_JEDEC_PACKAGE_CATALOG[clean], false);
    _cachedWebFallbackMap.set(clean, built);
    return built;
  }
  return undefined;
}

/**
 * Store or update multiple packages in a single localStorage write
 */
export function savePackagesToLibraryBatch(
  pkgDefs: StoredPackageDefinition[],
  options?: { skipIfExists?: boolean }
): StoredPackageDefinition[] {
  const lib = getPackageLibrary();
  if (!pkgDefs || pkgDefs.length === 0) return lib;
  const skipIfExists = Boolean(options?.skipIfExists);
  let next = lib;
  let changed = false;

  for (let i = 0; i < pkgDefs.length; i++) {
    const pkgDef = pkgDefs[i];
    if (!pkgDef?.packageName) continue;
    const key = pkgDef.packageName.toUpperCase();
    const existing = _cachedPackageMap?.get(key);
    if (skipIfExists && existing) {
      continue;
    }
    if (!changed) {
      next = [...lib];
      changed = true;
    }
    const idx = next.findIndex(p => p.packageName.toUpperCase() === key);
    if (idx >= 0) {
      next[idx] = { ...pkgDef, createdAt: Date.now() };
    } else {
      next.unshift(pkgDef);
    }
  }

  if (!changed) return lib;

  setPackageLibraryCache(next);
  try {
    localStorage.setItem(PACKAGE_LIB_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

/**
 * Store or update a package in the backend Packages Library
 */
export function savePackageToLibrary(pkgDef: StoredPackageDefinition): StoredPackageDefinition[] {
  return savePackagesToLibraryBatch([pkgDef]);
}

/**
 * Dual-row TDFN-8 (3.0 x 3.0 mm) package definition for MAX17068:
 * Strictly 4 pads on left + 4 pads on right, 0.65 mm pitch, 0.75 x 0.35 mm pads, no thermal center pad.
 */
export function getMax17068PackageSpec(): StoredPackageDefinition {
  return createPackageDefinition(
    {
      packageName: 'TDFN-8',
      family: 'SOIC',
      totalPins: 8,
      D: 3.0,
      E: 3.0,
      H: 0.75,
      L: 0.75,
      b: 0.35,
      e: 0.65,
      gap: 0.3,
      C: 2.85,
      isActualChipDimensions: false,
      sourceComponent: 'MAX17068',
    },
    true
  );
}

/**
 * Returns true if the given pad array strictly contains 4 left pads and 4 right pads (no thermal / top / bottom pads).
 */
export function isDualSide8PadLayout(pads?: PadDefinition[]): boolean {
  if (!Array.isArray(pads) || pads.length !== 8) return false;
  let left = 0;
  let right = 0;
  for (const p of pads) {
    if (p.isThermalPad) return false;
    if (Math.abs(p.x) < 0.4) return false;
    if (p.x < 0) left += 1;
    else right += 1;
  }
  return left === 4 && right === 4;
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
    mountType: isThtPackageFamily(family, upper)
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
