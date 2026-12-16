import * as THREE from 'three';
import { ElectronicComponent } from '../types';
import { resolveComponentTaxonomy } from './componentClassifier';
import { isSmdToPackage } from './packageLibrary';

export function createMarkingTexture(
  title: string,
  subtitle: string,
  opts: {
    bg: string;
    fg: string;
    accent: string;
    showPin1Dot?: boolean;
    showUNotch?: boolean;
    orientLengthwise?: boolean;
    gridLines?: boolean;
  }
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = opts.bg;
  ctx.fillRect(0, 0, 512, 512);

  if (opts.gridLines) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 2;
    for (let i = 32; i < 512; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 24);
      ctx.lineTo(i, 488);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(24, i);
      ctx.lineTo(488, i);
      ctx.stroke();
    }
    ctx.strokeStyle = opts.accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, 472, 472);
  }

  // Painted subtle U-notch crescent at Pin-1 end (z = -td -> top edge y = 0) instead of floating cylinder
  if (opts.showUNotch) {
    ctx.fillStyle = '#0c1017';
    ctx.beginPath();
    ctx.arc(256, 0, 46, 0, Math.PI, false);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(256, 0, 46, 0.08, Math.PI - 0.08, false);
    ctx.stroke();
  }

  if (opts.showPin1Dot !== false) {
    ctx.fillStyle = opts.accent;
    ctx.beginPath();
    ctx.arc(opts.orientLengthwise ? 112 : 68, opts.orientLengthwise ? 74 : 68, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = opts.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cleanTitle = (title || 'IC').slice(0, 14);

  if (opts.orientLengthwise) {
    // Rotate -90 deg so text runs lengthwise along Z (+Z -> -Z Pin-1 end) matching DIP/SOIC packages
    ctx.save();
    ctx.translate(256, 268);
    ctx.rotate(-Math.PI / 2);
    ctx.font = `700 ${cleanTitle.length > 9 ? 48 : 62}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(cleanTitle, 0, subtitle ? -16 : 0);
    if (subtitle) {
      ctx.fillStyle = opts.accent;
      ctx.font = '600 26px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(subtitle.slice(0, 18), 0, 38);
    }
    ctx.restore();
  } else {
    ctx.font = `700 ${cleanTitle.length > 9 ? 44 : 56}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(cleanTitle, 256, 230);

    if (subtitle) {
      ctx.fillStyle = opts.accent;
      ctx.font = '600 28px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(subtitle.slice(0, 20), 256, 300);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface PadHoleCutout {
  kind: 'round' | 'slot';
  radius: number;
  slotLen?: number;
}

export function buildHolePath2D(hole: PadHoleCutout, cx = 0, cy = 0): THREE.Path {
  const path = new THREE.Path();
  const r = Math.max(0.006, hole.radius);
  if (hole.kind === 'slot' && (hole.slotLen ?? 0) > r * 2.05) {
    const straight = Math.max(0.004, hole.slotLen! - r * 2);
    const halfS = straight / 2;
    path.absarc(cx + halfS, cy, r, -Math.PI / 2, Math.PI / 2, false);
    path.absarc(cx - halfS, cy, r, Math.PI / 2, (Math.PI * 3) / 2, false);
    path.closePath();
  } else {
    path.absarc(cx, cy, r, 0, Math.PI * 2, true);
  }
  return path;
}

export function createRoundedCopperPadGeometry(
  pw: number,
  ph: number,
  depth: number,
  cornerRadiusWorld?: number,
  isChamferThermal = false,
  hole?: PadHoleCutout
): THREE.ExtrudeGeometry {
  const hw = pw / 2;
  const hh = ph / 2;
  const r = Math.min(
    Math.max(0.004, cornerRadiusWorld && cornerRadiusWorld > 0 ? cornerRadiusWorld : Math.min(pw, ph) * 0.1),
    Math.max(0.002, hw - 0.0005),
    Math.max(0.002, hh - 0.0005)
  );
  const shape = new THREE.Shape();

  if (isChamferThermal) {
    const chamfer = Math.min(pw, ph) * 0.22;
    shape.moveTo(-hw + chamfer, -hh);
    shape.lineTo(-hw, -hh + chamfer);
    shape.lineTo(-hw, hh - r);
    shape.quadraticCurveTo(-hw, hh, -hw + r, hh);
    shape.lineTo(hw - r, hh);
    shape.quadraticCurveTo(hw, hh, hw, hh - r);
    shape.lineTo(hw, -hh + r);
    shape.quadraticCurveTo(hw, -hh, hw - r, -hh);
    shape.closePath();
  } else {
    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    shape.closePath();
  }

  if (hole) {
    const safeR = Math.min(hole.radius, Math.max(0.003, Math.min(hw, hh) * 0.88));
    const safeSlotLen = hole.slotLen ? Math.min(hole.slotLen, Math.max(safeR * 2.1, pw * 0.9)) : undefined;
    shape.holes.push(buildHolePath2D({ kind: hole.kind, radius: safeR, slotLen: safeSlotLen }, 0, 0));
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth);
  geo.rotateX(Math.PI / 2);
  return geo;
}

export function createSlantedMoldedBodyGeometry(
  waistW: number,
  waistD: number,
  bodyH: number,
  slopeX: number,
  slopeZ: number,
  cornerChamfer = 0
): THREE.BufferGeometry {
  const hw = waistW / 2;
  const hd = waistD / 2;
  const sx = Math.min(slopeX, hw * 0.25);
  const sz = Math.min(slopeZ, hd * 0.25);
  const tw = hw - sx;
  const td = hd - sz;
  const yBot = 0;
  const yMid = bodyH * 0.48;
  const yTop = bodyH;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const geo = new THREE.BufferGeometry();
  let vertCount = 0;

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
    uv3: [number, number],
    matIndex: number
  ) => {
    const startIdx = indices.length;
    positions.push(...p0, ...p1, ...p2, ...p3);
    uvs.push(...uv0, ...uv1, ...uv2, ...uv3);
    indices.push(vertCount, vertCount + 1, vertCount + 2, vertCount, vertCount + 2, vertCount + 3);
    vertCount += 4;
    geo.addGroup(startIdx, 6, matIndex);
  };

  const ch = Math.min(Math.max(0, cornerChamfer), tw * 0.32, td * 0.32);

  if (ch > 0.001) {
    const makeRing = (rx: number, rz: number, c: number): Array<[number, number]> => [
      [-rx + c, -rz],
      [-rx, -rz + c],
      [-rx, rz - c],
      [-rx + c, rz],
      [rx - c, rz],
      [rx, rz - c],
      [rx, -rz + c],
      [rx - c, -rz],
    ];
    const chTop = Math.max(0.0005, ch * (tw / hw));
    const topRing = makeRing(tw, td, chTop);
    const midRing = makeRing(hw, hd, ch);
    const botRing = makeRing(tw, td, chTop);

    const pushTri = (
      p0: [number, number, number],
      p1: [number, number, number],
      p2: [number, number, number],
      uv0: [number, number],
      uv1: [number, number],
      uv2: [number, number],
      matIndex: number
    ) => {
      const startIdx = indices.length;
      positions.push(...p0, ...p1, ...p2);
      uvs.push(...uv0, ...uv1, ...uv2);
      indices.push(vertCount, vertCount + 1, vertCount + 2);
      vertCount += 3;
      geo.addGroup(startIdx, 3, matIndex);
    };

    for (let i = 0; i < 8; i++) {
      const a = topRing[i];
      const b = topRing[(i + 1) % 8];
      pushTri(
        [0, yTop, 0],
        [a[0], yTop, a[1]],
        [b[0], yTop, b[1]],
        [0.5, 0.5],
        [0.5 + a[0] / (2 * tw), 0.5 - a[1] / (2 * td)],
        [0.5 + b[0] / (2 * tw), 0.5 - b[1] / (2 * td)],
        2
      );
    }

    for (let i = 0; i < 8; i++) {
      const a = botRing[i];
      const b = botRing[(i + 1) % 8];
      pushTri(
        [0, yBot, 0],
        [b[0], yBot, b[1]],
        [a[0], yBot, a[1]],
        [0.5, 0.5],
        [0.5 + b[0] / (2 * tw), 0.5 - b[1] / (2 * td)],
        [0.5 + a[0] / (2 * tw), 0.5 - a[1] / (2 * td)],
        3
      );
    }

    for (let i = 0; i < 8; i++) {
      const n = (i + 1) % 8;
      const m0 = midRing[i];
      const m1 = midRing[n];
      const t0 = topRing[i];
      const t1 = topRing[n];
      const b0 = botRing[i];
      const b1 = botRing[n];

      pushQuad([m0[0], yMid, m0[1]], [m1[0], yMid, m1[1]], [t1[0], yTop, t1[1]], [t0[0], yTop, t0[1]], [0, 0], [1, 0], [1, 1], [0, 1], 0);
      pushQuad([b0[0], yBot, b0[1]], [b1[0], yBot, b1[1]], [m1[0], yMid, m1[1]], [m0[0], yMid, m0[1]], [0, 0], [1, 0], [1, 1], [0, 1], 0);
    }

    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  pushQuad([-tw, yTop, -td], [-tw, yTop, td], [tw, yTop, td], [tw, yTop, -td], [0, 1], [0, 0], [1, 0], [1, 1], 2);
  pushQuad([-tw, yBot, td], [-tw, yBot, -td], [tw, yBot, -td], [tw, yBot, td], [0, 1], [0, 0], [1, 0], [1, 1], 3);

  pushQuad([-hw, yMid, hd], [hw, yMid, hd], [tw, yTop, td], [-tw, yTop, td], [0, 0], [1, 0], [1, 1], [0, 1], 0);
  pushQuad([hw, yMid, -hd], [-hw, yMid, -hd], [-tw, yTop, -td], [tw, yTop, -td], [0, 0], [1, 0], [1, 1], [0, 1], 0);
  pushQuad([hw, yMid, hd], [hw, yMid, -hd], [tw, yTop, -td], [tw, yTop, td], [0, 0], [1, 0], [1, 1], [0, 1], 0);
  pushQuad([-hw, yMid, -hd], [-hw, yMid, hd], [-tw, yTop, td], [-tw, yTop, -td], [0, 0], [1, 0], [1, 1], [0, 1], 0);

  pushQuad([-tw, yBot, td], [tw, yBot, td], [hw, yMid, hd], [-hw, yMid, hd], [0, 0], [1, 0], [1, 1], [0, 1], 0);
  pushQuad([tw, yBot, -td], [-tw, yBot, -td], [-hw, yMid, -hd], [hw, yMid, -hd], [0, 0], [1, 0], [1, 1], [0, 1], 0);
  pushQuad([tw, yBot, td], [tw, yBot, -td], [hw, yMid, -hd], [hw, yMid, hd], [0, 0], [1, 0], [1, 1], [0, 1], 0);
  pushQuad([-tw, yBot, -td], [-tw, yBot, td], [-hw, yMid, hd], [-hw, yMid, -hd], [0, 0], [1, 0], [1, 1], [0, 1], 0);

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface StudioPackageBuildContext {
  component: Pick<
    ElectronicComponent,
    'name' | 'packageType' | 'pins' | 'pads' | 'formFactor' | 'isCpuOrX64' | 'manufacturer' | 'description' | 'packageSpec'
  >;
  targetGroup: THREE.Group;
  partGroup?: THREE.Group;
  scaleMm: number;
  boardThicknessWorld: number;
  copperThicknessMm?: number;
  materials: {
    goldPadMat: THREE.Material;
    drillMat: THREE.Material;
    leadMat: THREE.Material;
    solderMat: THREE.Material;
    epoxySideMat: THREE.Material;
    epoxyBottomMat: THREE.Material;
    silkLineMat: THREE.LineBasicMaterial;
    silkDotMat: THREE.Material;
  };
  registerTex: (t: THREE.CanvasTexture) => THREE.CanvasTexture;
}

/**
 * Creates a rounded-corner box with optional subtle top/bottom edge bevel keeping exact outer W x H x D bounds.
 */
function createFilletedBoxGeometry(w: number, h: number, d: number, filletR: number): THREE.ExtrudeGeometry {
  const safeW = Math.max(0.01, w);
  const safeH = Math.max(0.01, h);
  const safeD = Math.max(0.01, d);
  const maxR = Math.min(safeW * 0.42, safeD * 0.42);
  const outerR = Math.max(0.002, Math.min(filletR, maxR));
  const bevel = Math.min(safeH * 0.12, safeW * 0.05, safeD * 0.08, outerR * 0.35);
  const hw = Math.max(0.002, safeW / 2 - bevel);
  const hd = Math.max(0.002, safeD / 2 - bevel);
  const r = Math.min(Math.max(0.001, outerR - bevel), hw * 0.85, hd * 0.85);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  shape.closePath();

  const coreDepth = Math.max(0.002, safeH - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: bevel > 0.0005,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -coreDepth / 2);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Renders a studio-grade 3D IC package + copper pads + silkscreen + leads directly at (0,0,0) local surface
 * using physical millimeter scaling (`scaleMm`), matching the exact detail of Component Creator 3D View.
 */
export function buildStudioMountedPackage({
  component,
  targetGroup,
  partGroup,
  scaleMm,
  boardThicknessWorld,
  copperThicknessMm,
  materials,
  registerTex,
}: StudioPackageBuildContext) {
  const partOutGroup = partGroup || targetGroup;
  const {
    goldPadMat,
    drillMat,
    leadMat,
    solderMat,
    epoxySideMat,
    epoxyBottomMat,
    silkLineMat,
    silkDotMat,
  } = materials;

  const taxonomy = resolveComponentTaxonomy(component);
  const formFactor = component.formFactor || taxonomy.formFactor;
  const isModuleShielded = formFactor === 'module_shielded';
  const isBgaCpuX64 = formFactor === 'bga_cpu_x64' || Boolean(component.isCpuOrX64 && taxonomy.isCpuOrX64);
  const isBgaBareDie = formFactor === 'bga_bare_die' && !isBgaCpuX64;

  const pkg = component.packageType || 'SOIC-8';
  const pkgUpper = pkg.toUpperCase();
  const fam = component.packageSpec?.family;
  const dims = component.packageSpec?.dimensions;

  const isSil =
    !isModuleShielded &&
    (fam === 'SIL' || pkgUpper.startsWith('SIL') || pkgUpper.includes('HDR-1X') || pkgUpper.includes('PINHEAD-1X'));
  const isCapPol =
    !isModuleShielded &&
    (fam === 'CAP_POL' || /CAP-ELEC|CAP_ELEC|CAP-POL|ELECTROLYTIC/.test(pkgUpper));
  const isCapDisk =
    !isModuleShielded &&
    (fam === 'CAP_DISK' || /CAP-DISK|CAP_DISK|DISK-CAP/.test(pkgUpper));
  const isInd =
    !isModuleShielded &&
    (fam === 'IND' || pkgUpper.startsWith('IND') || pkgUpper.includes('INDUCTOR'));
  const isDiode =
    !isModuleShielded &&
    (fam === 'DIODE' || /SOD-?123|SOD-?323|^SMA$|^SMB$|^SMC$|DO-214/.test(pkgUpper));
  const isLed =
    !isModuleShielded &&
    (fam === 'LED' || /^LED[-_]/.test(pkgUpper));
  const isCap =
    !isModuleShielded &&
    !isCapPol &&
    !isCapDisk &&
    (fam === 'CAP' || pkgUpper.startsWith('CAP') || /^C_?0(201|402|603|805|1206|1812)/i.test(pkgUpper));
  const isRes =
    !isModuleShielded &&
    (fam === 'RES' || pkgUpper.startsWith('RES') || /^R_?0(1005|201|402|603|805|1206|2010|2512)/i.test(pkgUpper));
  const isToPackage =
    !isModuleShielded &&
    (fam === 'TO' || pkgUpper.startsWith('TO-'));
  const isSmdTo = isToPackage && isSmdToPackage(pkgUpper);
  const isThtTo = isToPackage && !isSmdTo;
  const isDip =
    !isModuleShielded &&
    !isToPackage &&
    (pkgUpper.includes('DIP') || fam === 'DIP' || fam === 'SDIP');
  const isXtal =
    !isModuleShielded &&
    (fam === 'XTAL' || pkgUpper.includes('XTAL') || pkgUpper.includes('CRYSTAL') || pkgUpper.includes('3225') || pkgUpper.includes('5032'));
  const isSot = !isModuleShielded && (pkgUpper.includes('SOT') || fam === 'SOT');
  const isSoic = !isModuleShielded && (fam === 'SOIC' || (pkgUpper.includes('SOIC') && !pkgUpper.includes('TSSOP') && !pkgUpper.includes('SSOP')));
  const isSop =
    !isModuleShielded &&
    (fam === 'SOP' ||
      (pkgUpper.includes('SOP') &&
        !pkgUpper.includes('TSSOP') &&
        !pkgUpper.includes('SSOP') &&
        !pkgUpper.includes('MSOP')));
  const isQfn = !isModuleShielded && (pkgUpper.includes('QFN') || pkgUpper.includes('MLF') || fam === 'QFN' || fam === 'MLF');
  const isQfp =
    !isModuleShielded &&
    (pkgUpper.includes('QFP') || pkgUpper.includes('PLCC') || pkgUpper.includes('LCC') || fam === 'QFP' || fam === 'PLCC');
  const isPga = pkgUpper.includes('PGA') || fam === 'PGA';
  const isBga =
    isBgaBareDie ||
    isBgaCpuX64 ||
    pkgUpper.includes('BGA') ||
    fam === 'BGA' ||
    fam === 'BGA-ZIGZAG';

  const isTssop =
    !isModuleShielded &&
    (fam === 'TSSOP' ||
      pkgUpper.includes('TSSOP') ||
      pkgUpper.includes('MSOP') ||
      pkgUpper.includes('VSSOP'));

  const s = scaleMm;
  const padDepth = Math.max(0.0018, Math.min(0.012, (copperThicknessMm ?? 0.035) * s * 0.65));
  const pads = component.pads || [];

  const addSilkSeg = (x1: number, z1: number, x2: number, z2: number, thick = Math.max(0.014, 0.16 * s)) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(len + thick * 0.35, 0.0045, thick), silkDotMat);
    m.position.set((x1 + x2) / 2, 0.0042, (z1 + z2) / 2);
    m.rotation.y = -Math.atan2(dz, dx);
    targetGroup.add(m);
  };

  const getPadSilkBounds = (bw: number, bd: number) => {
    const pMinX = pads.length ? Math.min(...pads.map(p => (p.x - p.width / 2) * s), -bw / 2) : -bw / 2;
    const pMaxX = pads.length ? Math.max(...pads.map(p => (p.x + p.width / 2) * s), bw / 2) : bw / 2;
    const pMinZ = pads.length ? Math.min(...pads.map(p => (p.y - p.height / 2) * s), -bd / 2) : -bd / 2;
    const pMaxZ = pads.length ? Math.max(...pads.map(p => (p.y + p.height / 2) * s), bd / 2) : bd / 2;
    return { pMinX, pMaxX, pMinZ, pMaxZ };
  };

  const addSilkStyleA = (bw: number, bd: number) => {
    const { pMinX, pMaxX, pMinZ, pMaxZ } = getPadSilkBounds(bw, bd);
    const padMargin = Math.max(0.025, 0.18 * s);
    const xL = pMinX - padMargin;
    const xR = pMaxX + padMargin;
    const yT = pMinZ - padMargin;
    const yB = pMaxZ + padMargin;
    const arm = Math.max(0.05, Math.min(0.42 * s, (xR - xL) * 0.24));
    const th = Math.max(0.012, 0.13 * s);
    addSilkSeg(xL + arm, yT, xL, yT, th);
    addSilkSeg(xL, yT, xL, yB, th);
    addSilkSeg(xL, yB, xL + arm, yB, th);
    addSilkSeg(xR - arm, yT, xR, yT, th);
    addSilkSeg(xR, yT, xR, yB, th);
    addSilkSeg(xR, yB, xR - arm, yB, th);
  };

  const addSilkStyleB = (bw: number, bd: number) => {
    const { pMinX, pMaxX, pMinZ, pMaxZ } = getPadSilkBounds(bw, bd);
    const padMargin = Math.max(0.025, 0.18 * s);
    const xL = pMinX - padMargin * 1.25;
    const xR = pMaxX + padMargin;
    const yT = pMinZ - padMargin;
    const yB = pMaxZ + padMargin;
    const arm = Math.max(0.05, Math.min(0.45 * s, (xR - xL) * 0.25));
    const th = Math.max(0.012, 0.13 * s);
    // Heavy cathode bar over left pin 1
    addSilkSeg(xL, yT - th * 0.3, xL, yB + th * 0.3, th * 2.3);
    addSilkSeg(xL, yT, xL + arm * 1.15, yT, th);
    addSilkSeg(xL, yB, xL + arm * 1.15, yB, th);
    // Anode U-bracket around right pin 2
    addSilkSeg(xR - arm, yT, xR, yT, th);
    addSilkSeg(xR, yT, xR, yB, th);
    addSilkSeg(xR, yB, xR - arm, yB, th);
  };

  const addSilkStyleC = (bw: number, bd: number) => {
    const sorted = [...pads].sort((a, b) => a.x - b.x);
    const leftInner = sorted[0] ? (sorted[0].x + sorted[0].width / 2) * s : -bw * 0.22;
    const rightInner = sorted[1] ? (sorted[1].x - sorted[1].width / 2) * s : bw * 0.22;
    const gapMid = (leftInner + rightInner) / 2;
    const barHalfW = Math.max(0.04, Math.abs(rightInner - leftInner) * 0.42);
    const zEdge = Math.max(bd / 2 + 0.14 * s, ...pads.map(p => (Math.abs(p.y) + p.height / 2) * s + 0.12 * s));
    const th = Math.max(0.012, 0.14 * s);
    addSilkSeg(gapMid - barHalfW, -zEdge, gapMid + barHalfW, -zEdge, th);
    addSilkSeg(gapMid - barHalfW, zEdge, gapMid + barHalfW, zEdge, th);
  };

  const addSilkBrackets = (bw: number, bd: number, dotOff = 0.35 * s) => {
    const hw = bw / 2;
    const hd = bd / 2;
    const arm = Math.min(hw, hd) * 0.25;
    const thick = Math.max(0.018, 0.2 * s);
    const stripH = 0.005;
    const yPos = 0.0045;
    const span = arm + thick * 0.5;
    const offset = arm / 2 - thick * 0.25;

    const addStrip = (cx: number, cz: number, w: number, d: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, stripH, d), silkDotMat);
      m.position.set(cx, yPos, cz);
      targetGroup.add(m);
    };

    // 4 L-shaped white corner brackets
    addStrip(-hw + offset, -hd, span, thick);
    addStrip(-hw, -hd + offset, thick, span);

    addStrip(hw - offset, -hd, span, thick);
    addStrip(hw, -hd + offset, thick, span);

    addStrip(-hw + offset, hd, span, thick);
    addStrip(-hw, hd - offset, thick, span);

    addStrip(hw - offset, hd, span, thick);
    addStrip(hw, hd - offset, thick, span);

    const dot = new THREE.Mesh(new THREE.CircleGeometry(Math.max(0.016, 0.22 * s), 14), silkDotMat);
    dot.rotation.x = -Math.PI / 2;
    dot.position.set(-hw - dotOff, 0.005, -hd + Math.min(hd * 0.4, 0.45 * s));
    targetGroup.add(dot);
  };

  const addRoundedPad = (px: number, pz: number, pw: number, ph: number, isChamfer: boolean, cr?: number) => {
    const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, isChamfer);
    const m = new THREE.Mesh(geo, goldPadMat);
    m.position.set(px, 0, pz);
    targetGroup.add(m);
  };

  const addEpoxyBody = (
    bodyW: number,
    bodyH: number,
    bodyD: number,
    bottomY: number,
    opts: {
      showUNotch?: boolean;
      orientLengthwise?: boolean;
      slanted?: boolean;
      slopeRatio?: number;
      slopeRatioZ?: number;
      cornerChamfer?: number;
    }
  ) => {
    const tex = registerTex(
      createMarkingTexture(component.name, pkg, {
        bg: '#1e232b',
        fg: '#f8fafc',
        accent: '#cbd5e1',
        showPin1Dot: true,
        showUNotch: opts.showUNotch,
        orientLengthwise: opts.orientLengthwise,
      })
    );
    const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48, metalness: 0.16 });
    const sr = opts.slopeRatio ?? 0.075;
    const srZ = opts.slopeRatioZ ?? Math.min(sr, 0.022);
    const slopeX = bodyW * sr;
    const slopeZ = bodyD * srZ;
    const geo = opts.slanted
      ? createSlantedMoldedBodyGeometry(bodyW, bodyD, bodyH, slopeX, slopeZ, opts.cornerChamfer ?? 0)
      : new THREE.BoxGeometry(bodyW, bodyH, bodyD);
    const mesh = new THREE.Mesh(geo, [epoxySideMat, epoxySideMat, topMat, epoxyBottomMat, epoxySideMat, epoxySideMat]);
    mesh.position.y = opts.slanted ? bottomY : bottomY + bodyH / 2;
    mesh.castShadow = true;
    partOutGroup.add(mesh);
  };

  const addGullWing = (
    side: 'left' | 'right' | 'top' | 'bottom',
    coordAlongSide: number,
    bodyHalfSpan: number,
    leadSpanOut: number,
    leadWidth: number,
    waistY: number,
    leadThickScale = 1
  ) => {
    const thick = Math.max(0.01, 0.12 * s * leadThickScale);
    const footY = padDepth;
    const shoulderY = Math.max(footY + thick * 1.35, waistY);
    const totalOut = Math.max(0.2 * s, leadSpanOut);
    const shoulderOut = totalOut * 0.28;
    const dropOut = totalOut * 0.28;
    const x0 = -0.05 * s;
    const x1 = shoulderOut;
    const x2 = shoulderOut + dropOut;
    const x3 = totalOut;

    const shape = new THREE.Shape();
    shape.moveTo(x0, shoulderY + thick / 2);
    shape.lineTo(x1, shoulderY + thick / 2);
    shape.quadraticCurveTo(x1 + dropOut * 0.36, shoulderY + thick / 2, (x1 + x2) / 2, (shoulderY + footY) / 2 + thick / 2);
    shape.quadraticCurveTo(x2 - dropOut * 0.18, footY + thick, x2 + totalOut * 0.06, footY + thick);
    shape.lineTo(x3, footY + thick);
    shape.lineTo(x3, footY);
    shape.lineTo(x2, footY);
    shape.quadraticCurveTo(x2 - dropOut * 0.36, footY, (x1 + x2) / 2, (shoulderY + footY) / 2 - thick / 2);
    shape.quadraticCurveTo(x1 + dropOut * 0.18, shoulderY - thick / 2, x1 - 0.02 * s, shoulderY - thick / 2);
    shape.lineTo(x0, shoulderY - thick / 2);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: leadWidth, bevelEnabled: false, curveSegments: 8 });
    geo.translate(bodyHalfSpan, 0, -leadWidth / 2);
    const mesh = new THREE.Mesh(geo, leadMat);
    mesh.castShadow = true;

    if (side === 'right') mesh.position.z = coordAlongSide;
    else if (side === 'left') {
      mesh.rotation.y = Math.PI;
      mesh.position.z = coordAlongSide;
    } else if (side === 'bottom') {
      mesh.rotation.y = -Math.PI / 2;
      mesh.position.x = coordAlongSide;
    } else {
      mesh.rotation.y = Math.PI / 2;
      mesh.position.x = coordAlongSide;
    }
    partOutGroup.add(mesh);
  };

  if (isCap) {
    const D = dims?.D ?? 2.0;
    const E = dims?.E ?? 1.25;
    const H = dims?.H ?? 0.9;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(0.32 * s, H * s);
    const filletR = bodyD * 0.20;
    addSilkStyleA(bodyW, bodyD);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });
    const capFrac = 0.24;
    const coreW = bodyW * (1 - 2 * capFrac);
    const capW = bodyW * capFrac;
    const capMat = new THREE.MeshStandardMaterial({ color: 0xa66b38, roughness: 0.45, metalness: 0.08 });
    const core = new THREE.Mesh(createFilletedBoxGeometry(coreW + filletR * 0.3, bodyH, bodyD, filletR), capMat);
    core.position.y = padDepth + bodyH / 2;
    core.castShadow = true;
    partOutGroup.add(core);
    [-1, 1].forEach(sign => {
      const term = new THREE.Mesh(
        createFilletedBoxGeometry(capW, bodyH + 0.03 * s, bodyD + 0.03 * s, filletR),
        leadMat
      );
      term.position.set(sign * (coreW / 2 + capW / 2), padDepth + bodyH / 2, 0);
      term.castShadow = true;
      partOutGroup.add(term);
    });
    return;
  }

  if (isRes) {
    const D = dims?.D ?? 2.0;
    const E = dims?.E ?? 1.25;
    const H = dims?.H ?? 0.55;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(0.24 * s, H * s);
    const filletR = bodyD * 0.20;
    addSilkStyleA(bodyW, bodyD);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });
    const termFrac = 0.21;
    const coreW = bodyW * (1 - 2 * termFrac);
    const termW = bodyW * termFrac;
    // All-black middle resistor body with 20% breadth fillet + silver end caps
    const blackBodyMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.62, metalness: 0.08 });
    const core = new THREE.Mesh(createFilletedBoxGeometry(coreW + filletR * 0.3, bodyH, bodyD, filletR), blackBodyMat);
    core.position.y = padDepth + bodyH / 2;
    core.castShadow = true;
    partOutGroup.add(core);

    const resCodeMatch = component.name.match(/(\d+(?:K|M|R)|103|102|472)/i);
    const resTex = registerTex(createMarkingTexture(resCodeMatch ? resCodeMatch[1].toUpperCase() : '10K', '', {
      bg: '#16191f',
      fg: '#e2e8f0',
      accent: '#16191f',
      showPin1Dot: false,
    }));
    const resMarkMat = new THREE.MeshStandardMaterial({
      map: resTex,
      roughness: 0.62,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const resMark = new THREE.Mesh(new THREE.PlaneGeometry(coreW * 0.78, bodyD * 0.68), resMarkMat);
    resMark.rotation.x = -Math.PI / 2;
    resMark.position.y = padDepth + bodyH + 0.002 * s;
    partOutGroup.add(resMark);

    [-1, 1].forEach(sign => {
      const term = new THREE.Mesh(
        createFilletedBoxGeometry(termW, bodyH + 0.025 * s, bodyD + 0.025 * s, filletR),
        leadMat
      );
      term.position.set(sign * (coreW / 2 + termW / 2), padDepth + bodyH / 2, 0);
      term.castShadow = true;
      partOutGroup.add(term);
    });
    return;
  }

  if (isInd) {
    // SMD Chip Inductor: all light-blue filleted middle body (NO white core, NO numbers) + silver end caps
    const D = dims?.D ?? 1.6;
    const E = dims?.E ?? 0.8;
    const H = dims?.H ?? 0.8;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(0.32 * s, H * s);
    const filletR = bodyD * 0.20;
    addSilkStyleC(bodyW, bodyD);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });
    const capFrac = 0.22;
    const coreW = bodyW * (1 - 2 * capFrac);
    const capW = bodyW * capFrac;
    const lightBlueMat = new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.38, metalness: 0.08 });
    const core = new THREE.Mesh(createFilletedBoxGeometry(coreW + filletR * 0.3, bodyH, bodyD, filletR), lightBlueMat);
    core.position.y = padDepth + bodyH / 2;
    core.castShadow = true;
    partOutGroup.add(core);
    [-1, 1].forEach(sign => {
      const term = new THREE.Mesh(
        createFilletedBoxGeometry(capW, bodyH + 0.025 * s, bodyD + 0.025 * s, filletR),
        leadMat
      );
      term.position.set(sign * (coreW / 2 + capW / 2), padDepth + bodyH / 2, 0);
      term.castShadow = true;
      partOutGroup.add(term);
    });
    return;
  }

  if (isDiode) {
    // SMD Diode (SOD-123 / SMA): molded dark epoxy body + crisp silver cathode band on -X + silver terminals
    const D = dims?.D ?? 2.7;
    const E = dims?.E ?? 1.6;
    const H = dims?.H ?? 1.15;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(0.55 * s, H * s);
    const liftY = padDepth + 0.04 * s;
    addSilkStyleB(bodyW, bodyD);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });
    const bodyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW, bodyH, bodyD),
      new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.48, metalness: 0.14 })
    );
    bodyMesh.position.y = liftY + bodyH / 2;
    bodyMesh.castShadow = true;
    partOutGroup.add(bodyMesh);
    // Cathode Band on Pin 1 (-X)
    const bandMesh = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.16, bodyH + 0.02 * s, bodyD + 0.02 * s),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.25 })
    );
    bandMesh.position.set(-bodyW * 0.34, liftY + bodyH / 2, 0);
    partOutGroup.add(bandMesh);
    // Flat / gull-wing metal terminations to pads
    pads.forEach(pad => {
      const px = pad.x * s;
      const pw = Math.max(0.02, pad.width * s);
      const sign = px < 0 ? -1 : 1;
      const span = Math.max(0.25 * s, Math.abs(px) + pw * 0.15 - bodyW / 2);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(span + 0.12 * s, Math.max(0.02, 0.16 * s), bodyD * 0.56), leadMat);
      leg.position.set(sign * (bodyW / 2 + span / 2 - 0.05 * s), padDepth + 0.08 * s, 0);
      partOutGroup.add(leg);
    });
    return;
  }

  if (isLed) {
    // SMD Chip LED (0603 / 0805): white BT substrate + tinted lens dome + green cathode marker on -X
    const D = dims?.D ?? 2.0;
    const E = dims?.E ?? 1.25;
    const H = dims?.H ?? 0.95;
    const bodyW = D * s;
    const bodyD = E * s;
    const subH = Math.max(0.22 * s, H * s * 0.38);
    const domeH = Math.max(0.28 * s, H * s * 0.62);
    const lowerName = component.name.toLowerCase();
    const domeColor = lowerName.includes('green')
      ? 0x22c55e
      : lowerName.includes('blue')
      ? 0x3b82f6
      : lowerName.includes('amber') || lowerName.includes('yellow')
      ? 0xf59e0b
      : 0xef4444;
    addSilkStyleB(bodyW, bodyD);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });
    const subMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.06 });
    const sub = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.84, subH, bodyD), subMat);
    sub.position.y = padDepth + subH / 2;
    partOutGroup.add(sub);
    [-1, 1].forEach(sign => {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.16, subH + 0.03 * s, bodyD + 0.02 * s), leadMat);
      cap.position.set(sign * (bodyW * 0.42), padDepth + subH / 2, 0);
      partOutGroup.add(cap);
    });
    // Green Cathode stripe on -X top of substrate
    const cath = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.12, 0.03 * s, bodyD * 0.72),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.4 })
    );
    cath.position.set(-bodyW * 0.28, padDepth + subH + 0.015 * s, 0);
    partOutGroup.add(cath);
    // Translucent tinted emitter lens
    const lensMat = new THREE.MeshStandardMaterial({
      color: domeColor,
      emissive: domeColor,
      emissiveIntensity: 0.18,
      roughness: 0.18,
      metalness: 0.05,
      transparent: true,
      opacity: 0.88,
    });
    const lens = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.56, domeH, bodyD * 0.78), lensMat);
    lens.position.y = padDepth + subH + domeH / 2;
    lens.castShadow = true;
    partOutGroup.add(lens);
    return;
  }

  if (isCapDisk) {
    // THT Ceramic Disk Capacitor: much thinner golden-brown ceramic disc with smooth full edge fillets ("104") + Style G silkscreen
    const D = dims?.D ?? 5.5;
    const E = dims?.E ?? 1.5;
    const discR = Math.max(1.55 * s, (D * s) / 2);
    const discT = Math.max(0.45 * s, Math.min(1.1 * s, E * s * 0.65));
    const standY = 1.45 * s;

    // Style G oval capsule outline + parallel-plate capacitor lines
    const sortedPads = [...pads].sort((a, b) => a.x - b.x);
    const leftEdge = sortedPads[0] ? (sortedPads[0].x + sortedPads[0].width / 2) * s : -discR * 0.5;
    const rightEdge = sortedPads[1] ? (sortedPads[1].x - sortedPads[1].width / 2) * s : discR * 0.5;
    const plateOff = Math.max(0.18 * s, Math.min(0.45 * s, (rightEdge - leftEdge) * 0.16));
    const plateHalfZ = Math.max(0.45 * s, discT * 0.68);
    const rx = Math.max(discR + 0.2 * s, (sortedPads[1] ? Math.abs(sortedPads[1].x) * s : discR) + 0.85 * s);
    const rz = Math.max(discT * 0.78, 0.78 * s);
    const th = Math.max(0.012, 0.14 * s);
    const capPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      capPts.push(new THREE.Vector3(Math.cos(a) * rx, 0.005, Math.sin(a) * rz));
    }
    targetGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(capPts), silkLineMat));
    addSilkSeg(leftEdge + 0.18 * s, 0, -plateOff, 0, th);
    addSilkSeg(-plateOff, -plateHalfZ, -plateOff, plateHalfZ, th * 1.15);
    addSilkSeg(plateOff, -plateHalfZ, plateOff, plateHalfZ, th * 1.15);
    addSilkSeg(plateOff, 0, rightEdge - 0.18 * s, 0, th);

    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.04, pad.width * s);
      const ph = Math.max(0.04, pad.height * s);
      const drillR = Math.max(0.018, Math.min(pw, ph) * 0.27);
      const tGeo = createRoundedCopperPadGeometry(pw, ph, padDepth, pw / 2, false, { kind: 'round', radius: drillR });
      const pm = new THREE.Mesh(tGeo, goldPadMat);
      pm.position.set(px, 0, pz);
      targetGroup.add(pm);
      const bm = new THREE.Mesh(tGeo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const hwMesh = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      hwMesh.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(hwMesh);

      const leadH = standY + discR * 0.35 + boardThicknessWorld + 0.5 * s;
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.22 * s, leadH, 10), leadMat);
      wire.position.set(px, standY + discR * 0.35 - leadH / 2, pz);
      wire.castShadow = true;
      partOutGroup.add(wire);
    });

    const codeMatch = component.name.match(/(\d{3})/);
    const diskTex = registerTex(createMarkingTexture(codeMatch ? codeMatch[1] : '104', '', {
      bg: '#c97a32',
      fg: '#291507',
      accent: '#7c4110',
      showPin1Dot: false,
    }));
    const diskEdgeMat = new THREE.MeshStandardMaterial({ color: 0xc97a32, roughness: 0.42, metalness: 0.05 });
    const diskFaceMat = new THREE.MeshStandardMaterial({ map: diskTex, roughness: 0.42, metalness: 0.04 });
    // Lathe profile with full rounded semicircular rim edge fillet
    const ht = discT / 2;
    const profile: THREE.Vector2[] = [new THREE.Vector2(0, -ht)];
    for (let i = 0; i <= 14; i++) {
      const a = -Math.PI / 2 + (i / 14) * Math.PI;
      profile.push(new THREE.Vector2(Math.max(0.01, discR - ht + Math.cos(a) * ht), Math.sin(a) * ht));
    }
    profile.push(new THREE.Vector2(0, ht));
    const discGeo = new THREE.LatheGeometry(profile, 32);
    const disc = new THREE.Mesh(discGeo, diskEdgeMat);
    disc.rotation.x = Math.PI / 2;
    disc.position.y = standY + discR;
    disc.castShadow = true;
    partOutGroup.add(disc);

    // Front & back "104" flat face decals
    const faceRadius = Math.max(0.2 * s, discR - ht * 0.85);
    const faceGeo = new THREE.CircleGeometry(faceRadius, 28);
    [-1, 1].forEach(sign => {
      const decal = new THREE.Mesh(faceGeo, diskFaceMat);
      decal.position.set(0, standY + discR, sign * (ht + 0.002 * s));
      if (sign < 0) decal.rotation.y = Math.PI;
      partOutGroup.add(decal);
    });
    return;
  }

  if (isCapPol) {
    // THT Polarized Electrolytic Capacitor: slightly slimmer cylinder + Style F silkscreen (circle + half-filled "-")
    const D = dims?.D ?? 8.0;
    const H = dims?.H ?? 11.5;
    const canR = Math.max(1.9 * s, (D * s) * 0.46);
    const canH = Math.max(5.0 * s, H * s * 0.92);
    const standY = 0.55 * s;

    // Style F silkscreen: full circle + left (-X) filled semicircle + "+" sign on +X
    const silkR = Math.max(canR + 0.28 * s, ...pads.map(p => (Math.hypot(p.x, p.y) + Math.max(p.width, p.height) / 2) * s + 0.22 * s));
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * silkR, 0.005, Math.sin(a) * silkR));
    }
    targetGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ringPts), silkLineMat));
    const semiGeo = new THREE.CircleGeometry(silkR * 0.98, 24, Math.PI / 2, Math.PI);
    const semiMesh = new THREE.Mesh(semiGeo, silkDotMat);
    semiMesh.rotation.x = -Math.PI / 2;
    semiMesh.position.y = 0.0038;
    targetGroup.add(semiMesh);
    const plusSize = Math.max(0.2 * s, silkR * 0.24);
    addSilkSeg(silkR * 0.54 - plusSize / 2, -silkR * 0.54, silkR * 0.54 + plusSize / 2, -silkR * 0.54, Math.max(0.012, 0.14 * s));
    addSilkSeg(silkR * 0.54, -silkR * 0.54 - plusSize / 2, silkR * 0.54, -silkR * 0.54 + plusSize / 2, Math.max(0.012, 0.14 * s));

    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.04, pad.width * s);
      const ph = Math.max(0.04, pad.height * s);
      const drillR = Math.max(0.018, Math.min(pw, ph) * 0.27);
      const cr = pad.shape === 'rect' ? 0.12 * s : pw / 2;
      const tGeo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const pm = new THREE.Mesh(tGeo, goldPadMat);
      pm.position.set(px, 0, pz);
      targetGroup.add(pm);
      const bm = new THREE.Mesh(tGeo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const hwMesh = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      hwMesh.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(hwMesh);

      const leadH = standY + 0.4 * s + boardThicknessWorld + 0.55 * s;
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * s, 0.26 * s, leadH, 10), leadMat);
      wire.position.set(px, standY + 0.4 * s - leadH / 2, pz);
      partOutGroup.add(wire);
    });

    // Build sleeve CanvasTexture with prominent silver "-" stripe aligned at -X
    const sleeveCanvas = document.createElement('canvas');
    sleeveCanvas.width = 512;
    sleeveCanvas.height = 512;
    const sctx = sleeveCanvas.getContext('2d')!;
    sctx.fillStyle = '#181c24';
    sctx.fillRect(0, 0, 512, 512);
    // CylinderGeometry seam u=0 is +Z, u=0.75 is -X
    sctx.fillStyle = '#cbd5e1';
    sctx.fillRect(352, 0, 64, 512);
    sctx.fillStyle = '#0f172a';
    sctx.font = 'bold 54px monospace';
    sctx.textAlign = 'center';
    for (let yy = 88; yy <= 440; yy += 110) {
      sctx.fillText('−', 384, yy);
    }
    const labelStr = component.name.replace(/C_ELEC_/i, '').replace(/_/g, ' ').slice(0, 14);
    sctx.fillStyle = '#e2e8f0';
    sctx.font = 'bold 34px monospace';
    sctx.save();
    sctx.translate(180, 256);
    sctx.rotate(-Math.PI / 2);
    sctx.fillText(labelStr || '2200uF 16V', 0, 0);
    sctx.restore();
    const sleeveTex = new THREE.CanvasTexture(sleeveCanvas);
    sleeveTex.colorSpace = THREE.SRGBColorSpace;
    sleeveTex.needsUpdate = true;
    registerTex(sleeveTex);

    // Top aluminum cap texture with vent K/cross
    const topCanvas = document.createElement('canvas');
    topCanvas.width = 256;
    topCanvas.height = 256;
    const tctx = topCanvas.getContext('2d')!;
    tctx.fillStyle = '#cbd5e1';
    tctx.fillRect(0, 0, 256, 256);
    tctx.strokeStyle = '#64748b';
    tctx.lineWidth = 6;
    tctx.beginPath();
    tctx.moveTo(48, 128);
    tctx.lineTo(208, 128);
    tctx.moveTo(128, 48);
    tctx.lineTo(128, 208);
    tctx.stroke();
    const topTex = new THREE.CanvasTexture(topCanvas);
    topTex.colorSpace = THREE.SRGBColorSpace;
    topTex.needsUpdate = true;
    registerTex(topTex);

    const sleeveMat = new THREE.MeshStandardMaterial({ map: sleeveTex, roughness: 0.42, metalness: 0.14 });
    const aluTopMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.25, metalness: 0.85 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(canR, canR, canH, 28),
      [sleeveMat, aluTopMat, rubberMat]
    );
    can.position.y = standY + canH / 2;
    can.castShadow = true;
    partOutGroup.add(can);
    return;
  }

  if (isThtTo) {
    // THT Transistors / Power MOSFETs / Voltage Regulators: TO-92, TO-126, TO-220, TO-264
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.04, pad.width * s);
      const ph = Math.max(0.04, pad.height * s);
      const drillR = Math.max(0.018, Math.min(pw, ph) * 0.27);
      const cr = pad.shape === 'oblong' || pad.shape === 'oval' ? Math.min(pw, ph) * 0.49 : undefined;
      const tGeo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const pm = new THREE.Mesh(tGeo, goldPadMat);
      pm.position.set(px, 0, pz);
      targetGroup.add(pm);
      const bm = new THREE.Mesh(tGeo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const hwMesh = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      hwMesh.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(hwMesh);
    });

    if (pkgUpper.includes('TO-92')) {
      const r = Math.max(1.4 * s, ((dims?.D ?? 4.4) * s) * 0.42);
      const bodyH = Math.max(2.8 * s, (dims?.H ?? 4.2) * s * 0.92);
      const standY = 2.4 * s;
      // Style E D-shaped silkscreen outline matching FootprintViewer
      const { pMinX, pMaxX, pMinZ, pMaxZ } = getPadSilkBounds(r * 2, r * 2);
      const xFlat = Math.max(pMaxX + 0.35 * s, r * 0.85);
      const zTop = Math.min(pMinZ - 0.45 * s, -r * 1.15);
      const zBot = Math.max(pMaxZ + 0.45 * s, r * 1.15);
      const rz = (zBot - zTop) / 2;
      const rx = Math.max(rz * 0.92, xFlat - pMinX + 0.75 * s);
      const xMid = xFlat - rx * 0.28;
      const dPts: THREE.Vector3[] = [new THREE.Vector3(xFlat, 0.005, zTop), new THREE.Vector3(xMid, 0.005, zTop)];
      for (let i = 0; i <= 18; i++) {
        const a = -Math.PI / 2 - (i / 18) * Math.PI;
        dPts.push(new THREE.Vector3(xMid + Math.cos(a) * rx, 0.005, (zTop + zBot) / 2 + Math.sin(a) * rz));
      }
      dPts.push(new THREE.Vector3(xFlat, 0.005, zBot), new THREE.Vector3(xFlat, 0.005, zTop));
      targetGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(dPts), silkLineMat));

      const dBodyMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.48, metalness: 0.14 });
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, bodyH, 20, 1, false, Math.PI, Math.PI), dBodyMat);
      cyl.scale.z = 0.78;
      cyl.position.set(-0.28 * s, standY + bodyH / 2, 0);
      cyl.castShadow = true;
      partOutGroup.add(cyl);
      const flatTex = registerTex(createMarkingTexture(component.name, 'TO-92', { bg: '#16191f', fg: '#f1f5f9', accent: '#94a3b8', showPin1Dot: false }));
      const flatBack = new THREE.Mesh(
        new THREE.BoxGeometry(0.14 * s, bodyH, r * 2 * 0.78),
        [new THREE.MeshStandardMaterial({ map: flatTex, roughness: 0.45 }), dBodyMat, dBodyMat, dBodyMat, dBodyMat, dBodyMat]
      );
      flatBack.position.set(-0.28 * s, standY + bodyH / 2, 0);
      partOutGroup.add(flatBack);

      pads.forEach((pad, idx) => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const topZ = (idx - 1) * 0.95 * s;
        const legTopY = standY;
        const holeBotY = -(boardThicknessWorld + 0.65 * s);
        const dropLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.2 * s, legTopY * 0.45 - holeBotY, 8), leadMat);
        dropLeg.position.set(px, (legTopY * 0.45 + holeBotY) / 2, pz);
        partOutGroup.add(dropLeg);
        const splay = new THREE.Mesh(new THREE.BoxGeometry(0.38 * s, standY * 0.65, 0.32 * s), leadMat);
        splay.position.set((-0.28 * s + px) / 2, standY * 0.72, (topZ + pz) / 2);
        partOutGroup.add(splay);
      });
      return;
    }

    // TO-220 / TO-264 / TO-126 slim standing vertical power package (bodyD uses dims.E, NOT dims.H!)
    const bodyW = (dims?.D ?? 10.16) * s;
    const bodyD = Math.max(1.2 * s, (dims?.E ?? 3.1) * s * 0.68);
    const bodyH = (pkgUpper.includes('TO-264') ? 14.5 : pkgUpper.includes('TO-126') ? 9.5 : 8.6) * s;
    const tabH = (pkgUpper.includes('TO-264') ? 6.8 : pkgUpper.includes('TO-126') ? 0 : 5.8) * s;
    const standY = 3.2 * s;
    const zBody = -0.3 * s;

    // Style D silkscreen: rounded outer box enclosing pads + filled solid heatsink tab bar at -Z
    const { pMinX, pMaxX, pMinZ, pMaxZ } = getPadSilkBounds(bodyW, bodyD);
    const xL = Math.min(-bodyW / 2, pMinX) - 0.35 * s;
    const xR = Math.max(bodyW / 2, pMaxX) + 0.35 * s;
    const zT = Math.min(-bodyD / 2, pMinZ - 0.75 * s) - 0.2 * s;
    const zB = Math.max(bodyD / 2, pMaxZ) + 0.42 * s;
    const sw = xR - xL;
    const sd = zB - zT;
    const tabBarD = Math.max(0.38 * s, sd * 0.22);
    const dTh = Math.max(0.014, 0.16 * s);
    addSilkSeg(xL, zT, xR, zT, dTh);
    addSilkSeg(xR, zT, xR, zB, dTh);
    addSilkSeg(xR, zB, xL, zB, dTh);
    addSilkSeg(xL, zB, xL, zT, dTh);
    const tabBar = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.0045, tabBarD), silkDotMat);
    tabBar.position.set((xL + xR) / 2, 0.0042, zT + tabBarD / 2);
    targetGroup.add(tabBar);

    const epoxyTex = registerTex(createMarkingTexture(component.name, pkg, { bg: '#181c24', fg: '#f8fafc', accent: '#cbd5e1', showPin1Dot: false }));
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.5, metalness: 0.14 });
    const frontMat = new THREE.MeshStandardMaterial({ map: epoxyTex, roughness: 0.46, metalness: 0.14 });
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW, bodyH, bodyD),
      [blackMat, blackMat, blackMat, blackMat, frontMat, blackMat]
    );
    body.position.set(0, standY + bodyH / 2, zBody);
    body.castShadow = true;
    partOutGroup.add(body);

    if (tabH > 0) {
      const tabD = Math.max(0.45 * s, bodyD * 0.26);
      const tab = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.96, tabH, tabD), leadMat);
      tab.position.set(0, standY + bodyH + tabH / 2, zBody - bodyD * 0.35);
      tab.castShadow = true;
      partOutGroup.add(tab);
      const holeCap = new THREE.Mesh(
        new THREE.CylinderGeometry(1.65 * s, 1.65 * s, tabD + 0.04 * s, 16),
        drillMat
      );
      holeCap.rotation.x = Math.PI / 2;
      holeCap.position.set(0, standY + bodyH + tabH * 0.52, zBody - bodyD * 0.35);
      partOutGroup.add(holeCap);
    }

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const dropH = standY + 0.15 * s + boardThicknessWorld + 0.7 * s;
      const pinBlade = new THREE.Mesh(new THREE.BoxGeometry(0.72 * s, dropH, 0.46 * s), leadMat);
      pinBlade.position.set(px, standY + 0.15 * s - dropH / 2, pz);
      pinBlade.castShadow = true;
      partOutGroup.add(pinBlade);
      if (Math.abs(pz - zBody) > 0.05) {
        const jog = new THREE.Mesh(new THREE.BoxGeometry(0.72 * s, 0.5 * s, Math.abs(pz - zBody) + 0.36 * s), leadMat);
        jog.position.set(px, standY + 0.12 * s, (pz + zBody) / 2);
        partOutGroup.add(jog);
      }
    });
    return;
  }

  if (isSmdTo) {
    // TO-252 (DPAK) & TO-263 (D2PAK) SMD Power Packages
    const isD2 = pkgUpper.includes('TO-263') || pkgUpper.includes('D2PAK');
    const D = dims?.D ?? (isD2 ? 10.16 : 6.6);
    const E = dims?.E ?? (isD2 ? 9.1 : 6.1);
    const H = dims?.H ?? (isD2 ? 4.4 : 2.3);
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(1.1 * s, H * s * 0.8);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });
    const tabPad = pads.find(p => Number(p.number) === 2) || pads[1];
    const outerPads = pads.filter(p => Number(p.number) !== 2);
    // Metallic drain backing tab under & behind body on Pad 2 (-Z)
    const tabW = (tabPad?.width ?? D * 0.85) * s * 0.82;
    const tabD = bodyD * 1.08;
    const tabMesh = new THREE.Mesh(new THREE.BoxGeometry(tabW, 0.45 * s, tabD), leadMat);
    tabMesh.position.set(0, padDepth + 0.225 * s, -bodyD * 0.2);
    tabMesh.castShadow = true;
    partOutGroup.add(tabMesh);

    addEpoxyBody(bodyW, bodyH, bodyD * 0.78, padDepth + 0.2 * s, {
      slanted: true,
      slopeRatio: 0.05,
      slopeRatioZ: 0.05,
    });

    outerPads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const span = Math.max(0.45 * s, pz - bodyD * 0.39 + (pad.height * s) * 0.2);
      addGullWing('bottom', px, bodyD * 0.39, span, (pad.width * s) * 0.52, padDepth + bodyH * 0.42, 1.4);
    });
    // Short center drain tab stub facing +Z
    const centerStub = new THREE.Mesh(new THREE.BoxGeometry(0.95 * s, 0.32 * s, 0.65 * s), leadMat);
    centerStub.position.set(0, padDepth + bodyH * 0.36, bodyD * 0.42);
    partOutGroup.add(centerStub);
    return;
  }

  if (isXtal) {
    const D = dims?.D ?? 3.2;
    const E = dims?.E ?? 2.5;
    const H = dims?.H ?? 0.8;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(0.55 * s, H * s);
    addSilkBrackets(bodyW, bodyD, 0.2 * s);
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.02, pad.width * s);
      const ph = Math.max(0.02, pad.height * s);
      addRoundedPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      const castX = Math.sign(px || 1) * Math.min(Math.abs(px), bodyW / 2 - pw * 0.22);
      const castZ = Math.sign(pz || 1) * Math.min(Math.abs(pz), bodyD / 2 - ph * 0.22);
      const cast = new THREE.Mesh(
        new THREE.BoxGeometry(pw * 0.7, bodyH * 0.44, ph * 0.7),
        leadMat
      );
      cast.position.set(castX, padDepth + bodyH * 0.22, castZ);
      partOutGroup.add(cast);
    });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e232b, roughness: 0.58, metalness: 0.14 });
    const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.96, bodyH * 0.44, bodyD * 0.96), baseMat);
    baseMesh.position.y = padDepth + (bodyH * 0.44) / 2;
    baseMesh.castShadow = true;
    partOutGroup.add(baseMesh);

    const lidWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.38, metalness: 0.12 });
    const lidGeo = createSlantedMoldedBodyGeometry(bodyW * 0.86, bodyD * 0.86, bodyH * 0.56, bodyW * 0.03, bodyD * 0.03, Math.min(bodyW, bodyD) * 0.05);
    const lidMesh = new THREE.Mesh(lidGeo, [lidWhiteMat, lidWhiteMat, lidWhiteMat, lidWhiteMat, lidWhiteMat, lidWhiteMat]);
    lidMesh.position.y = padDepth + bodyH * 0.44;
    lidMesh.castShadow = true;
    partOutGroup.add(lidMesh);
    return;
  }

  if (isSil) {
    const pinCount = Math.max(2, Math.min(40, pads.length || component.pins.length || 4));
    const pitch = (dims?.e ?? 2.54) * s;
    const bodyW = Math.max((pinCount - 1) * pitch + 2.42 * s, (dims?.D ?? pinCount * 2.54) * s);
    const bodyD = (dims?.E ?? 5.8) * s;
    const bodyH = Math.max(4.5 * s, (dims?.H ?? 8.5) * s);
    addSilkBrackets(bodyW, bodyD, 0.25 * s);

    const housingMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.05 });
    const floorH = bodyH * 0.21;
    const wallT = Math.min(bodyD * 0.17, 0.92 * s);
    const endWallT = Math.min(1.05 * s, (bodyW - (pinCount - 1) * pitch) * 0.44);
    const liftY = 0.08 * s;

    const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(bodyW, floorH, bodyD), housingMat);
    floorMesh.position.set(0, liftY + floorH / 2, 0);
    floorMesh.castShadow = true;
    partOutGroup.add(floorMesh);

    // Back wall (-Z)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH - floorH, wallT), housingMat);
    backWall.position.set(0, liftY + floorH + (bodyH - floorH) / 2, -(bodyD / 2 - wallT / 2));
    backWall.castShadow = true;
    partOutGroup.add(backWall);

    // End cheeks (-X and +X)
    [-1, 1].forEach(sign => {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(endWallT, bodyH - floorH, bodyD - wallT), housingMat);
      cheek.position.set(sign * (bodyW / 2 - endWallT / 2), liftY + floorH + (bodyH - floorH) / 2, wallT / 2);
      cheek.castShadow = true;
      partOutGroup.add(cheek);
    });

    // Front wall (+Z) with centered recessed keyway notch cutout (two pillars + bottom sill)
    const slotW = Math.min(bodyW * 0.38, Math.max(1.8 * s, pitch * 0.72));
    const frontSpan = bodyW - 2 * endWallT;
    const pillarW = Math.max(0.2 * s, (frontSpan - slotW) / 2);
    const sillH = (bodyH - floorH) * 0.24;
    const frontSill = new THREE.Mesh(new THREE.BoxGeometry(frontSpan, sillH, wallT), housingMat);
    frontSill.position.set(0, liftY + floorH + sillH / 2, bodyD / 2 - wallT / 2);
    partOutGroup.add(frontSill);
    [-1, 1].forEach(sign => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(pillarW, bodyH - floorH - sillH, wallT), housingMat);
      pillar.position.set(sign * (slotW / 2 + pillarW / 2), liftY + floorH + sillH + (bodyH - floorH - sillH) / 2, bodyD / 2 - wallT / 2);
      pillar.castShadow = true;
      partOutGroup.add(pillar);
    });

    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0xd99b1e,
      metalness: 0.86,
      roughness: 0.25,
      side: THREE.DoubleSide,
    });
    const postW = 0.64 * s;
    const postH = liftY + bodyH * 0.82 + boardThicknessWorld + 0.55 * s;

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.04, pad.width * s);
      const ph = Math.max(0.04, pad.height * s);
      const drillR = Math.max(0.018, Math.min(pw, ph) * 0.27);
      const padRadius = pad.shape === 'round' ? pw / 2 : pad.shape === 'oblong' || pad.shape === 'oval' ? Math.min(pw, ph) * 0.49 : undefined;

      const tGeo = createRoundedCopperPadGeometry(pw, ph, padDepth, padRadius, false, { kind: 'round', radius: drillR });
      const pm = new THREE.Mesh(tGeo, goldPadMat);
      pm.position.set(px, 0, pz);
      targetGroup.add(pm);
      const bm = new THREE.Mesh(tGeo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);

      const holeWall = new THREE.Mesh(
        new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true),
        barrelMat
      );
      holeWall.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(holeWall);

      const filletRing = new THREE.Mesh(
        new THREE.TorusGeometry(Math.max(drillR * 1.15, 0.022), Math.max(0.008, drillR * 0.3), 8, 14),
        solderMat
      );
      filletRing.rotation.x = Math.PI / 2;
      filletRing.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(filletRing);

      const post = new THREE.Mesh(new THREE.BoxGeometry(postW, postH, postW), leadMat);
      post.position.set(px, liftY + bodyH * 0.82 - postH / 2, pz);
      post.castShadow = true;
      partOutGroup.add(post);
    });
    return;
  }

  if (isModuleShielded) {
    const D = dims?.D ?? 15.8;
    const E = dims?.E ?? 17.7;
    const H = dims?.H ?? 2.3;
    const bodyW = D * s;
    const bodyD = E * s;
    const totalH = Math.max(1.2 * s, H * s);
    const modPcbH = totalH * 0.28;
    const canH = totalH * 0.72;
    addSilkBrackets(bodyW, bodyD);

    const castR = 0.14 * s;
    const castGeo = new THREE.CylinderGeometry(castR, castR, modPcbH * 0.96, 10);
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.02, pad.width * s);
      const ph = Math.max(0.02, pad.height * s);
      addRoundedPad(px, pz, pw, ph, Boolean(pad.isThermalPad || pad.shape === 'chamfer_rect'), pad.cornerRadius ? pad.cornerRadius * s : undefined);
      if (!pad.isThermalPad) {
        const isLR = Math.abs(px) > Math.abs(pz);
        const ex = isLR ? Math.sign(px) * (bodyW / 2 - castR * 0.45) : px;
        const ez = !isLR ? Math.sign(pz) * (bodyD / 2 - castR * 0.45) : pz;
        const cm = new THREE.Mesh(castGeo, goldPadMat);
        cm.position.set(ex, padDepth + modPcbH * 0.5, ez);
        partOutGroup.add(cm);
      }
    });

    const mPcb = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW, modPcbH, bodyD),
      new THREE.MeshStandardMaterial({ color: 0x0f5132, roughness: 0.42, metalness: 0.18 })
    );
    mPcb.position.y = padDepth + modPcbH / 2;
    mPcb.castShadow = true;
    partOutGroup.add(mPcb);

    const shieldMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.24 });
    const lidTex = registerTex(createMarkingTexture(component.name, `${pkg}`, { bg: '#cbd5e1', fg: '#0f172a', accent: '#334155', showPin1Dot: true }));
    const lidMat = new THREE.MeshStandardMaterial({ map: lidTex, metalness: 0.84, roughness: 0.26 });
    const can = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.9, canH, bodyD * 0.9), [shieldMat, shieldMat, lidMat, shieldMat, shieldMat, shieldMat]);
    can.position.y = padDepth + modPcbH + canH / 2;
    can.castShadow = true;
    partOutGroup.add(can);
    return;
  }

  if (isBga || isPga) {
    const D = dims?.D ?? (isPga ? 20 : isBgaCpuX64 ? 14 : 6);
    const E = dims?.E ?? (isPga ? 20 : isBgaCpuX64 ? 14 : 6);
    const H = dims?.H ?? (isPga ? 2.4 : 0.9);
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(0.55 * s, H * s);
    addSilkBrackets(bodyW, bodyD);

    const ballR = Math.max(0.014, ((dims?.b ?? 0.35) * s) / 2);
    const bgaPadGeo = new THREE.CylinderGeometry(ballR * 1.05, ballR * 1.05, padDepth, 10);
    const bgaBallGeo = new THREE.SphereGeometry(ballR, 8, 8);
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pm = new THREE.Mesh(bgaPadGeo, goldPadMat);
      pm.position.set(px, padDepth / 2, pz);
      targetGroup.add(pm);
      const bm = new THREE.Mesh(bgaBallGeo, leadMat);
      bm.position.set(px, ballR + padDepth * 0.5, pz);
      partOutGroup.add(bm);
    });

    if (isBgaCpuX64) {
      const subH = bodyH * 0.44;
      const liftY = ballR * 1.65;
      const sub = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW, subH, bodyD),
        new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.4, metalness: 0.22 })
      );
      sub.position.y = liftY + subH / 2;
      partOutGroup.add(sub);
      addEpoxyBody(bodyW * 0.62, bodyH * 0.58, bodyD * 0.62, liftY + subH, { slanted: false });
    } else {
      addEpoxyBody(bodyW, bodyH, bodyD, ballR * 1.65, { slanted: false });
    }
    return;
  }

  if (isQfn) {
    const D = dims?.D ?? 5.0;
    const E = dims?.E ?? 5.0;
    const H = dims?.H ?? 0.85;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(0.55 * s, H * s);
    addSilkBrackets(bodyW, bodyD);

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.018, pad.width * s);
      const ph = Math.max(0.018, pad.height * s);
      addRoundedPad(px, pz, pw, ph, Boolean(pad.isThermalPad || pad.shape === 'chamfer_rect'), pad.cornerRadius ? pad.cornerRadius * s : undefined);

      if (!pad.isThermalPad) {
        const isHoriz = pw >= ph;
        const termH = Math.max(0.014, 0.14 * s);
        if (pad.rowTier === 'inner') {
          const it = new THREE.Mesh(new THREE.BoxGeometry(pw * 0.85, termH, ph * 0.85), leadMat);
          it.position.set(px, padDepth + termH / 2, pz);
          partOutGroup.add(it);
        } else {
          const tLen = isHoriz ? Math.min(pw * 0.72, bodyW * 0.45) : Math.min(ph * 0.72, bodyD * 0.45);
          const tw = isHoriz ? tLen : Math.min(pw * 0.86, bodyW * 0.24);
          const td = !isHoriz ? tLen : Math.min(ph * 0.86, bodyD * 0.24);
          const cx = isHoriz ? Math.sign(px) * Math.max(0, Math.min(Math.abs(px), bodyW / 2 - tw / 2)) : px;
          const cz = !isHoriz ? Math.sign(pz) * Math.max(0, Math.min(Math.abs(pz), bodyD / 2 - td / 2)) : pz;
          const tm = new THREE.Mesh(new THREE.BoxGeometry(tw, termH, td), leadMat);
          tm.position.set(cx, padDepth + termH / 2, cz);
          partOutGroup.add(tm);

          const isLR = Math.abs(px) >= Math.abs(pz);
          const fh = Math.min(0.32 * s, bodyH * 0.35);
          const flank = new THREE.Mesh(
            new THREE.BoxGeometry(isLR ? 0.08 * s : tw * 0.9, fh, !isLR ? 0.08 * s : td * 0.9),
            leadMat
          );
          flank.position.set(isLR ? Math.sign(px || 1) * (bodyW / 2 + 0.02 * s) : cx, padDepth + fh / 2, !isLR ? Math.sign(pz || 1) * (bodyD / 2 + 0.02 * s) : cz);
          partOutGroup.add(flank);
        }
      }
    });

    addEpoxyBody(bodyW, bodyH, bodyD, padDepth * 1.4, { slanted: false });
    return;
  }

  if (isQfp) {
    const D = dims?.D ?? 7.0;
    const E = dims?.E ?? 7.0;
    const H = dims?.H ?? 1.0;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(0.42 * s, H * s * 0.56);
    const liftY = 0.14 * s;
    addSilkBrackets(bodyW, bodyD);

    const ep = /(?:-|_)EP\b|EXPOSED/i.test(pkgUpper);
    if (ep) {
      pads.filter(p => p.isThermalPad).forEach(pad => {
        addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), true, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      });
    }

    pads.filter(p => !p.isThermalPad).forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.018, pad.width * s);
      const ph = Math.max(0.018, pad.height * s);
      addRoundedPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);

      const isHoriz = Math.abs(px) >= Math.abs(pz);
      const side: 'left' | 'right' | 'top' | 'bottom' = isHoriz
        ? px < 0 ? 'left' : 'right'
        : pz < 0 ? 'top' : 'bottom';
      const sideHalf = isHoriz ? bodyW / 2 : bodyD / 2;
      // Terminate gull-wing foot short of pad outer edge leaving visible bare copper pad space
      const innerFootReach = isHoriz ? Math.abs(px) + pw * 0.22 : Math.abs(pz) + ph * 0.22;
      const span = Math.max(0.32 * s, innerFootReach - sideHalf);
      const lw = Math.max(0.015, Math.min(0.4 * s, (isHoriz ? ph : pw) * 0.54));
      addGullWing(side, isHoriz ? pz : px, sideHalf, span, lw, liftY + bodyH * 0.45);
    });

    addEpoxyBody(bodyW, bodyH, bodyD, liftY, {
      slanted: true,
      slopeRatio: 0.045,
      slopeRatioZ: 0.045,
      cornerChamfer: Math.min(bodyW, bodyD) * 0.026,
    });
    return;
  }

  if (isDip) {
    const isToPkg = pkgUpper.includes('TO-') || fam === 'TO';
    const D = dims?.D ?? 6.35;
    const E = dims?.E ?? 9.5;
    const H = dims?.H ?? 3.3;
    const bodyW = Math.max(2.5 * s, D * s * 0.88);
    const bodyD = Math.max(3.5 * s, E * s * 0.96);
    const bodyH = Math.max(1.4 * s, H * s * 0.92);
    const botY = 0.75 * s;
    const waistY = botY + bodyH * 0.48;
    addSilkBrackets(bodyW, bodyD);

    addEpoxyBody(bodyW, bodyH, bodyD, botY, {
      showUNotch: !isToPkg,
      orientLengthwise: !isToPkg,
      slanted: !isToPkg,
      slopeRatio: 0.075,
      slopeRatioZ: 0.022,
    });

    const leftSortedZ = pads.filter(p => p.x < 0).map(p => p.y).sort((a, b) => a - b);
    const rightSortedZ = pads.filter(p => p.x >= 0).map(p => p.y).sort((a, b) => a - b);
    const minLeftZ = leftSortedZ[0] ?? 0;
    const maxLeftZ = leftSortedZ[leftSortedZ.length - 1] ?? 0;
    const minRightZ = rightSortedZ[0] ?? 0;
    const maxRightZ = rightSortedZ[rightSortedZ.length - 1] ?? 0;

    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0xd99b1e,
      metalness: 0.86,
      roughness: 0.25,
      side: THREE.DoubleSide,
    });

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.04, pad.width * s);
      const ph = Math.max(0.04, pad.height * s);
      const drillR = Math.max(0.018, Math.min(pw, ph) * 0.27);
      const padRadius = pad.shape === 'round' ? pw / 2 : pad.shape === 'oblong' || pad.shape === 'oval' ? Math.min(pw, ph) * 0.49 : undefined;

      const tGeo = createRoundedCopperPadGeometry(pw, ph, padDepth, padRadius, false, { kind: 'round', radius: drillR });
      const pm = new THREE.Mesh(tGeo, goldPadMat);
      pm.position.set(px, 0, pz);
      targetGroup.add(pm);

      const bm = new THREE.Mesh(tGeo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);

      const holeWall = new THREE.Mesh(
        new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 14, 1, true),
        barrelMat
      );
      holeWall.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(holeWall);

      const filletRing = new THREE.Mesh(
        new THREE.TorusGeometry(Math.max(drillR * 1.15, 0.022), Math.max(0.008, drillR * 0.3), 8, 16),
        solderMat
      );
      filletRing.rotation.x = Math.PI / 2;
      filletRing.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(filletRing);

      const sign = px >= 0 ? 1 : -1;
      const legX = Math.abs(px);
      const bodyHalfX = bodyW / 2;
      const rowMin = px < 0 ? minLeftZ : minRightZ;
      const rowMax = px < 0 ? maxLeftZ : maxRightZ;
      const isFirstPin = Math.abs(pad.y - rowMin) < 0.05 && rowMin !== rowMax;
      const isLastPin = Math.abs(pad.y - rowMax) < 0.05 && rowMin !== rowMax;

      const baseCollarW = Math.min(1.18 * s, Math.max(0.75 * s, ph * 0.56));
      const legHalfW = Math.min(0.24 * s, baseCollarW * 0.24);
      const wideHalfW = baseCollarW * 0.58;
      const edgeNarrowHalfW = legHalfW * 1.18;
      // Middle pins are wider on both sides; outer first/last pins trim outer shoulder edge
      const negZHalf = isFirstPin ? edgeNarrowHalfW : wideHalfW;
      const posZHalf = isLastPin ? edgeNarrowHalfW : wideHalfW;
      const collarWidth = negZHalf + posZHalf;
      const collarCenterOffZ = (posZHalf - negZHalf) / 2;
      const pinThick = Math.max(0.015, 0.16 * s);

      const kneeY = Math.max(botY + 0.12 * s, waistY - 0.42 * s);
      const shLen = Math.max(0.28 * s, legX - bodyHalfX + 0.08 * s);
      const sx0 = bodyHalfX - 0.06 * s;
      const sx1 = legX;

      const shoulderShape = new THREE.Shape();
      shoulderShape.moveTo(sx0, waistY + pinThick * 0.52);
      shoulderShape.lineTo(sx0 + shLen * 0.35, waistY + pinThick * 0.52);
      shoulderShape.quadraticCurveTo(sx1 + pinThick * 0.52, waistY + pinThick * 0.52, sx1 + pinThick * 0.52, kneeY);
      shoulderShape.lineTo(sx1 - pinThick * 0.48, kneeY);
      shoulderShape.quadraticCurveTo(sx1 - pinThick * 0.48, waistY - pinThick * 0.48, sx0 + shLen * 0.25, waistY - pinThick * 0.48);
      shoulderShape.lineTo(sx0, waistY - pinThick * 0.48);
      shoulderShape.closePath();

      const shoulderGeo = new THREE.ExtrudeGeometry(shoulderShape, { depth: collarWidth, bevelEnabled: false, curveSegments: 8 });
      shoulderGeo.translate(0, 0, -collarWidth / 2);
      const shMesh = new THREE.Mesh(shoulderGeo, leadMat);
      if (sign < 0) shMesh.scale.x = -1;
      shMesh.position.z = pz + collarCenterOffZ;
      partOutGroup.add(shMesh);

      const stepTopY = Math.max(botY * 0.46, kneeY - 0.55 * s);
      const stepBotY = Math.max(botY * 0.22, stepTopY - 0.24 * s);
      const tipY = -(boardThicknessWorld + 0.65 * s);
      const tipArcY = tipY + legHalfW * 0.9;

      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(-negZHalf, kneeY + 0.04 * s);
      bladeShape.lineTo(posZHalf, kneeY + 0.04 * s);
      bladeShape.lineTo(posZHalf, stepTopY);
      bladeShape.quadraticCurveTo(posZHalf, (stepTopY + stepBotY) / 2, legHalfW, stepBotY);
      bladeShape.lineTo(legHalfW, tipArcY);
      bladeShape.quadraticCurveTo(legHalfW, tipY, 0, tipY);
      bladeShape.quadraticCurveTo(-legHalfW, tipY, -legHalfW, tipArcY);
      bladeShape.lineTo(-legHalfW, stepBotY);
      bladeShape.quadraticCurveTo(-negZHalf, (stepTopY + stepBotY) / 2, -negZHalf, stepTopY);
      bladeShape.closePath();

      const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: pinThick, bevelEnabled: false, curveSegments: 8 });
      bladeGeo.translate(0, 0, -pinThick / 2);
      bladeGeo.rotateY(Math.PI / 2);
      const bladeMesh = new THREE.Mesh(bladeGeo, leadMat);
      bladeMesh.position.set(px, 0, pz);
      partOutGroup.add(bladeMesh);
    });
    return;
  }

  // SOP / SOIC / SSOP / SOT / TSSOP / Standard SMT
  const D = dims?.D ?? (isSot ? 1.6 : isSop ? 5.3 : 3.9);
  const E = dims?.E ?? (isSot ? 2.9 : isSop ? 5.2 : 4.9);
  const H = dims?.H ?? (isTssop ? 0.78 : isSot ? 1.15 : isSop ? 1.85 : 1.65);
  const bodyW = Math.max(0.8 * s, D * s);
  const bodyD = Math.max(1.0 * s, E * s * 0.9);
  const bodyH = isTssop
    ? Math.max(0.32 * s, H * s * 0.68)
    : Math.max(0.55 * s, H * s * (isSot ? 1.15 : 1.05));
  const botY = isTssop ? 0.08 * s : 0.22 * s;
  const waistY = botY + bodyH * 0.48;
  addSilkBrackets(bodyW, bodyD);

  pads.filter(p => p.isThermalPad).forEach(pad => {
    addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), true, pad.cornerRadius ? pad.cornerRadius * s : undefined);
  });

  pads.filter(p => !p.isThermalPad).forEach(pad => {
    const px = pad.x * s;
    const pz = pad.y * s;
    const pw = Math.max(0.02, pad.width * s);
    const ph = Math.max(0.02, pad.height * s);
    addRoundedPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);

    if (isSot && px > 0 && ph > pw * 1.5) {
      // SOT-223 wide flat silver thermal/drain tab on right (+X)
      const tabReach = Math.abs(px) + pw * 0.22;
      const tabSpan = Math.max(0.24 * s, tabReach - bodyW / 2);
      const tabThickness = Math.max(0.016, 0.22 * s);
      const tabWidthZ = Math.max(0.25 * s, ph * 0.68);
      const tabMesh = new THREE.Mesh(
        new THREE.BoxGeometry(tabSpan + 0.14 * s, tabThickness, tabWidthZ),
        leadMat
      );
      tabMesh.position.set(bodyW / 2 + tabSpan / 2 - 0.06 * s, padDepth + tabThickness / 2, pz);
      tabMesh.castShadow = true;
      partOutGroup.add(tabMesh);
      return;
    }

    const side: 'left' | 'right' = px < 0 ? 'left' : 'right';
    // Leave distinct bare copper pad margin on outer end + slightly narrower lead than pad
    const innerFootReach = Math.abs(px) + pw * 0.22;
    const span = Math.max(0.24 * s, innerFootReach - bodyW / 2);
    const lw = Math.max(0.016, Math.min(0.42 * s, ph * 0.50));
    addGullWing(side, pz, bodyW / 2, span, lw, waistY, isSoic ? 1.6 : 1);
  });

  addEpoxyBody(bodyW, bodyH, bodyD, botY, {
    orientLengthwise: !isSot,
    slanted: true,
    slopeRatio: 0.08,
    slopeRatioZ: 0.022,
  });
}
