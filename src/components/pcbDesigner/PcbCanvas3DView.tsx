import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ZoomIn, ZoomOut, Pause, Play, FlipVertical2, Eye, EyeOff, Maximize2 } from 'lucide-react';
import { ElectronicComponent, PcbProject } from '../../types';
import {
  buildHolePath2D,
  buildStudioMountedPackage,
  createRoundedCopperPadGeometry,
  PadHoleCutout,
} from '../../utils/threeChipBuilder';
import { rotateOffset, resolveSilkFontCss, resolveSilkTextSizeMm } from '../../utils/pcbProjectStorage';
import {
  analyzePcbOutlines,
  buildProjectObstaclesForZone,
  ensureCCW,
  ensureCW,
  getZoneBoundaryPoints,
  makeCirclePoly,
  makeRectPoly,
  Point2D,
  pointInPolygon,
  rebuild_plane,
  sampleArcPoints,
  signedArea,
} from '../../utils/powerPlaneGeometry';

interface PcbCanvas3DViewProps {
  project: PcbProject;
  libraryComponents?: ElectronicComponent[];
  externalZoomTrigger?: { seq: number; mode: 'in' | 'out' | 'fit' };
}

function createSilkscreenLabelTexture(text: string, color: string, fontStyle?: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  const family = resolveSilkFontCss(fontStyle);
  ctx.font = `700 44px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const clean = text.slice(0, 14);
  ctx.fillText(clean, 128, 48);
  ctx.strokeText(clean, 128, 48);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export const PcbCanvas3DView: React.FC<PcbCanvas3DViewProps> = ({
  project,
  libraryComponents = [],
  externalZoomTrigger,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [isRotating, setIsRotating] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [flippedBottom, setFlippedBottom] = useState(false);
  const [showComponents, setShowComponents] = useState(true);

  const controlsRef = useRef<{
    camera: THREE.PerspectiveCamera;
    boardGroup: THREE.Group;
    isMouseDown: boolean;
    prevMouse: { x: number; y: number };
    requestRender?: () => void;
  } | null>(null);
  const partGroupsRef = useRef<THREE.Group[]>([]);
  const isRotatingRef = useRef(isRotating);
  isRotatingRef.current = isRotating;

  useEffect(() => {
    if (isRotating) controlsRef.current?.requestRender?.();
  }, [isRotating]);
  const showComponentsRef = useRef(showComponents);
  showComponentsRef.current = showComponents;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 480;

    // 1. Studio backdrop matching Component Creator 3D View
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeef2f7);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 250);
    const scaleMm = 0.08;
    const boardH = Math.max(0.08, (parseFloat(project.setup.boardThickness) || 1.6) * scaleMm);
    const defaultBoardW = Math.max(2, project.setup.boardWidthMm * scaleMm);
    const defaultBoardD = Math.max(2, project.setup.boardHeightMm * scaleMm);

    // Determine custom PCB border shapes & interior cutout holes
    const outlineGraphics = (project.graphics || []).filter(
      g => g.scope === 'pcb' && g.isBoardOutline
    );
    const outlineAnalysis = analyzePcbOutlines(outlineGraphics);
    const defaultBoardWmm = Math.max(20, project.setup.boardWidthMm);
    const defaultBoardHmm = Math.max(20, project.setup.boardHeightMm);

    const effectiveOuterContoursMm: Point2D[][] =
      outlineAnalysis.outerContours.length > 0
        ? outlineAnalysis.outerContours
        : [makeRectPoly(0, 0, defaultBoardWmm, defaultBoardHmm)];
    const cutoutHolesMm = outlineAnalysis.cutoutHoles;

    const isInsideBoardMm = (xMm: number, yMm: number): boolean => {
      const inOuter = effectiveOuterContoursMm.some(poly => pointInPolygon(xMm, yMm, poly));
      if (!inOuter) return false;
      return !cutoutHolesMm.some(hole => pointInPolygon(xMm, yMm, hole));
    };

    let minWorldX = Infinity;
    let maxWorldX = -Infinity;
    let minWorldZ = Infinity;
    let maxWorldZ = -Infinity;
    effectiveOuterContoursMm.forEach(poly => {
      poly.forEach(pt => {
        const wx = pt.x * scaleMm;
        const wz = pt.y * scaleMm;
        minWorldX = Math.min(minWorldX, wx);
        maxWorldX = Math.max(maxWorldX, wx);
        minWorldZ = Math.min(minWorldZ, wz);
        maxWorldZ = Math.max(maxWorldZ, wz);
      });
    });

    const boardCenterX = Number.isFinite(minWorldX) ? (minWorldX + maxWorldX) / 2 : 0;
    const boardCenterZ = Number.isFinite(minWorldZ) ? (minWorldZ + maxWorldZ) / 2 : 0;
    const boardW = Number.isFinite(minWorldX) ? Math.max(2, maxWorldX - minWorldX) : defaultBoardW;
    const boardD = Number.isFinite(minWorldZ) ? Math.max(2, maxWorldZ - minWorldZ) : defaultBoardD;
    const maxSpan = Math.max(boardW, boardD, 6);

    camera.position.set(0, maxSpan * 0.88, maxSpan * 1.15);
    camera.lookAt(0, 0, 0);

    // 2. Renderer + Software-WebGL guard BEFORE context creation + RoomEnvironment IBL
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

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const pmremTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = pmremTarget.texture;
    roomEnv.dispose();

    // 3. Balanced Studio Lighting Rig (same studio balance as ThreeDModelViewer)
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.3);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffcf5, 1.85);
    keyLight.position.set(maxSpan * 0.75, maxSpan * 1.45, maxSpan * 0.9);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      const sd = maxSpan * 0.78;
      keyLight.shadow.camera.left = -sd;
      keyLight.shadow.camera.right = sd;
      keyLight.shadow.camera.top = sd;
      keyLight.shadow.camera.bottom = -sd;
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = maxSpan * 4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.78);
    fillLight.position.set(0, maxSpan * 0.5, maxSpan * 1.2);
    scene.add(fillLight);

    const underLight = new THREE.DirectionalLight(0xcbd5e1, 0.48);
    underLight.position.set(2, -maxSpan * 0.85, 3);
    scene.add(underLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.58);
    rimLight.position.set(-maxSpan * 0.75, maxSpan * 0.65, -maxSpan * 0.75);
    scene.add(rimLight);

    const boardGroup = new THREE.Group();
    scene.add(boardGroup);

    // Offset content so any arbitrary custom PCB outline centers neatly at the rotation pivot
    const boardContent = new THREE.Group();
    boardContent.position.set(-boardCenterX, 0, -boardCenterZ);
    boardGroup.add(boardContent);

    const texturesToDispose: THREE.Texture[] = [];
    const maxAniso = renderer.capabilities.getMaxAnisotropy?.() || 1;
    const registerTex = (t: THREE.CanvasTexture) => {
      t.anisotropy = Math.min(4, maxAniso);
      texturesToDispose.push(t);
      return t;
    };

    // 4. Shared Studio PBR Material Library (Soldermask & Resist Film)
    const rawPcbHex = (project.setup.pcbColor || '#1e5226').trim();
    const effectivePcbHex = rawPcbHex.toLowerCase() === '#155e2c' ? '#1e5226' : rawPcbHex;
    const pcbColorObj = new THREE.Color(effectivePcbHex);

    const pcbMat = new THREE.MeshStandardMaterial({
      color: pcbColorObj,
      roughness: 0.4,
      metalness: 0.14,
    });
    const fr4EdgeMat = new THREE.MeshStandardMaterial({
      color: 0x7c7458,
      roughness: 0.62,
      metalness: 0.06,
    });
    const goldPadMat = new THREE.MeshStandardMaterial({
      color: 0xd99b1e,
      metalness: 0.88,
      roughness: 0.22,
    });
    const drillMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const leadMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.92,
      roughness: 0.18,
    });
    const solderMat = new THREE.MeshStandardMaterial({
      color: 0xcfd4dc,
      metalness: 0.95,
      roughness: 0.15,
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
    const silkColorHex = project.setup.silkscreenColor || '#ffffff';
    const silkLineMat = new THREE.LineBasicMaterial({ color: silkColorHex });
    const silkDotMat = new THREE.MeshBasicMaterial({ color: silkColorHex, side: THREE.DoubleSide });

    // Traces covered by soldermask resist: same soldermask color/finish with subtle embossed relief (not exposed shiny copper)
    const resistTraceTopColor = pcbColorObj.clone().offsetHSL(0, 0.02, 0.048);
    const resistTraceBotColor = pcbColorObj.clone().offsetHSL(0, 0.015, 0.042);

    const copperTopMat = new THREE.MeshStandardMaterial({
      color: resistTraceTopColor,
      metalness: 0.14,
      roughness: 0.42,
    });
    const copperBotMat = new THREE.MeshStandardMaterial({
      color: resistTraceBotColor,
      metalness: 0.14,
      roughness: 0.42,
    });

    // Opaque soldermask-over-copper zonal pour material strictly in the PCB board color (zero transparent color filter overlay)
    const zonePourColor = pcbColorObj.clone().offsetHSL(0, 0.02, 0.032);
    const zoneBoardColorMat = new THREE.MeshStandardMaterial({
      color: zonePourColor,
      metalness: 0.16,
      roughness: 0.40,
    });

    const copperThickMm = Math.max(
      0.008,
      Math.min(0.25, parseFloat(project.setup.copperThickness || '0.035') || 0.035)
    );
    const topSurfaceY = boardH / 2;
    const botSurfaceY = -boardH / 2;
    const padDepth = Math.max(0.0018, Math.min(0.012, copperThickMm * scaleMm * 0.65));
    const resistOffset = Math.max(0.0008, padDepth * 0.45);
    const platedBarrelMat = new THREE.MeshStandardMaterial({
      color: 0xd99b1e,
      metalness: 0.86,
      roughness: 0.24,
      side: THREE.DoubleSide,
    });

    // Collect open THT pad & slot drill holes through the board (vias excluded)
    interface WorldThtHole {
      cx: number;
      cz: number;
      kind: 'round' | 'slot';
      radius: number;
      slotLen?: number;
    }
    const thtHoles: WorldThtHole[] = [];

    project.customPads.forEach(cp => {
      if (cp.mountType !== 'tht' && (cp.drillRadiusMm ?? 0) <= 0) return;
      const pw = Math.max(0.05, cp.width * scaleMm);
      const ph = Math.max(0.05, cp.height * scaleMm);
      const drillR = cp.drillRadiusMm
        ? Math.max(0.014, cp.drillRadiusMm * scaleMm)
        : Math.min(pw, ph) * 0.25;
      if (cp.shape === 'slot') {
        const slotLen = Math.max(drillR * 2.2, pw - Math.max(0.02, ph - drillR * 2));
        thtHoles.push({
          cx: cp.x * scaleMm,
          cz: cp.y * scaleMm,
          kind: 'slot',
          radius: drillR,
          slotLen,
        });
      } else {
        thtHoles.push({
          cx: cp.x * scaleMm,
          cz: cp.y * scaleMm,
          kind: 'round',
          radius: drillR,
        });
      }
    });

    project.components.forEach(comp => {
      (comp.pads || []).forEach(pad => {
        if (pad.type !== 'tht') return;
        const rot = rotateOffset(pad.x, pad.y, comp.pcbRotation);
        const pw = Math.max(0.04, pad.width * scaleMm);
        const ph = Math.max(0.04, pad.height * scaleMm);
        const drillR = Math.max(0.018, Math.min(pw, ph) * 0.27);
        thtHoles.push({
          cx: (comp.pcbX + rot.x) * scaleMm,
          cz: (comp.pcbY + rot.y) * scaleMm,
          kind: 'round',
          radius: drillR,
        });
      });
    });

    // 5. PCB Substrate Shapes + Soldermask Resist Film Over Traces (with interior cutouts + THT holes)
    const toShapePoly = (ptsMm: Point2D[], wantCCW: boolean) => {
      const scaled = ptsMm.map(p => ({ x: p.x * scaleMm, y: -p.y * scaleMm }));
      return wantCCW ? ensureCCW(scaled) : ensureCW(scaled);
    };

    effectiveOuterContoursMm.forEach(outerMm => {
      const shape = new THREE.Shape();
      const outerPts = toShapePoly(outerMm, true);
      outerPts.forEach((pt, idx) => {
        if (idx === 0) shape.moveTo(pt.x, pt.y);
        else shape.lineTo(pt.x, pt.y);
      });
      shape.closePath();

      // Punch enclosed interior outline cutouts through PCB + soldermask resist
      cutoutHolesMm.forEach(holeMm => {
        if (holeMm.length < 3) return;
        const probe = holeMm[0];
        if (!pointInPolygon(probe.x, probe.y, outerMm)) return;
        const holePts = toShapePoly(holeMm, false);
        const holePath = new THREE.Path();
        holePts.forEach((pt, idx) => {
          if (idx === 0) holePath.moveTo(pt.x, pt.y);
          else holePath.lineTo(pt.x, pt.y);
        });
        holePath.closePath();
        shape.holes.push(holePath);
      });

      const addedToShape: Array<{ sx: number; sy: number; r: number }> = [];
      thtHoles.forEach(h => {
        const xMm = h.cx / scaleMm;
        const yMm = h.cz / scaleMm;
        if (!pointInPolygon(xMm, yMm, outerMm)) return;
        if (cutoutHolesMm.some(hole => pointInPolygon(xMm, yMm, hole))) return;

        const sx = h.cx;
        const sy = -h.cz;
        const halfSpanX = h.kind === 'slot' ? Math.max(h.radius, (h.slotLen || h.radius * 2) / 2) : h.radius;
        const overlapsPrior = addedToShape.some(
          p => Math.hypot(p.sx - sx, p.sy - sy) < p.r + halfSpanX + 0.005
        );
        if (overlapsPrior) return;
        addedToShape.push({ sx, sy, r: halfSpanX });
        shape.holes.push(buildHolePath2D({ kind: h.kind, radius: h.radius, slotLen: h.slotLen }, sx, sy));
      });

      const extGeo = new THREE.ExtrudeGeometry(shape, {
        depth: boardH,
        bevelEnabled: false,
        curveSegments: 48,
      });
      extGeo.rotateX(-Math.PI / 2);
      extGeo.translate(0, -boardH / 2, 0);
      const pcbMesh = new THREE.Mesh(extGeo, [pcbMat, fr4EdgeMat]);
      pcbMesh.receiveShadow = true;
      pcbMesh.castShadow = true;
      boardContent.add(pcbMesh);
    });

    // 6. Solid Opaque Board-Colored Copper Zone Pour Islands (with clearance cutouts around traces/pads, no translucent filter overlay)
    const zonalClearanceMm = Math.max(
      0.15,
      project.setup.zonalClearanceMm ?? project.setup.clearanceMm ?? 0.35
    );
    const zonePourDepth = Math.max(0.0009, padDepth * 0.52);
    (project.zones || []).forEach(z => {
      if (z.isCutout) return;
      if (z.layer !== 'top' && z.layer !== 'bottom') return;
      const isBot = z.layer === 'bottom';
      const boundary = getZoneBoundaryPoints(z);
      const obstacles = buildProjectObstaclesForZone(z, project, cutoutHolesMm);
      const islands = rebuild_plane(
        {
          vertices: boundary,
          netName: z.netName,
          clearance: zonalClearanceMm,
          layer: z.layer,
          boardOuterContours: effectiveOuterContoursMm,
        },
        obstacles
      );
      islands.forEach(island => {
        if (!island.outer || island.outer.length < 3) return;
        const outerPoly = toShapePoly(island.outer, true);
        if (Math.abs(signedArea(outerPoly)) < 1e-6) return;
        const shape = new THREE.Shape();
        outerPoly.forEach((pt, idx) => {
          if (idx === 0) shape.moveTo(pt.x, pt.y);
          else shape.lineTo(pt.x, pt.y);
        });
        shape.closePath();

        (island.holes || []).forEach(hole => {
          if (!hole || hole.length < 3) return;
          const holePoly = toShapePoly(hole, false);
          if (Math.abs(signedArea(holePoly)) < 1e-6) return;
          const holePath = new THREE.Path();
          holePoly.forEach((pt, idx) => {
            if (idx === 0) holePath.moveTo(pt.x, pt.y);
            else holePath.lineTo(pt.x, pt.y);
          });
          holePath.closePath();
          shape.holes.push(holePath);
        });

        try {
          const zGeo = new THREE.ExtrudeGeometry(shape, {
            depth: zonePourDepth,
            bevelEnabled: false,
            curveSegments: 16,
          });
          zGeo.rotateX(-Math.PI / 2);
          zGeo.translate(0, isBot ? botSurfaceY - zonePourDepth : topSurfaceY, 0);
          const zMesh = new THREE.Mesh(zGeo, zoneBoardColorMat);
          zMesh.receiveShadow = true;
          boardContent.add(zMesh);
        } catch {
          // Skip degenerate island polygon safely
        }
      });
    });

    // 7. Ultra-Thin Continuous Round-Capped Traces (covered in soldermask resist unless exposed === true)
    const traceH = Math.max(0.0012, padDepth * 0.72);
    project.traces.forEach(tr => {
      if (tr.layer !== 'top' && tr.layer !== 'bottom') return;
      const isBot = tr.layer === 'bottom';
      const isExposed = Boolean(tr.exposed);
      const tw = Math.max(0.018, tr.widthMm * scaleMm);
      const mat = isExposed ? goldPadMat : isBot ? copperBotMat : copperTopMat;
      const yPos = isExposed
        ? isBot
          ? botSurfaceY - resistOffset - traceH * 0.65
          : topSurfaceY + resistOffset + traceH * 0.65
        : isBot
        ? botSurfaceY - zonePourDepth - traceH * 0.35
        : topSurfaceY + zonePourDepth + traceH * 0.35;

      // Cylindrical joints at every trace vertex for seamless round corners & pad terminations
      const capGeo = new THREE.CylinderGeometry(tw / 2, tw / 2, traceH, 12);
      tr.points.forEach(pt => {
        const cap = new THREE.Mesh(capGeo, mat);
        cap.position.set(pt.x * scaleMm, yPos, pt.y * scaleMm);
        boardContent.add(cap);
      });

      for (let i = 0; i < tr.points.length - 1; i++) {
        const p1 = tr.points[i];
        const p2 = tr.points[i + 1];
        const x1 = p1.x * scaleMm;
        const z1 = p1.y * scaleMm;
        const x2 = p2.x * scaleMm;
        const z2 = p2.y * scaleMm;
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.003) continue;

        const seg = new THREE.Mesh(new THREE.BoxGeometry(len, traceH, tw), mat);
        seg.position.set((x1 + x2) / 2, yPos, (z1 + z2) / 2);
        seg.rotation.y = -Math.atan2(dz, dx);
        boardContent.add(seg);
      }
    });

    // 8. Vias (ENIG gold annular ring protruding above resist + dark drilled barrel)
    project.vias.forEach(v => {
      const vx = v.x * scaleMm;
      const vz = v.y * scaleMm;
      const outerR = Math.max(0.028, (v.outerMm * scaleMm) / 2);
      const drillR = Math.max(0.014, (v.drillMm * scaleMm) / 2);

      const viaBarrel = new THREE.Mesh(
        new THREE.CylinderGeometry(outerR, outerR, boardH + padDepth * 2.2, 16),
        goldPadMat
      );
      viaBarrel.position.set(vx, 0, vz);
      boardContent.add(viaBarrel);

      const viaHole = new THREE.Mesh(
        new THREE.CylinderGeometry(drillR, drillR, boardH + 0.022, 12),
        drillMat
      );
      viaHole.position.set(vx, 0, vz);
      boardContent.add(viaHole);
    });

    // 9. Custom Standalone Pads (exposed gold above resist + true open THT round/slot barrels)
    project.customPads.forEach(cp => {
      const pw = Math.max(0.05, cp.width * scaleMm);
      const ph = Math.max(0.05, cp.height * scaleMm);
      const px = cp.x * scaleMm;
      const pz = cp.y * scaleMm;
      const isThtPad = cp.mountType === 'tht';
      const hasHole = isThtPad || (cp.drillRadiusMm ?? 0) > 0;
      const isBot = cp.layer === 'bottom' && !isThtPad;
      const yPad = isBot ? botSurfaceY - padDepth : topSurfaceY;

      const drillR = hasHole
        ? cp.drillRadiusMm
          ? Math.max(0.014, cp.drillRadiusMm * scaleMm)
          : Math.min(pw, ph) * 0.25
        : 0;
      const slotHoleLen =
        hasHole && cp.shape === 'slot'
          ? Math.max(drillR * 2.2, pw - Math.max(0.02, ph - drillR * 2))
          : undefined;
      const holeSpec: PadHoleCutout | undefined = hasHole
        ? cp.shape === 'slot'
          ? { kind: 'slot', radius: drillR, slotLen: slotHoleLen }
          : { kind: 'round', radius: drillR }
        : undefined;

      if (cp.shape === 'round') {
        const padGeo = holeSpec
          ? createRoundedCopperPadGeometry(pw, pw, padDepth, pw * 0.495, false, holeSpec)
          : new THREE.CylinderGeometry(pw / 2, pw / 2, padDepth, 18);
        const topY = holeSpec ? yPad : isBot ? botSurfaceY - padDepth / 2 : topSurfaceY + padDepth / 2;
        const ring = new THREE.Mesh(padGeo, goldPadMat);
        ring.position.set(px, topY, pz);
        boardContent.add(ring);
        if (isThtPad) {
          const ringBot = new THREE.Mesh(padGeo, goldPadMat);
          ringBot.position.set(px, holeSpec ? botSurfaceY - padDepth : botSurfaceY - padDepth / 2, pz);
          boardContent.add(ringBot);
        }
      } else {
        const cr =
          cp.shape === 'slot' || cp.shape === 'oblong'
            ? Math.min(pw, ph) * 0.495
            : Math.min(pw, ph) * ((cp.cornerRadiusPct ?? 10) / 100);
        const geo = createRoundedCopperPadGeometry(
          pw,
          ph,
          padDepth,
          cr,
          cp.shape === 'chamfer_rect',
          holeSpec
        );
        const mesh = new THREE.Mesh(geo, goldPadMat);
        mesh.position.set(px, yPad, pz);
        boardContent.add(mesh);

        if (isThtPad) {
          const botMesh = new THREE.Mesh(geo, goldPadMat);
          botMesh.position.set(px, botSurfaceY - padDepth, pz);
          boardContent.add(botMesh);
        }
      }

      if (holeSpec) {
        if (holeSpec.kind === 'slot' && slotHoleLen) {
          const wallThick = 0.008;
          const outerR = Math.min(drillR + wallThick, ph * 0.48);
          const outerLen = slotHoleLen + wallThick * 2;
          const barrelShape = new THREE.Shape();
          const straight = Math.max(0.004, outerLen - outerR * 2);
          const halfS = straight / 2;
          barrelShape.absarc(halfS, 0, outerR, -Math.PI / 2, Math.PI / 2, false);
          barrelShape.absarc(-halfS, 0, outerR, Math.PI / 2, (Math.PI * 3) / 2, false);
          barrelShape.closePath();
          barrelShape.holes.push(buildHolePath2D(holeSpec, 0, 0));
          const barrelGeo = new THREE.ExtrudeGeometry(barrelShape, {
            depth: boardH + padDepth * 2,
            bevelEnabled: false,
            curveSegments: 12,
          });
          barrelGeo.rotateX(-Math.PI / 2);
          barrelGeo.translate(px, -(boardH + padDepth * 2) / 2, pz);
          boardContent.add(new THREE.Mesh(barrelGeo, platedBarrelMat));
        } else {
          const holeWall = new THREE.Mesh(
            new THREE.CylinderGeometry(drillR, drillR, boardH + padDepth * 2, 16, 1, true),
            platedBarrelMat
          );
          holeWall.position.set(px, 0, pz);
          boardContent.add(holeWall);
        }
      }
    });

    // 10. Placed Electronic Components rendered with Studio ThreeChipBuilder
    const libById = new Map<string, ElectronicComponent>();
    libraryComponents.forEach(c => libById.set(c.id, c));

    partGroupsRef.current = [];

    project.components.forEach(comp => {
      const matchedLib = libById.get(comp.componentId);
      const enrichedComp = {
        ...matchedLib,
        name: comp.name,
        packageType: comp.packageType,
        pins: comp.pins,
        pads: comp.pads,
        packageSpec: matchedLib?.packageSpec,
        formFactor: matchedLib?.formFactor,
        isCpuOrX64: matchedLib?.isCpuOrX64,
        manufacturer: matchedLib?.manufacturer || '',
        description: matchedLib?.description || '',
      };

      const compGroup = new THREE.Group();
      const compPartGroup = new THREE.Group();
      compPartGroup.visible = showComponentsRef.current;
      compGroup.add(compPartGroup);
      partGroupsRef.current.push(compPartGroup);

      const isBot = comp.pcbLayer === 'bottom';
      compGroup.position.set(
        comp.pcbX * scaleMm,
        isBot ? botSurfaceY : topSurfaceY,
        comp.pcbY * scaleMm
      );
      compGroup.rotation.y = -(comp.pcbRotation * Math.PI) / 180;
      if (isBot) {
        compGroup.rotation.x = Math.PI;
      }

      buildStudioMountedPackage({
        component: enrichedComp,
        targetGroup: compGroup,
        partGroup: compPartGroup,
        scaleMm,
        boardThicknessWorld: boardH,
        copperThicknessMm: copperThickMm,
        materials: {
          goldPadMat,
          drillMat,
          leadMat,
          solderMat,
          epoxySideMat,
          epoxyBottomMat,
          silkLineMat,
          silkDotMat,
        },
        registerTex,
      });

      // Crisp Silkscreen Designator & Chip Info Labels on Board (respecting toggles + font/size)
      const pads = comp.pads || [];
      const minZ = pads.length ? Math.min(...pads.map(p => p.y - p.height / 2)) * scaleMm : -0.25;
      const silkSizeRatio = resolveSilkTextSizeMm(project.setup.silkTextSize) / 1.38;
      if (project.setup.includeReferences !== false) {
        const lblTex = registerTex(createSilkscreenLabelTexture(comp.designator, silkColorHex, project.setup.silkTextFont));
        const lblMat = new THREE.MeshBasicMaterial({
          map: lblTex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
          side: THREE.DoubleSide,
        });
        const lblMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(0.46 * silkSizeRatio, 0.17 * silkSizeRatio),
          lblMat
        );
        lblMesh.rotation.x = -Math.PI / 2;
        lblMesh.position.set(
          (comp.pcbRefDx ?? 0) * scaleMm,
          0.008,
          minZ - 0.14 + (comp.pcbRefDy ?? 0) * scaleMm
        );
        compGroup.add(lblMesh);
      }

      if (project.setup.includePartValues !== false && comp.showPcbValue !== false) {
        const chipInfoTex = registerTex(createSilkscreenLabelTexture(comp.name, silkColorHex, project.setup.silkTextFont));
        const chipInfoMat = new THREE.MeshBasicMaterial({
          map: chipInfoTex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
          side: THREE.DoubleSide,
        });
        const chipInfoMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(0.56 * silkSizeRatio, 0.16 * silkSizeRatio),
          chipInfoMat
        );
        chipInfoMesh.rotation.x = -Math.PI / 2;
        chipInfoMesh.position.set((comp.pcbValDx ?? 0) * scaleMm, 0.006, (comp.pcbValDy ?? 0) * scaleMm);
        compGroup.add(chipInfoMesh);
      }

      boardContent.add(compGroup);
    });

    // 11. User PCB Silkscreen Text & Construction Graphics (clipped strictly inside the PCB board)
    const addSilkPolyline = (ptsMm: Point2D[], closed: boolean, strokeMm: number) => {
      if (ptsMm.length < 2) return;
      const thick = Math.max(0.015, strokeMm * scaleMm);
      const yPos = topSurfaceY + 0.0065;
      const stripH = 0.004;
      const count = closed ? ptsMm.length : ptsMm.length - 1;
      for (let i = 0; i < count; i++) {
        const a = ptsMm[i];
        const b = ptsMm[(i + 1) % ptsMm.length];
        const segLenMm = Math.hypot(b.x - a.x, b.y - a.y);
        if (segLenMm < 0.05) continue;
        const steps = Math.max(1, Math.ceil(segLenMm / 0.6));
        for (let s = 0; s < steps; s++) {
          const t0 = s / steps;
          const t1 = (s + 1) / steps;
          const mx = a.x + (b.x - a.x) * ((t0 + t1) * 0.5);
          const my = a.y + (b.y - a.y) * ((t0 + t1) * 0.5);
          if (!isInsideBoardMm(mx, my)) continue;
          const x1w = (a.x + (b.x - a.x) * t0) * scaleMm;
          const z1w = (a.y + (b.y - a.y) * t0) * scaleMm;
          const x2w = (a.x + (b.x - a.x) * t1) * scaleMm;
          const z2w = (a.y + (b.y - a.y) * t1) * scaleMm;
          const dx = x2w - x1w;
          const dz = z2w - z1w;
          const lenW = Math.hypot(dx, dz);
          if (lenW < 0.002) continue;
          const m = new THREE.Mesh(new THREE.BoxGeometry(lenW + thick * 0.35, stripH, thick), silkDotMat);
          m.position.set((x1w + x2w) / 2, yPos, (z1w + z2w) / 2);
          m.rotation.y = -Math.atan2(dz, dx);
          boardContent.add(m);
        }
      }
    };

    const userTextSizeScale = resolveSilkTextSizeMm(project.setup.silkTextSize) / 1.38;
    project.graphics
      .filter(g => g.scope === 'pcb' && !g.isBoardOutline)
      .forEach(g => {
        if ((g.kind === 'text' || g.kind === 'dimension') && g.text) {
          if (!isInsideBoardMm(g.x1, g.y1)) return;
          const txtTex = registerTex(
            createSilkscreenLabelTexture(g.text, silkColorHex, project.setup.silkTextFont)
          );
          const txtMat = new THREE.MeshBasicMaterial({
            map: txtTex,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          });
          const txtMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(0.7 * userTextSizeScale, 0.25 * userTextSizeScale),
            txtMat
          );
          txtMesh.rotation.x = -Math.PI / 2;
          txtMesh.position.set(g.x1 * scaleMm, topSurfaceY + 0.009, g.y1 * scaleMm);
          boardContent.add(txtMesh);
        } else if (g.kind === 'rect') {
          const w = Math.abs(g.x2 - g.x1);
          const h = Math.abs(g.y2 - g.y1);
          if (w > 0.2 && h > 0.2) {
            addSilkPolyline(
              makeRectPoly((g.x1 + g.x2) / 2, (g.y1 + g.y2) / 2, w, h, 0, g.cornerRadiusMm || 0),
              true,
              g.strokeWidthMm || 0.22
            );
          }
        } else if (g.kind === 'circle') {
          const r = Math.hypot(g.x2 - g.x1, g.y2 - g.y1);
          if (r > 0.15) {
            addSilkPolyline(makeCirclePoly(g.x1, g.y1, r, 64), true, g.strokeWidthMm || 0.22);
          }
        } else if (g.kind === 'arc') {
          addSilkPolyline(sampleArcPoints(g, 36), false, g.strokeWidthMm || 0.22);
        } else if (g.kind === 'poly' && g.points && g.points.length >= 2) {
          addSilkPolyline(g.points, false, g.strokeWidthMm || 0.22);
        } else if (g.kind === 'line') {
          addSilkPolyline(
            [{ x: g.x1, y: g.y1 }, { x: g.x2, y: g.y2 }],
            false,
            g.strokeWidthMm || 0.22
          );
        }
      });

    boardGroup.rotation.x = 0.34;
    boardGroup.rotation.y = -0.42;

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

    const tick = () => {
      if (isDisposed) return;
      renderBusy = true;
      if (isRotatingRef.current && controlsRef.current && !controlsRef.current.isMouseDown) {
        controlsRef.current.boardGroup.rotation.y += 0.0055;
      }
      renderer.render(scene, camera);
      const done = () => {
        renderBusy = false;
        if (isDisposed) return;
        if (renderDirty) {
          renderDirty = false;
          requestRender();
        } else if (isRotatingRef.current && controlsRef.current && !controlsRef.current.isMouseDown) {
          if (isSoftwareGl) tick();
          else animId = requestAnimationFrame(tick);
        }
      };
      if (isSoftwareGl) afterDraw(done);
      else done();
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
        const done = () => {
          renderBusy = false;
          if (isDisposed) return;
          if (renderDirty) {
            renderDirty = false;
            requestRender();
          } else if (isRotatingRef.current && controlsRef.current && !controlsRef.current.isMouseDown) {
            if (isSoftwareGl) tick();
            else animId = requestAnimationFrame(tick);
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    controlsRef.current = {
      camera,
      boardGroup,
      isMouseDown: false,
      prevMouse: { x: 0, y: 0 },
      requestRender,
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || !controlsRef.current) return;
      controlsRef.current.isMouseDown = true;
      controlsRef.current.prevMouse = { x: e.clientX, y: e.clientY };
    };
    const onMouseMove = (e: MouseEvent) => {
      const ctrl = controlsRef.current;
      if (!ctrl || !ctrl.isMouseDown) return;
      const dx = e.clientX - ctrl.prevMouse.x;
      const dy = e.clientY - ctrl.prevMouse.y;
      if (e.shiftKey) {
        const panScale = 0.012 / Math.max(0.4, ctrl.camera.zoom);
        ctrl.boardGroup.position.x += dx * panScale;
        ctrl.boardGroup.position.y -= dy * panScale;
      } else {
        ctrl.boardGroup.rotation.y += dx * 0.011;
        ctrl.boardGroup.rotation.x += dy * 0.011;
      }
      ctrl.prevMouse = { x: e.clientX, y: e.clientY };
      requestRender();
    };
    const onMouseUp = () => {
      if (controlsRef.current) controlsRef.current.isMouseDown = false;
      if (isRotatingRef.current) requestRender();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!controlsRef.current) return;
      if (e.shiftKey) {
        const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX;
        controlsRef.current.boardGroup.rotation.y += delta * 0.0025;
        controlsRef.current.boardGroup.rotation.x += (e.deltaX || 0) * 0.0015;
        requestRender();
        return;
      }
      const cam = controlsRef.current.camera;
      cam.zoom = Math.max(0.35, Math.min(10.0, cam.zoom * (e.deltaY < 0 ? 1.12 : 0.88)));
      cam.updateProjectionMatrix();
      setZoom(Number(cam.zoom.toFixed(2)));
      requestRender();
    };

    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    container.addEventListener('wheel', onWheel, { passive: false });

    requestRender();

    const onResize = () => {
      if (!mountRef.current) return;
      const w = mountRef.current.clientWidth || 720;
      const h = mountRef.current.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(animId);
      clearTimeout(animId);
      container.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      container.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);

      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      scene.traverse(obj => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && !geos.has(mesh.geometry)) {
          geos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const m = mesh.material;
        if (Array.isArray(m)) {
          m.forEach(item => {
            if (!mats.has(item)) {
              mats.add(item);
              item.dispose();
            }
          });
        } else if (m && !mats.has(m)) {
          mats.add(m);
          m.dispose();
        }
      });
      texturesToDispose.forEach(tex => tex.dispose());
      pmremTarget.dispose();
      pmremGenerator.dispose();
      partGroupsRef.current = [];
      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, [project, libraryComponents]);

  useEffect(() => {
    partGroupsRef.current.forEach(pg => {
      pg.visible = showComponents;
    });
    controlsRef.current?.requestRender?.();
  }, [showComponents]);

  useEffect(() => {
    if (!externalZoomTrigger || externalZoomTrigger.seq === 0 || !controlsRef.current) return;
    const cam = controlsRef.current.camera;
    if (externalZoomTrigger.mode === 'fit') {
      cam.zoom = 1;
      controlsRef.current.boardGroup.rotation.set(0.34, -0.42, flippedBottom ? Math.PI : 0);
      controlsRef.current.boardGroup.position.set(0, 0, 0);
    } else {
      cam.zoom = Math.max(0.35, Math.min(10.0, cam.zoom * (externalZoomTrigger.mode === 'in' ? 1.2 : 0.82)));
    }
    cam.updateProjectionMatrix();
    setZoom(Number(cam.zoom.toFixed(2)));
    controlsRef.current.requestRender?.();
  }, [externalZoomTrigger, flippedBottom]);

  const handleZoom = (mode: 'in' | 'out' | 'reset') => {
    if (!controlsRef.current) return;
    const cam = controlsRef.current.camera;
    if (mode === 'reset') {
      cam.zoom = 1;
      controlsRef.current.boardGroup.rotation.set(0.34, -0.42, flippedBottom ? Math.PI : 0);
      controlsRef.current.boardGroup.position.set(0, 0, 0);
    } else {
      cam.zoom = Math.max(0.35, Math.min(10.0, cam.zoom * (mode === 'in' ? 1.2 : 0.82)));
    }
    cam.updateProjectionMatrix();
    setZoom(Number(cam.zoom.toFixed(2)));
    controlsRef.current.requestRender?.();
  };

  const handleFlip = () => {
    setFlippedBottom(prev => {
      const next = !prev;
      if (controlsRef.current) {
        controlsRef.current.boardGroup.rotation.z = next ? Math.PI : 0;
        controlsRef.current.requestRender?.();
      }
      return next;
    });
  };

  return (
    <div className="relative w-full h-full bg-[#eef2f7] overflow-hidden cursor-grab active:cursor-grabbing">
      <div ref={mountRef} className="w-full h-full" />

      <div className="absolute top-3 left-3 bg-slate-900/85 text-white px-3 py-1.5 rounded-lg text-[11px] font-mono pointer-events-none shadow">
        3D Studio View • {(project.graphics || []).some(g => g.scope === 'pcb' && g.isBoardOutline) ? 'Custom Outline' : `${project.setup.boardWidthMm}×${project.setup.boardHeightMm}mm`} • {project.setup.boardThickness} • {project.components.length} Parts • {project.traces.length} Traces
      </div>

      <div className="absolute bottom-3 right-3 flex items-center gap-1 bg-slate-900/90 p-1.5 rounded-lg text-white text-xs shadow-lg">
        <button
          type="button"
          onClick={() => setIsRotating(prev => !prev)}
          title={isRotating ? 'Pause rotation' : 'Auto rotate'}
          className="p-1.5 hover:bg-white/20 rounded cursor-pointer"
        >
          {isRotating ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={handleFlip}
          title="Flip Board Top / Bottom"
          className={`p-1.5 rounded cursor-pointer ${flippedBottom ? 'bg-sky-600' : 'hover:bg-white/20'}`}
        >
          <FlipVertical2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setShowComponents(prev => !prev)}
          title={showComponents ? 'Hide 3D Parts' : 'Show 3D Parts'}
          className="p-1.5 hover:bg-white/20 rounded cursor-pointer"
        >
          {showComponents ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
        </button>
        <button
          type="button"
          onClick={() => handleZoom('in')}
          title="Zoom In"
          className="p-1.5 hover:bg-white/20 rounded cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleZoom('reset')}
          title="Fit Position"
          className="p-1.5 hover:bg-white/20 rounded cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleZoom('out')}
          title="Zoom Out"
          className="p-1.5 hover:bg-white/20 rounded cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="px-1.5 text-[10px] font-mono text-slate-300">{Math.round(zoom * 100)}%</span>
      </div>
    </div>
  );
};
