import * as THREE from 'three';

/**
 * High-resolution CanvasTexture for 0.36" 7-segment display top face:
 * matte black lens with tapered hexagonal light-gray unlit segments + decimal points.
 */
export function createSevenSegmentTexture(digits: number): THREE.CanvasTexture {
  const safeDigits = Math.max(1, Math.min(6, Math.round(digits)));
  const cellW = 240;
  const h = 420;
  const w = Math.max(280, cellW * safeDigits + 40);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Matte black face
  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, w, h);

  // Subtle dark bezel inner tone
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  const drawHSeg = (cx: number, cy: number, len: number, thick: number) => {
    const hw = len / 2;
    const ht = thick / 2;
    ctx.beginPath();
    ctx.moveTo(cx - hw + ht, cy - ht);
    ctx.lineTo(cx + hw - ht, cy - ht);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx + hw - ht, cy + ht);
    ctx.lineTo(cx - hw + ht, cy + ht);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
    ctx.fill();
  };

  const drawVSeg = (cx: number, cy: number, len: number, thick: number) => {
    const hh = len / 2;
    const ht = thick / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + ht, cy - hh + ht);
    ctx.lineTo(cx + ht, cy + hh - ht);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - ht, cy + hh - ht);
    ctx.lineTo(cx - ht, cy - hh + ht);
    ctx.closePath();
    ctx.fill();
  };

  ctx.fillStyle = '#d1d5db';
  const segLenH = 98;
  const segLenV = 112;
  const thick = 26;
  const gap = 8;

  for (let i = 0; i < safeDigits; i++) {
    const baseCx = 20 + i * cellW + cellW * 0.44;
    const cy = h * 0.5;
    const topY = cy - segLenV - gap * 0.7;
    const botY = cy + segLenV + gap * 0.7;
    const leftX = baseCx - segLenH / 2 - gap * 0.5;
    const rightX = baseCx + segLenH / 2 + gap * 0.5;

    ctx.save();
    // Slight classic 7-segment forward italic slant
    ctx.translate(baseCx, cy);
    ctx.transform(1, 0, -0.11, 1, 0, 0);
    ctx.translate(-baseCx, -cy);

    // a, g, d
    drawHSeg(baseCx, topY, segLenH, thick);
    drawHSeg(baseCx, cy, segLenH, thick);
    drawHSeg(baseCx, botY, segLenH, thick);
    // f, b, e, c
    drawVSeg(leftX, (topY + cy) / 2, segLenV, thick);
    drawVSeg(rightX, (topY + cy) / 2, segLenV, thick);
    drawVSeg(leftX, (cy + botY) / 2, segLenV, thick);
    drawVSeg(rightX, (cy + botY) / 2, segLenV, thick);

    // Decimal point (DP)
    ctx.beginPath();
    ctx.arc(rightX + 34, botY - 4, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * High-resolution CanvasTexture for SMT Aluminum Electrolytic Capacitor circular top cap:
 * brushed silver top with black polarity crescent on negative (-X) side and stamped value/voltage/VT marking.
 */
export function createSmdAluCapTopTexture(componentName: string): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const r = size / 2;

  // Radial brushed aluminum sheen
  const grad = ctx.createRadialGradient(r * 0.85, r * 0.78, 20, r, r, r);
  grad.addColorStop(0, '#eef2f6');
  grad.addColorStop(0.75, '#cfd6df');
  grad.addColorStop(1, '#aeb7c2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Clip circular face
  ctx.save();
  ctx.beginPath();
  ctx.arc(r, r, r - 6, 0, Math.PI * 2);
  ctx.clip();

  // Black polarity crescent on the negative (-X / left) side
  ctx.fillStyle = '#0f1419';
  ctx.beginPath();
  ctx.arc(r, r, r, Math.PI * 0.56, Math.PI * 1.44, false);
  ctx.lineTo(r - r * 0.42, r - r * 0.91);
  ctx.lineTo(r - r * 0.42, r + r * 0.91);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Extract capacitance, voltage, and series text dynamically from name (e.g. C_ALU_220uF_25V_VT)
  const capMatch = componentName.match(/(\d+(?:\.\d+)?)\s*u?F/i);
  const voltMatch = componentName.match(/(\d+)\s*V/i);
  const line1 = capMatch ? capMatch[1] : '220';
  const line2 = voltMatch ? `${voltMatch[1]}V` : '25V';
  const line3 = 'VT';

  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 104px serif';
  ctx.fillText(line1, r + 58, r - 92);
  ctx.font = 'bold 92px serif';
  ctx.fillText(line2, r + 58, r + 6);
  ctx.font = 'bold 88px serif';
  ctx.fillText(line3, r + 58, r + 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * CanvasTexture for 1028A 188% power-bank LED module display (matches photo):
 * matte black face with pale yellow-green unlit "188" digits, lightning bolt, and "%".
 */
export function createPowerBank188Texture(): THREE.CanvasTexture {
  const w = 512;
  const h = 340;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  const drawHSeg = (cx: number, cy: number, len: number, thick: number) => {
    const hw = len / 2;
    const ht = thick / 2;
    ctx.beginPath();
    ctx.moveTo(cx - hw + ht, cy - ht);
    ctx.lineTo(cx + hw - ht, cy - ht);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx + hw - ht, cy + ht);
    ctx.lineTo(cx - hw + ht, cy + ht);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
    ctx.fill();
  };

  const drawVSeg = (cx: number, cy: number, len: number, thick: number) => {
    const hh = len / 2;
    const ht = thick / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + ht, cy - hh + ht);
    ctx.lineTo(cx + ht, cy + hh - ht);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - ht, cy + hh - ht);
    ctx.lineTo(cx - ht, cy - hh + ht);
    ctx.closePath();
    ctx.fill();
  };

  // Pale yellow-green unlit phosphor segments matching 1028A photo
  ctx.fillStyle = '#dce6a8';
  const segLenH = 68;
  const segLenV = 82;
  const thick = 22;
  const gap = 6;
  const cy = h * 0.5;
  const topY = cy - segLenV - gap * 0.6;
  const botY = cy + segLenV + gap * 0.6;

  // Half-digit "1" on the left
  ctx.save();
  ctx.translate(68, cy);
  ctx.transform(1, 0, -0.11, 1, 0, 0);
  ctx.translate(-68, -cy);
  drawVSeg(68, (topY + cy) / 2, segLenV, thick);
  drawVSeg(68, (cy + botY) / 2, segLenV, thick);
  ctx.restore();

  // Two full "8" digits
  [172, 304].forEach(baseCx => {
    ctx.save();
    ctx.translate(baseCx, cy);
    ctx.transform(1, 0, -0.11, 1, 0, 0);
    ctx.translate(-baseCx, -cy);
    const leftX = baseCx - segLenH / 2 - gap * 0.4;
    const rightX = baseCx + segLenH / 2 + gap * 0.4;
    drawHSeg(baseCx, topY, segLenH, thick);
    drawHSeg(baseCx, cy, segLenH, thick);
    drawHSeg(baseCx, botY, segLenH, thick);
    drawVSeg(leftX, (topY + cy) / 2, segLenV, thick);
    drawVSeg(rightX, (topY + cy) / 2, segLenV, thick);
    drawVSeg(leftX, (cy + botY) / 2, segLenV, thick);
    drawVSeg(rightX, (cy + botY) / 2, segLenV, thick);
    ctx.restore();
  });

  // Lightning bolt icon (top right)
  ctx.beginPath();
  ctx.moveTo(432, 66);
  ctx.lineTo(400, 126);
  ctx.lineTo(426, 126);
  ctx.lineTo(408, 178);
  ctx.lineTo(454, 110);
  ctx.lineTo(426, 110);
  ctx.closePath();
  ctx.fill();

  // Percentage symbol "%" (bottom right)
  ctx.font = 'bold 90px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('%', 430, 238);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * CanvasTexture for shielded molded composite SMD power inductor top face (e.g. "2R2").
 */
export function createMoldedInductorTopTexture(marking: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#8b8a87';
  ctx.fillRect(0, 0, size, size);

  // Subtle granular iron-powder molded finish
  for (let i = 0; i < 1600; i++) {
    const x = (i * 73) % size;
    const y = (i * 137 + Math.floor(i / 4) * 19) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = '#2d3138';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 88px sans-serif';
  ctx.fillText(marking, size / 2, size / 2 + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * CanvasTexture for horizontal THT axial resistor body with color bands.
 * Mapped onto a CylinderGeometry aligned along the X axis (UV u=circumference, v=length).
 */
export function createAxialResistorTexture(bodyHex: string, bandColors: string[]): THREE.CanvasTexture {
  const w = 128;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bodyHex;
  ctx.fillRect(0, 0, w, h);

  // Slight glossy highlight variation along body
  const bandPositions = [0.22, 0.36, 0.50, 0.74];
  const bandHeights = [0.065, 0.065, 0.065, 0.062];
  bandColors.slice(0, 4).forEach((color, idx) => {
    const y = bandPositions[idx] * h;
    const bh = bandHeights[idx] * h;
    ctx.fillStyle = color;
    ctx.fillRect(0, y - bh / 2, w, bh);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * CanvasTexture for horizontal THT axial diode body:
 * matte black epoxy with prominent white/silver cathode band at one end and part marking.
 */
export function createAxialDiodeTexture(marking: string): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181a1f';
  ctx.fillRect(0, 0, w, h);

  // Prominent white/silver-gray cathode strip on left (y = 0..20% along rotated cylinder)
  // Note: CylinderGeometry rotated around Z maps UV.y along X; keep band at low v (top of canvas).
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 18, w, 34);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 26, w, 14);

  // Light gray laser-etched marking rotated to run along cylinder axis
  ctx.save();
  ctx.fillStyle = '#9ca3af';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(marking, w * 0.25, h * 0.62);
  ctx.fillText(marking, w * 0.75, h * 0.62);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * CanvasTexture for CBB21 reddish-orange dipped polypropylene film capacitor face.
 */
export function createCbb21Texture(line1: string, line2: string): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#ef4426');
  grad.addColorStop(0.5, '#dc321b');
  grad.addColorStop(1, '#b92613');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 74px sans-serif';
  ctx.fillText(line1, w / 2, h * 0.36);
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(line2, w / 2, h * 0.62);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Transparent-background CanvasTexture for CBB21 printed white ink markings
 * so there is zero rectangular seam against the glossy dipped pillow body.
 */
export function createCbb21LabelTexture(line1: string, line2: string): THREE.CanvasTexture {
  const w = 512;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 84px sans-serif';
  ctx.fillText(line1, w / 2, h * 0.34);
  ctx.font = 'bold 70px sans-serif';
  ctx.fillText(line2, w / 2, h * 0.66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * CanvasTexture for ceramic disk capacitor face marking (transparent background).
 */
export function createDiskCapLabelTexture(code: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.fillStyle = '#1f130a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 116px sans-serif';
  ctx.fillText(code, size / 2, size / 2 + 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * CanvasTexture for golden-yellow SMT molded tantalum capacitor top face (e.g. "107 / 16V").
 * Orange-brown positive (+) anode polarity bar is placed on the -X (left / pad 1) edge.
 */
export function createTantalumTopTexture(code: string, volts: string): THREE.CanvasTexture {
  const w = 512;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich golden-yellow molded epoxy base
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#f0b829');
  grad.addColorStop(0.5, '#e8a81c');
  grad.addColorStop(1, '#d99612');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Orange-brown positive (+) anode bar along -X (left side)
  ctx.fillStyle = '#9a4710';
  ctx.fillRect(0, 0, 72, h);

  // Subtle laser-etched brown-orange capacitance code & voltage
  ctx.fillStyle = '#8b3e0d';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 104px sans-serif';
  ctx.fillText(code, w * 0.56, h * 0.34);
  ctx.font = 'bold 82px sans-serif';
  ctx.fillText(volts, w * 0.56, h * 0.69);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * High-resolution sleeve texture for radial THT polarized electrolytic capacitors.
 * Deep satin black jacket with silver-gray negative stripe containing dark boxed "−" glyphs
 * positioned at u = 0.75 (-X, negative pad side) and crisp repeated capacitance/voltage text.
 */
export function createElectrolyticSleeveTexture(capText: string, voltText: string): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Deep satin black PVC heat-shrink jacket
  ctx.fillStyle = '#15181e';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical sheen bands
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0.03)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.0)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.0)');
  grad.addColorStop(1, 'rgba(255,255,255,0.03)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Silver-gray negative polarity band centered around u = 0.75 (x = 768 => -X on Lathe/Cylinder seam)
  const stripeX = 688;
  const stripeW = 136;
  ctx.fillStyle = '#b6beca';
  ctx.fillRect(stripeX, 0, stripeW, h);

  // Dark boxed minus symbols matching real Nichicon/Rubycon electrolytic sleeves
  const boxW = 76;
  const boxH = 74;
  for (let i = 0; i < 4; i++) {
    const cy = 68 + i * 124;
    const bx = stripeX + (stripeW - boxW) / 2;
    const by = cy - boxH / 2;
    ctx.strokeStyle = '#15181e';
    ctx.lineWidth = 7;
    ctx.strokeRect(bx, by, boxW, boxH);
    ctx.fillStyle = '#15181e';
    ctx.fillRect(bx + 18, cy - 6, boxW - 36, 12);
  }

  // Repeated crisp white capacitance + voltage labels around circumference (front + back)
  ctx.fillStyle = '#e5e9f0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  [210, 460].forEach(cx => {
    ctx.font = 'bold 62px sans-serif';
    ctx.fillText(capText, cx, h * 0.34);
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(voltText, cx, h * 0.56);
    ctx.font = 'bold 34px sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('105°C', cx, h * 0.78);
    ctx.fillStyle = '#e5e9f0';
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Radial brushed silver aluminum top vent cap texture with crisp stamped K/cross score lines.
 */
export function createElectrolyticTopVentTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const r = size / 2;

  const grad = ctx.createRadialGradient(r * 0.85, r * 0.8, 12, r, r, r);
  grad.addColorStop(0, '#f1f5f9');
  grad.addColorStop(0.65, '#cbd5e1');
  grad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric lathe rings
  ctx.strokeStyle = 'rgba(100,116,139,0.22)';
  ctx.lineWidth = 2;
  for (let rr = 24; rr < r - 6; rr += 16) {
    ctx.beginPath();
    ctx.arc(r, r, rr, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Scored X/cross explosion vent lines
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(42, r);
  ctx.lineTo(size - 42, r);
  ctx.moveTo(r, 42);
  ctx.lineTo(r, size - 42);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Translucent orange-amber DO-41 glass Zener diode sleeve texture (matches 1N47xxA photo).
 * Prominent jet-black cathode ring band is placed at the low-v end (-X, Pin 1 Cathode).
 */
export function createZenerGlassTexture(marking: string): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich orange-amber translucent glass envelope base
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#c2410c');
  grad.addColorStop(0.28, '#ea580c');
  grad.addColorStop(0.55, '#f97316');
  grad.addColorStop(0.82, '#c2410c');
  grad.addColorStop(1, '#9a3412');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle internal glass highlight & darker inner silicon shadow bands
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, h * 0.42, w, h * 0.16);

  // Prominent jet-black cathode band on left (low v => -X when cylinder rotated +90deg around Z)
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 14, w, 46);

  // Dark printed part marking (e.g. "4742A" or "12V") around both sides of cylinder
  ctx.fillStyle = '#18181b';
  ctx.font = 'bold 46px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(marking, w * 0.25, h * 0.62);
  ctx.fillText(marking, w * 0.75, h * 0.62);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Matte dark charcoal ferrite drum-core top cap texture with embossed/laser-etched code (e.g. "220").
 */
export function createDrumInductorTopTexture(marking: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2d2f36';
  ctx.fillRect(0, 0, size, size);

  // Fine sintered ferrite grain
  for (let i = 0; i < 1800; i++) {
    const x = (i * 89) % size;
    const y = (i * 151 + Math.floor(i / 5) * 17) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.10)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Embossed darker center text with subtle light bevel rim (matches Image 2 "220")
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 96px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillText(marking, size / 2 + 2, size / 2 + 4);
  ctx.fillStyle = '#0f1014';
  ctx.fillText(marking, size / 2, size / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Blue Metal Oxide Varistor (MOV) front marking decal (matches JEC / 10D / 471K reference).
 */
export function createMovLabelTexture(sizeCode: string, ratingCode = '471K'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = '#0f172a';
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Factory mark header
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('JEC', size / 2, 68);

  // Boxed disc size & voltage rating row
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 94, 84, 46);
  ctx.strokeRect(126, 94, 94, 46);
  ctx.font = 'bold 28px monospace';
  ctx.fillText(sizeCode, 78, 118);
  ctx.fillText(ratingCode, 173, 118);

  // Safety agency marks
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('RU', 78, 168);
  ctx.beginPath();
  ctx.ellipse(174, 168, 38, 18, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('CQC', 174, 169);
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('TÜV', 90, 206);
  ctx.font = 'bold 18px monospace';
  ctx.fillText('20/06', 176, 206);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Bourns 3296 / 3362 blue cermet trimmer potentiometer side marking texture.
 */
export function createTrimmerLabelTexture(modelCode = '3296', resText = '103'): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2b6cb0';
  ctx.fillRect(0, 0, w, h);

  // Subtle plastic grain
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % w;
    const y = (i * 137) % h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = '#dbeafe';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('BOURNS', w / 2, 66);
  ctx.font = 'bold 38px monospace';
  ctx.fillText(`${modelCode}  ${resText}`, w / 2, 118);

  // Schematic zigzag wiper diagram
  ctx.strokeStyle = '#dbeafe';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(48, 174);
  ctx.lineTo(82, 174);
  ctx.lineTo(94, 158);
  ctx.lineTo(108, 190);
  ctx.lineTo(122, 158);
  ctx.lineTo(136, 190);
  ctx.lineTo(150, 158);
  ctx.lineTo(164, 190);
  ctx.lineTo(176, 174);
  ctx.lineTo(208, 174);
  ctx.stroke();

  // Wiper arrow down to pin 2
  ctx.beginPath();
  ctx.moveTo(128, 140);
  ctx.lineTo(128, 198);
  ctx.stroke();
  ctx.font = 'bold 26px monospace';
  ctx.fillText('3', 32, 174);
  ctx.fillText('1', 224, 174);
  ctx.fillText('2', 128, 222);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}



