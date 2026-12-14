import * as THREE from 'three';
import { ElectronicComponent } from '../types';
import { resolveComponentTaxonomy } from './componentClassifier';

export function createMarkingTexture(
  title: string,
  subtitle: string,
  opts: {
    bg: string;
    fg: string;
    accent: string;
    showPin1Dot?: boolean;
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

  if (opts.showPin1Dot !== false) {
    ctx.fillStyle = opts.accent;
    ctx.beginPath();
    ctx.arc(68, 68, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = opts.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cleanTitle = (title || 'IC').slice(0, 14);
  ctx.font = `700 ${cleanTitle.length > 9 ? 44 : 56}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(cleanTitle, 256, 230);

  if (subtitle) {
    ctx.fillStyle = opts.accent;
    ctx.font = '600 28px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(subtitle.slice(0, 20), 256, 300);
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
 * Renders a studio-grade 3D IC package + copper pads + silkscreen + leads directly at (0,0,0) local surface
 * using physical millimeter scaling (`scaleMm`), matching the exact detail of Component Creator 3D View.
 */
export function buildStudioMountedPackage({
  component,
  targetGroup,
  partGroup,
  scaleMm,
  boardThicknessWorld,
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

  const isDip = !isModuleShielded && (pkgUpper.includes('DIP') || pkgUpper.includes('TO-') || fam === 'DIP' || fam === 'TO');
  const isSot = !isModuleShielded && (pkgUpper.includes('SOT') || fam === 'SOT');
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

  const s = scaleMm;
  const padDepth = Math.max(0.008, 0.035 * s);
  const pads = component.pads || [];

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
    opts: { showUNotch?: boolean; slanted?: boolean; slopeRatio?: number; cornerChamfer?: number }
  ) => {
    const tex = registerTex(
      createMarkingTexture(component.name, pkg, {
        bg: '#1e232b',
        fg: '#f8fafc',
        accent: '#cbd5e1',
        showPin1Dot: true,
      })
    );
    const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48, metalness: 0.16 });
    const sr = opts.slopeRatio ?? 0.08;
    const slopeX = bodyW * sr;
    const slopeZ = bodyD * Math.min(sr, 0.065);
    const geo = opts.slanted
      ? createSlantedMoldedBodyGeometry(bodyW, bodyD, bodyH, slopeX, slopeZ, opts.cornerChamfer ?? 0)
      : new THREE.BoxGeometry(bodyW, bodyH, bodyD);
    const mesh = new THREE.Mesh(geo, [epoxySideMat, epoxySideMat, topMat, epoxyBottomMat, epoxySideMat, epoxySideMat]);
    mesh.position.y = opts.slanted ? bottomY : bottomY + bodyH / 2;
    mesh.castShadow = true;
    partOutGroup.add(mesh);

    if (opts.showUNotch) {
      const fz = opts.slanted ? -(bodyD / 2 - Math.min(slopeZ, (bodyD / 2) * 0.25)) : -bodyD / 2;
      const notch = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.min(bodyW, bodyD) * 0.11, Math.min(bodyW, bodyD) * 0.11, bodyH * 0.34, 14),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8, metalness: 0.1 })
      );
      notch.position.set(0, bottomY + bodyH - 0.015 * s * 6, fz + 0.08 * s);
      partOutGroup.add(notch);
    }
  };

  const addGullWing = (
    side: 'left' | 'right' | 'top' | 'bottom',
    coordAlongSide: number,
    bodyHalfSpan: number,
    leadSpanOut: number,
    leadWidth: number,
    waistY: number
  ) => {
    const thick = Math.max(0.01, 0.12 * s);
    const footY = padDepth;
    const shoulderY = Math.max(footY + thick * 1.4, waistY);
    const totalOut = Math.max(0.24 * s, leadSpanOut);
    const shoulderOut = totalOut * 0.3;
    const dropOut = totalOut * 0.28;
    const x0 = -0.06 * s;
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

    const geo = new THREE.ExtrudeGeometry(shape, { depth: leadWidth, bevelEnabled: false, curveSegments: 7 });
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

    const castGeo = new THREE.CylinderGeometry(0.18 * s, 0.18 * s, modPcbH + 0.01, 10);
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.02, pad.width * s);
      const ph = Math.max(0.02, pad.height * s);
      addRoundedPad(px, pz, pw, ph, Boolean(pad.isThermalPad || pad.shape === 'chamfer_rect'), pad.cornerRadius ? pad.cornerRadius * s : undefined);
      if (!pad.isThermalPad) {
        const ex = Math.abs(px) > Math.abs(pz) ? Math.sign(px) * (bodyW / 2) : px;
        const ez = Math.abs(pz) >= Math.abs(px) ? Math.sign(pz) * (bodyD / 2) : pz;
        const cm = new THREE.Mesh(castGeo, goldPadMat);
        cm.position.set(ex, padDepth + modPcbH / 2, ez);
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
      const reach = isHoriz ? Math.abs(px) + pw * 0.48 : Math.abs(pz) + ph * 0.48;
      const span = Math.max(0.45 * s, (reach - sideHalf) * 1.18);
      const lw = Math.max(0.015, Math.min(0.42 * s, isHoriz ? ph * 0.72 : pw * 0.72));
      addGullWing(side, isHoriz ? pz : px, sideHalf, span, lw, liftY + bodyH * 0.45);
    });

    addEpoxyBody(bodyW, bodyH, bodyD, liftY, {
      slanted: true,
      slopeRatio: 0.055,
      cornerChamfer: Math.min(bodyW, bodyD) * 0.068,
    });
    return;
  }

  if (isDip) {
    const D = dims?.D ?? 6.35;
    const E = dims?.E ?? 9.5;
    const H = dims?.H ?? 3.4;
    const bodyW = Math.max(2.5 * s, D * s * 0.88);
    const bodyD = Math.max(3.5 * s, E * s * 0.96);
    const bodyH = Math.max(1.4 * s, H * s * 0.92);
    const botY = 0.75 * s;
    const waistY = botY + bodyH * 0.48;
    addSilkBrackets(bodyW, bodyD);

    addEpoxyBody(bodyW, bodyH, bodyD, botY, {
      showUNotch: true,
      slanted: true,
      slopeRatio: 0.08,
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

      // Plated open-ended through-hole barrel wall (background visible straight through)
      const barrelMat = new THREE.MeshStandardMaterial({
        color: 0xd99b1e,
        metalness: 0.86,
        roughness: 0.25,
        side: THREE.DoubleSide,
      });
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

      // Stepped shoulder + vertical THT pin leg
      const sign = px >= 0 ? 1 : -1;
      const shLen = Math.max(0.15 * s, Math.abs(px) - bodyW / 2 + 0.05 * s);
      const sh = new THREE.Mesh(new THREE.BoxGeometry(shLen, 0.25 * s, Math.min(ph * 0.56, 0.8 * s)), leadMat);
      sh.position.set(sign * (bodyW / 2 + shLen / 2 - 0.03 * s), waistY - 0.1 * s, pz);
      partOutGroup.add(sh);

      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.18 * s, waistY + boardThicknessWorld + 0.45 * s, Math.min(ph * 0.28, 0.42 * s)),
        leadMat
      );
      leg.position.set(px, (waistY - boardThicknessWorld - 0.45 * s) / 2, pz);
      partOutGroup.add(leg);
    });
    return;
  }

  // SOP / SOIC / SOT / TSSOP / Standard SMT
  const D = dims?.D ?? (isSot ? 1.6 : isSop ? 5.2 : 3.9);
  const E = dims?.E ?? (isSot ? 2.9 : isSop ? 5.2 : 4.9);
  const H = dims?.H ?? (isSot ? 1.1 : isSop ? 1.75 : 1.65);
  const bodyW = Math.max(0.8 * s, D * s);
  const bodyD = Math.max(1.0 * s, E * s * 0.9);
  const bodyH = Math.max(0.55 * s, H * s * (isSot ? 1.15 : 1.05));
  const botY = 0.22 * s;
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

    const side: 'left' | 'right' = px < 0 ? 'left' : 'right';
    const outerReach = Math.abs(px) + pw * 0.44;
    const span = Math.max(0.28 * s, outerReach - bodyW / 2);
    const lw = Math.max(0.018, Math.min(0.5 * s, ph * 0.64));
    addGullWing(side, pz, bodyW / 2, span, lw, waistY);
  });

  addEpoxyBody(bodyW, bodyH, bodyD, botY, { slanted: true, slopeRatio: 0.085 });
}
