import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Eye, EyeOff, Maximize2, Pause, Play, ZoomIn, ZoomOut } from 'lucide-react';
import type { PadDefinition, StoredPackageDefinition } from '../../types';

interface PcbCreator3DStageProps {
  pads: PadDefinition[];
  importedPackage: StoredPackageDefinition | null;
  rotXDeg: number;
  rotYDeg: number;
  rotZDeg: number;
  offsetXMm: number;
  offsetYMm: number;
  offsetZMm: number;
  customMeshName?: string | null;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (/swiftshader|llvmpipe|software/i.test(rendererStr)) return true;
    }
    return false;
  } catch {
    return true;
  }
}

export const PcbCreator3DStage: React.FC<PcbCreator3DStageProps> = ({
  pads,
  importedPackage,
  rotXDeg,
  rotYDeg,
  rotZDeg,
  offsetXMm,
  offsetYMm,
  offsetZMm,
  customMeshName,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [show3DBody, setShow3DBody] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const bodyGroupRef = useRef<THREE.Group | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);

  // Build scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const isSw = detectSoftwareWebGL();
      renderer = new THREE.WebGLRenderer({
        antialias: !isSw,
        powerPreference: isSw ? 'low-power' : 'default',
        alpha: false,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSw ? 1 : 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
    } catch {
      setWebglError('3D preview unavailable in this browser context.');
      return;
    }

    const width = Math.max(240, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    renderer.setSize(width, height);
    renderer.setClearColor(0xd6d9de, 1);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 500);
    camera.position.set(16, 18, 18);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 120;
    controls.minDistance = 4;
    controls.target.set(0, 0.5, 0);
    controlsRef.current = controls;

    // Lights
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x475569, 0.9);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 1.3);
    key.position.set(18, 28, 20);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xcbd5e1, 0.55);
    rim.position.set(-16, 10, -14);
    scene.add(rim);

    // Subtle PCB Substrate sized to cover pads
    const padExtent = pads.length
      ? pads.reduce(
          (acc, p) => ({
            maxX: Math.max(acc.maxX, Math.abs(p.x) + p.width / 2),
            maxY: Math.max(acc.maxY, Math.abs(p.y) + p.height / 2),
          }),
          { maxX: 4, maxY: 4 }
        )
      : { maxX: 5, maxY: 4 };
    const boardW = Math.max(12, padExtent.maxX * 2 + 6);
    const boardD = Math.max(10, padExtent.maxY * 2 + 6);
    const boardH = 1.6;

    const pcbGeo = new THREE.BoxGeometry(boardW, boardH, boardD);
    const pcbMat = new THREE.MeshStandardMaterial({
      color: 0x1e5c31,
      roughness: 0.62,
      metalness: 0.06,
    });
    const pcbMesh = new THREE.Mesh(pcbGeo, pcbMat);
    pcbMesh.position.y = -boardH / 2;
    scene.add(pcbMesh);

    const grid = new THREE.GridHelper(Math.max(boardW, boardD) * 1.4, 24, 0x94a3b8, 0xb6bec9);
    grid.position.y = -boardH - 0.05;
    scene.add(grid);

    // Render pads from Stage 2
    const padMatSmd = new THREE.MeshStandardMaterial({
      color: 0xd4a43a,
      metalness: 0.85,
      roughness: 0.25,
    });
    const padMatTht = new THREE.MeshStandardMaterial({
      color: 0xe6b84c,
      metalness: 0.82,
      roughness: 0.24,
    });
    const holeMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.9,
    });

    pads.forEach(p => {
      const isTht = p.type === 'tht';
      const mat = isTht ? padMatTht : padMatSmd;
      const geo =
        p.shape === 'round'
          ? new THREE.CylinderGeometry(p.width / 2, p.width / 2, 0.08, 20)
          : new THREE.BoxGeometry(p.width, 0.08, p.height);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(p.x, 0.04, p.y);
      scene.add(mesh);

      if (isTht) {
        const holeR = Math.min(p.width, p.height) * 0.27;
        const holeGeo = new THREE.CylinderGeometry(holeR, holeR, 0.14, 16);
        const hole = new THREE.Mesh(holeGeo, holeMat);
        hole.position.set(p.x, 0.05, p.y);
        scene.add(hole);
      }
    });

    // 3D Component Body Group (rotated & offset via right panel controls)
    const bodyGroup = new THREE.Group();
    bodyGroupRef.current = bodyGroup;

    const dims = importedPackage?.dimensions;
    const bodyW = dims?.D && dims.D > 0.3 ? dims.D : Math.max(2.5, padExtent.maxX * 1.45);
    const bodyD = dims?.E && dims.E > 0.3 ? dims.E : Math.max(2.5, padExtent.maxY * 1.55);
    const bodyH = dims?.H && dims.H > 0.3 ? dims.H : 1.8;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1e2430,
      roughness: 0.42,
      metalness: 0.12,
    });
    const bodyGeo = new THREE.BoxGeometry(bodyW, bodyH, bodyD);
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.position.y = bodyH / 2 + 0.08;
    bodyGroup.add(bodyMesh);

    // Pin 1 orientation dot on top of 3D body
    const dotGeo = new THREE.CylinderGeometry(
      Math.max(0.18, Math.min(bodyW, bodyD) * 0.07),
      Math.max(0.18, Math.min(bodyW, bodyD) * 0.07),
      0.06,
      14
    );
    const dotMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });
    const dotMesh = new THREE.Mesh(dotGeo, dotMat);
    dotMesh.position.set(-bodyW / 2 + Math.min(bodyW, bodyD) * 0.16, bodyH + 0.09, -bodyD / 2 + Math.min(bodyW, bodyD) * 0.16);
    bodyGroup.add(dotMesh);

    // Decorative metallic leads connecting body sides to Stage 2 pads
    const leadMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.9,
      roughness: 0.22,
    });
    pads
      .filter(p => !p.isThermalPad)
      .slice(0, 64)
      .forEach(p => {
        const lw = Math.min(p.width, 0.55);
        const lh = p.type === 'tht' ? Math.max(0.4, boardH * 0.7) : Math.max(0.16, bodyH * 0.45);
        const ld = Math.min(p.height, 0.55);
        const leadGeo = new THREE.BoxGeometry(lw, lh, ld);
        const lead = new THREE.Mesh(leadGeo, leadMat);
        lead.position.set(p.x, p.type === 'tht' ? 0.25 : lh / 2 + 0.05, p.y);
        bodyGroup.add(lead);
      });

    scene.add(bodyGroup);

    const renderOnce = () => {
      controls.update();
      renderer.render(scene, camera);
    };
    renderOnceRef.current = renderOnce;

    let disposed = false;
    let rafId: number | null = null;
    const scheduleRender = () => {
      if (disposed || rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        if (!disposed) renderOnce();
      });
    };

    controls.addEventListener('change', scheduleRender);
    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      scheduleRender();
    });
    resizeObserver.observe(container);

    renderOnce();

    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', scheduleRender);
      controls.dispose();
      scene.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
          else obj.material?.dispose();
        }
      });
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderOnceRef.current = null;
      bodyGroupRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
    };
  }, [pads, importedPackage]);

  // Apply rotations, offsets & visibility without rebuilding the WebGL context
  useEffect(() => {
    const grp = bodyGroupRef.current;
    if (!grp) return;
    grp.visible = show3DBody;
    grp.rotation.set(
      THREE.MathUtils.degToRad(rotXDeg),
      THREE.MathUtils.degToRad(rotYDeg),
      THREE.MathUtils.degToRad(rotZDeg)
    );
    grp.position.set(offsetXMm, offsetZMm, offsetYMm);
    renderOnceRef.current?.();
  }, [rotXDeg, rotYDeg, rotZDeg, offsetXMm, offsetYMm, offsetZMm, show3DBody]);

  // Auto-rotate pacing
  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    ctrl.autoRotate = autoRotate;
    ctrl.autoRotateSpeed = 2.0;
    if (!autoRotate) {
      renderOnceRef.current?.();
      return;
    }
    let active = true;
    let rafId = 0;
    const tick = () => {
      if (!active) return;
      renderOnceRef.current?.();
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
    };
  }, [autoRotate]);

  const handleZoom = (factor: number) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const dir = cam.position.clone().sub(ctrl.target);
    dir.multiplyScalar(factor);
    if (dir.length() >= 4 && dir.length() <= 120) {
      cam.position.copy(ctrl.target.clone().add(dir));
      renderOnceRef.current?.();
    }
  };

  const handleFit = () => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    cam.position.set(16, 18, 18);
    ctrl.target.set(0, 0.5, 0);
    renderOnceRef.current?.();
  };

  return (
    <div className="relative w-full h-full bg-[#d6d9de] overflow-hidden select-none">
      {webglError ? (
        <div className="w-full h-full flex items-center justify-center text-xs text-slate-700">
          {webglError}
        </div>
      ) : (
        <div ref={containerRef} className="w-full h-full" />
      )}

      {(customMeshName || importedPackage) && (
        <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-white/90 border border-slate-300 text-[10px] font-semibold text-slate-700">
          3D Part: {customMeshName || importedPackage?.packageName}
        </div>
      )}

      {/* Bottom-right viewport controls matching Image 3 */}
      <div className="absolute bottom-2 right-2 flex items-center bg-white border border-slate-500 rounded shadow-xs divide-x divide-slate-300 text-slate-800">
        <button
          type="button"
          onClick={() => handleZoom(0.8)}
          title="Zoom In"
          className="p-1 hover:bg-slate-100 cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleFit}
          title="Fit View"
          className="p-1 hover:bg-slate-100 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleZoom(1.25)}
          title="Zoom Out"
          className="p-1 hover:bg-slate-100 cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setAutoRotate(r => !r)}
          title={autoRotate ? 'Pause Rotation' : 'Rotate 3D View'}
          className={`p-1 cursor-pointer ${autoRotate ? 'bg-sky-100 text-sky-900' : 'hover:bg-slate-100'}`}
        >
          {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => setShow3DBody(v => !v)}
          title={show3DBody ? 'Hide 3D Part' : 'Show 3D Part'}
          className={`p-1 cursor-pointer ${!show3DBody ? 'bg-amber-100 text-amber-900' : 'hover:bg-slate-100'}`}
        >
          {show3DBody ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
};
