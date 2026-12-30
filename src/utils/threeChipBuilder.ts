import * as THREE from 'three';
import { ElectronicComponent } from '../types';
import { resolveComponentTaxonomy } from './componentClassifier';
import { findPackageInLibrary, isSmdToPackage } from './packageLibrary';
import {
  createSevenSegmentTexture,
  createSmdAluCapTopTexture,
  createPowerBank188Texture,
  createMoldedInductorTopTexture,
  createAxialResistorTexture,
  createAxialDiodeTexture,
  createCbb21LabelTexture,
  createDiskCapLabelTexture,
  createTantalumTopTexture,
  createElectrolyticSleeveTexture,
  createElectrolyticTopVentTexture,
  createZenerGlassTexture,
  createDrumInductorTopTexture,
  createMovLabelTexture,
  createTrimmerLabelTexture,
} from './specialTextures';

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
  hole?: PadHoleCutout,
  isOctagonChamfer = false
): THREE.ExtrudeGeometry {
  const hw = pw / 2;
  const hh = ph / 2;
  const r = Math.min(
    Math.max(0.004, cornerRadiusWorld && cornerRadiusWorld > 0 ? cornerRadiusWorld : Math.min(pw, ph) * 0.1),
    Math.max(0.002, hw - 0.0005),
    Math.max(0.002, hh - 0.0005)
  );
  const shape = new THREE.Shape();

  const minSide = Math.min(pw, ph);
  const isFullCircle = Math.abs(pw - ph) < minSide * 0.015 && r >= minSide * 0.47;
  const isStadium = !isFullCircle && r >= minSide * 0.47;

  if (isOctagonChamfer) {
    const ch = minSide * 0.292893;
    shape.moveTo(-hw + ch, -hh);
    shape.lineTo(hw - ch, -hh);
    shape.lineTo(hw, -hh + ch);
    shape.lineTo(hw, hh - ch);
    shape.lineTo(hw - ch, hh);
    shape.lineTo(-hw + ch, hh);
    shape.lineTo(-hw, hh - ch);
    shape.lineTo(-hw, -hh + ch);
    shape.closePath();
  } else if (isFullCircle) {
    shape.absarc(0, 0, minSide / 2, 0, Math.PI * 2, false);
  } else if (isStadium) {
    if (pw >= ph) {
      const rad = ph / 2;
      const halfS = Math.max(0.001, (pw - ph) / 2);
      shape.absarc(halfS, 0, rad, -Math.PI / 2, Math.PI / 2, false);
      shape.absarc(-halfS, 0, rad, Math.PI / 2, (Math.PI * 3) / 2, false);
    } else {
      const rad = pw / 2;
      const halfS = Math.max(0.001, (ph - pw) / 2);
      shape.absarc(0, halfS, rad, 0, Math.PI, false);
      shape.absarc(0, -halfS, rad, Math.PI, Math.PI * 2, false);
    }
    shape.closePath();
  } else if (isChamferThermal) {
    const chamfer = minSide * 0.22;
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
    curveSegments: isFullCircle || isStadium ? 24 : 12,
  });
  geo.translate(0, 0, -depth);
  geo.rotateX(Math.PI / 2);
  return geo;
}

/**
 * Shared studio 3D assembly: USB Female PCB Receptacles (Mini-B, Micro-B, Type-C, Type-A horiz/vert/side THT & SMT)
 */
export function buildUsbConnectorAssembly(
  group: THREE.Group,
  pkgUpper: string,
  D: number,
  E: number,
  H: number,
  s: number,
  padDepth: number,
  pads: Array<{ x: number; y: number; width: number; height: number; type: string }>,
  leadMat: THREE.Material,
  goldMat: THREE.Material
): void {
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    metalness: 0.92,
    roughness: 0.22,
  });
  const cavityDarkMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f17,
    roughness: 0.85,
    metalness: 0.1,
  });
  const isTypeC = pkgUpper.includes('USB-C');
  const isMicro = pkgUpper.includes('MICRO');
  const isMini = pkgUpper.includes('MINI');
  const isVert = pkgUpper.includes('VERT');
  const isSide = pkgUpper.includes('SIDE');

  const bodyW = D * s;
  const bodyD = E * s;
  const bodyH = H * s;
  const yBase = padDepth + 0.02 * s;

  // Inner helper for hollow 4-wall stainless steel shell facing +Z (length = depthZ)
  const addHollowRectShell = (
    w: number,
    h: number,
    depthZ: number,
    wall: number,
    tongueColor: number,
    contactCount: number,
    parent: THREE.Group,
    centerOffsetY = 0
  ) => {
    // Top, Bottom, Left, Right walls + Rear backplate
    const topWall = new THREE.Mesh(new THREE.BoxGeometry(w, wall, depthZ), shellMat);
    topWall.position.set(0, centerOffsetY + h / 2 - wall / 2, 0);
    topWall.castShadow = true;
    parent.add(topWall);
    const botWall = new THREE.Mesh(new THREE.BoxGeometry(w, wall, depthZ), shellMat);
    botWall.position.set(0, centerOffsetY - h / 2 + wall / 2, 0);
    botWall.castShadow = true;
    parent.add(botWall);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wall, h, depthZ), shellMat);
    leftWall.position.set(-w / 2 + wall / 2, centerOffsetY, 0);
    leftWall.castShadow = true;
    parent.add(leftWall);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wall, h, depthZ), shellMat);
    rightWall.position.set(w / 2 - wall / 2, centerOffsetY, 0);
    rightWall.castShadow = true;
    parent.add(rightWall);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w - wall, h - wall, wall * 1.4), cavityDarkMat);
    backWall.position.set(0, centerOffsetY, -depthZ / 2 + wall * 0.8);
    parent.add(backWall);

    // Rolled front lip flange around mating opening
    const lipH = wall * 1.65;
    const lipDepth = wall * 1.4;
    const lipTop = new THREE.Mesh(new THREE.BoxGeometry(w + lipH * 0.6, lipH, lipDepth), shellMat);
    lipTop.position.set(0, centerOffsetY + h / 2 + lipH * 0.12, depthZ / 2 - lipDepth * 0.4);
    parent.add(lipTop);
    const lipBot = new THREE.Mesh(new THREE.BoxGeometry(w + lipH * 0.6, lipH, lipDepth), shellMat);
    lipBot.position.set(0, centerOffsetY - h / 2 - lipH * 0.12, depthZ / 2 - lipDepth * 0.4);
    parent.add(lipBot);

    // Recessed plastic mating tongue + gold contact fingers
    const tongueMat = new THREE.MeshStandardMaterial({ color: tongueColor, roughness: 0.48, metalness: 0.08 });
    const tW = w * 0.78;
    const tH = Math.max(wall * 1.15, h * 0.24);
    const tLen = depthZ * 0.82;
    const tongue = new THREE.Mesh(new THREE.BoxGeometry(tW, tH, tLen), tongueMat);
    tongue.position.set(0, centerOffsetY - h * 0.12, -depthZ * 0.04);
    parent.add(tongue);

    const cSpan = tW * 0.76;
    const cW = Math.max(0.08 * s, Math.min(0.65 * s, (cSpan / Math.max(1, contactCount)) * 0.58));
    for (let i = 0; i < contactCount; i++) {
      const cx = contactCount > 1 ? ((i / (contactCount - 1)) - 0.5) * cSpan : 0;
      const pin = new THREE.Mesh(new THREE.BoxGeometry(cW, tH * 0.35, tLen * 0.72), goldMat);
      pin.position.set(cx, centerOffsetY - h * 0.12 + tH * 0.55, 0.04 * depthZ);
      parent.add(pin);
    }
  };

  if (isTypeC) {
    // Rounded stadium hollow stainless-steel USB Type-C outer shell
    const wall = Math.max(0.04, Math.min(bodyW, bodyH) * 0.11);
    const rOut = bodyH / 2;
    const sOut = Math.max(0.01, bodyW - bodyH);
    const shellShape = new THREE.Shape();
    shellShape.absarc(sOut / 2, 0, rOut, -Math.PI / 2, Math.PI / 2, false);
    shellShape.absarc(-sOut / 2, 0, rOut, Math.PI / 2, (Math.PI * 3) / 2, false);
    shellShape.closePath();

    const rIn = Math.max(0.02, rOut - wall);
    const hole = new THREE.Path();
    hole.absarc(sOut / 2, 0, rIn, -Math.PI / 2, Math.PI / 2, false);
    hole.absarc(-sOut / 2, 0, rIn, Math.PI / 2, (Math.PI * 3) / 2, false);
    hole.closePath();
    shellShape.holes.push(hole);

    const shellGeo = new THREE.ExtrudeGeometry(shellShape, {
      depth: bodyD,
      bevelEnabled: true,
      bevelThickness: wall * 0.25,
      bevelSize: wall * 0.2,
      bevelSegments: 2,
      curveSegments: 14,
    });
    shellGeo.translate(0, 0, -bodyD / 2);
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    shellMesh.position.y = yBase + bodyH / 2;
    shellMesh.castShadow = true;
    group.add(shellMesh);

    const backPlate = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW - wall, bodyH - wall, wall * 1.4),
      new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.55 })
    );
    backPlate.position.set(0, yBase + bodyH / 2, -bodyD / 2 + wall * 0.7);
    group.add(backPlate);

    const tongue = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.74, bodyH * 0.2, bodyD * 0.78),
      cavityDarkMat
    );
    tongue.position.set(0, yBase + bodyH / 2, -bodyD * 0.05);
    group.add(tongue);

    const pinN = pkgUpper.includes('6P') ? 6 : pkgUpper.includes('16P') ? 10 : 12;
    for (let i = 0; i < pinN; i++) {
      const cx = ((i / Math.max(1, pinN - 1)) - 0.5) * bodyW * 0.62;
      const gPin = new THREE.Mesh(
        new THREE.BoxGeometry(0.18 * s, bodyH * 0.09, bodyD * 0.6),
        goldMat
      );
      gPin.position.set(cx, yBase + bodyH / 2 + bodyH * 0.13, 0);
      group.add(gPin);
    }
  } else if (isMini || isMicro) {
    const contactCount = pkgUpper.includes('10P') ? 10 : 5;
    const wall = Math.max(0.03, Math.min(bodyW, bodyH) * 0.12);
    const shellGroup = new THREE.Group();
    shellGroup.position.set(0, yBase + bodyH / 2, 0);
    addHollowRectShell(bodyW, bodyH, bodyD, wall, 0x16191f, contactCount, shellGroup);
    group.add(shellGroup);
  } else {
    // USB Type-A female (Horizontal, Vertical stand-up, or Side-entry sleeper)
    const wall = Math.max(0.04, 0.48 * s);
    const shellGroup = new THREE.Group();
    if (isVert) {
      // Standing upright, port opening faces +Y
      shellGroup.position.set(0, yBase + bodyH / 2, 0);
      shellGroup.rotation.x = -Math.PI / 2;
      addHollowRectShell(bodyW, bodyD, bodyH, wall, 0xf8fafc, 4, shellGroup);
    } else if (isSide) {
      // Side sleeper, port opening faces +X
      shellGroup.position.set(0, yBase + bodyH / 2, 0);
      shellGroup.rotation.y = Math.PI / 2;
      addHollowRectShell(bodyD, bodyH, bodyW, wall, 0xf8fafc, 4, shellGroup);
    } else {
      // Horizontal sleeping, port opening faces +Z
      shellGroup.position.set(0, yBase + bodyH / 2, 0);
      addHollowRectShell(bodyW, bodyH, bodyD, wall, 0xf8fafc, 4, shellGroup);
    }
    group.add(shellGroup);
  }

  // Visible THT pins descending through PCB / SMD solder tabs meeting pads
  pads.forEach(p => {
    const px = p.x * s;
    const pz = p.y * s;
    const pw = Math.max(0.03, p.width * s);
    const ph = Math.max(0.03, p.height * s);
    if (p.type === 'tht') {
      const pinR = Math.max(0.02, Math.min(pw, ph) * 0.22);
      const pinLen = 2.8 * s;
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(pinR, pinR * 0.9, pinLen, 10),
        leadMat
      );
      leg.position.set(px, padDepth - pinLen / 2 + 0.4 * s, pz);
      group.add(leg);
    } else {
      const tab = new THREE.Mesh(
        new THREE.BoxGeometry(pw * 0.72, Math.max(0.04, 0.28 * s), ph * 0.72),
        leadMat
      );
      tab.position.set(px, padDepth + Math.max(0.02, 0.14 * s), pz);
      group.add(tab);
    }
  });
}

/**
 * Shared studio 3D assembly: Vertical EE-Core SMPS / EMI PCB Transformer (yellow Mylar tape + black slotted base)
 */
export function buildVerticalEeTransformerAssembly(
  group: THREE.Group,
  D: number,
  E: number,
  H: number,
  s: number,
  padDepth: number,
  pads: Array<{ x: number; y: number; width: number; height: number }>,
  leadMat: THREE.Material
): void {
  const ferriteMat = new THREE.MeshStandardMaterial({
    color: 0x1e2128,
    roughness: 0.52,
    metalness: 0.18,
  });
  const bobbinMat = new THREE.MeshStandardMaterial({
    color: 0x111419,
    roughness: 0.42,
    metalness: 0.08,
  });
  const mylarMat = new THREE.MeshStandardMaterial({
    color: 0xe6ee58,
    roughness: 0.34,
    metalness: 0.04,
  });

  const bodyW = D * s;
  const bodyD = E * s;
  const bodyH = H * s;
  const yBase = padDepth + 0.02 * s;
  const baseH = bodyH * 0.19;
  const coilH = bodyH * 0.58;
  const coreThick = bodyW * 0.34;
  const coreDepth = bodyD * 0.96;

  // Black phenolic lower bobbin deck & two slotted terminal pin rails along ±Z
  const lowerFlange = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW * 0.92, baseH * 0.58, bodyD * 0.62),
    bobbinMat
  );
  lowerFlange.position.set(0, yBase + baseH * 0.65, 0);
  lowerFlange.castShadow = true;
  group.add(lowerFlange);

  const railDepth = bodyD * 0.25;
  [-1, 1].forEach(zSign => {
    const railZ = zSign * (bodyD * 0.41);
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.96, baseH * 0.92, railDepth),
      bobbinMat
    );
    rail.position.set(0, yBase + baseH * 0.46, railZ);
    rail.castShadow = true;
    group.add(rail);

    // Molded separator fins along the pin rail
    const railPads = pads.filter(p => (zSign > 0 ? p.y > 0 : p.y < 0));
    railPads.forEach(rp => {
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.05, bodyW * 0.06), baseH * 1.15, railDepth * 1.08),
        bobbinMat
      );
      fin.position.set(rp.x * s, yBase + baseH * 0.58, railZ);
      group.add(fin);
    });
  });

  // Upper black phenolic bobbin flange ledge
  const upperFlange = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW * 0.88, bodyH * 0.08, bodyD * 0.72),
    bobbinMat
  );
  upperFlange.position.set(0, yBase + baseH + coilH + bodyH * 0.03, 0);
  upperFlange.castShadow = true;
  group.add(upperFlange);

  // Winding coil body wrapped in signature bright yellow Mylar insulating tape
  const coilBody = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW * 0.72, coilH, bodyD * 0.64),
    mylarMat
  );
  coilBody.position.set(0, yBase + baseH + coilH / 2, 0);
  coilBody.castShadow = true;
  group.add(coilBody);

  // Rounded front/back yellow Mylar bulge mimicking wound wire layer
  const bulgeGeo = new THREE.CylinderGeometry(bodyW * 0.34, bodyW * 0.34, coilH * 0.98, 24);
  bulgeGeo.scale(1.0, 1.0, 0.98);
  const bulge = new THREE.Mesh(bulgeGeo, mylarMat);
  bulge.position.set(0, yBase + baseH + coilH / 2, 0);
  bulge.castShadow = true;
  group.add(bulge);

  // Dark ferrite E+E core vertical side legs + bottom/top crossbar yokes
  const ferriteY = yBase + baseH + coilH * 0.5 + bodyH * 0.08;
  const ferriteH = bodyH * 0.82;
  const topYoke = new THREE.Mesh(
    new THREE.BoxGeometry(coreThick, bodyH * 0.14, coreDepth),
    ferriteMat
  );
  topYoke.position.set(0, yBase + bodyH - bodyH * 0.07, 0);
  topYoke.castShadow = true;
  group.add(topYoke);
  const botYoke = new THREE.Mesh(
    new THREE.BoxGeometry(coreThick, bodyH * 0.12, coreDepth),
    ferriteMat
  );
  botYoke.position.set(0, yBase + bodyH * 0.08, 0);
  group.add(botYoke);
  [-1, 1].forEach(zSign => {
    const leg = new THREE.Mesh(
      new THREE.BoxGeometry(coreThick, ferriteH, bodyD * 0.14),
      ferriteMat
    );
    leg.position.set(0, ferriteY, zSign * (coreDepth / 2 - bodyD * 0.07));
    leg.castShadow = true;
    group.add(leg);
  });

  // Outer yellow Mylar insulating tape band wrapped vertically around the ferrite core yoke
  const tapeThick = 0.25 * s;
  const tapeTop = new THREE.Mesh(
    new THREE.BoxGeometry(coreThick + tapeThick, tapeThick * 1.4, coreDepth + tapeThick * 2),
    mylarMat
  );
  tapeTop.position.set(0, yBase + bodyH + tapeThick * 0.4, 0);
  group.add(tapeTop);
  [-1, 1].forEach(zSign => {
    const tapeSide = new THREE.Mesh(
      new THREE.BoxGeometry(coreThick + tapeThick, ferriteH + bodyH * 0.12, tapeThick * 1.4),
      mylarMat
    );
    tapeSide.position.set(0, yBase + bodyH * 0.52, zSign * (coreDepth / 2 + tapeThick * 0.6));
    group.add(tapeSide);
  });

  // Vertical tinned steel THT pins descending cleanly into PCB through-holes
  pads.forEach(p => {
    const pinR = Math.max(0.02, Math.min(p.width, p.height) * s * 0.21);
    const pinLen = 3.2 * s;
    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(pinR, pinR * 0.9, pinLen, 10),
      leadMat
    );
    pin.position.set(p.x * s, padDepth + baseH * 0.4 - pinLen / 2, p.y * s);
    group.add(pin);
  });
}

/**
 * Shared studio 3D assembly: Vertical UU / UF Common-Mode Choke (dual copper coils + black split bobbin + steel clip)
 */
export function buildUuCommonModeChokeAssembly(
  group: THREE.Group,
  D: number,
  E: number,
  H: number,
  s: number,
  padDepth: number,
  pads: Array<{ x: number; y: number; width: number; height: number }>,
  leadMat: THREE.Material
): void {
  const ferriteMat = new THREE.MeshStandardMaterial({
    color: 0x20242c,
    roughness: 0.48,
    metalness: 0.22,
  });
  const bobbinMat = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    roughness: 0.44,
    metalness: 0.08,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xd97338,
    metalness: 0.8,
    roughness: 0.26,
  });
  const clipMat = new THREE.MeshStandardMaterial({
    color: 0xd6dbe2,
    metalness: 0.92,
    roughness: 0.24,
  });

  const bodyW = D * s;
  const bodyD = E * s;
  const bodyH = H * s;
  const yBase = padDepth + 0.02 * s;
  const legH = bodyH * 0.16;
  const coilCenterY = yBase + legH + bodyH * 0.36;
  const coilR = Math.min(bodyD * 0.34, bodyH * 0.28);
  const coilW = bodyW * 0.25;

  // Split black phenolic bobbin: center dividing wall + outer side cheeks + base deck
  const basePlate = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW * 0.92, legH * 0.72, bodyD * 0.88),
    bobbinMat
  );
  basePlate.position.set(0, yBase + legH * 0.56, 0);
  basePlate.castShadow = true;
  group.add(basePlate);

  [-bodyW * 0.36, 0, bodyW * 0.36].forEach((fx, idx) => {
    const fw = idx === 1 ? bodyW * 0.07 : bodyW * 0.09;
    const flange = new THREE.Mesh(
      new THREE.CylinderGeometry(coilR * 1.18, coilR * 1.18, fw, 20),
      bobbinMat
    );
    flange.rotation.z = Math.PI / 2;
    flange.position.set(fx, coilCenterY, 0);
    flange.castShadow = true;
    group.add(flange);
  });

  // Two clearly separated enameled copper wire coils (left & right bobbin bays)
  [-bodyW * 0.18, bodyW * 0.18].forEach(cx => {
    const coil = new THREE.Mesh(
      new THREE.CylinderGeometry(coilR, coilR, coilW, 24),
      copperMat
    );
    coil.rotation.z = Math.PI / 2;
    coil.position.set(cx, coilCenterY, 0);
    coil.castShadow = true;
    group.add(coil);
    // Subtle ribbed winding rings for authentic coiled copper texture
    for (let r = -2; r <= 2; r++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(coilR * 1.01, Math.max(0.015, coilR * 0.065), 8, 22),
        copperMat
      );
      ring.rotation.y = Math.PI / 2;
      ring.position.set(cx + r * (coilW / 5.5), coilCenterY, 0);
      group.add(ring);
    }
  });

  // Ferrite UU core: two vertical side legs + top crossbar yoke
  const coreThickX = bodyW * 0.22;
  const coreThickZ = bodyD * 0.22;
  const coreTopY = yBase + bodyH * 0.92;
  const coreH = bodyH * 0.78;
  [-bodyW * 0.41, bodyW * 0.41].forEach(lx => {
    const leg = new THREE.Mesh(
      new THREE.BoxGeometry(coreThickX * 0.72, coreH, coreThickZ * 1.1),
      ferriteMat
    );
    leg.position.set(lx, yBase + legH + coreH * 0.44, 0);
    leg.castShadow = true;
    group.add(leg);
  });
  const topYoke = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW * 0.96, bodyH * 0.16, coreThickZ * 1.15),
    ferriteMat
  );
  topYoke.position.set(0, coreTopY - bodyH * 0.04, 0);
  topYoke.castShadow = true;
  group.add(topYoke);

  // Brushed stainless steel top retention spring clip wrapping across the top yoke + center detent tab
  const clipT = Math.max(0.03, 0.28 * s);
  const clipTop = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW * 1.01, clipT, coreThickZ * 1.24),
    clipMat
  );
  clipTop.position.set(0, coreTopY + bodyH * 0.045, 0);
  clipTop.castShadow = true;
  group.add(clipTop);
  [-1, 1].forEach(sign => {
    const clipSide = new THREE.Mesh(
      new THREE.BoxGeometry(clipT, bodyH * 0.34, coreThickZ * 1.2),
      clipMat
    );
    clipSide.position.set(sign * (bodyW * 0.505), coreTopY - bodyH * 0.12, 0);
    group.add(clipSide);
  });
  const clipTab = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW * 0.14, bodyH * 0.08, clipT * 1.4),
    clipMat
  );
  clipTab.position.set(0, coreTopY + bodyH * 0.01, coreThickZ * 0.65);
  group.add(clipTab);

  // 4 vertical tinned THT pins descending cleanly through the PCB
  pads.forEach(p => {
    const pinR = Math.max(0.02, Math.min(p.width, p.height) * s * 0.2);
    const pinLen = 3.2 * s;
    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(pinR, pinR * 0.9, pinLen, 10),
      leadMat
    );
    pin.position.set(p.x * s, padDepth + legH * 0.35 - pinLen / 2, p.y * s);
    group.add(pin);
  });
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
  const isPassiveSeries =
    pkgUpper.startsWith('RES-') ||
    pkgUpper.startsWith('CAP-') ||
    pkgUpper.startsWith('IND-') ||
    fam === 'RES' ||
    fam === 'CAP' ||
    fam === 'IND';
  const libPassiveSpec = isPassiveSeries ? findPackageInLibrary(pkgUpper) : undefined;
  const dims = libPassiveSpec?.dimensions || component.packageSpec?.dimensions || findPackageInLibrary(pkgUpper)?.dimensions;

  const isSil =
    !isModuleShielded &&
    (fam === 'SIL' || pkgUpper.startsWith('SIL') || pkgUpper.includes('HDR-1X') || pkgUpper.includes('PINHEAD-1X'));
  const isDisp188 =
    !isModuleShielded &&
    (fam === 'DISP188' || pkgUpper.startsWith('DISP-1028') || pkgUpper.includes('1028A'));
  const isDisp7 =
    !isModuleShielded &&
    !isDisp188 &&
    (fam === 'DISP7' || pkgUpper.startsWith('DISP-7SEG') || /^(?:36|40|56|66)[1-6]1[AB]S/.test(pkgUpper));
  const isCapAlu =
    !isModuleShielded &&
    (fam === 'CAP_ALU' || pkgUpper.startsWith('CAP-ALU') || pkgUpper.includes('SMD-ELEC'));
  const isCapCbb21 =
    !isModuleShielded &&
    (fam === 'CAP_CBB21' || pkgUpper.startsWith('CBB21') || pkgUpper.startsWith('CBB22'));
  const isCapPol =
    !isModuleShielded &&
    !isCapAlu &&
    !isCapCbb21 &&
    (fam === 'CAP_POL' || /CAP-ELEC|CAP_ELEC|CAP-POL|ELECTROLYTIC/.test(pkgUpper));
  const isCapDisk =
    !isModuleShielded &&
    !isCapAlu &&
    !isCapCbb21 &&
    (fam === 'CAP_DISK' || /CAP-DISK|CAP_DISK|DISK-CAP/.test(pkgUpper));
  const isMov =
    !isModuleShielded &&
    (fam === 'MOV' || pkgUpper.startsWith('MOV-'));
  const isPot =
    !isModuleShielded &&
    (fam === 'POT' || pkgUpper.startsWith('POT-') || /RM065|RM063|3296|3362|WH148/.test(pkgUpper));
  const isUsb =
    !isModuleShielded &&
    (fam === 'USB' || pkgUpper.startsWith('USB-'));
  const isXfmrEe =
    !isModuleShielded &&
    (fam === 'XFMR_EE' || /^EE(13|16|19|25|30|40)(-|$)/.test(pkgUpper));
  const isCmcUu =
    !isModuleShielded &&
    (fam === 'CMC_UU' || /^(UU|UF)(9\.8|10\.5|16|21)(-|$)/.test(pkgUpper));
  const isIndDrumSmd =
    !isModuleShielded &&
    (fam === 'IND_DRUM_SMD' || (pkgUpper.startsWith('IND-CD') && !pkgUpper.startsWith('IND-CDR')));
  const isIndCdrSmd =
    !isModuleShielded &&
    (fam === 'IND_CDR_SMD' || pkgUpper.startsWith('IND-CDR'));
  const isIndDrumTht =
    !isModuleShielded &&
    (fam === 'IND_DRUM_THT' || pkgUpper.startsWith('IND-PK') || pkgUpper.startsWith('IND-DRUM-THT'));
  const isToroid =
    !isModuleShielded &&
    (fam === 'IND_TOROID' || pkgUpper.startsWith('TOROID-'));
  const isTblock =
    !isModuleShielded &&
    (fam === 'TBLOCK' || pkgUpper.startsWith('TBLOCK') || pkgUpper.startsWith('KF301') || pkgUpper.startsWith('TB-'));
  const isIndMolded =
    !isModuleShielded &&
    (fam === 'IND_MOLDED' || pkgUpper.startsWith('IND-MOLDED') || pkgUpper.startsWith('IHLP'));
  const isInd =
    !isModuleShielded &&
    !isIndMolded &&
    !isIndDrumSmd &&
    !isIndCdrSmd &&
    !isIndDrumTht &&
    (fam === 'IND' || pkgUpper.startsWith('IND') || pkgUpper.includes('INDUCTOR'));
  const isDiodeAxial =
    !isModuleShielded &&
    (fam === 'DIODE_AXIAL' || pkgUpper === 'DO-41' || pkgUpper === 'DO-41-ZENER' || pkgUpper === 'DO-15' || pkgUpper.startsWith('DO-201') || pkgUpper === 'R-6' || pkgUpper === 'P600');
  const isDiode =
    !isModuleShielded &&
    !isDiodeAxial &&
    (fam === 'DIODE' || /SOD-?123|SOD-?323|^SMA$|^SMB$|^SMC$|DO-214/.test(pkgUpper));
  const isLedTht =
    !isModuleShielded &&
    (fam === 'LED_THT' || pkgUpper.includes('LED-3MM') || pkgUpper.includes('LED-5MM') || pkgUpper.includes('LED_3MM') || pkgUpper.includes('LED_5MM'));
  const isLed =
    !isModuleShielded &&
    !isLedTht &&
    (fam === 'LED' || /^LED[-_]/.test(pkgUpper));
  const isCapTant =
    !isModuleShielded &&
    !isCapAlu &&
    (fam === 'CAP_TANT' || pkgUpper.startsWith('TANT-') || pkgUpper.startsWith('TANT_'));
  const isPogo =
    !isModuleShielded &&
    (fam === 'POGO' || pkgUpper.startsWith('POGO'));
  const isFemHdr =
    !isModuleShielded &&
    (fam === 'FEM_HDR' || pkgUpper.startsWith('FEM-HDR') || pkgUpper.startsWith('FEM_HDR'));
  const isCap =
    !isModuleShielded &&
    !isCapAlu &&
    !isCapCbb21 &&
    !isCapPol &&
    !isCapDisk &&
    !isCapTant &&
    (fam === 'CAP' || pkgUpper.startsWith('CAP') || /^C_?(0201|0402|0603|0805|1206|1210|1508|1812|2010|2512)/i.test(pkgUpper));
  const isResAxial =
    !isModuleShielded &&
    (fam === 'RES_AXIAL' || pkgUpper.startsWith('RES-AXIAL'));
  const isRes =
    !isModuleShielded &&
    !isResAxial &&
    (fam === 'RES' || pkgUpper.startsWith('RES') || /^R_?(01005|0201|0402|0603|0805|1206|1210|1508|1812|2010|2512)/i.test(pkgUpper));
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
    (fam === 'XTAL' ||
      pkgUpper.includes('XTAL') ||
      pkgUpper.includes('CRYSTAL') ||
      /HC-?49|CYL|1612|2016|2520|3215|3225|5032|7050/.test(pkgUpper));
  const isTact =
    !isModuleShielded &&
    (fam === 'TACT' || pkgUpper.startsWith('TACT') || pkgUpper.startsWith('DTS') || pkgUpper.startsWith('ITS-'));
  const isSot = !isModuleShielded && (pkgUpper.includes('SOT') || fam === 'SOT');
  const isSoic = !isModuleShielded && !pkgUpper.includes('DFN') && (fam === 'SOIC' || (pkgUpper.includes('SOIC') && !pkgUpper.includes('TSSOP') && !pkgUpper.includes('SSOP')));
  const isSop =
    !isModuleShielded &&
    (fam === 'SOP' ||
      (pkgUpper.includes('SOP') &&
        !pkgUpper.includes('TSSOP') &&
        !pkgUpper.includes('SSOP') &&
        !pkgUpper.includes('MSOP')));
  const isQfn = !isModuleShielded && (pkgUpper.includes('QFN') || pkgUpper.includes('MLF') || pkgUpper.includes('DFN') || fam === 'QFN' || fam === 'MLF');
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

  const addRoundedPad = (
    px: number,
    pz: number,
    pw: number,
    ph: number,
    isChamfer: boolean,
    cr?: number,
    isOctagonChamfer = false
  ) => {
    const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, isChamfer, undefined, isOctagonChamfer);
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
      hideMarking?: boolean;
    }
  ) => {
    const topMat = opts.hideMarking
      ? epoxySideMat
      : new THREE.MeshStandardMaterial({
          map: registerTex(
            createMarkingTexture(component.name, pkg, {
              bg: '#1e232b',
              fg: '#f8fafc',
              accent: '#cbd5e1',
              showPin1Dot: true,
              showUNotch: opts.showUNotch,
              orientLengthwise: opts.orientLengthwise,
            })
          ),
          roughness: 0.48,
          metalness: 0.16,
        });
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

  const makeCurvedDecalGeo = (w: number, h: number, rx: number, ry: number, halfT: number, zOff: number) => {
    const g = new THREE.PlaneGeometry(w, h, 16, 12);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const nx = vx / Math.max(0.001, rx);
      const ny = vy / Math.max(0.001, ry);
      const inside = Math.max(0.0, 1.0 - nx * nx - ny * ny);
      pos.setZ(i, halfT * Math.sqrt(inside) + zOff);
    }
    g.computeVertexNormals();
    return g;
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
    const thick = Math.max(0.02, 0.24 * s * leadThickScale);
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
    const H = dims?.H ?? E;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(0.18 * s, H * s);
    addSilkStyleA(bodyW, bodyD);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });
    const capFrac = 0.24;
    const coreW = bodyW * (1 - 2 * capFrac);
    const capW = bodyW * capFrac;
    const capMat = new THREE.MeshStandardMaterial({ color: 0xa66b38, roughness: 0.45, metalness: 0.08 });
    const core = new THREE.Mesh(new THREE.BoxGeometry(coreW, bodyH, bodyD), capMat);
    core.position.y = padDepth + bodyH / 2;
    core.castShadow = true;
    partOutGroup.add(core);
    [-1, 1].forEach(sign => {
      const term = new THREE.Mesh(
        new THREE.BoxGeometry(capW, bodyH + 0.02 * s, bodyD + 0.02 * s),
        leadMat
      );
      term.position.set(sign * (coreW / 2 + capW / 2), padDepth + bodyH / 2, 0);
      term.castShadow = true;
      partOutGroup.add(term);
    });
    return;
  }

  if (isRes) {
    // SMD Resistor: rectangular white/light-gray alumina substrate + thin top black resistive layer + silver end caps
    const D = dims?.D ?? 2.0;
    const E = dims?.E ?? 1.25;
    const H = dims?.H ?? 0.55;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(0.24 * s, H * s);
    addSilkStyleA(bodyW, bodyD);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });
    const termFrac = 0.21;
    const coreW = bodyW * (1 - 2 * termFrac);
    const termW = bodyW * termFrac;
    const topLayerH = Math.max(0.05 * s, bodyH * 0.22);
    const ceramicH = Math.max(0.08 * s, bodyH - topLayerH);

    const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.05 });
    const core = new THREE.Mesh(new THREE.BoxGeometry(coreW, ceramicH, bodyD), ceramicMat);
    core.position.y = padDepth + ceramicH / 2;
    core.castShadow = true;
    partOutGroup.add(core);

    const blackLayerMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.62, metalness: 0.08 });
    const topLayer = new THREE.Mesh(new THREE.BoxGeometry(coreW, topLayerH, bodyD), blackLayerMat);
    topLayer.position.y = padDepth + ceramicH + topLayerH / 2;
    topLayer.castShadow = true;
    partOutGroup.add(topLayer);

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
        new THREE.BoxGeometry(termW, bodyH + 0.02 * s, bodyD + 0.02 * s),
        leadMat
      );
      term.position.set(sign * (coreW / 2 + termW / 2), padDepth + bodyH / 2, 0);
      term.castShadow = true;
      partOutGroup.add(term);
    });
    return;
  }

  if (isInd) {
    // SMD Chip Inductor: rectangular deep-blue whole center body (NO white core, NO numbers) + silver end caps
    const D = dims?.D ?? 1.6;
    const E = dims?.E ?? 0.8;
    const H = dims?.H ?? 0.8;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(0.32 * s, H * s);
    addSilkStyleC(bodyW, bodyD);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });
    const capFrac = 0.22;
    const coreW = bodyW * (1 - 2 * capFrac);
    const capW = bodyW * capFrac;
    const deepBlueMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.38, metalness: 0.1 });
    const core = new THREE.Mesh(new THREE.BoxGeometry(coreW, bodyH, bodyD), deepBlueMat);
    core.position.y = padDepth + bodyH / 2;
    core.castShadow = true;
    partOutGroup.add(core);
    [-1, 1].forEach(sign => {
      const term = new THREE.Mesh(
        new THREE.BoxGeometry(capW, bodyH + 0.02 * s, bodyD + 0.02 * s),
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
    const domeColor = lowerName.includes('white')
      ? 0xf8fafc
      : lowerName.includes('green')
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
    // THT Ceramic Disk Capacitor: glossy terracotta lenticular pill + dipped epoxy leg skirts + transparent-bg code ("104")
    const D = dims?.D ?? 5.5;
    const E = dims?.E ?? 2.0;
    const discR = Math.max(1.55 * s, (D * s) / 2);
    const discT = Math.max(0.75 * s, Math.min(2.6 * s, E * s * 0.95));
    const standY = 1.65 * s;

    // Style G oval capsule outline + parallel-plate capacitor lines
    const sortedPads = [...pads].sort((a, b) => a.x - b.x);
    const leftEdge = sortedPads[0] ? (sortedPads[0].x + sortedPads[0].width / 2) * s : -discR * 0.5;
    const rightEdge = sortedPads[1] ? (sortedPads[1].x - sortedPads[1].width / 2) * s : discR * 0.5;
    const plateOff = Math.max(0.18 * s, Math.min(0.45 * s, (rightEdge - leftEdge) * 0.16));
    const plateHalfZ = Math.max(0.45 * s, discT * 0.62);
    const rx = Math.max(discR + 0.2 * s, (sortedPads[1] ? Math.abs(sortedPads[1].x) * s : discR) + 0.85 * s);
    const rz = Math.max(discT * 0.72, 0.78 * s);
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

    const diskColor = 0xd96226;
    const diskMat = new THREE.MeshStandardMaterial({ color: diskColor, roughness: 0.24, metalness: 0.04 });
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    const diskCenterY = standY + discR;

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

      const leadH = standY + discR * 0.35 + boardThicknessWorld + 0.55 * s;
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * s, 0.24 * s, leadH, 12), leadMat);
      wire.position.set(px, standY + discR * 0.35 - leadH / 2, pz);
      wire.castShadow = true;
      partOutGroup.add(wire);

      // Tight controlled epoxy collar flush with disc bottom (no overflow onto legs)
      const skirtH = Math.max(0.32 * s, discR * 0.22);
      const skirt = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.max(0.34 * s, discT * 0.28), 0.26 * s, skirtH, 14),
        diskMat
      );
      skirt.position.set(px, standY + discR * 0.14, pz);
      skirt.scale.set(1.05, 1, 0.85);
      skirt.castShadow = true;
      partOutGroup.add(skirt);
    });

    // Smooth glossy terracotta lenticular/oblate pill disk (no sharp cylinder seam)
    const pillGeo = new THREE.SphereGeometry(discR, 36, 24);
    const pill = new THREE.Mesh(pillGeo, diskMat);
    pill.scale.set(1, 0.96, Math.max(0.26, discT / (discR * 2)));
    pill.position.y = diskCenterY;
    pill.castShadow = true;
    partOutGroup.add(pill);

    // Curved marking decal following the oblate disc surface
    const codeMatch = component.name.match(/(\d{3})/);
    const labelTex = registerTex(createDiskCapLabelTexture(codeMatch ? codeMatch[1] : '104'));
    const labelMat = new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, depthWrite: false });
    const labelSize = discR * 1.12;
    const curvedCapGeo = makeCurvedDecalGeo(labelSize, labelSize, discR, discR * 0.96, discT * 0.5, 0.025 * s);
    [-1, 1].forEach(sign => {
      const decal = new THREE.Mesh(curvedCapGeo, labelMat);
      decal.position.set(0, diskCenterY, 0);
      if (sign < 0) decal.rotation.y = Math.PI;
      partOutGroup.add(decal);
    });
    return;
  }

  if (isMov) {
    // Blue Metal Oxide Varistor (MOV-05D .. MOV-20D) — glossy dipped royal blue disc + lead skirts + markings
    const D = dims?.D ?? 14.0;
    const E = dims?.E ?? 4.8;
    const discR = Math.max(2.0 * s, (D * s) / 2);
    const discT = Math.max(1.2 * s, E * s * 0.95);
    const standY = 1.8 * s;
    const diskCenterY = standY + discR;

    const movMat = new THREE.MeshStandardMaterial({ color: 0x1d70d8, roughness: 0.22, metalness: 0.05 });
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(discR * 2, discT * 1.15, 0.2 * s);

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.04, pad.width * s);
      const ph = Math.max(0.04, pad.height * s);
      const drillR = Math.max(0.024, Math.min(pw, ph) * 0.36);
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

      const leadH = standY + discR * 0.35 + boardThicknessWorld + 0.65 * s;
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * s, 0.32 * s, leadH, 12), leadMat);
      wire.position.set(px, standY + discR * 0.35 - leadH / 2, pz);
      wire.castShadow = true;
      partOutGroup.add(wire);

      const skirtH = Math.max(0.45 * s, discR * 0.28);
      const skirt = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.max(0.44 * s, discT * 0.32), 0.34 * s, skirtH, 14),
        movMat
      );
      skirt.position.set(px, standY + discR * 0.16, pz);
      skirt.scale.set(1.06, 1, 0.86);
      skirt.castShadow = true;
      partOutGroup.add(skirt);
    });

    const pill = new THREE.Mesh(new THREE.SphereGeometry(discR, 36, 24), movMat);
    pill.scale.set(1, 0.96, Math.max(0.3, discT / (discR * 2)));
    pill.position.y = diskCenterY;
    pill.castShadow = true;
    partOutGroup.add(pill);

    const sizeMatch = pkgUpper.match(/MOV-(\d+D)/) || component.name.match(/(\d+D)/i);
    const rateMatch = component.name.match(/(\d{3}[JKM])/i);
    const labelTex = registerTex(createMovLabelTexture(sizeMatch ? sizeMatch[1].toUpperCase() : '10D', rateMatch ? rateMatch[1].toUpperCase() : '471K'));
    const labelMat = new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, depthWrite: false });
    const labelSize = discR * 1.44;
    const curvedMovGeo = makeCurvedDecalGeo(labelSize, labelSize, discR, discR * 0.96, discT * 0.5, 0.03 * s);
    [-1, 1].forEach(sign => {
      const decal = new THREE.Mesh(curvedMovGeo, labelMat);
      decal.position.set(0, diskCenterY, 0);
      if (sign < 0) decal.rotation.y = Math.PI;
      partOutGroup.add(decal);
    });
    return;
  }

  if (isToroid) {
    // Vertical Mix-26 Iron Powder Core Toroid Power Inductor (yellow outer/top, white inner/side, shiny copper windings)
    const D = dims?.D ?? 17.5;
    const E = dims?.E ?? 6.2;
    const outerR = Math.max(3.0 * s, (D * s) / 2);
    const tubeR = Math.max(1.2 * s, E * s * 0.42);
    const majorR = Math.max(tubeR * 1.35, outerR - tubeR);
    const centerY = outerR + 0.35 * s;
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });

    // Silkscreen rectangle showing standing toroid footprint
    const rx = outerR * 1.04;
    const rz = (tubeR * 2.2) / 2;
    const th = Math.max(0.014, 0.16 * s);
    addSilkSeg(-rx, -rz, rx, -rz, th);
    addSilkSeg(rx, -rz, rx, rz, th);
    addSilkSeg(rx, rz, -rx, rz, th);
    addSilkSeg(-rx, rz, -rx, -rz, th);

    // Dual-tone Mix-26 core: bright yellow outer band + matte off-white face sides
    const coreYellowMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.48, metalness: 0.06 });
    const coreWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f2e6, roughness: 0.52, metalness: 0.04 });
    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(majorR, tubeR * 0.96, 18, 40), coreYellowMat);
    coreRing.position.set(0, centerY, 0);
    coreRing.castShadow = true;
    partOutGroup.add(coreRing);

    const innerBand = new THREE.Mesh(new THREE.CylinderGeometry(majorR - tubeR * 0.88, majorR - tubeR * 0.88, tubeR * 1.38, 36, 1, true), coreWhiteMat);
    innerBand.rotation.x = Math.PI / 2;
    innerBand.position.set(0, centerY, 0);
    partOutGroup.add(innerBand);

    [-1, 1].forEach(zSign => {
      const sideFace = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.2 * s, majorR - tubeR * 0.85), majorR + tubeR * 0.65, 36), coreWhiteMat);
      sideFace.position.set(0, centerY, zSign * tubeR * 0.82);
      if (zSign < 0) sideFace.rotation.y = Math.PI;
      partOutGroup.add(sideFace);
    });

    // Tightly wound shiny enameled copper wire helical turns (with slight exposed glimpses of yellow/white core)
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xc97336, roughness: 0.22, metalness: 0.88 });
    const turns = Math.max(18, Math.min(34, Math.round(D * 1.45)));
    const wireR = Math.max(0.18 * s, (Math.PI * 2 * (majorR - tubeR * 0.6) / turns) * 0.36);
    const wrapR = tubeR * 1.06;
    const pts: THREE.Vector3[] = [];
    const segs = turns * 10;
    const startAngle = -Math.PI * 0.42;
    const sweepAngle = Math.PI * 1.84;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const theta = startAngle + t * sweepAngle;
      const phi = t * turns * Math.PI * 2;
      const rLocal = majorR + Math.cos(phi) * wrapR;
      const zLocal = Math.sin(phi) * wrapR;
      pts.push(new THREE.Vector3(Math.cos(theta) * rLocal, centerY + Math.sin(theta) * rLocal, zLocal));
    }
    const coilGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), segs, wireR, 6, false);
    const coilMesh = new THREE.Mesh(coilGeo, copperMat);
    coilMesh.castShadow = true;
    partOutGroup.add(coilMesh);

    // Thick tinned copper THT leads exiting cleanly downward into PCB holes
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.05, pad.width * s);
      const ph = Math.max(0.05, pad.height * s);
      const drillR = Math.max(0.025, Math.min(pw, ph) * 0.32);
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

      const leadH = centerY - majorR * 0.45 + boardThicknessWorld + 0.75 * s;
      const lead = new THREE.Mesh(new THREE.CylinderGeometry(wireR * 1.15, wireR * 1.15, leadH, 10), leadMat);
      lead.position.set(px, centerY - majorR * 0.45 - leadH / 2, pz);
      lead.castShadow = true;
      partOutGroup.add(lead);
    });
    return;
  }

  if (isUsb) {
    const D = dims?.D ?? 14.0;
    const E = dims?.E ?? 14.5;
    const H = dims?.H ?? 6.6;
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(D * s, E * s, 0.16 * s);
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      if (pad.type === 'tht') {
        const drillR = Math.max(0.018, Math.min(pw, ph) * 0.26);
        const tGeo = createRoundedCopperPadGeometry(pw, ph, padDepth, Math.min(pw, ph) * 0.45, false, { kind: 'round', radius: drillR });
        const pm = new THREE.Mesh(tGeo, goldPadMat);
        pm.position.set(px, 0, pz);
        targetGroup.add(pm);
        const bm = new THREE.Mesh(tGeo, goldPadMat);
        bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
        targetGroup.add(bm);
        const hwMesh = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
        hwMesh.position.set(px, -boardThicknessWorld / 2, pz);
        targetGroup.add(hwMesh);
      } else {
        addRoundedPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      }
    });
    buildUsbConnectorAssembly(partOutGroup, pkgUpper, D, E, H, s, padDepth, pads, leadMat, goldPadMat);
    return;
  }

  if (isXfmrEe) {
    const D = dims?.D ?? 19.5;
    const E = dims?.E ?? 16.0;
    const H = dims?.H ?? 19.5;
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(D * s, E * s, 0.16 * s);
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.04, pad.width * s);
      const ph = Math.max(0.04, pad.height * s);
      const drillR = Math.max(0.02, Math.min(pw, ph) * 0.28);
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
    });
    buildVerticalEeTransformerAssembly(partOutGroup, D, E, H, s, padDepth, pads, leadMat);
    return;
  }

  if (isCmcUu) {
    const D = dims?.D ?? 16.0;
    const E = dims?.E ?? 13.5;
    const H = dims?.H ?? 18.0;
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(D * s, E * s, 0.16 * s);
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.04, pad.width * s);
      const ph = Math.max(0.04, pad.height * s);
      const drillR = Math.max(0.02, Math.min(pw, ph) * 0.28);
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
    });
    buildUuCommonModeChokeAssembly(partOutGroup, D, E, H, s, padDepth, pads, leadMat);
    return;
  }

  if (isPot) {
    // Variable Resistors / Trimmers / Rheostats: RM065/RM063 preset, Bourns 3296W/X/Y, 3362P, WH148
    const D = dims?.D ?? 9.53;
    const E = dims?.E ?? 4.83;
    const H = dims?.H ?? 10.0;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = H * s;
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(bodyW, bodyD, 0.16 * s);

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.04, pad.width * s);
      const ph = Math.max(0.04, pad.height * s);
      const drillR = Math.max(0.02, Math.min(pw, ph) * 0.28);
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

      const pinH = 2.8 * s + boardThicknessWorld + 0.55 * s;
      const pinMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * s, 0.24 * s, pinH, 10), leadMat);
      pinMesh.position.set(px, 1.8 * s - pinH / 2, pz);
      partOutGroup.add(pinMesh);
    });

    if (pkgUpper.includes('RM065') || pkgUpper.includes('RM063')) {
      // Open-frame phenolic preset trimmer with stamped metal wiper disc (matches "Preset" image)
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x9c7b56, roughness: 0.72, metalness: 0.06 });
      const metalMat = new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.3, metalness: 0.85 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW, 1.4 * s, bodyD), baseMat);
      base.position.y = 1.1 * s;
      base.castShadow = true;
      partOutGroup.add(base);
      const track = new THREE.Mesh(new THREE.CylinderGeometry(bodyW * 0.44, bodyW * 0.44, 0.9 * s, 24), new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.75 }));
      track.position.set(0, 2.0 * s, -bodyD * 0.06);
      partOutGroup.add(track);
      const wiper = new THREE.Mesh(new THREE.CylinderGeometry(bodyW * 0.36, bodyW * 0.36, 0.65 * s, 24), metalMat);
      wiper.position.set(0, 2.65 * s, -bodyD * 0.06);
      partOutGroup.add(wiper);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.42, 0.2 * s, 0.5 * s), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 }));
      slot.position.set(0, 3.05 * s, -bodyD * 0.06);
      partOutGroup.add(slot);
    } else if (pkgUpper.includes('WH148')) {
      // Rotary potentiometer / rheostat cylinder + brass bushing + knurled shaft; wafer aligned over green-side pins (z = 5.0mm)
      const canMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.84 });
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.55, metalness: 0.08 });
      const canR = Math.max(4.5 * s, bodyW * 0.46);
      const can = new THREE.Mesh(new THREE.CylinderGeometry(canR, canR, 7.2 * s, 28), canMat);
      can.position.y = 4.6 * s;
      can.castShadow = true;
      partOutGroup.add(can);
      const wafer = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.92, 2.2 * s, bodyD * 0.44), baseMat);
      wafer.position.set(0, 1.8 * s, 5.0 * s);
      partOutGroup.add(wafer);
      const bush = new THREE.Mesh(new THREE.CylinderGeometry(3.2 * s, 3.2 * s, 5.2 * s, 20), new THREE.MeshStandardMaterial({ color: 0xd4a64a, roughness: 0.26, metalness: 0.86 }));
      bush.position.y = 10.6 * s;
      partOutGroup.add(bush);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.6 * s, 2.6 * s, 11.5 * s, 20), canMat);
      shaft.position.y = 17.5 * s;
      shaft.castShadow = true;
      partOutGroup.add(shaft);
    } else {
      // Bourns 3296W/X/Y & 3362P blue cermet trimmer with brass adjustment screw (matches "Cermet" image)
      const blueMat = new THREE.MeshStandardMaterial({ color: 0x2b6cb0, roughness: 0.36, metalness: 0.06 });
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9b343, roughness: 0.25, metalness: 0.9 });
      const modelCode = pkgUpper.includes('3362') ? '3362' : '3296';
      const valMatch = component.name.match(/(\d+(?:\.\d+)?)\s*(k|M|Ω)?/i);
      const resLabel = valMatch ? valMatch[0].toUpperCase().slice(0, 5) : '10K';
      const sideTex = registerTex(createTrimmerLabelTexture(modelCode, resLabel));
      const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.36, metalness: 0.06 });
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW, bodyH, bodyD),
        [blueMat, blueMat, blueMat, blueMat, sideMat, blueMat]
      );
      block.position.y = 0.8 * s + bodyH / 2;
      block.castShadow = true;
      partOutGroup.add(block);

      const screwR = Math.max(0.85 * s, Math.min(bodyW, bodyD) * 0.24);
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(screwR, screwR, 1.35 * s, 18), brassMat);
      if (pkgUpper.includes('3296X')) {
        screw.rotation.z = Math.PI / 2;
        screw.position.set(bodyW / 2 + 0.55 * s, 0.8 * s + bodyH * 0.72, 0);
      } else {
        screw.position.set(bodyW * 0.28, 0.8 * s + bodyH + 0.55 * s, 0);
      }
      partOutGroup.add(screw);
      const groove = new THREE.Mesh(new THREE.BoxGeometry(screwR * 1.8, 0.22 * s, 0.26 * s), new THREE.MeshStandardMaterial({ color: 0x33270d, roughness: 0.8 }));
      groove.position.copy(screw.position);
      if (pkgUpper.includes('3296X')) {
        groove.position.x += 0.65 * s;
        groove.rotation.z = Math.PI / 2;
      } else {
        groove.position.y += 0.68 * s;
      }
      partOutGroup.add(groove);
    }
    return;
  }

  if (isCapPol) {
    // THT Polarized Electrolytic Capacitor: LatheGeometry with crimped bottom waist groove + rounded top/bottom edges
    const D = dims?.D ?? 8.0;
    const H = dims?.H ?? 11.5;
    const canR = Math.max(1.85 * s, (D * s) * 0.48);
    const canH = Math.max(4.8 * s, H * s * 0.94);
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

      // Negative (-X) leg slightly shorter than positive (+X) leg
      const isNeg = px < 0;
      const belowLen = isNeg ? 0.55 * s : 0.95 * s;
      const leadH = standY + 0.45 * s + boardThicknessWorld + belowLen;
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.24 * s, canR * 0.065), Math.max(0.24 * s, canR * 0.065), leadH, 12), leadMat);
      wire.position.set(px, standY + 0.45 * s - leadH / 2, pz);
      partOutGroup.add(wire);
    });

    // Extract clean cap & voltage strings (e.g. "2200µF" / "25V")
    const capMatch = component.name.match(/(\d+(?:\.\d+)?)\s*u?F/i);
    const voltMatch = component.name.match(/(\d+(?:\.\d+)?)\s*V/i);
    const capText = capMatch ? `${capMatch[1]}µF` : '2200µF';
    const voltText = voltMatch ? `${voltMatch[1]}V` : '25V';
    const sleeveTex = registerTex(createElectrolyticSleeveTexture(capText, voltText));
    const topTex = registerTex(createElectrolyticTopVentTexture());

    const sleeveMat = new THREE.MeshStandardMaterial({ map: sleeveTex, roughness: 0.34, metalness: 0.14 });
    const aluTopMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.24, metalness: 0.88 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0f141a, roughness: 0.86, metalness: 0.04 });

    // Lathe profile: rounded bottom lip -> narrowed crimped waist groove near bottom -> smooth body -> rounded top shoulder
    const rBot = canR * 0.84;
    const rGroove = canR * 0.90;
    const rTop = canR * 0.84;
    const bRad = Math.min(canR * 0.14, canH * 0.06);
    const tRad = Math.min(canR * 0.16, canH * 0.07);
    const gBot = canH * 0.12;
    const gMid = canH * 0.175;
    const gTop = canH * 0.23;

    const profile: THREE.Vector2[] = [
      new THREE.Vector2(rBot, 0),
      new THREE.Vector2(canR * 0.95, bRad * 0.2),
      new THREE.Vector2(canR, bRad),
      new THREE.Vector2(canR, gBot),
      new THREE.Vector2(rGroove * 1.03, gBot + (gMid - gBot) * 0.45),
      new THREE.Vector2(rGroove, gMid),
      new THREE.Vector2(rGroove * 1.03, gTop - (gTop - gMid) * 0.45),
      new THREE.Vector2(canR, gTop),
      new THREE.Vector2(canR, canH - tRad),
      new THREE.Vector2(canR * 0.96, canH - tRad * 0.25),
      new THREE.Vector2(rTop, canH),
    ];
    const canGeo = new THREE.LatheGeometry(profile, 40);
    const canMesh = new THREE.Mesh(canGeo, sleeveMat);
    canMesh.position.y = standY;
    canMesh.castShadow = true;
    partOutGroup.add(canMesh);

    // Top brushed silver scored aluminum vent cap inset inside rounded shoulder
    const topCap = new THREE.Mesh(new THREE.CircleGeometry(rTop * 1.01, 36), aluTopMat);
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.y = standY + canH + 0.004 * s;
    partOutGroup.add(topCap);

    // Bottom dark rubber sealing bung
    const botCap = new THREE.Mesh(new THREE.CircleGeometry(rBot * 1.01, 32), rubberMat);
    botCap.rotation.x = Math.PI / 2;
    botCap.position.y = standY - 0.002 * s;
    partOutGroup.add(botCap);
    return;
  }

  if (isCapTant) {
    // Golden-yellow SMT molded polarized tantalum capacitor (A, B, C, D, E, V) — matches 107 16V photo
    const D = dims?.D ?? 7.3;
    const E = dims?.E ?? 4.3;
    const H = dims?.H ?? 2.8;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = H * s;
    addSilkBrackets(bodyW, bodyD, 0.16 * s);
    // Polarity "+" bar on silkscreen near -X (Pad 1 anode)
    const plusX = -(bodyW / 2 + 0.65 * s);
    addSilkSeg(plusX - 0.22 * s, 0, plusX + 0.22 * s, 0, Math.max(0.012, 0.14 * s));
    addSilkSeg(plusX, -0.22 * s, plusX, 0.22 * s, Math.max(0.012, 0.14 * s));

    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });

    const capMatch = component.name.match(/(\d+(?:\.\d+)?)\s*u?F/i);
    const voltMatch = component.name.match(/(\d+(?:\.\d+)?)\s*V/i);
    let code = '107';
    if (capMatch) {
      const uf = parseFloat(capMatch[1]);
      if (uf >= 100) code = `${Math.round(uf / 10)}7`;
      else if (uf >= 10) code = `${Math.round(uf)}6`;
      else code = `${Math.round(uf * 10)}5`;
    }
    const volts = voltMatch ? `${voltMatch[1]}V` : '16V';

    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xe8a81c, roughness: 0.34, metalness: 0.04 });
    const topTex = registerTex(createTantalumTopTexture(code, volts));
    const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.32, metalness: 0.04 });

    // Trapezoidal molded side profile (slightly tapered top & bottom around parting line)
    const hw = bodyW / 2;
    const hh = bodyH;
    const taper = Math.min(bodyW * 0.04, 0.22 * s);
    const midY = hh * 0.45;
    const liftY = padDepth + 0.06 * s;
    const shape = new THREE.Shape();
    shape.moveTo(-hw + taper, 0);
    shape.lineTo(hw - taper, 0);
    shape.lineTo(hw, midY);
    shape.lineTo(hw - taper, hh);
    shape.lineTo(-hw + taper, hh);
    shape.lineTo(-hw, midY);
    shape.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: bodyD,
      bevelEnabled: true,
      bevelThickness: Math.min(0.08 * s, bodyD * 0.04),
      bevelSize: Math.min(0.06 * s, bodyH * 0.03),
      bevelSegments: 2,
    });
    bodyGeo.translate(0, 0, -bodyD / 2);
    const body = new THREE.Mesh(bodyGeo, yellowMat);
    body.position.y = liftY;
    body.castShadow = true;
    partOutGroup.add(body);

    const topW = (hw - taper) * 1.94;
    const topD = bodyD * 0.94;
    const topPlate = new THREE.Mesh(new THREE.PlaneGeometry(topW, topD), topMat);
    topPlate.rotation.x = -Math.PI / 2;
    topPlate.position.y = liftY + hh + Math.min(0.065 * s, bodyH * 0.034);
    partOutGroup.add(topPlate);

    // L-folded tinned end leads on -X and +X resting onto SMD pads
    const termW = Math.max(0.18 * s, bodyW * 0.055);
    const termH = hh * 0.48;
    const termD = Math.min(bodyD * 0.62, (pads[0]?.height ?? E * 0.6) * s * 0.88);
    [-1, 1].forEach(sign => {
      // Vertical end fold
      const vTab = new THREE.Mesh(new THREE.BoxGeometry(termW, termH, termD), leadMat);
      vTab.position.set(sign * (hw - taper * 0.25 + termW * 0.25), liftY + termH / 2 - 0.02 * s, 0);
      partOutGroup.add(vTab);
      // Bottom tucked solder foot
      const hFoot = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.45 * s, bodyW * 0.14), 0.1 * s, termD), leadMat);
      hFoot.position.set(sign * (hw - bodyW * 0.06), padDepth + 0.05 * s, 0);
      partOutGroup.add(hFoot);
    });
    return;
  }

  if (isPogo) {
    // Spring-Loaded Pogo Pin Connector (2.54mm pitch SIL & DIL — matches photo)
    const D = dims?.D ?? 10.16;
    const E = dims?.E ?? 2.54;
    const bodyW = D * s;
    const bodyD = E * s;
    const housingH = 4.6 * s;
    const collarH = 0.72 * s;
    const plungerH = 2.6 * s;
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x1e2128, roughness: 0.56, metalness: 0.08 });
    const goldPinMat = new THREE.MeshStandardMaterial({ color: 0xe5b332, roughness: 0.22, metalness: 0.94 });

    addSilkBrackets(bodyW, bodyD, 0.14 * s);

    // Matte black plastic body housing with slight bevel
    const housing = new THREE.Mesh(new THREE.BoxGeometry(bodyW, housingH, bodyD), housingMat);
    housing.position.y = housingH / 2 + 0.05 * s;
    housing.castShadow = true;
    partOutGroup.add(housing);

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      const drillR = Math.max(0.02, 0.48 * s);
      const cr = pad.shape === 'rect' ? 0.12 * s : pw / 2;
      const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const tm = new THREE.Mesh(geo, goldPadMat);
      tm.position.set(px, 0, pz);
      targetGroup.add(tm);
      const bm = new THREE.Mesh(geo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      barrel.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(barrel);

      // Stepped gold brass collar flange on top
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.88 * s, 0.92 * s, collarH, 18), goldPinMat);
      collar.position.set(px, housingH + collarH / 2 + 0.05 * s, pz);
      partOutGroup.add(collar);
      const step = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * s, 0.68 * s, 0.45 * s, 16), goldPinMat);
      step.position.set(px, housingH + collarH + 0.22 * s, pz);
      partOutGroup.add(step);
      // Cylindrical spring-loaded plunger shaft + hemispherical tip dome
      const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * s, 0.42 * s, plungerH, 16), goldPinMat);
      plunger.position.set(px, housingH + collarH + 0.42 * s + plungerH / 2, pz);
      plunger.castShadow = true;
      partOutGroup.add(plunger);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.42 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), goldPinMat);
      tip.position.set(px, housingH + collarH + 0.42 * s + plungerH, pz);
      partOutGroup.add(tip);
      // Gold THT solder tail going down through PCB
      const tailLen = boardThicknessWorld + 2.4 * s;
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.36 * s, 0.36 * s, tailLen, 12), goldPinMat);
      tail.position.set(px, -tailLen / 2 + 0.2 * s, pz);
      partOutGroup.add(tail);
    });
    return;
  }

  if (isFemHdr) {
    // Enclosed Female Pin Header Socket (2.54mm pitch, 8.5mm tall — SIL & DIL — matches photo)
    const D = dims?.D ?? 10.66;
    const E = dims?.E ?? 2.54;
    const bodyW = D * s;
    const bodyD = E * s;
    const shroudH = 8.5 * s;
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    const shroudMat = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.62, metalness: 0.06 });
    const cavityMat = new THREE.MeshStandardMaterial({ color: 0x07080b, roughness: 0.92, metalness: 0.02 });
    const contactMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.86 });

    addSilkBrackets(bodyW, bodyD, 0.14 * s);

    const shroud = new THREE.Mesh(new THREE.BoxGeometry(bodyW, shroudH, bodyD), shroudMat);
    shroud.position.y = shroudH / 2 + 0.04 * s;
    shroud.castShadow = true;
    partOutGroup.add(shroud);

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      const drillR = Math.max(0.02, 0.5 * s);
      const cr = pad.shape === 'rect' ? 0.12 * s : pw / 2;
      const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const tm = new THREE.Mesh(geo, goldPadMat);
      tm.position.set(px, 0, pz);
      targetGroup.add(tm);
      const bm = new THREE.Mesh(geo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      barrel.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(barrel);

      // Recessed dark square socket hole on top face + tiny metallic tuning-fork contact hints
      const hole = new THREE.Mesh(new THREE.BoxGeometry(1.18 * s, 0.12 * s, 1.18 * s), cavityMat);
      hole.position.set(px, shroudH + 0.01 * s, pz);
      partOutGroup.add(hole);
      [-0.32 * s, 0.32 * s].forEach(off => {
        const clip = new THREE.Mesh(new THREE.BoxGeometry(0.1 * s, 0.08 * s, 0.65 * s), contactMat);
        clip.position.set(px + off, shroudH + 0.055 * s, pz);
        partOutGroup.add(clip);
      });

      // Flat rectangular silver THT solder tail underneath
      const tailLen = boardThicknessWorld + 3.0 * s;
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.64 * s, tailLen, 0.38 * s), leadMat);
      tail.position.set(px, -tailLen / 2 + 0.2 * s, pz);
      partOutGroup.add(tail);
    });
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
        new THREE.BoxGeometry(0.18 * s, bodyH, r * 2 * 0.78),
        [new THREE.MeshStandardMaterial({ map: flatTex, roughness: 0.45 }), dBodyMat, dBodyMat, dBodyMat, dBodyMat, dBodyMat]
      );
      flatBack.position.set(-0.22 * s, standY + bodyH / 2, 0);
      partOutGroup.add(flatBack);
      // Molded front face layer for TO-92
      const frontPlate = new THREE.Mesh(
        new THREE.BoxGeometry(0.18 * s, bodyH * 0.96, r * 1.94 * 0.78),
        new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.44, metalness: 0.12 })
      );
      frontPlate.position.set(-0.12 * s, standY + bodyH / 2, 0);
      partOutGroup.add(frontPlate);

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

    // TO-220 / TO-264 / TO-126 slim standing vertical power package — legs centered on body
    const bodyW = (dims?.D ?? 10.16) * s;
    const bodyD = Math.max(1.2 * s, (dims?.E ?? 3.1) * s * 0.68);
    const bodyH = (pkgUpper.includes('TO-264') ? 14.5 : pkgUpper.includes('TO-126') ? 9.5 : 8.6) * s;
    const tabH = (pkgUpper.includes('TO-264') ? 6.8 : pkgUpper.includes('TO-126') ? 0 : 5.8) * s;
    const standY = 3.2 * s;
    const zBody = pads[0] ? pads[0].y * s : 0;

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
      const tabW = bodyW * 0.96;
      const tabD = Math.max(0.45 * s, bodyD * 0.26);
      const tabShape = new THREE.Shape();
      tabShape.moveTo(-tabW / 2, -tabH / 2);
      tabShape.lineTo(tabW / 2, -tabH / 2);
      tabShape.lineTo(tabW / 2, tabH / 2);
      tabShape.lineTo(-tabW / 2, tabH / 2);
      tabShape.closePath();
      const holePath = new THREE.Path();
      holePath.absarc(0, tabH * 0.04, Math.min(tabW * 0.18, tabH * 0.28), 0, Math.PI * 2, true);
      tabShape.holes.push(holePath);
      const tabGeo = new THREE.ExtrudeGeometry(tabShape, { depth: tabD, bevelEnabled: false, curveSegments: 20 });
      tabGeo.translate(0, 0, -tabD / 2);
      const tab = new THREE.Mesh(tabGeo, leadMat);
      tab.position.set(0, standY + bodyH + tabH / 2, zBody - bodyD * 0.35);
      tab.castShadow = true;
      partOutGroup.add(tab);
    }

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const dropH = standY + 0.15 * s + boardThicknessWorld + 0.7 * s;
      const pinBlade = new THREE.Mesh(new THREE.BoxGeometry(0.95 * s, dropH, 0.85 * s), leadMat);
      pinBlade.position.set(px, standY + 0.15 * s - dropH / 2, pz);
      pinBlade.castShadow = true;
      partOutGroup.add(pinBlade);
      if (Math.abs(pz - zBody) > 0.05) {
        const jog = new THREE.Mesh(new THREE.BoxGeometry(0.95 * s, 0.82 * s, Math.abs(pz - zBody) + 0.56 * s), leadMat);
        jog.position.set(px, standY + 0.12 * s, (pz + zBody) / 2);
        partOutGroup.add(jog);
      }
    });
    return;
  }

  if (isCapAlu) {
    // SMT Aluminum Electrolytic V-Chip Capacitor (matches 220 25V VT photo)
    const D = dims?.D ?? 8.3;
    const H = dims?.H ?? 10.2;
    const baseW = D * s;
    const baseH = Math.max(0.75 * s, Math.min(1.35 * s, D * 0.14 * s));
    const canR = Math.min(baseW * 0.46, (D - 0.3) * 0.5 * s);
    const canH = Math.max(2.0 * s, H * s - baseH);

    addSilkBrackets(baseW, baseW, 0.2 * s);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });

    // Square black plastic pedestal base with two chamfered corners on negative (-X) side
    const hs = baseW / 2;
    const ch = baseW * 0.18;
    const baseShape = new THREE.Shape();
    baseShape.moveTo(-hs + ch, -hs);
    baseShape.lineTo(hs, -hs);
    baseShape.lineTo(hs, hs);
    baseShape.lineTo(-hs + ch, hs);
    baseShape.lineTo(-hs, hs - ch);
    baseShape.lineTo(-hs, -hs + ch);
    baseShape.closePath();
    const baseGeo = new THREE.ExtrudeGeometry(baseShape, { depth: baseH, bevelEnabled: false });
    baseGeo.rotateX(-Math.PI / 2);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.62, metalness: 0.08 });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = padDepth + 0.18 * s;
    baseMesh.castShadow = true;
    partOutGroup.add(baseMesh);

    // Two flat horizontal tinned solder leads protruding from beneath -X and +X base slots
    pads.forEach(pad => {
      const sign = pad.x >= 0 ? 1 : -1;
      const tabLen = Math.max(0.9 * s, Math.abs(pad.x) * s + pad.width * s * 0.22 - baseW * 0.25);
      const tabW = Math.max(0.6 * s, Math.min(pad.height * s * 0.48, baseW * 0.22));
      const tabMesh = new THREE.Mesh(new THREE.BoxGeometry(tabLen, 0.34 * s, tabW), leadMat);
      tabMesh.position.set(sign * (baseW * 0.25 + tabLen / 2), padDepth + 0.17 * s, 0);
      tabMesh.castShadow = true;
      partOutGroup.add(tabMesh);
    });

    // Brushed metallic aluminum cylindrical can + lower crimp collar + stamped top cap
    const aluMat = new THREE.MeshStandardMaterial({ color: 0xd8dfe8, roughness: 0.24, metalness: 0.86 });
    const canBottomY = padDepth + 0.18 * s + baseH * 0.88;
    const canBody = new THREE.Mesh(new THREE.CylinderGeometry(canR, canR, canH * 0.9, 32), aluMat);
    canBody.position.y = canBottomY + canH * 0.45;
    canBody.castShadow = true;
    partOutGroup.add(canBody);

    const crimpRing = new THREE.Mesh(new THREE.TorusGeometry(canR * 1.01, Math.max(0.08 * s, canR * 0.055), 10, 32), aluMat);
    crimpRing.rotation.x = Math.PI / 2;
    crimpRing.position.y = canBottomY + canH * 0.14;
    partOutGroup.add(crimpRing);

    const topRim = new THREE.Mesh(new THREE.CylinderGeometry(canR * 0.92, canR, canH * 0.1, 32), aluMat);
    topRim.position.y = canBottomY + canH * 0.95;
    partOutGroup.add(topRim);

    const topTex = registerTex(createSmdAluCapTopTexture(component.name));
    const topCap = new THREE.Mesh(
      new THREE.CircleGeometry(canR * 0.92, 32),
      new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.34, metalness: 0.62 })
    );
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.y = canBottomY + canH + 0.01 * s;
    partOutGroup.add(topCap);
    return;
  }

  if (isDisp7) {
    // 0.36" / 0.40" / 0.66" 7-Segment Display (1..6 digits)
    const digitMatch = pkgUpper.match(/(\d)D/) || component.name.match(/(?:36|40|56|66)(\d)1/);
    const digits = Math.max(1, Math.min(6, digitMatch ? Number(digitMatch[1]) : 1));
    const D = dims?.D ?? (digits === 1 ? 7.8 : digits * 7.5);
    const E = dims?.E ?? 14.0;
    const H = dims?.H ?? 7.5;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = H * s;
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(bodyW, bodyD, 0.2 * s);

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      const drillR = Math.max(0.02, 0.42 * s);
      const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
      const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const tm = new THREE.Mesh(geo, goldPadMat);
      tm.position.set(px, 0, pz);
      targetGroup.add(tm);
      const bm = new THREE.Mesh(geo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      barrel.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(barrel);
      const pinH = boardThicknessWorld + 3.2 * s;
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * s, 0.28 * s, pinH, 10), leadMat);
      pin.position.set(px, 0.3 * s - pinH / 2, pz);
      partOutGroup.add(pin);
    });

    const whiteSideMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.46, metalness: 0.04 });
    const faceTex = registerTex(createSevenSegmentTexture(digits));
    const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.28, metalness: 0.08 });
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW, bodyH, bodyD),
      [whiteSideMat, whiteSideMat, faceMat, whiteSideMat, whiteSideMat, whiteSideMat]
    );
    housing.position.y = 0.25 * s + bodyH / 2;
    housing.castShadow = true;
    partOutGroup.add(housing);
    return;
  }

  if (isDisp188) {
    // 1028A 188% Power-Bank Display (white housing, black face with pale yellow-green 188/bolt/%)
    const D = dims?.D ?? 12.0;
    const E = dims?.E ?? 8.0;
    const H = dims?.H ?? 4.4;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = H * s;
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(bodyW, bodyD, 0.18 * s);
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      const drillR = Math.max(0.02, 0.35 * s);
      const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
      const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const tm = new THREE.Mesh(geo, goldPadMat);
      tm.position.set(px, 0, pz);
      targetGroup.add(tm);
      const bm = new THREE.Mesh(geo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      barrel.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(barrel);
      const pinH = boardThicknessWorld + 2.8 * s;
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * s, 0.24 * s, pinH, 10), leadMat);
      pin.position.set(px, 0.25 * s - pinH / 2, pz);
      partOutGroup.add(pin);
    });
    const whiteSideMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42, metalness: 0.04 });
    const faceTex = registerTex(createPowerBank188Texture());
    const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.28, metalness: 0.08 });
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW, bodyH, bodyD),
      [whiteSideMat, whiteSideMat, faceMat, whiteSideMat, whiteSideMat, whiteSideMat]
    );
    housing.position.y = 0.22 * s + bodyH / 2;
    housing.castShadow = true;
    partOutGroup.add(housing);
    return;
  }

  if (isLedTht) {
    // 3mm / 5mm THT Radial LED with flat cathode cut on flange rim (pad 1, -X) and shorter cathode leg
    const is5mm = pkgUpper.includes('5MM') || component.name.toUpperCase().includes('5MM');
    const bodyR = (is5mm ? 2.5 : 1.5) * s;
    const flangeR = (is5mm ? 2.9 : 1.9) * s;
    const flangeH = (is5mm ? 1.0 : 0.8) * s;
    const bodyH = (is5mm ? 5.1 : 3.0) * s;
    const lowerName = component.name.toLowerCase();
    const ledHex = lowerName.includes('white')
      ? 0xe8edf2
      : lowerName.includes('yellow')
      ? 0xeee01c
      : lowerName.includes('green')
      ? 0x16a34a
      : lowerName.includes('blue')
      ? 0x2563eb
      : 0xdc2626;
    const isWhite = lowerName.includes('white');
    const ledMat = new THREE.MeshStandardMaterial({
      color: ledHex,
      emissive: isWhite ? 0xffffff : ledHex,
      emissiveIntensity: isWhite ? 0.08 : 0.14,
      roughness: 0.14,
      metalness: 0.04,
      transparent: true,
      opacity: isWhite ? 0.84 : 0.9,
    });
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(flangeR * 2, flangeR * 2, 0.16 * s);

    pads.forEach((pad, idx) => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      const drillR = Math.max(0.02, 0.42 * s);
      const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
      const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const tm = new THREE.Mesh(geo, goldPadMat);
      tm.position.set(px, 0, pz);
      targetGroup.add(tm);
      const bm = new THREE.Mesh(geo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      barrel.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(barrel);
      const isCathode = idx === 0;
      const legLen = (isCathode ? 4.2 : 5.6) * s + boardThicknessWorld;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45 * s, legLen, 0.45 * s), leadMat);
      leg.position.set(px, 2.0 * s - legLen / 2, pz);
      partOutGroup.add(leg);
    });

    const baseLiftY = 2.0 * s;
    // Flanged base skirt with flat cut on -X (cathode) side matching photo reference
    const flatX = -flangeR * 0.8;
    const thetaCut = Math.acos(Math.max(-1, Math.min(1, flatX / flangeR)));
    const flangeShape = new THREE.Shape();
    flangeShape.absarc(0, 0, flangeR, -thetaCut, thetaCut, false);
    flangeShape.closePath();
    const flangeGeo = new THREE.ExtrudeGeometry(flangeShape, { depth: flangeH, bevelEnabled: false, curveSegments: 32 });
    flangeGeo.rotateX(-Math.PI / 2);
    const flangeMesh = new THREE.Mesh(flangeGeo, ledMat);
    flangeMesh.position.y = baseLiftY;
    flangeMesh.castShadow = true;
    partOutGroup.add(flangeMesh);

    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(bodyR, bodyR, bodyH, 32), ledMat);
    cyl.position.y = baseLiftY + flangeH + bodyH / 2;
    cyl.castShadow = true;
    partOutGroup.add(cyl);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(bodyR, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2), ledMat);
    dome.position.y = baseLiftY + flangeH + bodyH;
    dome.castShadow = true;
    partOutGroup.add(dome);
    return;
  }

  if (isResAxial) {
    // THT Horizontal Axial Resistor: 0.25W whitish-brown, 0.5W blue-green, 1W white
    const D = dims?.D ?? 6.3;
    const E = dims?.E ?? 2.4;
    const pitch = dims?.e ?? 10.16;
    const bodyW = D * s;
    const bodyR = (E * 0.5) * s;
    const bodyCenterY = bodyR + 0.55 * s;
    const lowerName = component.name.toLowerCase();
    const isMedium = pkgUpper.includes('0.5W') || lowerName.includes('0.5w');
    const isLarge = pkgUpper.includes('1W') || lowerName.includes('1w');
    const bodyHex = isLarge ? '#f1f5f9' : isMedium ? '#2a8f85' : '#d6be96';
    const bands = isLarge
      ? ['#78350f', '#111827', '#78350f', '#c9a227']
      : isMedium
      ? ['#78350f', '#111827', '#dc2626', '#c9a227']
      : ['#78350f', '#111827', '#ea580c', '#c9a227'];
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(bodyW, E * s, 0.16 * s);

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      const drillR = Math.max(0.02, (isLarge ? 0.5 : 0.42) * s);
      const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
      const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const tm = new THREE.Mesh(geo, goldPadMat);
      tm.position.set(px, 0, pz);
      targetGroup.add(tm);
      const bm = new THREE.Mesh(geo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      barrel.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(barrel);
    });

    const tex = registerTex(createAxialResistorTexture(bodyHex, bands));
    const bodyMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.36, metalness: 0.05 });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(bodyR * 0.9, bodyR * 0.9, bodyW * 0.72, 24), bodyMat);
    core.rotation.z = Math.PI / 2;
    core.position.y = bodyCenterY;
    core.castShadow = true;
    partOutGroup.add(core);
    const capMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.34, metalness: 0.05 });
    [-1, 1].forEach(sign => {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(bodyR, 20, 14), capMat);
      bulb.scale.set(0.75, 1, 1);
      bulb.position.set(sign * (bodyW * 0.35), bodyCenterY, 0);
      bulb.castShadow = true;
      partOutGroup.add(bulb);
    });
    // Smooth continuous CurvePath bent axial leads (zero pinched rings)
    const wireR = Math.max(0.24 * s, (isLarge ? 0.36 : 0.28) * s);
    const halfPitch = (pitch / 2) * s;
    const bottomY = -(boardThicknessWorld + 2.2 * s);
    const bendR = Math.min(bodyCenterY * 0.65, Math.max(0.55 * s, (halfPitch - bodyW * 0.42) * 0.68));
    [-1, 1].forEach(sign => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      const start = new THREE.Vector3(sign * halfPitch, bottomY, 0);
      const knee = new THREE.Vector3(sign * halfPitch, bodyCenterY - bendR, 0);
      const ctrl = new THREE.Vector3(sign * halfPitch, bodyCenterY, 0);
      const exit = new THREE.Vector3(sign * (halfPitch - bendR), bodyCenterY, 0);
      const bodyEnd = new THREE.Vector3(sign * Math.min(halfPitch - bendR - 0.02 * s, bodyW * 0.42), bodyCenterY, 0);
      path.add(new THREE.LineCurve3(start, knee));
      path.add(new THREE.QuadraticBezierCurve3(knee, ctrl, exit));
      if (Math.abs(exit.x) > Math.abs(bodyEnd.x) + 0.01 * s) {
        path.add(new THREE.LineCurve3(exit, bodyEnd));
      }
      const wireMesh = new THREE.Mesh(new THREE.TubeGeometry(path, 36, wireR, 14, false), leadMat);
      partOutGroup.add(wireMesh);
    });
    return;
  }

  if (isDiodeAxial) {
    // THT Horizontal Axial Diode (DO-41, DO-15, DO-201AD, R-6) with white cathode strip on -X
    const D = dims?.D ?? 4.6;
    const E = dims?.E ?? 2.4;
    const pitch = dims?.e ?? 10.16;
    const bodyW = D * s;
    const bodyR = (E * 0.5) * s;
    const bodyCenterY = bodyR + 0.55 * s;
    const wireR = Math.max(0.32 * s, (E >= 8 ? 0.62 : E >= 4.5 ? 0.52 : 0.38) * s);
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(bodyW, E * s, 0.16 * s);

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      const drillR = Math.max(wireR * 1.18, 0.46 * s);
      const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
      const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const tm = new THREE.Mesh(geo, goldPadMat);
      tm.position.set(px, 0, pz);
      targetGroup.add(tm);
      const bm = new THREE.Mesh(geo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      barrel.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(barrel);
    });

    const marking = component.name.split('_')[0] || pkgUpper;
    const isZenerGlass = pkgUpper === 'DO-41-ZENER' || /1N47|ZENER/i.test(component.name);
    if (isZenerGlass) {
      // Translucent orange-amber DO-41 glass Zener body with inner silicon die slug & bold black cathode band (-X)
      const innerSlug = new THREE.Mesh(
        new THREE.CylinderGeometry(bodyR * 0.56, bodyR * 0.56, bodyW * 0.52, 20),
        new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.38, metalness: 0.62 })
      );
      innerSlug.rotation.z = Math.PI / 2;
      innerSlug.position.y = bodyCenterY;
      partOutGroup.add(innerSlug);

      const glassTex = registerTex(createZenerGlassTexture(marking));
      const glassPts: THREE.Vector2[] = [
        new THREE.Vector2(Math.max(wireR * 0.9, bodyR * 0.32), -bodyW * 0.5),
        new THREE.Vector2(bodyR * 0.78, -bodyW * 0.48),
        new THREE.Vector2(bodyR * 0.97, -bodyW * 0.42),
        new THREE.Vector2(bodyR, -bodyW * 0.34),
        new THREE.Vector2(bodyR, bodyW * 0.34),
        new THREE.Vector2(bodyR * 0.97, bodyW * 0.42),
        new THREE.Vector2(bodyR * 0.78, bodyW * 0.48),
        new THREE.Vector2(Math.max(wireR * 0.9, bodyR * 0.32), bodyW * 0.5),
      ];
      const glassGeo = new THREE.LatheGeometry(glassPts, 32);
      const glassMat = new THREE.MeshPhysicalMaterial({
        map: glassTex,
        color: 0xff8a3d,
        roughness: 0.14,
        metalness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      });
      const glassBody = new THREE.Mesh(glassGeo, glassMat);
      glassBody.rotation.z = Math.PI / 2;
      glassBody.position.y = bodyCenterY;
      glassBody.renderOrder = 2;
      glassBody.castShadow = true;
      partOutGroup.add(glassBody);

      // Bold jet-black cathode ring collar on -X (Pin 1 Cathode)
      const bandMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(bodyR * 1.015, bodyR * 1.015, bodyW * 0.17, 32, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.34, metalness: 0.08, side: THREE.DoubleSide })
      );
      bandMesh.rotation.z = Math.PI / 2;
      bandMesh.position.set(-bodyW * 0.28, bodyCenterY, 0);
      bandMesh.renderOrder = 3;
      partOutGroup.add(bandMesh);
    } else {
      const tex = registerTex(createAxialDiodeTexture(marking));
      const endMat = new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.52, metalness: 0.06 });
      const bodyMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48, metalness: 0.06 });
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(bodyR, bodyR, bodyW, 32), [bodyMat, endMat, endMat]);
      cyl.rotation.z = Math.PI / 2;
      cyl.position.y = bodyCenterY;
      cyl.castShadow = true;
      partOutGroup.add(cyl);
    }

    // Smooth continuous CurvePath bent axial leads (zero pinched rings)
    const halfPitch = (pitch / 2) * s;
    const bottomY = -(boardThicknessWorld + 2.2 * s);
    const bendR = Math.min(bodyCenterY * 0.65, Math.max(0.65 * s, (halfPitch - bodyW * 0.48) * 0.68));
    [-1, 1].forEach(sign => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      const start = new THREE.Vector3(sign * halfPitch, bottomY, 0);
      const knee = new THREE.Vector3(sign * halfPitch, bodyCenterY - bendR, 0);
      const ctrl = new THREE.Vector3(sign * halfPitch, bodyCenterY, 0);
      const exit = new THREE.Vector3(sign * (halfPitch - bendR), bodyCenterY, 0);
      const bodyEnd = new THREE.Vector3(sign * Math.min(halfPitch - bendR - 0.02 * s, bodyW * 0.47), bodyCenterY, 0);
      path.add(new THREE.LineCurve3(start, knee));
      path.add(new THREE.QuadraticBezierCurve3(knee, ctrl, exit));
      if (Math.abs(exit.x) > Math.abs(bodyEnd.x) + 0.01 * s) {
        path.add(new THREE.LineCurve3(exit, bodyEnd));
      }
      const wireMesh = new THREE.Mesh(new THREE.TubeGeometry(path, 36, wireR, 14, false), leadMat);
      partOutGroup.add(wireMesh);
    });
    return;
  }

  if (isIndDrumSmd) {
    // Unshielded Round-Drum SMD Power Inductor (CD32 .. CD105, marked "220")
    const D = dims?.D ?? 5.8;
    const E = dims?.E ?? 5.2;
    const H = dims?.H ?? 4.5;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = H * s;
    addSilkBrackets(bodyW, bodyD, 0.18 * s);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });

    const codeMatch = component.name.match(/\b(\d{3}|\d+R\d+)\b/i);
    const code = codeMatch ? codeMatch[1].toUpperCase() : '220';
    const ferriteMat = new THREE.MeshStandardMaterial({ color: 0x2d3038, roughness: 0.78, metalness: 0.12 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xc97030, roughness: 0.24, metalness: 0.88 });
    const topTex = registerTex(createDrumInductorTopTexture(code));
    const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.72, metalness: 0.10 });

    const flangeH = Math.max(0.45 * s, bodyH * 0.20);
    const baseY = padDepth + 0.08 * s;
    const drumR = Math.min(bodyW, bodyD) * 0.48;
    const bev = Math.min(0.18 * s, flangeH * 0.26);

    // Flanged octagonal-round shape with subtle opposing wire-exit side notches
    const makeFlangeShape = (rad: number) => {
      const sh = new THREE.Shape();
      const segs = 32;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const notchZ = Math.abs(Math.sin(a)) > 0.90 && Math.abs(Math.cos(a)) < 0.36 ? 0.88 : 1.0;
        const x = Math.cos(a) * rad * 1.04;
        const y = Math.sin(a) * rad * notchZ;
        if (i === 0) sh.moveTo(x, y);
        else sh.lineTo(x, y);
      }
      return sh;
    };

    const flangeShape = makeFlangeShape(Math.max(0.1 * s, drumR - bev));
    const flangeGeo = new THREE.ExtrudeGeometry(flangeShape, {
      depth: Math.max(0.1 * s, flangeH - bev * 2),
      bevelEnabled: true,
      bevelThickness: bev,
      bevelSize: bev,
      bevelSegments: 2,
    });
    flangeGeo.rotateX(-Math.PI / 2);

    const botFlange = new THREE.Mesh(flangeGeo, ferriteMat);
    botFlange.position.y = baseY + bev;
    botFlange.castShadow = true;
    partOutGroup.add(botFlange);

    const topFlange = new THREE.Mesh(flangeGeo, ferriteMat);
    topFlange.position.y = baseY + bodyH - flangeH + bev;
    topFlange.castShadow = true;
    partOutGroup.add(topFlange);

    // Embossed top marking cap
    const topCap = new THREE.Mesh(new THREE.CircleGeometry(drumR * 0.82, 32), topMat);
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.y = baseY + bodyH + 0.02 * s;
    partOutGroup.add(topCap);

    // Inner ferrite spindle core
    const coilZoneH = Math.max(0.2 * s, bodyH - flangeH * 2);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(drumR * 0.62, drumR * 0.62, coilZoneH + 0.08 * s, 24), ferriteMat);
    core.position.y = baseY + flangeH + coilZoneH / 2;
    partOutGroup.add(core);

    // Stacked glossy copper wire winding turns
    const turns = Math.max(3, Math.min(7, Math.round(coilZoneH / (0.36 * s))));
    const wireTubeR = Math.max(0.08 * s, (coilZoneH / turns) * 0.44);
    for (let i = 0; i < turns; i++) {
      const ty = baseY + flangeH + (i + 0.5) * (coilZoneH / turns);
      const torus = new THREE.Mesh(new THREE.TorusGeometry(drumR * 0.82, wireTubeR, 10, 32), copperMat);
      torus.rotation.x = Math.PI / 2;
      torus.position.y = ty;
      partOutGroup.add(torus);
    }

    // Silver wrap-under solder feet on -X and +X resting on the 2 SMD pads
    const footW = Math.max(0.35 * s, bodyW * 0.16);
    const footD = bodyD * 0.44;
    const footH = Math.max(0.18 * s, flangeH * 0.55);
    [-1, 1].forEach(sign => {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(footW, footH, footD), leadMat);
      foot.position.set(sign * (drumR * 0.96), padDepth + footH / 2, 0);
      partOutGroup.add(foot);
    });
    return;
  }

  if (isIndCdrSmd) {
    // Notched Square Unshielded SMD Wirewound Power Inductor (CDR32 .. CDR105, marked "220")
    const D = dims?.D ?? 5.7;
    const E = dims?.E ?? 5.7;
    const H = dims?.H ?? 4.5;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = H * s;
    addSilkBrackets(bodyW, bodyD, 0.18 * s);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });

    const codeMatch = component.name.match(/\b(\d{3}|\d+R\d+)\b/i);
    const code = codeMatch ? codeMatch[1].toUpperCase() : '220';
    const ferriteMat = new THREE.MeshStandardMaterial({ color: 0x32353d, roughness: 0.76, metalness: 0.14 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xcb7333, roughness: 0.22, metalness: 0.88 });
    const topTex = registerTex(createDrumInductorTopTexture(code));
    const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.72, metalness: 0.10 });

    const flangeH = Math.max(0.45 * s, bodyH * 0.21);
    const baseY = padDepth + 0.08 * s;
    const bev = Math.min(0.16 * s, flangeH * 0.24);
    const hw = Math.max(0.1 * s, bodyW / 2 - bev);
    const hd = Math.max(0.1 * s, bodyD / 2 - bev);
    const rc = Math.min(0.55 * s, hw * 0.24, hd * 0.24);
    const nW = hw * 0.26;
    const nD = Math.min(0.28 * s, hd * 0.12);

    // Square rounded shape with 4 subtle side notches
    const sh = new THREE.Shape();
    sh.moveTo(-hw + rc, -hd);
    sh.lineTo(-nW, -hd); sh.lineTo(-nW, -hd + nD); sh.lineTo(nW, -hd + nD); sh.lineTo(nW, -hd);
    sh.lineTo(hw - rc, -hd);
    sh.quadraticCurveTo(hw, -hd, hw, -hd + rc);
    sh.lineTo(hw, -nW); sh.lineTo(hw - nD, -nW); sh.lineTo(hw - nD, nW); sh.lineTo(hw, nW);
    sh.lineTo(hw, hd - rc);
    sh.quadraticCurveTo(hw, hd, hw - rc, hd);
    sh.lineTo(nW, hd); sh.lineTo(nW, hd - nD); sh.lineTo(-nW, hd - nD); sh.lineTo(-nW, hd);
    sh.lineTo(-hw + rc, hd);
    sh.quadraticCurveTo(-hw, hd, -hw, hd - rc);
    sh.lineTo(-hw, nW); sh.lineTo(-hw + nD, nW); sh.lineTo(-hw + nD, -nW); sh.lineTo(-hw, -nW);
    sh.lineTo(-hw, -hd + rc);
    sh.quadraticCurveTo(-hw, -hd, -hw + rc, -hd);

    const flangeGeo = new THREE.ExtrudeGeometry(sh, {
      depth: Math.max(0.1 * s, flangeH - bev * 2),
      bevelEnabled: true,
      bevelThickness: bev,
      bevelSize: bev,
      bevelSegments: 2,
    });
    flangeGeo.rotateX(-Math.PI / 2);

    const botFlange = new THREE.Mesh(flangeGeo, ferriteMat);
    botFlange.position.y = baseY + bev;
    botFlange.castShadow = true;
    partOutGroup.add(botFlange);

    const topFlange = new THREE.Mesh(flangeGeo, ferriteMat);
    topFlange.position.y = baseY + bodyH - flangeH + bev;
    topFlange.castShadow = true;
    partOutGroup.add(topFlange);

    const topCap = new THREE.Mesh(new THREE.PlaneGeometry(bodyW * 0.72, bodyD * 0.72), topMat);
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.y = baseY + bodyH + 0.02 * s;
    partOutGroup.add(topCap);

    const coilZoneH = Math.max(0.2 * s, bodyH - flangeH * 2);
    const coilR = Math.min(bodyW, bodyD) * 0.42;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(coilR * 0.72, coilR * 0.72, coilZoneH + 0.08 * s, 24), ferriteMat);
    core.position.y = baseY + flangeH + coilZoneH / 2;
    partOutGroup.add(core);

    const turns = Math.max(3, Math.min(7, Math.round(coilZoneH / (0.36 * s))));
    const wireTubeR = Math.max(0.08 * s, (coilZoneH / turns) * 0.44);
    for (let i = 0; i < turns; i++) {
      const ty = baseY + flangeH + (i + 0.5) * (coilZoneH / turns);
      const torus = new THREE.Mesh(new THREE.TorusGeometry(coilR * 0.90, wireTubeR, 10, 32), copperMat);
      torus.rotation.x = Math.PI / 2;
      torus.position.y = ty;
      partOutGroup.add(torus);
    }

    // Silver tinned L-tab solder feet resting on the 2 pads
    const footW = Math.max(0.35 * s, bodyW * 0.14);
    const footD = bodyD * 0.48;
    const footH = Math.max(0.18 * s, flangeH * 0.55);
    [-1, 1].forEach(sign => {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(footW, footH, footD), leadMat);
      foot.position.set(sign * (bodyW / 2 - footW * 0.15), padDepth + footH / 2, 0);
      partOutGroup.add(foot);
    });
    return;
  }

  if (isIndDrumTht) {
    // Vertical Radial Drum Choke THT Inductor (PK0406 .. PK1216)
    const D = dims?.D ?? 8.2;
    const H = dims?.H ?? 10.0;
    const bodyR = (D * 0.5) * s;
    const bodyH = H * s;
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(D * s, D * s, 0.18 * s);

    const wireR = Math.max(0.28 * s, (D >= 10 ? 0.42 : 0.32) * s);
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      const drillR = Math.max(wireR * 1.25, 0.42 * s);
      const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
      const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const tm = new THREE.Mesh(geo, goldPadMat);
      tm.position.set(px, 0, pz);
      targetGroup.add(tm);
      const bm = new THREE.Mesh(geo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      barrel.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(barrel);

      // Straight vertical silver THT wire lead
      const leadH = boardThicknessWorld + 3.0 * s;
      const lead = new THREE.Mesh(new THREE.CylinderGeometry(wireR, wireR, leadH, 12), leadMat);
      lead.position.set(px, 0.3 * s - leadH / 2, pz);
      partOutGroup.add(lead);
    });

    const ferriteMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.76, metalness: 0.12 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xcf7533, roughness: 0.22, metalness: 0.88 });
    const flangeH = bodyH * 0.22;
    const bev = Math.min(0.28 * s, flangeH * 0.25);
    const coreR = bodyR * 0.56;
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(bodyR - bev, 0),
      new THREE.Vector2(bodyR, bev),
      new THREE.Vector2(bodyR, flangeH - bev),
      new THREE.Vector2(bodyR - bev, flangeH),
      new THREE.Vector2(coreR, flangeH),
      new THREE.Vector2(coreR, bodyH - flangeH),
      new THREE.Vector2(bodyR - bev, bodyH - flangeH),
      new THREE.Vector2(bodyR, bodyH - flangeH + bev),
      new THREE.Vector2(bodyR, bodyH - bev),
      new THREE.Vector2(bodyR - bev, bodyH),
      new THREE.Vector2(0, bodyH),
    ];
    const bobbin = new THREE.Mesh(new THREE.LatheGeometry(pts, 36), ferriteMat);
    bobbin.position.y = padDepth + 0.15 * s;
    bobbin.castShadow = true;
    partOutGroup.add(bobbin);

    // Dense exposed enameled copper wire coil winding filling the bobbin waist
    const coilZoneH = bodyH - flangeH * 2;
    const turns = Math.max(5, Math.min(11, Math.round(coilZoneH / (0.48 * s))));
    const wireTubeR = Math.max(0.10 * s, (coilZoneH / turns) * 0.45);
    for (let i = 0; i < turns; i++) {
      const ty = padDepth + 0.15 * s + flangeH + (i + 0.5) * (coilZoneH / turns);
      const torus = new THREE.Mesh(new THREE.TorusGeometry(bodyR * 0.77, wireTubeR, 10, 32), copperMat);
      torus.rotation.x = Math.PI / 2;
      torus.position.y = ty;
      partOutGroup.add(torus);
    }
    return;
  }

  if (isTblock) {
    // Green PCB Screw Terminal Block (KF301 5.08mm pitch, 2P .. 24P)
    const D = dims?.D ?? 10.66;
    const E = dims?.E ?? 7.6;
    const H = dims?.H ?? 10.0;
    const pitch = (dims?.e ?? 5.08) * s;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = H * s;
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x2f9e44, roughness: 0.48, metalness: 0.04 });
    const darkGreenMat = new THREE.MeshStandardMaterial({ color: 0x1e6b2d, roughness: 0.65, metalness: 0.04 });
    const cageMat = new THREE.MeshStandardMaterial({ color: 0xcfd6df, roughness: 0.24, metalness: 0.90 });
    const slotMat = new THREE.MeshStandardMaterial({ color: 0x252830, roughness: 0.75, metalness: 0.15 });
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(bodyW, bodyD, 0.2 * s);

    // Side profile (x => depth Z, y => height Y) with sloped tapered rear face (-Z)
    const prof = new THREE.Shape();
    prof.moveTo(-bodyD / 2, 0);
    prof.lineTo(bodyD / 2, 0);
    prof.lineTo(bodyD / 2, bodyH * 0.78);
    prof.lineTo(bodyD * 0.26, bodyH);
    prof.lineTo(-bodyD * 0.42, bodyH);
    prof.lineTo(-bodyD / 2, bodyH * 0.76);
    prof.closePath();

    const segW = pitch * 0.985;
    const segGeo = new THREE.ExtrudeGeometry(prof, {
      depth: segW,
      bevelEnabled: true,
      bevelThickness: 0.06 * s,
      bevelSize: 0.05 * s,
      bevelSegments: 2,
    });
    segGeo.rotateY(-Math.PI / 2);
    segGeo.translate(segW / 2, 0, 0);

    const drillR = 0.62 * s;
    const pinW = 0.92 * s;
    const pinD = 0.56 * s;
    const pinH = boardThicknessWorld + 3.8 * s;

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      const cr = pad.shape === 'rect' ? 0.16 * s : pw / 2;
      const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const tm = new THREE.Mesh(geo, goldPadMat);
      tm.position.set(px, 0, pz);
      targetGroup.add(tm);
      const bm = new THREE.Mesh(geo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      barrel.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(barrel);

      // Modular green pole block
      const seg = new THREE.Mesh(segGeo, greenMat);
      seg.position.set(px, padDepth + 0.05 * s, 0);
      seg.castShadow = true;
      partOutGroup.add(seg);

      // True recessed open front (+Z) wire-entry archway revealing silver box-clamp cage
      const cavW = pitch * 0.66;
      const cavH = bodyH * 0.44;
      const cavInner = new THREE.Mesh(new THREE.BoxGeometry(cavW, cavH, 0.18 * s), slotMat);
      cavInner.position.set(px, padDepth + bodyH * 0.34, bodyD * 0.42);
      partOutGroup.add(cavInner);
      const cavLipT = Math.max(0.08 * s, pitch * 0.06);
      const archTop = new THREE.Mesh(new THREE.BoxGeometry(cavW + cavLipT * 2, cavLipT, 0.58 * s), greenMat);
      archTop.position.set(px, padDepth + bodyH * 0.34 + cavH / 2 + cavLipT / 2, bodyD * 0.46);
      partOutGroup.add(archTop);
      const archBot = new THREE.Mesh(new THREE.BoxGeometry(cavW + cavLipT * 2, cavLipT, 0.58 * s), greenMat);
      archBot.position.set(px, padDepth + bodyH * 0.34 - cavH / 2 - cavLipT / 2, bodyD * 0.46);
      partOutGroup.add(archBot);

      const cage = new THREE.Mesh(new THREE.BoxGeometry(cavW * 0.78, cavH * 0.58, 0.48 * s), cageMat);
      cage.position.set(px, padDepth + bodyH * 0.32, bodyD * 0.44);
      partOutGroup.add(cage);

      // True hollow circular top screw-access collar ring around recessed slotted chrome screw head
      const wellOuterR = pitch * 0.38;
      const wellInnerR = pitch * 0.28;
      const collarShape = new THREE.Shape();
      collarShape.absarc(0, 0, wellOuterR, 0, Math.PI * 2, false);
      const collarHole = new THREE.Path();
      collarHole.absarc(0, 0, wellInnerR, 0, Math.PI * 2, true);
      collarShape.holes.push(collarHole);
      const collarGeo = new THREE.ExtrudeGeometry(collarShape, { depth: 0.42 * s, bevelEnabled: false, curveSegments: 20 });
      collarGeo.rotateX(-Math.PI / 2);
      const collar = new THREE.Mesh(collarGeo, darkGreenMat);
      collar.position.set(px, padDepth + bodyH - 0.08 * s, -bodyD * 0.06);
      partOutGroup.add(collar);

      const screwHead = new THREE.Mesh(new THREE.CylinderGeometry(wellInnerR * 0.94, wellInnerR * 0.94, 0.22 * s, 20), cageMat);
      screwHead.position.set(px, padDepth + bodyH + 0.04 * s, -bodyD * 0.06);
      partOutGroup.add(screwHead);

      const slot = new THREE.Mesh(new THREE.BoxGeometry(wellInnerR * 1.65, 0.14 * s, 0.44 * s), slotMat);
      slot.position.set(px, padDepth + bodyH + 0.12 * s, -bodyD * 0.06);
      partOutGroup.add(slot);

      // Chunky straight silver THT solder pin
      const pin = new THREE.Mesh(new THREE.BoxGeometry(pinW, pinH, pinD), leadMat);
      pin.position.set(px, 0.5 * s - pinH / 2, pz);
      partOutGroup.add(pin);
    });

    // Interlocking dovetail rib on +X side end wall
    const maxPx = pads.length ? Math.max(...pads.map(p => p.x * s)) : 0;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.45 * s, bodyH * 0.72, bodyD * 0.22), greenMat);
    rib.position.set(maxPx + pitch * 0.52, padDepth + bodyH * 0.42, -bodyD * 0.10);
    partOutGroup.add(rib);
    return;
  }

  if (isIndMolded) {
    // Shielded Molded Composite SMT Power Inductor (2R2 series, matches photo)
    const D = dims?.D ?? 7.0;
    const E = dims?.E ?? 6.7;
    const H = dims?.H ?? 3.0;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = H * s;
    addSilkBrackets(bodyW, bodyD, 0.18 * s);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });
    const codeMatch = component.name.match(/\b(\d+R\d+|R\d+|\d{3})\b/i);
    const code = codeMatch ? codeMatch[1].toUpperCase() : '2R2';
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x7a7976, roughness: 0.62, metalness: 0.24 });
    const topTex = registerTex(createMoldedInductorTopTexture(code));
    const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.56, metalness: 0.22 });
    const bevel = Math.min(0.32 * s, bodyH * 0.14);
    const hw = bodyW / 2 - bevel;
    const hd = bodyD / 2 - bevel;
    const rCorner = Math.min(0.42 * s, hw * 0.22);
    const shape = new THREE.Shape();
    shape.moveTo(-hw + rCorner, -hd);
    shape.lineTo(hw - rCorner, -hd);
    shape.quadraticCurveTo(hw, -hd, hw, -hd + rCorner);
    shape.lineTo(hw, hd - rCorner);
    shape.quadraticCurveTo(hw, hd, hw - rCorner, hd);
    shape.lineTo(-hw + rCorner, hd);
    shape.quadraticCurveTo(-hw, hd, -hw, hd - rCorner);
    shape.lineTo(-hw, -hd + rCorner);
    shape.quadraticCurveTo(-hw, -hd, -hw + rCorner, -hd);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.1, bodyH - bevel * 2),
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
    });
    geo.rotateX(-Math.PI / 2);
    const body = new THREE.Mesh(geo, sideMat);
    body.position.y = padDepth + bevel + 0.08 * s;
    body.castShadow = true;
    partOutGroup.add(body);

    const topPlate = new THREE.Mesh(new THREE.PlaneGeometry(bodyW * 0.82, bodyD * 0.82), topMat);
    topPlate.rotation.x = -Math.PI / 2;
    topPlate.position.y = padDepth + bodyH + 0.095 * s;
    partOutGroup.add(topPlate);

    // Broad silver tinned wrap-under terminals on -X and +X sides
    const termW = Math.max(0.35 * s, bodyW * 0.08);
    const termD = bodyD * 0.44;
    const termH = bodyH * 0.56;
    [-1, 1].forEach(sign => {
      const term = new THREE.Mesh(new THREE.BoxGeometry(termW, termH, termD), leadMat);
      term.position.set(sign * (bodyW / 2 - termW * 0.15), padDepth + termH / 2 + 0.03 * s, 0);
      partOutGroup.add(term);
    });
    return;
  }

  if (isCapCbb21) {
    // CBB21 Metallized Polypropylene Film Capacitor (glossy reddish-orange dipped pillow body)
    const D = dims?.D ?? 26.0;
    const E = dims?.E ?? 11.5;
    const H = dims?.H ?? 18.5;
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = H * s;
    const liftY = 3.2 * s;
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    addSilkBrackets(bodyW, bodyD, 0.2 * s);

    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      const drillR = Math.max(0.02, 0.55 * s);
      const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
      const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, cr, false, { kind: 'round', radius: drillR });
      const tm = new THREE.Mesh(geo, goldPadMat);
      tm.position.set(px, 0, pz);
      targetGroup.add(tm);
      const bm = new THREE.Mesh(geo, goldPadMat);
      bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
      targetGroup.add(bm);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 12, 1, true), barrelMat);
      barrel.position.set(px, -boardThicknessWorld / 2, pz);
      targetGroup.add(barrel);
      const pinH = liftY + boardThicknessWorld + 3.0 * s;
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * s, 0.42 * s, pinH, 10), leadMat);
      pin.position.set(px, liftY - pinH / 2 + 0.8 * s, pz);
      partOutGroup.add(pin);
    });

    const valMatch = component.name.match(/(\d{3}[A-Z]?\s*_?\s*\d+V)/i);
    const line2 = valMatch ? valMatch[1].replace(/_/g, ' ').toUpperCase() : '155J 400V';
    const labelTex = registerTex(createCbb21LabelTexture('CBB21', line2));
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xdc321b, roughness: 0.20, metalness: 0.05 });
    const labelMat = new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, depthWrite: false });
    const bev = Math.min(bodyD * 0.44, bodyH * 0.26);
    const shape = new THREE.Shape();
    const hw = bodyW / 2 - bev;
    const hh = bodyH / 2 - bev;
    const rc = Math.min(3.2 * s, hw * 0.34, hh * 0.34);
    shape.moveTo(-hw + rc, -hh);
    shape.lineTo(hw - rc, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + rc);
    shape.lineTo(hw, hh - rc);
    shape.quadraticCurveTo(hw, hh, hw - rc, hh);
    shape.lineTo(-hw + rc, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - rc);
    shape.lineTo(-hw, -hh + rc);
    shape.quadraticCurveTo(-hw, -hh, -hw + rc, -hh);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.2 * s, bodyD - bev * 2),
      bevelEnabled: true,
      bevelThickness: bev,
      bevelSize: bev,
      bevelSegments: 6,
    });
    geo.translate(0, 0, -(bodyD - bev * 2) / 2);
    const body = new THREE.Mesh(geo, orangeMat);
    body.position.y = liftY + bodyH / 2;
    body.castShadow = true;
    partOutGroup.add(body);

    // Tight epoxy collar tucked flush into bottom body edge (zero overflow onto legs)
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const fillet = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.max(0.55 * s, bodyD * 0.22), 0.38 * s, 0.75 * s, 14),
        orangeMat
      );
      fillet.position.set(px, liftY + 0.3 * s, pz);
      fillet.scale.set(1.05, 1, 0.85);
      partOutGroup.add(fillet);
    });

    // Curved transparent-background printed ink markings wrapping onto pillow face
    const cbbDecalGeo = makeCurvedDecalGeo(bodyW * 0.7, bodyH * 0.58, bodyW * 0.52, bodyH * 0.52, bodyD * 0.06, bodyD / 2 - bodyD * 0.05 + 0.025 * s);
    [-1, 1].forEach(sign => {
      const plane = new THREE.Mesh(cbbDecalGeo, labelMat);
      plane.position.set(0, liftY + bodyH / 2, 0);
      if (sign < 0) plane.rotation.y = Math.PI;
      partOutGroup.add(plane);
    });
    return;
  }

  if (isSmdTo) {
    // TO-252 (DPAK) & TO-263 (D2PAK) SMD Power Packages (e.g. Infineon IRLR7843)
    const isD2 = pkgUpper.includes('TO-263') || pkgUpper.includes('D2PAK');
    const D = dims?.D ?? (isD2 ? 10.16 : 6.6);
    const E = dims?.E ?? (isD2 ? 9.1 : 6.1);
    const H = dims?.H ?? (isD2 ? 4.4 : 2.3);
    const bodyW = D * s;
    const bodyD = E * s;
    const bodyH = Math.max(1.1 * s, H * s * 0.88);
    pads.forEach(pad => {
      addRoundedPad(pad.x * s, pad.y * s, Math.max(0.02, pad.width * s), Math.max(0.02, pad.height * s), false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
    });
    const tabPad = pads.find(p => p.isThermalPad || p.y < 0 || Number(p.number) === (pads.length >= 6 ? 6 : 2)) || pads[1];
    const outerPads = pads.filter(p => p !== tabPad);
    const isMultiLead = outerPads.length > 2;
    // Realistic beveled metallic heatsink Drain backing tab protruding behind body (-Z)
    const tabBaseW = Math.min(bodyW * 0.96, (tabPad?.width ?? D * 0.88) * s * 0.94);
    const tabTopW = tabBaseW * 0.86;
    const tabPlateD = bodyD * 1.06;
    const tabShape = new THREE.Shape();
    tabShape.moveTo(-tabBaseW / 2, -bodyD * 0.36);
    tabShape.lineTo(tabBaseW / 2, -bodyD * 0.36);
    tabShape.lineTo(tabBaseW / 2, bodyD * 0.44);
    tabShape.lineTo(tabTopW / 2, tabPlateD * 0.62);
    tabShape.lineTo(-tabTopW / 2, tabPlateD * 0.62);
    tabShape.lineTo(-tabBaseW / 2, bodyD * 0.44);
    tabShape.closePath();
    if (/\b(HOLE|MTG|TAB-?HOLE)\b/i.test(`${component.name} ${component.description || ''} ${pkgUpper}`)) {
      const tabHole = new THREE.Path();
      const tabHoleR = Math.min(tabTopW * 0.18, bodyD * 0.14);
      tabHole.absarc(0, bodyD * 0.50, tabHoleR, 0, Math.PI * 2, true);
      tabShape.holes.push(tabHole);
    }
    const tabGeo = new THREE.ExtrudeGeometry(tabShape, { depth: 0.72 * s, bevelEnabled: false, curveSegments: 20 });
    tabGeo.rotateX(-Math.PI / 2);
    const tabMesh = new THREE.Mesh(tabGeo, leadMat);
    tabMesh.position.set(0, padDepth, 0);
    tabMesh.castShadow = true;
    partOutGroup.add(tabMesh);

    const moldedD = bodyD * 0.82;
    addEpoxyBody(bodyW, bodyH, moldedD, padDepth + 0.16 * s, {
      slanted: false,
      cornerChamfer: 0,
      hideMarking: false,
    });

    outerPads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const span = Math.max(0.55 * s, pz - moldedD * 0.48 + (pad.height * s) * 0.25);
      addGullWing('bottom', px, moldedD * 0.48, span, Math.min(0.86 * s, (pad.width * s) * 0.58), padDepth + bodyH * 0.4, 1.4);
    });
    if (!isMultiLead) {
      // Short clipped center Drain lead stub facing +Z (TO-252 / TO-263 3-lead)
      const centerStub = new THREE.Mesh(new THREE.BoxGeometry(0.95 * s, 0.6 * s, 0.72 * s), leadMat);
      centerStub.position.set(0, padDepth + bodyH * 0.34, moldedD * 0.5);
      partOutGroup.add(centerStub);
    }
    return;
  }

  if (isTact) {
    const nameUp = (component.name || '').toUpperCase();
    const D = dims?.D ?? 6.2;
    const E = dims?.E ?? 6.2;
    const H = dims?.H ?? 5.0;
    const bodyW = D * s;
    const bodyD = E * s;
    const isThtSwitch = pkgUpper.includes('THT') || pkgUpper.startsWith('DTS-');
    const isSideSwitch = pkgUpper.includes('SIDE');
    const isDomeSwitch = pkgUpper.includes('DOME') || nameUp.includes('ITS-B008');
    const isOblongMicro = pkgUpper.includes('3.5X2.6');
    const isRect3x6 = pkgUpper.includes('3X6-2PIN');
    const isOval42x32 = pkgUpper.includes('4.2X3.2');
    const isSmd35x6 = pkgUpper.includes('3.5X6');

    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
    const housingDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.58, metalness: 0.1 });
    const housingWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1ede2, roughness: 0.46, metalness: 0.05 });
    const kaptonMat = new THREE.MeshStandardMaterial({ color: 0xd4a017, roughness: 0.28, metalness: 0.22 });
    const metalCapMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.28, metalness: 0.85 });
    const plungerColor =
      nameUp.includes('644R') || nameUp.includes('RED')
        ? 0xdc2626
        : nameUp.includes('65Y') || nameUp.includes('YELLOW')
        ? 0xeab308
        : nameUp.includes('ITS-B002') || nameUp.includes('ITS-C003') || nameUp.includes('ITS-C004')
        ? 0xe7dec8
        : nameUp.includes('ITS-D003')
        ? 0xf8fafc
        : 0x18181b;
    const plungerMat = new THREE.MeshStandardMaterial({ color: plungerColor, roughness: 0.42, metalness: 0.06 });

    addSilkBrackets(bodyW, bodyD, 0.2 * s);
    pads.forEach(pad => {
      const px = pad.x * s;
      const pz = pad.y * s;
      const pw = Math.max(0.03, pad.width * s);
      const ph = Math.max(0.03, pad.height * s);
      if (pad.type === 'tht') {
        const drillR = Math.max(0.02, 0.5 * s);
        const geo = createRoundedCopperPadGeometry(pw, ph, padDepth, pw / 2, false, { kind: 'round', radius: drillR });
        const tm = new THREE.Mesh(geo, goldPadMat);
        tm.position.set(px, 0, pz);
        targetGroup.add(tm);
        const bm = new THREE.Mesh(geo, goldPadMat);
        bm.position.set(px, -(boardThicknessWorld + padDepth), pz);
        targetGroup.add(bm);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + padDepth * 2, 14, 1, true), barrelMat);
        barrel.position.set(px, -boardThicknessWorld / 2, pz);
        targetGroup.add(barrel);
        // Through-hole bent snap-in leg
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.65 * s, 3.2 * s + boardThicknessWorld, 0.35 * s), leadMat);
        leg.position.set(px, (1.4 * s - boardThicknessWorld) / 2, pz);
        partOutGroup.add(leg);
      } else {
        addRoundedPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      }
    });

    if (isDomeSwitch) {
      const baseH = 0.6 * s;
      const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW, baseH, bodyD), housingDarkMat);
      base.position.y = padDepth + baseH / 2;
      base.castShadow = true;
      partOutGroup.add(base);
      const tape = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(bodyW, bodyD) * 0.42, Math.min(bodyW, bodyD) * 0.46, 0.25 * s, 20), kaptonMat);
      tape.position.y = padDepth + baseH + 0.125 * s;
      partOutGroup.add(tape);
      pads.forEach(p => {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(p.width * s * 0.6, 0.18 * s, p.height * s * 0.7), leadMat);
        foot.position.set(p.x * s, padDepth + 0.09 * s, p.y * s);
        partOutGroup.add(foot);
      });
    } else if (isOblongMicro) {
      const baseH = 1.0 * s;
      const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW, baseH, bodyD), housingDarkMat);
      base.position.y = padDepth + baseH / 2;
      partOutGroup.add(base);
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(bodyD * 0.32, bodyD * 0.36, 0.32 * s, 18), metalCapMat);
      boss.position.y = padDepth + baseH + 0.16 * s;
      partOutGroup.add(boss);
      pads.forEach(p => {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(p.width * s * 0.65, 0.2 * s, p.height * s * 0.6), leadMat);
        foot.position.set(p.x * s, padDepth + 0.1 * s, p.y * s);
        partOutGroup.add(foot);
      });
    } else if (isSideSwitch) {
      const baseH = 1.9 * s;
      const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.92, baseH, bodyD * 0.85), housingDarkMat);
      base.position.set(0, padDepth + baseH / 2, -bodyD * 0.05);
      base.castShadow = true;
      partOutGroup.add(base);
      const shield = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.98, baseH * 0.68, bodyD * 0.72), metalCapMat);
      shield.position.set(0, padDepth + baseH * 0.68, -bodyD * 0.08);
      partOutGroup.add(shield);
      if (nameUp.includes('ITS-D003')) {
        const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.68 * s, 0.72 * s, 1.35 * s, 16), plungerMat);
        knob.rotation.x = Math.PI / 2;
        knob.position.set(0, padDepth + baseH * 0.52, bodyD * 0.52);
        partOutGroup.add(knob);
      } else {
        const knob = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.54, baseH * 0.56, 1.15 * s), plungerMat);
        knob.position.set(0, padDepth + baseH * 0.45, bodyD * 0.46);
        partOutGroup.add(knob);
      }
      pads.forEach(p => {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(p.width * s * 0.65, 0.22 * s, p.height * s * 0.65), leadMat);
        foot.position.set(p.x * s, padDepth + 0.11 * s, p.y * s);
        partOutGroup.add(foot);
      });
    } else if (isRect3x6 || isSmd35x6 || isOval42x32) {
      const useWhite = nameUp.includes('ITS-B001') || nameUp.includes('ITS-B002') || nameUp.includes('ITS-B006') || nameUp.includes('ITS-B007') || isOval42x32;
      const baseH = Math.max(1.2 * s, H * s * 0.62);
      const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW, baseH, bodyD), useWhite ? housingWhiteMat : housingDarkMat);
      base.position.y = padDepth + baseH / 2;
      base.castShadow = true;
      partOutGroup.add(base);
      if (isSmd35x6) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.96, 0.25 * s, bodyD * 0.96), metalCapMat);
        cap.position.y = padDepth + baseH + 0.125 * s;
        partOutGroup.add(cap);
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(bodyD * 0.34, bodyD * 0.36, Math.max(0.8 * s, H * s * 0.36), 18), plungerMat);
        btn.position.y = padDepth + baseH + 0.25 * s + Math.max(0.4 * s, H * s * 0.18);
        partOutGroup.add(btn);
      } else if (isOval42x32) {
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(bodyD * 0.32, bodyD * 0.36, 0.85 * s, 18), plungerMat);
        btn.scale.set(1.25, 1, 0.95);
        btn.position.y = padDepth + baseH + 0.425 * s;
        partOutGroup.add(btn);
      } else {
        const btn = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.45, Math.max(0.95 * s, H * s * 0.42), bodyD * 0.62), plungerMat);
        btn.position.y = padDepth + baseH + Math.max(0.475 * s, H * s * 0.21);
        partOutGroup.add(btn);
      }
      pads.forEach(p => {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(p.width * s * 0.72, 0.24 * s, p.height * s * 0.55), leadMat);
        foot.position.set(p.x * s, padDepth + 0.12 * s, p.y * s);
        partOutGroup.add(foot);
      });
    } else {
      // Standard 6x6mm (DTS-6 THT / DTSM-6 SMD) & 5.2x5.2mm (ITS-A001/A005/A006)
      const baseH = 3.1 * s;
      const capH = 0.45 * s;
      const baseLift = isThtSwitch ? 0.15 * s : padDepth;
      const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW, baseH, bodyD), housingWhiteMat);
      base.position.y = baseLift + baseH / 2;
      base.castShadow = true;
      partOutGroup.add(base);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 1.01, capH, bodyD * 1.01), metalCapMat);
      cap.position.y = baseLift + baseH + capH / 2;
      cap.castShadow = true;
      partOutGroup.add(cap);
      // 4 corner heat-stake retention studs
      [-1, 1].forEach(sx =>
        [-1, 1].forEach(sz => {
          const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * s, 0.48 * s, 0.36 * s, 12), housingDarkMat);
          stud.position.set(sx * bodyW * 0.34, baseLift + baseH + capH + 0.16 * s, sz * bodyD * 0.34);
          partOutGroup.add(stud);
        })
      );
      const plungerTotalH = nameUp.includes('65Y')
        ? 6.0 * s
        : nameUp.includes('63')
        ? 3.5 * s
        : nameUp.includes('61')
        ? 0.9 * s
        : nameUp.includes('644R')
        ? 3.4 * s
        : Math.max(1.2 * s, H * s - baseH - capH);
      const plungerR = Math.min(bodyW, bodyD) * 0.285;
      const plunger = new THREE.Mesh(new THREE.CylinderGeometry(plungerR, plungerR, plungerTotalH, 24), plungerMat);
      plunger.position.y = baseLift + baseH + capH + plungerTotalH / 2;
      plunger.castShadow = true;
      partOutGroup.add(plunger);
      if (!isThtSwitch) {
        pads.forEach(p => {
          const px = p.x * s;
          const sign = px >= 0 ? 1 : -1;
          const span = Math.max(0.4 * s, Math.abs(px) - bodyW / 2 + (p.width * s) * 0.25);
          addGullWing(sign > 0 ? 'right' : 'left', p.y * s, bodyW / 2, span, Math.min(0.95 * s, p.height * s * 0.65), baseLift + 1.0 * s, 0.9);
        });
      }
    }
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

    const isHc49 = /HC-?49/.test(pkgUpper);
    const isHc49Smd = isHc49 && /SM|SMD/.test(pkgUpper);
    const isCyl = /CYL/.test(pkgUpper);
    const nickelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.22 });
    const flangeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.86, roughness: 0.28 });
    const darkInsMat = new THREE.MeshStandardMaterial({ color: 0x1e232b, roughness: 0.62, metalness: 0.1 });
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });

    if (isHc49) {
      const canH = isHc49Smd ? bodyH * 0.78 : bodyH;
      const baseH = isHc49Smd ? Math.max(0.45 * s, bodyH * 0.24) : 0.08 * s;
      const stadium = (w: number, d: number) => {
        const hw = w / 2;
        const r = Math.min(d / 2, hw * 0.9);
        const sh = new THREE.Shape();
        sh.absarc(-hw + r, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
        sh.lineTo(hw - r, -r);
        sh.absarc(hw - r, 0, r, -Math.PI / 2, Math.PI / 2, false);
        sh.closePath();
        return sh;
      };

      if (isHc49Smd) {
        const baseGeo = new THREE.ExtrudeGeometry(stadium(bodyW * 1.02, bodyD * 1.04), { depth: baseH, bevelEnabled: false });
        baseGeo.rotateX(Math.PI / 2);
        const baseMesh = new THREE.Mesh(baseGeo, darkInsMat);
        baseMesh.position.y = padDepth + baseH;
        partOutGroup.add(baseMesh);
      }

      const lipGeo = new THREE.ExtrudeGeometry(stadium(bodyW * 0.96, bodyD * 0.96), {
        depth: Math.max(0.28 * s, canH * 0.13),
        bevelEnabled: true,
        bevelThickness: 0.06 * s,
        bevelSize: 0.08 * s,
        bevelSegments: 2,
      });
      lipGeo.rotateX(Math.PI / 2);
      const lipMesh = new THREE.Mesh(lipGeo, flangeMat);
      lipMesh.position.y = padDepth + baseH + Math.max(0.28 * s, canH * 0.13);
      partOutGroup.add(lipMesh);

      const canGeo = new THREE.ExtrudeGeometry(stadium(bodyW * 0.88, bodyD * 0.82), {
        depth: canH * 0.82,
        bevelEnabled: true,
        bevelThickness: 0.14 * s,
        bevelSize: 0.12 * s,
        bevelSegments: 3,
      });
      canGeo.rotateX(Math.PI / 2);
      const canMesh = new THREE.Mesh(canGeo, nickelMat);
      canMesh.position.y = padDepth + baseH + canH * 0.92;
      canMesh.castShadow = true;
      partOutGroup.add(canMesh);

      const freqMatch = (component.name || '').match(/(\d+(?:\.\d+)?)\s*(?:MHZ|KHZ)/i);
      const labelTxt = freqMatch ? `${Number(freqMatch[1]).toFixed(freqMatch[1].includes('.') ? 3 : 0)}` : '24.000';
      const lblTex = registerTex(createMarkingTexture(labelTxt, '', { bg: '#e2e8f0', fg: '#334155', accent: '#64748b', showPin1Dot: false }));
      const lblMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(bodyW * 0.56, bodyD * 0.44),
        new THREE.MeshStandardMaterial({ map: lblTex, roughness: 0.35, metalness: 0.42, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -1 })
      );
      lblMesh.rotation.x = -Math.PI / 2;
      lblMesh.position.y = padDepth + baseH + canH * 0.94 + 0.14 * s;
      partOutGroup.add(lblMesh);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = Math.max(0.03, pad.width * s);
        const ph = Math.max(0.03, pad.height * s);
        if (isHc49Smd || pad.type === 'smd') {
          addRoundedPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
          const leg = new THREE.Mesh(new THREE.BoxGeometry(Math.min(pw * 0.72, 1.8 * s), 0.16 * s, Math.min(ph * 0.42, 0.7 * s)), nickelMat);
          leg.position.set(px, padDepth + 0.08 * s, pz);
          partOutGroup.add(leg);
        } else {
          const drillR = Math.max(0.02, Math.min(pw, ph) * 0.28);
          const ringDepth = Math.max(padDepth * 1.25, 0.003);
          const tGeo = createRoundedCopperPadGeometry(pw, ph, ringDepth, pw / 2, false, { kind: 'round', radius: drillR });
          const pm = new THREE.Mesh(tGeo, goldPadMat);
          pm.position.set(px, 0, pz);
          targetGroup.add(pm);
          const bm = new THREE.Mesh(tGeo, goldPadMat);
          bm.position.set(px, -(boardThicknessWorld + ringDepth + 0.001), pz);
          targetGroup.add(bm);
          const hw = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + ringDepth * 2 + 0.004, 12, 1, true), barrelMat);
          hw.position.set(px, -boardThicknessWorld / 2, pz);
          targetGroup.add(hw);
          const pinH = boardThicknessWorld + 2.8 * s;
          const pinMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.22 * s, pinH, 10), leadMat);
          pinMesh.position.set(px, 0.2 * s - pinH / 2, pz);
          partOutGroup.add(pinMesh);
        }
      });
      return;
    }

    if (isCyl) {
      const r = Math.max(0.55 * s, (Math.min(D, E) / 2) * s);
      const cylH = Math.max(3.6 * s, H * s);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, cylH * 0.88, 22), nickelMat);
      body.position.y = padDepth + 0.65 * s + cylH * 0.44;
      body.castShadow = true;
      partOutGroup.add(body);
      const plug = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, cylH * 0.14, 22), darkInsMat);
      plug.position.y = padDepth + 0.65 * s + cylH * 0.06;
      partOutGroup.add(plug);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = Math.max(0.03, pad.width * s);
        const ph = Math.max(0.03, pad.height * s);
        const drillR = Math.max(0.018, Math.min(pw, ph) * 0.28);
        const ringDepth = Math.max(padDepth * 1.25, 0.003);
        const tGeo = createRoundedCopperPadGeometry(pw, ph, ringDepth, pw / 2, false, { kind: 'round', radius: drillR });
        const pm = new THREE.Mesh(tGeo, goldPadMat);
        pm.position.set(px, 0, pz);
        targetGroup.add(pm);
        const bm = new THREE.Mesh(tGeo, goldPadMat);
        bm.position.set(px, -(boardThicknessWorld + ringDepth + 0.001), pz);
        targetGroup.add(bm);
        const hw = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, boardThicknessWorld + ringDepth * 2 + 0.004, 12, 1, true), barrelMat);
        hw.position.set(px, -boardThicknessWorld / 2, pz);
        targetGroup.add(hw);
        const pinH = boardThicknessWorld + 3.0 * s;
        const pinMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * s, 0.14 * s, pinH, 8), leadMat);
        pinMesh.position.set(px, 0.7 * s - pinH / 2, pz);
        partOutGroup.add(pinMesh);
      });
      return;
    }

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
    const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.96, bodyH * 0.44, bodyD * 0.96), darkInsMat);
    baseMesh.position.y = padDepth + (bodyH * 0.44) / 2;
    baseMesh.castShadow = true;
    partOutGroup.add(baseMesh);

    const lidWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.34, metalness: 0.22 });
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
    // Footprint E: tight rectangle silkscreen matching exact connector body & pads
    const sTh = Math.max(0.014, 0.16 * s);
    addSilkSeg(-bodyW / 2, -bodyD / 2, bodyW / 2, -bodyD / 2, sTh);
    addSilkSeg(bodyW / 2, -bodyD / 2, bodyW / 2, bodyD / 2, sTh);
    addSilkSeg(bodyW / 2, bodyD / 2, -bodyW / 2, bodyD / 2, sTh);
    addSilkSeg(-bodyW / 2, bodyD / 2, -bodyW / 2, -bodyD / 2, sTh);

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
      addRoundedPad(
        px,
        pz,
        pw,
        ph,
        Boolean(pad.isThermalPad || pad.shape === 'chamfer_rect'),
        pad.cornerRadius ? pad.cornerRadius * s : undefined,
        pad.shape === 'chamfer_rect' && !pad.isThermalPad
      );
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
      addRoundedPad(
        px,
        pz,
        pw,
        ph,
        Boolean(pad.isThermalPad || pad.shape === 'chamfer_rect'),
        pad.cornerRadius ? pad.cornerRadius * s : undefined,
        pad.shape === 'chamfer_rect' && !pad.isThermalPad
      );

      if (!pad.isThermalPad) {
        const isHoriz = pw >= ph;
        const termH = Math.max(0.016, Math.min(0.18 * s, bodyH * 0.18));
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
          const fh = Math.min(0.36 * s, bodyH * 0.40);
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
      const lw = Math.max(0.015, Math.min(0.36 * s, (isHoriz ? ph : pw) * 0.54));
      const qfpThickScale = Math.max(0.38, Math.min(0.85, bodyH / Math.max(0.1, 0.62 * s)));
      addGullWing(side, isHoriz ? pz : px, sideHalf, span, lw, liftY + bodyH * 0.42, qfpThickScale);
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
    const pitchMm = dims?.e ?? 2.54;
    const allZ = pads.map(p => p.y);
    const pinSpanMm = allZ.length >= 2 ? Math.max(...allZ) - Math.min(...allZ) : Math.max(pitchMm, E - 2.3);
    const bodyDmm = isToPkg ? E : Math.max(E, pinSpanMm + Math.max(2.0, pitchMm * 0.88));
    const bodyW = Math.max(2.5 * s, D * s * 0.92);
    const bodyD = Math.max(3.5 * s, bodyDmm * s);
    const bodyH = Math.max(1.4 * s, H * s * 0.94);
    const botY = 0.72 * s;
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
  // Unify SOT-223, SOT-23, SOT-23-6 body size & height compactly and remove top text names
  const isUnifiedSot = isSot && (pkgUpper.includes('SOT-23') || pkgUpper.includes('SOT-223'));
  const D = isUnifiedSot ? 1.6 : (dims?.D ?? (isSot ? 1.6 : isSop ? 5.3 : 3.9));
  const E = isUnifiedSot ? 2.9 : (dims?.E ?? (isSot ? 2.9 : isSop ? 5.2 : 4.9));
  const H = isUnifiedSot ? 0.92 : (dims?.H ?? (isTssop ? 0.78 : isSot ? 1.0 : isSop ? 1.85 : 1.65));
  const bodyW = Math.max(0.75 * s, D * s);
  const bodyD = Math.max(1.0 * s, E * s * 0.9);
  const bodyH = isTssop || isUnifiedSot
    ? Math.max(0.30 * s, H * s * 0.68)
    : Math.max(0.50 * s, H * s * (isSot ? 0.85 : 1.05));
  const botY = isTssop || isUnifiedSot ? 0.06 * s : 0.22 * s;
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
      const tabThickness = Math.max(0.032, 0.36 * s);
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
    const innerFootReach = Math.abs(px) + pw * 0.22;
    const span = Math.max(0.24 * s, innerFootReach - bodyW / 2);
    const lw = Math.max(0.016, Math.min(0.42 * s, ph * 0.50));
    addGullWing(side, pz, bodyW / 2, span, lw, waistY, isSoic ? 1.6 : 1);
  });

  addEpoxyBody(bodyW, bodyH, bodyD, botY, {
    orientLengthwise: !isSot,
    slanted: !isSot,
    slopeRatio: 0.08,
    slopeRatioZ: 0.022,
    cornerChamfer: 0,
    hideMarking: false,
  });
}
