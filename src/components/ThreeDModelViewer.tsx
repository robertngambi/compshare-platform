import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ZoomIn, ZoomOut, RotateCcw, Play, Pause, Eye, EyeOff } from 'lucide-react';
import { ElectronicComponent } from '../types';
import { resolveComponentTaxonomy } from '../utils/componentClassifier';
import { isSmdToPackage } from '../utils/packageLibrary';

interface ThreeDModelViewerProps {
  component: ElectronicComponent;
  zoomLevel?: number;
}

function createMarkingTexture(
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
    ctx.arc(opts.orientLengthwise ? 112 : 68, opts.orientLengthwise ? 74 : 68, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = opts.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cleanTitle = (title || 'IC').slice(0, 14);

  if (opts.orientLengthwise) {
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

function createFilletedBoxGeometry(w: number, h: number, d: number, filletR: number): THREE.ExtrudeGeometry {
  const safeW = Math.max(0.01, w);
  const safeH = Math.max(0.01, h);
  const safeD = Math.max(0.01, d);
  const maxR = Math.min(safeW * 0.42, safeD * 0.42);
  const outerR = Math.max(0.004, Math.min(filletR, maxR));
  const bevel = Math.min(safeH * 0.12, safeW * 0.05, safeD * 0.08, outerR * 0.35);
  const hw = Math.max(0.004, safeW / 2 - bevel);
  const hd = Math.max(0.004, safeD / 2 - bevel);
  const r = Math.min(Math.max(0.002, outerR - bevel), hw * 0.85, hd * 0.85);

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

  const coreDepth = Math.max(0.004, safeH - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: bevel > 0.001,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -coreDepth / 2);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export const ThreeDModelViewer: React.FC<ThreeDModelViewerProps> = ({ component }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [isRotating, setIsRotating] = useState(true);
  const isRotatingRef = useRef(true);
  const [showChip, setShowChip] = useState(true);
  const showChipRef = useRef(true);
  const [zoom, setZoom] = useState(1);
  const controlsRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    modelGroup: THREE.Group;
    chipGroup: THREE.Group;
    isMouseDown: boolean;
    prevMousePos: { x: number; y: number };
  } | null>(null);

  useEffect(() => {
    isRotatingRef.current = isRotating;
  }, [isRotating]);

  useEffect(() => {
    showChipRef.current = showChip;
    if (controlsRef.current?.chipGroup) {
      controlsRef.current.chipGroup.visible = showChip;
    }
  }, [showChip]);

  const taxonomy = resolveComponentTaxonomy(component);
  const formFactor = component.formFactor || taxonomy.formFactor;
  const isModuleShielded = formFactor === 'module_shielded';
  const isBgaCpuX64 = formFactor === 'bga_cpu_x64' || Boolean(component.isCpuOrX64 && taxonomy.isCpuOrX64);
  const isBgaBareDie = formFactor === 'bga_bare_die' && !isBgaCpuX64;

  const pkg = component.packageType || 'SOIC-8';
  const pkgUpper = pkg.toUpperCase();
  const fam = component.packageSpec?.family;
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
  const isToPackage =
    !isModuleShielded &&
    (fam === 'TO' || pkgUpper.startsWith('TO-'));
  const isSmdTo = isToPackage && isSmdToPackage(pkgUpper);
  const isThtTo = isToPackage && !isSmdTo;
  const isDip =
    !isModuleShielded &&
    !isToPackage &&
    (pkgUpper.includes('DIP') || fam === 'DIP' || fam === 'SDIP');
  const isSil =
    !isModuleShielded &&
    (fam === 'SIL' || pkgUpper.startsWith('SIL') || pkgUpper.includes('HDR-1X') || pkgUpper.includes('PINHEAD-1X'));
  const isCap =
    !isModuleShielded &&
    !isCapPol &&
    !isCapDisk &&
    (fam === 'CAP' || pkgUpper.startsWith('CAP') || /^C_?0(201|402|603|805|1206|1812)/i.test(pkgUpper));
  const isRes =
    !isModuleShielded &&
    (fam === 'RES' || pkgUpper.startsWith('RES') || /^R_?0(1005|201|402|603|805|1206|2010|2512)/i.test(pkgUpper));
  const isXtal =
    !isModuleShielded &&
    (fam === 'XTAL' || pkgUpper.includes('XTAL') || pkgUpper.includes('CRYSTAL') || pkgUpper.includes('3225') || pkgUpper.includes('5032'));
  const isSot = !isModuleShielded && (pkgUpper.includes('SOT') || fam === 'SOT');
  const isSoic =
    !isModuleShielded && (fam === 'SOIC' || (pkgUpper.includes('SOIC') && !pkgUpper.includes('TSSOP') && !pkgUpper.includes('SSOP')));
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

  useEffect(() => {
    if (!mountRef.current) return;
    const container = mountRef.current;
    const width = container.clientWidth || 280;
    const height = container.clientHeight || 240;

    // 1. Scene & Camera (Whiter studio background for high component & dark PCB contrast)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeef2f7);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(5.2, 4.2, 6.2);
    camera.lookAt(0, 0, 0);

    // 2. Renderer + Software-GL detection + PMREM RoomEnvironment
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Softpipe/i.test(rendererStr);

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const pmremTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = pmremTarget.texture;
    roomEnv.dispose();

    // 3. Studio Lights (Balanced bright sky + cool ground + key + fill + under + rim)
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.3);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffcf5, 1.85);
    keyLight.position.set(6, 11, 8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.78);
    fillLight.position.set(0, 4, 9);
    scene.add(fillLight);

    const underLight = new THREE.DirectionalLight(0xcbd5e1, 0.42);
    underLight.position.set(2, -6, 3);
    scene.add(underLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.58);
    rimLight.position.set(-6, 5, -6);
    scene.add(rimLight);

    // 4. Root Group -> PCB Footprint Board Group + Toggleable Chip Package Group
    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    const pcbGroup = new THREE.Group();
    const chipGroup = new THREE.Group();
    chipGroup.visible = showChipRef.current;
    modelGroup.add(pcbGroup);
    modelGroup.add(chipGroup);

    const texturesToDispose: THREE.Texture[] = [];
    const maxAniso = renderer.capabilities.getMaxAnisotropy?.() || 1;
    const registerTex = (t: THREE.CanvasTexture) => {
      t.anisotropy = Math.min(4, maxAniso);
      texturesToDispose.push(t);
      return t;
    };

    const goldPadMat = new THREE.MeshStandardMaterial({
      color: 0xd99b1e,
      roughness: 0.22,
      metalness: 0.88,
    });
    const drillMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const leadMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.18,
      metalness: 0.92,
    });
    const solderMat = new THREE.MeshStandardMaterial({
      color: 0xcfd4dc,
      roughness: 0.15,
      metalness: 0.95,
    });
    const epoxySideMat = new THREE.MeshStandardMaterial({
      color: 0x1e232b,
      roughness: 0.52,
      metalness: 0.16,
    });
    const epoxyBottomMat = new THREE.MeshStandardMaterial({
      color: 0x161a21,
      roughness: 0.6,
      metalness: 0.12,
    });
    const silkLineMat = new THREE.LineBasicMaterial({ color: 0xffffff });
    const silkDotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });

    const dims = component.packageSpec?.dimensions;

    const PCB_THICKNESS = 0.36;

    const addGreenPcbBoard = (
      pcbW: number,
      pcbD: number,
      holes: Array<{ x: number; z: number; radius: number }> = []
    ) => {
      const pcbMat = new THREE.MeshStandardMaterial({ color: 0x072914, roughness: 0.38, metalness: 0.14 });
      if (holes.length === 0) {
        const pcb = new THREE.Mesh(
          new THREE.BoxGeometry(pcbW, PCB_THICKNESS, pcbD),
          pcbMat
        );
        pcb.position.y = -PCB_THICKNESS / 2;
        pcb.receiveShadow = true;
        pcbGroup.add(pcb);
        return;
      }

      const hw = pcbW / 2;
      const hd = pcbD / 2;
      const shape = new THREE.Shape();
      shape.moveTo(-hw, -hd);
      shape.lineTo(hw, -hd);
      shape.lineTo(hw, hd);
      shape.lineTo(-hw, hd);
      shape.closePath();

      holes.forEach(h => {
        if (Math.abs(h.x) < hw - h.radius && Math.abs(h.z) < hd - h.radius) {
          const hp = new THREE.Path();
          hp.absarc(h.x, -h.z, Math.max(0.015, h.radius), 0, Math.PI * 2, true);
          shape.holes.push(hp);
        }
      });

      const ext = new THREE.ExtrudeGeometry(shape, {
        depth: PCB_THICKNESS,
        bevelEnabled: false,
        curveSegments: 14,
      });
      ext.rotateX(-Math.PI / 2);
      ext.translate(0, -PCB_THICKNESS, 0);
      const pcb = new THREE.Mesh(ext, pcbMat);
      pcb.receiveShadow = true;
      pcbGroup.add(pcb);

      // Plated open-ended copper barrel walls inside every hole
      const wallMat = new THREE.MeshStandardMaterial({
        color: 0xd99b1e,
        roughness: 0.24,
        metalness: 0.86,
        side: THREE.DoubleSide,
      });
      holes.forEach(h => {
        const barrel = new THREE.Mesh(
          new THREE.CylinderGeometry(h.radius, h.radius, PCB_THICKNESS + 0.02, 14, 1, true),
          wallMat
        );
        barrel.position.set(h.x, -PCB_THICKNESS / 2, h.z);
        pcbGroup.add(barrel);
      });
    };

    const addSilkscreenBrackets = (bodyW: number, bodyD: number, dotOffsetScale = 0.18) => {
      const bW = bodyW / 2;
      const bD = bodyD / 2;
      const arm = Math.min(bW, bD) * 0.24;
      const corners = [
        [new THREE.Vector3(-bW, 0.015, -bD + arm), new THREE.Vector3(-bW, 0.015, -bD), new THREE.Vector3(-bW + arm, 0.015, -bD)],
        [new THREE.Vector3(bW - arm, 0.015, -bD), new THREE.Vector3(bW, 0.015, -bD), new THREE.Vector3(bW, 0.015, -bD + arm)],
        [new THREE.Vector3(-bW, 0.015, bD - arm), new THREE.Vector3(-bW, 0.015, bD), new THREE.Vector3(-bW + arm, 0.015, bD)],
        [new THREE.Vector3(bW - arm, 0.015, bD), new THREE.Vector3(bW, 0.015, bD), new THREE.Vector3(bW, 0.015, bD - arm)],
      ];
      corners.forEach(pts => {
        pcbGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), silkLineMat));
      });

      const pcbDot = new THREE.Mesh(new THREE.CircleGeometry(0.095, 16), silkDotMat);
      pcbDot.rotation.x = -Math.PI / 2;
      pcbDot.position.set(-bW - dotOffsetScale, 0.018, -bD + 0.28);
      pcbGroup.add(pcbDot);
    };

    const addSilkSeg = (x1: number, z1: number, x2: number, z2: number, thick = 0.04) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.002) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(len + thick * 0.35, 0.01, thick), silkDotMat);
      m.position.set((x1 + x2) / 2, 0.012, (z1 + z2) / 2);
      m.rotation.y = -Math.atan2(dz, dx);
      pcbGroup.add(m);
    };

    const getPadSilkBounds = (bw: number, bd: number, s: number) => {
      const pList = component.pads || [];
      const pMinX = pList.length ? Math.min(...pList.map(p => (p.x - p.width / 2) * s), -bw / 2) : -bw / 2;
      const pMaxX = pList.length ? Math.max(...pList.map(p => (p.x + p.width / 2) * s), bw / 2) : bw / 2;
      const pMinZ = pList.length ? Math.min(...pList.map(p => (p.y - p.height / 2) * s), -bd / 2) : -bd / 2;
      const pMaxZ = pList.length ? Math.max(...pList.map(p => (p.y + p.height / 2) * s), bd / 2) : bd / 2;
      return { pMinX, pMaxX, pMinZ, pMaxZ };
    };

    const addSilkStyleA = (bw: number, bd: number, s: number) => {
      const { pMinX, pMaxX, pMinZ, pMaxZ } = getPadSilkBounds(bw, bd, s);
      const padMargin = Math.max(0.06, 0.14 * s);
      const xL = pMinX - padMargin;
      const xR = pMaxX + padMargin;
      const yT = pMinZ - padMargin;
      const yB = pMaxZ + padMargin;
      const arm = Math.max(0.12, Math.min(0.42 * s, (xR - xL) * 0.24));
      const th = Math.max(0.032, 0.08 * s);
      addSilkSeg(xL + arm, yT, xL, yT, th);
      addSilkSeg(xL, yT, xL, yB, th);
      addSilkSeg(xL, yB, xL + arm, yB, th);
      addSilkSeg(xR - arm, yT, xR, yT, th);
      addSilkSeg(xR, yT, xR, yB, th);
      addSilkSeg(xR, yB, xR - arm, yB, th);
    };

    const addSilkStyleB = (bw: number, bd: number, s: number) => {
      const { pMinX, pMaxX, pMinZ, pMaxZ } = getPadSilkBounds(bw, bd, s);
      const padMargin = Math.max(0.06, 0.14 * s);
      const xL = pMinX - padMargin * 1.25;
      const xR = pMaxX + padMargin;
      const yT = pMinZ - padMargin;
      const yB = pMaxZ + padMargin;
      const arm = Math.max(0.12, Math.min(0.45 * s, (xR - xL) * 0.25));
      const th = Math.max(0.032, 0.08 * s);
      addSilkSeg(xL, yT - th * 0.3, xL, yB + th * 0.3, th * 2.2);
      addSilkSeg(xL, yT, xL + arm * 1.15, yT, th);
      addSilkSeg(xL, yB, xL + arm * 1.15, yB, th);
      addSilkSeg(xR - arm, yT, xR, yT, th);
      addSilkSeg(xR, yT, xR, yB, th);
      addSilkSeg(xR, yB, xR - arm, yB, th);
    };

    const addSilkStyleC = (bw: number, bd: number, s: number) => {
      const pList = component.pads || [];
      const sorted = [...pList].sort((a, b) => a.x - b.x);
      const leftInner = sorted[0] ? (sorted[0].x + sorted[0].width / 2) * s : -bw * 0.22;
      const rightInner = sorted[1] ? (sorted[1].x - sorted[1].width / 2) * s : bw * 0.22;
      const gapMid = (leftInner + rightInner) / 2;
      const barHalfW = Math.max(0.09, Math.abs(rightInner - leftInner) * 0.42);
      const zEdge = Math.max(bd / 2 + 0.1, ...pList.map(p => (Math.abs(p.y) + p.height / 2) * s + 0.09));
      const th = Math.max(0.035, 0.085 * s);
      addSilkSeg(gapMid - barHalfW, -zEdge, gapMid + barHalfW, -zEdge, th);
      addSilkSeg(gapMid - barHalfW, zEdge, gapMid + barHalfW, zEdge, th);
    };

    // Helper: double-bevel slanted molded epoxy body with optional 4-corner 45-degree chamfers (QFP / TQFP / LQFP)
    const createSlantedMoldedBodyGeometry = (
      waistW: number,
      waistD: number,
      bodyH: number,
      slopeX: number,
      slopeZ: number,
      cornerChamfer = 0
    ): THREE.BufferGeometry => {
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

      if (ch > 0.002) {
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
        const chTop = Math.max(0.001, ch * (tw / hw));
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

        // Top 8-sided cap (materialIndex = 2 -> topMat)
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

        // Bottom 8-sided cap (materialIndex = 3 -> epoxyBottomMat)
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

        // Upper & lower 8 slanted walls (4 main edges + 4 45-deg corner chamfers)
        for (let i = 0; i < 8; i++) {
          const n = (i + 1) % 8;
          const m0 = midRing[i];
          const m1 = midRing[n];
          const t0 = topRing[i];
          const t1 = topRing[n];
          const b0 = botRing[i];
          const b1 = botRing[n];

          pushQuad(
            [m0[0], yMid, m0[1]],
            [m1[0], yMid, m1[1]],
            [t1[0], yTop, t1[1]],
            [t0[0], yTop, t0[1]],
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
            0
          );

          pushQuad(
            [b0[0], yBot, b0[1]],
            [b1[0], yBot, b1[1]],
            [m1[0], yMid, m1[1]],
            [m0[0], yMid, m0[1]],
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
            0
          );
        }

        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        return geo;
      }

      // Top face (materialIndex = 2 -> topMat) with exact BoxGeometry +Y UV alignment
      pushQuad(
        [-tw, yTop, -td],
        [-tw, yTop, td],
        [tw, yTop, td],
        [tw, yTop, -td],
        [0, 1],
        [0, 0],
        [1, 0],
        [1, 1],
        2
      );

      // Bottom face (materialIndex = 3 -> epoxyBottomMat)
      pushQuad(
        [-tw, yBot, td],
        [-tw, yBot, -td],
        [tw, yBot, -td],
        [tw, yBot, td],
        [0, 1],
        [0, 0],
        [1, 0],
        [1, 1],
        3
      );

      // Upper 4 slanted walls (waist -> top)
      // Front (+Z), Back (-Z), Right (+X), Left (-X)
      pushQuad([-hw, yMid, hd], [hw, yMid, hd], [tw, yTop, td], [-tw, yTop, td], [0, 0], [1, 0], [1, 1], [0, 1], 0);
      pushQuad([hw, yMid, -hd], [-hw, yMid, -hd], [-tw, yTop, -td], [tw, yTop, -td], [0, 0], [1, 0], [1, 1], [0, 1], 0);
      pushQuad([hw, yMid, hd], [hw, yMid, -hd], [tw, yTop, -td], [tw, yTop, td], [0, 0], [1, 0], [1, 1], [0, 1], 0);
      pushQuad([-hw, yMid, -hd], [-hw, yMid, hd], [-tw, yTop, td], [-tw, yTop, -td], [0, 0], [1, 0], [1, 1], [0, 1], 0);

      // Lower 4 slanted walls (bottom -> waist)
      pushQuad([-tw, yBot, td], [tw, yBot, td], [hw, yMid, hd], [-hw, yMid, hd], [0, 0], [1, 0], [1, 1], [0, 1], 0);
      pushQuad([tw, yBot, -td], [-tw, yBot, -td], [-hw, yMid, -hd], [hw, yMid, -hd], [0, 0], [1, 0], [1, 1], [0, 1], 0);
      pushQuad([tw, yBot, td], [tw, yBot, -td], [hw, yMid, -hd], [hw, yMid, hd], [0, 0], [1, 0], [1, 1], [0, 1], 0);
      pushQuad([-tw, yBot, -td], [-tw, yBot, td], [-hw, yMid, hd], [-hw, yMid, -hd], [0, 0], [1, 0], [1, 1], [0, 1], 0);

      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    // Helper: solid black molded epoxy IC body (slanted double-bevel + optional 4-corner chamfers) + top laser marking
    const addCompactBlackEpoxyBody = (
      bodyW: number,
      bodyH: number,
      bodyD: number,
      bottomY: number,
      options:
        | boolean
        | {
            showUCharNotch?: boolean;
            orientLengthwise?: boolean;
            slanted?: boolean;
            slopeRatio?: number;
            slopeRatioZ?: number;
            cornerChamfer?: number;
          } = false
    ) => {
      const opts =
        typeof options === 'boolean'
          ? { showUCharNotch: options, orientLengthwise: options, slanted: false, slopeRatio: 0.08, slopeRatioZ: 0.022, cornerChamfer: 0 }
          : {
              showUCharNotch: Boolean(options.showUCharNotch),
              orientLengthwise: Boolean(options.orientLengthwise),
              slanted: Boolean(options.slanted),
              slopeRatio: options.slopeRatio ?? 0.08,
              slopeRatioZ: options.slopeRatioZ ?? Math.min(options.slopeRatio ?? 0.08, 0.022),
              cornerChamfer: options.cornerChamfer ?? 0,
            };

      const bodyTex = registerTex(
        createMarkingTexture(component.name, pkg, {
          bg: '#1e232b',
          fg: '#f8fafc',
          accent: '#cbd5e1',
          showPin1Dot: true,
          showUNotch: opts.showUCharNotch,
          orientLengthwise: opts.orientLengthwise,
        })
      );
      const topMat = new THREE.MeshStandardMaterial({
        map: bodyTex,
        roughness: 0.48,
        metalness: 0.16,
      });

      const slopeX = bodyW * opts.slopeRatio;
      const slopeZ = bodyD * opts.slopeRatioZ;
      const bodyGeo = opts.slanted
        ? createSlantedMoldedBodyGeometry(bodyW, bodyD, bodyH, slopeX, slopeZ, opts.cornerChamfer)
        : new THREE.BoxGeometry(bodyW, bodyH, bodyD);

      const bodyMesh = new THREE.Mesh(
        bodyGeo,
        [epoxySideMat, epoxySideMat, topMat, epoxyBottomMat, epoxySideMat, epoxySideMat]
      );
      bodyMesh.position.y = opts.slanted ? bottomY : bottomY + bodyH / 2;
      bodyMesh.castShadow = true;
      chipGroup.add(bodyMesh);
    };

    // Helper: smooth continuous curved gull-wing SMD metallic lead sitting onto PCB copper pad
    const addGullWingLead = (
      side: 'left' | 'right' | 'top' | 'bottom',
      coordAlongSide: number,
      bodyHalfSpan: number,
      leadSpanOut: number,
      leadWidth: number,
      bodyCenterY: number,
      leadThick = 0.04
    ) => {
      const thick = leadThick;
      const footY = 0.025;
      const shoulderY = Math.max(footY + thick * 1.45, bodyCenterY);
      const totalOut = Math.max(0.14, leadSpanOut);
      const shoulderOut = totalOut * 0.30;
      const dropOut = totalOut * 0.28;
      const x0 = -0.05;
      const x1 = shoulderOut;
      const x2 = shoulderOut + dropOut;
      const x3 = totalOut;

      const shape = new THREE.Shape();
      shape.moveTo(x0, shoulderY + thick / 2);
      shape.lineTo(x1, shoulderY + thick / 2);
      shape.quadraticCurveTo(
        x1 + dropOut * 0.36,
        shoulderY + thick / 2,
        (x1 + x2) / 2,
        (shoulderY + footY) / 2 + thick / 2
      );
      shape.quadraticCurveTo(
        x2 - dropOut * 0.18,
        footY + thick,
        x2 + totalOut * 0.06,
        footY + thick
      );
      shape.lineTo(x3, footY + thick);
      shape.lineTo(x3, footY);
      shape.lineTo(x2, footY);
      shape.quadraticCurveTo(
        x2 - dropOut * 0.36,
        footY,
        (x1 + x2) / 2,
        (shoulderY + footY) / 2 - thick / 2
      );
      shape.quadraticCurveTo(
        x1 + dropOut * 0.18,
        shoulderY - thick / 2,
        x1 - 0.02,
        shoulderY - thick / 2
      );
      shape.lineTo(x0, shoulderY - thick / 2);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: leadWidth,
        bevelEnabled: false,
        curveSegments: 8,
      });
      geo.translate(bodyHalfSpan, 0, -leadWidth / 2);

      const leadMesh = new THREE.Mesh(geo, leadMat);
      leadMesh.castShadow = true;

      if (side === 'right') {
        leadMesh.position.z = coordAlongSide;
      } else if (side === 'left') {
        leadMesh.rotation.y = Math.PI;
        leadMesh.position.z = coordAlongSide;
      } else if (side === 'bottom') {
        leadMesh.rotation.y = -Math.PI / 2;
        leadMesh.position.x = coordAlongSide;
      } else {
        leadMesh.rotation.y = Math.PI / 2;
        leadMesh.position.x = coordAlongSide;
      }

      chipGroup.add(leadMesh);
    };

    const createRoundedCopperPadGeometry = (
      pw: number,
      ph: number,
      depth: number,
      cornerRadiusPx?: number,
      isChamferThermal = false,
      holeRadius?: number
    ): THREE.ExtrudeGeometry => {
      const hw = pw / 2;
      const hh = ph / 2;
      const r = Math.min(
        Math.max(0.006, cornerRadiusPx && cornerRadiusPx > 0 ? cornerRadiusPx : Math.min(pw, ph) * 0.1),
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

      if (holeRadius && holeRadius > 0.005) {
        const safeR = Math.min(holeRadius, Math.min(hw, hh) * 0.85);
        const hp = new THREE.Path();
        hp.absarc(0, 0, safeR, 0, Math.PI * 2, true);
        shape.holes.push(hp);
      }

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
        curveSegments: 10,
      });
      // Map 2D (X, Y) + extrusion Z:[0,depth] -> 3D (X, Y:[0,depth], Z)
      geo.translate(0, 0, -depth);
      geo.rotateX(Math.PI / 2);
      return geo;
    };

    const addPcbCopperPad = (
      px: number,
      pz: number,
      pw: number,
      ph: number,
      isChamferThermal = false,
      cornerRadiusPx?: number
    ) => {
      const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, cornerRadiusPx, isChamferThermal);
      const padMesh = new THREE.Mesh(geo, goldPadMat);
      padMesh.position.set(px, 0, pz);
      pcbGroup.add(padMesh);
    };

    if (isCap) {
      // =========================================================================
      // CERAMIC SMT CAPACITOR — FILLETED BROWN CERAMIC CORE + SILVER TERMINATIONS
      // =========================================================================
      const D = dims?.D ?? 2.0;
      const E = dims?.E ?? 1.25;
      const H = dims?.H ?? 0.9;
      const s = 2.4 / Math.max(D, E, 1.5);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.42, H * s);
      const filletR = bodyD * 0.20;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.6, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.5, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkStyleA(bodyW, bodyD, s);
      pads.forEach(pad => {
        addPcbCopperPad(pad.x * s, pad.y * s, pad.width * s, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      });

      const capFrac = 0.24;
      const coreW = bodyW * (1 - 2 * capFrac);
      const capW = bodyW * capFrac;
      const capMat = new THREE.MeshStandardMaterial({ color: 0xa66b38, roughness: 0.46, metalness: 0.08 });
      const core = new THREE.Mesh(createFilletedBoxGeometry(coreW + filletR * 0.3, bodyH, bodyD, filletR), capMat);
      core.position.y = 0.025 + bodyH / 2;
      core.castShadow = true;
      chipGroup.add(core);
      [-1, 1].forEach(sign => {
        const term = new THREE.Mesh(
          createFilletedBoxGeometry(capW, bodyH + 0.04, bodyD + 0.04, filletR),
          leadMat
        );
        term.position.set(sign * (coreW / 2 + capW / 2), 0.025 + bodyH / 2, 0);
        term.castShadow = true;
        chipGroup.add(term);
      });
    } else if (isRes) {
      // =========================================================================
      // SMT RESISTOR — ALL-BLACK FILLETED MIDDLE BODY + MARKING + SILVER END CAPS
      // =========================================================================
      const D = dims?.D ?? 2.0;
      const E = dims?.E ?? 1.25;
      const H = dims?.H ?? 0.55;
      const s = 2.4 / Math.max(D, E, 1.5);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.28, H * s);
      const filletR = bodyD * 0.20;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.6, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.5, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkStyleA(bodyW, bodyD, s);
      pads.forEach(pad => {
        addPcbCopperPad(pad.x * s, pad.y * s, pad.width * s, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      });

      const termFrac = 0.21;
      const coreW = bodyW * (1 - 2 * termFrac);
      const termW = bodyW * termFrac;
      const blackBodyMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.62, metalness: 0.08 });
      const resCodeMatch = component.name.match(/(\d+(?:K|M|R)|103|102|472)/i);
      const resTex = registerTex(
        createMarkingTexture(resCodeMatch ? resCodeMatch[1].toUpperCase() : '10K', '', {
          bg: '#16191f',
          fg: '#e2e8f0',
          accent: '#16191f',
          showPin1Dot: false,
        })
      );
      const resMarkMat = new THREE.MeshStandardMaterial({
        map: resTex,
        roughness: 0.62,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const core = new THREE.Mesh(createFilletedBoxGeometry(coreW + filletR * 0.3, bodyH, bodyD, filletR), blackBodyMat);
      core.position.y = 0.025 + bodyH / 2;
      core.castShadow = true;
      chipGroup.add(core);
      const resMark = new THREE.Mesh(new THREE.PlaneGeometry(coreW * 0.78, bodyD * 0.68), resMarkMat);
      resMark.rotation.x = -Math.PI / 2;
      resMark.position.y = 0.025 + bodyH + 0.004;
      chipGroup.add(resMark);
      [-1, 1].forEach(sign => {
        const term = new THREE.Mesh(
          createFilletedBoxGeometry(termW, bodyH + 0.03, bodyD + 0.03, filletR),
          leadMat
        );
        term.position.set(sign * (coreW / 2 + termW / 2), 0.025 + bodyH / 2, 0);
        term.castShadow = true;
        chipGroup.add(term);
      });
    } else if (isInd) {
      // =========================================================================
      // SMD CHIP INDUCTOR — ALL LIGHT-BLUE FILLETED BODY + SILVER CAPS + STYLE C SILK
      // =========================================================================
      const D = dims?.D ?? 1.6;
      const E = dims?.E ?? 0.8;
      const H = dims?.H ?? 0.8;
      const s = 2.4 / Math.max(D, E, 1.5);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.38, H * s);
      const filletR = bodyD * 0.20;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.6, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.5, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkStyleC(bodyW, bodyD, s);
      pads.forEach(pad => {
        addPcbCopperPad(pad.x * s, pad.y * s, pad.width * s, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      });

      const capFrac = 0.22;
      const coreW = bodyW * (1 - 2 * capFrac);
      const capW = bodyW * capFrac;
      const lightBlueMat = new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.38, metalness: 0.08 });
      const core = new THREE.Mesh(createFilletedBoxGeometry(coreW + filletR * 0.3, bodyH, bodyD, filletR), lightBlueMat);
      core.position.y = 0.025 + bodyH / 2;
      core.castShadow = true;
      chipGroup.add(core);
      [-1, 1].forEach(sign => {
        const term = new THREE.Mesh(
          createFilletedBoxGeometry(capW, bodyH + 0.03, bodyD + 0.03, filletR),
          leadMat
        );
        term.position.set(sign * (coreW / 2 + capW / 2), 0.025 + bodyH / 2, 0);
        term.castShadow = true;
        chipGroup.add(term);
      });
    } else if (isDiode) {
      // =========================================================================
      // SMD DIODE (SOD-123 / SMA) — DARK BODY + SILVER CATHODE BAND + LEADS + STYLE B SILK
      // =========================================================================
      const D = dims?.D ?? 2.7;
      const E = dims?.E ?? 1.6;
      const H = dims?.H ?? 1.15;
      const s = 2.4 / Math.max(D, E, 1.8);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.55, H * s);
      const liftY = 0.065;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.9, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.5, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkStyleB(bodyW, bodyD, s);
      pads.forEach(pad => {
        const px = pad.x * s;
        const pw = pad.width * s;
        addPcbCopperPad(px, pad.y * s, pw, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
        const sign = px < 0 ? -1 : 1;
        const span = Math.max(0.22, Math.abs(px) + pw * 0.16 - bodyW / 2);
        const leg = new THREE.Mesh(new THREE.BoxGeometry(span + 0.1, 0.14, bodyD * 0.56), leadMat);
        leg.position.set(sign * (bodyW / 2 + span / 2 - 0.04), 0.025 + 0.07, 0);
        leg.castShadow = true;
        chipGroup.add(leg);
      });

      const diodeMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.48, metalness: 0.14 });
      const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyD), diodeMat);
      bodyMesh.position.y = liftY + bodyH / 2;
      bodyMesh.castShadow = true;
      chipGroup.add(bodyMesh);

      const bandMesh = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW * 0.16, bodyH + 0.02, bodyD + 0.02),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.25 })
      );
      bandMesh.position.set(-bodyW * 0.34, liftY + bodyH / 2, 0);
      chipGroup.add(bandMesh);
    } else if (isLed) {
      // =========================================================================
      // SMD CHIP LED (0603 / 0805) — WHITE SUBSTRATE + CATHODE STRIPE + TINTED LENS + STYLE B
      // =========================================================================
      const D = dims?.D ?? 2.0;
      const E = dims?.E ?? 1.25;
      const H = dims?.H ?? 0.95;
      const s = 2.4 / Math.max(D, E, 1.5);
      const bodyW = D * s;
      const bodyD = E * s;
      const subH = Math.max(0.24, H * s * 0.38);
      const domeH = Math.max(0.32, H * s * 0.62);
      const lowerName = component.name.toLowerCase();
      const domeColor = lowerName.includes('green')
        ? 0x22c55e
        : lowerName.includes('blue')
        ? 0x3b82f6
        : lowerName.includes('amber') || lowerName.includes('yellow')
        ? 0xf59e0b
        : 0xef4444;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.6, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.5, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkStyleB(bodyW, bodyD, s);
      pads.forEach(pad => {
        addPcbCopperPad(pad.x * s, pad.y * s, pad.width * s, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      });

      const subMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.06 });
      const sub = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.84, subH, bodyD), subMat);
      sub.position.y = 0.025 + subH / 2;
      chipGroup.add(sub);
      [-1, 1].forEach(sign => {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.16, subH + 0.03, bodyD + 0.02), leadMat);
        cap.position.set(sign * (bodyW * 0.42), 0.025 + subH / 2, 0);
        cap.castShadow = true;
        chipGroup.add(cap);
      });
      const cath = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW * 0.12, 0.03, bodyD * 0.72),
        new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.4 })
      );
      cath.position.set(-bodyW * 0.28, 0.025 + subH + 0.015, 0);
      chipGroup.add(cath);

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
      lens.position.y = 0.025 + subH + domeH / 2;
      lens.castShadow = true;
      chipGroup.add(lens);
    } else if (isCapDisk) {
      // =========================================================================
      // THT CERAMIC DISK CAPACITOR — THIN ROUNDED-EDGE DISC ("104") + STYLE G SILKSCREEN
      // =========================================================================
      const D = dims?.D ?? 5.5;
      const E = dims?.E ?? 1.5;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 1.0, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 1.0, ...pads.map(p => Math.abs(p.y) + p.height / 2));
      const s = 2.6 / Math.max(D, maxPadX * 1.4, 4.0);
      const discR = Math.max(0.85, (D * s) / 2);
      const discT = Math.max(0.24, Math.min(0.62, E * s * 0.65));
      const standY = 0.65;

      const pinEntries = pads.map(p => ({ x: p.x * s, z: p.y * s, w: p.width * s, h: p.height * s }));
      const holes = pinEntries.map(p => ({ x: p.x, z: p.z, radius: Math.max(0.08, Math.min(p.w, p.h) * 0.27) }));
      addGreenPcbBoard(Math.max(3.8, maxPadX * 2 * s + 1.1), Math.max(3.2, maxPadZ * 2 * s + 1.1), holes);

      // Style G oval capsule outline + parallel-plate capacitor symbol
      const sortedPins = [...pinEntries].sort((a, b) => a.x - b.x);
      const leftEdge = sortedPins[0] ? sortedPins[0].x + sortedPins[0].w / 2 : -discR * 0.5;
      const rightEdge = sortedPins[1] ? sortedPins[1].x - sortedPins[1].w / 2 : discR * 0.5;
      const plateOff = Math.max(0.08, Math.min(0.22, (rightEdge - leftEdge) * 0.16));
      const plateHalfZ = Math.max(0.2, discT * 0.68);
      const capOutlinePts: THREE.Vector3[] = [];
      const capsuleRx = Math.max(discR, maxPadX * s * 0.72);
      const capsuleRz = Math.max(discT * 0.85, 0.36);
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        capOutlinePts.push(new THREE.Vector3(Math.cos(a) * capsuleRx, 0.015, Math.sin(a) * capsuleRz));
      }
      pcbGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(capOutlinePts), silkLineMat));
      addSilkSeg(leftEdge + 0.06, 0, -plateOff, 0, 0.045);
      addSilkSeg(-plateOff, -plateHalfZ, -plateOff, plateHalfZ, 0.055);
      addSilkSeg(plateOff, -plateHalfZ, plateOff, plateHalfZ, 0.055);
      addSilkSeg(plateOff, 0, rightEdge - 0.06, 0, 0.045);

      pinEntries.forEach(pos => {
        const drillR = Math.max(0.08, Math.min(pos.w, pos.h) * 0.27);
        const padGeo = createRoundedCopperPadGeometry(pos.w, pos.h, 0.024, pos.w / 2, false, drillR);
        const topPad = new THREE.Mesh(padGeo, goldPadMat);
        topPad.position.set(pos.x, 0, pos.z);
        pcbGroup.add(topPad);
        const botPad = new THREE.Mesh(padGeo, goldPadMat);
        botPad.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(botPad);
        const filletRing = new THREE.Mesh(new THREE.TorusGeometry(Math.max(0.09, drillR * 1.15), 0.028, 8, 14), solderMat);
        filletRing.rotation.x = Math.PI / 2;
        filletRing.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(filletRing);

        const leadH = standY + discR * 0.35 + PCB_THICKNESS + 0.3;
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, leadH, 10), leadMat);
        wire.position.set(pos.x, standY + discR * 0.35 - leadH / 2, pos.z);
        wire.castShadow = true;
        chipGroup.add(wire);
      });

      const codeMatch = component.name.match(/(\d{3})/);
      const diskTex = registerTex(
        createMarkingTexture(codeMatch ? codeMatch[1] : '104', '', {
          bg: '#c97a32',
          fg: '#291507',
          accent: '#7c4110',
          showPin1Dot: false,
        })
      );
      const diskEdgeMat = new THREE.MeshStandardMaterial({ color: 0xc97a32, roughness: 0.42, metalness: 0.05 });
      const diskFaceMat = new THREE.MeshStandardMaterial({ map: diskTex, roughness: 0.42, metalness: 0.04 });
      const ht = discT / 2;
      const profile: THREE.Vector2[] = [new THREE.Vector2(0, -ht)];
      for (let i = 0; i <= 14; i++) {
        const a = -Math.PI / 2 + (i / 14) * Math.PI;
        profile.push(new THREE.Vector2(Math.max(0.01, discR - ht + Math.cos(a) * ht), Math.sin(a) * ht));
      }
      profile.push(new THREE.Vector2(0, ht));
      const disc = new THREE.Mesh(new THREE.LatheGeometry(profile, 32), diskEdgeMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.y = standY + discR;
      disc.castShadow = true;
      chipGroup.add(disc);

      const faceRadius = Math.max(0.18, discR - ht * 0.85);
      const faceGeo = new THREE.CircleGeometry(faceRadius, 28);
      [-1, 1].forEach(sign => {
        const decal = new THREE.Mesh(faceGeo, diskFaceMat);
        decal.position.set(0, standY + discR, sign * (ht + 0.004));
        if (sign < 0) decal.rotation.y = Math.PI;
        chipGroup.add(decal);
      });
    } else if (isCapPol) {
      // =========================================================================
      // THT POLARIZED ELECTROLYTIC CAPACITOR — SLIMMER CYLINDER + STYLE F SILKSCREEN
      // =========================================================================
      const D = dims?.D ?? 8.0;
      const H = dims?.H ?? 11.5;
      const pads = component.pads || [];
      const s = 2.8 / Math.max(D, H * 0.72, 6.0);
      const canR = Math.max(0.75, (D * s) * 0.46);
      const canH = Math.max(1.65, H * s * 0.92);
      const standY = 0.22;

      const pinEntries = pads.map(p => ({ x: p.x * s, z: p.y * s, w: p.width * s, h: p.height * s, shape: p.shape }));
      const holes = pinEntries.map(p => ({ x: p.x, z: p.z, radius: Math.max(0.08, Math.min(p.w, p.h) * 0.27) }));
      addGreenPcbBoard(Math.max(canR * 2 + 1.2, 4.0), Math.max(canR * 2 + 1.2, 4.0), holes);

      // Style F silkscreen: full circle + left (-X) filled semicircle + "+" sign
      const silkR = Math.max(
        canR + 0.12,
        ...pinEntries.map(p => Math.hypot(p.x, p.z) + Math.max(p.w, p.h) / 2 + 0.1)
      );
      const ringPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        ringPts.push(new THREE.Vector3(Math.cos(a) * silkR, 0.015, Math.sin(a) * silkR));
      }
      pcbGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ringPts), silkLineMat));
      const semiMesh = new THREE.Mesh(
        new THREE.CircleGeometry(silkR * 0.98, 24, Math.PI / 2, Math.PI),
        silkDotMat
      );
      semiMesh.rotation.x = -Math.PI / 2;
      semiMesh.position.y = 0.013;
      pcbGroup.add(semiMesh);
      const plusSz = Math.max(0.14, silkR * 0.24);
      addSilkSeg(silkR * 0.54 - plusSz / 2, -silkR * 0.54, silkR * 0.54 + plusSz / 2, -silkR * 0.54, 0.04);
      addSilkSeg(silkR * 0.54, -silkR * 0.54 - plusSz / 2, silkR * 0.54, -silkR * 0.54 + plusSz / 2, 0.04);

      pinEntries.forEach(pos => {
        const drillR = Math.max(0.08, Math.min(pos.w, pos.h) * 0.27);
        const cr = pos.shape === 'rect' ? Math.min(pos.w, pos.h) * 0.14 : pos.w / 2;
        const padGeo = createRoundedCopperPadGeometry(pos.w, pos.h, 0.024, cr, false, drillR);
        const topPad = new THREE.Mesh(padGeo, goldPadMat);
        topPad.position.set(pos.x, 0, pos.z);
        pcbGroup.add(topPad);
        const botPad = new THREE.Mesh(padGeo, goldPadMat);
        botPad.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(botPad);
        const filletRing = new THREE.Mesh(new THREE.TorusGeometry(Math.max(0.09, drillR * 1.15), 0.028, 8, 14), solderMat);
        filletRing.rotation.x = Math.PI / 2;
        filletRing.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(filletRing);

        const leadH = standY + 0.2 + PCB_THICKNESS + 0.32;
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, leadH, 10), leadMat);
        wire.position.set(pos.x, standY + 0.2 - leadH / 2, pos.z);
        wire.castShadow = true;
        chipGroup.add(wire);
      });

      const sleeveCanvas = document.createElement('canvas');
      sleeveCanvas.width = 512;
      sleeveCanvas.height = 512;
      const sctx = sleeveCanvas.getContext('2d')!;
      sctx.fillStyle = '#181c24';
      sctx.fillRect(0, 0, 512, 512);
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
      const can = new THREE.Mesh(new THREE.CylinderGeometry(canR, canR, canH, 28), [sleeveMat, aluTopMat, rubberMat]);
      can.position.y = standY + canH / 2;
      can.castShadow = true;
      chipGroup.add(can);
    } else if (isThtTo) {
      // =========================================================================
      // THT TRANSISTORS / POWER MOSFETS / REGULATORS — TO-92, TO-126, TO-220, TO-264
      // =========================================================================
      const D = dims?.D ?? 10.16;
      const E = dims?.E ?? 3.1;
      const pads = component.pads || [];
      const s = 2.6 / Math.max(D, E, 4.5);
      const pinEntries = pads.map(p => ({ x: p.x * s, z: p.y * s, w: p.width * s, h: p.height * s, shape: p.shape }));
      const maxPadX = Math.max(D / 2 + 0.9, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.9, ...pads.map(p => Math.abs(p.y) + p.height / 2));
      const holes = pinEntries.map(p => ({ x: p.x, z: p.z, radius: Math.max(0.08, Math.min(p.w, p.h) * 0.27) }));
      addGreenPcbBoard(Math.max(4.0, maxPadX * 2 * s + 1.2), Math.max(3.6, maxPadZ * 2 * s + 1.2), holes);

      pinEntries.forEach(pos => {
        const drillR = Math.max(0.08, Math.min(pos.w, pos.h) * 0.27);
        const cr = pos.shape === 'oblong' || pos.shape === 'oval' ? Math.min(pos.w, pos.h) * 0.49 : undefined;
        const padGeo = createRoundedCopperPadGeometry(pos.w, pos.h, 0.024, cr, false, drillR);
        const topPad = new THREE.Mesh(padGeo, goldPadMat);
        topPad.position.set(pos.x, 0, pos.z);
        pcbGroup.add(topPad);
        const botPad = new THREE.Mesh(padGeo, goldPadMat);
        botPad.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(botPad);
        const filletRing = new THREE.Mesh(new THREE.TorusGeometry(Math.max(0.095, drillR * 1.15), 0.028, 8, 14), solderMat);
        filletRing.rotation.x = Math.PI / 2;
        filletRing.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(filletRing);
      });

      if (pkgUpper.includes('TO-92')) {
        const r = Math.max(0.65, ((dims?.D ?? 4.4) * s) * 0.42);
        const bodyH = Math.max(1.3, (dims?.H ?? 4.2) * s * 0.92);
        const standY = 0.72;
        // Style E D-shaped silkscreen outline on PCB
        const { pMinX, pMaxX, pMinZ, pMaxZ } = getPadSilkBounds(r * 2, r * 2, s);
        const xFlat = Math.max(pMaxX + 0.12, r * 0.85);
        const zTop = Math.min(pMinZ - 0.14, -r * 1.12);
        const zBot = Math.max(pMaxZ + 0.14, r * 1.12);
        const rz = (zBot - zTop) / 2;
        const rx = Math.max(rz * 0.92, xFlat - pMinX + 0.22);
        const xMid = xFlat - rx * 0.28;
        const dPts: THREE.Vector3[] = [new THREE.Vector3(xFlat, 0.015, zTop), new THREE.Vector3(xMid, 0.015, zTop)];
        for (let i = 0; i <= 18; i++) {
          const a = -Math.PI / 2 - (i / 18) * Math.PI;
          dPts.push(new THREE.Vector3(xMid + Math.cos(a) * rx, 0.015, (zTop + zBot) / 2 + Math.sin(a) * rz));
        }
        dPts.push(new THREE.Vector3(xFlat, 0.015, zBot), new THREE.Vector3(xFlat, 0.015, zTop));
        pcbGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(dPts), silkLineMat));

        const dBodyMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.48, metalness: 0.14 });
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, bodyH, 20, 1, false, Math.PI, Math.PI), dBodyMat);
        cyl.scale.z = 0.78;
        cyl.position.set(-0.2, standY + bodyH / 2, 0);
        cyl.castShadow = true;
        chipGroup.add(cyl);

        const flatTex = registerTex(
          createMarkingTexture(component.name, 'TO-92', {
            bg: '#16191f',
            fg: '#f1f5f9',
            accent: '#94a3b8',
            showPin1Dot: false,
          })
        );
        const flatBack = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, bodyH, r * 2 * 0.78),
          [new THREE.MeshStandardMaterial({ map: flatTex, roughness: 0.45 }), dBodyMat, dBodyMat, dBodyMat, dBodyMat, dBodyMat]
        );
        flatBack.position.set(-0.2, standY + bodyH / 2, 0);
        chipGroup.add(flatBack);

        pinEntries.forEach((pos, idx) => {
          const topZ = (idx - 1) * 0.42;
          const legTopY = standY;
          const holeBotY = -(PCB_THICKNESS + 0.35);
          const dropLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, legTopY * 0.45 - holeBotY, 8), leadMat);
          dropLeg.position.set(pos.x, (legTopY * 0.45 + holeBotY) / 2, pos.z);
          chipGroup.add(dropLeg);
          const splay = new THREE.Mesh(new THREE.BoxGeometry(0.14, standY * 0.65, 0.12), leadMat);
          splay.position.set((-0.2 + pos.x) / 2, standY * 0.72, (topZ + pos.z) / 2);
          chipGroup.add(splay);
        });
      } else {
        // TO-220 / TO-264 / TO-126 slim vertical body (bodyD uses dims.E, NOT dims.H!)
        const bodyW = Math.max(1.4, (dims?.D ?? 10.16) * s);
        const bodyD = Math.max(0.38, (dims?.E ?? 3.1) * s * 0.68);
        const bodyH = (pkgUpper.includes('TO-264') ? 14.5 : pkgUpper.includes('TO-126') ? 9.5 : 8.6) * s;
        const tabH = (pkgUpper.includes('TO-264') ? 6.8 : pkgUpper.includes('TO-126') ? 0 : 5.8) * s;
        const standY = 0.78;
        const zBody = -0.14;

        // Style D silkscreen: rounded outer box enclosing pads + filled solid heatsink bar at -Z
        const { pMinX, pMaxX, pMinZ, pMaxZ } = getPadSilkBounds(bodyW, bodyD, s);
        const xL = Math.min(-bodyW / 2, pMinX) - 0.12;
        const xR = Math.max(bodyW / 2, pMaxX) + 0.12;
        const zT = Math.min(-bodyD / 2, pMinZ - 0.25) - 0.08;
        const zB = Math.max(bodyD / 2, pMaxZ) + 0.14;
        const sw = xR - xL;
        const sd = zB - zT;
        const tabBarD = Math.max(0.14, sd * 0.22);
        addSilkSeg(xL, zT, xR, zT, 0.045);
        addSilkSeg(xR, zT, xR, zB, 0.045);
        addSilkSeg(xR, zB, xL, zB, 0.045);
        addSilkSeg(xL, zB, xL, zT, 0.045);
        const tabBar = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.01, tabBarD), silkDotMat);
        tabBar.position.set((xL + xR) / 2, 0.012, zT + tabBarD / 2);
        pcbGroup.add(tabBar);

        const epoxyTex = registerTex(
          createMarkingTexture(component.name, pkg, {
            bg: '#181c24',
            fg: '#f8fafc',
            accent: '#cbd5e1',
            showPin1Dot: false,
          })
        );
        const blackMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.5, metalness: 0.14 });
        const frontMat = new THREE.MeshStandardMaterial({ map: epoxyTex, roughness: 0.46, metalness: 0.14 });
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(bodyW, bodyH, bodyD),
          [blackMat, blackMat, blackMat, blackMat, frontMat, blackMat]
        );
        body.position.set(0, standY + bodyH / 2, zBody);
        body.castShadow = true;
        chipGroup.add(body);

        if (tabH > 0) {
          const tabW = bodyW * 0.96;
          const tabD = Math.max(0.12, bodyD * 0.22);
          const tabShape = new THREE.Shape();
          tabShape.moveTo(-tabW / 2, -tabH / 2);
          tabShape.lineTo(tabW / 2, -tabH / 2);
          tabShape.lineTo(tabW / 2, tabH / 2);
          tabShape.lineTo(-tabW / 2, tabH / 2);
          tabShape.closePath();
          const holePath = new THREE.Path();
          holePath.absarc(0, tabH * 0.05, Math.min(tabW * 0.18, tabH * 0.26), 0, Math.PI * 2, true);
          tabShape.holes.push(holePath);
          const tabGeo = new THREE.ExtrudeGeometry(tabShape, { depth: tabD, bevelEnabled: false, curveSegments: 16 });
          tabGeo.translate(0, 0, -tabD / 2);
          const tab = new THREE.Mesh(tabGeo, leadMat);
          tab.position.set(0, standY + bodyH + tabH / 2, zBody - bodyD * 0.36);
          tab.castShadow = true;
          chipGroup.add(tab);
        }

        pinEntries.forEach(pos => {
          const dropH = standY + 0.05 + PCB_THICKNESS + 0.32;
          const pinBlade = new THREE.Mesh(new THREE.BoxGeometry(0.18, dropH, 0.12), leadMat);
          pinBlade.position.set(pos.x, standY + 0.05 - dropH / 2, pos.z);
          pinBlade.castShadow = true;
          chipGroup.add(pinBlade);
          if (Math.abs(pos.z - zBody) > 0.02) {
            const jog = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, Math.abs(pos.z - zBody) + 0.12), leadMat);
            jog.position.set(pos.x, standY + 0.04, (pos.z + zBody) / 2);
            chipGroup.add(jog);
          }
        });
      }
    } else if (isSmdTo) {
      // =========================================================================
      // SMD POWER PACKAGES — TO-252 (DPAK) & TO-263 (D2PAK)
      // =========================================================================
      const isD2 = pkgUpper.includes('TO-263') || pkgUpper.includes('D2PAK');
      const D = dims?.D ?? (isD2 ? 10.16 : 6.6);
      const E = dims?.E ?? (isD2 ? 9.1 : 6.1);
      const H = dims?.H ?? (isD2 ? 4.4 : 2.3);
      const s = 2.8 / Math.max(D, E, 6.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.45, H * s * 0.8);
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.8, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.8, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkscreenBrackets(bodyW, bodyD, 0.18);
      pads.forEach(pad => {
        addPcbCopperPad(pad.x * s, pad.y * s, pad.width * s, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      });

      const tabPad = pads.find(p => Number(p.number) === 2) || pads[1];
      const outerPads = pads.filter(p => Number(p.number) !== 2);
      const tabW = (tabPad?.width ?? D * 0.85) * s * 0.82;
      const tabD = bodyD * 1.08;
      const tabMesh = new THREE.Mesh(new THREE.BoxGeometry(tabW, 0.14, tabD), leadMat);
      tabMesh.position.set(0, 0.025 + 0.07, -bodyD * 0.2);
      tabMesh.castShadow = true;
      chipGroup.add(tabMesh);

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD * 0.78, 0.08, {
        slanted: true,
        slopeRatio: 0.05,
        slopeRatioZ: 0.05,
      });

      outerPads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const span = Math.max(0.24, pz - bodyD * 0.39 + (pad.height * s) * 0.2);
        addGullWingLead('bottom', px, bodyD * 0.39, span, (pad.width * s) * 0.52, 0.08 + bodyH * 0.42, 0.05);
      });
      const centerStub = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.24), leadMat);
      centerStub.position.set(0, 0.025 + bodyH * 0.34, bodyD * 0.42);
      chipGroup.add(centerStub);
    } else if (isXtal) {
      // =========================================================================
      // 4-PAD SMD QUARTZ CRYSTAL — BEVELED WHITE LID ON STEPPED DARK BASE
      // =========================================================================
      const D = dims?.D ?? 3.2;
      const E = dims?.E ?? 2.5;
      const H = dims?.H ?? 0.8;
      const s = 2.6 / Math.max(D, E, 2.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.45, H * s);
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.6, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.5, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkscreenBrackets(bodyW, bodyD, 0.18);
      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        addPcbCopperPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
        const castX = Math.sign(px || 1) * Math.min(Math.abs(px), bodyW / 2 - pw * 0.22);
        const castZ = Math.sign(pz || 1) * Math.min(Math.abs(pz), bodyD / 2 - ph * 0.22);
        const cast = new THREE.Mesh(new THREE.BoxGeometry(pw * 0.7, bodyH * 0.44, ph * 0.7), leadMat);
        cast.position.set(castX, 0.025 + bodyH * 0.22, castZ);
        chipGroup.add(cast);
      });

      const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e232b, roughness: 0.58, metalness: 0.14 });
      const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.96, bodyH * 0.44, bodyD * 0.96), baseMat);
      baseMesh.position.y = 0.025 + (bodyH * 0.44) / 2;
      baseMesh.castShadow = true;
      chipGroup.add(baseMesh);

      const lidWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.36, metalness: 0.12 });
      const lidGeo = createSlantedMoldedBodyGeometry(bodyW * 0.86, bodyD * 0.86, bodyH * 0.56, bodyW * 0.03, bodyD * 0.03, Math.min(bodyW, bodyD) * 0.05);
      const lidMesh = new THREE.Mesh(lidGeo, [lidWhiteMat, lidWhiteMat, lidWhiteMat, lidWhiteMat, lidWhiteMat, lidWhiteMat]);
      lidMesh.position.y = 0.025 + bodyH * 0.44;
      lidMesh.castShadow = true;
      chipGroup.add(lidMesh);
    } else if (isSil) {
      // =========================================================================
      // THT FEMALE SHROUDED SIL CONNECTOR (2..40 PINS, 2.54mm PITCH)
      // =========================================================================
      const pads = component.pads || [];
      const pinCount = Math.max(2, Math.min(40, pads.length || component.pins.length || 4));
      const pitchMm = dims?.e ?? 2.54;
      const bodyWmm = Math.max((pinCount - 1) * pitchMm + 2.42, dims?.D ?? pinCount * 2.54);
      const bodyDmm = dims?.E ?? 5.8;
      const bodyHmm = dims?.H ?? 8.5;
      const s = 3.6 / Math.max(bodyWmm, bodyDmm, 6.0);
      const pitch = pitchMm * s;
      const bodyW = bodyWmm * s;
      const bodyD = bodyDmm * s;
      const bodyH = Math.max(1.2, bodyHmm * s);

      const pinEntries =
        pads.length > 0
          ? pads.map(p => ({ x: p.x * s, z: p.y * s, w: p.width * s, h: p.height * s, shape: p.shape }))
          : Array.from({ length: pinCount }, (_, idx) => ({
              x: (idx - (pinCount - 1) / 2) * pitch,
              z: 0,
              w: 1.7 * s,
              h: 1.7 * s,
              shape: idx === 0 ? ('rect' as const) : ('oblong' as const),
            }));

      const silHoles = pinEntries.map(pos => ({
        x: pos.x,
        z: pos.z,
        radius: Math.max(0.06, Math.min(pos.w, pos.h) * 0.27),
      }));
      addGreenPcbBoard(Math.max(bodyW + 1.0, 4.2), Math.max(bodyD + 1.0, 3.6), silHoles);
      addSilkscreenBrackets(bodyW, bodyD, 0.2);

      const housingMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.44, metalness: 0.05 });
      const floorH = bodyH * 0.21;
      const wallT = Math.min(bodyD * 0.17, 0.92 * s);
      const endWallT = Math.min(1.05 * s, Math.max(0.18, (bodyW - (pinCount - 1) * pitch) * 0.44));
      const liftY = 0.04;

      const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(bodyW, floorH, bodyD), housingMat);
      floorMesh.position.set(0, liftY + floorH / 2, 0);
      floorMesh.castShadow = true;
      chipGroup.add(floorMesh);

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH - floorH, wallT), housingMat);
      backWall.position.set(0, liftY + floorH + (bodyH - floorH) / 2, -(bodyD / 2 - wallT / 2));
      backWall.castShadow = true;
      chipGroup.add(backWall);

      [-1, 1].forEach(sign => {
        const cheek = new THREE.Mesh(new THREE.BoxGeometry(endWallT, bodyH - floorH, bodyD - wallT), housingMat);
        cheek.position.set(sign * (bodyW / 2 - endWallT / 2), liftY + floorH + (bodyH - floorH) / 2, wallT / 2);
        cheek.castShadow = true;
        chipGroup.add(cheek);
      });

      const slotW = Math.min(bodyW * 0.38, Math.max(1.8 * s, pitch * 0.72));
      const frontSpan = Math.max(0.2, bodyW - 2 * endWallT);
      const pillarW = Math.max(0.1, (frontSpan - slotW) / 2);
      const sillH = (bodyH - floorH) * 0.24;
      const frontSill = new THREE.Mesh(new THREE.BoxGeometry(frontSpan, sillH, wallT), housingMat);
      frontSill.position.set(0, liftY + floorH + sillH / 2, bodyD / 2 - wallT / 2);
      chipGroup.add(frontSill);
      [-1, 1].forEach(sign => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(pillarW, bodyH - floorH - sillH, wallT), housingMat);
        pillar.position.set(sign * (slotW / 2 + pillarW / 2), liftY + floorH + sillH + (bodyH - floorH - sillH) / 2, bodyD / 2 - wallT / 2);
        pillar.castShadow = true;
        chipGroup.add(pillar);
      });

      const postW = Math.max(0.06, 0.64 * s);
      const postH = liftY + bodyH * 0.82 + PCB_THICKNESS + 0.28;
      pinEntries.forEach(pos => {
        const minPad = Math.min(pos.w, pos.h);
        const drillR = Math.max(0.06, minPad * 0.27);
        const cornerR = pos.shape === 'round' ? pos.w / 2 : pos.shape === 'oblong' || pos.shape === 'oval' ? Math.min(pos.w, pos.h) * 0.49 : undefined;
        const padGeo = createRoundedCopperPadGeometry(pos.w, pos.h, 0.024, cornerR, false, drillR);
        const topPad = new THREE.Mesh(padGeo, goldPadMat);
        topPad.position.set(pos.x, 0, pos.z);
        pcbGroup.add(topPad);
        const botPad = new THREE.Mesh(padGeo, goldPadMat);
        botPad.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(botPad);

        const filletRing = new THREE.Mesh(
          new THREE.TorusGeometry(Math.max(0.07, drillR * 1.15), Math.max(0.02, drillR * 0.3), 8, 14),
          solderMat
        );
        filletRing.rotation.x = Math.PI / 2;
        filletRing.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(filletRing);

        const post = new THREE.Mesh(new THREE.BoxGeometry(postW, postH, postW), leadMat);
        post.position.set(pos.x, liftY + bodyH * 0.82 - postH / 2, pos.z);
        post.castShadow = true;
        chipGroup.add(post);
      });
    } else if (isModuleShielded) {
      // =========================================================================
      // SHIELDED RF / IOT MODULE on Green Reference PCB Footprint
      // =========================================================================
      const D = dims?.D ?? 15.8;
      const E = dims?.E ?? 17.7;
      const H = dims?.H ?? 2.3;
      const s = 3.1 / Math.max(D, E, 4.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const totalH = Math.max(0.45, H * s);
      const modulePcbH = Math.max(0.12, totalH * 0.27);
      const canH = Math.max(0.29, totalH * 0.73);

      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.6, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.6, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.0, maxPadZ * 2 * s + 1.0);
      addSilkscreenBrackets(bodyW, bodyD, 0.22);

      const castR = 0.032;
      const castellatedGeo = new THREE.CylinderGeometry(castR, castR, modulePcbH * 0.96, 10);
      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;

        // Footprint copper pad on green reference PCB (with Pin 1 chamfer on center GND thermal pad + 10% rounded corners)
        addPcbCopperPad(
          px,
          pz,
          pw,
          ph,
          Boolean(pad.isThermalPad || pad.shape === 'chamfer_rect'),
          pad.cornerRadius ? pad.cornerRadius * s : undefined
        );

        if (!pad.isThermalPad) {
          const isLR = Math.abs(px) > Math.abs(pz);
          const edgeX = isLR ? Math.sign(px) * (bodyW / 2 - castR * 0.45) : px;
          const edgeZ = !isLR ? Math.sign(pz) * (bodyD / 2 - castR * 0.45) : pz;
          const castMesh = new THREE.Mesh(castellatedGeo, goldPadMat);
          castMesh.position.set(edgeX, 0.025 + modulePcbH * 0.5, edgeZ);
          chipGroup.add(castMesh);
        }
      });

      const modulePcbMat = new THREE.MeshStandardMaterial({
        color: 0x0f5132,
        roughness: 0.42,
        metalness: 0.18,
      });
      const modulePcb = new THREE.Mesh(new THREE.BoxGeometry(bodyW, modulePcbH, bodyD), modulePcbMat);
      modulePcb.position.y = 0.025 + modulePcbH / 2;
      modulePcb.castShadow = true;
      chipGroup.add(modulePcb);

      const shieldMetalMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        metalness: 0.88,
        roughness: 0.24,
      });
      const topTex = registerTex(
        createMarkingTexture(component.name, `${pkg} MODULE`, {
          bg: '#cbd5e1',
          fg: '#0f172a',
          accent: '#334155',
          showPin1Dot: true,
        })
      );
      const shieldLidMat = new THREE.MeshStandardMaterial({
        map: topTex,
        metalness: 0.84,
        roughness: 0.26,
      });
      const shieldCan = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW * 0.9, canH, bodyD * 0.9),
        [shieldMetalMat, shieldMetalMat, shieldLidMat, shieldMetalMat, shieldMetalMat, shieldMetalMat]
      );
      shieldCan.position.y = 0.025 + modulePcbH + canH / 2;
      shieldCan.castShadow = true;
      chipGroup.add(shieldCan);
    } else if (isBgaCpuX64) {
      // =========================================================================
      // 64-BIT / x64 CPU BGA on Green Reference PCB Footprint
      // =========================================================================
      const D = dims?.D ?? 14.0;
      const E = dims?.E ?? 14.0;
      const H = dims?.H ?? 1.1;
      const s = 3.0 / Math.max(D, E, 3.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.24, H * s);

      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.5, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.5, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.0, maxPadZ * 2 * s + 1.0);
      addSilkscreenBrackets(bodyW, bodyD);

      const ballRadius = Math.max(0.028, ((dims?.b ?? 0.35) * s) / 2);
      const subLiftY = ballRadius * 1.65;
      const bgaPadGeo = new THREE.CylinderGeometry(ballRadius * 1.05, ballRadius * 1.05, 0.02, 10);
      const bgaBallGeo = new THREE.SphereGeometry(ballRadius, 8, 8);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;

        const padMesh = new THREE.Mesh(bgaPadGeo, goldPadMat);
        padMesh.position.set(px, 0.01, pz);
        pcbGroup.add(padMesh);

        const ballMesh = new THREE.Mesh(bgaBallGeo, leadMat);
        ballMesh.position.set(px, ballRadius + 0.01, pz);
        chipGroup.add(ballMesh);
      });

      const subH = Math.max(0.1, bodyH * 0.44);
      const subMesh = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW, subH, bodyD),
        new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.4, metalness: 0.22 })
      );
      subMesh.position.y = subLiftY + subH / 2;
      subMesh.castShadow = true;
      chipGroup.add(subMesh);

      const triPin1 = new THREE.Mesh(new THREE.CircleGeometry(0.09, 3), goldPadMat);
      triPin1.rotation.x = -Math.PI / 2;
      triPin1.rotation.z = Math.PI / 4;
      triPin1.position.set(-bodyW / 2 + 0.22, subLiftY + subH + 0.008, -bodyD / 2 + 0.22);
      chipGroup.add(triPin1);

      const dieH = Math.max(0.14, bodyH * 0.58);
      const dieTex = registerTex(
        createMarkingTexture(component.name, `${pkg} x64 CPU`, {
          bg: '#181c22',
          fg: '#f1f5f9',
          accent: '#94a3b8',
          showPin1Dot: true,
        })
      );
      const blackChipTopMat = new THREE.MeshStandardMaterial({
        map: dieTex,
        roughness: 0.45,
        metalness: 0.16,
      });
      const blackChipSideMat = new THREE.MeshStandardMaterial({
        color: 0x181c22,
        roughness: 0.48,
        metalness: 0.16,
      });

      const cpuDie = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW * 0.62, dieH, bodyD * 0.62),
        [blackChipSideMat, blackChipSideMat, blackChipTopMat, epoxyBottomMat, blackChipSideMat, blackChipSideMat]
      );
      cpuDie.position.y = subLiftY + subH + dieH / 2;
      cpuDie.castShadow = true;
      chipGroup.add(cpuDie);

      const capBodyMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.45, metalness: 0.15 });
      const capGeo = new THREE.BoxGeometry(0.11, 0.055, 0.065);
      const termGeo = new THREE.BoxGeometry(0.03, 0.058, 0.068);
      const capY = subLiftY + subH + 0.028;
      const ringOffsetZ = bodyD * 0.39;
      const ringOffsetX = bodyW * 0.39;

      for (let i = -3; i <= 3; i += 2) {
        const x = i * (bodyW * 0.085);
        [ringOffsetZ, -ringOffsetZ].forEach(z => {
          const c = new THREE.Mesh(capGeo, capBodyMat);
          c.position.set(x, capY, z);
          chipGroup.add(c);
          const t1 = new THREE.Mesh(termGeo, leadMat);
          t1.position.set(x - 0.05, capY, z);
          chipGroup.add(t1);
          const t2 = new THREE.Mesh(termGeo, leadMat);
          t2.position.set(x + 0.05, capY, z);
          chipGroup.add(t2);
        });
        const z = i * (bodyD * 0.085);
        [ringOffsetX, -ringOffsetX].forEach(xp => {
          const c = new THREE.Mesh(capGeo, capBodyMat);
          c.rotation.y = Math.PI / 2;
          c.position.set(xp, capY, z);
          chipGroup.add(c);
        });
      }
    } else if (isBga || isBgaBareDie || isPga) {
      // =========================================================================
      // ALL 32-BIT BGAs, BARE-DIE BGAs, AND PGAs — COMPACT BLACK PART SITTING ON GREEN PCB FOOTPRINT
      // =========================================================================
      const D = dims?.D ?? (isPga ? 22.0 : 6.0);
      const E = dims?.E ?? (isPga ? 22.0 : 6.0);
      const H = dims?.H ?? (isPga ? 2.4 : 0.85);
      const s = 3.0 / Math.max(D, E, 3.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.28, H * s);

      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.5, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.5, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      const ballRadius = Math.max(0.028, ((dims?.b ?? 0.38) * s) / 2);
      const pgaDrillR = Math.max(0.028, ballRadius * 0.65);
      const pgaHoles = isPga ? pads.map(p => ({ x: p.x * s, z: p.y * s, radius: pgaDrillR })) : [];
      addGreenPcbBoard(maxPadX * 2 * s + 1.0, maxPadZ * 2 * s + 1.0, pgaHoles);
      addSilkscreenBrackets(bodyW, bodyD);

      const liftY = isPga ? 0.14 : ballRadius * 1.65;

      if (isPga) {
        const ringGeo = createRoundedCopperPadGeometry(
          Math.max(0.1, ballRadius * 2.5),
          Math.max(0.1, ballRadius * 2.5),
          0.02,
          Math.max(0.05, ballRadius * 1.25),
          false,
          pgaDrillR
        );
        const legGeo = new THREE.CylinderGeometry(Math.max(0.022, ballRadius * 0.5), Math.max(0.018, ballRadius * 0.44), 0.78, 8);
        pads.forEach(pad => {
          const px = pad.x * s;
          const pz = pad.y * s;

          const padRing = new THREE.Mesh(ringGeo, goldPadMat);
          padRing.position.set(px, 0, pz);
          pcbGroup.add(padRing);

          const botPadRing = new THREE.Mesh(ringGeo, goldPadMat);
          botPadRing.position.set(px, -(PCB_THICKNESS + 0.02), pz);
          pcbGroup.add(botPadRing);

          const pinLeg = new THREE.Mesh(legGeo, leadMat);
          pinLeg.position.set(px, -0.19, pz);
          chipGroup.add(pinLeg);
        });
      } else {
        const bgaPadGeo = new THREE.CylinderGeometry(ballRadius * 1.05, ballRadius * 1.05, 0.02, 10);
        const bgaBallGeo = new THREE.SphereGeometry(ballRadius, 8, 8);
        pads.forEach(pad => {
          const px = pad.x * s;
          const pz = pad.y * s;

          const padMesh = new THREE.Mesh(bgaPadGeo, goldPadMat);
          padMesh.position.set(px, 0.01, pz);
          pcbGroup.add(padMesh);

          const ballMesh = new THREE.Mesh(bgaBallGeo, leadMat);
          ballMesh.position.set(px, ballRadius + 0.01, pz);
          chipGroup.add(ballMesh);
        });
      }

      // Single solid black compact package on solder balls / pins (NO extra PCB or stepped top layer)
      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, liftY, false);
    } else if (isQfn) {
      // =========================================================================
      // QFN / VQFN / MLF — COMPACT BLACK PART SITTING ON GREEN PCB FOOTPRINT
      // =========================================================================
      const D = dims?.D ?? 5.0;
      const E = dims?.E ?? 5.0;
      const H = dims?.H ?? 0.85;
      const s = 3.0 / Math.max(D, E, 3.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.3, H * s);

      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.6, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.6, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkscreenBrackets(bodyW, bodyD);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;

        // Footprint copper land on green PCB (visible cleanly when chip hidden or protruding outward, with Pin 1 GND chamfer & 10% rounded corners)
        addPcbCopperPad(
          px,
          pz,
          pw,
          ph,
          Boolean(pad.isThermalPad || pad.shape === 'chamfer_rect'),
          pad.cornerRadius ? pad.cornerRadius * s : undefined
        );

        if (!pad.isThermalPad) {
          const isHorizPad = pw >= ph;
          const termLen = isHorizPad ? Math.min(pw * 0.72, bodyW * 0.45) : Math.min(ph * 0.72, bodyD * 0.45);
          const termW = isHorizPad ? termLen : Math.min(pw * 0.86, bodyW * 0.24);
          const termD = !isHorizPad ? termLen : Math.min(ph * 0.86, bodyD * 0.24);

          if (pad.rowTier === 'inner') {
            // Staggered inner row pad sits flush under the black epoxy inside the perimeter gaps
            const innerTerm = new THREE.Mesh(new THREE.BoxGeometry(pw * 0.85, 0.042, ph * 0.85), leadMat);
            innerTerm.position.set(px, 0.032, pz);
            chipGroup.add(innerTerm);
          } else {
            const clampX = isHorizPad ? Math.sign(px) * Math.max(0, Math.min(Math.abs(px), bodyW / 2 - termW / 2)) : px;
            const clampZ = !isHorizPad ? Math.sign(pz) * Math.max(0, Math.min(Math.abs(pz), bodyD / 2 - termD / 2)) : pz;

            const term = new THREE.Mesh(new THREE.BoxGeometry(termW, 0.042, termD), leadMat);
            term.position.set(clampX, 0.032, clampZ);
            chipGroup.add(term);

            // Exposed silver side-flank terminal wrapping up black epoxy edge
            const isLeftRightSide = Math.abs(px) >= Math.abs(pz);
            const flankW = isLeftRightSide ? 0.026 : termW * 0.92;
            const flankD = !isLeftRightSide ? 0.026 : termD * 0.92;
            const flankH = Math.min(0.1, bodyH * 0.28);
            const flankX = isLeftRightSide ? Math.sign(px || 1) * (bodyW / 2 + 0.008) : clampX;
            const flankZ = !isLeftRightSide ? Math.sign(pz || 1) * (bodyD / 2 + 0.008) : clampZ;

            const flank = new THREE.Mesh(new THREE.BoxGeometry(flankW, flankH, flankD), leadMat);
            flank.position.set(flankX, 0.038 + flankH / 2, flankZ);
            chipGroup.add(flank);
          }
        }
      });

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, 0.04, false);
    } else if (isQfp) {
      // =========================================================================
      // QFP / PLCC — LOW-PROFILE BLACK PART + SHORTER GULL-WING LEADS ON GREEN PCB
      // =========================================================================
      const D = dims?.D ?? 7.0;
      const E = dims?.E ?? 7.0;
      const H = dims?.H ?? 1.0;
      const s = 3.0 / Math.max(D, E, 3.0);
      const bodyW = D * s;
      const bodyD = E * s;
      // Reduced QFP body thickness & shorter gull-wing legs
      const bodyH = Math.max(0.14, Math.min(0.22, H * s * 0.5));
      const qfpLiftY = 0.048;

      const allPads = component.pads || [];
      const isExposedPadQfp = /(?:-|_)EP\b|EXPOSED/i.test(pkgUpper);
      const pads = allPads.filter(p => !p.isThermalPad);
      const maxPadX = Math.max(D / 2 + 0.6, ...allPads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.6, ...allPads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkscreenBrackets(bodyW, bodyD);

      if (isExposedPadQfp) {
        allPads
          .filter(p => p.isThermalPad)
          .forEach(pad => {
            addPcbCopperPad(
              pad.x * s,
              pad.y * s,
              pad.width * s,
              pad.height * s,
              true,
              pad.cornerRadius ? pad.cornerRadius * s : undefined
            );
          });
      }

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;

        addPcbCopperPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);

        const isHorizSide = Math.abs(px) >= Math.abs(pz);
        const side: 'left' | 'right' | 'top' | 'bottom' = isHorizSide
          ? px < 0
            ? 'left'
            : 'right'
          : pz < 0
          ? 'top'
          : 'bottom';
        const sideHalf = isHorizSide ? bodyW / 2 : bodyD / 2;
        // Terminate gull-wing foot short of pad outer edge leaving visible bare copper pad space
        const innerFootReach = isHorizSide ? Math.abs(px) + pw * 0.22 : Math.abs(pz) + ph * 0.22;
        const leadSpanOut = Math.max(0.18, innerFootReach - sideHalf);
        const leadW = Math.max(0.032, Math.min(0.12, isHorizSide ? ph * 0.54 : pw * 0.54));

        addGullWingLead(
          side,
          isHorizSide ? pz : px,
          sideHalf,
          leadSpanOut,
          leadW,
          qfpLiftY + bodyH * 0.45
        );
      });

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, qfpLiftY, {
        slanted: true,
        slopeRatio: 0.045,
        slopeRatioZ: 0.045,
        cornerChamfer: Math.min(bodyW, bodyD) * 0.026,
      });
    } else if (isDip) {
      // =========================================================================
      // DIP / THROUGH-HOLE — SLANTED BLACK BODY + STEPPED WIDE-SHOULDER PINS ON GREEN PCB
      // =========================================================================
      const isToPkg = pkgUpper.includes('TO-') || component.packageSpec?.family === 'TO';
      const D = dims?.D ?? 6.35;
      const E = dims?.E ?? 9.5;
      const H = dims?.H ?? 3.4;
      const s = 3.2 / Math.max(D, E, 4.0);
      const bodyW = Math.max(1.55, D * s * 0.88);
      const bodyD = Math.max(2.15, E * s * 0.96);
      const bodyH = isToPkg ? 0.78 : Math.max(0.86, Math.min(1.18, H * s * 0.92));
      const bottomY = 0.24;
      const waistY = bottomY + bodyH * 0.48;

      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 1.0, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.8, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      const pinEntries =
        pads.length > 0
          ? pads.map(p => ({ x: p.x * s, z: p.y * s, w: p.width * s, h: p.height * s, shape: p.shape }))
          : [-1.35, -0.45, 0.45, 1.35].flatMap((z, idx) => [
              { x: -1.5, z, w: 0.72, h: 0.52, shape: idx === 0 ? ('rect' as const) : ('oblong' as const) },
              { x: 1.5, z, w: 0.72, h: 0.52, shape: 'oblong' as const },
            ]);

      const dipHoles = pinEntries.map(pos => ({
        x: pos.x,
        z: pos.z,
        radius: Math.max(0.095, Math.min(pos.w, pos.h) * 0.27),
      }));
      addGreenPcbBoard(Math.max(4.8, maxPadX * 2 * s + 1.0), Math.max(4.6, maxPadZ * 2 * s + 1.0), dipHoles);

      const silkHalfW =
        !isToPkg && pads.length > 0
          ? Math.min(bodyW / 2 + 0.12, Math.min(...pads.map(p => Math.abs(p.x) * s - (p.width * s) / 2)) - 0.06)
          : bodyW / 2 + 0.18;
      const silkHalfD = Math.max(bodyD / 2 + 0.08, ...pads.map(p => Math.abs(p.y) * s + (p.height * s) / 2 + 0.06));
      const notchW = Math.min(0.32, silkHalfW * 0.42);
      const silkPts: THREE.Vector3[] = [
        new THREE.Vector3(-silkHalfW, 0.015, -silkHalfD),
        new THREE.Vector3(-notchW, 0.015, -silkHalfD),
        new THREE.Vector3(0, 0.015, -silkHalfD + notchW * 0.75),
        new THREE.Vector3(notchW, 0.015, -silkHalfD),
        new THREE.Vector3(silkHalfW, 0.015, -silkHalfD),
        new THREE.Vector3(silkHalfW, 0.015, silkHalfD),
        new THREE.Vector3(-silkHalfW, 0.015, silkHalfD),
        new THREE.Vector3(-silkHalfW, 0.015, -silkHalfD),
      ];
      pcbGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(silkPts), silkLineMat));

      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), silkDotMat);
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(-silkHalfW + 0.22, 0.02, -silkHalfD + 0.26);
      pcbGroup.add(dot);

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, bottomY, {
        showUCharNotch: !isToPkg,
        orientLengthwise: !isToPkg,
        slanted: !isToPkg,
        slopeRatio: 0.075,
        slopeRatioZ: 0.022,
      });

      const leftSortedZ = pinEntries.filter(p => p.x < 0).map(p => p.z).sort((a, b) => a - b);
      const rightSortedZ = pinEntries.filter(p => p.x >= 0).map(p => p.z).sort((a, b) => a - b);
      const minLeftZ = leftSortedZ[0] ?? 0;
      const maxLeftZ = leftSortedZ[leftSortedZ.length - 1] ?? 0;
      const minRightZ = rightSortedZ[0] ?? 0;
      const maxRightZ = rightSortedZ[rightSortedZ.length - 1] ?? 0;

      const addSteppedDipPin = (posX: number, posZ: number, padHWorld: number, isFirstPin: boolean, isLastPin: boolean) => {
        const sign = posX >= 0 ? 1 : -1;
        const legX = Math.abs(posX);
        const bodyHalfX = bodyW / 2;
        const baseCollarW = Math.min(0.42, Math.max(0.28, padHWorld * 0.56));
        const legHalfW = Math.min(0.095, baseCollarW * 0.24);
        const wideHalfW = baseCollarW * 0.58;
        const edgeNarrowHalfW = legHalfW * 1.18;
        const negZHalf = isFirstPin ? edgeNarrowHalfW : wideHalfW;
        const posZHalf = isLastPin ? edgeNarrowHalfW : wideHalfW;
        const collarW = negZHalf + posZHalf;
        const collarCenterOffZ = (posZHalf - negZHalf) / 2;
        const pinThick = 0.052;

        // 1. Curved upper shoulder emerging from body waist seam down to vertical knee
        const kneeY = Math.max(bottomY + 0.05, waistY - 0.14);
        const shoulderLen = Math.max(0.14, legX - bodyHalfX + 0.04);
        const sx0 = bodyHalfX - 0.04;
        const sx1 = legX;

        const shoulderShape = new THREE.Shape();
        shoulderShape.moveTo(sx0, waistY + pinThick * 0.52);
        shoulderShape.lineTo(sx0 + shoulderLen * 0.35, waistY + pinThick * 0.52);
        shoulderShape.quadraticCurveTo(sx1 + pinThick * 0.52, waistY + pinThick * 0.52, sx1 + pinThick * 0.52, kneeY);
        shoulderShape.lineTo(sx1 - pinThick * 0.48, kneeY);
        shoulderShape.quadraticCurveTo(sx1 - pinThick * 0.48, waistY - pinThick * 0.48, sx0 + shoulderLen * 0.25, waistY - pinThick * 0.48);
        shoulderShape.lineTo(sx0, waistY - pinThick * 0.48);
        shoulderShape.closePath();

        const shoulderGeo = new THREE.ExtrudeGeometry(shoulderShape, {
          depth: collarW,
          bevelEnabled: false,
          curveSegments: 8,
        });
        shoulderGeo.translate(0, 0, -collarW / 2);
        const shoulderMesh = new THREE.Mesh(shoulderGeo, leadMat);
        shoulderMesh.castShadow = true;
        if (sign < 0) shoulderMesh.scale.x = -1;
        shoulderMesh.position.z = posZ + collarCenterOffZ;
        chipGroup.add(shoulderMesh);

        // 2. Stepped flat vertical pin blade with rounded step & rounded U-tip
        const stepTopY = Math.max(0.15, kneeY - 0.18);
        const stepBotY = Math.max(0.08, stepTopY - 0.085);
        const tipY = -0.76;
        const tipArcY = tipY + legHalfW * 0.9;

        const bladeShape = new THREE.Shape();
        bladeShape.moveTo(-negZHalf, kneeY + 0.02);
        bladeShape.lineTo(posZHalf, kneeY + 0.02);
        bladeShape.lineTo(posZHalf, stepTopY);
        bladeShape.quadraticCurveTo(posZHalf, (stepTopY + stepBotY) / 2, legHalfW, stepBotY);
        bladeShape.lineTo(legHalfW, tipArcY);
        bladeShape.quadraticCurveTo(legHalfW, tipY, 0, tipY);
        bladeShape.quadraticCurveTo(-legHalfW, tipY, -legHalfW, tipArcY);
        bladeShape.lineTo(-legHalfW, stepBotY);
        bladeShape.quadraticCurveTo(-negZHalf, (stepTopY + stepBotY) / 2, -negZHalf, stepTopY);
        bladeShape.closePath();

        const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
          depth: pinThick,
          bevelEnabled: false,
          curveSegments: 8,
        });
        bladeGeo.translate(0, 0, -pinThick / 2);
        bladeGeo.rotateY(Math.PI / 2);

        const bladeMesh = new THREE.Mesh(bladeGeo, leadMat);
        bladeMesh.castShadow = true;
        bladeMesh.position.set(posX, 0, posZ);
        chipGroup.add(bladeMesh);
      };

      pinEntries.forEach(pos => {
        const minPad = Math.min(pos.w, pos.h);
        const drillR = Math.max(0.095, minPad * 0.27);
        const botPadY = -(PCB_THICKNESS + 0.024);
        const cornerR =
          pos.shape === 'round'
            ? pos.w / 2
            : pos.shape === 'oblong' || pos.shape === 'oval'
            ? Math.min(pos.w, pos.h) * 0.49
            : undefined;

        const padGeo = createRoundedCopperPadGeometry(pos.w, pos.h, 0.024, cornerR, false, drillR);
        const topPad = new THREE.Mesh(padGeo, goldPadMat);
        topPad.position.set(pos.x, 0, pos.z);
        pcbGroup.add(topPad);
        const botPad = new THREE.Mesh(padGeo, goldPadMat);
        botPad.position.set(pos.x, botPadY, pos.z);
        pcbGroup.add(botPad);

        const filletRing = new THREE.Mesh(
          new THREE.TorusGeometry(Math.max(0.11, drillR * 1.15), 0.032, 8, 16),
          solderMat
        );
        filletRing.rotation.x = Math.PI / 2;
        filletRing.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(filletRing);

        if (isToPkg) {
          const sign = pos.x >= 0 ? 1 : -1;
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.18, 0.13), leadMat);
          leg.position.set(pos.x, -0.05, pos.z);
          leg.castShadow = true;
          chipGroup.add(leg);
          const shoulderW = Math.max(0.16, Math.abs(pos.x) - bodyW / 2 + 0.1);
          const shoulder = new THREE.Mesh(new THREE.BoxGeometry(shoulderW, 0.09, 0.15), leadMat);
          shoulder.position.set(sign * (bodyW / 2 + shoulderW / 2 - 0.05), 0.54, pos.z);
          chipGroup.add(shoulder);
        } else {
          const rowMin = pos.x < 0 ? minLeftZ : minRightZ;
          const rowMax = pos.x < 0 ? maxLeftZ : maxRightZ;
          const isFirstPin = Math.abs(pos.z - rowMin) < 0.04 && rowMin !== rowMax;
          const isLastPin = Math.abs(pos.z - rowMax) < 0.04 && rowMin !== rowMax;
          addSteppedDipPin(pos.x, pos.z, pos.h, isFirstPin, isLastPin);
        }
      });
    } else {
      // =========================================================================
      // SOP / SOIC / SOT / TSSOP — THICKER SLANTED DOUBLE-BEVEL BODY + GULL-WING LEADS ON GREEN PCB
      // =========================================================================
      const D = dims?.D ?? (isSot ? 1.6 : isSop ? 5.2 : 3.9);
      const E = dims?.E ?? (isSot ? 2.9 : isSop ? 5.2 : 4.9);
      const H = dims?.H ?? (isTssop ? 0.78 : isSot ? 1.1 : isSop ? 1.75 : 1.65);
      const s = 2.8 / Math.max(D, E, 2.5);
      const allPads = component.pads || [];
      const pads = allPads.filter(p => !p.isThermalPad);
      const outerLeadZSpan =
        pads.length > 0 ? Math.max(...pads.map(p => Math.abs(p.y) * s + Math.min(0.14, (p.height * s) * 0.45))) : 0.72;
      const bodyW = Math.max(1.15, D * s);
      const bodyD = Math.max(outerLeadZSpan * 2 + 0.24, E * s * 0.88);
      const bodyH = isTssop
        ? Math.max(0.30, H * s * 0.68)
        : Math.max(0.66, H * s * (isSot ? 1.2 : isSop ? 1.12 : 1.18));
      const bottomY = isTssop ? 0.05 : 0.08;
      const waistY = bottomY + bodyH * 0.48;

      const maxPadX = Math.max(D / 2 + 0.9, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.6, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(Math.max(3.8, maxPadX * 2 * s + 1.0), Math.max(3.6, maxPadZ * 2 * s + 1.0));

      const silkHalfW =
        pads.length > 0
          ? Math.max(0.42, Math.min(bodyW / 2, Math.min(...pads.map(p => Math.abs(p.x) * s - (p.width * s) / 2)) - 0.06))
          : bodyW / 2;
      const silkHalfD = Math.max(bodyD / 2, maxPadZ * s + 0.08);
      const notchW = Math.min(0.24, silkHalfW * 0.42);
      const smtSilkPts: THREE.Vector3[] = [
        new THREE.Vector3(-silkHalfW, 0.015, -silkHalfD),
        new THREE.Vector3(-notchW, 0.015, -silkHalfD),
        new THREE.Vector3(0, 0.015, -silkHalfD + notchW * 0.75),
        new THREE.Vector3(notchW, 0.015, -silkHalfD),
        new THREE.Vector3(silkHalfW, 0.015, -silkHalfD),
        new THREE.Vector3(silkHalfW, 0.015, silkHalfD),
        new THREE.Vector3(-silkHalfW, 0.015, silkHalfD),
        new THREE.Vector3(-silkHalfW, 0.015, -silkHalfD),
      ];
      pcbGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(smtSilkPts), silkLineMat));

      const smtDot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), silkDotMat);
      smtDot.rotation.x = -Math.PI / 2;
      smtDot.position.set(-(maxPadX * s) - 0.22, 0.018, pads[0] ? pads[0].y * s : -bodyD / 2 + 0.28);
      pcbGroup.add(smtDot);

      allPads
        .filter(p => p.isThermalPad)
        .forEach(pad => {
          addPcbCopperPad(
            pad.x * s,
            pad.y * s,
            pad.width * s,
            pad.height * s,
            true,
            pad.cornerRadius ? pad.cornerRadius * s : undefined
          );
        });

      if (pads.length > 0) {
        pads.forEach(pad => {
          const px = pad.x * s;
          const pz = pad.y * s;
          const pw = pad.width * s;
          const ph = pad.height * s;

          addPcbCopperPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);

          if (isSot && px > 0 && ph > pw * 1.5) {
            // SOT-223 wide flat silver thermal/drain tab on right (+X)
            const tabReach = Math.abs(px) + pw * 0.22;
            const tabSpan = Math.max(0.2, tabReach - bodyW / 2);
            const tabThickness = 0.09;
            const tabWidthZ = Math.max(0.24, ph * 0.68);
            const tabMesh = new THREE.Mesh(
              new THREE.BoxGeometry(tabSpan + 0.08, tabThickness, tabWidthZ),
              leadMat
            );
            tabMesh.position.set(bodyW / 2 + tabSpan / 2 - 0.04, 0.025 + tabThickness / 2, pz);
            tabMesh.castShadow = true;
            chipGroup.add(tabMesh);
            return;
          }

          const side: 'left' | 'right' = px < 0 ? 'left' : 'right';
          // Leave distinct bare copper pad margin on outer edge + slightly narrower pin than pad
          const innerFootReach = Math.abs(px) + pw * 0.22;
          const leadSpanOut = Math.max(0.18, innerFootReach - bodyW / 2);
          const leadW = Math.max(0.08, Math.min(0.19, ph * 0.50));
          addGullWingLead(
            side,
            pz,
            bodyW / 2,
            leadSpanOut,
            leadW,
            waistY,
            isSoic ? 0.04 * 1.6 : 0.04
          );
        });
      } else {
        const leadsPerSide = isSot ? 3 : 4;
        const zSpacing = (bodyD * 0.72) / Math.max(1, leadsPerSide - 1);
        for (let i = 0; i < leadsPerSide; i++) {
          const zPos = -((leadsPerSide - 1) * zSpacing) / 2 + i * zSpacing;
          addPcbCopperPad(-(bodyW / 2 + 0.38), zPos, 0.65, 0.28, false);
          addPcbCopperPad(bodyW / 2 + 0.38, zPos, 0.65, 0.28, false);

          addGullWingLead('left', zPos, bodyW / 2, 0.42, 0.14, waistY, isSoic ? 0.04 * 1.6 : 0.04);
          addGullWingLead('right', zPos, bodyW / 2, 0.42, 0.14, waistY, isSoic ? 0.04 * 1.6 : 0.04);
        }
      }

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, bottomY, {
        orientLengthwise: !isSot,
        slanted: true,
        slopeRatio: 0.08,
        slopeRatioZ: 0.022,
      });
    }

    // Default isometric angle tilt
    modelGroup.rotation.y = 0.65;
    modelGroup.rotation.x = 0.3;

    const ctrl = {
      scene,
      camera,
      renderer,
      modelGroup,
      chipGroup,
      isMouseDown: false,
      prevMousePos: { x: 0, y: 0 },
    };
    controlsRef.current = ctrl;

    const onMouseDown = (e: MouseEvent) => {
      ctrl.isMouseDown = true;
      ctrl.prevMousePos = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!ctrl.isMouseDown) return;
      const dx = e.clientX - ctrl.prevMousePos.x;
      const dy = e.clientY - ctrl.prevMousePos.y;
      ctrl.modelGroup.rotation.y += dx * 0.012;
      ctrl.modelGroup.rotation.x += dy * 0.012;
      ctrl.prevMousePos = { x: e.clientX, y: e.clientY };
    };

    const onMouseUp = () => {
      ctrl.isMouseDown = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      camera.zoom = Math.max(0.4, Math.min(camera.zoom * zoomFactor, 3.5));
      camera.updateProjectionMatrix();
      setZoom(Number(camera.zoom.toFixed(2)));
    };

    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    container.addEventListener('wheel', onWheel, { passive: false });

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        ctrl.isMouseDown = true;
        ctrl.prevMousePos = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!ctrl.isMouseDown || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - ctrl.prevMousePos.x;
      const dy = e.touches[0].clientY - ctrl.prevMousePos.y;
      ctrl.modelGroup.rotation.y += dx * 0.012;
      ctrl.modelGroup.rotation.x += dy * 0.012;
      ctrl.prevMousePos = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const onTouchEnd = () => {
      ctrl.isMouseDown = false;
    };

    container.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });

    let animId: number;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (isRotatingRef.current && !ctrl.isMouseDown) {
        modelGroup.rotation.y += 0.007;
      }
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!mountRef.current) return;
      const newW = mountRef.current.clientWidth || 280;
      const newH = mountRef.current.clientHeight || 240;
      camera.aspect = newW / newH;
      camera.updateProjectionMatrix();
      renderer.setSize(newW, newH);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      container.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('resize', handleResize);

      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      scene.traverse(obj => {
        if ((obj as THREE.Mesh).geometry) {
          const g = (obj as THREE.Mesh).geometry;
          if (!disposedGeos.has(g)) {
            disposedGeos.add(g);
            g.dispose();
          }
        }
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) {
          mat.forEach(m => {
            if (!disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          });
        } else if (mat && !disposedMats.has(mat)) {
          disposedMats.add(mat);
          mat.dispose();
        }
      });
      texturesToDispose.forEach(t => t.dispose());
      pmremTarget.dispose();
      pmremGenerator.dispose();

      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, [component, isDip, isSil, isCap, isRes, isInd, isDiode, isLed, isCapDisk, isCapPol, isToPackage, isSmdTo, isThtTo, isXtal, isSot, isSoic, isSop, isQfn, isQfp, isBga, isPga, isModuleShielded, isBgaBareDie, isBgaCpuX64, pkg]);

  const handleZoom = (inOut: 'in' | 'out') => {
    if (!controlsRef.current) return;
    const cam = controlsRef.current.camera;
    cam.zoom = Math.max(0.4, Math.min(cam.zoom * (inOut === 'in' ? 1.25 : 0.8), 3.5));
    cam.updateProjectionMatrix();
    setZoom(Number(cam.zoom.toFixed(2)));
  };

  const handleReset = () => {
    if (!controlsRef.current) return;
    controlsRef.current.modelGroup.rotation.set(0.3, 0.65, 0);
    controlsRef.current.camera.zoom = 1;
    controlsRef.current.camera.updateProjectionMatrix();
    setZoom(1);
  };

  const formBadge = isModuleShielded
    ? 'Shielded PCB Module'
    : isSil
    ? 'Shrouded THT Connector'
    : isCapPol
    ? 'THT Electrolytic Capacitor'
    : isCapDisk
    ? 'THT Ceramic Disk Capacitor'
    : isInd
    ? 'SMD Chip Inductor'
    : isDiode
    ? 'SMD Switching / Schottky Diode'
    : isLed
    ? 'Surface-Mount Chip LED'
    : isThtTo
    ? pkgUpper.includes('TO-92')
      ? 'TO-92 D-Body Transistor'
      : 'Power Through-Hole Package'
    : isSmdTo
    ? 'DPAK / D2PAK Power SMD'
    : isCap
    ? 'Ceramic SMT Capacitor'
    : isRes
    ? 'Thick-Film SMT Resistor'
    : isXtal
    ? '4-Pad SMD Crystal'
    : isBgaCpuX64
    ? 'x64 CPU BGA'
    : isBgaBareDie
    ? 'Compact Black BGA'
    : 'Compact Black IC';

  return (
    <div className="relative w-full h-full min-h-[220px] bg-slate-100 rounded overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing">
      <div ref={mountRef} className="w-full h-full" />

      <div className="absolute bottom-2 right-2 flex items-center gap-1 bg-black/80 p-1 rounded-md text-white/90 text-xs shadow-md">
        <button
          type="button"
          onClick={() => setIsRotating(!isRotating)}
          title={isRotating ? 'Pause rotation' : 'Start rotation'}
          className="p-1 hover:bg-white/20 rounded transition cursor-pointer"
        >
          {isRotating ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => setShowChip(prev => !prev)}
          title={showChip ? 'Hide chip body to inspect PCB footprint' : 'Show chip body'}
          className={`p-1 rounded transition cursor-pointer ${
            showChip ? 'hover:bg-white/20 text-white' : 'bg-emerald-600/80 hover:bg-emerald-600 text-white'
          }`}
          aria-label={showChip ? 'Hide chip' : 'Show chip'}
        >
          {showChip ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => handleZoom('in')}
          title="Zoom In"
          className="p-1 hover:bg-white/20 rounded transition cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleZoom('out')}
          title="Zoom Out"
          className="p-1 hover:bg-white/20 rounded transition cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleReset}
          title="Reset Camera"
          className="p-1 hover:bg-white/20 rounded transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <span className="px-1 text-[10px] text-gray-300 font-mono">{(zoom * 100).toFixed(0)}%</span>
      </div>
      <div className="absolute top-2 left-2 pointer-events-none text-[10px] font-mono text-cyan-400 bg-black/80 px-1.5 py-0.5 rounded">
        {pkg} 3D ({component.packageSpec?.dimensions.H ? `${component.packageSpec.dimensions.H}mm H • ` : ''}
        {formBadge}{!showChip ? ' • Chip Hidden' : ''}) • Drag/Zoom
      </div>
    </div>
  );
};
