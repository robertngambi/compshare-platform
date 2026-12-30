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
import {
  computePadStitchOffsets,
  rotateOffset,
  resolveSilkFontCss,
  resolveSilkTextSizeMm,
} from '../../utils/pcbProjectStorage';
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
  const [flexBend, setFlexBend] = useState(0); // -100 (left down) .. 0 (flat) .. +100 (left up)

  const controlsRef = useRef<{
    camera: THREE.PerspectiveCamera;
    boardGroup: THREE.Group;
    isMouseDown: boolean;
    prevMouse: { x: number; y: number };
    requestRender?: () => void;
    applyFlexBend?: (val: number) => void;
  } | null>(null);
  const flexBendRef = useRef(flexBend);
  flexBendRef.current = flexBend;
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
    const isSingleLayer = project.setup.boardMode === 'single_layer';
    const isFlexible = project.setup.boardMode === 'flexible';
    const isResistBoardColor = project.setup.boardColorMode !== 'default_yellow';
    const thicknessMm = Math.max(0.05, parseFloat(project.setup.boardThickness) || (isFlexible ? 0.11 : 1.6));
    const boardH = Math.max(isFlexible ? 0.012 : 0.08, thicknessMm * scaleMm);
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
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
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

    // 4. Shared Studio PBR Material Library (Soldermask, Board Core, Single-Layer Bare Substrate, & Flexible Transparency)
    const rawPcbHex = (project.setup.pcbColor || '#4ea84f').trim();
    const effectivePcbHex = rawPcbHex.toLowerCase() === '#155e2c' ? '#1e5226' : rawPcbHex;
    const pcbColorObj = new THREE.Color(effectivePcbHex);
    const fr4DefaultYellow = new THREE.Color(0xd6b65e);
    const flexClearTint = new THREE.Color(0xe6ecf2);
    const coreColor = isFlexible
      ? flexClearTint
      : isResistBoardColor
      ? pcbColorObj
      : fr4DefaultYellow;

    const pcbMat = new THREE.MeshStandardMaterial({
      color: coreColor,
      roughness: isFlexible ? 0.26 : 0.42,
      metalness: isFlexible ? 0.04 : 0.12,
      transparent: isFlexible,
      opacity: isFlexible ? 0.2 : 1,
      depthWrite: !isFlexible,
    });
    const bareTopSubstrateMat = new THREE.MeshStandardMaterial({
      color: isFlexible ? flexClearTint : fr4DefaultYellow,
      roughness: isFlexible ? 0.26 : 0.56,
      metalness: 0.06,
      transparent: isFlexible,
      opacity: isFlexible ? 0.18 : 1,
      depthWrite: !isFlexible,
    });
    const fr4EdgeMat = new THREE.MeshStandardMaterial({
      color: isFlexible
        ? new THREE.Color(0xdbe3ec)
        : isResistBoardColor
        ? fr4DefaultYellow.clone().multiplyScalar(0.92)
        : fr4DefaultYellow.clone().multiplyScalar(0.92),
      roughness: isFlexible ? 0.3 : 0.62,
      metalness: 0.06,
      transparent: isFlexible,
      opacity: isFlexible ? 0.22 : 1,
      depthWrite: !isFlexible,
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

    // Traces covered by soldermask resist: subtle embossed relief in board/resist color
    const traceCoverBase = isResistBoardColor ? pcbColorObj : fr4DefaultYellow;
    const resistTraceTopColor = traceCoverBase.clone().offsetHSL(0, 0.02, 0.048);
    const resistTraceBotColor = traceCoverBase.clone().offsetHSL(0, 0.015, 0.042);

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
    const zonePourColor = traceCoverBase.clone().offsetHSL(0, 0.02, 0.032);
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
        const rot = rotateOffset(pad.x, comp.pcbLayer === 'bottom' ? -pad.y : pad.y, comp.pcbRotation);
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

    // Punch real see-through drill holes for vias as well
    project.vias.forEach(v => {
      const drillR = Math.max(0.014, (v.drillMm * scaleMm) / 2);
      thtHoles.push({
        cx: v.x * scaleMm,
        cz: v.y * scaleMm,
        kind: 'round',
        radius: drillR,
      });
    });

    // Collect pad centers for exposed (resist-free) trace-entry rendering
    const exposedPadAnchorsMm: Array<{ x: number; y: number; r: number }> = [];
    project.components.forEach(comp => {
      (comp.pads || []).forEach(pad => {
        const rot = rotateOffset(pad.x, comp.pcbLayer === 'bottom' ? -pad.y : pad.y, comp.pcbRotation);
        exposedPadAnchorsMm.push({
          x: comp.pcbX + rot.x,
          y: comp.pcbY + rot.y,
          r: Math.max(0.35, Math.max(pad.width, pad.height) * 0.5 + 0.28),
        });
      });
    });
    project.customPads.forEach(cp => {
      exposedPadAnchorsMm.push({
        x: cp.x,
        y: cp.y,
        r: Math.max(0.35, Math.max(cp.width, cp.height) * 0.5 + 0.28),
      });
    });
    const isNearPadMm = (pt: Point2D) =>
      exposedPadAnchorsMm.some(a => Math.hypot(pt.x - a.x, pt.y - a.y) <= a.r);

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

      const useSubdividedFlex =
        isFlexible &&
        outlineAnalysis.outerContours.length === 0 &&
        addedToShape.length === 0 &&
        cutoutHolesMm.length === 0;
      if (useSubdividedFlex) {
        const flexBox = new THREE.BoxGeometry(boardW, boardH, boardD, 40, 1, 12);
        flexBox.translate(boardCenterX, 0, boardCenterZ);
        const flexMats = isSingleLayer
          ? [fr4EdgeMat, fr4EdgeMat, bareTopSubstrateMat, pcbMat, fr4EdgeMat, fr4EdgeMat]
          : [fr4EdgeMat, fr4EdgeMat, pcbMat, pcbMat, fr4EdgeMat, fr4EdgeMat];
        const pcbMesh = new THREE.Mesh(flexBox, flexMats);
        pcbMesh.userData.isFlexBoard = true;
        pcbMesh.receiveShadow = true;
        boardContent.add(pcbMesh);
      } else {
        const extGeo = new THREE.ExtrudeGeometry(shape, {
          depth: boardH,
          bevelEnabled: false,
          curveSegments: 48,
        });
        extGeo.rotateX(-Math.PI / 2);
        extGeo.translate(0, -boardH / 2, 0);
        const pcbMesh = new THREE.Mesh(
          extGeo,
          isSingleLayer ? [bareTopSubstrateMat, fr4EdgeMat] : [pcbMat, fr4EdgeMat]
        );
        pcbMesh.userData.isFlexBoard = isFlexible;
        pcbMesh.receiveShadow = true;
        pcbMesh.castShadow = !isFlexible;
        boardContent.add(pcbMesh);

        // In single-layer mode, add a thin soldermask film on the bottom layer only (using resist color)
        if (isSingleLayer) {
          const botResistMat = new THREE.MeshStandardMaterial({
            color: pcbColorObj,
            roughness: 0.4,
            metalness: 0.14,
          });
          const botFilmGeo = new THREE.ExtrudeGeometry(shape, {
            depth: Math.max(0.004, boardH * 0.14),
            bevelEnabled: false,
            curveSegments: 32,
          });
          botFilmGeo.rotateX(-Math.PI / 2);
          const botFilmH = Math.max(0.004, boardH * 0.14);
          botFilmGeo.translate(0, -boardH / 2 - botFilmH * 0.15, 0);
          const botFilmMesh = new THREE.Mesh(botFilmGeo, botResistMat);
          botFilmMesh.receiveShadow = true;
          boardContent.add(botFilmMesh);
        }
      }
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

    // 7. Ultra-Thin Continuous Round-Capped Traces (+ Single-Layer Bare Jump Wires + Teardrops)
    const traceH = Math.max(0.0012, padDepth * 0.72);
    const bareJumperMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      metalness: 0.94,
      roughness: 0.16,
    });
    project.traces.forEach(tr => {
      if (tr.layer !== 'top' && tr.layer !== 'bottom') return;
      const isJumper = Boolean(tr.isJumperWire || (isSingleLayer && tr.layer === 'top'));
      const isBot = tr.layer === 'bottom';
      const isExposed = Boolean(tr.exposed);
      const tw = Math.max(0.018, tr.widthMm * scaleMm);

      if (isJumper && tr.points.length >= 2) {
        // Render bare tinned wire jumper raised above top substrate + dashed silkscreen line + J# label
        const pA = tr.points[0];
        const pB = tr.points[tr.points.length - 1];
        const ax = pA.x * scaleMm;
        const az = pA.y * scaleMm;
        const bx = pB.x * scaleMm;
        const bz = pB.y * scaleMm;
        const wireR = Math.max(0.018, Math.min(0.042, tw * 0.52));
        const archH = topSurfaceY + 0.16;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(ax, topSurfaceY, az),
          new THREE.Vector3(ax, archH * 0.92, az),
          new THREE.Vector3((ax + bx) / 2, archH, (az + bz) / 2),
          new THREE.Vector3(bx, archH * 0.92, bz),
          new THREE.Vector3(bx, topSurfaceY, bz),
        ]);
        const wireGeo = new THREE.TubeGeometry(curve, 20, wireR, 8, false);
        boardContent.add(new THREE.Mesh(wireGeo, bareJumperMat));

        const silkLineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(ax, topSurfaceY + 0.008, az),
          new THREE.Vector3(bx, topSurfaceY + 0.008, bz),
        ]);
        boardContent.add(new THREE.Line(silkLineGeo, silkLineMat));

        const jTex = registerTex(createSilkscreenLabelTexture(tr.jumperRef || 'J1', silkColorHex, project.setup.silkTextFont));
        const jMat = new THREE.MeshBasicMaterial({ map: jTex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
        const jMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), jMat);
        jMesh.rotation.x = -Math.PI / 2;
        jMesh.position.set((ax + bx) / 2, topSurfaceY + 0.012, (az + bz) / 2 - 0.14);
        boardContent.add(jMesh);
        return;
      }

      const mat = isExposed ? goldPadMat : isBot ? copperBotMat : copperTopMat;
      const yPos = isExposed
        ? isBot
          ? botSurfaceY - resistOffset - traceH * 0.65
          : topSurfaceY + resistOffset + traceH * 0.65
        : isBot
        ? botSurfaceY - zonePourDepth - traceH * 0.35
        : topSurfaceY + zonePourDepth + traceH * 0.35;

      // Cylindrical joints at every trace vertex — use exposed gold on pad anchors so resist never covers pads
      const capGeo = new THREE.CylinderGeometry(tw / 2, tw / 2, traceH, 12);
      const exposedCapY = isBot
        ? botSurfaceY - resistOffset - traceH * 0.68
        : topSurfaceY + resistOffset + traceH * 0.68;
      tr.points.forEach((pt, idx) => {
        const atPad = (idx === 0 || idx === tr.points.length - 1) && isNearPadMm(pt);
        const cap = new THREE.Mesh(capGeo, atPad || isExposed ? goldPadMat : mat);
        cap.position.set(pt.x * scaleMm, atPad || isExposed ? exposedCapY : yPos, pt.y * scaleMm);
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

        // Apply Teardrops flare cone at trace endpoints when enabled (exposed gold where entering a pad)
        const endpointExposed =
          (i === 0 && isNearPadMm(p1)) || (i === tr.points.length - 2 && isNearPadMm(p2));
        if (project.setup.applyTeardrops && (i === 0 || i === tr.points.length - 2)) {
          const tdLen = Math.min(len * 0.45, Math.max(0.06, tw * 1.9));
          const tdGeo = new THREE.ConeGeometry(Math.max(tw * 0.92, 0.038), tdLen, 4);
          tdGeo.rotateZ(i === 0 ? -Math.PI / 2 : Math.PI / 2);
          const td = new THREE.Mesh(tdGeo, endpointExposed || isExposed ? goldPadMat : mat);
          const ux = dx / len;
          const uz = dz / len;
          const px = i === 0 ? x1 + ux * (tdLen * 0.45) : x2 - ux * (tdLen * 0.45);
          const pz = i === 0 ? z1 + uz * (tdLen * 0.45) : z2 - uz * (tdLen * 0.45);
          td.position.set(px, endpointExposed || isExposed ? exposedCapY : yPos, pz);
          td.rotation.y = -Math.atan2(dz, dx);
          td.scale.set(1, traceH / Math.max(tw, 0.03), 1);
          boardContent.add(td);
        }

        // Exposed (resist-free) copper shoulder raised strictly above resist layer where a trace enters a pad
        const neckH = Math.max(traceH * 1.06, padDepth * 1.05);
        const neckY = isBot
          ? botSurfaceY - zonePourDepth - traceH * 0.4 - 0.0012
          : topSurfaceY + zonePourDepth + traceH * 0.4 + 0.0012;
        if (!isExposed && i === 0 && isNearPadMm(p1)) {
          const eLen = Math.min(len, Math.max(0.055, 0.65 * scaleMm));
          const eSeg = new THREE.Mesh(new THREE.BoxGeometry(eLen, neckH, tw * 1.05), goldPadMat);
          const ux = dx / len;
          const uz = dz / len;
          eSeg.position.set(x1 + ux * (eLen * 0.5), neckY, z1 + uz * (eLen * 0.5));
          eSeg.rotation.y = -Math.atan2(dz, dx);
          boardContent.add(eSeg);
        }
        if (!isExposed && i === tr.points.length - 2 && isNearPadMm(p2)) {
          const eLen = Math.min(len, Math.max(0.055, 0.65 * scaleMm));
          const eSeg = new THREE.Mesh(new THREE.BoxGeometry(eLen, neckH, tw * 1.05), goldPadMat);
          const ux = dx / len;
          const uz = dz / len;
          eSeg.position.set(x2 - ux * (eLen * 0.5), neckY, z2 - uz * (eLen * 0.5));
          eSeg.rotation.y = -Math.atan2(dz, dx);
          boardContent.add(eSeg);
        }
      }
    });

    // 8. Vias (hollow ENIG gold annular rings on top & bottom + true open-ended plated through-hole barrel)
    project.vias.forEach(v => {
      const vx = v.x * scaleMm;
      const vz = v.y * scaleMm;
      const outerR = Math.max(0.028, (v.outerMm * scaleMm) / 2);
      const drillR = Math.max(0.014, (v.drillMm * scaleMm) / 2);

      const ringGeo = new THREE.RingGeometry(drillR, outerR, 18);
      ringGeo.rotateX(-Math.PI / 2);
      const topRing = new THREE.Mesh(ringGeo, goldPadMat);
      topRing.position.set(vx, topSurfaceY + padDepth + 0.0005, vz);
      boardContent.add(topRing);
      const botRing = new THREE.Mesh(ringGeo, goldPadMat);
      botRing.position.set(vx, botSurfaceY - padDepth - 0.0005, vz);
      boardContent.add(botRing);

      const openBarrel = new THREE.Mesh(
        new THREE.CylinderGeometry(drillR, drillR, boardH + padDepth * 2.2, 16, 1, true),
        platedBarrelMat
      );
      openBarrel.position.set(vx, 0, vz);
      boardContent.add(openBarrel);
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
          : new THREE.CylinderGeometry(pw / 2, pw / 2, padDepth, 32);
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
          holeSpec,
          cp.shape === 'chamfer_rect'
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
        const darkFlexMat = new THREE.MeshStandardMaterial({
          color: 0x070b14,
          roughness: 0.9,
          metalness: 0.05,
          side: THREE.DoubleSide,
        });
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
            curveSegments: 20,
          });
          barrelGeo.rotateX(-Math.PI / 2);
          barrelGeo.translate(px, -(boardH + padDepth * 2) / 2, pz);
          boardContent.add(new THREE.Mesh(barrelGeo, platedBarrelMat));

          // Dark flex milled inner bevel sleeve so slot holes stand out sharply on any board
          const flexOuterR = Math.max(0.008, drillR * 0.99);
          const flexInnerR = Math.max(0.004, drillR * 0.80);
          const flexShape = new THREE.Shape();
          const flexStraight = Math.max(0.004, slotHoleLen - flexOuterR * 2);
          const fhs = flexStraight / 2;
          flexShape.absarc(fhs, 0, flexOuterR, -Math.PI / 2, Math.PI / 2, false);
          flexShape.absarc(-fhs, 0, flexOuterR, Math.PI / 2, (Math.PI * 3) / 2, false);
          flexShape.closePath();
          const fHole = new THREE.Path();
          fHole.absarc(fhs, 0, flexInnerR, -Math.PI / 2, Math.PI / 2, false);
          fHole.absarc(-fhs, 0, flexInnerR, Math.PI / 2, (Math.PI * 3) / 2, false);
          fHole.closePath();
          flexShape.holes.push(fHole);
          const flexRimGeo = new THREE.ExtrudeGeometry(flexShape, {
            depth: boardH + padDepth * 2.15,
            bevelEnabled: false,
            curveSegments: 20,
          });
          flexRimGeo.rotateX(-Math.PI / 2);
          flexRimGeo.translate(px, -(boardH + padDepth * 2.15) / 2, pz);
          boardContent.add(new THREE.Mesh(flexRimGeo, darkFlexMat));
        } else {
          const holeWall = new THREE.Mesh(
            new THREE.CylinderGeometry(drillR, drillR, boardH + padDepth * 2, 24, 1, true),
            platedBarrelMat
          );
          holeWall.position.set(px, 0, pz);
          boardContent.add(holeWall);
        }
      }

      // 3D stitching vias at midpoint ring between inner drill edge and outer copper edge (round & slot THT pads)
      if (isThtPad && cp.addStitches && (cp.shape === 'round' || cp.shape === 'slot')) {
        const defaultCount = cp.shape === 'slot' ? 8 : 6;
        const count = Math.max(1, Math.min(64, cp.stitchCount || defaultCount));
        const drillMm = cp.drillRadiusMm ?? Math.min(cp.width, cp.height) * 0.25;
        const offsetsMm = computePadStitchOffsets({
          shape: cp.shape,
          widthMm: cp.width,
          heightMm: cp.height,
          drillRadiusMm: drillMm,
          stitchCount: count,
        });
        const outerEdgeMm = Math.min(cp.width, cp.height) / 2;
        const ringWidthMm = Math.max(0.18, outerEdgeMm - drillMm);
        const stitchOuterR = Math.max(0.011, Math.min(0.022, ringWidthMm * 0.26 * scaleMm));
        const stitchDrillR = stitchOuterR * 0.52;
        const stitchTopGeo = new THREE.RingGeometry(stitchDrillR, stitchOuterR, 12);
        stitchTopGeo.rotateX(-Math.PI / 2);
        const stitchBarrelGeo = new THREE.CylinderGeometry(stitchDrillR, stitchDrillR, boardH + padDepth * 2.4, 8, 1, true);
        offsetsMm.forEach(off => {
          const sx = px + off.x * scaleMm;
          const sz = pz + off.y * scaleMm;
          const topR = new THREE.Mesh(stitchTopGeo, platedBarrelMat);
          topR.position.set(sx, topSurfaceY + padDepth + 0.0008, sz);
          boardContent.add(topR);
          const botR = new THREE.Mesh(stitchTopGeo, platedBarrelMat);
          botR.position.set(sx, botSurfaceY - padDepth - 0.0008, sz);
          boardContent.add(botR);
          const holeMesh = new THREE.Mesh(stitchBarrelGeo, platedBarrelMat);
          holeMesh.position.set(sx, 0, sz);
          boardContent.add(holeMesh);
        });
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

    // Flexible PCB bending simulation (stiffness scaled by boardThickness: 0.07mm most flexible, 0.40mm stiff)
    const origPositions = new WeakMap<THREE.BufferGeometry, Float32Array>();
    const origObjY = new WeakMap<THREE.Object3D, number>();
    const origObjRotZ = new WeakMap<THREE.Object3D, number>();
    const maxBendMm =
      thicknessMm <= 0.08
        ? 22
        : thicknessMm <= 0.13
        ? 14
        : thicknessMm <= 0.25
        ? 8.5
        : 4.0;
    const maxBendWorld = maxBendMm * scaleMm;
    const halfW = Math.max(0.5, boardW * 0.5);

    const bendOffsetY = (localX: number, bendNorm: number): number => {
      // Negative bendNorm (slider left) bends left side DOWN; positive (right) bends left side UP
      if (localX >= boardCenterX) return 0;
      const t = Math.max(0, Math.min(1, (boardCenterX - localX) / halfW));
      return bendNorm * maxBendWorld * t * t;
    };
    const bendSlopeAngle = (localX: number, bendNorm: number): number => {
      if (localX >= boardCenterX) return 0;
      const t = Math.max(0, Math.min(1, (boardCenterX - localX) / halfW));
      const dydx = (-2 * bendNorm * maxBendWorld * t) / halfW;
      return Math.atan(dydx);
    };

    const applyFlexBend = (sliderVal: number) => {
      if (!isFlexible) return;
      const bendNorm = Math.max(-1, Math.min(1, sliderVal / 100));
      boardContent.children.forEach(child => {
        if (child instanceof THREE.Mesh && child.userData.isFlexBoard) {
          const geo = child.geometry as THREE.BufferGeometry;
          const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
          if (!pos) return;
          let base = origPositions.get(geo);
          if (!base) {
            base = new Float32Array(pos.array as Float32Array);
            origPositions.set(geo, base);
          }
          for (let i = 0; i < pos.count; i++) {
            const bx = base[i * 3];
            const by = base[i * 3 + 1];
            pos.setY(i, by + bendOffsetY(bx, bendNorm));
          }
          pos.needsUpdate = true;
          geo.computeVertexNormals();
        } else {
          if (!origObjY.has(child)) origObjY.set(child, child.position.y);
          if (!origObjRotZ.has(child)) origObjRotZ.set(child, child.rotation.z);
          const baseY = origObjY.get(child)!;
          const baseRZ = origObjRotZ.get(child)!;
          child.position.y = baseY + bendOffsetY(child.position.x, bendNorm);
          child.rotation.z = baseRZ + bendSlopeAngle(child.position.x, bendNorm);
        }
      });
      if (!isSoftwareGl) renderer.shadowMap.needsUpdate = true;
      requestRender();
    };

    if (isFlexible && flexBendRef.current !== 0) {
      applyFlexBend(flexBendRef.current);
    }

    controlsRef.current = {
      camera,
      boardGroup,
      isMouseDown: false,
      prevMouse: { x: 0, y: 0 },
      requestRender,
      applyFlexBend,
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
        const panScale = (maxSpan * 0.0022) / Math.max(0.35, ctrl.camera.zoom);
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
        3D Studio View • {(project.graphics || []).some(g => g.scope === 'pcb' && g.isBoardOutline) ? 'Custom Outline' : `${project.setup.boardWidthMm}×${project.setup.boardHeightMm}mm`} • {project.setup.boardThickness} • {project.setup.boardMode === 'flexible' ? 'Flexible' : project.setup.boardMode === 'single_layer' ? 'Single Layer' : 'Normal'} • {project.components.length} Parts • {project.traces.length} Traces
      </div>

      {/* Top-Right Flexibility Meter Slider (Visible ONLY in Flexible PCB mode) */}
      {project.setup.boardMode === 'flexible' && (
        <div className="absolute top-3 right-3 w-52 bg-slate-900/90 text-white px-3 py-2 rounded-lg shadow-lg border border-slate-700">
          <div className="flex items-center justify-between text-[10px] font-semibold mb-1">
            <span className="text-sky-300">Flexibility Meter</span>
            <span className="font-mono text-slate-300">
              {flexBend === 0 ? 'Flat (0)' : flexBend < 0 ? `Down ${flexBend}` : `Up +${flexBend}`}
            </span>
          </div>
          <input
            type="range"
            min={-100}
            max={100}
            value={flexBend}
            onChange={e => {
              const v = Number(e.target.value);
              setFlexBend(v);
              controlsRef.current?.applyFlexBend?.(v);
            }}
            className="w-full h-1.5 accent-sky-400 cursor-pointer"
          />
          <div className="flex justify-between text-[9px] text-slate-400 mt-0.5 font-mono">
            <span>Left ↓</span>
            <button
              type="button"
              onClick={() => {
                setFlexBend(0);
                controlsRef.current?.applyFlexBend?.(0);
              }}
              className="hover:text-white underline cursor-pointer"
            >
              Center
            </button>
            <span>Left ↑</span>
          </div>
        </div>
      )}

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
