import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ZoomIn, ZoomOut, RotateCcw, Play, Pause, Eye, EyeOff } from 'lucide-react';
import { ElectronicComponent } from '../types';
import { resolveComponentTaxonomy } from '../utils/componentClassifier';
import { findPackageInLibrary, isSmdToPackage } from '../utils/packageLibrary';
import {
  buildUsbConnectorAssembly,
  buildVerticalEeTransformerAssembly,
  buildUuCommonModeChokeAssembly,
} from '../utils/threeChipBuilder';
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
} from '../utils/specialTextures';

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
    requestRender?: () => void;
  } | null>(null);

  useEffect(() => {
    isRotatingRef.current = isRotating;
    if (isRotating) controlsRef.current?.requestRender?.();
  }, [isRotating]);

  useEffect(() => {
    showChipRef.current = showChip;
    if (controlsRef.current?.chipGroup) {
      controlsRef.current.chipGroup.visible = showChip;
      controlsRef.current.requestRender?.();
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
  const isSoic =
    !isModuleShielded &&
    !pkgUpper.includes('DFN') &&
    (fam === 'SOIC' || (pkgUpper.includes('SOIC') && !pkgUpper.includes('TSSOP') && !pkgUpper.includes('SSOP')));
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

    // 2. Renderer + Software-GL detection BEFORE context creation + PMREM RoomEnvironment
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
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

    const isPassiveSeries =
      pkgUpper.startsWith('RES-') ||
      pkgUpper.startsWith('CAP-') ||
      pkgUpper.startsWith('IND-') ||
      fam === 'RES' ||
      fam === 'CAP' ||
      fam === 'IND';
    const libSpec = findPackageInLibrary(pkgUpper);
    const dims = isPassiveSeries ? libSpec?.dimensions || component.packageSpec?.dimensions : component.packageSpec?.dimensions || libSpec?.dimensions;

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
            hideMarking?: boolean;
          } = false
    ) => {
      const opts =
        typeof options === 'boolean'
          ? { showUCharNotch: options, orientLengthwise: options, slanted: false, slopeRatio: 0.08, slopeRatioZ: 0.022, cornerChamfer: 0, hideMarking: false }
          : {
              showUCharNotch: Boolean(options.showUCharNotch),
              orientLengthwise: Boolean(options.orientLengthwise),
              slanted: Boolean(options.slanted),
              slopeRatio: options.slopeRatio ?? 0.08,
              slopeRatioZ: options.slopeRatioZ ?? Math.min(options.slopeRatio ?? 0.08, 0.022),
              cornerChamfer: options.cornerChamfer ?? 0,
              hideMarking: Boolean(options.hideMarking),
            };

      const topMat = opts.hideMarking
        ? epoxySideMat
        : (() => {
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
            return new THREE.MeshStandardMaterial({
              map: bodyTex,
              roughness: 0.48,
              metalness: 0.16,
            });
          })();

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
      const thick = leadThick * 2;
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
      holeRadius?: number,
      isOctagonChamfer = false
    ): THREE.ExtrudeGeometry => {
      const hw = pw / 2;
      const hh = ph / 2;
      const r = Math.min(
        Math.max(0.006, cornerRadiusPx && cornerRadiusPx > 0 ? cornerRadiusPx : Math.min(pw, ph) * 0.1),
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

      if (holeRadius && holeRadius > 0.005) {
        const safeR = Math.min(holeRadius, Math.min(hw, hh) * 0.85);
        const hp = new THREE.Path();
        hp.absarc(0, 0, safeR, 0, Math.PI * 2, true);
        shape.holes.push(hp);
      }

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
        curveSegments: isFullCircle || isStadium ? 24 : 12,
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
      // CERAMIC SMT CAPACITOR — RECTANGULAR BROWN CERAMIC CORE + SILVER TERMINATIONS
      // =========================================================================
      const D = dims?.D ?? 2.0;
      const E = dims?.E ?? 1.25;
      const H = dims?.H ?? E;
      const s = 2.4 / Math.max(D, E, 1.5);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.18 * s, H * s);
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
      const core = new THREE.Mesh(new THREE.BoxGeometry(coreW, bodyH, bodyD), capMat);
      core.position.y = 0.025 + bodyH / 2;
      core.castShadow = true;
      chipGroup.add(core);
      [-1, 1].forEach(sign => {
        const term = new THREE.Mesh(
          new THREE.BoxGeometry(capW, bodyH + 0.025, bodyD + 0.025),
          leadMat
        );
        term.position.set(sign * (coreW / 2 + capW / 2), 0.025 + bodyH / 2, 0);
        term.castShadow = true;
        chipGroup.add(term);
      });
    } else if (isRes) {
      // =========================================================================
      // SMT RESISTOR — RECTANGULAR CERAMIC BASE + THIN BLACK TOP LAYER + MARKING + SILVER CAPS
      // =========================================================================
      const D = dims?.D ?? 2.0;
      const E = dims?.E ?? 1.25;
      const H = dims?.H ?? 0.55;
      const s = 2.4 / Math.max(D, E, 1.5);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.28, H * s);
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
      const topLayerH = Math.max(0.06, bodyH * 0.22);
      const ceramicH = Math.max(0.1, bodyH - topLayerH);

      const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.05 });
      const core = new THREE.Mesh(new THREE.BoxGeometry(coreW, ceramicH, bodyD), ceramicMat);
      core.position.y = 0.025 + ceramicH / 2;
      core.castShadow = true;
      chipGroup.add(core);

      const blackLayerMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.62, metalness: 0.08 });
      const topLayer = new THREE.Mesh(new THREE.BoxGeometry(coreW, topLayerH, bodyD), blackLayerMat);
      topLayer.position.y = 0.025 + ceramicH + topLayerH / 2;
      topLayer.castShadow = true;
      chipGroup.add(topLayer);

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
      const resMark = new THREE.Mesh(new THREE.PlaneGeometry(coreW * 0.78, bodyD * 0.68), resMarkMat);
      resMark.rotation.x = -Math.PI / 2;
      resMark.position.y = 0.025 + bodyH + 0.004;
      chipGroup.add(resMark);
      [-1, 1].forEach(sign => {
        const term = new THREE.Mesh(
          new THREE.BoxGeometry(termW, bodyH + 0.025, bodyD + 0.025),
          leadMat
        );
        term.position.set(sign * (coreW / 2 + termW / 2), 0.025 + bodyH / 2, 0);
        term.castShadow = true;
        chipGroup.add(term);
      });
    } else if (isInd) {
      // =========================================================================
      // SMD CHIP INDUCTOR — RECTANGULAR DEEP-BLUE WHOLE BODY + SILVER CAPS + STYLE C SILK
      // =========================================================================
      const D = dims?.D ?? 1.6;
      const E = dims?.E ?? 0.8;
      const H = dims?.H ?? 0.8;
      const s = 2.4 / Math.max(D, E, 1.5);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.38, H * s);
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
      const deepBlueMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.38, metalness: 0.1 });
      const core = new THREE.Mesh(new THREE.BoxGeometry(coreW, bodyH, bodyD), deepBlueMat);
      core.position.y = 0.025 + bodyH / 2;
      core.castShadow = true;
      chipGroup.add(core);
      [-1, 1].forEach(sign => {
        const term = new THREE.Mesh(
          new THREE.BoxGeometry(capW, bodyH + 0.025, bodyD + 0.025),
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
        const span = Math.max(0.28, Math.abs(px) + pw * 0.2 - bodyW / 2);
        const leg = new THREE.Mesh(new THREE.BoxGeometry(span + 0.14, 0.19, bodyD * 0.64), leadMat);
        leg.position.set(sign * (bodyW / 2 + span / 2 - 0.05), 0.025 + 0.095, 0);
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
      const domeColor = lowerName.includes('white')
        ? 0xf8fafc
        : lowerName.includes('green')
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
      // THT CERAMIC DISK CAPACITOR — GLOSSY TERRACOTTA PILL ("104") + EPOXY SKIRTS
      // =========================================================================
      const D = dims?.D ?? 5.5;
      const E = dims?.E ?? 2.0;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 1.0, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 1.0, ...pads.map(p => Math.abs(p.y) + p.height / 2));
      const s = 2.6 / Math.max(D, maxPadX * 1.4, 4.0);
      const discR = Math.max(0.85, (D * s) / 2);
      const discT = Math.max(0.38, Math.min(1.15, E * s * 0.95));
      const standY = 0.72;
      const diskCenterY = standY + discR;

      const pinEntries = pads.map(p => ({ x: p.x * s, z: p.y * s, w: p.width * s, h: p.height * s }));
      const holes = pinEntries.map(p => ({ x: p.x, z: p.z, radius: Math.max(0.08, Math.min(p.w, p.h) * 0.27) }));
      addGreenPcbBoard(Math.max(3.8, maxPadX * 2 * s + 1.1), Math.max(3.2, maxPadZ * 2 * s + 1.1), holes);

      // Style G oval capsule outline + parallel-plate capacitor symbol
      const sortedPins = [...pinEntries].sort((a, b) => a.x - b.x);
      const leftEdge = sortedPins[0] ? sortedPins[0].x + sortedPins[0].w / 2 : -discR * 0.5;
      const rightEdge = sortedPins[1] ? sortedPins[1].x - sortedPins[1].w / 2 : discR * 0.5;
      const plateOff = Math.max(0.08, Math.min(0.22, (rightEdge - leftEdge) * 0.16));
      const plateHalfZ = Math.max(0.2, discT * 0.62);
      const capOutlinePts: THREE.Vector3[] = [];
      const capsuleRx = Math.max(discR, maxPadX * s * 0.72);
      const capsuleRz = Math.max(discT * 0.75, 0.36);
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        capOutlinePts.push(new THREE.Vector3(Math.cos(a) * capsuleRx, 0.015, Math.sin(a) * capsuleRz));
      }
      pcbGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(capOutlinePts), silkLineMat));
      addSilkSeg(leftEdge + 0.06, 0, -plateOff, 0, 0.045);
      addSilkSeg(-plateOff, -plateHalfZ, -plateOff, plateHalfZ, 0.055);
      addSilkSeg(plateOff, -plateHalfZ, plateOff, plateHalfZ, 0.055);
      addSilkSeg(plateOff, 0, rightEdge - 0.06, 0, 0.045);

      const diskMat = new THREE.MeshStandardMaterial({ color: 0xd96226, roughness: 0.24, metalness: 0.04 });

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

        const leadH = standY + discR * 0.35 + PCB_THICKNESS + 0.36;
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, leadH, 12), leadMat);
        wire.position.set(pos.x, standY + discR * 0.35 - leadH / 2, pos.z);
        wire.castShadow = true;
        chipGroup.add(wire);

        // Compact epoxy skirt tucked flush at disk base (does not overflow onto legs)
        const skirtH = Math.max(0.14, discR * 0.22);
        const skirt = new THREE.Mesh(
          new THREE.CylinderGeometry(Math.max(0.12, discT * 0.26), 0.1, skirtH, 14),
          diskMat
        );
        skirt.position.set(pos.x, standY + skirtH * 0.55 + discR * 0.06, pos.z);
        skirt.scale.set(1.02, 1, 0.72);
        skirt.castShadow = true;
        chipGroup.add(skirt);
      });

      const pill = new THREE.Mesh(new THREE.SphereGeometry(discR, 36, 24), diskMat);
      pill.scale.set(1, 0.96, Math.max(0.26, discT / (discR * 2)));
      pill.position.y = diskCenterY;
      pill.castShadow = true;
      chipGroup.add(pill);

      const codeMatch = component.name.match(/(\d{3})/);
      const labelTex = registerTex(createDiskCapLabelTexture(codeMatch ? codeMatch[1] : '104'));
      const labelMat = new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, depthWrite: false });
      const labelSize = discR * 1.15;
      const curvedCapGeo = makeCurvedDecalGeo(labelSize, labelSize, discR, discR * 0.96, discT * 0.5, 0.02);
      [-1, 1].forEach(sign => {
        const decal = new THREE.Mesh(curvedCapGeo, labelMat);
        decal.position.set(0, diskCenterY, 0);
        if (sign < 0) decal.rotation.y = Math.PI;
        chipGroup.add(decal);
      });
    } else if (isMov) {
      // =========================================================================
      // BLUE METAL OXIDE VARISTOR (MOV-05D .. MOV-20D)
      // =========================================================================
      const D = dims?.D ?? 14.0;
      const E = dims?.E ?? 4.8;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 1.0, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 1.0, ...pads.map(p => Math.abs(p.y) + p.height / 2));
      const s = 2.6 / Math.max(D, maxPadX * 1.4, 4.0);
      const discR = Math.max(0.95, (D * s) / 2);
      const discT = Math.max(0.42, Math.min(1.25, E * s * 0.95));
      const standY = 0.78;
      const diskCenterY = standY + discR;

      const pinEntries = pads.map(p => ({ x: p.x * s, z: p.y * s, w: p.width * s, h: p.height * s }));
      const holes = pinEntries.map(p => ({ x: p.x, z: p.z, radius: Math.max(0.11, Math.min(p.w, p.h) * 0.36) }));
      addGreenPcbBoard(Math.max(3.8, maxPadX * 2 * s + 1.2), Math.max(3.2, maxPadZ * 2 * s + 1.2), holes);

      const movMat = new THREE.MeshStandardMaterial({ color: 0x1d70d8, roughness: 0.22, metalness: 0.05 });

      pinEntries.forEach(pos => {
        const drillR = Math.max(0.11, Math.min(pos.w, pos.h) * 0.36);
        const padGeo = createRoundedCopperPadGeometry(pos.w, pos.h, 0.024, pos.w / 2, false, drillR);
        const topPad = new THREE.Mesh(padGeo, goldPadMat);
        topPad.position.set(pos.x, 0, pos.z);
        pcbGroup.add(topPad);
        const botPad = new THREE.Mesh(padGeo, goldPadMat);
        botPad.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(botPad);
        const filletRing = new THREE.Mesh(new THREE.TorusGeometry(Math.max(0.12, drillR * 1.15), 0.03, 8, 14), solderMat);
        filletRing.rotation.x = Math.PI / 2;
        filletRing.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(filletRing);

        const leadH = standY + discR * 0.35 + PCB_THICKNESS + 0.36;
        const wireR = Math.max(0.088, 0.32 * s);
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(wireR, wireR, leadH, 12), leadMat);
        wire.position.set(pos.x, standY + discR * 0.35 - leadH / 2, pos.z);
        wire.castShadow = true;
        chipGroup.add(wire);

        const skirtH = Math.max(0.16, discR * 0.24);
        const skirt = new THREE.Mesh(
          new THREE.CylinderGeometry(Math.max(0.14, discT * 0.28), 0.11, skirtH, 14),
          movMat
        );
        skirt.position.set(pos.x, standY + skirtH * 0.55 + discR * 0.06, pos.z);
        skirt.scale.set(1.02, 1, 0.72);
        skirt.castShadow = true;
        chipGroup.add(skirt);
      });

      const pill = new THREE.Mesh(new THREE.SphereGeometry(discR, 36, 24), movMat);
      pill.scale.set(1, 0.96, Math.max(0.3, discT / (discR * 2)));
      pill.position.y = diskCenterY;
      pill.castShadow = true;
      chipGroup.add(pill);

      const sizeMatch = pkgUpper.match(/MOV-(\d+D)/) || component.name.match(/(\d+D)/i);
      const rateMatch = component.name.match(/(\d{3}[JKM])/i);
      const labelTex = registerTex(createMovLabelTexture(sizeMatch ? sizeMatch[1].toUpperCase() : '10D', rateMatch ? rateMatch[1].toUpperCase() : '471K'));
      const labelMat = new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, depthWrite: false });
      const labelSize = discR * 1.48;
      const curvedMovGeo = makeCurvedDecalGeo(labelSize, labelSize, discR, discR * 0.96, discT * 0.5, 0.025);
      [-1, 1].forEach(sign => {
        const decal = new THREE.Mesh(curvedMovGeo, labelMat);
        decal.position.set(0, diskCenterY, 0);
        if (sign < 0) decal.rotation.y = Math.PI;
        chipGroup.add(decal);
      });
    } else if (isToroid) {
      // =========================================================================
      // VERTICAL MIX-26 IRON POWDER CORE TOROID POWER INDUCTOR (TOROID-T50..T130-26)
      // =========================================================================
      const D = dims?.D ?? 17.5;
      const E = dims?.E ?? 6.2;
      const pads = component.pads || [];
      const s = 3.0 / Math.max(D, E * 1.6, 10.0);
      const outerR = Math.max(0.95, (D * s) / 2);
      const tubeR = Math.max(0.32, E * s * 0.42);
      const majorR = Math.max(tubeR * 1.35, outerR - tubeR);
      const centerY = outerR + 0.14;

      const pinEntries = pads.map(p => ({ x: p.x * s, z: p.y * s, w: Math.max(0.16, p.width * s), h: Math.max(0.16, p.height * s) }));
      const holes = pinEntries.map(p => ({ x: p.x, z: p.z, radius: Math.max(0.08, Math.min(p.w, p.h) * 0.32) }));
      addGreenPcbBoard(Math.max(4.4, outerR * 2 + 1.8), Math.max(3.8, tubeR * 2.2 + 2.0), holes);

      // Silkscreen rectangle showing standing toroid footprint
      const rx = outerR * 1.04;
      const rz = (tubeR * 2.2) / 2;
      addSilkSeg(-rx, -rz, rx, -rz, 0.045);
      addSilkSeg(rx, -rz, rx, rz, 0.045);
      addSilkSeg(rx, rz, -rx, rz, 0.045);
      addSilkSeg(-rx, rz, -rx, -rz, 0.045);

      const coreYellowMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.48, metalness: 0.06 });
      const coreWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f2e6, roughness: 0.52, metalness: 0.04 });
      const coreRing = new THREE.Mesh(new THREE.TorusGeometry(majorR, tubeR * 0.96, 18, 40), coreYellowMat);
      coreRing.position.set(0, centerY, 0);
      coreRing.castShadow = true;
      chipGroup.add(coreRing);

      const innerBand = new THREE.Mesh(new THREE.CylinderGeometry(majorR - tubeR * 0.88, majorR - tubeR * 0.88, tubeR * 1.38, 36, 1, true), coreWhiteMat);
      innerBand.rotation.x = Math.PI / 2;
      innerBand.position.set(0, centerY, 0);
      chipGroup.add(innerBand);

      [-1, 1].forEach(zSign => {
        const sideFace = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.06, majorR - tubeR * 0.85), majorR + tubeR * 0.65, 36), coreWhiteMat);
        sideFace.position.set(0, centerY, zSign * tubeR * 0.82);
        if (zSign < 0) sideFace.rotation.y = Math.PI;
        chipGroup.add(sideFace);
      });

      const copperMat = new THREE.MeshStandardMaterial({ color: 0xc97336, roughness: 0.22, metalness: 0.88 });
      const turns = Math.max(18, Math.min(34, Math.round(D * 1.45)));
      const wireR = Math.max(0.048, (Math.PI * 2 * (majorR - tubeR * 0.6) / turns) * 0.36);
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
      chipGroup.add(coilMesh);

      const barrelMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.25, side: THREE.DoubleSide });
      pinEntries.forEach(pos => {
        const drillR = Math.max(0.08, Math.min(pos.w, pos.h) * 0.32);
        const padGeo = createRoundedCopperPadGeometry(pos.w, pos.h, 0.024, pos.w / 2, false, drillR);
        const topPad = new THREE.Mesh(padGeo, goldPadMat);
        topPad.position.set(pos.x, 0, pos.z);
        pcbGroup.add(topPad);
        const botPad = new THREE.Mesh(padGeo, goldPadMat);
        botPad.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(botPad);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, PCB_THICKNESS + 0.048, 12, 1, true), barrelMat);
        barrel.position.set(pos.x, -PCB_THICKNESS / 2, pos.z);
        pcbGroup.add(barrel);

        const leadH = centerY - majorR * 0.45 + PCB_THICKNESS + 0.32;
        const lead = new THREE.Mesh(new THREE.CylinderGeometry(wireR * 1.15, wireR * 1.15, leadH, 10), leadMat);
        lead.position.set(pos.x, centerY - majorR * 0.45 - leadH / 2, pos.z);
        lead.castShadow = true;
        chipGroup.add(lead);
      });
    } else if (isUsb || isXfmrEe || isCmcUu) {
      const D = dims?.D ?? 14.0;
      const E = dims?.E ?? 14.0;
      const H = dims?.H ?? 14.0;
      const pads = component.pads || [];
      const maxSpan = Math.max(D, E, H * 0.9, 6.0);
      const s = 3.0 / maxSpan;
      const bodyW = D * s;
      const bodyD = E * s;

      const thtPads = pads.filter(p => p.type === 'tht');
      const holes = thtPads.map(p => ({
        x: p.x * s,
        z: p.y * s,
        radius: Math.max(0.06, Math.min(p.width, p.height) * s * 0.27),
      }));
      addGreenPcbBoard(Math.max(4.4, bodyW + 1.8), Math.max(4.0, bodyD + 1.8), holes);

      pads.forEach(p => {
        const px = p.x * s;
        const pz = p.y * s;
        const pw = Math.max(0.04, p.width * s);
        const ph = Math.max(0.04, p.height * s);
        if (p.type === 'tht') {
          const drillR = Math.max(0.06, Math.min(pw, ph) * 0.27);
          const padGeo = createRoundedCopperPadGeometry(pw, ph, 0.024, Math.min(pw, ph) * 0.45, false, drillR);
          const topPad = new THREE.Mesh(padGeo, goldPadMat);
          topPad.position.set(px, 0, pz);
          pcbGroup.add(topPad);
          const botPad = new THREE.Mesh(padGeo, goldPadMat);
          botPad.position.set(px, -(PCB_THICKNESS + 0.024), pz);
          pcbGroup.add(botPad);
          const wall = new THREE.Mesh(
            new THREE.CylinderGeometry(drillR, drillR, PCB_THICKNESS + 0.048, 12, 1, true),
            new THREE.MeshStandardMaterial({ color: 0xd99b1e, metalness: 0.86, roughness: 0.24, side: THREE.DoubleSide })
          );
          wall.position.set(px, -PCB_THICKNESS / 2, pz);
          pcbGroup.add(wall);
        } else {
          const padGeo = createRoundedCopperPadGeometry(pw, ph, 0.024, Math.min(pw, ph) * 0.14, false, 0);
          const pm = new THREE.Mesh(padGeo, goldPadMat);
          pm.position.set(px, 0, pz);
          pcbGroup.add(pm);
        }
      });

      if (isUsb) {
        buildUsbConnectorAssembly(chipGroup, pkgUpper, D, E, H, s, 0.025, pads, leadMat, goldPadMat);
      } else if (isXfmrEe) {
        buildVerticalEeTransformerAssembly(chipGroup, D, E, H, s, 0.025, pads, leadMat);
      } else {
        buildUuCommonModeChokeAssembly(chipGroup, D, E, H, s, 0.025, pads, leadMat);
      }
    } else if (isPot) {
      // =========================================================================
      // VARIABLE RESISTORS / TRIMMERS / RHEOSTATS (RM065, RM063, 3296, 3362P, WH148)
      // =========================================================================
      const D = dims?.D ?? 9.53;
      const E = dims?.E ?? 4.83;
      const H = dims?.H ?? 10.0;
      const pads = component.pads || [];
      const maxSpan = Math.max(D, E, H * 0.85, 6.0);
      const s = 2.8 / maxSpan;
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = H * s;

      const pinEntries = pads.map(p => ({ x: p.x * s, z: p.y * s, w: p.width * s, h: p.height * s }));
      const holes = pinEntries.map(p => ({ x: p.x, z: p.z, radius: Math.max(0.08, Math.min(p.w, p.h) * 0.27) }));
      addGreenPcbBoard(Math.max(4.2, bodyW + 2.0), Math.max(3.8, bodyD + 2.2), holes);

      pinEntries.forEach(pos => {
        const drillR = Math.max(0.08, Math.min(pos.w, pos.h) * 0.27);
        const padGeo = createRoundedCopperPadGeometry(pos.w, pos.h, 0.024, pos.w / 2, false, drillR);
        const topPad = new THREE.Mesh(padGeo, goldPadMat);
        topPad.position.set(pos.x, 0, pos.z);
        pcbGroup.add(topPad);
        const botPad = new THREE.Mesh(padGeo, goldPadMat);
        botPad.position.set(pos.x, -(PCB_THICKNESS + 0.024), pos.z);
        pcbGroup.add(botPad);
        const pinH = 0.72 + PCB_THICKNESS + 0.35;
        const pinMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, pinH, 10), leadMat);
        pinMesh.position.set(pos.x, 0.45 - pinH / 2, pos.z);
        chipGroup.add(pinMesh);
      });

      if (pkgUpper.includes('RM065') || pkgUpper.includes('RM063')) {
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x9c7b56, roughness: 0.72, metalness: 0.06 });
        const metalMat = new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.3, metalness: 0.85 });
        const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW, 0.42, bodyD), baseMat);
        base.position.y = 0.35;
        base.castShadow = true;
        chipGroup.add(base);
        const track = new THREE.Mesh(new THREE.CylinderGeometry(bodyW * 0.44, bodyW * 0.44, 0.28, 24), new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.75 }));
        track.position.set(0, 0.65, -bodyD * 0.06);
        chipGroup.add(track);
        const wiper = new THREE.Mesh(new THREE.CylinderGeometry(bodyW * 0.36, bodyW * 0.36, 0.2, 24), metalMat);
        wiper.position.set(0, 0.84, -bodyD * 0.06);
        chipGroup.add(wiper);
        const slot = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.42, 0.08, 0.16), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 }));
        slot.position.set(0, 0.96, -bodyD * 0.06);
        chipGroup.add(slot);
      } else if (pkgUpper.includes('WH148')) {
        const canMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.84 });
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.55, metalness: 0.08 });
        const canR = Math.max(1.05, bodyW * 0.45);
        const can = new THREE.Mesh(new THREE.CylinderGeometry(canR, canR, 1.35, 28), canMat);
        can.position.y = 0.88;
        can.castShadow = true;
        chipGroup.add(can);
        const wafer = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.9, 0.42, bodyD * 0.5), baseMat);
        wafer.position.set(0, 0.38, 5.0 * s);
        chipGroup.add(wafer);
        const bush = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.85, 20), new THREE.MeshStandardMaterial({ color: 0xd4a64a, roughness: 0.26, metalness: 0.86 }));
        bush.position.y = 1.9;
        chipGroup.add(bush);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.85, 20), canMat);
        shaft.position.y = 3.1;
        shaft.castShadow = true;
        chipGroup.add(shaft);
      } else {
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
        block.position.y = 0.24 + bodyH / 2;
        block.castShadow = true;
        chipGroup.add(block);

        const screwR = Math.max(0.24, Math.min(bodyW, bodyD) * 0.24);
        const screw = new THREE.Mesh(new THREE.CylinderGeometry(screwR, screwR, 0.36, 18), brassMat);
        if (pkgUpper.includes('3296X')) {
          screw.rotation.z = Math.PI / 2;
          screw.position.set(bodyW / 2 + 0.14, 0.24 + bodyH * 0.72, 0);
        } else {
          screw.position.set(bodyW * 0.28, 0.24 + bodyH + 0.15, 0);
        }
        chipGroup.add(screw);
        const groove = new THREE.Mesh(new THREE.BoxGeometry(screwR * 1.8, 0.06, 0.08), new THREE.MeshStandardMaterial({ color: 0x33270d, roughness: 0.8 }));
        groove.position.copy(screw.position);
        if (pkgUpper.includes('3296X')) {
          groove.position.x += 0.18;
          groove.rotation.z = Math.PI / 2;
        } else {
          groove.position.y += 0.19;
        }
        chipGroup.add(groove);
      }
    } else if (isCapPol) {
      // =========================================================================
      // THT POLARIZED ELECTROLYTIC CAPACITOR — LATHE PROFILE WITH WAIST GROOVE
      // =========================================================================
      const D = dims?.D ?? 8.0;
      const H = dims?.H ?? 11.5;
      const pads = component.pads || [];
      const s = 2.8 / Math.max(D, H * 0.72, 6.0);
      const canR = Math.max(0.75, (D * s) * 0.48);
      const canH = Math.max(1.65, H * s * 0.94);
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

        // Negative (-X) leg slightly shorter than positive (+X) leg
        const belowLen = pos.x < 0 ? 0.28 : 0.48;
        const leadH = standY + 0.2 + PCB_THICKNESS + belowLen;
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.065, canR * 0.065), Math.max(0.065, canR * 0.065), leadH, 12), leadMat);
        wire.position.set(pos.x, standY + 0.2 - leadH / 2, pos.z);
        wire.castShadow = true;
        chipGroup.add(wire);
      });

      const capMatch = component.name.match(/(\d+(?:\.\d+)?)\s*u?F/i);
      const voltMatch = component.name.match(/(\d+(?:\.\d+)?)\s*V/i);
      const capText = capMatch ? `${capMatch[1]}µF` : '2200µF';
      const voltText = voltMatch ? `${voltMatch[1]}V` : '25V';
      const sleeveTex = registerTex(createElectrolyticSleeveTexture(capText, voltText));
      const topTex = registerTex(createElectrolyticTopVentTexture());

      const sleeveMat = new THREE.MeshStandardMaterial({ map: sleeveTex, roughness: 0.34, metalness: 0.14 });
      const aluTopMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.24, metalness: 0.88 });
      const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0f141a, roughness: 0.86, metalness: 0.04 });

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
      const canMesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 40), sleeveMat);
      canMesh.position.y = standY;
      canMesh.castShadow = true;
      chipGroup.add(canMesh);

      const topCap = new THREE.Mesh(new THREE.CircleGeometry(rTop * 1.01, 36), aluTopMat);
      topCap.rotation.x = -Math.PI / 2;
      topCap.position.y = standY + canH + 0.004;
      chipGroup.add(topCap);

      const botCap = new THREE.Mesh(new THREE.CircleGeometry(rBot * 1.01, 32), rubberMat);
      botCap.rotation.x = Math.PI / 2;
      botCap.position.y = standY - 0.002;
      chipGroup.add(botCap);
    } else if (isCapTant) {
      // =========================================================================
      // GOLDEN-YELLOW SMT POLARIZED TANTALUM CAPACITOR (A, B, C, D, E, V)
      // =========================================================================
      const D = dims?.D ?? 7.3;
      const E = dims?.E ?? 4.3;
      const H = dims?.H ?? 2.8;
      const s = 2.6 / Math.max(D, E, 3.2);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = H * s;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.7, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.7, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkscreenBrackets(bodyW, bodyD, 0.14);
      const plusX = -(bodyW / 2 + 0.3);
      addSilkSeg(plusX - 0.12, 0, plusX + 0.12, 0, 0.04);
      addSilkSeg(plusX, -0.12, plusX, 0.12, 0.04);
      pads.forEach(pad => {
        addPcbCopperPad(pad.x * s, pad.y * s, pad.width * s, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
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

      const hw = bodyW / 2;
      const hh = bodyH;
      const taper = Math.min(bodyW * 0.04, 0.22 * s);
      const midY = hh * 0.45;
      const liftY = 0.06;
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
      chipGroup.add(body);

      const topW = (hw - taper) * 1.94;
      const topD = bodyD * 0.94;
      const topPlate = new THREE.Mesh(new THREE.PlaneGeometry(topW, topD), topMat);
      topPlate.rotation.x = -Math.PI / 2;
      topPlate.position.y = liftY + hh + Math.min(0.065 * s, bodyH * 0.034);
      chipGroup.add(topPlate);

      const termW = Math.max(0.08, bodyW * 0.055);
      const termH = hh * 0.48;
      const termD = Math.min(bodyD * 0.62, (pads[0]?.height ?? E * 0.6) * s * 0.88);
      [-1, 1].forEach(sign => {
        const vTab = new THREE.Mesh(new THREE.BoxGeometry(termW, termH, termD), leadMat);
        vTab.position.set(sign * (hw - taper * 0.25 + termW * 0.25), liftY + termH / 2 - 0.01, 0);
        chipGroup.add(vTab);
        const hFoot = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.22, bodyW * 0.14), 0.05, termD), leadMat);
        hFoot.position.set(sign * (hw - bodyW * 0.06), 0.025 + 0.025, 0);
        chipGroup.add(hFoot);
      });
    } else if (isPogo) {
      // =========================================================================
      // SPRING-LOADED POGO PIN CONNECTOR (2.54mm pitch — SIL & DIL)
      // =========================================================================
      const D = dims?.D ?? 10.16;
      const E = dims?.E ?? 2.54;
      const pads = component.pads || [];
      const s = 3.2 / Math.max(D, E, 8.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const housingH = 4.6 * s;
      const collarH = 0.72 * s;
      const plungerH = 2.6 * s;
      const holes = pads.map(p => ({ x: p.x * s, z: p.y * s, radius: Math.max(0.04, 0.48 * s) }));
      addGreenPcbBoard(bodyW + 1.4, bodyD + 1.8, holes);
      addSilkscreenBrackets(bodyW, bodyD, 0.12);

      const housingMat = new THREE.MeshStandardMaterial({ color: 0x1e2128, roughness: 0.56, metalness: 0.08 });
      const goldPinMat = new THREE.MeshStandardMaterial({ color: 0xe5b332, roughness: 0.22, metalness: 0.94 });
      const housing = new THREE.Mesh(new THREE.BoxGeometry(bodyW, housingH, bodyD), housingMat);
      housing.position.y = housingH / 2 + 0.02;
      housing.castShadow = true;
      chipGroup.add(housing);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        const drillR = Math.max(0.04, 0.48 * s);
        const cr = pad.shape === 'rect' ? 0.12 * s : pw / 2;
        const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, cr, false, drillR);
        const tm = new THREE.Mesh(geo, goldPadMat);
        tm.position.set(px, 0, pz);
        pcbGroup.add(tm);
        const bm = new THREE.Mesh(geo, goldPadMat);
        bm.position.set(px, -(PCB_THICKNESS + 0.025), pz);
        pcbGroup.add(bm);

        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.88 * s, 0.92 * s, collarH, 18), goldPinMat);
        collar.position.set(px, housingH + collarH / 2 + 0.02, pz);
        chipGroup.add(collar);
        const step = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * s, 0.68 * s, 0.45 * s, 16), goldPinMat);
        step.position.set(px, housingH + collarH + 0.2 * s + 0.02, pz);
        chipGroup.add(step);
        const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * s, 0.42 * s, plungerH, 16), goldPinMat);
        plunger.position.set(px, housingH + collarH + 0.42 * s + plungerH / 2 + 0.02, pz);
        plunger.castShadow = true;
        chipGroup.add(plunger);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.42 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), goldPinMat);
        tip.position.set(px, housingH + collarH + 0.42 * s + plungerH + 0.02, pz);
        chipGroup.add(tip);

        const tailLen = PCB_THICKNESS + 0.55;
        const tail = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.035, 0.36 * s), Math.max(0.035, 0.36 * s), tailLen, 12), goldPinMat);
        tail.position.set(px, -tailLen / 2 + 0.05, pz);
        chipGroup.add(tail);
      });
    } else if (isFemHdr) {
      // =========================================================================
      // ENCLOSED FEMALE PIN HEADER SOCKET (2.54mm pitch, 8.5mm tall — SIL & DIL)
      // =========================================================================
      const D = dims?.D ?? 10.66;
      const E = dims?.E ?? 2.54;
      const pads = component.pads || [];
      const s = 3.2 / Math.max(D, E, 8.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const shroudH = 8.5 * s;
      const holes = pads.map(p => ({ x: p.x * s, z: p.y * s, radius: Math.max(0.04, 0.5 * s) }));
      addGreenPcbBoard(bodyW + 1.4, bodyD + 1.8, holes);
      addSilkscreenBrackets(bodyW, bodyD, 0.12);

      const shroudMat = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.62, metalness: 0.06 });
      const cavityMat = new THREE.MeshStandardMaterial({ color: 0x07080b, roughness: 0.92, metalness: 0.02 });
      const contactMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.86 });
      const shroud = new THREE.Mesh(new THREE.BoxGeometry(bodyW, shroudH, bodyD), shroudMat);
      shroud.position.y = shroudH / 2 + 0.02;
      shroud.castShadow = true;
      chipGroup.add(shroud);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        const drillR = Math.max(0.04, 0.5 * s);
        const cr = pad.shape === 'rect' ? 0.12 * s : pw / 2;
        const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, cr, false, drillR);
        const tm = new THREE.Mesh(geo, goldPadMat);
        tm.position.set(px, 0, pz);
        pcbGroup.add(tm);
        const bm = new THREE.Mesh(geo, goldPadMat);
        bm.position.set(px, -(PCB_THICKNESS + 0.025), pz);
        pcbGroup.add(bm);

        const hole = new THREE.Mesh(new THREE.BoxGeometry(1.18 * s, 0.12 * s, 1.18 * s), cavityMat);
        hole.position.set(px, shroudH, pz);
        chipGroup.add(hole);
        [-0.32 * s, 0.32 * s].forEach(off => {
          const clip = new THREE.Mesh(new THREE.BoxGeometry(0.1 * s, 0.08 * s, 0.65 * s), contactMat);
          clip.position.set(px + off, shroudH + 0.03 * s, pz);
          chipGroup.add(clip);
        });

        const tailLen = PCB_THICKNESS + 0.65;
        const tail = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.04, 0.64 * s), tailLen, Math.max(0.03, 0.38 * s)), leadMat);
        tail.position.set(px, -tailLen / 2 + 0.05, pz);
        chipGroup.add(tail);
      });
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
        const frontFaceLayer = new THREE.Mesh(
          new THREE.BoxGeometry(0.05, bodyH * 0.92, r * 2 * 0.74),
          dBodyMat
        );
        frontFaceLayer.position.set(-0.145, standY + bodyH / 2, 0);
        chipGroup.add(frontFaceLayer);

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
        const zBody = pinEntries[0] ? pinEntries[0].z : 0;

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
          const pinBlade = new THREE.Mesh(new THREE.BoxGeometry(0.24, dropH, 0.24), leadMat);
          pinBlade.position.set(pos.x, standY + 0.05 - dropH / 2, pos.z);
          pinBlade.castShadow = true;
          chipGroup.add(pinBlade);
          if (Math.abs(pos.z - zBody) > 0.02) {
            const jog = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, Math.abs(pos.z - zBody) + 0.16), leadMat);
            jog.position.set(pos.x, standY + 0.04, (pos.z + zBody) / 2);
            chipGroup.add(jog);
          }
        });
      }
    } else if (isCapAlu) {
      // =========================================================================
      // SMT ALUMINUM ELECTROLYTIC V-CHIP CAPACITOR (matches 220 25V VT photo)
      // =========================================================================
      const D = dims?.D ?? 8.3;
      const H = dims?.H ?? 10.2;
      const s = 2.6 / Math.max(D, H * 0.72, 4.3);
      const baseW = D * s;
      const baseH = Math.max(0.22, Math.min(0.45, D * 0.14 * s));
      const canR = Math.min(baseW * 0.46, (D - 0.3) * 0.5 * s);
      const canH = Math.max(0.75, H * s - baseH);
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.9, ...pads.map(p => Math.abs(p.x) + p.width / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.2, baseW + 1.3);
      addSilkscreenBrackets(baseW, baseW, 0.16);
      pads.forEach(pad => {
        addPcbCopperPad(pad.x * s, pad.y * s, pad.width * s, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      });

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
      baseMesh.position.y = 0.025 + 0.14 * s;
      baseMesh.castShadow = true;
      chipGroup.add(baseMesh);

      pads.forEach(pad => {
        const sign = pad.x >= 0 ? 1 : -1;
        const tabLen = Math.max(0.32, Math.abs(pad.x) * s + pad.width * s * 0.22 - baseW * 0.25);
        const tabW = Math.max(0.18, Math.min(pad.height * s * 0.48, baseW * 0.22));
        const tabMesh = new THREE.Mesh(new THREE.BoxGeometry(tabLen, Math.max(0.08, 0.34 * s), tabW), leadMat);
        tabMesh.position.set(sign * (baseW * 0.25 + tabLen / 2), 0.025 + Math.max(0.04, 0.17 * s), 0);
        tabMesh.castShadow = true;
        chipGroup.add(tabMesh);
      });

      const aluMat = new THREE.MeshStandardMaterial({ color: 0xd8dfe8, roughness: 0.24, metalness: 0.86 });
      const canBottomY = 0.025 + 0.14 * s + baseH * 0.88;
      const canBody = new THREE.Mesh(new THREE.CylinderGeometry(canR, canR, canH * 0.9, 32), aluMat);
      canBody.position.y = canBottomY + canH * 0.45;
      canBody.castShadow = true;
      chipGroup.add(canBody);

      const crimpRing = new THREE.Mesh(new THREE.TorusGeometry(canR * 1.01, Math.max(0.03, canR * 0.055), 10, 32), aluMat);
      crimpRing.rotation.x = Math.PI / 2;
      crimpRing.position.y = canBottomY + canH * 0.14;
      chipGroup.add(crimpRing);

      const topRim = new THREE.Mesh(new THREE.CylinderGeometry(canR * 0.92, canR, canH * 0.1, 32), aluMat);
      topRim.position.y = canBottomY + canH * 0.95;
      chipGroup.add(topRim);

      const topTex = registerTex(createSmdAluCapTopTexture(component.name));
      const topCap = new THREE.Mesh(
        new THREE.CircleGeometry(canR * 0.92, 32),
        new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.34, metalness: 0.62 })
      );
      topCap.rotation.x = -Math.PI / 2;
      topCap.position.y = canBottomY + canH + 0.008;
      chipGroup.add(topCap);
    } else if (isDisp7) {
      // =========================================================================
      // 0.36" / 0.40" / 0.66" 7-SEGMENT DISPLAY (1..6 DIGITS)
      // =========================================================================
      const digitMatch = pkgUpper.match(/(\d)D/) || component.name.match(/(?:36|40|56|66)(\d)1/);
      const digits = Math.max(1, Math.min(6, digitMatch ? Number(digitMatch[1]) : 1));
      const D = dims?.D ?? (digits === 1 ? 7.8 : digits * 7.5);
      const E = dims?.E ?? 14.0;
      const H = dims?.H ?? 7.5;
      const s = Math.min(4.8 / Math.max(D, 7.8), 2.8 / Math.max(E, 14.0));
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = H * s;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.9, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.9, ...pads.map(p => Math.abs(p.y) + p.height / 2));
      const holes = pads.map(p => ({ x: p.x * s, z: p.y * s, radius: Math.max(0.05, 0.42 * s) }));
      addGreenPcbBoard(maxPadX * 2 * s + 1.0, maxPadZ * 2 * s + 1.0, holes);
      addSilkscreenBrackets(bodyW, bodyD, 0.14);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        const drillR = Math.max(0.05, 0.42 * s);
        const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
        const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, cr, false, drillR);
        const tm = new THREE.Mesh(geo, goldPadMat);
        tm.position.set(px, 0, pz);
        pcbGroup.add(tm);
        const bm = new THREE.Mesh(geo, goldPadMat);
        bm.position.set(px, -(PCB_THICKNESS + 0.025), pz);
        pcbGroup.add(bm);
        const pinH = PCB_THICKNESS + 0.65;
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.04, 0.28 * s), Math.max(0.04, 0.28 * s), pinH, 10), leadMat);
        pin.position.set(px, 0.08 - pinH / 2, pz);
        chipGroup.add(pin);
      });

      const whiteSideMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.46, metalness: 0.04 });
      const faceTex = registerTex(createSevenSegmentTexture(digits));
      const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.28, metalness: 0.08 });
      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW, bodyH, bodyD),
        [whiteSideMat, whiteSideMat, faceMat, whiteSideMat, whiteSideMat, whiteSideMat]
      );
      housing.position.y = 0.06 + bodyH / 2;
      housing.castShadow = true;
      chipGroup.add(housing);
    } else if (isDisp188) {
      // =========================================================================
      // 1028A 188% POWER-BANK LED DISPLAY
      // =========================================================================
      const D = dims?.D ?? 12.0;
      const E = dims?.E ?? 8.0;
      const H = dims?.H ?? 4.4;
      const s = 3.2 / Math.max(D, E, 8.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = H * s;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.8, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.8, ...pads.map(p => Math.abs(p.y) + p.height / 2));
      const holes = pads.map(p => ({ x: p.x * s, z: p.y * s, radius: Math.max(0.05, 0.35 * s) }));
      addGreenPcbBoard(maxPadX * 2 * s + 1.0, maxPadZ * 2 * s + 1.0, holes);
      addSilkscreenBrackets(bodyW, bodyD, 0.14);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        const drillR = Math.max(0.05, 0.35 * s);
        const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
        const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, cr, false, drillR);
        const tm = new THREE.Mesh(geo, goldPadMat);
        tm.position.set(px, 0, pz);
        pcbGroup.add(tm);
        const bm = new THREE.Mesh(geo, goldPadMat);
        bm.position.set(px, -(PCB_THICKNESS + 0.025), pz);
        pcbGroup.add(bm);
        const pinH = PCB_THICKNESS + 0.65;
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.04, 0.24 * s), Math.max(0.04, 0.24 * s), pinH, 10), leadMat);
        pin.position.set(px, 0.08 - pinH / 2, pz);
        chipGroup.add(pin);
      });

      const whiteSideMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42, metalness: 0.04 });
      const faceTex = registerTex(createPowerBank188Texture());
      const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.28, metalness: 0.08 });
      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW, bodyH, bodyD),
        [whiteSideMat, whiteSideMat, faceMat, whiteSideMat, whiteSideMat, whiteSideMat]
      );
      housing.position.y = 0.06 + bodyH / 2;
      housing.castShadow = true;
      chipGroup.add(housing);
    } else if (isLedTht) {
      // =========================================================================
      // 3mm / 5mm THT RADIAL LED (flat cathode cut on flange + shorter leg)
      // =========================================================================
      const is5mm = pkgUpper.includes('5MM') || component.name.toUpperCase().includes('5MM');
      const s = is5mm ? 0.34 : 0.46;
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
      const pads = component.pads || [];
      const holes = pads.map(p => ({ x: p.x * s, z: p.y * s, radius: Math.max(0.05, 0.42 * s) }));
      addGreenPcbBoard(flangeR * 2 + 1.8, flangeR * 2 + 1.8, holes);
      addSilkscreenBrackets(flangeR * 2, flangeR * 2, 0.14);

      pads.forEach((pad, idx) => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        const drillR = Math.max(0.05, 0.42 * s);
        const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
        const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, cr, false, drillR);
        const tm = new THREE.Mesh(geo, goldPadMat);
        tm.position.set(px, 0, pz);
        pcbGroup.add(tm);
        const bm = new THREE.Mesh(geo, goldPadMat);
        bm.position.set(px, -(PCB_THICKNESS + 0.025), pz);
        pcbGroup.add(bm);
        const isCathode = idx === 0;
        const legLen = (isCathode ? 4.2 : 5.6) * s + PCB_THICKNESS;
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45 * s, legLen, 0.45 * s), leadMat);
        leg.position.set(px, 2.0 * s - legLen / 2, pz);
        chipGroup.add(leg);
      });

      const baseLiftY = 2.0 * s;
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
      chipGroup.add(flangeMesh);

      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(bodyR, bodyR, bodyH, 32), ledMat);
      cyl.position.y = baseLiftY + flangeH + bodyH / 2;
      cyl.castShadow = true;
      chipGroup.add(cyl);

      const dome = new THREE.Mesh(new THREE.SphereGeometry(bodyR, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2), ledMat);
      dome.position.y = baseLiftY + flangeH + bodyH;
      dome.castShadow = true;
      chipGroup.add(dome);
    } else if (isResAxial) {
      // =========================================================================
      // THT HORIZONTAL AXIAL RESISTOR (0.25W beige, 0.5W blue-green, 1W white)
      // =========================================================================
      const D = dims?.D ?? 6.3;
      const E = dims?.E ?? 2.4;
      const pitch = dims?.e ?? 10.16;
      const s = 3.4 / Math.max(pitch, 8.0);
      const bodyW = D * s;
      const bodyR = (E * 0.5) * s;
      const bodyCenterY = bodyR + 0.22;
      const lowerName = component.name.toLowerCase();
      const isMedium = pkgUpper.includes('0.5W') || lowerName.includes('0.5w');
      const isLarge = pkgUpper.includes('1W') || lowerName.includes('1w');
      const bodyHex = isLarge ? '#f1f5f9' : isMedium ? '#2a8f85' : '#d6be96';
      const bands = isLarge
        ? ['#78350f', '#111827', '#78350f', '#c9a227']
        : isMedium
        ? ['#78350f', '#111827', '#dc2626', '#c9a227']
        : ['#78350f', '#111827', '#ea580c', '#c9a227'];
      const pads = component.pads || [];
      const holes = pads.map(p => ({ x: p.x * s, z: p.y * s, radius: Math.max(0.05, (isLarge ? 0.5 : 0.42) * s) }));
      addGreenPcbBoard(pitch * s + 1.8, Math.max(E * s + 1.6, 2.2), holes);
      addSilkscreenBrackets(bodyW, E * s, 0.12);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        const drillR = Math.max(0.05, (isLarge ? 0.5 : 0.42) * s);
        const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
        const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, cr, false, drillR);
        const tm = new THREE.Mesh(geo, goldPadMat);
        tm.position.set(px, 0, pz);
        pcbGroup.add(tm);
        const bm = new THREE.Mesh(geo, goldPadMat);
        bm.position.set(px, -(PCB_THICKNESS + 0.025), pz);
        pcbGroup.add(bm);
      });

      const tex = registerTex(createAxialResistorTexture(bodyHex, bands));
      const bodyMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.36, metalness: 0.05 });
      const core = new THREE.Mesh(new THREE.CylinderGeometry(bodyR * 0.9, bodyR * 0.9, bodyW * 0.72, 24), bodyMat);
      core.rotation.z = Math.PI / 2;
      core.position.y = bodyCenterY;
      core.castShadow = true;
      chipGroup.add(core);
      const capMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.34, metalness: 0.05 });
      [-1, 1].forEach(sign => {
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(bodyR, 20, 14), capMat);
        bulb.scale.set(0.75, 1, 1);
        bulb.position.set(sign * (bodyW * 0.35), bodyCenterY, 0);
        bulb.castShadow = true;
        chipGroup.add(bulb);
      });
      const wireR = Math.max(0.055, (isLarge ? 0.36 : 0.28) * s);
      const halfPitch = (pitch / 2) * s;
      const bottomY = -(PCB_THICKNESS + 0.55);
      const bendR = Math.min(bodyCenterY * 0.65, Math.max(0.18, (halfPitch - bodyW * 0.42) * 0.68));
      [-1, 1].forEach(sign => {
        const path = new THREE.CurvePath<THREE.Vector3>();
        const start = new THREE.Vector3(sign * halfPitch, bottomY, 0);
        const knee = new THREE.Vector3(sign * halfPitch, bodyCenterY - bendR, 0);
        const ctrl = new THREE.Vector3(sign * halfPitch, bodyCenterY, 0);
        const exit = new THREE.Vector3(sign * (halfPitch - bendR), bodyCenterY, 0);
        const bodyEnd = new THREE.Vector3(sign * Math.min(halfPitch - bendR - 0.01, bodyW * 0.42), bodyCenterY, 0);
        path.add(new THREE.LineCurve3(start, knee));
        path.add(new THREE.QuadraticBezierCurve3(knee, ctrl, exit));
        if (Math.abs(exit.x) > Math.abs(bodyEnd.x) + 0.005) {
          path.add(new THREE.LineCurve3(exit, bodyEnd));
        }
        const wireMesh = new THREE.Mesh(new THREE.TubeGeometry(path, 36, wireR, 14, false), leadMat);
        chipGroup.add(wireMesh);
      });
    } else if (isDiodeAxial) {
      // =========================================================================
      // THT HORIZONTAL AXIAL DIODE (DO-41, DO-15, DO-201AD, R-6)
      // =========================================================================
      const D = dims?.D ?? 4.6;
      const E = dims?.E ?? 2.4;
      const pitch = dims?.e ?? 10.16;
      const s = 3.4 / Math.max(pitch, 8.0);
      const bodyW = D * s;
      const bodyR = (E * 0.5) * s;
      const bodyCenterY = bodyR + 0.2;
      const wireR = Math.max(0.065, (E >= 8 ? 0.62 : E >= 4.5 ? 0.52 : 0.38) * s);
      const pads = component.pads || [];
      const holes = pads.map(p => ({ x: p.x * s, z: p.y * s, radius: Math.max(wireR * 1.2, 0.07) }));
      addGreenPcbBoard(pitch * s + 1.8, Math.max(E * s + 1.6, 2.2), holes);
      addSilkscreenBrackets(bodyW, E * s, 0.12);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        const drillR = Math.max(wireR * 1.2, 0.07);
        const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
        const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, cr, false, drillR);
        const tm = new THREE.Mesh(geo, goldPadMat);
        tm.position.set(px, 0, pz);
        pcbGroup.add(tm);
        const bm = new THREE.Mesh(geo, goldPadMat);
        bm.position.set(px, -(PCB_THICKNESS + 0.025), pz);
        pcbGroup.add(bm);
      });

      const marking = component.name.split('_')[0] || pkgUpper;
      const isZenerGlass = pkgUpper === 'DO-41-ZENER' || /1N47|ZENER/i.test(component.name);
      if (isZenerGlass) {
        const innerSlug = new THREE.Mesh(
          new THREE.CylinderGeometry(bodyR * 0.56, bodyR * 0.56, bodyW * 0.52, 20),
          new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.38, metalness: 0.62 })
        );
        innerSlug.rotation.z = Math.PI / 2;
        innerSlug.position.y = bodyCenterY;
        chipGroup.add(innerSlug);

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
        chipGroup.add(glassBody);

        const bandMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(bodyR * 1.015, bodyR * 1.015, bodyW * 0.17, 32, 1, true),
          new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.34, metalness: 0.08, side: THREE.DoubleSide })
        );
        bandMesh.rotation.z = Math.PI / 2;
        bandMesh.position.set(-bodyW * 0.28, bodyCenterY, 0);
        bandMesh.renderOrder = 3;
        chipGroup.add(bandMesh);
      } else {
        const tex = registerTex(createAxialDiodeTexture(marking));
        const endMat = new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.52, metalness: 0.06 });
        const bodyMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48, metalness: 0.06 });
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(bodyR, bodyR, bodyW, 32), [bodyMat, endMat, endMat]);
        cyl.rotation.z = Math.PI / 2;
        cyl.position.y = bodyCenterY;
        cyl.castShadow = true;
        chipGroup.add(cyl);
      }

      const halfPitch = (pitch / 2) * s;
      const bottomY = -(PCB_THICKNESS + 0.55);
      const bendR = Math.min(bodyCenterY * 0.65, Math.max(0.2, (halfPitch - bodyW * 0.48) * 0.68));
      [-1, 1].forEach(sign => {
        const path = new THREE.CurvePath<THREE.Vector3>();
        const start = new THREE.Vector3(sign * halfPitch, bottomY, 0);
        const knee = new THREE.Vector3(sign * halfPitch, bodyCenterY - bendR, 0);
        const ctrl = new THREE.Vector3(sign * halfPitch, bodyCenterY, 0);
        const exit = new THREE.Vector3(sign * (halfPitch - bendR), bodyCenterY, 0);
        const bodyEnd = new THREE.Vector3(sign * Math.min(halfPitch - bendR - 0.01, bodyW * 0.47), bodyCenterY, 0);
        path.add(new THREE.LineCurve3(start, knee));
        path.add(new THREE.QuadraticBezierCurve3(knee, ctrl, exit));
        if (Math.abs(exit.x) > Math.abs(bodyEnd.x) + 0.005) {
          path.add(new THREE.LineCurve3(exit, bodyEnd));
        }
        const wireMesh = new THREE.Mesh(new THREE.TubeGeometry(path, 36, wireR, 14, false), leadMat);
        chipGroup.add(wireMesh);
      });
    } else if (isIndDrumSmd) {
      // =========================================================================
      // UNSHIELDED ROUND-DRUM SMD POWER INDUCTOR (CD32 .. CD105 — marked "220")
      // =========================================================================
      const D = dims?.D ?? 5.8;
      const E = dims?.E ?? 5.2;
      const H = dims?.H ?? 4.5;
      const s = 2.6 / Math.max(D, E, 4.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = H * s;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.7, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.7, ...pads.map(p => Math.abs(p.y) + p.height / 2));
      addGreenPcbBoard(maxPadX * 2 * s + 1.0, maxPadZ * 2 * s + 1.0);
      addSilkscreenBrackets(bodyW, bodyD, 0.14);
      pads.forEach(pad => {
        addPcbCopperPad(pad.x * s, pad.y * s, pad.width * s, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      });

      const codeMatch = component.name.match(/\b(\d{3}|\d+R\d+)\b/i);
      const code = codeMatch ? codeMatch[1].toUpperCase() : '220';
      const ferriteMat = new THREE.MeshStandardMaterial({ color: 0x2d3038, roughness: 0.78, metalness: 0.12 });
      const copperMat = new THREE.MeshStandardMaterial({ color: 0xc97030, roughness: 0.24, metalness: 0.88 });
      const topTex = registerTex(createDrumInductorTopTexture(code));
      const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.72, metalness: 0.10 });

      const flangeH = Math.max(0.22, bodyH * 0.20);
      const baseY = 0.045;
      const drumR = Math.min(bodyW, bodyD) * 0.48;
      const bev = Math.min(0.08, flangeH * 0.26);

      const sh = new THREE.Shape();
      const segs = 32;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const notchZ = Math.abs(Math.sin(a)) > 0.90 && Math.abs(Math.cos(a)) < 0.36 ? 0.88 : 1.0;
        const x = Math.cos(a) * Math.max(0.05, drumR - bev) * 1.04;
        const y = Math.sin(a) * Math.max(0.05, drumR - bev) * notchZ;
        if (i === 0) sh.moveTo(x, y);
        else sh.lineTo(x, y);
      }
      const flangeGeo = new THREE.ExtrudeGeometry(sh, {
        depth: Math.max(0.05, flangeH - bev * 2),
        bevelEnabled: true,
        bevelThickness: bev,
        bevelSize: bev,
        bevelSegments: 2,
      });
      flangeGeo.rotateX(-Math.PI / 2);

      const botFlange = new THREE.Mesh(flangeGeo, ferriteMat);
      botFlange.position.y = baseY + bev;
      botFlange.castShadow = true;
      chipGroup.add(botFlange);

      const topFlange = new THREE.Mesh(flangeGeo, ferriteMat);
      topFlange.position.y = baseY + bodyH - flangeH + bev;
      topFlange.castShadow = true;
      chipGroup.add(topFlange);

      const topCap = new THREE.Mesh(new THREE.CircleGeometry(drumR * 0.82, 32), topMat);
      topCap.rotation.x = -Math.PI / 2;
      topCap.position.y = baseY + bodyH + 0.012;
      chipGroup.add(topCap);

      const coilZoneH = Math.max(0.12, bodyH - flangeH * 2);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(drumR * 0.62, drumR * 0.62, coilZoneH + 0.04, 24), ferriteMat);
      core.position.y = baseY + flangeH + coilZoneH / 2;
      chipGroup.add(core);

      const turns = Math.max(3, Math.min(7, Math.round(coilZoneH / 0.14)));
      const wireTubeR = Math.max(0.035, (coilZoneH / turns) * 0.44);
      for (let i = 0; i < turns; i++) {
        const ty = baseY + flangeH + (i + 0.5) * (coilZoneH / turns);
        const torus = new THREE.Mesh(new THREE.TorusGeometry(drumR * 0.82, wireTubeR, 10, 32), copperMat);
        torus.rotation.x = Math.PI / 2;
        torus.position.y = ty;
        chipGroup.add(torus);
      }

      const footW = Math.max(0.12, bodyW * 0.16);
      const footD = bodyD * 0.44;
      const footH = Math.max(0.08, flangeH * 0.55);
      [-1, 1].forEach(sign => {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(footW, footH, footD), leadMat);
        foot.position.set(sign * (drumR * 0.96), 0.025 + footH / 2, 0);
        chipGroup.add(foot);
      });
    } else if (isIndCdrSmd) {
      // =========================================================================
      // NOTCHED SQUARE UNSHIELDED SMD WIREWOUND INDUCTOR (CDR32 .. CDR105)
      // =========================================================================
      const D = dims?.D ?? 5.7;
      const E = dims?.E ?? 5.7;
      const H = dims?.H ?? 4.5;
      const s = 2.6 / Math.max(D, E, 4.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = H * s;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.7, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.7, ...pads.map(p => Math.abs(p.y) + p.height / 2));
      addGreenPcbBoard(maxPadX * 2 * s + 1.0, maxPadZ * 2 * s + 1.0);
      addSilkscreenBrackets(bodyW, bodyD, 0.14);
      pads.forEach(pad => {
        addPcbCopperPad(pad.x * s, pad.y * s, pad.width * s, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      });

      const codeMatch = component.name.match(/\b(\d{3}|\d+R\d+)\b/i);
      const code = codeMatch ? codeMatch[1].toUpperCase() : '220';
      const ferriteMat = new THREE.MeshStandardMaterial({ color: 0x32353d, roughness: 0.76, metalness: 0.14 });
      const copperMat = new THREE.MeshStandardMaterial({ color: 0xcb7333, roughness: 0.22, metalness: 0.88 });
      const topTex = registerTex(createDrumInductorTopTexture(code));
      const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.72, metalness: 0.10 });

      const flangeH = Math.max(0.22, bodyH * 0.21);
      const baseY = 0.045;
      const bev = Math.min(0.07, flangeH * 0.24);
      const hw = Math.max(0.1, bodyW / 2 - bev);
      const hd = Math.max(0.1, bodyD / 2 - bev);
      const rc = Math.min(0.24, hw * 0.24, hd * 0.24);
      const nW = hw * 0.26;
      const nD = Math.min(0.13, hd * 0.12);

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
        depth: Math.max(0.05, flangeH - bev * 2),
        bevelEnabled: true,
        bevelThickness: bev,
        bevelSize: bev,
        bevelSegments: 2,
      });
      flangeGeo.rotateX(-Math.PI / 2);

      const botFlange = new THREE.Mesh(flangeGeo, ferriteMat);
      botFlange.position.y = baseY + bev;
      botFlange.castShadow = true;
      chipGroup.add(botFlange);

      const topFlange = new THREE.Mesh(flangeGeo, ferriteMat);
      topFlange.position.y = baseY + bodyH - flangeH + bev;
      topFlange.castShadow = true;
      chipGroup.add(topFlange);

      const topCap = new THREE.Mesh(new THREE.PlaneGeometry(bodyW * 0.72, bodyD * 0.72), topMat);
      topCap.rotation.x = -Math.PI / 2;
      topCap.position.y = baseY + bodyH + 0.012;
      chipGroup.add(topCap);

      const coilZoneH = Math.max(0.12, bodyH - flangeH * 2);
      const coilR = Math.min(bodyW, bodyD) * 0.42;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(coilR * 0.72, coilR * 0.72, coilZoneH + 0.04, 24), ferriteMat);
      core.position.y = baseY + flangeH + coilZoneH / 2;
      chipGroup.add(core);

      const turns = Math.max(3, Math.min(7, Math.round(coilZoneH / 0.14)));
      const wireTubeR = Math.max(0.035, (coilZoneH / turns) * 0.44);
      for (let i = 0; i < turns; i++) {
        const ty = baseY + flangeH + (i + 0.5) * (coilZoneH / turns);
        const torus = new THREE.Mesh(new THREE.TorusGeometry(coilR * 0.90, wireTubeR, 10, 32), copperMat);
        torus.rotation.x = Math.PI / 2;
        torus.position.y = ty;
        chipGroup.add(torus);
      }

      const footW = Math.max(0.12, bodyW * 0.14);
      const footD = bodyD * 0.48;
      const footH = Math.max(0.08, flangeH * 0.55);
      [-1, 1].forEach(sign => {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(footW, footH, footD), leadMat);
        foot.position.set(sign * (bodyW / 2 - footW * 0.15), 0.025 + footH / 2, 0);
        chipGroup.add(foot);
      });
    } else if (isIndDrumTht) {
      // =========================================================================
      // VERTICAL RADIAL DRUM CHOKE THT INDUCTOR (PK0406 .. PK1216)
      // =========================================================================
      const D = dims?.D ?? 8.2;
      const H = dims?.H ?? 10.0;
      const s = 2.6 / Math.max(D, H, 6.5);
      const bodyR = (D * 0.5) * s;
      const bodyH = H * s;
      const wireR = Math.max(0.06, (D >= 10 ? 0.42 : 0.32) * s);
      const pads = component.pads || [];
      const holes = pads.map(p => ({ x: p.x * s, z: p.y * s, radius: Math.max(wireR * 1.25, 0.08) }));
      addGreenPcbBoard(D * s + 1.8, D * s + 1.8, holes);
      addSilkscreenBrackets(D * s, D * s, 0.12);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        const drillR = Math.max(wireR * 1.25, 0.08);
        const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
        const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, cr, false, drillR);
        const tm = new THREE.Mesh(geo, goldPadMat);
        tm.position.set(px, 0, pz);
        pcbGroup.add(tm);
        const bm = new THREE.Mesh(geo, goldPadMat);
        bm.position.set(px, -(PCB_THICKNESS + 0.025), pz);
        pcbGroup.add(bm);

        const leadH = PCB_THICKNESS + 0.72;
        const lead = new THREE.Mesh(new THREE.CylinderGeometry(wireR, wireR, leadH, 12), leadMat);
        lead.position.set(px, 0.08 - leadH / 2, pz);
        chipGroup.add(lead);
      });

      const ferriteMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.76, metalness: 0.12 });
      const copperMat = new THREE.MeshStandardMaterial({ color: 0xcf7533, roughness: 0.22, metalness: 0.88 });
      const flangeH = bodyH * 0.22;
      const bev = Math.min(0.08, flangeH * 0.25);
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
      bobbin.position.y = 0.04;
      bobbin.castShadow = true;
      chipGroup.add(bobbin);

      const coilZoneH = bodyH - flangeH * 2;
      const turns = Math.max(5, Math.min(11, Math.round(coilZoneH / 0.14)));
      const wireTubeR = Math.max(0.035, (coilZoneH / turns) * 0.45);
      for (let i = 0; i < turns; i++) {
        const ty = 0.04 + flangeH + (i + 0.5) * (coilZoneH / turns);
        const torus = new THREE.Mesh(new THREE.TorusGeometry(bodyR * 0.77, wireTubeR, 10, 32), copperMat);
        torus.rotation.x = Math.PI / 2;
        torus.position.y = ty;
        chipGroup.add(torus);
      }
    } else if (isTblock) {
      // =========================================================================
      // GREEN PCB SCREW TERMINAL BLOCK (KF301 5.08mm pitch — 2P .. 24P)
      // =========================================================================
      const D = dims?.D ?? 10.66;
      const E = dims?.E ?? 7.6;
      const H = dims?.H ?? 10.0;
      const pitchMm = dims?.e ?? 5.08;
      const s = Math.min(0.24, 5.2 / Math.max(D, E * 1.4, 10.0));
      const pitch = pitchMm * s;
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = H * s;
      const pads = component.pads || [];
      const drillR = 0.62 * s;
      const holes = pads.map(p => ({ x: p.x * s, z: p.y * s, radius: drillR }));
      addGreenPcbBoard(bodyW + 1.2, bodyD + 1.6, holes);
      addSilkscreenBrackets(bodyW, bodyD, 0.12);

      const greenMat = new THREE.MeshStandardMaterial({ color: 0x2f9e44, roughness: 0.48, metalness: 0.04 });
      const darkGreenMat = new THREE.MeshStandardMaterial({ color: 0x1e6b2d, roughness: 0.65, metalness: 0.04 });
      const cageMat = new THREE.MeshStandardMaterial({ color: 0xcfd6df, roughness: 0.24, metalness: 0.90 });
      const slotMat = new THREE.MeshStandardMaterial({ color: 0x252830, roughness: 0.75, metalness: 0.15 });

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

      const pinW = 0.92 * s;
      const pinD = 0.56 * s;
      const pinH = PCB_THICKNESS + 0.65;

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        const cr = pad.shape === 'rect' ? 0.16 * s : pw / 2;
        const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, cr, false, drillR);
        const tm = new THREE.Mesh(geo, goldPadMat);
        tm.position.set(px, 0, pz);
        pcbGroup.add(tm);
        const bm = new THREE.Mesh(geo, goldPadMat);
        bm.position.set(px, -(PCB_THICKNESS + 0.025), pz);
        pcbGroup.add(bm);

        const seg = new THREE.Mesh(segGeo, greenMat);
        seg.position.set(px, 0.03, 0);
        seg.castShadow = true;
        chipGroup.add(seg);

        const cavW = pitch * 0.66;
        const cavH = bodyH * 0.44;
        const cavInner = new THREE.Mesh(new THREE.BoxGeometry(cavW, cavH, 0.18 * s), slotMat);
        cavInner.position.set(px, 0.03 + bodyH * 0.34, bodyD * 0.42);
        chipGroup.add(cavInner);
        const cavLipT = Math.max(0.08 * s, pitch * 0.06);
        const archTop = new THREE.Mesh(new THREE.BoxGeometry(cavW + cavLipT * 2, cavLipT, 0.58 * s), greenMat);
        archTop.position.set(px, 0.03 + bodyH * 0.34 + cavH / 2 + cavLipT / 2, bodyD * 0.46);
        chipGroup.add(archTop);
        const archBot = new THREE.Mesh(new THREE.BoxGeometry(cavW + cavLipT * 2, cavLipT, 0.58 * s), greenMat);
        archBot.position.set(px, 0.03 + bodyH * 0.34 - cavH / 2 - cavLipT / 2, bodyD * 0.46);
        chipGroup.add(archBot);

        const cage = new THREE.Mesh(new THREE.BoxGeometry(cavW * 0.78, cavH * 0.58, 0.48 * s), cageMat);
        cage.position.set(px, 0.03 + bodyH * 0.32, bodyD * 0.44);
        chipGroup.add(cage);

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
        collar.position.set(px, 0.03 + bodyH - 0.08 * s, -bodyD * 0.06);
        chipGroup.add(collar);

        const screwHead = new THREE.Mesh(new THREE.CylinderGeometry(wellInnerR * 0.94, wellInnerR * 0.94, 0.22 * s, 20), cageMat);
        screwHead.position.set(px, 0.03 + bodyH + 0.04 * s, -bodyD * 0.06);
        chipGroup.add(screwHead);

        const slot = new THREE.Mesh(new THREE.BoxGeometry(wellInnerR * 1.65, 0.14 * s, 0.44 * s), slotMat);
        slot.position.set(px, 0.03 + bodyH + 0.12 * s, -bodyD * 0.06);
        chipGroup.add(slot);

        const pin = new THREE.Mesh(new THREE.BoxGeometry(pinW, pinH, pinD), leadMat);
        pin.position.set(px, 0.08 - pinH / 2, pz);
        chipGroup.add(pin);
      });

      const maxPx = pads.length ? Math.max(...pads.map(p => p.x * s)) : 0;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.45 * s, bodyH * 0.72, bodyD * 0.22), greenMat);
      rib.position.set(maxPx + pitch * 0.52, 0.03 + bodyH * 0.42, -bodyD * 0.10);
      chipGroup.add(rib);
    } else if (isIndMolded) {
      // =========================================================================
      // SHIELDED MOLDED COMPOSITE SMD POWER INDUCTOR (2R2 SERIES)
      // =========================================================================
      const D = dims?.D ?? 7.0;
      const E = dims?.E ?? 6.7;
      const H = dims?.H ?? 3.0;
      const s = 2.6 / Math.max(D, E, 4.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = H * s;
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.7, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.7, ...pads.map(p => Math.abs(p.y) + p.height / 2));
      addGreenPcbBoard(maxPadX * 2 * s + 1.0, maxPadZ * 2 * s + 1.0);
      addSilkscreenBrackets(bodyW, bodyD, 0.14);
      pads.forEach(pad => {
        addPcbCopperPad(pad.x * s, pad.y * s, pad.width * s, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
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
        depth: Math.max(0.08, bodyH - bevel * 2),
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2,
      });
      geo.rotateX(-Math.PI / 2);
      const body = new THREE.Mesh(geo, sideMat);
      body.position.y = 0.025 + bevel + 0.02;
      body.castShadow = true;
      chipGroup.add(body);

      const topPlate = new THREE.Mesh(new THREE.PlaneGeometry(bodyW * 0.82, bodyD * 0.82), topMat);
      topPlate.rotation.x = -Math.PI / 2;
      topPlate.position.y = 0.025 + bodyH + 0.026;
      chipGroup.add(topPlate);

      const termW = Math.max(0.08, bodyW * 0.08);
      const termD = bodyD * 0.44;
      const termH = bodyH * 0.56;
      [-1, 1].forEach(sign => {
        const term = new THREE.Mesh(new THREE.BoxGeometry(termW, termH, termD), leadMat);
        term.position.set(sign * (bodyW / 2 - termW * 0.15), 0.025 + termH / 2 + 0.01, 0);
        chipGroup.add(term);
      });
    } else if (isCapCbb21) {
      // =========================================================================
      // CBB21 METALLIZED POLYPROPYLENE FILM CAPACITOR (reddish-orange dipped body)
      // =========================================================================
      const D = dims?.D ?? 26.0;
      const E = dims?.E ?? 11.5;
      const H = dims?.H ?? 18.5;
      const s = 2.8 / Math.max(D, H, 13.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = H * s;
      const liftY = 0.34;
      const pads = component.pads || [];
      const holes = pads.map(p => ({ x: p.x * s, z: p.y * s, radius: Math.max(0.05, 0.55 * s) }));
      addGreenPcbBoard(bodyW + 1.4, bodyD + 1.6, holes);
      addSilkscreenBrackets(bodyW, bodyD, 0.12);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        const drillR = Math.max(0.05, 0.55 * s);
        const cr = pad.shape === 'rect' ? 0.08 * s : pw / 2;
        const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, cr, false, drillR);
        const tm = new THREE.Mesh(geo, goldPadMat);
        tm.position.set(px, 0, pz);
        pcbGroup.add(tm);
        const bm = new THREE.Mesh(geo, goldPadMat);
        bm.position.set(px, -(PCB_THICKNESS + 0.025), pz);
        pcbGroup.add(bm);
        const pinH = liftY + PCB_THICKNESS + 0.55;
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.045, 0.42 * s), Math.max(0.045, 0.42 * s), pinH, 10), leadMat);
        pin.position.set(px, liftY - pinH / 2 + 0.1, pz);
        chipGroup.add(pin);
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
        depth: Math.max(0.08, bodyD - bev * 2),
        bevelEnabled: true,
        bevelThickness: bev,
        bevelSize: bev,
        bevelSegments: 6,
      });
      geo.translate(0, 0, -(bodyD - bev * 2) / 2);
      const body = new THREE.Mesh(geo, orangeMat);
      body.position.y = liftY + bodyH / 2;
      body.castShadow = true;
      chipGroup.add(body);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const fillet = new THREE.Mesh(
          new THREE.CylinderGeometry(Math.max(0.08, bodyD * 0.18), 0.075, 0.14, 14),
          orangeMat
        );
        fillet.position.set(px, liftY + 0.05, pz);
        fillet.scale.set(0.95, 1, 0.65);
        chipGroup.add(fillet);
      });

      const cbbDecalGeo = makeCurvedDecalGeo(bodyW * 0.72, bodyH * 0.62, bodyW * 0.52, bodyH * 0.52, bodyD * 0.06, bodyD / 2 - bodyD * 0.05 + 0.02);
      [-1, 1].forEach(sign => {
        const plane = new THREE.Mesh(cbbDecalGeo, labelMat);
        plane.position.set(0, liftY + bodyH / 2, 0);
        if (sign < 0) plane.rotation.y = Math.PI;
        chipGroup.add(plane);
      });
    } else if (isSmdTo) {
      // =========================================================================
      // SMD POWER PACKAGES — TO-252 (DPAK) & TO-263 (D2PAK) (e.g. Infineon IRLR7843)
      // =========================================================================
      const isD2 = pkgUpper.includes('TO-263') || pkgUpper.includes('D2PAK');
      const D = dims?.D ?? (isD2 ? 10.16 : 6.6);
      const E = dims?.E ?? (isD2 ? 9.1 : 6.1);
      const H = dims?.H ?? (isD2 ? 4.4 : 2.3);
      const s = 2.8 / Math.max(D, E, 6.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.45, H * s * 0.88);
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.8, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.8, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkscreenBrackets(bodyW, bodyD, 0.18);
      pads.forEach(pad => {
        addPcbCopperPad(pad.x * s, pad.y * s, pad.width * s, pad.height * s, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
      });

      const tabPad = pads.find(p => p.isThermalPad || p.y < 0 || Number(p.number) === (pads.length >= 6 ? 6 : 2)) || pads[1];
      const outerPads = pads.filter(p => p !== tabPad);
      const isMultiLead = outerPads.length > 2;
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
      tabMesh.position.set(0, 0.025, 0);
      tabMesh.castShadow = true;
      chipGroup.add(tabMesh);

      const moldedD = bodyD * 0.82;
      addCompactBlackEpoxyBody(bodyW, bodyH, moldedD, 0.025 + 0.16 * s, {
        slanted: false,
        cornerChamfer: 0,
        hideMarking: false,
      });

      outerPads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const span = Math.max(0.24, pz - moldedD * 0.48 + (pad.height * s) * 0.25);
        addGullWingLead('bottom', px, moldedD * 0.48, span, Math.min(0.86 * s, (pad.width * s) * 0.58), 0.025 + 0.16 * s + bodyH * 0.4, 0.05);
      });
      if (!isMultiLead) {
        const centerStub = new THREE.Mesh(new THREE.BoxGeometry(0.95 * s, 0.6 * s, 0.72 * s), leadMat);
        centerStub.position.set(0, 0.025 + bodyH * 0.34, moldedD * 0.5);
        chipGroup.add(centerStub);
      }
    } else if (isTact) {
      // =========================================================================
      // TACTILE PUSH-BUTTON SWITCHES — DTS-6 THT/SMD & ITS-A001..D004 SMD SERIES
      // =========================================================================
      const nameUp = (component.name || '').toUpperCase();
      const D = dims?.D ?? 6.2;
      const E = dims?.E ?? 6.2;
      const H = dims?.H ?? 5.0;
      const s = 2.8 / Math.max(D, E, 4.2);
      const bodyW = D * s;
      const bodyD = E * s;
      const isThtSwitch = pkgUpper.includes('THT') || pkgUpper.startsWith('DTS-');
      const isSideSwitch = pkgUpper.includes('SIDE');
      const isDomeSwitch = pkgUpper.includes('DOME') || nameUp.includes('ITS-B008');
      const isOblongMicro = pkgUpper.includes('3.5X2.6');
      const isRect3x6 = pkgUpper.includes('3X6-2PIN');
      const isOval42x32 = pkgUpper.includes('4.2X3.2');
      const isSmd35x6 = pkgUpper.includes('3.5X6');
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.8, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.8, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      const thtHoles = isThtSwitch
        ? pads.map(p => ({ x: p.x * s, z: p.y * s, radius: Math.max(0.08, 0.5 * s) }))
        : undefined;
      addGreenPcbBoard(maxPadX * 2 * s + 1.2, maxPadZ * 2 * s + 1.2, thtHoles);
      addSilkscreenBrackets(bodyW, bodyD, 0.16);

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

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;
        if (pad.type === 'tht') {
          const drillR = Math.max(0.08, 0.5 * s);
          const geo = createRoundedCopperPadGeometry(pw, ph, 0.025, pw / 2, false, drillR);
          const tm = new THREE.Mesh(geo, goldPadMat);
          tm.position.set(px, 0, pz);
          pcbGroup.add(tm);
          const bm = new THREE.Mesh(geo, goldPadMat);
          bm.position.set(px, -(PCB_THICKNESS + 0.025), pz);
          pcbGroup.add(bm);
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.65 * s, 3.0 * s + PCB_THICKNESS, 0.35 * s), leadMat);
          leg.position.set(px, (1.3 * s - PCB_THICKNESS) / 2, pz);
          chipGroup.add(leg);
        } else {
          addPcbCopperPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
        }
      });

      if (isDomeSwitch) {
        const baseH = 0.6 * s;
        const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW, baseH, bodyD), housingDarkMat);
        base.position.y = 0.025 + baseH / 2;
        base.castShadow = true;
        chipGroup.add(base);
        const tape = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(bodyW, bodyD) * 0.42, Math.min(bodyW, bodyD) * 0.46, 0.25 * s, 20), kaptonMat);
        tape.position.y = 0.025 + baseH + 0.125 * s;
        chipGroup.add(tape);
        pads.forEach(p => {
          const foot = new THREE.Mesh(new THREE.BoxGeometry(p.width * s * 0.6, 0.18 * s, p.height * s * 0.7), leadMat);
          foot.position.set(p.x * s, 0.025 + 0.09 * s, p.y * s);
          chipGroup.add(foot);
        });
      } else if (isOblongMicro) {
        const baseH = 1.0 * s;
        const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW, baseH, bodyD), housingDarkMat);
        base.position.y = 0.025 + baseH / 2;
        chipGroup.add(base);
        const boss = new THREE.Mesh(new THREE.CylinderGeometry(bodyD * 0.32, bodyD * 0.36, 0.32 * s, 18), metalCapMat);
        boss.position.y = 0.025 + baseH + 0.16 * s;
        chipGroup.add(boss);
        pads.forEach(p => {
          const foot = new THREE.Mesh(new THREE.BoxGeometry(p.width * s * 0.65, 0.2 * s, p.height * s * 0.6), leadMat);
          foot.position.set(p.x * s, 0.025 + 0.1 * s, p.y * s);
          chipGroup.add(foot);
        });
      } else if (isSideSwitch) {
        const baseH = 1.9 * s;
        const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.92, baseH, bodyD * 0.85), housingDarkMat);
        base.position.set(0, 0.025 + baseH / 2, -bodyD * 0.05);
        base.castShadow = true;
        chipGroup.add(base);
        const shield = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.98, baseH * 0.68, bodyD * 0.72), metalCapMat);
        shield.position.set(0, 0.025 + baseH * 0.68, -bodyD * 0.08);
        chipGroup.add(shield);
        if (nameUp.includes('ITS-D003')) {
          const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.68 * s, 0.72 * s, 1.35 * s, 16), plungerMat);
          knob.rotation.x = Math.PI / 2;
          knob.position.set(0, 0.025 + baseH * 0.52, bodyD * 0.52);
          chipGroup.add(knob);
        } else {
          const knob = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.54, baseH * 0.56, 1.15 * s), plungerMat);
          knob.position.set(0, 0.025 + baseH * 0.45, bodyD * 0.46);
          chipGroup.add(knob);
        }
        pads.forEach(p => {
          const foot = new THREE.Mesh(new THREE.BoxGeometry(p.width * s * 0.65, 0.22 * s, p.height * s * 0.65), leadMat);
          foot.position.set(p.x * s, 0.025 + 0.11 * s, p.y * s);
          chipGroup.add(foot);
        });
      } else if (isRect3x6 || isSmd35x6 || isOval42x32) {
        const useWhite = nameUp.includes('ITS-B001') || nameUp.includes('ITS-B002') || nameUp.includes('ITS-B006') || nameUp.includes('ITS-B007') || isOval42x32;
        const baseH = Math.max(1.2 * s, H * s * 0.62);
        const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW, baseH, bodyD), useWhite ? housingWhiteMat : housingDarkMat);
        base.position.y = 0.025 + baseH / 2;
        base.castShadow = true;
        chipGroup.add(base);
        if (isSmd35x6) {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.96, 0.25 * s, bodyD * 0.96), metalCapMat);
          cap.position.y = 0.025 + baseH + 0.125 * s;
          chipGroup.add(cap);
          const btn = new THREE.Mesh(new THREE.CylinderGeometry(bodyD * 0.34, bodyD * 0.36, Math.max(0.8 * s, H * s * 0.36), 18), plungerMat);
          btn.position.y = 0.025 + baseH + 0.25 * s + Math.max(0.4 * s, H * s * 0.18);
          chipGroup.add(btn);
        } else if (isOval42x32) {
          const btn = new THREE.Mesh(new THREE.CylinderGeometry(bodyD * 0.32, bodyD * 0.36, 0.85 * s, 18), plungerMat);
          btn.scale.set(1.25, 1, 0.95);
          btn.position.y = 0.025 + baseH + 0.425 * s;
          chipGroup.add(btn);
        } else {
          const btn = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.45, Math.max(0.95 * s, H * s * 0.42), bodyD * 0.62), plungerMat);
          btn.position.y = 0.025 + baseH + Math.max(0.475 * s, H * s * 0.21);
          chipGroup.add(btn);
        }
        pads.forEach(p => {
          const foot = new THREE.Mesh(new THREE.BoxGeometry(p.width * s * 0.72, 0.24 * s, p.height * s * 0.55), leadMat);
          foot.position.set(p.x * s, 0.025 + 0.12 * s, p.y * s);
          chipGroup.add(foot);
        });
      } else {
        const baseH = 3.1 * s;
        const capH = 0.45 * s;
        const baseLift = isThtSwitch ? 0.08 : 0.025;
        const base = new THREE.Mesh(new THREE.BoxGeometry(bodyW, baseH, bodyD), housingWhiteMat);
        base.position.y = baseLift + baseH / 2;
        base.castShadow = true;
        chipGroup.add(base);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 1.01, capH, bodyD * 1.01), metalCapMat);
        cap.position.y = baseLift + baseH + capH / 2;
        cap.castShadow = true;
        chipGroup.add(cap);
        [-1, 1].forEach(sx =>
          [-1, 1].forEach(sz => {
            const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * s, 0.48 * s, 0.36 * s, 12), housingDarkMat);
            stud.position.set(sx * bodyW * 0.34, baseLift + baseH + capH + 0.16 * s, sz * bodyD * 0.34);
            chipGroup.add(stud);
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
        chipGroup.add(plunger);
        if (!isThtSwitch) {
          pads.forEach(p => {
            const px = p.x * s;
            const sign = px >= 0 ? 1 : -1;
            const span = Math.max(0.22, Math.abs(px) - bodyW / 2 + (p.width * s) * 0.25);
            addGullWingLead(sign > 0 ? 'right' : 'left', p.y * s, bodyW / 2, span, Math.min(0.95 * s, p.height * s * 0.65), baseLift + 1.0 * s, 0.04);
          });
        }
      }
    } else if (isXtal) {
      // =========================================================================
      // QUARTZ CRYSTALS: HC-49SM/S/U, Cylindrical Watch (32.768kHz), & SMD Ceramic
      // =========================================================================
      const D = dims?.D ?? 3.2;
      const E = dims?.E ?? 2.5;
      const H = dims?.H ?? 0.8;
      const isHc49 = /HC-?49/.test(pkgUpper);
      const isHc49Smd = isHc49 && /SM|SMD/.test(pkgUpper);
      const isCyl = /CYL/.test(pkgUpper);
      const s = 2.8 / Math.max(D, E, isCyl ? H * 0.7 : 2.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.45, H * s);
      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 0.8, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.8, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      const xtalThtHoles = pads
        .filter(p => p.type === 'tht')
        .map(p => ({
          x: p.x * s,
          z: p.y * s,
          radius: Math.max(0.055, Math.min(p.width * s, p.height * s) * 0.28),
        }));
      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1, xtalThtHoles);
      addSilkscreenBrackets(bodyW, bodyD, 0.16);
      const nickelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.22 });
      const flangeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.86, roughness: 0.28 });
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e232b, roughness: 0.6, metalness: 0.12 });

      if (isHc49) {
        const canH = isHc49Smd ? bodyH * 0.78 : bodyH;
        const baseH = isHc49Smd ? Math.max(0.14, bodyH * 0.24) : 0.03;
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
          const bGeo = new THREE.ExtrudeGeometry(stadium(bodyW * 1.02, bodyD * 1.04), { depth: baseH, bevelEnabled: false });
          bGeo.rotateX(Math.PI / 2);
          const bMesh = new THREE.Mesh(bGeo, baseMat);
          bMesh.position.y = 0.025 + baseH;
          chipGroup.add(bMesh);
        }
        const lGeo = new THREE.ExtrudeGeometry(stadium(bodyW * 0.96, bodyD * 0.96), {
          depth: Math.max(0.08, canH * 0.14),
          bevelEnabled: true,
          bevelThickness: 0.02,
          bevelSize: 0.025,
          bevelSegments: 2,
        });
        lGeo.rotateX(Math.PI / 2);
        const lMesh = new THREE.Mesh(lGeo, flangeMat);
        lMesh.position.y = 0.025 + baseH + Math.max(0.08, canH * 0.14);
        chipGroup.add(lMesh);

        const cGeo = new THREE.ExtrudeGeometry(stadium(bodyW * 0.88, bodyD * 0.82), {
          depth: canH * 0.82,
          bevelEnabled: true,
          bevelThickness: 0.04,
          bevelSize: 0.035,
          bevelSegments: 3,
        });
        cGeo.rotateX(Math.PI / 2);
        const cMesh = new THREE.Mesh(cGeo, nickelMat);
        cMesh.position.y = 0.025 + baseH + canH * 0.92;
        cMesh.castShadow = true;
        chipGroup.add(cMesh);

        const freqMatch = (component.name || '').match(/(\d+(?:\.\d+)?)\s*(?:MHZ|KHZ)/i);
        const labelTxt = freqMatch ? `${Number(freqMatch[1]).toFixed(freqMatch[1].includes('.') ? 3 : 0)}` : '24.000';
        const lblTex = registerTex(createMarkingTexture(labelTxt, '', { bg: '#e2e8f0', fg: '#334155', accent: '#64748b', showPin1Dot: false }));
        const lblMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(bodyW * 0.56, bodyD * 0.44),
          new THREE.MeshStandardMaterial({ map: lblTex, roughness: 0.35, metalness: 0.42, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -1 })
        );
        lblMesh.rotation.x = -Math.PI / 2;
        lblMesh.position.y = 0.025 + baseH + canH * 0.94 + 0.042;
        chipGroup.add(lblMesh);

        pads.forEach(pad => {
          const px = pad.x * s;
          const pz = pad.y * s;
          const pw = pad.width * s;
          const ph = pad.height * s;
          if (isHc49Smd || pad.type === 'smd') {
            addPcbCopperPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
            const leg = new THREE.Mesh(new THREE.BoxGeometry(Math.min(pw * 0.72, 0.5), 0.055, Math.min(ph * 0.42, 0.2)), nickelMat);
            leg.position.set(px, 0.052, pz);
            chipGroup.add(leg);
          } else {
            const drillR = Math.max(0.055, Math.min(pw, ph) * 0.28);
            const ringGeo = createRoundedCopperPadGeometry(pw, ph, 0.025, pw / 2, false, drillR);
            const topRing = new THREE.Mesh(ringGeo, goldPadMat);
            topRing.position.set(px, 0, pz);
            pcbGroup.add(topRing);
            const botRing = new THREE.Mesh(ringGeo, goldPadMat);
            botRing.position.set(px, -(PCB_THICKNESS + 0.025), pz);
            pcbGroup.add(botRing);
            const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, PCB_THICKNESS + 0.65, 10), leadMat);
            pin.position.set(px, 0.05 - (PCB_THICKNESS + 0.65) / 2, pz);
            chipGroup.add(pin);
          }
        });
      } else if (isCyl) {
        const r = Math.max(0.28, (Math.min(D, E) / 2) * s);
        const cylH = Math.max(1.2, H * s);
        const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, cylH * 0.88, 24), nickelMat);
        body.position.y = 0.22 + cylH * 0.44;
        body.castShadow = true;
        chipGroup.add(body);
        const plug = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, cylH * 0.14, 24), baseMat);
        plug.position.y = 0.22 + cylH * 0.06;
        chipGroup.add(plug);
        pads.forEach(pad => {
          const px = pad.x * s;
          const pz = pad.y * s;
          const pw = pad.width * s;
          const ph = pad.height * s;
          const drillR = Math.max(0.055, Math.min(pw, ph) * 0.28);
          const ringGeo = createRoundedCopperPadGeometry(pw, ph, 0.025, pw / 2, false, drillR);
          const topRing = new THREE.Mesh(ringGeo, goldPadMat);
          topRing.position.set(px, 0, pz);
          pcbGroup.add(topRing);
          const botRing = new THREE.Mesh(ringGeo, goldPadMat);
          botRing.position.set(px, -(PCB_THICKNESS + 0.025), pz);
          pcbGroup.add(botRing);
          const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, PCB_THICKNESS + 0.78, 8), leadMat);
          pin.position.set(px, 0.22 - (PCB_THICKNESS + 0.78) / 2, pz);
          chipGroup.add(pin);
        });
      } else {
        pads.forEach(pad => {
          const px = pad.x * s;
          const pz = pad.y * s;
          const pw = pad.width * s;
          const ph = pad.height * s;
          addPcbCopperPad(px, pz, pw, ph, false, pad.cornerRadius ? pad.cornerRadius * s : undefined);
          const castX = Math.sign(px || 1) * Math.min(Math.abs(px), bodyW / 2 - pw * 0.22);
          const castZ = Math.sign(pz || 1) * Math.min(Math.abs(pz), bodyD / 2 - ph * 0.22);
          const cast = new THREE.Mesh(
            new THREE.BoxGeometry(pw * 0.7, bodyH * 0.44, ph * 0.7),
            leadMat
          );
          cast.position.set(castX, 0.025 + bodyH * 0.22, castZ);
          chipGroup.add(cast);
        });

        const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.96, bodyH * 0.44, bodyD * 0.96), baseMat);
        baseMesh.position.y = 0.025 + (bodyH * 0.44) / 2;
        baseMesh.castShadow = true;
        chipGroup.add(baseMesh);

        const lidWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.34, metalness: 0.2 });
        const lidGeo = createSlantedMoldedBodyGeometry(bodyW * 0.86, bodyD * 0.86, bodyH * 0.56, bodyW * 0.03, bodyD * 0.03, Math.min(bodyW, bodyD) * 0.05);
        const lidMesh = new THREE.Mesh(lidGeo, [lidWhiteMat, lidWhiteMat, lidWhiteMat, lidWhiteMat, lidWhiteMat, lidWhiteMat]);
        lidMesh.position.y = 0.025 + bodyH * 0.44;
        lidMesh.castShadow = true;
        chipGroup.add(lidMesh);
      }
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
      const sx = bodyW / 2 + 0.08;
      const sz = bodyD / 2 + 0.08;
      addSilkSeg(-sx, -sz, sx, -sz, 0.045);
      addSilkSeg(sx, -sz, sx, sz, 0.045);
      addSilkSeg(sx, sz, -sx, sz, 0.045);
      addSilkSeg(-sx, sz, -sx, -sz, 0.045);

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
            const termH = Math.max(0.036, Math.min(0.062, bodyH * 0.16));
            const innerTerm = new THREE.Mesh(new THREE.BoxGeometry(pw * 0.85, termH, ph * 0.85), leadMat);
            innerTerm.position.set(px, 0.025 + termH / 2, pz);
            chipGroup.add(innerTerm);
          } else {
            const clampX = isHorizPad ? Math.sign(px) * Math.max(0, Math.min(Math.abs(px), bodyW / 2 - termW / 2)) : px;
            const clampZ = !isHorizPad ? Math.sign(pz) * Math.max(0, Math.min(Math.abs(pz), bodyD / 2 - termD / 2)) : pz;
            const termH = Math.max(0.036, Math.min(0.062, bodyH * 0.16));

            const term = new THREE.Mesh(new THREE.BoxGeometry(termW, termH, termD), leadMat);
            term.position.set(clampX, 0.025 + termH / 2, clampZ);
            chipGroup.add(term);

            // Exposed silver side-flank terminal wrapping up black epoxy edge
            const isLeftRightSide = Math.abs(px) >= Math.abs(pz);
            const flankW = isLeftRightSide ? 0.028 : termW * 0.92;
            const flankD = !isLeftRightSide ? 0.028 : termD * 0.92;
            const flankH = Math.min(0.14, bodyH * 0.38);
            const flankX = isLeftRightSide ? Math.sign(px || 1) * (bodyW / 2 + 0.008) : clampX;
            const flankZ = !isLeftRightSide ? Math.sign(pz || 1) * (bodyD / 2 + 0.008) : clampZ;

            const flank = new THREE.Mesh(new THREE.BoxGeometry(flankW, flankH, flankD), leadMat);
            flank.position.set(flankX, 0.032 + flankH / 2, flankZ);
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
      // QFP body height & sturdy gull-wing leads matching IPC-7351 proportions
      const bodyH = Math.max(0.19, Math.min(0.32, H * s * 0.62));
      const qfpLiftY = 0.052;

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
        const leadW = Math.max(0.028, Math.min(0.11, (isHorizSide ? ph : pw) * 0.54));
        const qfpLeadThick = Math.max(0.014, Math.min(0.028, bodyH * 0.11));

        addGullWingLead(
          side,
          isHorizSide ? pz : px,
          sideHalf,
          leadSpanOut,
          leadW,
          qfpLiftY + bodyH * 0.42,
          qfpLeadThick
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
      const pitchMm = dims?.e ?? 2.54;
      const pads = component.pads || [];
      const allPadZ = pads.map(p => p.y);
      const pinSpanMm = allPadZ.length >= 2 ? Math.max(...allPadZ) - Math.min(...allPadZ) : Math.max(pitchMm, E - 2.3);
      const bodyDmm = isToPkg ? E : Math.max(E, pinSpanMm + Math.max(2.0, pitchMm * 0.88));
      // Keep cross-section width/height proportional to DIP-8 across all leg counts (DIP-4..DIP-28)
      const s = isToPkg ? 3.2 / Math.max(D, bodyDmm, 4.0) : Math.min(3.4 / Math.max(D, 6.0), 6.2 / Math.max(bodyDmm, 9.5));
      const bodyW = D * s * 0.92;
      const bodyD = bodyDmm * s;
      const bodyH = isToPkg ? 0.78 : Math.max(0.26, H * s * 0.94);
      const bottomY = isToPkg ? 0.24 : 0.72 * s;
      const waistY = bottomY + bodyH * 0.48;

      const maxPadX = Math.max(D / 2 + 1.0, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(bodyDmm / 2 + 0.8, ...pads.map(p => Math.abs(p.y) + p.height / 2));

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
        radius: Math.max(0.035, Math.min(pos.w, pos.h) * 0.27),
      }));
      addGreenPcbBoard(Math.max(3.6, maxPadX * 2 * s + 1.1), Math.max(3.6, maxPadZ * 2 * s + 1.1), dipHoles);

      const silkHalfW =
        !isToPkg && pads.length > 0
          ? Math.min(bodyW / 2 + 0.12 * s, Math.min(...pads.map(p => Math.abs(p.x) * s - (p.width * s) / 2)) - 0.06 * s)
          : bodyW / 2 + 0.18 * s;
      const silkHalfD = Math.max(bodyD / 2 + 0.08 * s, ...pads.map(p => Math.abs(p.y) * s + (p.height * s) / 2 + 0.06 * s));
      const notchW = Math.min(0.85 * s, silkHalfW * 0.42);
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

      const dot = new THREE.Mesh(new THREE.CircleGeometry(Math.max(0.06, 0.3 * s), 16), silkDotMat);
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(-silkHalfW + 0.65 * s, 0.02, -silkHalfD + 0.78 * s);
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
        const baseCollarW = Math.min(1.18 * s, Math.max(0.75 * s, padHWorld * 0.56));
        const legHalfW = Math.min(0.24 * s, baseCollarW * 0.24);
        const wideHalfW = baseCollarW * 0.58;
        const edgeNarrowHalfW = legHalfW * 1.18;
        const negZHalf = isFirstPin ? edgeNarrowHalfW : wideHalfW;
        const posZHalf = isLastPin ? edgeNarrowHalfW : wideHalfW;
        const collarW = negZHalf + posZHalf;
        const collarCenterOffZ = (posZHalf - negZHalf) / 2;
        const pinThick = Math.max(0.018, 0.16 * s);

        // 1. Curved upper shoulder emerging from body waist seam down to vertical knee
        const kneeY = Math.max(bottomY + 0.12 * s, waistY - 0.42 * s);
        const shoulderLen = Math.max(0.28 * s, legX - bodyHalfX + 0.08 * s);
        const sx0 = bodyHalfX - 0.06 * s;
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
        const stepTopY = Math.max(bottomY * 0.46, kneeY - 0.55 * s);
        const stepBotY = Math.max(bottomY * 0.22, stepTopY - 0.24 * s);
        const tipY = -(PCB_THICKNESS + 0.9 * s);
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
        const drillR = Math.max(0.035, minPad * 0.27);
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
          new THREE.TorusGeometry(Math.max(0.04, drillR * 1.15), Math.max(0.012, drillR * 0.3), 8, 16),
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
      // Unify SOT-223, SOT-23, SOT-23-6 body size & height compactly and remove top text names
      const isUnifiedSot = isSot && (pkgUpper.includes('SOT-23') || pkgUpper.includes('SOT-223'));
      const D = isUnifiedSot ? 1.6 : (dims?.D ?? (isSot ? 1.6 : isSop ? 5.2 : 3.9));
      const E = isUnifiedSot ? 2.9 : (dims?.E ?? (isSot ? 2.9 : isSop ? 5.2 : 4.9));
      const H = isUnifiedSot ? 0.92 : (dims?.H ?? (isTssop ? 0.78 : isSot ? 1.1 : isSop ? 1.75 : 1.65));
      const s = 2.8 / Math.max(D, E, 2.5);
      const allPads = component.pads || [];
      const pads = allPads.filter(p => !p.isThermalPad);
      const outerLeadZSpan =
        pads.length > 0 ? Math.max(...pads.map(p => Math.abs(p.y) * s + Math.min(0.14, (p.height * s) * 0.45))) : 0.72;
      const bodyW = Math.max(isUnifiedSot ? 0.85 : 1.15, D * s);
      const bodyD = isUnifiedSot
        ? Math.max(1.0, E * s * 0.9)
        : Math.max(outerLeadZSpan * 2 + 0.24, E * s * 0.88);
      const bodyH = isTssop || isUnifiedSot
        ? Math.max(0.30, H * s * 0.68)
        : Math.max(0.66, H * s * (isSot ? 1.2 : isSop ? 1.12 : 1.18));
      const bottomY = isTssop || isUnifiedSot ? 0.05 : 0.08;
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
            const tabThickness = 0.18;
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
          // Bold projecting gull-wing leads matching Image 5 proportions with exposed outer copper margin
          const innerFootReach = Math.abs(px) + pw * 0.24;
          const leadSpanOut = Math.max(0.22, innerFootReach - bodyW / 2);
          const leadW = Math.max(0.095, Math.min(0.24, ph * 0.6));
          const leadThick = isSot ? 0.068 : isSoic ? 0.072 : isTssop ? 0.054 : 0.048;
          addGullWingLead(
            side,
            pz,
            bodyW / 2,
            leadSpanOut,
            leadW,
            waistY,
            leadThick
          );
        });
      } else {
        const leadsPerSide = isSot ? 3 : 4;
        const zSpacing = (bodyD * 0.72) / Math.max(1, leadsPerSide - 1);
        for (let i = 0; i < leadsPerSide; i++) {
          const zPos = -((leadsPerSide - 1) * zSpacing) / 2 + i * zSpacing;
          addPcbCopperPad(-(bodyW / 2 + 0.38), zPos, 0.65, 0.28, false);
          addPcbCopperPad(bodyW / 2 + 0.38, zPos, 0.65, 0.28, false);
          const leadThick = isSot ? 0.068 : isSoic ? 0.072 : 0.054;
          addGullWingLead('left', zPos, bodyW / 2, 0.46, 0.17, waistY, leadThick);
          addGullWingLead('right', zPos, bodyW / 2, 0.46, 0.17, waistY, leadThick);
        }
      }

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, bottomY, {
        orientLengthwise: !isSot,
        slanted: !isSot,
        slopeRatio: 0.08,
        slopeRatioZ: 0.022,
        cornerChamfer: 0,
        hideMarking: false,
      });
    }

    // Default isometric angle tilt
    modelGroup.rotation.y = 0.65;
    modelGroup.rotation.x = 0.3;

    const ctrl: NonNullable<typeof controlsRef.current> = {
      scene,
      camera,
      renderer,
      modelGroup,
      chipGroup,
      isMouseDown: false,
      prevMousePos: { x: 0, y: 0 },
    };
    controlsRef.current = ctrl;

    let animId = 0;
    let isDisposed = false;
    let renderBusy = false;
    let renderDirty = false;

    const afterDraw = (cb: () => void) => {
      try {
        const glCtx = renderer.getContext() as WebGL2RenderingContext;
        const sync = glCtx.fenceSync?.(glCtx.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!sync) {
          animId = window.setTimeout(cb, 80);
          return;
        }
        glCtx.flush();
        const poll = () => {
          if (isDisposed) {
            glCtx.deleteSync(sync);
            return;
          }
          const state = glCtx.getSyncParameter(sync, glCtx.SYNC_STATUS);
          if (state === glCtx.UNSIGNALED) {
            animId = window.setTimeout(poll, 8);
          } else {
            glCtx.deleteSync(sync);
            animId = window.setTimeout(cb, 80);
          }
        };
        animId = window.setTimeout(poll, 8);
      } catch {
        animId = window.setTimeout(cb, 80);
      }
    };

    const scheduleNext = () => {
      if (isDisposed) return;
      if (isRotatingRef.current && !ctrl.isMouseDown) {
        if (isSoftwareGl) afterDraw(tick);
        else animId = requestAnimationFrame(tick);
      } else {
        renderBusy = false;
        if (renderDirty) {
          renderDirty = false;
          requestRender();
        }
      }
    };

    const tick = () => {
      if (isDisposed) return;
      renderBusy = true;
      if (isRotatingRef.current && !ctrl.isMouseDown) {
        modelGroup.rotation.y += 0.007;
      }
      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(() => {
          renderBusy = false;
          if (isDisposed) return;
          if (renderDirty) {
            renderDirty = false;
            requestRender();
          } else if (isRotatingRef.current && !ctrl.isMouseDown) {
            tick();
          }
        });
      } else {
        scheduleNext();
      }
    };

    const requestRender = () => {
      if (isDisposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      animId = requestAnimationFrame(() => {
        if (isDisposed) return;
        renderDirty = false;
        renderer.render(scene, camera);
        if (isSoftwareGl) {
          afterDraw(() => {
            renderBusy = false;
            if (isDisposed) return;
            if (renderDirty) {
              renderDirty = false;
              requestRender();
            } else if (isRotatingRef.current && !ctrl.isMouseDown) {
              tick();
            }
          });
        } else {
          scheduleNext();
        }
      });
    };

    ctrl.requestRender = requestRender;

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      ctrl.isMouseDown = true;
      ctrl.prevMousePos = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!ctrl.isMouseDown) return;
      const dx = e.clientX - ctrl.prevMousePos.x;
      const dy = e.clientY - ctrl.prevMousePos.y;
      if (e.shiftKey) {
        const panScale = 0.014 / Math.max(0.4, camera.zoom);
        ctrl.modelGroup.position.x += dx * panScale;
        ctrl.modelGroup.position.y -= dy * panScale;
      } else {
        ctrl.modelGroup.rotation.y += dx * 0.012;
        ctrl.modelGroup.rotation.x += dy * 0.012;
      }
      ctrl.prevMousePos = { x: e.clientX, y: e.clientY };
      requestRender();
    };

    const onMouseUp = () => {
      ctrl.isMouseDown = false;
      if (isRotatingRef.current) requestRender();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      camera.zoom = Math.max(0.4, Math.min(camera.zoom * zoomFactor, 3.5));
      camera.updateProjectionMatrix();
      setZoom(Number(camera.zoom.toFixed(2)));
      requestRender();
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
      requestRender();
    };
    const onTouchEnd = () => {
      ctrl.isMouseDown = false;
      if (isRotatingRef.current) requestRender();
    };

    container.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });

    requestRender();

    const handleResize = () => {
      if (!mountRef.current) return;
      const newW = mountRef.current.clientWidth || 280;
      const newH = mountRef.current.clientHeight || 240;
      camera.aspect = newW / newH;
      camera.updateProjectionMatrix();
      renderer.setSize(newW, newH);
      requestRender();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(animId);
      clearTimeout(animId);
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
  }, [component, isDip, isSil, isCap, isRes, isResAxial, isInd, isIndMolded, isIndDrumSmd, isIndCdrSmd, isIndDrumTht, isTblock, isDiode, isDiodeAxial, isLed, isLedTht, isCapDisk, isCapPol, isCapAlu, isCapCbb21, isCapTant, isPogo, isFemHdr, isDisp7, isDisp188, isTact, isToPackage, isSmdTo, isThtTo, isXtal, isUsb, isXfmrEe, isCmcUu, isMov, isToroid, isSot, isSoic, isSop, isQfn, isQfp, isBga, isPga, isModuleShielded, isBgaBareDie, isBgaCpuX64, pkg]);

  const handleZoom = (inOut: 'in' | 'out') => {
    if (!controlsRef.current) return;
    const cam = controlsRef.current.camera;
    cam.zoom = Math.max(0.4, Math.min(cam.zoom * (inOut === 'in' ? 1.25 : 0.8), 3.5));
    cam.updateProjectionMatrix();
    setZoom(Number(cam.zoom.toFixed(2)));
    controlsRef.current.requestRender?.();
  };

  const handleReset = () => {
    if (!controlsRef.current) return;
    controlsRef.current.modelGroup.rotation.set(0.3, 0.65, 0);
    controlsRef.current.camera.zoom = 1;
    controlsRef.current.camera.updateProjectionMatrix();
    setZoom(1);
    controlsRef.current.requestRender?.();
  };

  const liveH = useMemo(() => {
    const libH = findPackageInLibrary(pkgUpper)?.dimensions?.H;
    return (isCap || isRes || isInd ? libH : undefined) ?? component.packageSpec?.dimensions.H ?? libH;
  }, [isCap, isRes, isInd, pkgUpper, component.packageSpec]);

  const formBadge = isModuleShielded
    ? 'Shielded PCB Module'
    : isSil
    ? 'Shrouded THT Connector'
    : isDisp188
    ? '1028A 188% Power Display'
    : isDisp7
    ? '7-Segment LED Display'
    : isCapAlu
    ? 'SMT Aluminum Electrolytic Cap'
    : isCapTant
    ? 'SMT Tantalum Capacitor'
    : isPogo
    ? 'Spring-Loaded Pogo Connector'
    : isFemHdr
    ? 'Enclosed Female Header Socket'
    : isCapCbb21
    ? 'CBB21 Film Capacitor'
    : isTact
    ? 'Tactile Push Switch'
    : isLedTht
    ? 'Radial THT LED'
    : isResAxial
    ? 'Axial THT Resistor'
    : isDiodeAxial
    ? pkgUpper === 'DO-41-ZENER' || /1N47|ZENER/i.test(component.name)
      ? 'Glass Zener Diode (DO-41)'
      : 'Axial THT Diode'
    : isIndDrumSmd
    ? 'Drum-Core SMD Inductor (CD)'
    : isIndCdrSmd
    ? 'Notched Wirewound Inductor (CDR)'
    : isIndDrumTht
    ? 'Radial THT Drum Choke (PK)'
    : isTblock
    ? 'Green Screw Terminal Block'
    : isUsb
    ? pkgUpper.includes('USB-C')
      ? 'USB Type-C Receptacle'
      : pkgUpper.includes('MINI')
      ? 'Mini-USB B Receptacle'
      : pkgUpper.includes('MICRO')
      ? 'Micro-USB B Receptacle'
      : 'USB Type-A Receptacle'
    : isXfmrEe
    ? 'Vertical EE SMPS Transformer'
    : isCmcUu
    ? 'UU Common-Mode Choke'
    : isIndMolded
    ? 'Molded Power Inductor'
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
        {`${pkg} 3D (${liveH ? `${liveH}mm H • ` : ''}${formBadge}${!showChip ? ' • Chip Hidden' : ''}) • Drag/Zoom`}
      </div>
    </div>
  );
};
