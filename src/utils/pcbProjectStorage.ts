import JSZip from 'jszip';
import {
  ElectronicComponent,
  PcbBoardDocument,
  PcbComponentPlacementSnapshot,
  PcbCustomPadPreset,
  PcbLayerConfig,
  PcbPlacedComponent,
  PcbProject,
  PcbSetupConfig,
  SchematicPageInfo,
  SchematicPageSize,
} from '../types';
import { downloadBlob } from './converterEngine';

const STORAGE_KEY_PROJECTS = 'compshare_pcb_projects_v1';
const STORAGE_KEY_CUSTOM_PAD_PRESETS = 'compshare_pcb_custom_pad_presets_v1';

export const loadGlobalCustomPadPresets = (): PcbCustomPadPreset[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_PAD_PRESETS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const saveGlobalCustomPadPresets = (presets: PcbCustomPadPreset[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY_CUSTOM_PAD_PRESETS, JSON.stringify(presets));
  } catch {
    // ignore storage quota errors
  }
};

/**
 * Compute evenly-spaced stitching via coordinates (in mm, relative to pad center)
 * at the exact midpoint between inner drill edge and outer copper pad edge:
 *  - round: d_mid = (drillDiameter + outerPadDiameter) / 2 -> r_mid = (drillR + outerR) / 2
 *  - slot:  stadium centerline offset by r_mid = (drillR + slotOuterR) / 2, distributed by arc length
 */
export const computePadStitchOffsets = (params: {
  shape: 'round' | 'slot' | string;
  widthMm: number;
  heightMm: number;
  drillRadiusMm: number;
  stitchCount: number;
}): Array<{ x: number; y: number }> => {
  const count = Math.max(1, Math.min(64, Math.round(params.stitchCount || 6)));
  const drillR = Math.max(0.05, params.drillRadiusMm);

  if (params.shape === 'slot') {
    const outerR = Math.max(drillR + 0.08, Math.min(params.widthMm, params.heightMm) / 2);
    const rMid = (drillR + outerR) / 2;
    const straightLen = Math.max(0, Math.abs(params.widthMm - params.heightMm));
    const halfS = straightLen / 2;
    const arcLen = Math.PI * rMid;
    const perimeter = 2 * straightLen + 2 * arcLen;
    if (perimeter <= 1e-6) return [];

    const pts: Array<{ x: number; y: number }> = [];
    const isHoriz = params.widthMm >= params.heightMm;
    for (let i = 0; i < count; i++) {
      let s = (i / count) * perimeter;
      let px = 0;
      let py = 0;
      if (s < straightLen) {
        // Top straight edge: left -> right
        px = -halfS + s;
        py = -rMid;
      } else if (s < straightLen + arcLen) {
        // Right semicircle: -PI/2 -> +PI/2
        const a = -Math.PI / 2 + ((s - straightLen) / arcLen) * Math.PI;
        px = halfS + Math.cos(a) * rMid;
        py = Math.sin(a) * rMid;
      } else if (s < 2 * straightLen + arcLen) {
        // Bottom straight edge: right -> left
        px = halfS - (s - (straightLen + arcLen));
        py = rMid;
      } else {
        // Left semicircle: +PI/2 -> +3PI/2
        const a = Math.PI / 2 + ((s - (2 * straightLen + arcLen)) / arcLen) * Math.PI;
        px = -halfS + Math.cos(a) * rMid;
        py = Math.sin(a) * rMid;
      }
      pts.push(isHoriz ? { x: px, y: py } : { x: py, y: px });
    }
    return pts;
  }

  // Round pad: midpoint diameter = (drillDiameter + outerDiameter) / 2
  const outerR = Math.max(drillR + 0.08, Math.min(params.widthMm, params.heightMm) / 2);
  const rMid = (drillR + outerR) / 2;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    const theta = (i / count) * Math.PI * 2 - Math.PI / 2;
    pts.push({ x: Math.cos(theta) * rMid, y: Math.sin(theta) * rMid });
  }
  return pts;
};

export const SCHEMATIC_PAGE_DIMENSIONS: Record<
  SchematicPageSize,
  { width: number; height: number; label: string; mmLabel: string }
> = {
  A4: { width: 1000, height: 660, label: 'A4', mmLabel: '297 × 210 mm' },
  A3: { width: 1320, height: 920, label: 'A3', mmLabel: '420 × 297 mm' },
  A2: { width: 1700, height: 1180, label: 'A2', mmLabel: '594 × 420 mm' },
  A1: { width: 2200, height: 1520, label: 'A1', mmLabel: '841 × 594 mm' },
};

export const resolveSilkFontCss = (fontName?: string): string => {
  const clean = (fontName || '').trim().toLowerCase();
  if (clean === 'arial') return 'Arial, Helvetica, sans-serif';
  if (clean === 'roboto') return 'Roboto, system-ui, -apple-system, sans-serif';
  if (clean === 'jetbrains mono') {
    return '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  }
  if (clean === 'mogan gothic') {
    return '"Mogan Gothic", Impact, "Arial Narrow", "Franklin Gothic Medium", sans-serif';
  }
  if (clean === 'courier new') return '"Courier New", Courier, monospace';
  if (clean === 'georgia') return 'Georgia, "Times New Roman", serif';
  if (clean === 'verdana') return 'Verdana, Geneva, sans-serif';
  if (clean === 'consolas') return 'Consolas, "Liberation Mono", Menlo, monospace';
  if (clean === 'serif') return 'Georgia, serif';
  if (clean === 'sans') return 'system-ui, -apple-system, sans-serif';
  return 'ui-monospace, SFMono-Regular, Menlo, monospace';
};

export const resolveSilkTextSizeMm = (sizeStr?: string): number => {
  const txt = (sizeStr || '12px').trim().toLowerCase();
  const raw = parseFloat(txt);
  const val = Number.isFinite(raw) && raw > 0 ? raw : 12;
  // Explicit mm unit or small numeric values treat as mm; px treats 12px = 1.38mm
  const mm = txt.endsWith('mm') || (!txt.endsWith('px') && val <= 6) ? val : val * 0.115;
  return Math.max(0.4, Math.min(8.0, Number(mm.toFixed(3))));
};

export const isCopperLayerId = (id: string): boolean =>
  id === 'top' || id === 'bottom' || id.startsWith('inner');

export const createDefaultLayers = (layerCount: 1 | 2 | 3 | 4 | 6 | 8 | 10 = 4): PcbLayerConfig[] => {
  const layers: PcbLayerConfig[] = [
    { id: 'top', name: 'Top Layer', color: '#e11d48', thickness: 'Auto', visible: true },
  ];
  if (layerCount >= 2) {
    layers.push({ id: 'bottom', name: 'Bottom Layer', color: '#2563eb', thickness: 'Auto', visible: true });
  }
  const innerDefs: Array<{ id: PcbLayerConfig['id']; name: string; color: string; minLayers: number }> = [
    { id: 'inner1', name: 'Inner 1', color: '#ea580c', minLayers: 3 },
    { id: 'inner2', name: 'Inner 2', color: '#eab308', minLayers: 4 },
    { id: 'inner3', name: 'Inner 3', color: '#16a34a', minLayers: 6 },
    { id: 'inner4', name: 'Inner 4', color: '#0d9488', minLayers: 6 },
    { id: 'inner5', name: 'Inner 5', color: '#7c3aed', minLayers: 8 },
    { id: 'inner6', name: 'Inner 6', color: '#db2777', minLayers: 8 },
    { id: 'inner7', name: 'Inner 7', color: '#0284c7', minLayers: 10 },
    { id: 'inner8', name: 'Inner 8', color: '#65a30d', minLayers: 10 },
  ];
  innerDefs.forEach(def => {
    if (layerCount >= def.minLayers) {
      layers.push({ id: def.id, name: def.name, color: def.color, thickness: 'Auto', visible: true });
    }
  });
  layers.push(
    { id: 'silkTop', name: 'Top Silkscreen', color: '#facc15', thickness: 'Auto', visible: true },
    { id: 'silkBottom', name: 'Bottom Silkscreen', color: '#84cc16', thickness: 'Auto', visible: true },
    { id: 'maskTop', name: 'Solder Mask', color: '#15803d', thickness: 'Auto', visible: true },
    { id: 'outline', name: 'Board Outline', color: '#0ea5e9', thickness: 'Auto', visible: true }
  );
  return layers;
};

export const createDefaultPcbSetup = (): PcbSetupConfig => ({
  layerCount: 4,
  boardThickness: '1.6mm',
  copperThickness: '0.035mm',
  pcbColor: '#4ea84f',
  boardColorMode: 'resist_color',
  silkscreenColor: '#ffffff',
  silkTextSize: '12px',
  silkTextFont: 'Mogan Gothic',
  includeReferences: true,
  includePartValues: true,
  applyTeardrops: false,
  boardMode: 'standard',
  boardWidthMm: 100,
  boardHeightMm: 72,
  traceWidthMm: 0.35,
  customTraceSizesMm: [0.2, 0.35, 0.5, 0.8, 1.0, 1.5],
  traceCornerStyle: 'miter45',
  clearanceMm: 0.2,
  padToTraceClearanceMm: 0.25,
  traceToTraceClearanceMm: 0.2,
  zonalClearanceMm: 0.2,
  maskClearanceMm: 0.1,
  viaDrillMm: 0.4,
  layers: createDefaultLayers(4),
});

export const createNewPcbProject = (name: string, description: string): PcbProject => {
  const now = Date.now();
  const defSetup = createDefaultPcbSetup();
  const defaultSchPage: SchematicPageInfo = {
    id: 'sch_page_1',
    name: 'Page 1',
    pageSize: 'A4',
  };
  const defaultPcbBoard: PcbBoardDocument = {
    id: 'pcb_board_1',
    name: 'Main PCB',
    setup: defSetup,
    traces: [],
    vias: [],
    zones: [],
    customPads: [],
    graphics: [],
    placements: {},
  };
  return {
    id: `csfo_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || 'Project 1',
    description: description.trim() || 'CompShare PCB Design Project',
    version: '1.0',
    company: 'CompShare Studio',
    schematicPageSize: 'A4',
    activeSchematicPageId: defaultSchPage.id,
    schematicPages: [defaultSchPage],
    activePcbBoardId: defaultPcbBoard.id,
    pcbBoards: [defaultPcbBoard],
    createdAt: now,
    updatedAt: now,
    setup: defSetup,
    components: [],
    wires: [],
    powerPorts: [],
    traces: [],
    vias: [],
    zones: [],
    customPads: [],
    customPadPresets: loadGlobalCustomPadPresets(),
    graphics: [],
  };
};

export interface RuleCheckIssue {
  id: string;
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export const runPcbOrSchematicChecks = (
  project: PcbProject,
  mode: 'schematic' | 'pcb'
): { seriousErrors: RuleCheckIssue[]; warnings: RuleCheckIssue[] } => {
  const seriousErrors: RuleCheckIssue[] = [];
  const warnings: RuleCheckIssue[] = [];

  if (mode === 'schematic') {
    if (project.components.length === 0) {
      warnings.push({
        id: 'erc-empty-sheet',
        severity: 'warning',
        code: 'ERC-W01',
        message: 'Schematic sheet has no placed components yet.',
      });
    }

    // Check duplicate designators
    const seenDesignators = new Set<string>();
    project.components.forEach(c => {
      if (seenDesignators.has(c.designator)) {
        seriousErrors.push({
          id: `erc-dup-${c.instanceId}`,
          severity: 'error',
          code: 'ERC-E01',
          message: `Duplicate component designator "${c.designator}" on schematic sheet.`,
        });
      }
      seenDesignators.add(c.designator);
    });

    // Check floating components / unconnected power pins
    const wiredInstanceIds = new Set<string>();
    project.wires.forEach(w => {
      if (w.fromInstanceId) wiredInstanceIds.add(w.fromInstanceId);
      if (w.toInstanceId) wiredInstanceIds.add(w.toInstanceId);
    });

    project.components.forEach(c => {
      if (!wiredInstanceIds.has(c.instanceId)) {
        seriousErrors.push({
          id: `erc-unwired-${c.instanceId}`,
          severity: 'error',
          code: 'ERC-E02',
          message: `Component ${c.designator} (${c.name}) has no wired connections.`,
        });
      }
    });

    project.wires.forEach((w, idx) => {
      if (!w.toInstanceId && w.fromInstanceId) {
        warnings.push({
          id: `erc-dangling-${w.id}`,
          severity: 'warning',
          code: 'ERC-W02',
          message: `Wire #${idx + 1} (${w.netName}) from ${w.fromPin || 'pin'} is single-ended (unterminated).`,
        });
      }
    });

    if (project.components.length > 0 && project.powerPorts.length === 0) {
      warnings.push({
        id: 'erc-no-pwr',
        severity: 'warning',
        code: 'ERC-W03',
        message: 'No VCC or GND power reference symbols placed on schematic.',
      });
    }
  } else {
    const hw = project.setup.boardWidthMm / 2;
    const hh = project.setup.boardHeightMm / 2;

    if (project.components.length === 0) {
      warnings.push({
        id: 'drc-empty-board',
        severity: 'warning',
        code: 'DRC-W01',
        message: 'No components placed on PCB layout board.',
      });
    }

    // Compute board bounding box from user-drawn outline shapes (if any) or default centered rectangle
    const outlines = project.graphics.filter(g => g.scope === 'pcb' && g.isBoardOutline);
    let minBx = -hw;
    let maxBx = hw;
    let minBy = -hh;
    let maxBy = hh;
    if (outlines.length > 0) {
      const xs: number[] = [];
      const ys: number[] = [];
      outlines.forEach(g => {
        if (g.kind === 'circle') {
          const r = Math.hypot(g.x2 - g.x1, g.y2 - g.y1);
          xs.push(g.x1 - r, g.x1 + r);
          ys.push(g.y1 - r, g.y1 + r);
        } else if (g.kind === 'arc' && g.arcCx !== undefined && g.arcCy !== undefined && g.arcRadius !== undefined) {
          xs.push(g.arcCx - g.arcRadius, g.arcCx + g.arcRadius);
          ys.push(g.arcCy - g.arcRadius, g.arcCy + g.arcRadius);
        } else if (g.kind === 'poly' && g.points?.length) {
          g.points.forEach(p => {
            xs.push(p.x);
            ys.push(p.y);
          });
        } else {
          xs.push(g.x1, g.x2);
          ys.push(g.y1, g.y2);
        }
      });
      if (xs.length > 0 && ys.length > 0) {
        minBx = Math.min(...xs);
        maxBx = Math.max(...xs);
        minBy = Math.min(...ys);
        maxBy = Math.max(...ys);
      }
    }

    // Outside board check
    project.components.forEach(c => {
      if (c.pcbX < minBx || c.pcbX > maxBx || c.pcbY < minBy || c.pcbY > maxBy) {
        seriousErrors.push({
          id: `drc-oob-${c.instanceId}`,
          severity: 'error',
          code: 'DRC-E01',
          message: `${c.designator} (${c.name}) extends outside the PCB board boundary.`,
        });
      }
    });

    // Unrouted ratsnest airwires check (supports direct, multi-trace via, & mid-trace T-junction routing)
    const links = computeBoardRatsnest(project);
    links.forEach((link, idx) => {
      seriousErrors.push({
        id: `drc-unrouted-${idx}`,
        severity: 'error',
        code: 'DRC-E02',
        message: `Unrouted net "${link.netName}": ${link.fromDesignator}.${link.fromPin} -> ${link.toDesignator}.${link.toPin}.`,
      });
    });

    // Pad-to-pad clearance check (allows small components to sit close as long as pads clear)
    const minPadClearance = Math.max(0.05, project.setup.clearanceMm);
    for (let i = 0; i < project.components.length; i++) {
      for (let j = i + 1; j < project.components.length; j++) {
        const a = project.components[i];
        const b = project.components[j];
        const info = computePadClearanceBetween(a, b);
        if (info.clearanceMm < minPadClearance - 1e-3) {
          seriousErrors.push({
            id: `drc-overlap-${a.instanceId}-${b.instanceId}`,
            severity: 'error',
            code: 'DRC-E03',
            message: `Pad-to-pad clearance violation (${Math.max(0, info.clearanceMm).toFixed(2)}mm < ${minPadClearance}mm) between ${a.designator} and ${b.designator}.`,
          });
        }
      }
    }

    // Check tight trace width vs clearance
    if (project.setup.traceWidthMm < 0.15) {
      warnings.push({
        id: 'drc-trace-thin',
        severity: 'warning',
        code: 'DRC-W02',
        message: `Configured trace width (${project.setup.traceWidthMm}mm) is below standard 0.15mm fab rule.`,
      });
    }
  }

  return { seriousErrors, warnings };
};

export const computeSchematicWireJunctions = (
  wires: PcbProject['wires']
): Array<{ x: number; y: number }> => {
  const junctions: Array<{ x: number; y: number }> = [];
  const seen = new Set<string>();

  const pointOnSegment = (
    px: number,
    py: number,
    ax: number,
    ay: number,
    bx: number,
    by: number
  ) => {
    const tol = 2.5;
    if (Math.abs(ax - bx) < tol && Math.abs(px - ax) < tol) {
      return py > Math.min(ay, by) + tol && py < Math.max(ay, by) - tol;
    }
    if (Math.abs(ay - by) < tol && Math.abs(py - ay) < tol) {
      return px > Math.min(ax, bx) + tol && px < Math.max(ax, bx) - tol;
    }
    return false;
  };

  for (let i = 0; i < wires.length; i++) {
    const ptsA = wires[i].points;
    if (ptsA.length < 2) continue;
    const endPts = [ptsA[0], ptsA[ptsA.length - 1]];
    for (let j = 0; j < wires.length; j++) {
      if (i === j) continue;
      const ptsB = wires[j].points;
      for (const ep of endPts) {
        for (let k = 0; k < ptsB.length - 1; k++) {
          if (pointOnSegment(ep.x, ep.y, ptsB[k].x, ptsB[k].y, ptsB[k + 1].x, ptsB[k + 1].y)) {
            const key = `${Math.round(ep.x)}_${Math.round(ep.y)}`;
            if (!seen.has(key)) {
              seen.add(key);
              junctions.push({ x: ep.x, y: ep.y });
            }
          }
        }
      }
    }
  }
  return junctions;
};

const snapshotActivePcbBoard = (project: PcbProject): PcbBoardDocument => {
  const activeId = project.activePcbBoardId || 'pcb_board_1';
  const existing = (project.pcbBoards || []).find(b => b.id === activeId);
  const placements: Record<string, PcbComponentPlacementSnapshot> = {};
  project.components.forEach(c => {
    placements[c.instanceId] = {
      pcbX: c.pcbX,
      pcbY: c.pcbY,
      pcbRotation: c.pcbRotation,
      pcbLayer: c.pcbLayer,
      pcbRefDx: c.pcbRefDx,
      pcbRefDy: c.pcbRefDy,
      pcbValDx: c.pcbValDx,
      pcbValDy: c.pcbValDy,
      showPcbValue: c.showPcbValue,
    };
  });
  return {
    id: activeId,
    name: existing?.name || 'Main PCB',
    setup: project.setup,
    traces: project.traces,
    vias: project.vias,
    zones: project.zones,
    customPads: project.customPads,
    graphics: project.graphics.filter(g => g.scope === 'pcb'),
    placements,
  };
};

export const switchPcbBoardInProject = (
  project: PcbProject,
  targetBoardId: string
): PcbProject => {
  const boards =
    Array.isArray(project.pcbBoards) && project.pcbBoards.length > 0
      ? project.pcbBoards
      : [snapshotActivePcbBoard(project)];
  const currentId = project.activePcbBoardId || boards[0].id;
  if (currentId === targetBoardId) return project;
  const savedCurrent = snapshotActivePcbBoard({ ...project, activePcbBoardId: currentId, pcbBoards: boards });
  const updatedBoards = boards.map(b => (b.id === currentId ? savedCurrent : b));
  const target = updatedBoards.find(b => b.id === targetBoardId);
  if (!target) return project;
  const schGraphics = project.graphics.filter(g => g.scope !== 'pcb');
  const nextComponents = project.components.map((c, idx) => {
    const snap = target.placements?.[c.instanceId];
    if (snap) {
      return { ...c, ...snap };
    }
    const col = idx % 6;
    const row = Math.floor(idx / 6);
    return {
      ...c,
      pcbX: -15 + col * 6,
      pcbY: -9 + row * 5,
      pcbRotation: 0,
      pcbLayer: 'top' as const,
      pcbRefDx: 0,
      pcbRefDy: 0,
      pcbValDx: 0,
      pcbValDy: 0,
    };
  });
  return {
    ...project,
    activePcbBoardId: target.id,
    pcbBoards: updatedBoards,
    setup: target.setup,
    traces: target.traces,
    vias: target.vias,
    zones: target.zones,
    customPads: target.customPads,
    graphics: [...schGraphics, ...target.graphics],
    components: nextComponents,
  };
};

export const createPcbBoardInProject = (
  project: PcbProject,
  boardName: string,
  baseSetup?: PcbSetupConfig
): PcbProject => {
  const boards =
    Array.isArray(project.pcbBoards) && project.pcbBoards.length > 0
      ? project.pcbBoards
      : [snapshotActivePcbBoard(project)];
  const currentId = project.activePcbBoardId || boards[0].id;
  const savedCurrent = snapshotActivePcbBoard({ ...project, activePcbBoardId: currentId, pcbBoards: boards });
  const updatedBoards = boards.map(b => (b.id === currentId ? savedCurrent : b));
  const newBoardId = `pcb_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
  const cleanName = boardName.trim() || `PCB ${updatedBoards.length + 1}`;
  const clonedSetup: PcbSetupConfig = {
    ...(baseSetup || project.setup),
    layers: (baseSetup || project.setup).layers.map(l => ({ ...l })),
  };
  const initialPlacements: Record<string, PcbComponentPlacementSnapshot> = {};
  const nextComponents = project.components.map((c, idx) => {
    const col = idx % 6;
    const row = Math.floor(idx / 6);
    const snap: PcbComponentPlacementSnapshot = {
      pcbX: -15 + col * 6,
      pcbY: -9 + row * 5,
      pcbRotation: 0,
      pcbLayer: 'top',
      pcbRefDx: 0,
      pcbRefDy: 0,
      pcbValDx: 0,
      pcbValDy: 0,
      showPcbValue: c.showPcbValue ?? true,
    };
    initialPlacements[c.instanceId] = snap;
    return { ...c, ...snap };
  });
  const newBoard: PcbBoardDocument = {
    id: newBoardId,
    name: cleanName,
    setup: clonedSetup,
    traces: [],
    vias: [],
    zones: [],
    customPads: [],
    graphics: [],
    placements: initialPlacements,
  };
  const schGraphics = project.graphics.filter(g => g.scope !== 'pcb');
  return {
    ...project,
    activePcbBoardId: newBoardId,
    pcbBoards: [...updatedBoards, newBoard],
    setup: clonedSetup,
    traces: [],
    vias: [],
    zones: [],
    customPads: [],
    graphics: schGraphics,
    components: nextComponents,
  };
};

export const normalizePcbProject = (candidate: Partial<PcbProject> & { name: string }): PcbProject => {
  const base = createNewPcbProject(candidate.name, candidate.description || '');
  const defSetup = createDefaultPcbSetup();
  const mergedSetup: PcbSetupConfig = {
    ...defSetup,
    ...(candidate.setup || {}),
    includeReferences: candidate.setup?.includeReferences !== false,
    includePartValues: candidate.setup?.includePartValues !== false,
    boardColorMode: candidate.setup?.boardColorMode || 'resist_color',
    applyTeardrops: Boolean(candidate.setup?.applyTeardrops),
    maskClearanceMm: candidate.setup?.maskClearanceMm ?? 0.1,
    layers:
      Array.isArray(candidate.setup?.layers) && candidate.setup.layers.length > 0
        ? candidate.setup.layers
        : defSetup.layers,
  };
  const pages: SchematicPageInfo[] =
    Array.isArray(candidate.schematicPages) && candidate.schematicPages.length > 0
      ? candidate.schematicPages
      : [
          {
            id: candidate.activeSchematicPageId || 'sch_page_1',
            name: 'Page 1',
            pageSize: candidate.schematicPageSize || 'A4',
          },
        ];
  const activeSchId = candidate.activeSchematicPageId || pages[0].id;
  const activeSchSize =
    pages.find(p => p.id === activeSchId)?.pageSize || candidate.schematicPageSize || 'A4';

  const normalizedComponents = Array.isArray(candidate.components) ? candidate.components : [];
  const normalizedTraces = Array.isArray(candidate.traces) ? candidate.traces : [];
  const normalizedVias = Array.isArray(candidate.vias) ? candidate.vias : [];
  const normalizedZones = Array.isArray(candidate.zones) ? candidate.zones : [];
  const normalizedCustomPads = Array.isArray(candidate.customPads) ? candidate.customPads : [];
  const normalizedGraphics = Array.isArray(candidate.graphics) ? candidate.graphics : [];

  const boards: PcbBoardDocument[] =
    Array.isArray(candidate.pcbBoards) && candidate.pcbBoards.length > 0
      ? candidate.pcbBoards
      : [
          {
            id: candidate.activePcbBoardId || 'pcb_board_1',
            name: 'Main PCB',
            setup: mergedSetup,
            traces: normalizedTraces,
            vias: normalizedVias,
            zones: normalizedZones,
            customPads: normalizedCustomPads,
            graphics: normalizedGraphics.filter(g => g.scope === 'pcb'),
            placements: Object.fromEntries(
              normalizedComponents.map(c => [
                c.instanceId,
                {
                  pcbX: c.pcbX,
                  pcbY: c.pcbY,
                  pcbRotation: c.pcbRotation,
                  pcbLayer: c.pcbLayer,
                  pcbRefDx: c.pcbRefDx,
                  pcbRefDy: c.pcbRefDy,
                  pcbValDx: c.pcbValDx,
                  pcbValDy: c.pcbValDy,
                  showPcbValue: c.showPcbValue,
                },
              ])
            ),
          },
        ];

  return {
    ...base,
    ...candidate,
    version: candidate.version || '1.0',
    company: candidate.company ?? 'CompShare Studio',
    schematicPageSize: activeSchSize,
    activeSchematicPageId: activeSchId,
    schematicPages: pages,
    activePcbBoardId: candidate.activePcbBoardId || boards[0].id,
    pcbBoards: boards,
    setup: mergedSetup,
    components: normalizedComponents,
    wires: Array.isArray(candidate.wires) ? candidate.wires : [],
    powerPorts: Array.isArray(candidate.powerPorts) ? candidate.powerPorts : [],
    traces: normalizedTraces,
    vias: normalizedVias,
    zones: normalizedZones,
    customPads: normalizedCustomPads,
    customPadPresets: (() => {
      const globalPresets = loadGlobalCustomPadPresets();
      const projPresets = Array.isArray(candidate.customPadPresets) ? candidate.customPadPresets : [];
      const merged = new Map<string, PcbCustomPadPreset>();
      globalPresets.forEach(p => merged.set(p.id, p));
      projPresets.forEach(p => merged.set(p.id, p));
      return Array.from(merged.values());
    })(),
    graphics: normalizedGraphics,
  };
};

export const loadSavedPcbProjects = (): PcbProject[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROJECTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p): p is PcbProject => Boolean(p && typeof p.id === 'string' && typeof p.name === 'string'))
      .map(p => normalizePcbProject(p))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
};

export const persistPcbProjectListToStorage = (projects: PcbProject[]): PcbProject[] => {
  const sorted = [...projects]
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, 50);
  try {
    localStorage.setItem(STORAGE_KEY_PROJECTS, JSON.stringify(sorted));
  } catch {
    // ignore storage quota errors gracefully
  }
  return sorted;
};

export const savePcbProjectToStorage = (
  project: PcbProject,
  preserveUpdatedAt = false
): PcbProject[] => {
  const nextProject: PcbProject = {
    ...project,
    updatedAt: preserveUpdatedAt && project.updatedAt ? project.updatedAt : Date.now(),
  };
  const existing = loadSavedPcbProjects().filter(p => p.id !== nextProject.id);
  return persistPcbProjectListToStorage([nextProject, ...existing]);
};

export const deletePcbProjectFromStorage = (projectId: string): PcbProject[] => {
  const remaining = loadSavedPcbProjects().filter(p => p.id !== projectId);
  return persistPcbProjectListToStorage(remaining);
};

export const mergePcbProjects = (
  localProjects: PcbProject[],
  cloudProjects: PcbProject[],
  deletedIds?: Set<string>
): PcbProject[] => {
  const byId = new Map<string, PcbProject>();
  localProjects.forEach(p => {
    if (deletedIds?.has(p.id)) return;
    byId.set(p.id, normalizePcbProject(p));
  });
  cloudProjects.forEach(cp => {
    if (deletedIds?.has(cp.id)) return;
    const normalizedCloud = normalizePcbProject(cp);
    const existing = byId.get(normalizedCloud.id);
    if (!existing || (normalizedCloud.updatedAt || 0) >= (existing.updatedAt || 0)) {
      byId.set(normalizedCloud.id, normalizedCloud);
    }
  });
  return Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
};

export const getNextDesignator = (
  component: ElectronicComponent,
  existing: PcbPlacedComponent[]
): string => {
  const pkg = (component.packageType || '').toUpperCase();
  const fam = (component.packageSpec?.family || '').toUpperCase();
  const cat = `${component.category || ''} ${component.name || ''} ${component.description || ''}`.toUpperCase();
  const prefix =
    fam === 'MOV' || pkg.startsWith('MOV') || /\bVARISTOR\b|\bMOV\b/.test(cat)
      ? 'RV'
      : fam === 'POT' || pkg.startsWith('POT') || pkg.startsWith('TRIM') || /\bPOTENTIOMETER\b|\bTRIMMER\b|\bRHEOSTAT\b|\bPRESET\b|\bCERMET\b/.test(cat)
      ? 'VR'
      : fam === 'RES' || pkg.startsWith('RES') || /\bRESIST(OR)?\b/.test(cat)
      ? 'R'
      : fam === 'CAP' || fam === 'CAP_POL' || fam === 'CAP_DISK' || pkg.startsWith('CAP') || /\bCAPACIT(OR)?\b/.test(cat)
      ? 'C'
      : fam === 'IND' || pkg.startsWith('IND') || /\bINDUCT(OR)?\b|\bCHOKE\b|\bFERRITE\b/.test(cat)
      ? 'L'
      : fam === 'DIODE' || fam === 'LED' || /^(SOD|SMA|SMB|SMC|LED)/.test(pkg) || /\bDIOD(E)?\b|\bLED\b|\bRECTIFIER\b|\bSCHOTTKY\b|\bZENER\b/.test(cat)
      ? 'D'
      : fam === 'TO' || pkg.startsWith('TO-') || /\bTRANSIST(OR)?\b|\bMOSFET\b|\bBJT\b|\bIGBT\b|\bTRIAC\b|\bFET\b/.test(cat)
      ? 'Q'
      : fam === 'SIL' || pkg.startsWith('SIL') || /\bCONNECT(OR)?\b|\bHEADER\b|\bUSB\b|\bTERMINAL\b|\bSOCKET\b|\bJACK\b/.test(cat)
      ? 'J'
      : fam === 'XTAL' || pkg.includes('XTAL') || /\bCRYSTAL\b|\bOSCILLATOR\b|\bRESONATOR\b|\bXTAL\b/.test(cat)
      ? 'Y'
      : 'U';

  let index = 1;
  const used = new Set(existing.map(item => item.designator));
  while (used.has(`${prefix}${index}`)) {
    index += 1;
  }
  return `${prefix}${index}`;
};

export interface RatsnestLink {
  netName: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  fromDesignator: string;
  fromPin: string | number;
  toDesignator: string;
  toPin: string | number;
}

export const rotateOffset = (
  dx: number,
  dy: number,
  angleDeg: number
): { x: number; y: number } => {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: dx * cos - dy * sin,
    y: dx * sin + dy * cos,
  };
};

export interface PadClearanceInfo {
  clearanceMm: number;
  pushX: number;
  pushY: number;
}

/**
 * Computes minimum edge-to-edge clearance between rotated world-space pads of two placed PCB components.
 * Opposite-side SMD pads ignore each other; THT pads check against all layers.
 * Negative clearanceMm indicates pad overlap depth.
 */
export const computePadClearanceBetween = (
  a: PcbPlacedComponent,
  b: PcbPlacedComponent
): PadClearanceInfo => {
  const aPads = Array.isArray(a.pads) ? a.pads : [];
  const bPads = Array.isArray(b.pads) ? b.pads : [];
  if (aPads.length === 0 || bPads.length === 0) {
    return { clearanceMm: Infinity, pushX: 0, pushY: 0 };
  }

  const aRad = ((a.pcbRotation || 0) * Math.PI) / 180;
  const aCos = Math.abs(Math.cos(aRad));
  const aSin = Math.abs(Math.sin(aRad));
  const bRad = ((b.pcbRotation || 0) * Math.PI) / 180;
  const bCos = Math.abs(Math.cos(bRad));
  const bSin = Math.abs(Math.sin(bRad));
  const sameLayer = a.pcbLayer === b.pcbLayer;

  let minGap = Infinity;
  let bestPushX = 1;
  let bestPushY = 0;

  for (let i = 0; i < aPads.length; i++) {
    const ap = aPads[i];
    const ar = rotateOffset(ap.x, ap.y, a.pcbRotation || 0);
    const ax = a.pcbX + ar.x;
    const ay = a.pcbY + ar.y;
    const ahw = (ap.width * aCos + ap.height * aSin) / 2;
    const ahh = (ap.width * aSin + ap.height * aCos) / 2;

    for (let j = 0; j < bPads.length; j++) {
      const bp = bPads[j];
      if (!sameLayer && ap.type !== 'tht' && bp.type !== 'tht') continue;

      const br = rotateOffset(bp.x, bp.y, b.pcbRotation || 0);
      const bx = b.pcbX + br.x;
      const by = b.pcbY + br.y;
      const bhw = (bp.width * bCos + bp.height * bSin) / 2;
      const bhh = (bp.width * bSin + bp.height * bCos) / 2;

      const dx = ax - bx;
      const dy = ay - by;
      const ox = ahw + bhw - Math.abs(dx);
      const oy = ahh + bhh - Math.abs(dy);

      let gap: number;
      let px = 0;
      let py = 0;

      if (ox > 0 && oy > 0) {
        if (ox <= oy) {
          gap = -ox;
          px = dx >= 0 ? 1 : -1;
        } else {
          gap = -oy;
          py = dy >= 0 ? 1 : -1;
        }
      } else {
        const gx = Math.max(0, -ox);
        const gy = Math.max(0, -oy);
        gap = Math.hypot(gx, gy);
        if (gap > 1e-6) {
          px = (dx >= 0 ? 1 : -1) * (gx / gap);
          py = (dy >= 0 ? 1 : -1) * (gy / gap);
        } else {
          px = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 1 : -1) : 0;
          py = Math.abs(dx) < Math.abs(dy) ? (dy >= 0 ? 1 : -1) : 0;
        }
      }

      if (gap < minGap) {
        minGap = gap;
        bestPushX = px;
        bestPushY = py;
      }
    }
  }

  return { clearanceMm: minGap, pushX: bestPushX, pushY: bestPushY };
};

const distPointToSegment = (
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

const isPointOnTrace = (px: number, py: number, pts: Array<{ x: number; y: number }>, tol: number): boolean => {
  for (let i = 0; i < pts.length - 1; i++) {
    if (distPointToSegment(px, py, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= tol) {
      return true;
    }
  }
  return false;
};

const tracesTouchOrBridge = (
  ptsA: Array<{ x: number; y: number }>,
  ptsB: Array<{ x: number; y: number }>,
  vias: PcbProject['vias'],
  tol: number
): boolean => {
  // Any vertex/endpoint of A lies on B or vice versa
  for (const p of ptsA) {
    if (isPointOnTrace(p.x, p.y, ptsB, tol)) return true;
  }
  for (const p of ptsB) {
    if (isPointOnTrace(p.x, p.y, ptsA, tol)) return true;
  }
  // Shared via bridge
  for (const v of vias) {
    if (isPointOnTrace(v.x, v.y, ptsA, tol) && isPointOnTrace(v.x, v.y, ptsB, tol)) {
      return true;
    }
  }
  return false;
};

const isNetRoutedOnBoard = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  project: PcbProject
): boolean => {
  const tol = 1.65;
  const validTraces = project.traces.filter(tr => tr.points.length >= 2);
  if (validTraces.length === 0) return false;

  const startIndices: number[] = [];
  const endSet = new Set<number>();

  validTraces.forEach((tr, idx) => {
    if (isPointOnTrace(x1, y1, tr.points, tol)) startIndices.push(idx);
    if (isPointOnTrace(x2, y2, tr.points, tol)) endSet.add(idx);
  });

  if (startIndices.length === 0 || endSet.size === 0) return false;

  // BFS across connected traces (including T-junctions & via bridges)
  const visited = new Set<number>(startIndices);
  const queue = [...startIndices];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (endSet.has(curr)) return true;
    for (let next = 0; next < validTraces.length; next++) {
      if (visited.has(next)) continue;
      if (tracesTouchOrBridge(validTraces[curr].points, validTraces[next].points, project.vias, tol)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }

  return false;
};

export const computeBoardRatsnest = (project: PcbProject): RatsnestLink[] => {
  const links: RatsnestLink[] = [];

  type PadNode = {
    key: string;
    x: number;
    y: number;
    designator: string;
    pin: string | number;
  };

  // Resolve exact schematic pin coordinates for each placed component
  const getSchPinPos = (comp: PcbPlacedComponent, pinNum: string | number) => {
    const pins = comp.pins || [];
    const perLeft = pins.filter(p => p.side === 'left');
    const perRight = pins.filter(p => p.side === 'right');
    const perTop = pins.filter(p => p.side === 'top');
    const perBottom = pins.filter(p => p.side === 'bottom');
    const hasExplicitSides = perLeft.length + perRight.length + perTop.length + perBottom.length > 0;
    const fallbackHalf = Math.ceil(pins.length / 2);
    const leftPins = hasExplicitSides ? perLeft : pins.slice(0, fallbackHalf);
    const rightPins = hasExplicitSides ? perRight : pins.slice(fallbackHalf);
    const maxSide = Math.max(leftPins.length, rightPins.length, 2);
    const boxW = Math.max(96, Math.max(perTop.length, perBottom.length) * 24 + 44);
    const boxH = Math.max(68, maxSide * 20 + 24);

    let dx = 0;
    let dy = 0;
    let found = false;
    leftPins.forEach((p, i) => {
      if (String(p.number) === String(pinNum)) {
        dx = -boxW / 2 - 18;
        dy = -boxH / 2 + ((i + 1) * boxH) / (leftPins.length + 1);
        found = true;
      }
    });
    if (!found) {
      rightPins.forEach((p, i) => {
        if (String(p.number) === String(pinNum)) {
          dx = boxW / 2 + 18;
          dy = -boxH / 2 + ((i + 1) * boxH) / (rightPins.length + 1);
          found = true;
        }
      });
    }
    if (!found) {
      perTop.forEach((p, i) => {
        if (String(p.number) === String(pinNum)) {
          dx = -boxW / 2 + ((i + 1) * boxW) / (perTop.length + 1);
          dy = -boxH / 2 - 18;
          found = true;
        }
      });
    }
    if (!found) {
      perBottom.forEach((p, i) => {
        if (String(p.number) === String(pinNum)) {
          dx = -boxW / 2 + ((i + 1) * boxW) / (perBottom.length + 1);
          dy = boxH / 2 + 18;
          found = true;
        }
      });
    }
    if (!found) return null;
    const rot = rotateOffset(dx, dy, comp.schRotation);
    return { x: comp.schX + rot.x, y: comp.schY + rot.y };
  };

  // Map component pad keys and build adjacency across wires, mid-wire junctions, and same-named Net Ties / Power Ports
  const padNodes = new Map<string, PadNode>();
  const ensurePadNode = (comp: PcbPlacedComponent, pinNum: string | number): PadNode | null => {
    const pad = comp.pads.find(p => String(p.number) === String(pinNum)) || comp.pads[0];
    if (!pad) return null;
    const key = `${comp.instanceId}::${pad.number}`;
    const existing = padNodes.get(key);
    if (existing) return existing;
    const rot = rotateOffset(pad.x, pad.y, comp.pcbRotation);
    const node: PadNode = {
      key,
      x: comp.pcbX + rot.x,
      y: comp.pcbY + rot.y,
      designator: comp.designator,
      pin: pad.number,
    };
    padNodes.set(key, node);
    return node;
  };

  // Group pads by virtual net name / Union-Find across wires and shared Net Tie names
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    if (!parent.has(id)) parent.set(id, id);
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root)!;
    let curr = id;
    while (curr !== root) {
      const nxt = parent.get(curr)!;
      parent.set(curr, root);
      curr = nxt;
    }
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  const wireGroupId = (i: number) => `wire:${i}`;
  const portNetGroupId = (kind: string, label: string) =>
    `net:${kind}:${(label || kind).trim().toUpperCase()}`;

  const wires = project.wires;
  wires.forEach((wire, idx) => {
    const wNode = wireGroupId(idx);
    find(wNode);

    if (wire.fromInstanceId) {
      const fromComp = project.components.find(c => c.instanceId === wire.fromInstanceId);
      if (fromComp) {
        const pn = ensurePadNode(fromComp, wire.fromPin ?? 1);
        if (pn) union(wNode, `pad:${pn.key}`);
      }
    }
    if (wire.toInstanceId) {
      const toComp = project.components.find(c => c.instanceId === wire.toInstanceId);
      if (toComp) {
        const pn = ensurePadNode(toComp, wire.toPin ?? 1);
        if (pn) union(wNode, `pad:${pn.key}`);
      }
    }

    // Connect wire endpoints/segments touching Power Ports or Net Ties of same name
    for (const port of project.powerPorts) {
      if (port.kind === 'NC') continue;
      const pinOff = port.kind === 'PIN' ? rotateOffset(-14, 0, port.rotation || 0) : { x: 0, y: 0 };
      const px = port.x + pinOff.x;
      const py = port.y + pinOff.y;
      const touchesPort = wire.points.some(pt => Math.hypot(pt.x - px, pt.y - py) <= 10) ||
        isPointOnTrace(px, py, wire.points, 8);
      if (touchesPort) {
        const tieKind = port.kind === 'NET_TIE' ? 'NET_TIE' : port.kind;
        if (port.kind === 'NET_TIE' || port.kind === 'VCC' || port.kind === 'GND') {
          union(wNode, portNetGroupId(tieKind, port.label));
        }
      }
    }

    // Check if wire directly snaps to any component schematic pin at its endpoints
    if (wire.points.length >= 2) {
      const ends = [wire.points[0], wire.points[wire.points.length - 1]];
      for (const comp of project.components) {
        for (const pin of comp.pins || []) {
          const sp = getSchPinPos(comp, pin.number);
          if (!sp) continue;
          if (ends.some(ep => Math.hypot(ep.x - sp.x, ep.y - sp.y) <= 8)) {
            const pn = ensurePadNode(comp, pin.number);
            if (pn) union(wNode, `pad:${pn.key}`);
          }
        }
      }
    }
  });

  // Connect intersecting / T-junction schematic wires together
  for (let i = 0; i < wires.length; i++) {
    for (let j = i + 1; j < wires.length; j++) {
      const aPts = wires[i].points;
      const bPts = wires[j].points;
      const touches =
        aPts.some(p => isPointOnTrace(p.x, p.y, bPts, 4.5)) ||
        bPts.some(p => isPointOnTrace(p.x, p.y, aPts, 4.5));
      if (touches) union(wireGroupId(i), wireGroupId(j));
    }
  }

  // Also check if a NET_TIE / VCC / GND symbol sits directly on a component schematic pin
  for (const port of project.powerPorts) {
    if (port.kind !== 'NET_TIE' && port.kind !== 'VCC' && port.kind !== 'GND') continue;
    const grp = portNetGroupId(port.kind, port.label);
    for (const comp of project.components) {
      for (const pin of comp.pins || []) {
        const sp = getSchPinPos(comp, pin.number);
        if (sp && Math.hypot(sp.x - port.x, sp.y - port.y) <= 9) {
          const pn = ensurePadNode(comp, pin.number);
          if (pn) union(grp, `pad:${pn.key}`);
        }
      }
    }
  }

  // Partition all pad nodes by Union-Find root & assign clean net names
  const clusters = new Map<string, { netName: string; pads: PadNode[] }>();
  const wireNamesByRoot = new Map<string, string>();
  wires.forEach((w, idx) => {
    const r = find(wireGroupId(idx));
    if (!wireNamesByRoot.has(r) && w.netName) wireNamesByRoot.set(r, w.netName);
  });
  project.powerPorts.forEach(port => {
    if (port.kind === 'NET_TIE' || port.kind === 'VCC' || port.kind === 'GND') {
      const r = find(portNetGroupId(port.kind, port.label));
      if (port.label) wireNamesByRoot.set(r, port.label);
    }
  });

  padNodes.forEach(node => {
    const r = find(`pad:${node.key}`);
    const entry = clusters.get(r) || {
      netName: wireNamesByRoot.get(r) || `NET_${node.designator}_${node.pin}`,
      pads: [],
    };
    entry.pads.push(node);
    clusters.set(r, entry);
  });

  // Connect pads within each logical net using minimum spanning chain for clean ratsnest lines
  clusters.forEach(({ netName, pads }) => {
    if (pads.length < 2) return;
    const connected = [pads[0]];
    const remaining = pads.slice(1);
    while (remaining.length > 0) {
      let bestFrom = connected[0];
      let bestToIdx = 0;
      let bestD = Infinity;
      for (const c of connected) {
        remaining.forEach((r, idx) => {
          const d = Math.hypot(c.x - r.x, c.y - r.y);
          if (d < bestD) {
            bestD = d;
            bestFrom = c;
            bestToIdx = idx;
          }
        });
      }
      const nextPad = remaining.splice(bestToIdx, 1)[0];
      connected.push(nextPad);
      if (!isNetRoutedOnBoard(bestFrom.x, bestFrom.y, nextPad.x, nextPad.y, project)) {
        links.push({
          netName,
          fromX: bestFrom.x,
          fromY: bestFrom.y,
          toX: nextPad.x,
          toY: nextPad.y,
          fromDesignator: bestFrom.designator,
          fromPin: bestFrom.pin,
          toDesignator: nextPad.designator,
          toPin: nextPad.pin,
        });
      }
    }
  });

  return links;
};

export const exportCsfoProjectFile = (project: PcbProject) => {
  const payload = {
    format: 'CompShare-PCB-CSFO',
    version: '1.0',
    project,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  downloadBlob(blob, `${project.name.replace(/\s+/g, '_')}.csfo`);
};

export const parseCsfoFileText = (text: string): PcbProject | null => {
  try {
    const parsed = JSON.parse(text);
    const candidate = parsed?.project ? parsed.project : parsed;
    if (!candidate || typeof candidate.name !== 'string' || !Array.isArray(candidate.components)) {
      return null;
    }
    return normalizePcbProject(candidate);
  } catch {
    return null;
  }
};

const toGerberCoord = (mm: number) => Math.round((mm + 100) * 10000);

export const exportPcbGerberZip = async (project: PcbProject) => {
  const zip = new JSZip();
  const w = project.setup.boardWidthMm;
  const h = project.setup.boardHeightMm;

  const outlineGerber = [
    '%FSLAX44Y44*%',
    '%MOMM*%',
    '%ADD10C,0.2000*%',
    'G04 CompShare PCB Board Outline*',
    'D10*',
    `X${toGerberCoord(-w / 2)}Y${toGerberCoord(-h / 2)}D02*`,
    `X${toGerberCoord(w / 2)}Y${toGerberCoord(-h / 2)}D01*`,
    `X${toGerberCoord(w / 2)}Y${toGerberCoord(h / 2)}D01*`,
    `X${toGerberCoord(-w / 2)}Y${toGerberCoord(h / 2)}D01*`,
    `X${toGerberCoord(-w / 2)}Y${toGerberCoord(-h / 2)}D01*`,
    'M02*',
  ].join('\n');

  const topCopperLines = [
    '%FSLAX44Y44*%',
    '%MOMM*%',
    '%ADD10C,0.3500*%',
    '%ADD11R,1.2000X0.7000*%',
    'G04 CompShare PCB Top Copper*',
  ];

  const bottomCopperLines = [
    '%FSLAX44Y44*%',
    '%MOMM*%',
    '%ADD10C,0.3500*%',
    'G04 CompShare PCB Bottom Copper*',
  ];

  project.components.forEach(comp => {
    comp.pads.forEach(pad => {
      const r = rotateOffset(pad.x, pad.y, comp.pcbRotation);
      const target = comp.pcbLayer === 'bottom' ? bottomCopperLines : topCopperLines;
      target.push(`D11*`);
      target.push(`X${toGerberCoord(comp.pcbX + r.x)}Y${toGerberCoord(comp.pcbY + r.y)}D03*`);
    });
  });

  project.traces.forEach(tr => {
    const target = tr.layer === 'bottom' ? bottomCopperLines : topCopperLines;
    target.push('D10*');
    tr.points.forEach((pt, idx) => {
      target.push(`X${toGerberCoord(pt.x)}Y${toGerberCoord(pt.y)}${idx === 0 ? 'D02' : 'D01'}*`);
    });
  });

  topCopperLines.push('M02*');
  bottomCopperLines.push('M02*');

  const drillLines = ['M48', 'METRIC,TZ', 'T1C0.400', '%', 'T1'];
  project.vias.forEach(v => {
    drillLines.push(`X${(v.x + 100).toFixed(3)}Y${(v.y + 100).toFixed(3)}`);
  });
  project.components.forEach(c => {
    c.pads
      .filter(p => p.type === 'tht')
      .forEach(p => {
        const r = rotateOffset(p.x, p.y, c.pcbRotation);
        drillLines.push(`X${(c.pcbX + r.x + 100).toFixed(3)}Y${(c.pcbY + r.y + 100).toFixed(3)}`);
      });
  });
  drillLines.push('M30');

  const baseName = project.name.replace(/\s+/g, '_');
  zip.file(`${baseName}-F_Cu.gtl`, topCopperLines.join('\n'));
  zip.file(`${baseName}-B_Cu.gbl`, bottomCopperLines.join('\n'));
  zip.file(`${baseName}-Edge_Cuts.gko`, outlineGerber);
  zip.file(`${baseName}-Drill.drl`, drillLines.join('\n'));
  zip.file(
    'README.txt',
    `CompShare PCB Designer Fabrication Package\nProject: ${project.name}.csfo\nLayers: ${project.setup.layerCount}\nBoard Thickness: ${project.setup.boardThickness}\n`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, `${baseName}_Gerber.zip`);
};

export const exportPcbCsv = (project: PcbProject) => {
  const rows = [
    'Designator,ComponentName,Package,MidX_mm,MidY_mm,Rotation_deg,Layer',
    ...project.components.map(
      c =>
        `"${c.designator}","${c.name}","${c.packageType}",${c.pcbX.toFixed(3)},${c.pcbY.toFixed(
          3
        )},${c.pcbRotation},${c.pcbLayer}`
    ),
  ];
  downloadBlob(
    new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' }),
    `${project.name.replace(/\s+/g, '_')}_PickAndPlace.csv`
  );
};

export const exportPcbBom = (project: PcbProject) => {
  const grouped = new Map<string, { name: string; pkg: string; refs: string[] }>();
  project.components.forEach(c => {
    const key = `${c.name}__${c.packageType}`;
    const entry = grouped.get(key) || { name: c.name, pkg: c.packageType, refs: [] };
    entry.refs.push(c.designator);
    grouped.set(key, entry);
  });

  const rows = ['Item,Quantity,Designators,PartName,Package'];
  let idx = 1;
  grouped.forEach(g => {
    rows.push(`${idx},${g.refs.length},"${g.refs.join(' ')}","${g.name}","${g.pkg}"`);
    idx += 1;
  });

  downloadBlob(
    new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' }),
    `${project.name.replace(/\s+/g, '_')}_BOM.csv`
  );
};

export const exportPcbStepFile = (project: PcbProject) => {
  const thick = parseFloat(project.setup.boardThickness) || 1.6;
  const w = project.setup.boardWidthMm;
  const h = project.setup.boardHeightMm;
  const stepText = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('CompShare PCB Designer 3D Assembly ${project.name}'),'2;1');`,
    `FILE_NAME('${project.name}.step','${new Date().toISOString()}',('CompShare PCB'),('CompShare'),'STEP Writer','CompShare PCB 1.0','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    'ENDSEC;',
    'DATA;',
    `#10=APPLICATION_CONTEXT('automotive_design');`,
    `#20=PRODUCT('${project.name}_PCB','${project.name}','Board ${w}x${h}x${thick}mm',(#10));`,
    ...project.components.map(
      (c, i) =>
        `#${100 + i}=AXIS2_PLACEMENT_3D('${c.designator}_${c.name}',#1${i + 1},$,$);\n#1${
          i + 1
        }=CARTESIAN_POINT('',(${c.pcbX.toFixed(3)},${c.pcbY.toFixed(3)},${thick.toFixed(3)}));`
    ),
    'ENDSEC;',
    'END-ISO-10303-21;',
  ].join('\n');

  downloadBlob(
    new Blob([stepText], { type: 'application/step' }),
    `${project.name.replace(/\s+/g, '_')}_3D.step`
  );
};

export const exportPcbDxfFile = (project: PcbProject) => {
  const hw = project.setup.boardWidthMm / 2;
  const hh = project.setup.boardHeightMm / 2;
  const dxf = [
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    '0',
    'LWPOLYLINE',
    '8',
    'BOARD_OUTLINE',
    '90',
    '4',
    '70',
    '1',
    '10',
    `${-hw}`,
    '20',
    `${-hh}`,
    '10',
    `${hw}`,
    '20',
    `${-hh}`,
    '10',
    `${hw}`,
    '20',
    `${hh}`,
    '10',
    `${-hw}`,
    '20',
    `${hh}`,
    ...project.components.flatMap(c => [
      '0',
      'TEXT',
      '8',
      'SILKSCREEN',
      '10',
      `${c.pcbX.toFixed(2)}`,
      '20',
      `${c.pcbY.toFixed(2)}`,
      '40',
      '1.5',
      '1',
      `${c.designator} (${c.name})`,
    ]),
    '0',
    'ENDSEC',
    '0',
    'EOF',
  ].join('\n');

  downloadBlob(
    new Blob([dxf], { type: 'application/dxf' }),
    `${project.name.replace(/\s+/g, '_')}.dxf`
  );
};

export const exportPcbPdfReport = (project: PcbProject) => {
  const safe = (str: string) => str.replace(/[()\\]/g, ' ');
  const lines = [
    `CompShare PCB Designer Fabrication & Schematic Sheet`,
    `Project File: ${safe(project.name)}.csfo`,
    `Description: ${safe(project.description)}`,
    `Board Size: ${project.setup.boardWidthMm}mm x ${project.setup.boardHeightMm}mm (${project.setup.layerCount} Layers, ${project.setup.boardThickness})`,
    `Components Placed (${project.components.length}):`,
    ...project.components.slice(0, 24).map(
      c => ` - ${safe(c.designator)}: ${safe(c.name)} [${safe(c.packageType)}] at (${c.pcbX.toFixed(1)}, ${c.pcbY.toFixed(1)})mm`
    ),
    `Nets/Wires: ${project.wires.length} | Traces: ${project.traces.length} | Vias: ${project.vias.length}`,
  ];
  const streamText = [
    'BT',
    '/F1 14 Tf',
    '48 760 Td',
    `(${lines[0]}) Tj`,
    '/F1 10 Tf',
    ...lines.slice(1).flatMap(line => ['0 -18 Td', `(${line}) Tj`]),
    'ET',
  ].join('\n');

  const pdfBody = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length ${streamText.length} >> stream
${streamText}
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000900 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
970
%%EOF`;

  downloadBlob(
    new Blob([pdfBody], { type: 'application/pdf' }),
    `${project.name.replace(/\s+/g, '_')}_Documentation.pdf`
  );
};
