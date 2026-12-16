import React, { useState, useRef, useMemo } from 'react';
import {
  X,
  Plus,
  Trash2,
  FileUp,
  Search,
  CheckCircle2,
  AlertTriangle,
  Cpu,
  Layers,
  ShieldCheck,
  Sparkles,
  FileText,
  Wrench,
} from 'lucide-react';
import {
  CADSoftware,
  ChipFormFactor,
  ElectronicComponent,
  PinDefinition,
  StoredPackageDefinition,
} from '../types';
import { CAD_EXTENSIONS, CAD_SOFTWARE_LIST } from '../utils/converterEngine';
import {
  ChipInputParams,
  computeSuggestedDrcFix,
  createPackageDefinition,
  generateSchematicPinsForPackage,
  inferFamilyFromPackageName,
  isGridArrayFamily,
  isQuadPerimeterFamily,
  lookupPackageForManualCheck,
  parseBgaExcludedBalls,
  savePackageToLibrary,
} from '../utils/packageLibrary';
import { normalizePinSides } from '../utils/aiDatasheetBot';
import { resolveComponentTaxonomy } from '../utils/componentClassifier';
import { SchematicSymbolViewer } from './SchematicSymbolViewer';
import { FootprintViewer } from './FootprintViewer';
import { ThreeDModelViewer } from './ThreeDModelViewer';

interface ManualPinRow {
  id: string;
  number: string;
  name: string;
}

interface ManualCreateComponentModalProps {
  isOpen: boolean;
  onClose: () => void;
  ownerId: string;
  ownerName: string;
  onCreateComponent: (newComp: ElectronicComponent) => void;
}

export const ManualCreateComponentModal: React.FC<ManualCreateComponentModalProps> = ({
  isOpen,
  onClose,
  ownerId,
  ownerName,
  onCreateComponent,
}) => {
  // All hooks unconditionally at the top (React 19 strict hook rule)
  const [partName, setPartName] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [category, setCategory] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [formFactorSelect, setFormFactorSelect] = useState<'auto' | ChipFormFactor>('auto');
  const [pinRows, setPinRows] = useState<ManualPinRow[]>([
    { id: 'pin_row_1', number: '', name: '' },
  ]);

  // Footprint detail fields
  const [packageName, setPackageName] = useState('');
  const [padLengthL, setPadLengthL] = useState('');
  const [padBreadthB, setPadBreadthB] = useState('');
  const [pitchE, setPitchE] = useState('');
  const [breadthWidthStr, setBreadthWidthStr] = useState('');
  const [padWidthDim, setPadWidthDim] = useState('');
  const [dimD, setDimD] = useState('');
  const [dimE, setDimE] = useState('');
  const [drawingMode, setDrawingMode] = useState<'flipped_chip' | 'real_footprint'>('real_footprint');
  const [hasDualRow, setHasDualRow] = useState(false);
  const [innerRowOffsetMm, setInnerRowOffsetMm] = useState('');
  const [bgaRowsStr, setBgaRowsStr] = useState('');
  const [bgaColsStr, setBgaColsStr] = useState('');
  const [bgaExcludedStr, setBgaExcludedStr] = useState('');

  // Optional Datasheet attachment
  const datasheetInputRef = useRef<HTMLInputElement>(null);
  const [datasheetName, setDatasheetName] = useState<string>('');
  const [datasheetRawText, setDatasheetRawText] = useState<string>('');

  // Check Package & DRC Fix status notes
  const [manualSpanC, setManualSpanC] = useState<number | undefined>(undefined);
  const [packageCheckNote, setPackageCheckNote] = useState<{
    found: boolean;
    message: string;
  } | null>(null);
  const [drcFixNote, setDrcFixNote] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Neutral-stage generated preview + Output CAD Software Pop Modal
  const [stagedNeutralComp, setStagedNeutralComp] = useState<ElectronicComponent | null>(null);
  const [isSoftwareModalOpen, setIsSoftwareModalOpen] = useState(false);
  const [selectedOutputSoftware, setSelectedOutputSoftware] = useState<CADSoftware>('KiCad');
  const [createdSuccessMsg, setCreatedSuccessMsg] = useState<string | null>(null);

  // Build normalized ChipInputParams from entered fields
  const currentChipInput: ChipInputParams | null = useMemo(() => {
    const pkgClean = packageName.trim().toUpperCase();
    const L = parseFloat(padLengthL);
    const b = parseFloat(padBreadthB);
    const e = parseFloat(pitchE);
    const bw = parseFloat(breadthWidthStr);
    const dVal = parseFloat(dimD);
    const eVal = parseFloat(dimE || dimD);
    const cVal = parseFloat(padWidthDim);

    const hasPitchOrBreadthWidth =
      (!Number.isNaN(e) && e > 0) || (!Number.isNaN(bw) && bw > 0);

    if (!pkgClean || [L, b, dVal].some(v => Number.isNaN(v) || v <= 0) || !hasPitchOrBreadthWidth) {
      return null;
    }

    const family = inferFamilyFromPackageName(pkgClean);
    const enteredPinCount = pinRows.filter(r => r.number.trim() || r.name.trim()).length;
    const pkgNumMatch = pkgClean.match(/(\d+)/);
    const totalPins =
      enteredPinCount >= 2
        ? enteredPinCount
        : pkgNumMatch
        ? parseInt(pkgNumMatch[1], 10)
        : 8;

    const isNoLead = family === 'QFN' || family === 'MLF';
    const hasPadWidth = !Number.isNaN(cVal) && cVal > 0;
    const passedE2 = isNoLead && hasPadWidth && cVal < dVal * 0.85 ? cVal : undefined;
    const resolvedC =
      manualSpanC !== undefined && manualSpanC > 0
        ? manualSpanC
        : hasPadWidth && (!isNoLead || cVal >= dVal * 0.85)
        ? cVal
        : undefined;

    const excludedBalls = parseBgaExcludedBalls(bgaExcludedStr);
    const parsedRows = parseInt(bgaRowsStr, 10);
    const parsedCols = parseInt(bgaColsStr, 10);
    const parsedOffset = parseFloat(innerRowOffsetMm);

    return {
      packageName: pkgClean,
      family,
      totalPins,
      D: dVal,
      E: Number.isNaN(eVal) || eVal <= 0 ? dVal : eVal,
      H:
        family === 'DIP' || family === 'SDIP'
          ? 3.3
          : family === 'SIL'
          ? 8.5
          : family === 'CAP_POL'
          ? 11.5
          : family === 'CAP_DISK'
          ? 5.0
          : family === 'TO'
          ? /\b(TO-252|TO-263|DPAK|D2PAK)\b/i.test(pkgClean)
            ? 2.3
            : 4.5
          : family === 'DIODE' || family === 'LED' || family === 'IND'
          ? 1.1
          : 0.85,
      L,
      b,
      e: !Number.isNaN(e) && e > 0 ? e : 0,
      breadthWidth: !Number.isNaN(bw) && bw > 0 ? bw : undefined,
      C: resolvedC,
      E2: passedE2,
      W: passedE2,
      bgaRows: !Number.isNaN(parsedRows) && parsedRows >= 2 ? parsedRows : undefined,
      bgaCols: !Number.isNaN(parsedCols) && parsedCols >= 2 ? parsedCols : undefined,
      bgaExcludedBalls: excludedBalls.length > 0 ? excludedBalls : undefined,
      hasDualRow: hasDualRow || /^DR-?QFN|^DUAL-?QFN/i.test(pkgClean),
      innerRowOffsetMm: !Number.isNaN(parsedOffset) && parsedOffset > 0 ? parsedOffset : undefined,
      isActualChipDimensions: drawingMode === 'flipped_chip',
      formFactor: formFactorSelect === 'auto' ? undefined : formFactorSelect,
      sourceComponent: partName.trim().toUpperCase() || 'MANUAL_PART',
    };
  }, [
    packageName,
    padLengthL,
    padBreadthB,
    pitchE,
    breadthWidthStr,
    padWidthDim,
    dimD,
    dimE,
    drawingMode,
    pinRows,
    partName,
    manualSpanC,
    formFactorSelect,
    hasDualRow,
    innerRowOffsetMm,
    bgaRowsStr,
    bgaColsStr,
    bgaExcludedStr,
  ]);

  // Build live DRC & package definition whenever numeric fields exist
  const parsedPackageSpec: StoredPackageDefinition | null = useMemo(() => {
    if (!currentChipInput) return null;
    return createPackageDefinition(currentChipInput, false);
  }, [currentChipInput]);

  if (!isOpen) return null;

  const handleAddPinRow = () => {
    setPinRows(prev => [
      ...prev,
      { id: `pin_row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, number: '', name: '' },
    ]);
  };

  const handleUpdatePinRow = (id: string, field: 'number' | 'name', val: string) => {
    setPinRows(prev => prev.map(row => (row.id === id ? { ...row, [field]: val } : row)));
  };

  const handleRemovePinRow = (id: string) => {
    setPinRows(prev => (prev.length > 1 ? prev.filter(r => r.id !== id) : prev));
  };

  const handleBrowseDatasheet = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDatasheetName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result.slice(0, 40000) : '';
      setDatasheetRawText(text);
    };
    reader.readAsText(file);
  };

  const handleCheckPackage = () => {
    setFormError(null);
    const pkgQuery = packageName.trim();
    if (!pkgQuery) {
      setPackageCheckNote({
        found: false,
        message: 'Package details not found, please enter details manually.',
      });
      return;
    }

    const result = lookupPackageForManualCheck(pkgQuery, datasheetRawText);
    if (result.found && result.spec) {
      const s = result.spec;
      setPackageName(s.packageName);
      setPadLengthL(String(s.L));
      setPadBreadthB(String(s.b));
      setPitchE(String(s.e));
      setBreadthWidthStr(s.breadthWidth !== undefined ? String(s.breadthWidth) : '');
      setPadWidthDim(String(s.E2 ?? s.C ?? Number((s.D * 0.6).toFixed(2))));
      setManualSpanC(s.C);
      setDimD(String(s.D));
      setDimE(String(s.E));
      setDrawingMode(s.isActualChipDimensions ? 'flipped_chip' : 'real_footprint');
      setHasDualRow(Boolean(s.hasDualRow));
      setInnerRowOffsetMm(s.innerRowOffsetMm !== undefined ? String(s.innerRowOffsetMm) : '');
      setBgaRowsStr(s.bgaRows !== undefined ? String(s.bgaRows) : '');
      setBgaColsStr(s.bgaCols !== undefined ? String(s.bgaCols) : '');
      setBgaExcludedStr((s.bgaExcludedBalls || []).join(', '));
      setDrcFixNote(null);

      const sourceLabel =
        result.source === 'backend_library'
          ? 'Backend Packages Library'
          : result.source === 'attached_datasheet'
          ? 'Attached Datasheet'
          : 'Web JEDEC Database';
      setPackageCheckNote({
        found: true,
        message: `Loaded "${s.packageName}" from ${sourceLabel}.`,
      });
    } else {
      setPackageCheckNote({
        found: false,
        message: 'Package details not found, please enter details manually.',
      });
    }
  };

  const handleApplyDrcFix = () => {
    if (!currentChipInput) return;
    const { fixedParams, changes } = computeSuggestedDrcFix(currentChipInput);
    setDimD(String(fixedParams.D));
    setDimE(String(fixedParams.E));
    setPadLengthL(String(fixedParams.L));
    setPadBreadthB(String(fixedParams.b));
    setPitchE(String(fixedParams.e));
    setBreadthWidthStr(fixedParams.breadthWidth !== undefined ? String(fixedParams.breadthWidth) : '');
    setManualSpanC(fixedParams.C);
    if (fixedParams.innerRowOffsetMm !== undefined) {
      setInnerRowOffsetMm(String(fixedParams.innerRowOffsetMm));
    }
    if (fixedParams.E2 !== undefined) {
      setPadWidthDim(String(fixedParams.E2));
    } else if (fixedParams.C !== undefined) {
      setPadWidthDim(String(fixedParams.C));
    }
    setFormError(null);
    setDrcFixNote(
      changes.length > 0
        ? `Suggested fix applied: ${changes.join(' • ')}`
        : 'Adjusted pad dimensions to satisfy DRC clearance & border rules.'
    );
  };

  const handleCreatePart = () => {
    setFormError(null);
    const cleanName = partName.trim().toUpperCase();
    if (!cleanName) {
      setFormError('Please enter the Name of the part/component first.');
      return;
    }

    if (!parsedPackageSpec) {
      setFormError(
        'Please complete the Footprint details (Package name, L, b, Pitch, Dimension D/E) or click "Check package".'
      );
      return;
    }

    if (!parsedPackageSpec.drc.passed) {
      setFormError(
        `${parsedPackageSpec.drc.summary}. Click "Suggest Fix" in the DRC bar or adjust pad dimensions.`
      );
      return;
    }

    const validEnteredPins = pinRows.filter(r => r.number.trim() || r.name.trim());
    let finalPins: PinDefinition[];
    if (validEnteredPins.length > 0) {
      const mapped: PinDefinition[] = validEnteredPins.map((r, idx) => {
        const nameUpper = (r.name.trim() || `P${idx + 1}`).toUpperCase();
        const isPower = /VCC|VDD|VIN|GND|VSS|VOUT/.test(nameUpper);
        return {
          number: /^\d+$/.test(r.number.trim()) ? parseInt(r.number.trim(), 10) : r.number.trim() || idx + 1,
          name: nameUpper,
          type: isPower ? 'power' : idx % 2 === 0 ? 'input' : 'bidirectional',
          side: 'left',
        };
      });
      finalPins = normalizePinSides(mapped, parsedPackageSpec.family);
    } else {
      finalPins = generateSchematicPinsForPackage(
        parsedPackageSpec.family,
        parsedPackageSpec.totalPins,
        undefined,
        {
          bgaCols: parsedPackageSpec.bgaCols,
          bgaRows: parsedPackageSpec.bgaRows,
          zigzagPattern: parsedPackageSpec.zigzagPattern,
          bgaExcludedBalls: parsedPackageSpec.bgaExcludedBalls,
        }
      );
    }

    const tax = resolveComponentTaxonomy({
      name: cleanName,
      packageType: parsedPackageSpec.packageName,
      manufacturer: manufacturer.trim(),
      category: category.trim(),
      subCategory: subCategory.trim(),
      formFactor: formFactorSelect === 'auto' ? undefined : formFactorSelect,
      isCpuOrX64: formFactorSelect === 'bga_cpu_x64',
    });

    // Build CompShare Format (.csf) intermediate object first
    const neutralComponent: ElectronicComponent = {
      id: `comp_manual_${Date.now()}`,
      name: cleanName,
      folderName: `${cleanName}_Manual`,
      fileName: `${cleanName}.csf`,
      origin: 'CompShare Manual Component Builder',
      createdBySoftware: true,
      manufacturer: tax.manufacturer,
      category: tax.category,
      subCategory: tax.subCategory,
      formFactor: tax.formFactor,
      isCpuOrX64: tax.isCpuOrX64,
      mountType: parsedPackageSpec.mountType,
      sourceSoftware: 'CompShare Format (.csf)',
      destinationSoftware: selectedOutputSoftware,
      size: `${(165 + finalPins.length * 3.1).toFixed(1)}K`,
      sizeBytes: Math.floor((165 + finalPins.length * 3.1) * 1024),
      type: 'Converted',
      conversionDate: new Date().toISOString().split('T')[0],
      conversionTimestamp: Date.now(),
      ownerId,
      ownerName,
      packageType: parsedPackageSpec.packageName,
      packageSpec: parsedPackageSpec,
      pins: finalPins,
      pads: parsedPackageSpec.pads,
      description: `${cleanName} (${parsedPackageSpec.packageName}, ${parsedPackageSpec.mountType})`,
      applicationNotes: `${finalPins.length} pins • ${tax.subCategory}${
        datasheetName ? ` • Datasheet: ${datasheetName}` : ''
      }`,
      datasheetName: datasheetName || undefined,
      ercVerified: parsedPackageSpec.drc.passed,
      drcReport: parsedPackageSpec.drc,
    };

    setStagedNeutralComp(neutralComponent);
    setIsSoftwareModalOpen(true);
  };

  const handleConfirmSoftwareExport = () => {
    if (!stagedNeutralComp) return;

    // Persist package into Backend Packages Library for future reuse
    if (stagedNeutralComp.packageSpec) {
      savePackageToLibrary({
        ...stagedNeutralComp.packageSpec,
        sourceComponent: stagedNeutralComp.name,
      });
    }

    const ext = (CAD_EXTENSIONS[selectedOutputSoftware]?.[0] || '.txt').replace(/^\./, '');

    const finalizedComponent: ElectronicComponent = {
      ...stagedNeutralComp,
      destinationSoftware: selectedOutputSoftware,
      fileName: `${stagedNeutralComp.name}.${ext}`,
    };

    onCreateComponent(finalizedComponent);
    setIsSoftwareModalOpen(false);
    setCreatedSuccessMsg(
      `Part "${finalizedComponent.name}" created for ${selectedOutputSoftware} and added to My Library & Recents.`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/70 backdrop-blur-xs animate-fadeIn">
      <input
        type="file"
        ref={datasheetInputRef}
        onChange={handleBrowseDatasheet}
        accept=".pdf,.doc,.docx,.txt,.csv"
        className="hidden"
      />

      <div className="bg-white rounded-2xl shadow-2xl border-2 border-gray-400 w-full max-w-4xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3 bg-gradient-to-r from-slate-900 via-blue-900 to-slate-800 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-500/30 border border-blue-400/50 flex items-center justify-center">
              <Cpu className="w-4.5 h-4.5 text-cyan-300" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold tracking-tight">
                Manual Component Creation
              </h3>
              <p className="text-[11px] text-blue-200">
                Enter part name, schematic pins, and footprint dimensions.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-blue-200 hover:text-white hover:bg-white/10 rounded-lg transition cursor-pointer"
            title="Close Manual Builder"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-gray-50">
          {createdSuccessMsg && (
            <div className="p-3 bg-emerald-100 border border-emerald-400 rounded-xl text-xs font-bold text-emerald-950 flex items-center justify-between gap-3 animate-fadeIn">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{createdSuccessMsg}</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold cursor-pointer shrink-0"
              >
                Done
              </button>
            </div>
          )}

          {formError && (
            <div className="p-3 bg-red-50 border border-red-300 rounded-xl text-xs font-bold text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* 1. Name of the part/component & Classification */}
          <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-2xs space-y-3">
            <div>
              <label className="text-xs font-bold text-gray-800 uppercase tracking-wide block mb-1.5">
                Name of the part/component
              </label>
              <input
                type="text"
                value={partName}
                onChange={e => setPartName(e.target.value)}
                placeholder="e.g. TPS63070, M66, STM32F405RGT6"
                className="w-full px-3 py-2 bg-gray-50 focus:bg-white border border-gray-300 rounded-lg text-xs sm:text-sm font-bold text-gray-900 font-mono focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Manufacturer
                </label>
                <input
                  type="text"
                  value={manufacturer}
                  onChange={e => setManufacturer(e.target.value)}
                  placeholder="e.g. Texas Instruments, Quectel"
                  className="w-full px-2.5 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-semibold text-gray-900"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Chip Category
                </label>
                <input
                  type="text"
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                  placeholder="e.g. Power Management, RF Module"
                  className="w-full px-2.5 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-semibold text-gray-900"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Sub-Category
                </label>
                <input
                  type="text"
                  value={subCategory}
                  onChange={e => setSubCategory(e.target.value)}
                  placeholder="e.g. Buck-Boost Converter, GSM Module"
                  className="w-full px-2.5 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-semibold text-gray-900"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  3D Physical Assembly
                </label>
                <select
                  value={formFactorSelect}
                  onChange={e => setFormFactorSelect(e.target.value as 'auto' | ChipFormFactor)}
                  className="w-full px-2.5 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-bold text-gray-900 cursor-pointer"
                >
                  <option value="auto">Auto-Detect from Part/Package</option>
                  <option value="standard_ic">Standard IC Package</option>
                  <option value="module_shielded">Module (Thin PCB + Metal Shield)</option>
                  <option value="bga_bare_die">BGA Bare Chip (Silicon Die)</option>
                  <option value="bga_cpu_x64">CPU / x64 BGA Processor</option>
                </select>
              </div>
            </div>
          </div>

          {/* 2. Schematic symbol details */}
          <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-2xs space-y-3">
            <div className="flex items-center justify-between border-b border-gray-200 pb-2">
              <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wide flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-blue-600" />
                Schematic symbol details
              </h4>
              <span className="text-[11px] font-mono text-gray-500">
                {pinRows.length} pin box(es)
              </span>
            </div>

            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {pinRows.map((row, idx) => (
                <div
                  key={row.id}
                  className="p-2.5 bg-gray-50 border border-gray-300 rounded-lg space-y-2 relative"
                >
                  <div className="flex items-center justify-between text-[10px] font-bold text-gray-500 uppercase">
                    <span>Pin Entry #{idx + 1}</span>
                    {pinRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemovePinRow(row.id)}
                        className="text-red-500 hover:text-red-700 p-0.5 cursor-pointer"
                        title="Remove pin row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Two stacked rows inside the pin box: Pin number & Pin name */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-gray-700 block mb-1">
                        Pin number
                      </label>
                      <input
                        type="text"
                        value={row.number}
                        onChange={e => handleUpdatePinRow(row.id, 'number', e.target.value)}
                        placeholder={`e.g. ${idx + 1}`}
                        className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded text-xs font-mono font-bold text-gray-900 focus:ring-1 focus:ring-blue-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-gray-700 block mb-1">
                        Pin name
                      </label>
                      <input
                        type="text"
                        value={row.name}
                        onChange={e => handleUpdatePinRow(row.id, 'name', e.target.value)}
                        placeholder={idx === 0 ? 'e.g. VCC' : 'e.g. GPIO1'}
                        className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded text-xs font-mono font-semibold text-gray-900 focus:ring-1 focus:ring-blue-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Bottom-right '+' button to append another empty pin box */}
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleAddPinRow}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-xs transition cursor-pointer"
                title="Add another Pin number and Pin name box"
              >
                <Plus className="w-4 h-4" />
                <span>Add Pin</span>
              </button>
            </div>
          </div>

          {/* 3. Footprint details */}
          <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
              <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wide flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-purple-600" />
                Footprint details
              </h4>

              <div className="flex items-center gap-2 text-[11px]">
                <label className="flex items-center gap-1.5 cursor-pointer bg-gray-100 px-3 py-1.5 rounded-md border border-gray-300">
                  <input
                    type="radio"
                    name="manualDrawingMode"
                    checked={drawingMode === 'real_footprint'}
                    onChange={() => setDrawingMode('real_footprint')}
                  />
                  <span className="font-semibold text-gray-800">Actual footprint</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer bg-indigo-50 px-3 py-1.5 rounded-md border border-indigo-200">
                  <input
                    type="radio"
                    name="manualDrawingMode"
                    checked={drawingMode === 'flipped_chip'}
                    onChange={() => setDrawingMode('flipped_chip')}
                  />
                  <span className="font-semibold text-indigo-900">On chip dimensions</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Footprint Package name
                </label>
                <input
                  type="text"
                  value={packageName}
                  onChange={e => {
                    setManualSpanC(undefined);
                    setPackageName(e.target.value);
                  }}
                  placeholder="e.g. QFN-20, PLCC-44, SOIC-8"
                  className="w-full px-2.5 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-mono font-bold text-gray-900"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Pad/pin length (L) (mm)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={padLengthL}
                  onChange={e => setPadLengthL(e.target.value)}
                  placeholder="e.g. 0.69"
                  className="w-full px-2.5 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Pad/pin breadth (b) (mm)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={padBreadthB}
                  onChange={e => setPadBreadthB(e.target.value)}
                  placeholder="e.g. 0.30"
                  className="w-full px-2.5 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Pitch e (mm) — or leave blank &amp; use Breadth width
                </label>
                <input
                  type="number"
                  step="0.001"
                  value={pitchE}
                  onChange={e => setPitchE(e.target.value)}
                  placeholder="e.g. 0.500 (optional if Breadth width given)"
                  className="w-full px-2.5 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Breadth width / 1st-to-last pad (mm) (optional)
                </label>
                <input
                  type="number"
                  step="0.001"
                  value={breadthWidthStr}
                  onChange={e => setBreadthWidthStr(e.target.value)}
                  placeholder="e.g. 3.500 (derives Pitch e)"
                  className="w-full px-2.5 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Thermal pad / Span (C / D2 / E2) (mm) (optional)
                </label>
                <input
                  type="number"
                  step="0.001"
                  value={padWidthDim}
                  onChange={e => {
                    setManualSpanC(undefined);
                    setPadWidthDim(e.target.value);
                  }}
                  placeholder="e.g. 3.750 (auto-trimmed if oversized)"
                  className="w-full px-2.5 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Dimension (D / E) (mm)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    step="0.1"
                    value={dimD}
                    onChange={e => {
                      setManualSpanC(undefined);
                      setDimD(e.target.value);
                    }}
                    placeholder="D (e.g. 5.0)"
                    className="w-full px-2 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-mono"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={dimE}
                    onChange={e => {
                      setManualSpanC(undefined);
                      setDimE(e.target.value);
                    }}
                    placeholder="E (e.g. 5.0)"
                    className="w-full px-2 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            {packageName.trim() && isQuadPerimeterFamily(inferFamilyFromPackageName(packageName.trim().toUpperCase())) && (
              <div className="p-2.5 bg-indigo-50/70 border border-indigo-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-bold text-indigo-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasDualRow}
                    onChange={e => setHasDualRow(e.target.checked)}
                  />
                  <span>Dual-Row Staggered Pads (Inner pads aligned inside outer gaps)</span>
                </label>
                {hasDualRow && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-gray-700">Offset eR (mm):</span>
                    <input
                      type="number"
                      step="0.02"
                      value={innerRowOffsetMm}
                      onChange={e => setInnerRowOffsetMm(e.target.value)}
                      placeholder="e.g. 0.68"
                      className="w-24 px-2 py-1 bg-white border border-indigo-300 rounded text-xs font-mono"
                    />
                  </div>
                )}
              </div>
            )}

            {packageName.trim() && isGridArrayFamily(inferFamilyFromPackageName(packageName.trim().toUpperCase())) && (
              <div className="p-2.5 bg-sky-50/70 border border-sky-200 rounded-lg grid grid-cols-1 sm:grid-cols-4 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-gray-700 block">BGA Rows (A..)</label>
                  <input
                    type="number"
                    min={2}
                    value={bgaRowsStr}
                    onChange={e => setBgaRowsStr(e.target.value)}
                    placeholder="e.g. 8"
                    className="w-full px-2 py-1 bg-white border border-sky-300 rounded text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-700 block">BGA Cols (1..)</label>
                  <input
                    type="number"
                    min={2}
                    value={bgaColsStr}
                    onChange={e => setBgaColsStr(e.target.value)}
                    placeholder="e.g. 8"
                    className="w-full px-2 py-1 bg-white border border-sky-300 rounded text-xs font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-bold text-gray-700 block">
                    Missing / Omitted Balls (+ / × / Empty, e.g. D4-D5, E4-E5)
                  </label>
                  <input
                    type="text"
                    value={bgaExcludedStr}
                    onChange={e => setBgaExcludedStr(e.target.value)}
                    placeholder="e.g. D4-D5, E4-E5, A1"
                    className="w-full px-2 py-1 bg-white border border-sky-300 rounded text-xs font-mono"
                  />
                </div>
              </div>
            )}

            {/* Live Collision / DRC feedback + Suggest Fix button */}
            {parsedPackageSpec && (
              <div
                className={`p-2.5 rounded-lg border text-xs space-y-1.5 ${
                  parsedPackageSpec.drc.passed && parsedPackageSpec.drc.warnings.length === 0
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : parsedPackageSpec.drc.passed
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-red-50 border-red-300 text-red-900 font-bold'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {parsedPackageSpec.drc.passed ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    )}
                    <span>{parsedPackageSpec.drc.summary}</span>
                  </div>

                  {(!parsedPackageSpec.drc.passed || parsedPackageSpec.drc.warnings.length > 0) && (
                    <button
                      type="button"
                      onClick={handleApplyDrcFix}
                      className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-[11px] font-bold flex items-center gap-1 shadow-2xs transition cursor-pointer shrink-0"
                    >
                      <Wrench className="w-3 h-3" />
                      <span>Suggest Fix</span>
                    </button>
                  )}
                </div>

                {parsedPackageSpec.drc.errors.map((err, i) => (
                  <div key={i} className="text-[11px] text-red-800 pl-6 font-semibold">
                    • {err}
                  </div>
                ))}
                {parsedPackageSpec.drc.warnings.map((w, i) => (
                  <div key={i} className="text-[11px] text-amber-800 pl-6 font-medium">
                    • {w}
                  </div>
                ))}
              </div>
            )}

            {drcFixNote && (
              <div className="p-2 bg-indigo-50 border border-indigo-200 rounded-lg text-[11px] font-semibold text-indigo-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>{drcFixNote}</span>
              </div>
            )}

            {/* Add datasheet (optional) + Check package buttons */}
            <div className="pt-2 border-t border-gray-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => datasheetInputRef.current?.click()}
                  className="px-3.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>{datasheetName ? `Datasheet: ${datasheetName}` : 'Add datasheet (optional)'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCheckPackage}
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Check package</span>
                </button>
              </div>
            </div>

            {packageCheckNote && (
              <div
                className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
                  packageCheckNote.found
                    ? 'bg-blue-50 border-blue-200 text-blue-900'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                {packageCheckNote.found ? (
                  <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span>{packageCheckNote.message}</span>
              </div>
            )}
          </div>

          {/* Neutral Standard Preview when staged */}
          {stagedNeutralComp && (
            <div className="bg-white p-4 rounded-xl border-2 border-indigo-300 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-indigo-900 uppercase">
                  {stagedNeutralComp.name} • {stagedNeutralComp.packageType}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div className="h-44 border border-gray-400 rounded overflow-hidden">
                  <SchematicSymbolViewer component={stagedNeutralComp} />
                </div>
                <div className="h-44 border border-gray-400 rounded overflow-hidden">
                  <FootprintViewer component={stagedNeutralComp} />
                </div>
                <div className="h-44 border border-gray-400 rounded overflow-hidden">
                  <ThreeDModelViewer component={stagedNeutralComp} />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Create part Footer */}
        <div className="px-5 py-3 bg-gray-100 border-t border-gray-300 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white hover:bg-gray-200 border border-gray-300 text-gray-700 rounded-lg text-xs font-bold transition cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleCreatePart}
            className="px-6 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs sm:text-sm font-bold shadow-md flex items-center gap-2 transition cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>Create part</span>
          </button>
        </div>
      </div>

      {/* Pop Modal to choose Output CAD Software Format and Confirm */}
      {isSoftwareModalOpen && stagedNeutralComp && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-2xl shadow-2xl border-2 border-indigo-400 w-full max-w-md overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-indigo-950 text-white flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold">Choose Output Software Format</h4>
                <p className="text-[11px] text-indigo-200">
                  Select target CAD software format.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSoftwareModalOpen(false)}
                className="p-1 text-indigo-200 hover:text-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {stagedNeutralComp.pins.length} pins • {stagedNeutralComp.packageType}
                </span>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-800 block mb-1.5">
                  Target CAD Software:
                </label>
                <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto p-1 border border-gray-200 rounded-lg bg-gray-50">
                  {CAD_SOFTWARE_LIST.map(cad => {
                    const active = selectedOutputSoftware === cad;
                    return (
                      <button
                        key={cad}
                        type="button"
                        onClick={() => setSelectedOutputSoftware(cad)}
                        className={`px-2.5 py-2 rounded-lg text-left text-xs font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                            : 'bg-white text-gray-800 border-gray-300 hover:bg-indigo-50'
                        }`}
                      >
                        {cad}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-4 py-3 bg-gray-100 border-t border-gray-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsSoftwareModalOpen(false)}
                className="px-4 py-1.5 bg-white hover:bg-gray-200 border border-gray-300 text-gray-700 rounded-lg text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSoftwareExport}
                className="px-5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer"
              >
                Confirm &amp; Create Part
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
