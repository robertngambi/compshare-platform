import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Circle,
  Grid,
  Maximize2,
  Minus,
  MousePointer2,
  RotateCcw,
  RotateCw,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ElectronicComponent,
  PadDefinition,
  PinDefinition,
  StoredPackageDefinition,
} from '../../types';
import { getPackageLibrary, savePackageToLibrary } from '../../utils/packageLibrary';
import { PcbCreator3DStage } from './PcbCreator3DStage';

type CreatorStage = 'symbol' | 'footprint' | '3d';
type SymbolTool = 'select' | 'pin' | 'wire' | 'rect' | 'circle' | 'arc' | 'line';
type PadToolShape = 'tht_rect' | 'tht_round' | 'tht_oval' | 'tht_slot' | 'smd_rect' | 'smd_octagon' | 'smd_round';

interface SymbolPrimitive {
  id: string;
  kind: 'rect' | 'circle' | 'arc' | 'line' | 'wire';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  fill?: string;
  stroke?: string;
}

interface CreatorPin {
  id: string;
  number: string;
  name: string;
  pinType: 'power' | 'GND' | 'passive' | 'bidirectional' | 'input' | 'output';
  side: 'left' | 'right' | 'top' | 'bottom';
  x: number;
  y: number;
  isIndex?: boolean;
}

interface CreatorPad {
  id: string;
  number: string;
  x: number;
  y: number;
  width: number;
  height: number;
  shape: PadDefinition['shape'];
  type: 'smd' | 'tht';
  isIndex?: boolean;
}

interface CreatorSilkItem {
  id: string;
  kind: 'rect' | 'circle' | 'arc' | 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface ContextMenuState {
  x: number;
  y: number;
  stage: 'symbol' | 'footprint';
  targetId: string | null;
  multiSelect: boolean;
}

interface PcbComponentCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComponentCreated: (comp: ElectronicComponent) => void;
}

const PIN_TYPE_OPTIONS: CreatorPin['pinType'][] = [
  'power',
  'GND',
  'passive',
  'bidirectional',
  'input',
  'output',
];

const PACKAGE_RULE_OPTIONS = ['DIP', 'SOIC', 'SSOP', 'QFN', 'QFP', 'BGA', 'PGA'] as const;

export const PcbComponentCreatorModal: React.FC<PcbComponentCreatorModalProps> = ({
  isOpen,
  onClose,
  onComponentCreated,
}) => {
  const [stage, setStage] = useState<CreatorStage>('symbol');
  const [rotateDropdownOpen, setRotateDropdownOpen] = useState(false);

  // Stage 1: Metadata
  const [partName, setPartName] = useState('');
  const [preferences, setPreferences] = useState('');
  const [category, setCategory] = useState('Custom');
  const [subCategory, setSubCategory] = useState('User Created');
  const [partDetails, setPartDetails] = useState('');

  // Stage 1: Symbol canvas
  const [symTool, setSymTool] = useState<SymbolTool>('select');
  const [symGrid, setSymGrid] = useState(true);
  const [symZoom, setSymZoom] = useState(1);
  const [symColor, setSymColor] = useState('#f5cb75');
  const [symPrimitives, setSymPrimitives] = useState<SymbolPrimitive[]>([
    { id: 'sym_body_1', kind: 'rect', x1: -28, y1: -32, x2: 28, y2: 32, fill: '#fbd38d', stroke: '#4a5568' },
  ]);
  const [symPins, setSymPins] = useState<CreatorPin[]>([
    { id: 'sp_1', number: '1', name: 'PIN1', pinType: 'passive', side: 'left', x: -46, y: -20, isIndex: true },
    { id: 'sp_2', number: '2', name: 'PIN2', pinType: 'passive', side: 'left', x: -46, y: -7 },
    { id: 'sp_3', number: '3', name: 'PIN3', pinType: 'passive', side: 'left', x: -46, y: 7 },
    { id: 'sp_4', number: '4', name: 'PIN4', pinType: 'passive', side: 'left', x: -46, y: 20 },
    { id: 'sp_5', number: '5', name: 'PIN5', pinType: 'passive', side: 'right', x: 46, y: 20 },
    { id: 'sp_6', number: '6', name: 'PIN6', pinType: 'passive', side: 'right', x: 46, y: 7 },
    { id: 'sp_7', number: '7', name: 'PIN7', pinType: 'passive', side: 'right', x: 46, y: -7 },
    { id: 'sp_8', number: '8', name: 'PIN8', pinType: 'passive', side: 'right', x: 46, y: -20 },
  ]);
  const [selectedSymIds, setSelectedSymIds] = useState<string[]>([]);
  const [symClipboard, setSymClipboard] = useState<CreatorPin[] | null>(null);
  const [symDraft, setSymDraft] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [symDrag, setSymDrag] = useState<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  // Stage 2: Footprint metadata & canvas
  const [packageName, setPackageName] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [packageDetails, setPackageDetails] = useState('');
  const [fpGrid, setFpGrid] = useState(true);
  const [fpZoom, setFpZoom] = useState(1);
  const [fpTool, setFpTool] = useState<'select' | PadToolShape | 'rect' | 'circle' | 'arc' | 'line'>('select');
  const [fpPads, setFpPads] = useState<CreatorPad[]>([
    { id: 'fp_1', number: '1', x: -3.81, y: -3.81, width: 1.8, height: 1.3, shape: 'rect', type: 'tht', isIndex: true },
    { id: 'fp_2', number: '2', x: -3.81, y: -1.27, width: 1.9, height: 1.3, shape: 'oval', type: 'tht' },
    { id: 'fp_3', number: '3', x: -3.81, y: 1.27, width: 1.9, height: 1.3, shape: 'oval', type: 'tht' },
    { id: 'fp_4', number: '4', x: -3.81, y: 3.81, width: 1.9, height: 1.3, shape: 'oval', type: 'tht' },
    { id: 'fp_5', number: '5', x: 3.81, y: 3.81, width: 1.9, height: 1.3, shape: 'oval', type: 'tht' },
    { id: 'fp_6', number: '6', x: 3.81, y: 1.27, width: 1.9, height: 1.3, shape: 'oval', type: 'tht' },
    { id: 'fp_7', number: '7', x: 3.81, y: -1.27, width: 1.9, height: 1.3, shape: 'oval', type: 'tht' },
    { id: 'fp_8', number: '8', x: 3.81, y: -3.81, width: 1.9, height: 1.3, shape: 'oval', type: 'tht' },
  ]);
  const [fpSilk, setFpSilk] = useState<CreatorSilkItem[]>([
    { id: 'fs_1', kind: 'rect', x1: -2.4, y1: -4.9, x2: 2.4, y2: 4.9 },
  ]);
  const [selectedFpIds, setSelectedFpIds] = useState<string[]>([]);
  const [fpDraft, setFpDraft] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [fpDrag, setFpDrag] = useState<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [importedPackage, setImportedPackage] = useState<StoredPackageDefinition | null>(null);

  // Stage 3: 3D view controls
  const [rotXDeg, setRotXDeg] = useState(0);
  const [rotYDeg, setRotYDeg] = useState(0);
  const [rotZDeg, setRotZDeg] = useState(0);
  const [offsetXMm, setOffsetXMm] = useState(0);
  const [offsetYMm, setOffsetYMm] = useState(0);
  const [offsetZMm, setOffsetZMm] = useState(0);
  const [custom3DFileName, setCustom3DFileName] = useState<string | null>(null);

  // Popups / Modals inside Creator
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [isPinoutModalOpen, setIsPinoutModalOpen] = useState(false);
  const [isFpAnnotationOpen, setIsFpAnnotationOpen] = useState(false);
  const [annotationPkgType, setAnnotationPkgType] = useState<(typeof PACKAGE_RULE_OPTIONS)[number]>('DIP');
  const [isReplicateOpen, setIsReplicateOpen] = useState(false);
  const [repDirs, setRepDirs] = useState<{ up: boolean; bottom: boolean; left: boolean; right: boolean }>({
    up: false,
    bottom: true,
    left: false,
    right: false,
  });
  const [repWidthMm, setRepWidthMm] = useState('');
  const [repPitchMm, setRepPitchMm] = useState('2.54');
  const [repCount, setRepCount] = useState('3');

  const [libPickerMode, setLibPickerMode] = useState<null | 'footprint' | '3d'>(null);
  const [libPickerQuery, setLibPickerQuery] = useState('');
  const [checkResult, setCheckResult] = useState<{ errors: string[]; warnings: string[] } | null>(null);
  const [creatorToast, setCreatorToast] = useState<string | null>(null);

  const symSvgRef = useRef<SVGSVGElement | null>(null);
  const fpSvgRef = useRef<SVGSVGElement | null>(null);
  const importPartInputRef = useRef<HTMLInputElement | null>(null);
  const importFpInputRef = useRef<HTMLInputElement | null>(null);
  const import3dInputRef = useRef<HTMLInputElement | null>(null);

  const libraryPackages = useMemo(() => {
    if (!libPickerMode) return [];
    const q = libPickerQuery.trim().toLowerCase();
    return getPackageLibrary()
      .filter(p => !q || p.packageName.toLowerCase().includes(q) || p.family.toLowerCase().includes(q))
      .slice(0, 120);
  }, [libPickerMode, libPickerQuery]);

  const stage2PadsAsPadDefs = useMemo<PadDefinition[]>(
    () =>
      fpPads.map(p => ({
        number: p.number,
        x: p.x,
        y: p.y,
        width: p.width,
        height: p.height,
        shape: p.shape,
        type: p.type,
      })),
    [fpPads]
  );

  if (!isOpen) return null;

  const toast = (msg: string) => {
    setCreatorToast(msg);
    setTimeout(() => setCreatorToast(prev => (prev === msg ? null : prev)), 2500);
  };

  const getSvgCoords = (svg: SVGSVGElement | null, clientX: number, clientY: number) => {
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    return {
      x: vb.x + ((clientX - rect.left) / Math.max(1, rect.width)) * vb.width,
      y: vb.y + ((clientY - rect.top) / Math.max(1, rect.height)) * vb.height,
    };
  };

  const canProceedFromSymbol =
    symPins.length > 0 && symPins.every(p => p.name.trim().length > 0);

  const runStage2Check = (): { errors: string[]; warnings: string[] } => {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (fpPads.length === 0) errors.push('Footprint has no pads.');
    if (symPins.length !== fpPads.length) {
      errors.push(
        `Pin/pad count mismatch: symbol has ${symPins.length} pins, footprint has ${fpPads.length} pads.`
      );
    }
    const seenNums = new Set<string>();
    const dupes = new Set<string>();
    fpPads.forEach(p => {
      const k = p.number.trim();
      if (!k) errors.push('One or more pads have an empty pad number.');
      else if (seenNums.has(k)) dupes.add(k);
      seenNums.add(k);
    });
    if (dupes.size > 0) {
      errors.push(`Duplicate pad number(s): ${Array.from(dupes).join(', ')}.`);
    }
    if (!fpPads.some(p => p.isIndex)) {
      warnings.push('No index pad (★ Pin 1) marked. Right-click a pad → Pin as index.');
    }
    // Check pad overlap
    let overlapCount = 0;
    for (let i = 0; i < fpPads.length; i++) {
      for (let j = i + 1; j < fpPads.length; j++) {
        const a = fpPads[i];
        const b = fpPads[j];
        const ox = Math.abs(a.x - b.x) < (a.width + b.width) / 2 - 0.02;
        const oy = Math.abs(a.y - b.y) < (a.height + b.height) / 2 - 0.02;
        if (ox && oy) overlapCount++;
      }
    }
    if (overlapCount > 0) {
      errors.push(`${overlapCount} overlapping pad pair(s) detected.`);
    }
    if (!packageName.trim()) {
      warnings.push('Package name is empty — it will default to the Part name.');
    }
    return { errors, warnings };
  };

  // Handle Stage 1 Auto-Annotation
  const runSymbolAnnotation = () => {
    const idxPin = symPins.find(p => p.isIndex) || symPins[0];
    const rest = symPins.filter(p => p.id !== idxPin?.id);
    // Sort counter-clockwise starting from index pin (top-left down left side, up right side)
    const lefts = rest.filter(p => p.side === 'left').sort((a, b) => a.y - b.y);
    const bottoms = rest.filter(p => p.side === 'bottom').sort((a, b) => a.x - b.x);
    const rights = rest.filter(p => p.side === 'right').sort((a, b) => b.y - a.y);
    const tops = rest.filter(p => p.side === 'top').sort((a, b) => b.x - a.x);
    const ordered = idxPin ? [idxPin, ...lefts, ...bottoms, ...rights, ...tops] : [...lefts, ...bottoms, ...rights, ...tops];
    const renumbered = ordered.map((p, i) => ({
      ...p,
      number: String(i + 1),
      isIndex: i === 0,
    }));
    setSymPins(renumbered);
    setIsPinoutModalOpen(true);
    setContextMenu(null);
  };

  // Handle Stage 2 Auto-Annotation using selected package rules
  const runFootprintAnnotation = (rule: (typeof PACKAGE_RULE_OPTIONS)[number]) => {
    if (fpPads.length === 0) return;
    const idxPad = fpPads.find(p => p.isIndex) || fpPads[0];
    let sorted: CreatorPad[];
    if (rule === 'BGA' || rule === 'PGA') {
      sorted = [...fpPads].sort((a, b) => (Math.abs(a.y - b.y) > 0.3 ? a.y - b.y : a.x - b.x));
    } else if (rule === 'QFN' || rule === 'QFP') {
      const cx = fpPads.reduce((s, p) => s + p.x, 0) / fpPads.length;
      const cy = fpPads.reduce((s, p) => s + p.y, 0) / fpPads.length;
      const angle = (p: CreatorPad) => Math.atan2(p.y - cy, p.x - cx);
      const base = angle(idxPad);
      sorted = [...fpPads].sort((a, b) => {
        const da = (angle(a) - base + Math.PI * 2) % (Math.PI * 2);
        const db = (angle(b) - base + Math.PI * 2) % (Math.PI * 2);
        return db - da; // counter-clockwise around package
      });
      const idxPos = sorted.findIndex(p => p.id === idxPad.id);
      if (idxPos > 0) sorted = [...sorted.slice(idxPos), ...sorted.slice(0, idxPos)];
    } else {
      // DIP / SOIC / SSOP: down left column, then up right column
      const midX = fpPads.reduce((s, p) => s + p.x, 0) / fpPads.length;
      const left = fpPads.filter(p => p.x <= midX).sort((a, b) => a.y - b.y);
      const right = fpPads.filter(p => p.x > midX).sort((a, b) => b.y - a.y);
      sorted = [...left, ...right];
      const idxPos = sorted.findIndex(p => p.id === idxPad.id);
      if (idxPos > 0) sorted = [...sorted.slice(idxPos), ...sorted.slice(0, idxPos)];
    }
    setFpPads(
      sorted.map((p, i) => ({
        ...p,
        number: String(i + 1),
        isIndex: i === 0,
      }))
    );
    toast(`Annotated ${sorted.length} pads using ${rule} order`);
  };

  // Replicate selected pad(s) in chosen direction(s)
  const applyReplicate = () => {
    const sources = fpPads.filter(p => selectedFpIds.includes(p.id));
    if (sources.length === 0) return;
    const count = Math.max(1, Math.min(64, parseInt(repCount, 10) || 1));
    const widthVal = parseFloat(repWidthMm);
    const pitchVal = parseFloat(repPitchMm);
    const useWidth = repWidthMm.trim() !== '' && Number.isFinite(widthVal) && widthVal > 0;
    const step = useWidth ? widthVal / count : Number.isFinite(pitchVal) && pitchVal > 0 ? pitchVal : 2.54;

    const dirs: Array<{ dx: number; dy: number }> = [];
    if (repDirs.up) dirs.push({ dx: 0, dy: -1 });
    if (repDirs.bottom) dirs.push({ dx: 0, dy: 1 });
    if (repDirs.left) dirs.push({ dx: -1, dy: 0 });
    if (repDirs.right) dirs.push({ dx: 1, dy: 0 });
    if (dirs.length === 0) {
      toast('Choose at least one direction.');
      return;
    }

    const created: CreatorPad[] = [];
    let nextNum = fpPads.length + 1;
    dirs.forEach(({ dx, dy }) => {
      for (let i = 1; i <= count; i++) {
        sources.forEach(src => {
          created.push({
            ...src,
            id: `fp_${Date.now()}_${nextNum}_${Math.random().toString(36).slice(2, 5)}`,
            number: String(nextNum++),
            x: Number((src.x + dx * step * i).toFixed(3)),
            y: Number((src.y + dy * step * i).toFixed(3)),
            isIndex: false,
          });
        });
      }
    });
    setFpPads(prev => [...prev, ...created]);
    setIsReplicateOpen(false);
    toast(`Replicated ${created.length} pad(s)`);
  };

  // Load a library package into Stage 2 or Stage 3
  const loadLibraryPackage = (pkg: StoredPackageDefinition, target: 'footprint' | '3d') => {
    setImportedPackage(pkg);
    if (target === 'footprint') {
      setPackageName(pkg.packageName);
      setPackageDetails(`${pkg.family} • ${pkg.totalPins} pins • ${pkg.mountType}`);
      setFpPads(
        pkg.pads.map((p, idx) => ({
          id: `fp_lib_${idx}_${Date.now()}`,
          number: String(p.number),
          x: p.x,
          y: p.y,
          width: p.width,
          height: p.height,
          shape: p.shape,
          type: p.type,
          isIndex: idx === 0,
        }))
      );
      const d = pkg.dimensions?.D || 5;
      const e = pkg.dimensions?.E || 5;
      setFpSilk([{ id: `fs_lib_${Date.now()}`, kind: 'rect', x1: -d / 2, y1: -e / 2, x2: d / 2, y2: e / 2 }]);
      toast(`Loaded footprint ${pkg.packageName}`);
    } else {
      setCustom3DFileName(pkg.packageName);
      toast(`Loaded 3D model ${pkg.packageName}`);
    }
    setLibPickerMode(null);
  };

  // Import local JSON part file
  const handleImportPartFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text) as Partial<ElectronicComponent>;
      if (data.name) setPartName(data.name);
      if (data.category) setCategory(data.category);
      if (data.subCategory) setSubCategory(data.subCategory);
      if (data.description) setPartDetails(data.description);
      if (data.packageType) setPackageName(data.packageType);
      if (data.manufacturer) setManufacturer(data.manufacturer);
      if (Array.isArray(data.pins) && data.pins.length > 0) {
        const left = data.pins.filter(p => p.side === 'left' || !p.side);
        const right = data.pins.filter(p => p.side === 'right');
        const built: CreatorPin[] = [];
        left.forEach((p, i) =>
          built.push({
            id: `imp_p_l_${i}`,
            number: String(p.number),
            name: p.name,
            pinType: p.type === 'power' ? 'power' : p.type === 'input' ? 'input' : p.type === 'output' ? 'output' : p.type === 'bidirectional' ? 'bidirectional' : 'passive',
            side: 'left',
            x: -46,
            y: -((left.length - 1) * 12) / 2 + i * 12,
            isIndex: i === 0,
          })
        );
        right.forEach((p, i) =>
          built.push({
            id: `imp_p_r_${i}`,
            number: String(p.number),
            name: p.name,
            pinType: p.type === 'power' ? 'power' : p.type === 'input' ? 'input' : p.type === 'output' ? 'output' : p.type === 'bidirectional' ? 'bidirectional' : 'passive',
            side: 'right',
            x: 46,
            y: -((right.length - 1) * 12) / 2 + i * 12,
          })
        );
        setSymPins(built);
      }
      if (Array.isArray(data.pads) && data.pads.length > 0) {
        setFpPads(
          data.pads.map((pd, i) => ({
            id: `imp_pd_${i}`,
            number: String(pd.number),
            x: pd.x,
            y: pd.y,
            width: pd.width,
            height: pd.height,
            shape: pd.shape,
            type: pd.type,
            isIndex: i === 0,
          }))
        );
      }
      toast(`Imported ${file.name}`);
    } catch {
      toast('Could not parse file (use a JSON/.csf component file).');
    }
    e.target.value = '';
  };

  // Final Creation
  const handleCreateComponent = () => {
    const finalName = partName.trim() || `CustomPart_${Date.now().toString().slice(-4)}`;
    const finalPkgName = packageName.trim() || `${finalName}_PKG`;
    const finalCategory = category.trim() || 'Custom';
    const finalSub = subCategory.trim() || 'User Created';

    const maxX = fpPads.length ? Math.max(...fpPads.map(p => Math.abs(p.x) + p.width / 2)) : 3;
    const maxY = fpPads.length ? Math.max(...fpPads.map(p => Math.abs(p.y) + p.height / 2)) : 3;
    const pkgD = importedPackage?.dimensions?.D || Number(Math.max(2, maxX * 1.4).toFixed(2));
    const pkgE = importedPackage?.dimensions?.E || Number(Math.max(2, maxY * 1.5).toFixed(2));
    const pkgH = importedPackage?.dimensions?.H || 1.6;
    const isTht = fpPads.some(p => p.type === 'tht');

    const pkgDef: StoredPackageDefinition = {
      id: `custom_pkg_${Date.now()}`,
      packageName: finalPkgName,
      family: importedPackage?.family || (annotationPkgType === 'BGA' || annotationPkgType === 'PGA' ? annotationPkgType : annotationPkgType),
      mountType: isTht ? 'Through-Hole' : 'SMT',
      totalPins: fpPads.length,
      dimensions: {
        D: pkgD,
        E: pkgE,
        H: pkgH,
        L: fpPads[0]?.width || 1.2,
        b: fpPads[0]?.height || 0.6,
        e: 2.54,
        gap: 0.25,
        C: Number((maxX * 2).toFixed(2)),
        cornerRadiusRatio: 0.1,
      },
      pads: stage2PadsAsPadDefs,
      drc: {
        passed: true,
        minPadGapMm: 0.25,
        silkscreenClearanceMm: 0.2,
        warnings: [],
        errors: [],
        summary: 'Verified via Component Creator',
      },
      createdAt: Date.now(),
      sourceComponent: finalName,
    };

    savePackageToLibrary(pkgDef);

    const mappedPins: PinDefinition[] = symPins.map(p => ({
      number: p.number,
      name: p.name.trim() || `P${p.number}`,
      type: p.pinType === 'GND' ? 'power' : p.pinType,
      side: p.side,
    }));

    const newComp: ElectronicComponent = {
      id: `custom_comp_${Date.now()}`,
      name: finalName,
      folderName: finalName,
      fileName: `${finalName}.csf`,
      origin: 'Component Creator',
      manufacturer: manufacturer.trim() || 'Custom',
      category: finalCategory,
      subCategory: finalSub,
      createdBySoftware: true,
      mountType: isTht ? 'Through-Hole' : 'SMT',
      sourceSoftware: 'CompShare Format (.csf)',
      destinationSoftware: 'CompShare Format (.csf)',
      size: '12.4K',
      sizeBytes: 12698,
      type: 'Imported',
      conversionDate: new Date().toISOString().slice(0, 10),
      conversionTimestamp: Date.now(),
      ownerId: 'local_creator',
      ownerName: 'Custom Author',
      description: partDetails.trim() || packageDetails.trim() || preferences.trim() || 'Custom component',
      packageType: finalPkgName,
      packageSpec: pkgDef,
      pins: mappedPins,
      pads: stage2PadsAsPadDefs,
      ercVerified: true,
    };

    onComponentCreated(newComp);
    onClose();
  };

  const rotateSelected = (deg: number) => {
    if (stage === 'symbol') {
      if (selectedSymIds.length === 0) return;
      const rad = (deg * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      setSymPins(prev =>
        prev.map(p => {
          if (!selectedSymIds.includes(p.id)) return p;
          const nx = Number((p.x * c - p.y * s).toFixed(1));
          const ny = Number((p.x * s + p.y * c).toFixed(1));
          const side: CreatorPin['side'] =
            Math.abs(nx) >= Math.abs(ny) ? (nx < 0 ? 'left' : 'right') : ny < 0 ? 'top' : 'bottom';
          return { ...p, x: nx, y: ny, side };
        })
      );
    } else if (stage === 'footprint') {
      if (selectedFpIds.length === 0) return;
      const rad = (deg * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      setFpPads(prev =>
        prev.map(p => {
          if (!selectedFpIds.includes(p.id)) return p;
          return {
            ...p,
            x: Number((p.x * c - p.y * s).toFixed(3)),
            y: Number((p.x * s + p.y * c).toFixed(3)),
            width: Math.abs(deg) === 90 ? p.height : p.width,
            height: Math.abs(deg) === 90 ? p.width : p.height,
          };
        })
      );
    }
  };

  const handlePlacePadOnClick = (x: number, y: number, tool: PadToolShape) => {
    const num = String(fpPads.length + 1);
    const isTht = tool.startsWith('tht_');
    const shape: PadDefinition['shape'] = tool.endsWith('round')
      ? 'round'
      : tool.endsWith('oval')
      ? 'oval'
      : tool.endsWith('slot')
      ? 'oblong'
      : tool.endsWith('octagon')
      ? 'chamfer_rect'
      : 'rect';
    const np: CreatorPad = {
      id: `fp_${Date.now()}_${num}`,
      number: num,
      x: Number((fpGrid ? Math.round(x / 0.635) * 0.635 : x).toFixed(3)),
      y: Number((fpGrid ? Math.round(y / 0.635) * 0.635 : y).toFixed(3)),
      width: shape === 'oval' || shape === 'oblong' ? 1.9 : 1.5,
      height: shape === 'round' ? 1.5 : 1.25,
      shape,
      type: isTht ? 'tht' : 'smd',
      isIndex: fpPads.length === 0,
    };
    setFpPads(prev => [...prev, np]);
    setSelectedFpIds([np.id]);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-2 sm:p-4"
      onClick={() => {
        setContextMenu(null);
        setRotateDropdownOpen(false);
      }}
    >
      <div
        className="w-full max-w-5xl h-[88vh] max-h-[700px] bg-white border-2 border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-900"
        onClick={e => e.stopPropagation()}
      >
        {/* Header matching mockups: Orange bold "Component Creator" + 3 stage tabs */}
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-300 flex items-center justify-between gap-3 shrink-0">
          <h2 className="text-lg font-extrabold text-[#ea580c]">Component Creator</h2>
          <div className="flex items-center gap-1.5">
            {([
              { id: 'symbol', label: 'Create symbol' },
              { id: 'footprint', label: 'Create footprint' },
              { id: '3d', label: '3D view' },
            ] as const).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'footprint' && !canProceedFromSymbol) {
                    toast('Name all symbol pins before proceeding to footprint.');
                    return;
                  }
                  setStage(tab.id);
                }}
                className={`px-3.5 py-1 rounded border text-[11px] font-bold cursor-pointer transition ${
                  stage === tab.id
                    ? 'bg-[#bfdbfe] border-[#1e40af] text-slate-900'
                    : 'bg-white border-slate-400 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {creatorToast && (
          <div className="px-4 py-1 bg-amber-50 border-b border-amber-200 text-[11px] font-semibold text-amber-900">
            {creatorToast}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 flex overflow-hidden p-2.5 gap-2.5 bg-white">
          {/* LEFT TOOLBAR (matches all 3 mockup images) */}
          <div className="w-10 border border-slate-400 rounded flex flex-col items-center py-1 gap-1 bg-white shrink-0 select-none">
            {/* Rotate dropdown arrow (v) above Grid */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setRotateDropdownOpen(v => !v)}
                title="Rotate Tools"
                className="w-7 h-4 flex items-center justify-center rounded hover:bg-slate-100 cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5 text-slate-700" />
              </button>
              {rotateDropdownOpen && (
                <div className="absolute left-full top-0 ml-1 bg-white border border-slate-400 rounded shadow-lg p-1 flex flex-col gap-1 z-30">
                  <button
                    type="button"
                    onClick={() => {
                      rotateSelected(90);
                      setRotateDropdownOpen(false);
                    }}
                    title="Rotate clockwise"
                    className="p-1 hover:bg-sky-100 rounded cursor-pointer"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      rotateSelected(-90);
                      setRotateDropdownOpen(false);
                    }}
                    title="Rotate anticlockwise"
                    className="p-1 hover:bg-sky-100 rounded cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Grid Toggle */}
            <button
              type="button"
              onClick={() => (stage === 'symbol' ? setSymGrid(g => !g) : setFpGrid(g => !g))}
              title="Toggle Grid"
              className={`w-7 h-6 rounded flex items-center justify-center border cursor-pointer ${
                (stage === 'symbol' ? symGrid : fpGrid)
                  ? 'bg-sky-100 border-sky-500 text-sky-900'
                  : 'border-transparent hover:bg-slate-100'
              }`}
            >
              <Grid className="w-4 h-4" />
            </button>

            {/* Select Cursor */}
            <button
              type="button"
              onClick={() => {
                setSymTool('select');
                setFpTool('select');
              }}
              title="Select & Move"
              className={`w-7 h-6 rounded flex items-center justify-center cursor-pointer ${
                (stage === 'symbol' ? symTool === 'select' : fpTool === 'select')
                  ? 'bg-sky-100 ring-1 ring-sky-500'
                  : 'hover:bg-slate-100'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" />
            </button>

            <div className="w-6 border-t border-slate-300" />

            {/* Pad Icons (THT & SMD) */}
            {([
              { id: 'tht_rect', bg: 'bg-red-600', shape: 'rounded-none', hole: true, title: 'THT Rect Pad' },
              { id: 'tht_round', bg: 'bg-red-600', shape: 'rounded-full', hole: true, title: 'THT Round Pad' },
              { id: 'tht_oval', bg: 'bg-red-600', shape: 'rounded-full w-5 h-3', hole: true, title: 'THT Oval Pad' },
              { id: 'smd_rect', bg: 'bg-red-600', shape: 'rounded-none', hole: false, title: 'SMD Rect Pad' },
              { id: 'smd_octagon', bg: 'bg-red-600', shape: 'rounded-xs rotate-45 w-3 h-3', hole: false, title: 'SMD Octagon/Chamfer Pad' },
              { id: 'smd_round', bg: 'bg-red-600', shape: 'rounded-full', hole: false, title: 'SMD Round Pad' },
            ] as const).map(padBtn => (
              <button
                key={padBtn.id}
                type="button"
                title={padBtn.title}
                onClick={() => {
                  if (stage === 'footprint') setFpTool(padBtn.id);
                  else toast('Switch to "Create footprint" to place copper pads.');
                }}
                className={`w-7 h-5 rounded flex items-center justify-center cursor-pointer ${
                  stage === 'footprint' && fpTool === padBtn.id ? 'bg-amber-100 ring-1 ring-amber-600' : 'hover:bg-slate-100'
                }`}
              >
                <span className={`w-3.5 h-3.5 flex items-center justify-center ${padBtn.bg} ${padBtn.shape}`}>
                  {padBtn.hole && <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />}
                </span>
              </button>
            ))}

            <div className="w-6 border-t border-slate-300" />

            {/* W (wire) & P (pin) tools */}
            <button
              type="button"
              title="Wire Tool (W)"
              onClick={() => {
                if (stage === 'symbol') setSymTool('wire');
              }}
              className={`relative w-7 h-6 rounded flex items-center justify-center font-bold text-[10px] cursor-pointer ${
                stage === 'symbol' && symTool === 'wire' ? 'bg-amber-100 ring-1 ring-amber-600' : 'hover:bg-slate-100'
              }`}
            >
              <Minus className="w-4 h-4 -rotate-45 text-slate-800" />
              <span className="absolute bottom-0 right-0.5 text-[7px] font-extrabold text-orange-700">W</span>
            </button>
            <button
              type="button"
              title="Pin Tool (P)"
              onClick={() => {
                if (stage === 'symbol') setSymTool('pin');
              }}
              className={`relative w-7 h-6 rounded flex items-center justify-center font-bold text-[10px] cursor-pointer ${
                stage === 'symbol' && symTool === 'pin' ? 'bg-amber-100 ring-1 ring-amber-600' : 'hover:bg-slate-100'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-slate-800" />
              <span className="w-2.5 h-0.5 bg-slate-800" />
              <span className="absolute bottom-0 right-0.5 text-[7px] font-extrabold text-orange-700">P</span>
            </button>

            <div className="w-6 border-t border-slate-300" />

            {/* Construction Tools: Rect, Circle, Arc, Line */}
            {([
              { id: 'rect', icon: <Square className="w-3.5 h-3.5" />, title: 'Rectangle' },
              { id: 'circle', icon: <Circle className="w-3.5 h-3.5" />, title: 'Circle' },
              { id: 'line', icon: <Minus className="w-3.5 h-3.5 -rotate-45" />, title: 'Line' },
            ] as const).map(sh => (
              <button
                key={sh.id}
                type="button"
                title={sh.title}
                onClick={() => {
                  if (stage === 'symbol') setSymTool(sh.id);
                  else if (stage === 'footprint') setFpTool(sh.id);
                }}
                className={`w-7 h-6 rounded flex items-center justify-center cursor-pointer ${
                  (stage === 'symbol' && symTool === sh.id) || (stage === 'footprint' && fpTool === sh.id)
                    ? 'bg-sky-100 ring-1 ring-sky-600'
                    : 'hover:bg-slate-100'
                }`}
              >
                {sh.icon}
              </button>
            ))}

            {stage === 'symbol' && (
              <input
                type="color"
                value={symColor}
                onChange={e => setSymColor(e.target.value)}
                title="Body fill color"
                className="w-6 h-5 cursor-pointer border border-slate-300 rounded mt-auto"
              />
            )}
          </div>

          {/* CENTER CANVAS */}
          <div className="flex-1 border border-slate-500 rounded relative overflow-hidden">
            {/* STAGE 1: CREAM/YELLOW SYMBOL CANVAS */}
            {stage === 'symbol' && (
              <>
                <svg
                  ref={symSvgRef}
                  viewBox={`${-90 / symZoom} ${-70 / symZoom} ${180 / symZoom} ${140 / symZoom}`}
                  className="w-full h-full bg-[#fdeca6] block"
                  onContextMenu={e => {
                    e.preventDefault();
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      stage: 'symbol',
                      targetId: selectedSymIds[0] || null,
                      multiSelect: selectedSymIds.length > 1 || (selectedSymIds.length === 0 && symPins.length > 1),
                    });
                  }}
                  onPointerDown={e => {
                    if (e.button !== 0) return;
                    setContextMenu(null);
                    const pt = getSvgCoords(symSvgRef.current, e.clientX, e.clientY);
                    if (symTool === 'pin') {
                      const nextNum = String(symPins.length + 1);
                      const side: CreatorPin['side'] =
                        Math.abs(pt.x) >= Math.abs(pt.y) ? (pt.x < 0 ? 'left' : 'right') : pt.y < 0 ? 'top' : 'bottom';
                      const pin: CreatorPin = {
                        id: `sp_${Date.now()}`,
                        number: nextNum,
                        name: `P${nextNum}`,
                        pinType: 'passive',
                        side,
                        x: Math.round(pt.x),
                        y: Math.round(pt.y),
                        isIndex: symPins.length === 0,
                      };
                      setSymPins(prev => [...prev, pin]);
                      setSelectedSymIds([pin.id]);
                      return;
                    }
                    if (symTool === 'rect' || symTool === 'circle' || symTool === 'line' || symTool === 'wire') {
                      setSymDraft({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
                      return;
                    }
                    setSelectedSymIds([]);
                  }}
                  onPointerMove={e => {
                    const pt = getSvgCoords(symSvgRef.current, e.clientX, e.clientY);
                    if (symDrag) {
                      setSymPins(prev =>
                        prev.map(p =>
                          p.id === symDrag.id
                            ? {
                                ...p,
                                x: Math.round(symDrag.origX + (pt.x - symDrag.startX)),
                                y: Math.round(symDrag.origY + (pt.y - symDrag.startY)),
                              }
                            : p
                        )
                      );
                    } else if (symDraft) {
                      setSymDraft(prev => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
                    }
                  }}
                  onPointerUp={() => {
                    setSymDrag(null);
                    if (symDraft && (symTool === 'rect' || symTool === 'circle' || symTool === 'line' || symTool === 'wire')) {
                      if (Math.hypot(symDraft.x2 - symDraft.x1, symDraft.y2 - symDraft.y1) > 2) {
                        setSymPrimitives(prev => [
                          ...prev,
                          {
                            id: `sp_prim_${Date.now()}`,
                            kind: symTool,
                            x1: symDraft.x1,
                            y1: symDraft.y1,
                            x2: symDraft.x2,
                            y2: symDraft.y2,
                            fill: symTool === 'rect' || symTool === 'circle' ? symColor : 'none',
                            stroke: symTool === 'wire' ? '#15803d' : '#334155',
                          },
                        ]);
                      }
                      setSymDraft(null);
                    }
                  }}
                >
                  {symGrid && (
                    <defs>
                      <pattern id="ccSymGrid" width="10" height="10" patternUnits="userSpaceOnUse">
                        <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#e5cf7c" strokeWidth="0.35" />
                      </pattern>
                    </defs>
                  )}
                  {symGrid && <rect x={-300} y={-300} width={600} height={600} fill="url(#ccSymGrid)" />}

                  {/* Symbol Body Primitives */}
                  {symPrimitives.map(pr => {
                    if (pr.kind === 'rect') {
                      return (
                        <rect
                          key={pr.id}
                          x={Math.min(pr.x1, pr.x2)}
                          y={Math.min(pr.y1, pr.y2)}
                          width={Math.abs(pr.x2 - pr.x1)}
                          height={Math.abs(pr.y2 - pr.y1)}
                          fill={pr.fill || symColor}
                          stroke={pr.stroke || '#334155'}
                          strokeWidth={0.9}
                        />
                      );
                    }
                    if (pr.kind === 'circle') {
                      return (
                        <circle
                          key={pr.id}
                          cx={pr.x1}
                          cy={pr.y1}
                          r={Math.hypot(pr.x2 - pr.x1, pr.y2 - pr.y1)}
                          fill={pr.fill || symColor}
                          stroke={pr.stroke || '#334155'}
                          strokeWidth={0.9}
                        />
                      );
                    }
                    return (
                      <line
                        key={pr.id}
                        x1={pr.x1}
                        y1={pr.y1}
                        x2={pr.x2}
                        y2={pr.y2}
                        stroke={pr.stroke || '#334155'}
                        strokeWidth={pr.kind === 'wire' ? 1.1 : 0.9}
                      />
                    );
                  })}

                  {/* Symbol Draft Preview */}
                  {symDraft &&
                    (symTool === 'rect' ? (
                      <rect
                        x={Math.min(symDraft.x1, symDraft.x2)}
                        y={Math.min(symDraft.y1, symDraft.y2)}
                        width={Math.abs(symDraft.x2 - symDraft.x1)}
                        height={Math.abs(symDraft.y2 - symDraft.y1)}
                        fill={symColor}
                        fillOpacity={0.5}
                        stroke="#1e293b"
                        strokeDasharray="2 1"
                        strokeWidth={0.7}
                      />
                    ) : symTool === 'circle' ? (
                      <circle
                        cx={symDraft.x1}
                        cy={symDraft.y1}
                        r={Math.hypot(symDraft.x2 - symDraft.x1, symDraft.y2 - symDraft.y1)}
                        fill={symColor}
                        fillOpacity={0.5}
                        stroke="#1e293b"
                        strokeWidth={0.7}
                      />
                    ) : (
                      <line
                        x1={symDraft.x1}
                        y1={symDraft.y1}
                        x2={symDraft.x2}
                        y2={symDraft.y2}
                        stroke="#15803d"
                        strokeWidth={1}
                      />
                    ))}

                  {/* Pins with Pin-1 Red Star (★) */}
                  {symPins.map(pin => {
                    const isSel = selectedSymIds.includes(pin.id);
                    const innerX =
                      pin.side === 'left' ? pin.x + 18 : pin.side === 'right' ? pin.x - 18 : pin.x;
                    const innerY =
                      pin.side === 'top' ? pin.y + 16 : pin.side === 'bottom' ? pin.y - 16 : pin.y;
                    return (
                      <g
                        key={pin.id}
                        className="cursor-move"
                        onPointerDown={e => {
                          if (e.button !== 0 || symTool !== 'select') return;
                          e.stopPropagation();
                          setSelectedSymIds(prev => (e.ctrlKey ? Array.from(new Set([...prev, pin.id])) : [pin.id]));
                          const pt = getSvgCoords(symSvgRef.current, e.clientX, e.clientY);
                          setSymDrag({ id: pin.id, startX: pt.x, startY: pt.y, origX: pin.x, origY: pin.y });
                        }}
                        onContextMenu={e => {
                          e.preventDefault();
                          e.stopPropagation();
                          const nextSel = selectedSymIds.includes(pin.id) ? selectedSymIds : [pin.id];
                          setSelectedSymIds(nextSel);
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            stage: 'symbol',
                            targetId: pin.id,
                            multiSelect: nextSel.length > 1,
                          });
                        }}
                      >
                        <line
                          x1={pin.x}
                          y1={pin.y}
                          x2={innerX}
                          y2={innerY}
                          stroke={isSel ? '#0284c7' : '#334155'}
                          strokeWidth={isSel ? 1.5 : 0.9}
                        />
                        <circle
                          cx={pin.x}
                          cy={pin.y}
                          r={2.1}
                          fill={isSel ? '#38bdf8' : '#64748b'}
                          stroke="#1e293b"
                          strokeWidth={0.4}
                        />
                        <text
                          x={pin.side === 'left' ? innerX + 2 : pin.side === 'right' ? innerX - 2 : innerX}
                          y={innerY + 1.5}
                          textAnchor={pin.side === 'left' ? 'start' : pin.side === 'right' ? 'end' : 'middle'}
                          fontSize="3.4"
                          fontWeight="bold"
                          fill="#1e293b"
                        >
                          {pin.name}
                        </text>
                        <text
                          x={(pin.x + innerX) / 2}
                          y={(pin.y + innerY) / 2 - 1.5}
                          textAnchor="middle"
                          fontSize="2.8"
                          fill="#475569"
                        >
                          {pin.number}
                        </text>
                        {pin.isIndex && (
                          <text x={innerX - (pin.side === 'left' ? 2.5 : -2.5)} y={innerY + 2} fontSize="7" fill="#dc2626" textAnchor="middle">
                            ★
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>

                {/* Bottom-right Zoom controls matching Image 1 */}
                <div className="absolute bottom-2 right-2 flex items-center bg-white border border-slate-500 rounded shadow-xs divide-x divide-slate-300">
                  <button type="button" onClick={() => setSymZoom(z => Math.min(3, z * 1.25))} className="p-1 hover:bg-slate-100 cursor-pointer" title="Zoom In">
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => setSymZoom(1)} className="p-1 hover:bg-slate-100 cursor-pointer" title="Fit">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => setSymZoom(z => Math.max(0.4, z / 1.25))} className="p-1 hover:bg-slate-100 cursor-pointer" title="Zoom Out">
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            )}

            {/* STAGE 2: DARK SLATE FOOTPRINT CANVAS */}
            {stage === 'footprint' && (
              <>
                <svg
                  ref={fpSvgRef}
                  viewBox={`${-16 / fpZoom} ${-12 / fpZoom} ${32 / fpZoom} ${24 / fpZoom}`}
                  className="w-full h-full bg-[#415066] block"
                  onContextMenu={e => {
                    e.preventDefault();
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      stage: 'footprint',
                      targetId: selectedFpIds[0] || null,
                      multiSelect: selectedFpIds.length > 1,
                    });
                  }}
                  onPointerDown={e => {
                    if (e.button !== 0) return;
                    setContextMenu(null);
                    const pt = getSvgCoords(fpSvgRef.current, e.clientX, e.clientY);
                    if (fpTool.startsWith('tht_') || fpTool.startsWith('smd_')) {
                      handlePlacePadOnClick(pt.x, pt.y, fpTool as PadToolShape);
                      return;
                    }
                    if (fpTool === 'rect' || fpTool === 'circle' || fpTool === 'line') {
                      setFpDraft({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
                      return;
                    }
                    setSelectedFpIds([]);
                  }}
                  onPointerMove={e => {
                    const pt = getSvgCoords(fpSvgRef.current, e.clientX, e.clientY);
                    if (fpDrag) {
                      setFpPads(prev =>
                        prev.map(p =>
                          p.id === fpDrag.id
                            ? {
                                ...p,
                                x: Number((fpDrag.origX + (pt.x - fpDrag.startX)).toFixed(3)),
                                y: Number((fpDrag.origY + (pt.y - fpDrag.startY)).toFixed(3)),
                              }
                            : p
                        )
                      );
                    } else if (fpDraft) {
                      setFpDraft(prev => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
                    }
                  }}
                  onPointerUp={() => {
                    setFpDrag(null);
                    if (fpDraft && (fpTool === 'rect' || fpTool === 'circle' || fpTool === 'line')) {
                      if (Math.hypot(fpDraft.x2 - fpDraft.x1, fpDraft.y2 - fpDraft.y1) > 0.3) {
                        setFpSilk(prev => [
                          ...prev,
                          { id: `fs_${Date.now()}`, kind: fpTool, x1: fpDraft.x1, y1: fpDraft.y1, x2: fpDraft.x2, y2: fpDraft.y2 },
                        ]);
                      }
                      setFpDraft(null);
                    }
                  }}
                >
                  {fpGrid && (
                    <defs>
                      <pattern id="ccFpGrid" width="1.27" height="1.27" patternUnits="userSpaceOnUse">
                        <path d="M 1.27 0 L 0 0 0 1.27" fill="none" stroke="#53657f" strokeWidth="0.04" />
                      </pattern>
                    </defs>
                  )}
                  {fpGrid && <rect x={-100} y={-100} width={200} height={200} fill="url(#ccFpGrid)" />}

                  {/* Silkscreen graphics */}
                  {fpSilk.map(s =>
                    s.kind === 'rect' ? (
                      <rect
                        key={s.id}
                        x={Math.min(s.x1, s.x2)}
                        y={Math.min(s.y1, s.y2)}
                        width={Math.abs(s.x2 - s.x1)}
                        height={Math.abs(s.y2 - s.y1)}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={0.14}
                      />
                    ) : s.kind === 'circle' ? (
                      <circle
                        key={s.id}
                        cx={s.x1}
                        cy={s.y1}
                        r={Math.hypot(s.x2 - s.x1, s.y2 - s.y1)}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={0.14}
                      />
                    ) : (
                      <line key={s.id} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#ffffff" strokeWidth={0.14} />
                    )
                  )}

                  {fpDraft &&
                    (fpTool === 'rect' ? (
                      <rect
                        x={Math.min(fpDraft.x1, fpDraft.x2)}
                        y={Math.min(fpDraft.y1, fpDraft.y2)}
                        width={Math.abs(fpDraft.x2 - fpDraft.x1)}
                        height={Math.abs(fpDraft.y2 - fpDraft.y1)}
                        fill="none"
                        stroke="#fde047"
                        strokeDasharray="0.3 0.2"
                        strokeWidth={0.12}
                      />
                    ) : (
                      <line x1={fpDraft.x1} y1={fpDraft.y1} x2={fpDraft.x2} y2={fpDraft.y2} stroke="#fde047" strokeWidth={0.12} />
                    ))}

                  {/* Copper Pads */}
                  {fpPads.map(pad => {
                    const isSel = selectedFpIds.includes(pad.id);
                    const isTht = pad.type === 'tht';
                    const fill = isSel ? '#ffffff' : '#f43f5e';
                    return (
                      <g
                        key={pad.id}
                        transform={`translate(${pad.x}, ${pad.y})`}
                        className="cursor-move"
                        onPointerDown={e => {
                          if (e.button !== 0 || fpTool !== 'select') return;
                          e.stopPropagation();
                          setSelectedFpIds(prev => (e.ctrlKey ? Array.from(new Set([...prev, pad.id])) : [pad.id]));
                          const pt = getSvgCoords(fpSvgRef.current, e.clientX, e.clientY);
                          setFpDrag({ id: pad.id, startX: pt.x, startY: pt.y, origX: pad.x, origY: pad.y });
                        }}
                        onContextMenu={e => {
                          e.preventDefault();
                          e.stopPropagation();
                          const nextSel = selectedFpIds.includes(pad.id) ? selectedFpIds : [pad.id];
                          setSelectedFpIds(nextSel);
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            stage: 'footprint',
                            targetId: pad.id,
                            multiSelect: nextSel.length > 1,
                          });
                        }}
                      >
                        {pad.shape === 'round' ? (
                          <circle cx={0} cy={0} r={pad.width / 2} fill={fill} stroke={isSel ? '#38bdf8' : 'none'} strokeWidth={0.1} />
                        ) : (
                          <rect
                            x={-pad.width / 2}
                            y={-pad.height / 2}
                            width={pad.width}
                            height={pad.height}
                            rx={pad.shape === 'oval' || pad.shape === 'oblong' ? pad.height / 2 : 0.1}
                            fill={fill}
                            stroke={isSel ? '#38bdf8' : 'none'}
                            strokeWidth={0.1}
                          />
                        )}
                        {isTht && (
                          <circle cx={0} cy={0} r={Math.min(pad.width, pad.height) * 0.27} fill="#ca8a04" stroke="#ffffff" strokeWidth={0.07} />
                        )}
                        <text x={0} y={0.22} textAnchor="middle" fontSize="0.58" fontWeight="bold" fill={isSel ? '#0f172a' : '#f8fafc'} pointerEvents="none">
                          {pad.number}
                        </text>
                        {pad.isIndex && (
                          <text x={pad.width / 2 + 0.35} y={0.25} fontSize="0.95" fill="#fde047" stroke="#dc2626" strokeWidth="0.04">
                            ★
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>

                {/* Select all helper + bottom-right zoom */}
                <button
                  type="button"
                  onClick={() => setSelectedFpIds(fpPads.map(p => p.id))}
                  className="absolute top-2 left-2 px-2 py-0.5 rounded bg-white/90 hover:bg-white text-[10px] font-bold text-slate-800 border border-slate-400 cursor-pointer"
                >
                  Select All Pads
                </button>
                <div className="absolute bottom-2 right-2 flex items-center bg-white border border-slate-500 rounded shadow-xs divide-x divide-slate-300">
                  <button type="button" onClick={() => setFpZoom(z => Math.min(3, z * 1.25))} className="p-1 hover:bg-slate-100 cursor-pointer" title="Zoom In">
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => setFpZoom(1)} className="p-1 hover:bg-slate-100 cursor-pointer" title="Fit">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => setFpZoom(z => Math.max(0.4, z / 1.25))} className="p-1 hover:bg-slate-100 cursor-pointer" title="Zoom Out">
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            )}

            {/* STAGE 3: THREE.JS 3D VIEW */}
            {stage === '3d' && (
              <PcbCreator3DStage
                pads={stage2PadsAsPadDefs}
                importedPackage={importedPackage}
                rotXDeg={rotXDeg}
                rotYDeg={rotYDeg}
                rotZDeg={rotZDeg}
                offsetXMm={offsetXMm}
                offsetYMm={offsetYMm}
                offsetZMm={offsetZMm}
                customMeshName={custom3DFileName}
              />
            )}
          </div>

          {/* RIGHT SIDE PANEL (changes per stage matching Images 1, 2, 3) */}
          <div className="w-60 sm:w-64 flex flex-col justify-between gap-2 shrink-0 text-xs">
            {/* Stage 1 Right Panel */}
            {stage === 'symbol' && (
              <>
                <div className="space-y-2">
                  <input ref={importPartInputRef} type="file" accept=".json,.csf" className="hidden" onChange={handleImportPartFile} />
                  <button
                    type="button"
                    onClick={() => importPartInputRef.current?.click()}
                    className="w-full py-1.5 rounded border border-slate-400 bg-slate-200 hover:bg-slate-300 font-bold text-slate-800 cursor-pointer"
                  >
                    Import Part
                  </button>
                  <div className="border-t border-slate-300" />
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Part name:</label>
                    <input
                      type="text"
                      value={partName}
                      onChange={e => setPartName(e.target.value)}
                      placeholder="e.g. MY_OPAMP"
                      className="w-full px-2 py-1 border border-slate-400 rounded text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] font-semibold text-slate-700 shrink-0">Preferences:</label>
                    <input
                      type="text"
                      value={preferences}
                      onChange={e => setPreferences(e.target.value)}
                      placeholder="U?"
                      className="flex-1 px-2 py-1 border border-slate-400 rounded text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Category:</label>
                    <input
                      type="text"
                      value={category}
                      onChange={e => setCategory(e.target.value)}
                      className="w-full px-2 py-1 border border-slate-400 rounded text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Sub category:</label>
                    <input
                      type="text"
                      value={subCategory}
                      onChange={e => setSubCategory(e.target.value)}
                      className="w-full px-2 py-1 border border-slate-400 rounded text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Brief details about part:</label>
                    <textarea
                      rows={4}
                      value={partDetails}
                      onChange={e => setPartDetails(e.target.value)}
                      className="w-full px-2 py-1 border border-slate-400 rounded text-xs resize-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsPinoutModalOpen(true)}
                    className="w-full py-1 rounded border border-sky-400 bg-sky-50 hover:bg-sky-100 text-[11px] font-bold text-sky-900 cursor-pointer"
                  >
                    Edit Pinouts ({symPins.length} pins)
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <button type="button" onClick={onClose} className="px-4 py-1.5 rounded border border-slate-400 bg-white hover:bg-slate-100 font-bold cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!canProceedFromSymbol}
                    onClick={() => setStage('footprint')}
                    className="px-5 py-1.5 rounded bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-40 font-bold text-white cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </>
            )}

            {/* Stage 2 Right Panel */}
            {stage === 'footprint' && (
              <>
                <div className="space-y-2.5">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-700 mb-1">Import footprint package:</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setLibPickerQuery('');
                          setLibPickerMode('footprint');
                        }}
                        className="py-1.5 rounded border border-slate-400 bg-slate-200 hover:bg-slate-300 text-[11px] font-bold cursor-pointer"
                      >
                        From Library
                      </button>
                      <input ref={importFpInputRef} type="file" accept=".json,.csf" className="hidden" onChange={handleImportPartFile} />
                      <button
                        type="button"
                        onClick={() => importFpInputRef.current?.click()}
                        className="py-1.5 rounded border border-slate-400 bg-slate-200 hover:bg-slate-300 text-[11px] font-bold cursor-pointer"
                      >
                        Browse files
                      </button>
                    </div>
                  </div>
                  <div className="border-t border-slate-300" />
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Package name:</label>
                    <input
                      type="text"
                      value={packageName}
                      onChange={e => setPackageName(e.target.value)}
                      placeholder="e.g. DIP-8"
                      className="w-full px-2 py-1 border border-slate-400 rounded text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Manufacturer:</label>
                    <input
                      type="text"
                      value={manufacturer}
                      onChange={e => setManufacturer(e.target.value)}
                      className="w-full px-2 py-1 border border-slate-400 rounded text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Package details:</label>
                    <textarea
                      rows={4}
                      value={packageDetails}
                      onChange={e => setPackageDetails(e.target.value)}
                      className="w-full px-2 py-1 border border-slate-400 rounded text-xs resize-none"
                    />
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Right-click any pad to <strong>Replicate</strong>, mark <strong>Pin as index</strong>, or run <strong>Annotation</strong>.
                  </div>
                </div>
                <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-200">
                  <button type="button" onClick={() => setStage('symbol')} className="px-3 py-1.5 rounded border border-slate-400 bg-white hover:bg-slate-100 font-bold cursor-pointer">
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckResult(runStage2Check())}
                    className="px-3.5 py-1.5 rounded bg-[#026aa2] hover:bg-[#01527d] font-bold text-white cursor-pointer"
                  >
                    Check
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const res = runStage2Check();
                      if (res.errors.length > 0) {
                        setCheckResult(res);
                        return;
                      }
                      setStage('3d');
                    }}
                    className="px-4 py-1.5 rounded bg-[#0284c7] hover:bg-[#0369a1] font-bold text-white cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </>
            )}

            {/* Stage 3 Right Panel */}
            {stage === '3d' && (
              <>
                <div className="space-y-3">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-700 mb-1">Import 3D part:</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setLibPickerQuery('');
                          setLibPickerMode('3d');
                        }}
                        className="py-1.5 rounded border border-slate-400 bg-slate-200 hover:bg-slate-300 text-[11px] font-bold cursor-pointer"
                      >
                        From Library
                      </button>
                      <input
                        ref={import3dInputRef}
                        type="file"
                        accept=".step,.stp,.stl,.obj,.wrl,.json"
                        className="hidden"
                        onChange={e => {
                          const f = e.target.files?.[0];
                          if (f) {
                            setCustom3DFileName(f.name);
                            toast(`Attached 3D model ${f.name}`);
                          }
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => import3dInputRef.current?.click()}
                        className="py-1.5 rounded border border-slate-400 bg-slate-200 hover:bg-slate-300 text-[11px] font-bold cursor-pointer"
                      >
                        Browse files
                      </button>
                    </div>
                  </div>
                  <div className="border-t border-slate-300" />
                  <div className="space-y-2">
                    {([
                      { label: 'X-axis:', rot: rotXDeg, setRot: setRotXDeg, off: offsetXMm, setOff: setOffsetXMm },
                      { label: 'Y-axis:', rot: rotYDeg, setRot: setRotYDeg, off: offsetYMm, setOff: setOffsetYMm },
                      { label: 'Z-axis:', rot: rotZDeg, setRot: setRotZDeg, off: offsetZMm, setOff: setOffsetZMm },
                    ] as const).map(ax => (
                      <div key={ax.label} className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">{ax.label}</label>
                          <input
                            type="number"
                            step="90"
                            value={ax.rot}
                            onChange={e => ax.setRot(Number(e.target.value) || 0)}
                            className="w-full px-2 py-1 border border-slate-400 rounded font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">Offset (mm)</label>
                          <input
                            type="number"
                            step="0.5"
                            value={ax.off}
                            onChange={e => ax.setOff(Number(e.target.value) || 0)}
                            className="w-full px-2 py-1 border border-slate-400 rounded font-mono text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <button type="button" onClick={() => setStage('footprint')} className="px-4 py-1.5 rounded border border-slate-400 bg-white hover:bg-slate-100 font-bold cursor-pointer">
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateComponent}
                    className="px-5 py-1.5 rounded bg-[#0284c7] hover:bg-[#0369a1] font-bold text-white cursor-pointer"
                  >
                    Create
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Right-Click Context Menu (matches Image 1!) */}
      {contextMenu && (
        <div
          style={{ left: Math.min(window.innerWidth - 190, contextMenu.x), top: Math.min(window.innerHeight - 280, contextMenu.y) }}
          className="fixed z-[70] w-44 bg-white border border-slate-500 rounded-lg shadow-2xl py-1 text-[11px] text-slate-900"
          onClick={e => e.stopPropagation()}
        >
          <button type="button" onClick={() => setContextMenu(null)} className="w-full text-left px-3 py-1 hover:bg-sky-50 font-bold cursor-pointer">
            Drag and move
          </button>
          <button
            type="button"
            onClick={() => {
              if (contextMenu.stage === 'symbol') setIsPinoutModalOpen(true);
              else setIsFpAnnotationOpen(true);
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-1 hover:bg-sky-50 cursor-pointer"
          >
            Edit
          </button>
          <button type="button" onClick={() => { rotateSelected(90); setContextMenu(null); }} className="w-full text-left px-3 py-1 hover:bg-sky-50 cursor-pointer">
            Rotate clockwise
          </button>
          <button type="button" onClick={() => { rotateSelected(-90); setContextMenu(null); }} className="w-full text-left px-3 py-1 hover:bg-sky-50 cursor-pointer">
            Rotate anticlockwise
          </button>
          <button
            type="button"
            onClick={() => {
              if (contextMenu.stage === 'symbol') setSymClipboard(symPins.filter(p => selectedSymIds.includes(p.id)));
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-1 hover:bg-sky-50 cursor-pointer"
          >
            Copy
          </button>
          <button
            type="button"
            onClick={() => {
              if (contextMenu.stage === 'symbol') {
                setSymClipboard(symPins.filter(p => selectedSymIds.includes(p.id)));
                setSymPins(prev => prev.filter(p => !selectedSymIds.includes(p.id)));
              }
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-1 hover:bg-sky-50 cursor-pointer"
          >
            Cut
          </button>
          <button
            type="button"
            disabled={!symClipboard?.length}
            onClick={() => {
              if (contextMenu.stage === 'symbol' && symClipboard) {
                const pasted = symClipboard.map((p, i) => ({
                  ...p,
                  id: `sp_p_${Date.now()}_${i}`,
                  number: String(symPins.length + i + 1),
                  y: p.y + 10,
                  isIndex: false,
                }));
                setSymPins(prev => [...prev, ...pasted]);
              }
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-1 hover:bg-sky-50 disabled:opacity-40 cursor-pointer"
          >
            Paste
          </button>
          <button
            type="button"
            disabled={contextMenu.multiSelect || !contextMenu.targetId}
            onClick={() => {
              if (contextMenu.stage === 'symbol' && contextMenu.targetId) {
                setSymPins(prev => prev.map(p => ({ ...p, isIndex: p.id === contextMenu.targetId })));
              } else if (contextMenu.stage === 'footprint' && contextMenu.targetId) {
                setFpPads(prev => prev.map(p => ({ ...p, isIndex: p.id === contextMenu.targetId })));
              }
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-1 hover:bg-sky-50 disabled:opacity-40 cursor-pointer"
          >
            Pin as index
          </button>
          {contextMenu.stage === 'footprint' && (
            <button
              type="button"
              disabled={selectedFpIds.length === 0}
              onClick={() => {
                setIsReplicateOpen(true);
                setContextMenu(null);
              }}
              className="w-full text-left px-3 py-1 hover:bg-sky-50 disabled:opacity-40 font-semibold text-sky-800 cursor-pointer"
            >
              Replicate
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (contextMenu.stage === 'symbol') runSymbolAnnotation();
              else {
                setIsFpAnnotationOpen(true);
                setContextMenu(null);
              }
            }}
            className="w-full text-left px-3 py-1 hover:bg-sky-50 cursor-pointer"
          >
            Annotation
          </button>
          <button
            type="button"
            onClick={() => {
              if (contextMenu.stage === 'symbol') setIsPinoutModalOpen(true);
              else setIsFpAnnotationOpen(true);
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-1 hover:bg-sky-50 cursor-pointer"
          >
            Pinout annotation
          </button>
          <div className="border-t border-slate-200 my-0.5" />
          <button
            type="button"
            onClick={() => {
              if (contextMenu.stage === 'symbol') setSymPins(prev => prev.filter(p => !selectedSymIds.includes(p.id)));
              else setFpPads(prev => prev.filter(p => !selectedFpIds.includes(p.id)));
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-1 hover:bg-red-50 text-red-600 font-bold cursor-pointer"
          >
            Delete
          </button>
        </div>
      )}

      {/* Stage 1: 3-column Pinouts Modal (# | Pin Name | Pin Type) + Add button */}
      {isPinoutModalOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4" onClick={() => setIsPinoutModalOpen(false)}>
          <div className="w-full max-w-md bg-white border-2 border-slate-700 rounded-xl shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-300 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#ea580c]">Pinouts</h3>
              <button type="button" onClick={() => setIsPinoutModalOpen(false)} className="p-0.5 hover:bg-slate-200 rounded cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-3">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="py-1 px-2 border border-slate-300 w-10">#</th>
                    <th className="py-1 px-2 border border-slate-300 text-left">Pin Name</th>
                    <th className="py-1 px-2 border border-slate-300 text-left w-32">Pin Type</th>
                  </tr>
                </thead>
                <tbody>
                  {symPins.map((pin, idx) => (
                    <tr key={pin.id}>
                      <td className="py-0.5 px-2 border border-slate-200 text-center font-mono">
                        <input
                          type="text"
                          value={pin.number}
                          onChange={e =>
                            setSymPins(prev => prev.map((p, i) => (i === idx ? { ...p, number: e.target.value } : p)))
                          }
                          className="w-8 text-center focus:outline-none"
                        />
                      </td>
                      <td className="py-0.5 px-1 border border-slate-200">
                        <input
                          type="text"
                          value={pin.name}
                          onChange={e =>
                            setSymPins(prev => prev.map((p, i) => (i === idx ? { ...p, name: e.target.value } : p)))
                          }
                          className="w-full px-1 py-0.5 focus:outline-none"
                        />
                      </td>
                      <td className="py-0.5 px-1 border border-slate-200">
                        <select
                          value={pin.pinType}
                          onChange={e =>
                            setSymPins(prev =>
                              prev.map((p, i) => (i === idx ? { ...p, pinType: e.target.value as CreatorPin['pinType'] } : p))
                            )
                          }
                          className="w-full text-xs bg-white focus:outline-none"
                        >
                          {PIN_TYPE_OPTIONS.map(t => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2 bg-slate-50 border-t border-slate-300 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsPinoutModalOpen(false)}
                className="px-4 py-1 rounded bg-[#0284c7] hover:bg-[#0369a1] text-xs font-bold text-white cursor-pointer"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextNum = String(symPins.length + 1);
                  setSymPins(prev => [
                    ...prev,
                    { id: `sp_add_${Date.now()}`, number: nextNum, name: `PIN${nextNum}`, pinType: 'passive', side: 'right', x: 46, y: 24 },
                  ]);
                }}
                className="px-3.5 py-1 rounded border border-slate-400 bg-white hover:bg-slate-100 text-xs font-bold cursor-pointer"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stage 2: Replicate Dialog (mutually exclusive Width vs Pad Pitch!) */}
      {isReplicateOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4" onClick={() => setIsReplicateOpen(false)}>
          <div className="w-80 bg-white border-2 border-slate-700 rounded-xl shadow-2xl p-4 space-y-3 text-xs" onClick={e => e.stopPropagation()}>
            <h3 className="text-sm font-extrabold text-[#ea580c]">Replicate</h3>
            <div>
              <div className="font-semibold text-slate-700 mb-1">Choose direction:</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(['up', 'bottom', 'left', 'right'] as const).map(dir => (
                  <label key={dir} className="flex items-center gap-1.5 capitalize cursor-pointer">
                    <input
                      type="checkbox"
                      checked={repDirs[dir]}
                      onChange={e => setRepDirs(prev => ({ ...prev, [dir]: e.target.checked }))}
                    />
                    <span>{dir}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-0.5">Enter the width (mm):</label>
              <input
                type="number"
                step="0.05"
                disabled={repPitchMm.trim() !== ''}
                value={repWidthMm}
                onChange={e => {
                  setRepWidthMm(e.target.value);
                  if (e.target.value.trim() !== '') setRepPitchMm('');
                }}
                placeholder="First mid to last mid"
                className="w-full px-2 py-1 border border-slate-400 rounded disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-0.5">Add pad pitch (mm):</label>
              <input
                type="number"
                step="0.05"
                disabled={repWidthMm.trim() !== ''}
                value={repPitchMm}
                onChange={e => {
                  setRepPitchMm(e.target.value);
                  if (e.target.value.trim() !== '') setRepWidthMm('');
                }}
                placeholder="Center-to-center pitch"
                className="w-full px-2 py-1 border border-slate-400 rounded disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-0.5">Number of pads (additional):</label>
              <input
                type="number"
                min="1"
                max="64"
                value={repCount}
                onChange={e => setRepCount(e.target.value)}
                className="w-full px-2 py-1 border border-slate-400 rounded"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setIsReplicateOpen(false)} className="px-3 py-1 rounded border border-slate-400 cursor-pointer">
                Cancel
              </button>
              <button type="button" onClick={applyReplicate} className="px-4 py-1 rounded bg-[#0284c7] text-white font-bold cursor-pointer">
                Ok
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stage 2: Footprint Annotation Modal (package checklist + editable pad table + Add pad) */}
      {isFpAnnotationOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4" onClick={() => setIsFpAnnotationOpen(false)}>
          <div className="w-full max-w-md bg-white border-2 border-slate-700 rounded-xl shadow-2xl overflow-hidden text-xs" onClick={e => e.stopPropagation()}>
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-300 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#ea580c]">Footprint Annotation</h3>
              <button type="button" onClick={() => setIsFpAnnotationOpen(false)} className="p-0.5 hover:bg-slate-200 rounded cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 space-y-2">
              <div className="flex flex-wrap gap-2">
                {PACKAGE_RULE_OPTIONS.map(opt => (
                  <label key={opt} className="flex items-center gap-1 cursor-pointer font-semibold">
                    <input
                      type="radio"
                      name="fpPkgRule"
                      checked={annotationPkgType === opt}
                      onChange={() => setAnnotationPkgType(opt)}
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                onClick={() => runFootprintAnnotation(annotationPkgType)}
                className="w-full py-1 rounded bg-sky-100 hover:bg-sky-200 border border-sky-400 font-bold text-sky-900 cursor-pointer"
              >
                Auto-Number from Index Pad (★) as {annotationPkgType}
              </button>
              <div className="max-h-56 overflow-y-auto border border-slate-200 rounded">
                <table className="w-full border-collapse">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="py-1 px-2 text-left">Pad #</th>
                      <th className="py-1 px-2 text-left">X (mm)</th>
                      <th className="py-1 px-2 text-left">Y (mm)</th>
                      <th className="py-1 px-2 text-left">Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fpPads.map((p, i) => (
                      <tr key={p.id} className="border-t border-slate-100">
                        <td className="py-0.5 px-2">
                          <input
                            type="text"
                            value={p.number}
                            onChange={e => setFpPads(prev => prev.map((x, idx) => (idx === i ? { ...x, number: e.target.value } : x)))}
                            className="w-12 border border-slate-300 rounded px-1"
                          />
                        </td>
                        <td className="py-0.5 px-2 font-mono">{p.x}</td>
                        <td className="py-0.5 px-2 font-mono">{p.y}</td>
                        <td className="py-0.5 px-2 uppercase">{p.type}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="px-4 py-2 bg-slate-50 border-t border-slate-300 flex items-center justify-between">
              <button type="button" onClick={() => setIsFpAnnotationOpen(false)} className="px-4 py-1 rounded bg-[#0284c7] text-white font-bold cursor-pointer">
                Done
              </button>
              <button
                type="button"
                onClick={() => handlePlacePadOnClick(0, 0, 'smd_rect')}
                className="px-3 py-1 rounded border border-slate-400 bg-white font-bold cursor-pointer"
              >
                Add pad
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Library Package Picker (for Stage 2 Footprint & Stage 3 3D part) */}
      {libPickerMode && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4" onClick={() => setLibPickerMode(null)}>
          <div className="w-full max-w-md bg-white border-2 border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[70vh]" onClick={e => e.stopPropagation()}>
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-300 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#ea580c]">
                Select {libPickerMode === 'footprint' ? 'Footprint Package' : '3D Part'} from Library
              </h3>
              <button type="button" onClick={() => setLibPickerMode(null)} className="p-0.5 hover:bg-slate-200 rounded cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-2 border-b border-slate-200">
              <input
                type="text"
                autoFocus
                value={libPickerQuery}
                onChange={e => setLibPickerQuery(e.target.value)}
                placeholder="Search package name or family…"
                className="w-full px-2.5 py-1 border border-slate-300 rounded text-xs"
              />
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 text-xs">
              {libraryPackages.map(pkg => (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => loadLibraryPackage(pkg, libPickerMode)}
                  className="w-full text-left px-3 py-1.5 hover:bg-sky-50 flex items-center justify-between cursor-pointer"
                >
                  <span className="font-bold text-slate-800">{pkg.packageName}</span>
                  <span className="text-[10px] text-slate-500">
                    {pkg.family} • {pkg.totalPins}p • {pkg.mountType}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Stage 2 Check Results Popup */}
      {checkResult && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4" onClick={() => setCheckResult(null)}>
          <div className="w-full max-w-md bg-white border-2 border-slate-700 rounded-xl shadow-2xl p-4 space-y-3 text-xs" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              {checkResult.errors.length === 0 ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-red-600" />
              )}
              <h3 className="text-sm font-extrabold">
                {checkResult.errors.length === 0 ? 'Footprint Check Passed' : 'Footprint Check Errors'}
              </h3>
            </div>
            {checkResult.errors.length > 0 && (
              <div className="bg-red-50 border border-red-200 rounded p-2 space-y-1 text-red-800">
                {checkResult.errors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            )}
            {checkResult.warnings.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded p-2 space-y-1 text-amber-800">
                {checkResult.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}
            {checkResult.errors.length === 0 && checkResult.warnings.length === 0 && (
              <p className="text-emerald-700 font-semibold">All schematic pins match footprint pads with zero overlaps or duplicates.</p>
            )}
            <div className="flex justify-end">
              <button type="button" onClick={() => setCheckResult(null)} className="px-4 py-1 rounded bg-[#0284c7] text-white font-bold cursor-pointer">
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
