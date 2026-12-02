import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ZoomIn, ZoomOut, RotateCcw, Play, Pause, Eye, EyeOff } from 'lucide-react';
import { ElectronicComponent } from '../types';
import { resolveComponentTaxonomy } from '../utils/componentClassifier';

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

    const addGreenPcbBoard = (pcbW: number, pcbD: number) => {
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(pcbW, 0.2, pcbD),
        new THREE.MeshStandardMaterial({ color: 0x072914, roughness: 0.38, metalness: 0.14 })
      );
      pcb.position.y = -0.1;
      pcb.receiveShadow = true;
      pcbGroup.add(pcb);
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

    // Helper: double-bevel slanted molded epoxy body matching DIP/SOIC/SOP/SOT cross-section (upper & lower slanted walls meeting at waist seam)
    const createSlantedMoldedBodyGeometry = (
      waistW: number,
      waistD: number,
      bodyH: number,
      slopeX: number,
      slopeZ: number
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

    // Helper: solid black molded epoxy IC body (slanted double-bevel or crisp box) + top laser marking
    const addCompactBlackEpoxyBody = (
      bodyW: number,
      bodyH: number,
      bodyD: number,
      bottomY: number,
      options: boolean | { showUCharNotch?: boolean; slanted?: boolean; slopeRatio?: number } = false
    ) => {
      const opts =
        typeof options === 'boolean'
          ? { showUCharNotch: options, slanted: false, slopeRatio: 0.08 }
          : {
              showUCharNotch: Boolean(options.showUCharNotch),
              slanted: Boolean(options.slanted),
              slopeRatio: options.slopeRatio ?? 0.08,
            };

      const bodyTex = registerTex(
        createMarkingTexture(component.name, pkg, {
          bg: '#1e232b',
          fg: '#f8fafc',
          accent: '#cbd5e1',
          showPin1Dot: true,
        })
      );
      const topMat = new THREE.MeshStandardMaterial({
        map: bodyTex,
        roughness: 0.48,
        metalness: 0.16,
      });

      const slopeX = bodyW * opts.slopeRatio;
      const slopeZ = bodyD * Math.min(opts.slopeRatio, 0.065);
      const bodyGeo = opts.slanted
        ? createSlantedMoldedBodyGeometry(bodyW, bodyD, bodyH, slopeX, slopeZ)
        : new THREE.BoxGeometry(bodyW, bodyH, bodyD);

      const bodyMesh = new THREE.Mesh(
        bodyGeo,
        [epoxySideMat, epoxySideMat, topMat, epoxyBottomMat, epoxySideMat, epoxySideMat]
      );
      bodyMesh.position.y = opts.slanted ? bottomY : bottomY + bodyH / 2;
      bodyMesh.castShadow = true;
      chipGroup.add(bodyMesh);

      if (opts.showUCharNotch) {
        const frontEdgeZ = opts.slanted ? -(bodyD / 2 - Math.min(slopeZ, (bodyD / 2) * 0.25)) : -bodyD / 2;
        const notchMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(Math.min(bodyW, bodyD) * 0.11, Math.min(bodyW, bodyD) * 0.11, bodyH * 0.34, 16),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8, metalness: 0.1 })
        );
        notchMesh.position.set(0, bottomY + bodyH - 0.04, frontEdgeZ + 0.04);
        chipGroup.add(notchMesh);
      }
    };

    // Helper: smooth continuous curved gull-wing SMD metallic lead sitting onto PCB copper pad
    const addGullWingLead = (
      side: 'left' | 'right' | 'top' | 'bottom',
      coordAlongSide: number,
      bodyHalfSpan: number,
      leadSpanOut: number,
      leadWidth: number,
      bodyCenterY: number
    ) => {
      const thick = 0.044;
      const footY = 0.025;
      const shoulderY = Math.max(footY + 0.12, bodyCenterY);
      const totalOut = Math.max(0.24, leadSpanOut);
      const shoulderOut = totalOut * 0.32;
      const dropOut = totalOut * 0.28;
      const x0 = -0.06;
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

    if (isModuleShielded) {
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

      const castellatedGeo = new THREE.CylinderGeometry(0.032, 0.032, modulePcbH + 0.02, 10);
      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;

        // Footprint copper pad on green reference PCB
        const landMesh = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.025, ph), goldPadMat);
        landMesh.position.set(px, 0.012, pz);
        pcbGroup.add(landMesh);

        if (!pad.isThermalPad) {
          const edgeX = Math.abs(px) > Math.abs(pz) ? Math.sign(px) * (bodyW / 2) : px;
          const edgeZ = Math.abs(pz) >= Math.abs(px) ? Math.sign(pz) * (bodyD / 2) : pz;
          const castMesh = new THREE.Mesh(castellatedGeo, goldPadMat);
          castMesh.position.set(edgeX, 0.03 + modulePcbH / 2, edgeZ);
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

      addGreenPcbBoard(maxPadX * 2 * s + 1.0, maxPadZ * 2 * s + 1.0);
      addSilkscreenBrackets(bodyW, bodyD);

      const ballRadius = Math.max(0.028, ((dims?.b ?? 0.38) * s) / 2);
      const liftY = isPga ? 0.14 : ballRadius * 1.65;

      if (isPga) {
        const ringGeo = new THREE.CylinderGeometry(Math.max(0.05, ballRadius * 1.25), Math.max(0.05, ballRadius * 1.25), 0.02, 12);
        const drillGeo = new THREE.CylinderGeometry(Math.max(0.028, ballRadius * 0.65), Math.max(0.028, ballRadius * 0.65), 0.026, 10);
        const legGeo = new THREE.CylinderGeometry(Math.max(0.025, ballRadius * 0.55), Math.max(0.02, ballRadius * 0.48), 0.52, 8);
        pads.forEach(pad => {
          const px = pad.x * s;
          const pz = pad.y * s;

          const padRing = new THREE.Mesh(ringGeo, goldPadMat);
          padRing.position.set(px, 0.01, pz);
          pcbGroup.add(padRing);

          const drill = new THREE.Mesh(drillGeo, drillMat);
          drill.position.set(px, 0.013, pz);
          pcbGroup.add(drill);

          const pinLeg = new THREE.Mesh(legGeo, leadMat);
          pinLeg.position.set(px, -0.06, pz);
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

        // Footprint copper land on green PCB (visible cleanly when chip hidden or protruding outward)
        const padMesh = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.025, ph), goldPadMat);
        padMesh.position.set(px, 0.012, pz);
        pcbGroup.add(padMesh);

        if (!pad.isThermalPad) {
          const isHorizPad = pw >= ph;
          const termLen = isHorizPad ? Math.min(pw * 0.72, bodyW * 0.45) : Math.min(ph * 0.72, bodyD * 0.45);
          const termW = isHorizPad ? termLen : Math.min(pw * 0.86, bodyW * 0.24);
          const termD = !isHorizPad ? termLen : Math.min(ph * 0.86, bodyD * 0.24);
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
      });

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, 0.04, false);
    } else if (isQfp) {
      // =========================================================================
      // QFP / PLCC — COMPACT BLACK PART + GULL-WING LEADS SITTING ON GREEN PCB FOOTPRINT
      // =========================================================================
      const D = dims?.D ?? 7.0;
      const E = dims?.E ?? 7.0;
      const H = dims?.H ?? 1.0;
      const s = 3.0 / Math.max(D, E, 3.0);
      const bodyW = D * s;
      const bodyD = E * s;
      const bodyH = Math.max(0.32, H * s);

      const pads = (component.pads || []).filter(p => !p.isThermalPad);
      const maxPadX = Math.max(D / 2 + 0.6, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.6, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(maxPadX * 2 * s + 1.1, maxPadZ * 2 * s + 1.1);
      addSilkscreenBrackets(bodyW, bodyD);

      pads.forEach(pad => {
        const px = pad.x * s;
        const pz = pad.y * s;
        const pw = pad.width * s;
        const ph = pad.height * s;

        const padMesh = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.025, ph), goldPadMat);
        padMesh.position.set(px, 0.012, pz);
        pcbGroup.add(padMesh);

        const isHorizSide = Math.abs(px) >= Math.abs(pz);
        const side: 'left' | 'right' | 'top' | 'bottom' = isHorizSide
          ? px < 0
            ? 'left'
            : 'right'
          : pz < 0
          ? 'top'
          : 'bottom';
        const sideHalf = isHorizSide ? bodyW / 2 : bodyD / 2;
        const padOuterEdge = isHorizSide ? Math.abs(px) + pw * 0.44 : Math.abs(pz) + ph * 0.44;
        const leadSpanOut = Math.max(0.24, padOuterEdge - sideHalf);
        const leadW = Math.max(0.055, Math.min(0.2, isHorizSide ? ph * 0.82 : pw * 0.82));

        addGullWingLead(
          side,
          isHorizSide ? pz : px,
          sideHalf,
          leadSpanOut,
          leadW,
          0.12 + bodyH * 0.46
        );
      });

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, 0.14, { slanted: true, slopeRatio: 0.045 });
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
      addGreenPcbBoard(Math.max(4.8, maxPadX * 2 * s + 1.0), Math.max(4.6, maxPadZ * 2 * s + 1.0));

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
        slanted: !isToPkg,
        slopeRatio: 0.08,
      });

      const addOblongPcbPad = (px: number, pz: number, pw: number, ph: number, yPos: number) => {
        const radius = Math.min(pw, ph) / 2;
        const straight = Math.max(0.01, pw - ph);
        const padShape = new THREE.Shape();
        padShape.absarc(straight / 2, 0, radius, -Math.PI / 2, Math.PI / 2, false);
        padShape.absarc(-straight / 2, 0, radius, Math.PI / 2, (Math.PI * 3) / 2, false);
        padShape.closePath();
        const padGeo = new THREE.ExtrudeGeometry(padShape, {
          depth: 0.024,
          bevelEnabled: false,
          curveSegments: 14,
        });
        padGeo.rotateX(Math.PI / 2);
        const mesh = new THREE.Mesh(padGeo, goldPadMat);
        mesh.position.set(px, yPos + 0.012, pz);
        pcbGroup.add(mesh);
      };

      const addSteppedDipPin = (posX: number, posZ: number, padHWorld: number) => {
        const sign = posX >= 0 ? 1 : -1;
        const legX = Math.abs(posX);
        const bodyHalfX = bodyW / 2;
        const collarW = Math.min(0.42, Math.max(0.28, padHWorld * 0.56));
        const collarHalfW = collarW / 2;
        const legHalfW = collarHalfW * 0.44;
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
        shoulderGeo.translate(0, 0, -collarHalfW);
        const shoulderMesh = new THREE.Mesh(shoulderGeo, leadMat);
        shoulderMesh.castShadow = true;
        if (sign < 0) shoulderMesh.scale.x = -1;
        shoulderMesh.position.z = posZ;
        chipGroup.add(shoulderMesh);

        // 2. Stepped flat vertical pin blade in (Z, Y) extruded across pinThick along X: wide upper collar -> 45-deg taper -> narrow THT leg
        const stepTopY = Math.max(0.15, kneeY - 0.18);
        const stepBotY = Math.max(0.08, stepTopY - 0.075);
        const legBottomY = -0.5;
        const tipY = -0.58;

        const bladeShape = new THREE.Shape();
        bladeShape.moveTo(-collarHalfW, kneeY + 0.02);
        bladeShape.lineTo(collarHalfW, kneeY + 0.02);
        bladeShape.lineTo(collarHalfW, stepTopY);
        bladeShape.lineTo(legHalfW, stepBotY);
        bladeShape.lineTo(legHalfW, legBottomY);
        bladeShape.lineTo(legHalfW * 0.42, tipY);
        bladeShape.lineTo(-legHalfW * 0.42, tipY);
        bladeShape.lineTo(-legHalfW, legBottomY);
        bladeShape.lineTo(-legHalfW, stepBotY);
        bladeShape.lineTo(-collarHalfW, stepTopY);
        bladeShape.closePath();

        const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
          depth: pinThick,
          bevelEnabled: false,
          curveSegments: 4,
        });
        bladeGeo.translate(0, 0, -pinThick / 2);
        bladeGeo.rotateY(Math.PI / 2);

        const bladeMesh = new THREE.Mesh(bladeGeo, leadMat);
        bladeMesh.castShadow = true;
        bladeMesh.position.set(posX, 0, posZ);
        chipGroup.add(bladeMesh);
      };

      const pinEntries =
        pads.length > 0
          ? pads.map(p => ({ x: p.x * s, z: p.y * s, w: p.width * s, h: p.height * s, shape: p.shape }))
          : [-1.35, -0.45, 0.45, 1.35].flatMap((z, idx) => [
              { x: -1.5, z, w: 0.72, h: 0.52, shape: idx === 0 ? ('rect' as const) : ('oblong' as const) },
              { x: 1.5, z, w: 0.72, h: 0.52, shape: 'oblong' as const },
            ]);

      pinEntries.forEach(pos => {
        const minPad = Math.min(pos.w, pos.h);
        const drillR = Math.max(0.095, minPad * 0.27);

        if (pos.shape === 'rect') {
          const topPad = new THREE.Mesh(new THREE.BoxGeometry(pos.w, 0.024, pos.h), goldPadMat);
          topPad.position.set(pos.x, 0.012, pos.z);
          pcbGroup.add(topPad);
          const botPad = new THREE.Mesh(new THREE.BoxGeometry(pos.w, 0.024, pos.h), goldPadMat);
          botPad.position.set(pos.x, -0.21, pos.z);
          pcbGroup.add(botPad);
        } else if (pos.shape === 'oblong' || pos.shape === 'oval') {
          addOblongPcbPad(pos.x, pos.z, pos.w, pos.h, 0.012);
          addOblongPcbPad(pos.x, pos.z, pos.w, pos.h, -0.21);
        } else {
          const topPad = new THREE.Mesh(new THREE.CylinderGeometry(pos.w / 2, pos.w / 2, 0.024, 20), goldPadMat);
          topPad.position.set(pos.x, 0.012, pos.z);
          pcbGroup.add(topPad);
          const botPad = new THREE.Mesh(new THREE.CylinderGeometry(pos.w / 2, pos.w / 2, 0.024, 20), goldPadMat);
          botPad.position.set(pos.x, -0.21, pos.z);
          pcbGroup.add(botPad);
        }

        const drill = new THREE.Mesh(new THREE.CylinderGeometry(drillR, drillR, 0.032, 16), drillMat);
        drill.position.set(pos.x, 0.015, pos.z);
        pcbGroup.add(drill);

        const solderFillet = new THREE.Mesh(new THREE.ConeGeometry(Math.max(0.16, drillR * 1.65), 0.14, 16), solderMat);
        solderFillet.rotation.x = Math.PI;
        solderFillet.position.set(pos.x, -0.27, pos.z);
        pcbGroup.add(solderFillet);

        if (isToPkg) {
          const sign = pos.x >= 0 ? 1 : -1;
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.13), leadMat);
          leg.position.set(pos.x, 0.04, pos.z);
          leg.castShadow = true;
          chipGroup.add(leg);
          const shoulderW = Math.max(0.16, Math.abs(pos.x) - bodyW / 2 + 0.1);
          const shoulder = new THREE.Mesh(new THREE.BoxGeometry(shoulderW, 0.09, 0.15), leadMat);
          shoulder.position.set(sign * (bodyW / 2 + shoulderW / 2 - 0.05), 0.54, pos.z);
          chipGroup.add(shoulder);
        } else {
          addSteppedDipPin(pos.x, pos.z, pos.h);
        }
      });
    } else {
      // =========================================================================
      // SOP / SOIC / SOT / TSSOP — THICKER SLANTED DOUBLE-BEVEL BODY + GULL-WING LEADS ON GREEN PCB
      // =========================================================================
      const D = dims?.D ?? (isSot ? 1.6 : isSop ? 5.2 : 3.9);
      const E = dims?.E ?? (isSot ? 2.9 : isSop ? 5.2 : 4.9);
      const H = dims?.H ?? (isSot ? 1.1 : isSop ? 1.75 : 1.65);
      const s = 2.8 / Math.max(D, E, 2.5);
      const pads = (component.pads || []).filter(p => !p.isThermalPad);
      const outerLeadZSpan =
        pads.length > 0 ? Math.max(...pads.map(p => Math.abs(p.y) * s + Math.min(0.14, (p.height * s) * 0.45))) : 0.72;
      const bodyW = Math.max(1.15, D * s);
      const bodyD = Math.max(outerLeadZSpan * 2 + 0.24, E * s * 0.88);
      const bodyH = Math.max(0.66, H * s * (isSot ? 1.2 : isSop ? 1.12 : 1.18));
      const bottomY = 0.08;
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

      if (pads.length > 0) {
        pads.forEach(pad => {
          const px = pad.x * s;
          const pz = pad.y * s;
          const pw = pad.width * s;
          const ph = pad.height * s;

          const padMesh = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.025, ph), goldPadMat);
          padMesh.position.set(px, 0.012, pz);
          pcbGroup.add(padMesh);

          const side: 'left' | 'right' = px < 0 ? 'left' : 'right';
          const padOuterEdge = Math.abs(px) + pw * 0.44;
          const leadSpanOut = Math.max(0.32, padOuterEdge - bodyW / 2);
          const leadW = Math.max(0.12, Math.min(0.24, ph * 0.64));
          addGullWingLead(
            side,
            pz,
            bodyW / 2,
            leadSpanOut,
            leadW,
            waistY
          );
        });
      } else {
        const leadsPerSide = isSot ? 3 : 4;
        const zSpacing = (bodyD * 0.72) / Math.max(1, leadsPerSide - 1);
        for (let i = 0; i < leadsPerSide; i++) {
          const zPos = -((leadsPerSide - 1) * zSpacing) / 2 + i * zSpacing;
          const padL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.025, 0.28), goldPadMat);
          padL.position.set(-(bodyW / 2 + 0.38), 0.012, zPos);
          pcbGroup.add(padL);

          const padR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.025, 0.28), goldPadMat);
          padR.position.set(bodyW / 2 + 0.38, 0.012, zPos);
          pcbGroup.add(padR);

          addGullWingLead('left', zPos, bodyW / 2, 0.56, 0.18, waistY);
          addGullWingLead('right', zPos, bodyW / 2, 0.56, 0.18, waistY);
        }
      }

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, bottomY, { slanted: true, slopeRatio: 0.085 });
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
  }, [component, isDip, isSot, isSop, isQfn, isQfp, isBga, isPga, isModuleShielded, isBgaBareDie, isBgaCpuX64, pkg]);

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
