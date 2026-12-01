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

    // 1. Scene & Camera
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x233249);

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
    renderer.toneMappingExposure = 1.28;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const pmremTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = pmremTarget.texture;
    roomEnv.dispose();

    // 3. Studio Lights (Bright hemisphere + key + fill + under + rim)
    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x3b4d6b, 1.25);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.9);
    keyLight.position.set(6, 11, 8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.85);
    fillLight.position.set(0, 4, 9);
    scene.add(fillLight);

    const underLight = new THREE.DirectionalLight(0xcbd5e1, 0.45);
    underLight.position.set(2, -6, 3);
    scene.add(underLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.85);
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
        new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.34, metalness: 0.18 })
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

    // Helper: realistic compact black molded epoxy IC body with subtle upper bevel + laser markings
    const addCompactBlackEpoxyBody = (
      bodyW: number,
      bodyH: number,
      bodyD: number,
      bottomY: number,
      showUCharNotch = false
    ) => {
      const lowerH = bodyH * 0.78;
      const capH = bodyH * 0.22;

      const lowerMesh = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW, lowerH, bodyD),
        [epoxySideMat, epoxySideMat, epoxySideMat, epoxyBottomMat, epoxySideMat, epoxySideMat]
      );
      lowerMesh.position.y = bottomY + lowerH / 2;
      lowerMesh.castShadow = true;
      chipGroup.add(lowerMesh);

      const bodyTex = registerTex(
        createMarkingTexture(component.name, pkg, {
          bg: '#1c2028',
          fg: '#f1f5f9',
          accent: '#94a3b8',
          showPin1Dot: true,
        })
      );
      const topMat = new THREE.MeshStandardMaterial({
        map: bodyTex,
        roughness: 0.46,
        metalness: 0.16,
      });

      const capMesh = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW * 0.95, capH, bodyD * 0.95),
        [epoxySideMat, epoxySideMat, topMat, epoxyBottomMat, epoxySideMat, epoxySideMat]
      );
      capMesh.position.y = bottomY + lowerH + capH / 2;
      capMesh.castShadow = true;
      chipGroup.add(capMesh);

      if (showUCharNotch) {
        const notchMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(Math.min(bodyW, bodyD) * 0.12, Math.min(bodyW, bodyD) * 0.12, bodyH * 0.35, 16),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8, metalness: 0.1 })
        );
        notchMesh.position.set(0, bottomY + bodyH - 0.05, -bodyD / 2 + 0.06);
        chipGroup.add(notchMesh);
      }
    };

    // Helper: realistic gull-wing SMD metallic lead sitting onto PCB copper pad (y = 0.024)
    const addGullWingLead = (
      side: 'left' | 'right' | 'top' | 'bottom',
      coordAlongSide: number,
      bodyHalfSpan: number,
      leadLen: number,
      leadWidth: number,
      bodyCenterY: number
    ) => {
      const leadThick = 0.045;
      const shoulderLen = Math.max(0.08, leadLen * 0.28);
      const footLen = Math.max(0.12, leadLen * 0.46);
      const footY = 0.038;
      const dropH = Math.max(0.06, bodyCenterY - footY);

      const leadGroup = new THREE.Group();

      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(shoulderLen, leadThick, leadWidth), leadMat);
      shoulder.position.set(bodyHalfSpan + shoulderLen / 2 - 0.02, bodyCenterY, 0);
      leadGroup.add(shoulder);

      const legLen = Math.hypot(dropH, Math.max(0.06, leadLen * 0.24));
      const leg = new THREE.Mesh(new THREE.BoxGeometry(leadThick, legLen, leadWidth), leadMat);
      leg.position.set(bodyHalfSpan + shoulderLen + leadLen * 0.11, footY + dropH / 2, 0);
      leg.rotation.z = 0.42;
      leadGroup.add(leg);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(footLen, leadThick, leadWidth), leadMat);
      foot.position.set(bodyHalfSpan + shoulderLen + leadLen * 0.18 + footLen / 2, footY, 0);
      leadGroup.add(foot);

      if (side === 'right') {
        leadGroup.position.z = coordAlongSide;
      } else if (side === 'left') {
        leadGroup.rotation.y = Math.PI;
        leadGroup.position.z = coordAlongSide;
      } else if (side === 'bottom') {
        leadGroup.rotation.y = -Math.PI / 2;
        leadGroup.position.x = coordAlongSide;
      } else {
        leadGroup.rotation.y = Math.PI / 2;
        leadGroup.position.x = coordAlongSide;
      }

      chipGroup.add(leadGroup);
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
        metalness: 0.9,
        roughness: 0.24,
      });
      const shieldRim = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW * 0.9, canH * 0.82, bodyD * 0.9),
        shieldMetalMat
      );
      shieldRim.position.y = 0.025 + modulePcbH + (canH * 0.82) / 2;
      shieldRim.castShadow = true;
      chipGroup.add(shieldRim);

      const topTex = registerTex(
        createMarkingTexture(component.name, `${pkg} MODULE`, {
          bg: '#cbd5e1',
          fg: '#1e293b',
          accent: '#334155',
          showPin1Dot: true,
        })
      );
      const shieldLidMat = new THREE.MeshStandardMaterial({
        map: topTex,
        metalness: 0.85,
        roughness: 0.28,
      });
      const shieldLid = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW * 0.83, canH * 0.2, bodyD * 0.83),
        [shieldMetalMat, shieldMetalMat, shieldLidMat, shieldMetalMat, shieldMetalMat, shieldMetalMat]
      );
      shieldLid.position.y = 0.025 + modulePcbH + canH * 0.82 + (canH * 0.2) / 2;
      shieldLid.castShadow = true;
      chipGroup.add(shieldLid);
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

      const dieH = Math.max(0.12, bodyH * 0.56);
      const dieTex = registerTex(
        createMarkingTexture(component.name, 'x64 CPU DIE', {
          bg: '#0f172a',
          fg: '#cbd5e1',
          accent: '#38bdf8',
          showPin1Dot: false,
          gridLines: true,
        })
      );
      const siliconDieMat = new THREE.MeshPhysicalMaterial({
        map: dieTex,
        color: 0x334155,
        metalness: 0.82,
        roughness: 0.14,
        clearcoat: 0.88,
        clearcoatRoughness: 0.08,
      });

      const cpuDie = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.56, dieH, bodyD * 0.56), siliconDieMat);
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

      // Dark charcoal BT interposer rim + compact matte-black epoxy overmold body (NO extra substrate PCB inside chip)
      const interposerH = Math.max(0.06, bodyH * 0.22);
      const interposer = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW, interposerH, bodyD),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5, metalness: 0.2 })
      );
      interposer.position.y = liftY + interposerH / 2;
      interposer.castShadow = true;
      chipGroup.add(interposer);

      addCompactBlackEpoxyBody(bodyW * 0.98, Math.max(0.2, bodyH * 0.78), bodyD * 0.98, liftY + interposerH, false);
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
        const leadLen = Math.max(0.24, Math.min(0.55, isHorizSide ? pw * 0.72 : ph * 0.72));
        const leadW = Math.max(0.055, Math.min(0.2, isHorizSide ? ph * 0.85 : pw * 0.85));

        addGullWingLead(
          side,
          isHorizSide ? (side === 'right' ? pz : -pz) : side === 'bottom' ? px : -px,
          isHorizSide ? bodyW / 2 : bodyD / 2,
          leadLen,
          leadW,
          0.14 + bodyH * 0.45
        );
      });

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, 0.14, false);
    } else if (isDip) {
      // =========================================================================
      // DIP / THROUGH-HOLE — COMPACT BLACK PART + PINS SITTING ON GREEN PCB FOOTPRINT
      // =========================================================================
      const D = dims?.D ?? 6.35;
      const E = dims?.E ?? 9.5;
      const s = 3.2 / Math.max(D, E, 4.0);
      const bodyW = Math.max(1.5, D * s * 0.88);
      const bodyD = Math.max(2.2, E * s);
      const bodyH = 0.78;

      const pads = component.pads || [];
      const maxPadX = Math.max(D / 2 + 1.0, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.8, ...pads.map(p => Math.abs(p.y) + p.height / 2));
      addGreenPcbBoard(Math.max(4.8, maxPadX * 2 * s + 1.0), Math.max(4.6, maxPadZ * 2 * s + 1.0));

      const silkPts: THREE.Vector3[] = [
        new THREE.Vector3(-bodyW / 2 - 0.18, 0.015, -bodyD / 2 - 0.1),
        new THREE.Vector3(-0.32, 0.015, -bodyD / 2 - 0.1),
        new THREE.Vector3(0, 0.015, -bodyD / 2 + 0.22),
        new THREE.Vector3(0.32, 0.015, -bodyD / 2 - 0.1),
        new THREE.Vector3(bodyW / 2 + 0.18, 0.015, -bodyD / 2 - 0.1),
        new THREE.Vector3(bodyW / 2 + 0.18, 0.015, bodyD / 2 + 0.1),
        new THREE.Vector3(-bodyW / 2 - 0.18, 0.015, bodyD / 2 + 0.1),
        new THREE.Vector3(-bodyW / 2 - 0.18, 0.015, -bodyD / 2 - 0.1),
      ];
      pcbGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(silkPts), silkLineMat));

      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), silkDotMat);
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(-bodyW / 2 - 0.45, 0.02, -bodyD / 2 + 0.35);
      pcbGroup.add(dot);

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, 0.24, true);

      const pinPositions =
        pads.length > 0
          ? pads.map(p => ({ x: p.x * s, z: p.y * s }))
          : [-1.35, -0.45, 0.45, 1.35].flatMap(z => [
              { x: -1.5, z },
              { x: 1.5, z },
            ]);

      pinPositions.forEach(pos => {
        const sign = pos.x >= 0 ? 1 : -1;
        const padRing = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.025, 20), goldPadMat);
        padRing.position.set(pos.x, 0.012, pos.z);
        pcbGroup.add(padRing);

        const drill = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 16), drillMat);
        drill.position.set(pos.x, 0.015, pos.z);
        pcbGroup.add(drill);

        const bottomPad = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.025, 20), goldPadMat);
        bottomPad.position.set(pos.x, -0.21, pos.z);
        pcbGroup.add(bottomPad);

        const solderFillet = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.15, 16), solderMat);
        solderFillet.rotation.x = Math.PI;
        solderFillet.position.set(pos.x, -0.27, pos.z);
        pcbGroup.add(solderFillet);

        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.0, 0.15), leadMat);
        leg.position.set(pos.x, 0.04, pos.z);
        leg.castShadow = true;
        chipGroup.add(leg);

        const pinTip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.12, 4), leadMat);
        pinTip.rotation.x = Math.PI;
        pinTip.position.set(pos.x, -0.5, pos.z);
        chipGroup.add(pinTip);

        const shoulderW = Math.max(0.16, Math.abs(pos.x) - bodyW / 2 + 0.1);
        const shoulder = new THREE.Mesh(new THREE.BoxGeometry(shoulderW, 0.09, 0.17), leadMat);
        shoulder.position.set(
          sign * (bodyW / 2 + shoulderW / 2 - 0.05),
          0.54,
          pos.z
        );
        shoulder.castShadow = true;
        chipGroup.add(shoulder);
      });
    } else {
      // =========================================================================
      // SOIC / SOT / TSSOP — COMPACT BLACK PART SITTING ON GREEN PCB FOOTPRINT
      // =========================================================================
      const D = dims?.D ?? (isSot ? 1.6 : 3.9);
      const E = dims?.E ?? (isSot ? 2.9 : 4.9);
      const H = dims?.H ?? (isSot ? 1.1 : 1.5);
      const s = 2.8 / Math.max(D, E, 2.5);
      const bodyW = Math.max(1.15, D * s);
      const bodyD = Math.max(1.4, E * s);
      const bodyH = Math.max(0.36, H * s * 0.72);

      const pads = (component.pads || []).filter(p => !p.isThermalPad);
      const maxPadX = Math.max(D / 2 + 0.8, ...pads.map(p => Math.abs(p.x) + p.width / 2));
      const maxPadZ = Math.max(E / 2 + 0.6, ...pads.map(p => Math.abs(p.y) + p.height / 2));

      addGreenPcbBoard(Math.max(3.6, maxPadX * 2 * s + 1.0), Math.max(3.4, maxPadZ * 2 * s + 1.0));
      addSilkscreenBrackets(bodyW, bodyD, 0.25);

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
          const leadLen = Math.max(0.28, Math.min(0.55, pw * 0.55));
          const leadW = Math.max(0.11, Math.min(0.24, ph * 0.72));
          addGullWingLead(
            side,
            side === 'right' ? pz : -pz,
            bodyW / 2,
            leadLen,
            leadW,
            0.12 + bodyH * 0.48
          );
        });
      } else {
        const leadsPerSide = isSot ? 3 : 4;
        const zSpacing = (bodyD * 0.72) / Math.max(1, leadsPerSide - 1);
        for (let i = 0; i < leadsPerSide; i++) {
          const zPos = -((leadsPerSide - 1) * zSpacing) / 2 + i * zSpacing;
          const padL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.025, 0.24), goldPadMat);
          padL.position.set(-(bodyW / 2 + 0.35), 0.012, zPos);
          pcbGroup.add(padL);

          const padR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.025, 0.24), goldPadMat);
          padR.position.set(bodyW / 2 + 0.35, 0.012, zPos);
          pcbGroup.add(padR);

          addGullWingLead('left', -zPos, bodyW / 2, 0.4, 0.16, 0.12 + bodyH * 0.48);
          addGullWingLead('right', zPos, bodyW / 2, 0.4, 0.16, 0.12 + bodyH * 0.48);
        }
      }

      addCompactBlackEpoxyBody(bodyW, bodyH, bodyD, 0.12, false);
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
  }, [component, isDip, isSot, isQfn, isQfp, isBga, isPga, isModuleShielded, isBgaBareDie, isBgaCpuX64, pkg]);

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
    <div className="relative w-full h-full min-h-[220px] bg-slate-800 rounded overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing">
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
