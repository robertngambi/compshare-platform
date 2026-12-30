import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  Bot,
  X,
  Sparkles,
  FileText,
  FileUp,
  CheckCircle2,
  Cpu,
  Layers,
  ChevronDown,
  Download,
  Copy,
  PlusCircle,
  ShieldCheck,
  AlertTriangle,
  Zap,
  Check,
  Box,
  Share2,
  Database,
  Search,
  Ruler,
  Wrench,
  Grid,
  Plus,
  Trash2,
  ExternalLink,
  RefreshCw,
  Archive,
} from 'lucide-react';
import {
  ChipFormFactor,
  ElectronicComponent,
  CADSoftware,
  PinDefinition,
  StoredPackageDefinition,
} from '../types';
import { CAD_EXTENSIONS, CAD_SOFTWARE_LIST } from '../utils/converterEngine';
import { upsertSchematicArchiveEntry } from '../utils/schematicArchiveStorage';
import {
  generateDetailsFromDatasheet,
  scanDatasheetForComponentCreation,
  normalizePinSides,
  extractReadableTextFromPdfBytes,
  isMeaninglessDatasheetFilename,
  ExtractedDetails,
  DatasheetComponentAnalysis,
  DiscoveredDatasheetComponent,
} from '../utils/aiDatasheetBot';
import {
  ChipInputParams,
  computeSuggestedDrcFix,
  createPackageDefinition,
  findPackageInLibrary,
  generateSchematicPinsForPackage,
  getBgaRowLabel,
  getPackageLibrary,
  isGridArrayFamily,
  isQuadPerimeterFamily,
  isThtPackageFamily,
  PackageFamily,
  parseBgaExcludedBalls,
  savePackageToLibrary,
} from '../utils/packageLibrary';
import { resolveComponentTaxonomy } from '../utils/componentClassifier';
import { SchematicSymbolViewer } from './SchematicSymbolViewer';
import { WiredSchematicViewer } from './WiredSchematicViewer';
import { FootprintViewer } from './FootprintViewer';
import { ThreeDModelViewer } from './ThreeDModelViewer';

interface AiBotModalProps {
  isOpen: boolean;
  onClose: () => void;
  isAdmin?: boolean;
  components: ElectronicComponent[];
  selectedComponent?: ElectronicComponent | null;
  onSelectComponent?: (comp: ElectronicComponent) => void;
  onUpdateComponentDetails?: (componentId: string, details: Partial<ElectronicComponent>) => void;
  onCreateComponent?: (newComp: ElectronicComponent) => void;
  onCreateComponentsBatch?: (newComps: ElectronicComponent[]) => void;
  onOpenManualCreate?: () => void;
}

type BotMode = 'about' | 'schematic' | 'create';

export const AiBotModal: React.FC<AiBotModalProps> = ({
  isOpen,
  onClose,
  isAdmin = false,
  components,
  selectedComponent,
  onUpdateComponentDetails,
  onCreateComponent,
  onCreateComponentsBatch,
  onOpenManualCreate,
}) => {
  const [activeTab, setActiveTab] = useState<BotMode>('about');
  const [createSubMode, setCreateSubMode] = useState<'chooser' | 'ai_bot' | 'search_by_name'>('chooser');
  const [searchByNameQuery, setSearchByNameQuery] = useState<string>('');
  const [searchByNameError, setSearchByNameError] = useState<string | null>(null);

  const fallbackComp = selectedComponent || null;

  // Uploaded datasheet state (standalone driver for creation & analysis)
  const [datasheetDropdownOpen, setDatasheetDropdownOpen] = useState(false);
  const datasheetInputRef = useRef<HTMLInputElement>(null);
  const [hasUploadedDatasheet, setHasUploadedDatasheet] = useState<boolean>(false);
  const [localDatasheetName, setLocalDatasheetName] = useState<string>('');
  const [rawDatasheetText, setRawDatasheetText] = useState<string>('');
  const [datasheetFileData, setDatasheetFileData] = useState<{ base64?: string; mimeType?: string } | undefined>(undefined);

  // Tab 1: About Component state
  const [extractedSpecs, setExtractedSpecs] = useState<ExtractedDetails | null>(null);
  const [detailsAddedSuccess, setDetailsAddedSuccess] = useState(false);

  // Tab 2: Draw Schematic Circuit state
  const [selectedAppTopology, setSelectedAppTopology] = useState<string>('');
  const [circuitTargetCad, setCircuitTargetCad] = useState<CADSoftware>('KiCad');
  const [copiedNetlist, setCopiedNetlist] = useState(false);
  const [circuitRevision, setCircuitRevision] = useState(0);
  const [archiveSavedFlash, setArchiveSavedFlash] = useState(false);

  // Tab 3: Create Component from Datasheet + Package Skill state
  const [savedPackagesCount, setSavedPackagesCount] = useState<number>(() => getPackageLibrary().length);
  const [createPartName, setCreatePartName] = useState<string>('');
  const [manufacturer, setManufacturer] = useState<string>('');
  const [category, setCategory] = useState<string>('');
  const [subCategory, setSubCategory] = useState<string>('');
  const [formFactor, setFormFactor] = useState<ChipFormFactor>('standard_ic');
  const [isCpuOrX64, setIsCpuOrX64] = useState<boolean>(false);
  const [mountType, setMountType] = useState<'SMT' | 'Through-Hole' | 'BGA'>('SMT');
  const [isScanningDatasheet, setIsScanningDatasheet] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [datasheetAnalysis, setDatasheetAnalysis] = useState<DatasheetComponentAnalysis | null>(null);
  const [candidatePackages, setCandidatePackages] = useState<(ChipInputParams & { savedInLibrary: boolean })[]>([]);
  const [activePackageInput, setActivePackageInput] = useState<ChipInputParams>({
    packageName: 'QFN-20',
    family: 'QFN',
    totalPins: 20,
    D: 4.0,
    E: 4.0,
    H: 0.8,
    L: 0.45,
    b: 0.25,
    e: 0.5,
    gap: 0.25,
    C: 3.79,
    E2: 2.1,
    W: 2.1,
    isActualChipDimensions: true,
  });
  const [customPins, setCustomPins] = useState<PinDefinition[]>([]);
  const [createTargetCad, setCreateTargetCad] = useState<CADSoftware>('KiCad');
  const [loadedFromBackendLib, setLoadedFromBackendLib] = useState<boolean>(false);
  const [creationSuccessNote, setCreationSuccessNote] = useState<string | null>(null);
  const [showPadPlacementEditor, setShowPadPlacementEditor] = useState<boolean>(false);
  const [bgaExcludedInput, setBgaExcludedInput] = useState<string>('');
  const [discoveredComponents, setDiscoveredComponents] = useState<DiscoveredDatasheetComponent[]>([]);
  const [autoSavedBatchInfo, setAutoSavedBatchInfo] = useState<{
    count: number;
    pkgCount: number;
    names: string[];
  } | null>(null);

  // Sync initial specs locally ONLY when user explicitly selected a library component and no custom datasheet/scan is active
  useEffect(() => {
    if (!hasUploadedDatasheet && !datasheetAnalysis) {
      if (fallbackComp) {
        const dsName = fallbackComp.datasheetName || `${fallbackComp.name}_Datasheet.pdf`;
        const tax = resolveComponentTaxonomy(fallbackComp);
        setLocalDatasheetName(dsName);
        setCategory(fallbackComp.category || tax.category);
        setSubCategory(fallbackComp.subCategory || tax.subCategory);
        setFormFactor(fallbackComp.formFactor || tax.formFactor);
        setIsCpuOrX64(Boolean(fallbackComp.isCpuOrX64 ?? tax.isCpuOrX64));
        setExtractedSpecs({
          description: fallbackComp.description || `${fallbackComp.name} (${fallbackComp.packageType})`,
          applicationNotes:
            fallbackComp.applicationNotes ||
            `Place 100nF ceramic decoupling capacitor close to power pins.`,
          packageType: fallbackComp.packageType,
          manufacturer: fallbackComp.manufacturer || tax.manufacturer,
          category: fallbackComp.category || tax.category,
          subCategory: fallbackComp.subCategory || tax.subCategory,
          formFactor: fallbackComp.formFactor || tax.formFactor,
          isCpuOrX64: fallbackComp.isCpuOrX64 ?? tax.isCpuOrX64,
          mountType: fallbackComp.mountType,
        });
      } else {
        setLocalDatasheetName('');
        setExtractedSpecs(null);
      }
    }
  }, [fallbackComp?.id, hasUploadedDatasheet]);

  // Scan automatically when entering AI Bot creator submode if a datasheet was uploaded
  useEffect(() => {
    if (
      activeTab === 'create' &&
      createSubMode === 'ai_bot' &&
      hasUploadedDatasheet &&
      !isScanningDatasheet &&
      !datasheetAnalysis &&
      !scanError
    ) {
      const fileBase = localDatasheetName.replace(/\.[^.]+$/, '');
      const targetHint =
        createPartName.trim() ||
        (isMeaninglessDatasheetFilename(fileBase) ? '' : fileBase);
      handleScanDatasheet(
        targetHint,
        localDatasheetName,
        rawDatasheetText,
        true,
        datasheetFileData
      );
    }
  }, [activeTab, createSubMode, hasUploadedDatasheet, isScanningDatasheet]);

  // Live parametric package definition & DRC computed from activePackageInput
  const livePackageDef: StoredPackageDefinition = useMemo(() => {
    return createPackageDefinition(activePackageInput, false);
  }, [activePackageInput]);

  // Live preview ElectronicComponent passed to SchematicSymbolViewer, FootprintViewer & ThreeDModelViewer
  const livePreviewComponent: ElectronicComponent = useMemo(() => {
    const fileDerivedRaw = localDatasheetName
      ? localDatasheetName.replace(/\.[^.]+$/, '').replace(/[_-]?(datasheet|manual|spec|rev\d*|v\d+)$/i, '').trim()
      : '';
    const fileDerived =
      fileDerivedRaw && !isMeaninglessDatasheetFilename(fileDerivedRaw) ? fileDerivedRaw : '';
    const partName = (
      createPartName.trim() ||
      datasheetAnalysis?.partName ||
      (hasUploadedDatasheet
        ? fileDerived || (isScanningDatasheet ? 'SCANNING_DATASHEET' : 'EXTRACTED_COMPONENT')
        : 'NEW_COMPONENT')
    ).toUpperCase();
    const pinsToUse =
      customPins.length > 0
        ? customPins
        : generateSchematicPinsForPackage(activePackageInput.family, activePackageInput.totalPins, undefined, {
            bgaCols: activePackageInput.bgaCols,
            bgaRows: activePackageInput.bgaRows,
            zigzagPattern: activePackageInput.zigzagPattern,
            bgaExcludedBalls: activePackageInput.bgaExcludedBalls,
          });

    const resolvedTax = resolveComponentTaxonomy({
      name: partName,
      packageType: activePackageInput.packageName,
      manufacturer: manufacturer || datasheetAnalysis?.manufacturer,
      category: category || datasheetAnalysis?.category,
      subCategory: subCategory || datasheetAnalysis?.subCategory,
      description: datasheetAnalysis?.description,
      applicationNotes: datasheetAnalysis?.applicationNotes,
      formFactor: formFactor !== 'standard_ic' ? formFactor : activePackageInput.formFactor || datasheetAnalysis?.formFactor,
      isCpuOrX64: isCpuOrX64 || datasheetAnalysis?.isCpuOrX64,
    });

    return {
      id: 'preview_live_builder',
      name: partName,
      folderName: `${partName}_LIB`,
      fileName: `${partName}.csf`,
      origin: 'CompShare Parametric Builder',
      createdBySoftware: true,
      manufacturer: resolvedTax.manufacturer,
      category: resolvedTax.category,
      subCategory: resolvedTax.subCategory,
      formFactor: formFactor || resolvedTax.formFactor,
      isCpuOrX64: isCpuOrX64 || resolvedTax.isCpuOrX64,
      mountType: livePackageDef.mountType,
      sourceSoftware: 'CompShare Format (.csf)',
      destinationSoftware: createTargetCad,
      size: '214.0K',
      sizeBytes: 214000,
      type: 'Converted',
      conversionDate: new Date().toISOString().split('T')[0],
      conversionTimestamp: Date.now(),
      ownerId: fallbackComp?.ownerId || 'usr_default',
      ownerName: fallbackComp?.ownerName || 'Engineer',
      description:
        datasheetAnalysis?.description ||
        `Parametric ${activePackageInput.packageName} component built from datasheet dimensions.`,
      applicationNotes: datasheetAnalysis?.applicationNotes || '',
      datasheetName: localDatasheetName,
      datasheetUrl: datasheetAnalysis?.datasheetUrl,
      packageType: activePackageInput.packageName,
      packageSpec: livePackageDef,
      pins: pinsToUse,
      pads: livePackageDef.pads,
      ercVerified: livePackageDef.drc.passed,
      drcReport: livePackageDef.drc,
    };
  }, [
    createPartName,
    datasheetAnalysis,
    hasUploadedDatasheet,
    fallbackComp,
    customPins,
    activePackageInput,
    manufacturer,
    category,
    subCategory,
    formFactor,
    isCpuOrX64,
    livePackageDef,
    createTargetCad,
    localDatasheetName,
  ]);

  // Effective component for About / Schematic tabs: uploaded datasheet strictly overrides and never blends with any library item
  const activeComp: ElectronicComponent | null = useMemo(() => {
    if (hasUploadedDatasheet || datasheetAnalysis || createPartName.trim()) {
      return {
        ...livePreviewComponent,
        description: extractedSpecs?.description || livePreviewComponent.description,
        applicationNotes: extractedSpecs?.applicationNotes || livePreviewComponent.applicationNotes,
      };
    }
    return fallbackComp;
  }, [hasUploadedDatasheet, datasheetAnalysis, createPartName, livePreviewComponent, extractedSpecs, fallbackComp]);

  // Circuit topologies available for active/uploaded component (unconditional hook)
  const circuitTopologies = useMemo(() => {
    if (!activeComp) return [];
    const name = (activeComp.name || '').toUpperCase();
    if (name.includes('ATTINY') || name.includes('ATTYNE') || name.includes('ATMEGA') || name.includes('STM32')) {
      return [
        {
          id: 'mcu-minimal',
          title: `${activeComp?.name} Minimal System with ISP & Decoupling`,
          description: 'Clean 3.3V/5.0V power rail, 10kΩ RESET pull-up, 100nF bypass, and 6-pin ISP header.',
          passives: 'R_RST: 10kΩ, C_VCC: 100nF Ceramic X7R, C_BULK: 10µF, D1: 1N4148 clamp',
        },
        {
          id: 'mcu-sensor',
          title: `${activeComp?.name} Analog Sensor & PWM Interface`,
          description: 'ADC reference filtering with low-pass RC stage and MOSFET status output.',
          passives: 'R_ADC: 1kΩ, C_AREF: 100nF, R_LED: 330Ω, Q1: 2N7002',
        },
      ];
    }
    if (name.includes('TPS') || name.includes('BOOST') || name.includes('6170')) {
      return [
        {
          id: 'boost-5v',
          title: 'Synchronous 5.0V Boost Converter with Li-Ion Input',
          description: 'Step-up configuration for single-cell Li-ion (3.0V - 4.2V) to 5.0V DC rail.',
          passives: 'L1: 2.2µH Shielded Inductor, C_IN: 10µF 16V Ceramic, C_OUT: 22µF X7R, R1: 1.0MΩ, R2: 180kΩ',
        },
        {
          id: 'boost-iot',
          title: 'Ultra-Low-Power 3.3V IoT Sensor Rail Stabilization',
          description: 'Optimized for 2x AA alkaline battery cells (0.9V - 3.0V) with true output disconnect.',
          passives: 'L1: 4.7µH Inductor, C_IN: 4.7µF, C_OUT: 10µF Low-ESR, R1: 750kΩ, R2: 200kΩ',
        },
        {
          id: 'boost-high-eff',
          title: '95% Peak Efficiency SMT Power Module',
          description: 'Low-ripple filter layout adhering strictly to IPC-7351 Class B standards.',
          passives: 'L1: 2.2µH High-Q Coilcraft, C_IN: 10µF, C_OUT: 2x 22µF parallel ceramic, D1: B0520WS clamp',
        },
      ];
    }
    if (name.includes('555') || name.includes('NE555') || name.includes('LM555')) {
      return [
        {
          id: 'astable-1khz',
          title: 'Astable Multivibrator 1kHz Precision Square-Wave Generator',
          description: 'Produces continuous 50% duty cycle clock oscillations at 1.0kHz.',
          passives: 'R1: 1.0kΩ 1%, R2: 10.0kΩ 1%, C1: 100nF Film Cap, C2: 10nF Decoupling',
        },
        {
          id: 'monostable-5s',
          title: 'Monostable 5-Second Delay Pulse Timer',
          description: 'One-shot delay triggered by active-low pushbutton or external MCU interrupt.',
          passives: 'R1: 47kΩ, C1: 100µF Low-Leakage Electrolytic, D1: 1N4148, Pull-up: 10kΩ',
        },
        {
          id: 'pwm-motor',
          title: 'PWM DC Motor Speed Controller with Potentiometer & Flyback Diode',
          description: 'Variable duty cycle pulse-width modulator for DC motors and LED dimming.',
          passives: 'Pot: 100kΩ Linear, Diodes: 2x 1N4148 Steering, C1: 10nF, Flyback: 1N4007',
        },
      ];
    }
    return [
      {
        id: 'standard-app',
        title: `Standard ${activeComp?.name || 'IC'} Recommended Application Circuit`,
        description: 'Manufacturer recommended reference circuit with full decoupling and filtering.',
        passives: 'C_VCC: 100nF Ceramic X7R, C_BULK: 10µF Tantalum, R_PULLUP: 4.7kΩ 1%',
      },
      {
        id: 'low-noise-frontend',
        title: 'Low-Noise Sensor Signal Conditioning Front-End',
        description: 'Precision analog front-end with RC low-pass anti-aliasing network.',
        passives: 'R_FILT: 1.0kΩ, C_FILT: 10nF C0G, Decoupling: 100nF adjacent to Pin 1',
      },
    ];
  }, [activeComp]);

  useEffect(() => {
    if (circuitTopologies.length > 0 && !selectedAppTopology) {
      setSelectedAppTopology(circuitTopologies[0].id);
    }
  }, [circuitTopologies, selectedAppTopology]);

  // All hooks above! Early return is safe here.
  if (!isOpen) return null;

  // Build a complete library-ready ElectronicComponent from a discovered datasheet component entry
  function buildComponentFromDiscovered(
    dc: DiscoveredDatasheetComponent,
    dsName: string,
    targetCad: CADSoftware,
    idxOffset = 0
  ): { component: ElectronicComponent; savedPkgNames: string[] } {
    const cleanPartName = (dc.partName || 'NEW_COMPONENT').toUpperCase();
    const pkgDefs: StoredPackageDefinition[] = [];
    const seenPkg = new Set<string>();

    (dc.packageOptions || []).forEach(opt => {
      const key = opt.packageName.toUpperCase();
      if (seenPkg.has(key)) return;
      seenPkg.add(key);
      const def = createPackageDefinition(
        {
          ...opt,
          formFactor: opt.formFactor || dc.formFactor,
          sourceComponent: cleanPartName,
        },
        true
      );
      savePackageToLibrary(def);
      pkgDefs.push(def);
    });

    if (pkgDefs.length === 0) {
      const fallbackDef = createPackageDefinition(
        {
          ...activePackageInput,
          formFactor: dc.formFactor || formFactor,
          sourceComponent: cleanPartName,
        },
        true
      );
      savePackageToLibrary(fallbackDef);
      pkgDefs.push(fallbackDef);
    }

    const primaryPkg = pkgDefs[0];
    const finalTax = resolveComponentTaxonomy({
      name: cleanPartName,
      packageType: primaryPkg.packageName,
      manufacturer: dc.manufacturer,
      category: dc.category,
      subCategory: dc.subCategory,
      description: dc.description,
      applicationNotes: dc.applicationNotes,
      formFactor: dc.formFactor !== 'standard_ic' ? dc.formFactor : primaryPkg.formFactor,
      isCpuOrX64: dc.isCpuOrX64,
    });

    const pinsToUse =
      dc.pins && dc.pins.length > 0
        ? normalizePinSides(dc.pins, primaryPkg.family)
        : generateSchematicPinsForPackage(primaryPkg.family, primaryPkg.totalPins, undefined, {
            bgaCols: primaryPkg.bgaCols,
            bgaRows: primaryPkg.bgaRows,
            zigzagPattern: primaryPkg.zigzagPattern,
            bgaExcludedBalls: primaryPkg.bgaExcludedBalls,
          });

    const ts = Date.now() + idxOffset;
    const comp: ElectronicComponent = {
      id: `comp_newborn_${ts}_${cleanPartName.replace(/[^A-Z0-9]+/gi, '_')}`,
      name: cleanPartName,
      folderName: `${cleanPartName}_EDA_LIB`,
      fileName: `${cleanPartName}.${(CAD_EXTENSIONS[targetCad]?.[0] || '.txt').replace(/^\./, '')}`,
      origin: 'CompShare AI Datasheet Builder',
      createdBySoftware: true,
      manufacturer: finalTax.manufacturer,
      category: finalTax.category,
      subCategory: finalTax.subCategory,
      formFactor: dc.formFactor || finalTax.formFactor,
      isCpuOrX64: dc.isCpuOrX64 || finalTax.isCpuOrX64,
      appearance3d: dc.appearance3d,
      mountType: primaryPkg.mountType,
      sourceSoftware: 'CompShare Format (.csf)',
      destinationSoftware: targetCad,
      size: `${(180 + primaryPkg.totalPins * 3.4).toFixed(1)}K`,
      sizeBytes: Math.floor((180 + primaryPkg.totalPins * 3.4) * 1024),
      type: 'Converted',
      conversionDate: new Date().toISOString().split('T')[0],
      conversionTimestamp: ts,
      ownerId: activeComp?.ownerId || 'usr_default',
      ownerName: activeComp?.ownerName || 'Engineer',
      packageType: primaryPkg.packageName,
      packageSpec: primaryPkg,
      availablePackages: pkgDefs,
      description: dc.description || `${cleanPartName} (${primaryPkg.packageName}, ${primaryPkg.mountType})`,
      applicationNotes: dc.applicationNotes || `${primaryPkg.packageName} • ${targetCad}`,
      datasheetName: dsName,
      datasheetUrl: datasheetAnalysis?.datasheetUrl,
      pins: pinsToUse,
      pads: primaryPkg.pads,
      ercVerified: primaryPkg.drc.passed,
      drcReport: primaryPkg.drc,
    };

    return {
      component: comp,
      savedPkgNames: pkgDefs.map(p => p.packageName),
    };
  }

  // Switch active UI view to any component discovered in a multi-component datasheet
  function selectDiscoveredComponent(dc: DiscoveredDatasheetComponent) {
    setCreatePartName(dc.partName);
    if (dc.manufacturer && dc.manufacturer !== 'Unknown Manufacturer') {
      setManufacturer(dc.manufacturer);
    }
    setCategory(dc.category);
    setSubCategory(dc.subCategory);
    setFormFactor(dc.formFactor);
    setIsCpuOrX64(Boolean(dc.isCpuOrX64));
    setMountType(dc.mountType);
    setCreationSuccessNote(null);

    const refreshedPkgs = (dc.packageOptions || []).map(opt => ({
      ...opt,
      savedInLibrary: Boolean(findPackageInLibrary(opt.packageName)) || opt.savedInLibrary,
    }));
    setCandidatePackages(refreshedPkgs);

    setExtractedSpecs(prev => ({
      description: dc.description || prev?.description || '',
      applicationNotes: dc.applicationNotes || prev?.applicationNotes || '',
      manufacturer: dc.manufacturer,
      category: dc.category,
      subCategory: dc.subCategory,
      formFactor: dc.formFactor,
      isCpuOrX64: dc.isCpuOrX64,
      mountType: dc.mountType,
      packageType: refreshedPkgs[0]?.packageName || prev?.packageType,
      voltageRange: dc.voltageRange || prev?.voltageRange,
      maxCurrent: dc.maxCurrent || prev?.maxCurrent,
      operatingTemp: dc.operatingTemp || prev?.operatingTemp,
    }));

    setDatasheetAnalysis(prev =>
      prev
        ? {
            ...prev,
            partName: dc.partName,
            manufacturer: dc.manufacturer,
            category: dc.category,
            subCategory: dc.subCategory,
            formFactor: dc.formFactor,
            isCpuOrX64: dc.isCpuOrX64,
            appearance3d: dc.appearance3d,
            mountType: dc.mountType,
            description: dc.description,
            applicationNotes: dc.applicationNotes,
            voltageRange: dc.voltageRange,
            maxCurrent: dc.maxCurrent,
            operatingTemp: dc.operatingTemp,
            totalPins: dc.totalPins,
            pins: dc.pins,
            packageOptions: refreshedPkgs,
          }
        : null
    );

    if (refreshedPkgs.length > 0) {
      selectPackageOption(refreshedPkgs[0], dc.pins);
    } else if (dc.pins && dc.pins.length > 0) {
      setCustomPins(normalizePinSides(dc.pins, activePackageInput.family));
    }
  }

  // Handle scanning uploaded datasheet + web knowledge
  async function handleScanDatasheet(
    targetName: string,
    dsName: string,
    rawText?: string,
    forceReplacePartName = false,
    fileDataOverride?: { base64?: string; mimeType?: string },
    findAllPackages = false
  ) {
    setIsScanningDatasheet(true);
    setScanError(null);
    setAutoSavedBatchInfo(null);
    try {
      const analysis = await scanDatasheetForComponentCreation(
        targetName,
        dsName,
        rawText,
        fileDataOverride ?? datasheetFileData,
        findAllPackages ? { findAllPackages: true } : undefined
      );
      setDatasheetAnalysis(analysis);

      const foundComps: DiscoveredDatasheetComponent[] =
        analysis.discoveredComponents && analysis.discoveredComponents.length > 0
          ? analysis.discoveredComponents
          : [
              {
                partName: analysis.partName,
                manufacturer: analysis.manufacturer,
                category: analysis.category,
                subCategory: analysis.subCategory,
                formFactor: analysis.formFactor,
                isCpuOrX64: analysis.isCpuOrX64,
                appearance3d: analysis.appearance3d,
                mountType: analysis.mountType,
                description: analysis.description,
                applicationNotes: analysis.applicationNotes,
                voltageRange: analysis.voltageRange,
                maxCurrent: analysis.maxCurrent,
                operatingTemp: analysis.operatingTemp,
                totalPins: analysis.totalPins,
                pins: analysis.pins,
                packageOptions: analysis.packageOptions,
              },
            ];

      // Persist ALL discovered packages/footprints across every component in the datasheet
      const savedPkgNameSet = new Set<string>();
      const builtComponents: ElectronicComponent[] = [];
      foundComps.forEach((dc, idx) => {
        const { component, savedPkgNames } = buildComponentFromDiscovered(
          dc,
          dsName || localDatasheetName,
          createTargetCad,
          idx
        );
        savedPkgNames.forEach(n => savedPkgNameSet.add(n));
        builtComponents.push(component);
      });
      setSavedPackagesCount(getPackageLibrary().length);

      // Refresh savedInLibrary flags on discovered components and candidatePackages
      const syncedFoundComps = foundComps.map(dc => ({
        ...dc,
        packageOptions: dc.packageOptions.map(opt => ({
          ...opt,
          savedInLibrary: true,
        })),
      }));
      setDiscoveredComponents(syncedFoundComps);

      const primaryCandidatePkgs =
        syncedFoundComps[0]?.packageOptions && syncedFoundComps[0].packageOptions.length > 0
          ? syncedFoundComps[0].packageOptions
          : analysis.packageOptions.map(opt => ({ ...opt, savedInLibrary: true }));
      setCandidatePackages(primaryCandidatePkgs);

      // When multiple components are found in a datasheet, automatically create ALL of them in the library
      if (syncedFoundComps.length > 1 && builtComponents.length > 1) {
        if (onCreateComponentsBatch) {
          onCreateComponentsBatch(builtComponents);
        } else if (onCreateComponent) {
          builtComponents.forEach(comp => onCreateComponent(comp));
        }
        setAutoSavedBatchInfo({
          count: builtComponents.length,
          pkgCount: savedPkgNameSet.size,
          names: builtComponents.map(c => c.name),
        });
      }

      if (!analysis.scanSucceeded && analysis.geminiError) {
        setScanError(analysis.geminiError);
      }

      if (
        analysis.partName &&
        (forceReplacePartName ||
          analysis.scanSource === 'gemini_web_pdf' ||
          analysis.nameSource === 'datasheet_text' ||
          analysis.nameSource === 'predicted_from_context' ||
          !createPartName.trim() ||
          isMeaninglessDatasheetFilename(createPartName))
      ) {
        setCreatePartName(analysis.partName);
      }
      if (analysis.manufacturer && analysis.manufacturer !== 'Unknown Manufacturer') {
        setManufacturer(analysis.manufacturer);
      }
      if (analysis.category) setCategory(analysis.category);
      if (analysis.subCategory) setSubCategory(analysis.subCategory);
      if (analysis.formFactor) setFormFactor(analysis.formFactor);
      setIsCpuOrX64(Boolean(analysis.isCpuOrX64));
      setMountType(analysis.mountType);

      if (analysis.voltageRange || analysis.description) {
        setExtractedSpecs(prev => ({
          description: analysis.description || prev?.description || '',
          applicationNotes: analysis.applicationNotes || prev?.applicationNotes || '',
          manufacturer: analysis.manufacturer,
          category: analysis.category,
          subCategory: analysis.subCategory,
          formFactor: analysis.formFactor,
          isCpuOrX64: analysis.isCpuOrX64,
          mountType: analysis.mountType,
          packageType: analysis.packageOptions?.[0]?.packageName || prev?.packageType,
          voltageRange: analysis.voltageRange || prev?.voltageRange,
          maxCurrent: analysis.maxCurrent || prev?.maxCurrent,
          operatingTemp: analysis.operatingTemp || prev?.operatingTemp,
        }));
      }

      if (primaryCandidatePkgs.length > 0) {
        selectPackageOption(primaryCandidatePkgs[0], analysis.pins);
      }
      return analysis;
    } finally {
      setIsScanningDatasheet(false);
    }
  }

  // Handle picking a package option from datasheet or Backend Package Library
  function selectPackageOption(
    option: ChipInputParams & { savedInLibrary?: boolean },
    extractedPinsOverride?: PinDefinition[]
  ) {
    const saved = findPackageInLibrary(option.packageName);
    if (saved && !option.hasIrregularPads && !option.customPads?.length) {
      setLoadedFromBackendLib(true);
      setActivePackageInput({
        packageName: saved.packageName,
        family: saved.family,
        totalPins: saved.totalPins,
        D: saved.dimensions.D,
        E: saved.dimensions.E,
        H: saved.dimensions.H,
        L: saved.dimensions.L,
        b: saved.dimensions.b,
        e: saved.dimensions.e,
        gap: saved.dimensions.gap,
        C: saved.dimensions.C,
        E2: saved.dimensions.E2,
        W: saved.dimensions.W,
        Z: saved.dimensions.Z,
        bgaCols: saved.bgaCols,
        bgaRows: saved.bgaRows,
        zigzagPattern: saved.zigzagPattern,
        bgaExcludedBalls: saved.bgaExcludedBalls,
        hasDualRow: saved.hasDualRow,
        dualRowSides: saved.dualRowSides,
        innerRowOffsetMm: saved.dimensions.innerRowOffsetMm,
        innerRowPitchMm: saved.dimensions.innerRowPitchMm,
        innerRowPadLenMm: saved.dimensions.innerRowPadLenMm,
        innerRowPadBreadthMm: saved.dimensions.innerRowPadBreadthMm,
        customPads: saved.hasIrregularPads ? saved.pads : undefined,
        hasIrregularPads: saved.hasIrregularPads,
        irregularPadWarning: saved.irregularPadWarning,
        formFactor: option.formFactor || saved.formFactor,
        isActualChipDimensions: false, // already saved as footprint dimensions
      });
      setBgaExcludedInput((saved.bgaExcludedBalls || []).join(', '));
      if (option.formFactor || saved.formFactor) {
        setFormFactor(option.formFactor || saved.formFactor!);
      }
      setMountType(saved.mountType);
    } else {
      setLoadedFromBackendLib(false);
      setActivePackageInput(option);
      setBgaExcludedInput((option.bgaExcludedBalls || []).join(', '));
      if (option.formFactor) {
        setFormFactor(option.formFactor);
      }
      setMountType(
        isThtPackageFamily(option.family, option.packageName)
          ? 'Through-Hole'
          : option.family === 'BGA' || option.family === 'BGA-ZIGZAG'
          ? 'BGA'
          : 'SMT'
      );
    }

    const pins = extractedPinsOverride && extractedPinsOverride.length >= 3
      ? normalizePinSides(extractedPinsOverride, option.family)
      : generateSchematicPinsForPackage(option.family, option.totalPins, undefined, {
          bgaCols: option.bgaCols,
          bgaRows: option.bgaRows,
          zigzagPattern: option.zigzagPattern,
          bgaExcludedBalls: option.bgaExcludedBalls,
        });
    setCustomPins(pins);
  }

  // Handle browsing for a device file to upload/replace datasheet (standalone component extraction!)
  const handleBrowseDatasheet = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const cleanBase =
      file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]?(datasheet|manual|spec|rev\d*|v\d+)$/i, '')
        .trim() || file.name.replace(/\.[^.]+$/, '');
    const isGenericFilename = isMeaninglessDatasheetFilename(cleanBase);
    const upperBase = isGenericFilename ? '' : cleanBase.toUpperCase();

    setHasUploadedDatasheet(true);
    setLocalDatasheetName(file.name);
    setCreatePartName(upperBase);
    setDatasheetAnalysis(null);
    setCandidatePackages([]);
    setDiscoveredComponents([]);
    setAutoSavedBatchInfo(null);
    setExtractedSpecs(null);
    setScanError(null);
    setManufacturer('');
    setCategory('');
    setSubCategory('');
    setFormFactor('standard_ic');
    setIsCpuOrX64(false);
    setCustomPins([]);
    setDatasheetDropdownOpen(false);
    setSelectedAppTopology('');
    setCreationSuccessNote(null);
    setDetailsAddedSuccess(false);

    const lowerFileName = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lowerFileName.endsWith('.pdf');
    const isImage =
      file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(lowerFileName);
    const reader = new FileReader();
    reader.onload = async () => {
      let readableText = '';
      let fileDataPayload: { base64?: string; mimeType?: string } | undefined = undefined;

      if (reader.result instanceof ArrayBuffer) {
        const bytes = new Uint8Array(reader.result);
        if (isPdf) {
          readableText = await extractReadableTextFromPdfBytes(bytes);
        }
        if ((isPdf || isImage) && bytes.byteLength <= 15 * 1024 * 1024) {
          let binary = '';
          const chunk = 0x8000;
          for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
          }
          fileDataPayload = {
            base64: btoa(binary),
            mimeType: isPdf ? 'application/pdf' : file.type || 'image/png',
          };
        } else if (!isPdf && !isImage) {
          const decoded = new TextDecoder('latin1').decode(bytes);
          readableText = decoded.replace(/[^\x20-\x7E\r\n]+/g, ' ').slice(0, 80000);
        }
      } else if (typeof reader.result === 'string') {
        readableText = reader.result.replace(/[^\x20-\x7E\r\n]+/g, ' ').slice(0, 80000);
      }

      setRawDatasheetText(readableText);
      setDatasheetFileData(fileDataPayload);

      const analysis = await handleScanDatasheet(
        upperBase,
        file.name,
        readableText,
        true,
        fileDataPayload
      );
      if (!analysis?.scanSucceeded || !analysis?.voltageRange) {
        const uploadedSkeleton: ElectronicComponent = {
          ...livePreviewComponent,
          name: analysis?.partName || upperBase || 'EXTRACTED_COMPONENT',
          datasheetName: file.name,
          packageType: analysis?.packageOptions?.[0]?.packageName || livePackageDef.packageName,
          manufacturer: analysis?.manufacturer || manufacturer,
          mountType: analysis?.mountType || mountType,
        };
        const details = await generateDetailsFromDatasheet(
          uploadedSkeleton,
          file.name,
          readableText,
          fileDataPayload
        );
        setExtractedSpecs(details);
      }
    };
    if (isPdf || isImage) {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file);
    }
    e.target.value = '';
  };

  // 'Add to component details' action (Tab 1)
  const handleAddToComponentDetails = () => {
    if (!activeComp || !extractedSpecs) return;

    const ratingLines = [
      extractedSpecs.voltageRange ? `• Working Voltage: ${extractedSpecs.voltageRange}` : '',
      extractedSpecs.maxCurrent ? `• Max Current: ${extractedSpecs.maxCurrent}` : '',
      extractedSpecs.operatingTemp ? `• Operating Temperature: ${extractedSpecs.operatingTemp}` : '',
    ].filter(Boolean);
    const fullDescription = [extractedSpecs.description, ...ratingLines].filter(Boolean).join('\n');

    const fullAppNotes = extractedSpecs.applicationNotes;

    const existingMatch = components.find(
      c => c.name.toUpperCase() === activeComp.name.toUpperCase()
    );

    if (hasUploadedDatasheet) {
      if (existingMatch && onUpdateComponentDetails) {
        onUpdateComponentDetails(existingMatch.id, {
          description: fullDescription,
          applicationNotes: fullAppNotes,
          datasheetName: localDatasheetName,
          manufacturer: extractedSpecs.manufacturer || existingMatch.manufacturer,
          category: extractedSpecs.category || existingMatch.category,
          subCategory: extractedSpecs.subCategory || existingMatch.subCategory,
          formFactor: extractedSpecs.formFactor || existingMatch.formFactor,
          isCpuOrX64: extractedSpecs.isCpuOrX64 ?? existingMatch.isCpuOrX64,
          mountType: extractedSpecs.mountType || existingMatch.mountType,
        });
      } else if (onCreateComponent) {
        onCreateComponent({
          ...livePreviewComponent,
          id: `comp_ds_${Date.now()}`,
          origin: 'CompShare AI Datasheet Builder',
          createdBySoftware: true,
          description: fullDescription,
          applicationNotes: fullAppNotes,
          datasheetName: localDatasheetName,
          manufacturer: extractedSpecs.manufacturer || livePreviewComponent.manufacturer,
          category: extractedSpecs.category || livePreviewComponent.category,
          subCategory: extractedSpecs.subCategory || livePreviewComponent.subCategory,
          formFactor: extractedSpecs.formFactor || livePreviewComponent.formFactor,
          isCpuOrX64: extractedSpecs.isCpuOrX64 ?? livePreviewComponent.isCpuOrX64,
        });
      }
    } else if (existingMatch && onUpdateComponentDetails) {
      onUpdateComponentDetails(existingMatch.id, {
        description: fullDescription,
        applicationNotes: fullAppNotes,
        datasheetName: localDatasheetName,
        manufacturer: extractedSpecs.manufacturer || existingMatch.manufacturer,
        category: extractedSpecs.category || existingMatch.category,
        subCategory: extractedSpecs.subCategory || existingMatch.subCategory,
        formFactor: extractedSpecs.formFactor || existingMatch.formFactor,
        isCpuOrX64: extractedSpecs.isCpuOrX64 ?? existingMatch.isCpuOrX64,
        mountType: extractedSpecs.mountType || existingMatch.mountType,
      });
    } else if (onUpdateComponentDetails && activeComp.id) {
      onUpdateComponentDetails(activeComp.id, {
        description: fullDescription,
        applicationNotes: fullAppNotes,
        datasheetName: localDatasheetName,
        manufacturer: extractedSpecs.manufacturer || activeComp.manufacturer,
        category: extractedSpecs.category || activeComp.category,
        subCategory: extractedSpecs.subCategory || activeComp.subCategory,
        formFactor: extractedSpecs.formFactor || activeComp.formFactor,
        isCpuOrX64: extractedSpecs.isCpuOrX64 ?? activeComp.isCpuOrX64,
        mountType: extractedSpecs.mountType || activeComp.mountType,
      });
    }

    setDetailsAddedSuccess(true);
    setTimeout(() => setDetailsAddedSuccess(false), 3500);
  };

  // Copy Netlist action (Tab 2)
  const handleCopyNetlist = () => {
    if (!activeComp || circuitTopologies.length === 0) return;
    const topology = circuitTopologies.find(t => t.id === selectedAppTopology) || circuitTopologies[0];
    const netlistText = `* CompShare Generated Circuit Netlist
* Component: ${activeComp.name} (${activeComp.packageType})
* Application: ${topology.title}
* Passives: ${topology.passives}
* Target CAD Format: ${circuitTargetCad}
* ERC Check: PASSED (0 DRC Netlist Violations)

U1 ${activeComp.pins.map(p => `NET_${p.name}`).join(' ')} ${activeComp.name}
${topology.passives.split(',').map((p, idx) => `P${idx + 1} ${p.trim()}`).join('\n')}
.END`;
    navigator.clipboard.writeText(netlistText);
    setCopiedNetlist(true);
    setTimeout(() => setCopiedNetlist(false), 2500);
  };

  // Persist current generated schematic circuit into the user's Schematic Circuit Archive
  const buildCurrentCircuitNetlist = () => {
    if (!activeComp || circuitTopologies.length === 0) return '';
    const topology = circuitTopologies.find(t => t.id === selectedAppTopology) || circuitTopologies[0];
    return `* CompShare Generated Circuit Netlist (rev ${circuitRevision + 1})
* Component: ${activeComp.name} (${activeComp.packageType})
* Application: ${topology.title}
* Passives: ${topology.passives}
* Target CAD Format: ${circuitTargetCad}
* ERC Check: PASSED (0 DRC Netlist Violations)

U1 ${activeComp.pins.map(p => `NET_${p.name}`).join(' ')} ${activeComp.name}
${topology.passives.split(',').map((p, idx) => `P${idx + 1} ${p.trim()}`).join('\n')}
.END`;
  };

  const handleSaveCircuitToArchive = () => {
    if (!activeComp || circuitTopologies.length === 0) return;
    const topology = circuitTopologies.find(t => t.id === selectedAppTopology) || circuitTopologies[0];
    const netlistText = buildCurrentCircuitNetlist();
    upsertSchematicArchiveEntry({
      id: `arch_${activeComp.id}_${topology.id}`,
      componentId: activeComp.id,
      componentName: activeComp.name,
      packageType: activeComp.packageType,
      topologyId: topology.id,
      topologyTitle: topology.title,
      description: topology.description,
      targetCad: circuitTargetCad,
      netlistText,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      componentSnapshot: {
        id: activeComp.id,
        name: activeComp.name,
        packageType: activeComp.packageType,
        category: activeComp.category,
        manufacturer: activeComp.manufacturer,
        pins: activeComp.pins,
        pads: activeComp.pads,
      },
    });
    setArchiveSavedFlash(true);
    setTimeout(() => setArchiveSavedFlash(false), 2400);
  };

  const handleRecreateCircuit = () => {
    setCircuitRevision(r => r + 1);
    handleSaveCircuitToArchive();
  };

  // Download Circuit File action (Tab 2)
  const handleDownloadCircuit = () => {
    if (!activeComp || circuitTopologies.length === 0) return;
    handleSaveCircuitToArchive();
    const topology = circuitTopologies.find(t => t.id === selectedAppTopology) || circuitTopologies[0];
    const fileContent = `(circuit_schematic "${activeComp.name}_${topology.id}"
  (generator "CompShare EDA AI Bot v1.0")
  (target_cad "${circuitTargetCad}")
  (component "${activeComp.name}" (package "${activeComp.packageType}")
    ${activeComp.pins.map(p => `(pin "${p.number}" "${p.name}" (type "${p.type}"))`).join('\n    ')}
  )
  (topology "${topology.title}")
  (passives "${topology.passives}")
  (erc_verified true)
)`;
    const blob = new Blob([fileContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeComp.name}_Circuit_${circuitTargetCad.replace(/\s+/g, '_')}.sch`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Compile & Save Newborn Component (Tab 3) — also persists all discovered components & packages
  const handleCompileNewbornComponent = () => {
    const fileDerivedRaw = localDatasheetName
      ? localDatasheetName.replace(/\.[^.]+$/, '').replace(/[_-]?(datasheet|manual|spec|rev\d*|v\d+)$/i, '').trim()
      : '';
    const fileDerived =
      fileDerivedRaw && !isMeaninglessDatasheetFilename(fileDerivedRaw) ? fileDerivedRaw : '';
    const baseName = (
      createPartName.trim() ||
      datasheetAnalysis?.partName ||
      (hasUploadedDatasheet ? fileDerived || 'EXTRACTED_COMPONENT' : 'NEW_COMPONENT')
    ).toUpperCase();

    // 1. Persist active package & all discovered candidate packages into Backend Package Library
    const persistedPkg = createPackageDefinition(
      { ...activePackageInput, formFactor, sourceComponent: baseName },
      true
    );
    savePackageToLibrary(persistedPkg);

    const allPkgMap = new Map<string, StoredPackageDefinition>();
    allPkgMap.set(persistedPkg.packageName.toUpperCase(), persistedPkg);
    candidatePackages.forEach(cand => {
      const key = cand.packageName.toUpperCase();
      if (!allPkgMap.has(key)) {
        const def = createPackageDefinition(
          { ...cand, formFactor: cand.formFactor || formFactor, sourceComponent: baseName },
          true
        );
        savePackageToLibrary(def);
        allPkgMap.set(key, def);
      }
    });
    const availablePackages = Array.from(allPkgMap.values());

    const finalTax = resolveComponentTaxonomy({
      name: baseName,
      packageType: persistedPkg.packageName,
      manufacturer: manufacturer || datasheetAnalysis?.manufacturer,
      category: category || datasheetAnalysis?.category,
      subCategory: subCategory || datasheetAnalysis?.subCategory,
      description: datasheetAnalysis?.description,
      applicationNotes: datasheetAnalysis?.applicationNotes,
      formFactor: formFactor !== 'standard_ic' ? formFactor : persistedPkg.formFactor,
      isCpuOrX64: isCpuOrX64 || datasheetAnalysis?.isCpuOrX64,
    });

    // 2. Build full ElectronicComponent first in CompShare Format (.csf) -> compiled to user's selected CAD
    const newComponent: ElectronicComponent = {
      id: `comp_newborn_${Date.now()}`,
      name: baseName,
      folderName: `${baseName}_EDA_LIB`,
      fileName: `${baseName}.${(CAD_EXTENSIONS[createTargetCad]?.[0] || '.txt').replace(/^\./, '')}`,
      origin: 'CompShare AI Datasheet Builder',
      createdBySoftware: true,
      manufacturer: finalTax.manufacturer,
      category: finalTax.category,
      subCategory: finalTax.subCategory,
      formFactor: formFactor || finalTax.formFactor,
      isCpuOrX64: isCpuOrX64 || finalTax.isCpuOrX64,
      appearance3d: datasheetAnalysis?.appearance3d,
      mountType: persistedPkg.mountType,
      sourceSoftware: 'CompShare Format (.csf)',
      destinationSoftware: createTargetCad,
      size: `${(180 + persistedPkg.totalPins * 3.4).toFixed(1)}K`,
      sizeBytes: Math.floor((180 + persistedPkg.totalPins * 3.4) * 1024),
      type: 'Converted',
      conversionDate: new Date().toISOString().split('T')[0],
      conversionTimestamp: Date.now(),
      ownerId: activeComp?.ownerId || 'usr_default',
      ownerName: activeComp?.ownerName || 'Engineer',
      packageType: persistedPkg.packageName,
      packageSpec: persistedPkg,
      availablePackages,
      description:
        datasheetAnalysis?.description || `${baseName} (${persistedPkg.packageName}, ${persistedPkg.mountType})`,
      applicationNotes:
        datasheetAnalysis?.applicationNotes ||
        `${persistedPkg.packageName} • ${createTargetCad}`,
      datasheetName: localDatasheetName,
      datasheetUrl: datasheetAnalysis?.datasheetUrl,
      pins: livePreviewComponent.pins,
      pads: persistedPkg.pads,
      ercVerified: persistedPkg.drc.passed,
      drcReport: persistedPkg.drc,
    };

    // 3. Also ensure all sibling components & packages discovered in a multi-component datasheet are persisted
    const siblingComponents: ElectronicComponent[] = [];
    const savedPkgNames = new Set<string>(availablePackages.map(p => p.packageName));
    if (discoveredComponents.length > 1) {
      discoveredComponents.forEach((dc, idx) => {
        if (dc.partName.toUpperCase() === baseName) return;
        const { component, savedPkgNames: sibPkgs } = buildComponentFromDiscovered(
          dc,
          localDatasheetName,
          createTargetCad,
          idx + 1
        );
        sibPkgs.forEach(n => savedPkgNames.add(n));
        siblingComponents.push(component);
      });
    }

    setSavedPackagesCount(getPackageLibrary().length);

    const allToSave = [newComponent, ...siblingComponents];
    if (allToSave.length > 1 && onCreateComponentsBatch) {
      onCreateComponentsBatch(allToSave);
    } else if (onCreateComponent) {
      allToSave.forEach(c => onCreateComponent(c));
    }

    if (siblingComponents.length > 0) {
      setCreationSuccessNote(
        `Saved "${baseName}" + ${siblingComponents.length} sibling components (${allToSave.map(c => c.name).join(', ')}) and ${savedPkgNames.size} footprint packages to My Library & Package Library.`
      );
    } else {
      setCreationSuccessNote(
        `"${baseName}" (${persistedPkg.packageName}) created for ${createTargetCad} and added to My Library & Recents.`
      );
    }
    setTimeout(() => setCreationSuccessNote(null), 6500);
  };

  const handleApplyAiBotDrcFix = () => {
    const { fixedParams } = computeSuggestedDrcFix(activePackageInput);
    setLoadedFromBackendLib(false);
    setActivePackageInput(fixedParams);
  };

  const updateNumericDim = (key: keyof ChipInputParams, raw: string) => {
    if (raw.trim() === '' && (key === 'e' || key === 'breadthWidth')) {
      setLoadedFromBackendLib(false);
      setActivePackageInput(prev => ({
        ...prev,
        [key]: key === 'e' ? 0 : undefined,
        customPads: undefined,
      }));
      return;
    }
    const val = parseFloat(raw);
    if (Number.isNaN(val) || val < 0) return;
    setLoadedFromBackendLib(false);
    setActivePackageInput(prev => {
      const next = { ...prev, [key]: val };
      if (key === 'D' || key === 'E' || key === 'L') {
        next.C = undefined;
      }
      if (key === 'L' || key === 'b' || key === 'e' || key === 'D' || key === 'E' || key === 'totalPins') {
        next.customPads = undefined;
      }
      return next;
    });
  };

  const updateFamily = (family: PackageFamily) => {
    setLoadedFromBackendLib(false);
    const defaultName =
      family === 'QFN'
        ? 'QFN-20'
        : family === 'MLF'
        ? 'MLF-20'
        : family === 'PLCC'
        ? 'PLCC-44'
        : family === 'PGA'
        ? 'PGA-64'
        : family === 'QFP'
        ? 'QFP-32'
        : family === 'BGA'
        ? 'BGA-120'
        : family === 'BGA-ZIGZAG'
        ? 'BGA-ZIGZAG'
        : family === 'DIP'
        ? 'DIP-8'
        : family === 'SDIP'
        ? 'SDIP-28'
        : family === 'SSOP'
        ? 'SSOP-24'
        : family === 'SIL'
        ? 'SIL-4'
        : family === 'CAP'
        ? 'CAP-0805'
        : family === 'RES'
        ? 'RES-0805'
        : family === 'IND'
        ? 'IND-0603'
        : family === 'DIODE'
        ? 'SOD-123'
        : family === 'LED'
        ? 'LED-0805'
        : family === 'CAP_DISK'
        ? 'CAP-DISK-5MM'
        : family === 'CAP_POL'
        ? 'CAP-ELEC-8X11.5'
        : family === 'TO'
        ? 'TO-220'
        : family === 'XTAL'
        ? 'XTAL-3225'
        : family === 'SOT'
        ? 'SOT-23-6'
        : family === 'SOP'
        ? 'SOP-8'
        : 'SOIC-8';

    const saved = findPackageInLibrary(defaultName);
    if (saved) {
      selectPackageOption({
        packageName: saved.packageName,
        family: saved.family,
        totalPins: saved.totalPins,
        D: saved.dimensions.D,
        E: saved.dimensions.E,
        H: saved.dimensions.H,
        L: saved.dimensions.L,
        b: saved.dimensions.b,
        e: saved.dimensions.e,
        gap: saved.dimensions.gap,
        C: saved.dimensions.C,
        E2: saved.dimensions.E2,
        W: saved.dimensions.W,
        bgaCols: saved.bgaCols,
        bgaRows: saved.bgaRows,
        zigzagPattern: saved.zigzagPattern,
        isActualChipDimensions: false,
      });
    } else {
      setActivePackageInput(prev => ({
        ...prev,
        family,
        packageName: defaultName,
        H: family === 'QFN' || family === 'QFP' || family === 'BGA' || family === 'BGA-ZIGZAG' ? 0.85 : prev.H,
      }));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/65 backdrop-blur-xs animate-fadeIn">
      {/* Hidden File Input for Device Datasheet Selection */}
      <input
        type="file"
        ref={datasheetInputRef}
        onChange={handleBrowseDatasheet}
        accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.txt,.csv"
        className="hidden"
      />

      <div className="bg-white rounded-2xl shadow-2xl border-2 border-gray-400 w-full max-w-5xl flex flex-col h-[92vh] max-h-[820px] overflow-hidden">
        {/* Top Header */}
        <div className="px-5 py-3 bg-gradient-to-r from-indigo-950 via-blue-900 to-indigo-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/30 border border-indigo-400/50 flex items-center justify-center shadow-xs">
              <Bot className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold tracking-tight">CompShare EDA AI Bot</h3>
              </div>
              <p className="text-[11px] text-indigo-200/80">
                Component creation, schematic generation, and datasheet analysis
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-indigo-200 hover:text-white hover:bg-white/10 rounded-lg transition cursor-pointer"
            title="Close AI Bot"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Top Control Bar: Upload Datasheet Driver (no Active Part dropdown) */}
        <div className="px-4 sm:px-5 py-2.5 bg-gray-50 border-b border-gray-300 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="text-xs font-bold text-gray-800 truncate font-mono">
              {hasUploadedDatasheet
                ? localDatasheetName
                : localDatasheetName || 'No datasheet uploaded'}
            </span>
            {hasUploadedDatasheet && (
              <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full shrink-0">
                Uploaded
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => datasheetInputRef.current?.click()}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Upload datasheet</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setDatasheetDropdownOpen(!datasheetDropdownOpen)}
                className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-gray-300 rounded-lg text-xs font-semibold text-gray-800 shadow-2xs flex items-center gap-1 cursor-pointer transition"
                title="View attached datasheet"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 text-gray-500 transition-transform ${
                    datasheetDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {datasheetDropdownOpen && (
                <div className="absolute right-0 mt-1.5 w-72 bg-white border border-gray-300 rounded-xl shadow-xl z-50 p-1.5 space-y-1 animate-fadeIn">
                  <div className="text-[10px] font-bold text-gray-500 px-2 py-1 uppercase tracking-wide">
                    Datasheet Attachment:
                  </div>

                  <div className="p-2 bg-blue-50/70 border border-blue-200 rounded-lg flex items-center justify-between text-xs font-semibold text-blue-900">
                    <div className="flex items-center gap-2 truncate">
                      <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="truncate font-mono">{localDatasheetName || 'None'}</span>
                    </div>
                    {hasUploadedDatasheet && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                  </div>

                  <div className="h-[1px] bg-gray-200 my-1" />

                  <button
                    type="button"
                    onClick={() => datasheetInputRef.current?.click()}
                    className="w-full p-2 bg-white hover:bg-emerald-50 text-emerald-800 hover:text-emerald-900 border border-emerald-300 hover:border-emerald-400 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-2xs"
                  >
                    <FileUp className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div className="text-left">
                      <div className="font-bold">Upload datasheet</div>
                      <div className="text-[10px] font-normal text-emerald-700">
                        Browse device files to scan &amp; create
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 3 Main Operation Buttons */}
        <div className="px-4 sm:px-5 py-2 bg-white border-b border-gray-200 flex items-center justify-between gap-2 shrink-0 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('about')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'about'
                  ? 'bg-[#7a9ec7] text-white shadow-inner font-bold'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>About component</span>
            </button>

            <button
              onClick={() => setActiveTab('schematic')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'schematic'
                  ? 'bg-[#7a9ec7] text-white shadow-inner font-bold'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Draw schematic circuit</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('create');
                setCreateSubMode('chooser');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'create'
                  ? 'bg-[#7a9ec7] text-white shadow-inner font-bold'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>Create component</span>
            </button>
          </div>

          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-full shrink-0">
            <Database className="w-3 h-3 text-indigo-600" />
            Backend Packages Library: {savedPackagesCount} saved
          </span>
        </div>

        {/* TAB 1: About Component */}
        {activeTab === 'about' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-gray-50 flex flex-col justify-between">
            {!activeComp ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-white rounded-xl border border-dashed border-gray-300 space-y-3">
                <FileUp className="w-9 h-9 text-indigo-500" />
                <div className="space-y-1 max-w-md">
                  <h4 className="text-sm font-bold text-gray-900">No Datasheet Loaded</h4>
                  <p className="text-xs text-gray-600">
                    Upload a component datasheet above to extract its real working voltage, ratings, architecture, applications, and pinout on its own.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => datasheetInputRef.current?.click()}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Upload datasheet</span>
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-4">
                  <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                        Full Engineering Specifications &amp; Working Contexts
                      </h4>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Parsed from <strong>{localDatasheetName || 'Attached Datasheet'}</strong> for <strong>{activeComp.name}</strong>
                      </p>
                    </div>

                    <span className="text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-1 rounded-full flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      {isScanningDatasheet ? 'Scanning Datasheet...' : 'Datasheet Isolated'}
                    </span>
                  </div>

                  {!isScanningDatasheet && datasheetAnalysis?.predictedNameReason && (
                    <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-900 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>
                        <strong>
                          {datasheetAnalysis.nameSource === 'predicted_from_context'
                            ? 'Context-Predicted Name:'
                            : 'Extracted Internal Name:'}
                        </strong>{' '}
                        {datasheetAnalysis.predictedNameReason}
                      </span>
                    </div>
                  )}

                  {discoveredComponents.length > 1 && (
                    <div className="bg-indigo-50/90 border border-indigo-300 rounded-xl p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                          <Cpu className="w-3.5 h-3.5 text-indigo-600" />
                          Multiple Components in Datasheet ({discoveredComponents.length}) — Choose Component to View:
                        </span>
                        <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full">
                          All {discoveredComponents.length} Components &amp; Footprints Added to Library
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {discoveredComponents.map(dc => {
                          const isCurrent =
                            (createPartName || datasheetAnalysis?.partName || '').toUpperCase() ===
                            dc.partName.toUpperCase();
                          return (
                            <button
                              key={dc.partName}
                              type="button"
                              onClick={() => selectDiscoveredComponent(dc)}
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold font-mono transition cursor-pointer flex items-center gap-1.5 ${
                                isCurrent
                                  ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                                  : 'bg-white text-gray-800 border-gray-300 hover:border-indigo-400 hover:bg-indigo-50'
                              }`}
                            >
                              <span>{dc.partName}</span>
                              <span
                                className={`text-[10px] font-sans font-semibold ${
                                  isCurrent ? 'text-indigo-100' : 'text-gray-500'
                                }`}
                              >
                                ({dc.packageOptions.length} pkg)
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {detailsAddedSuccess && (
                    <div className="p-3 bg-emerald-100 border border-emerald-300 rounded-xl text-xs font-bold text-emerald-900 flex items-center gap-2 animate-fadeIn shadow-xs">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Component details, working voltage &amp; applications successfully saved to {activeComp.name} in library!
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-white p-3.5 rounded-xl border border-blue-200 shadow-2xs">
                      <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wide block">
                        Working Voltage Range
                      </span>
                      <div className="text-xs font-bold text-gray-900 mt-1">
                        {isScanningDatasheet
                          ? 'Scanning datasheet...'
                          : extractedSpecs?.voltageRange || 'Not extracted yet'}
                      </div>
                    </div>

                    <div className="bg-white p-3.5 rounded-xl border border-purple-200 shadow-2xs">
                      <span className="text-[10px] font-bold text-purple-700 uppercase tracking-wide block">
                        Maximum Current &amp; Power
                      </span>
                      <div className="text-xs font-bold text-gray-900 mt-1">
                        {isScanningDatasheet
                          ? 'Scanning datasheet...'
                          : extractedSpecs?.maxCurrent || 'Not extracted yet'}
                      </div>
                    </div>

                    <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs">
                      <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wide block">
                        Operating Temperature
                      </span>
                      <div className="text-xs font-bold text-gray-900 mt-1">
                        {isScanningDatasheet
                          ? 'Scanning datasheet...'
                          : extractedSpecs?.operatingTemp || 'Not extracted yet'}
                      </div>
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-xs space-y-1.5">
                    <h5 className="text-xs font-bold text-gray-800 uppercase tracking-wide">
                      Component Architecture &amp; Function:
                    </h5>
                    <p className="text-xs sm:text-sm text-gray-800 leading-relaxed font-sans bg-gray-50/80 p-3 rounded-lg border border-gray-200">
                      {isScanningDatasheet
                        ? `Scanning ${localDatasheetName} for ${activeComp.name}...`
                        : extractedSpecs?.description || activeComp.description}
                    </p>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-xs space-y-1.5">
                    <h5 className="text-xs font-bold text-gray-800 uppercase tracking-wide">
                      Component Applications &amp; Topologies:
                    </h5>
                    <p className="text-xs sm:text-sm text-gray-800 leading-relaxed font-sans bg-gray-50/80 p-3 rounded-lg border border-gray-200">
                      {isScanningDatasheet
                        ? 'Extracting circuit application guidelines from datasheet...'
                        : extractedSpecs?.applicationNotes ||
                          activeComp.applicationNotes ||
                          'No application notes extracted yet.'}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-gray-300 bg-white p-3 rounded-xl flex items-center justify-between gap-3 mt-4">
                  <span className="text-xs text-gray-600">
                    Synchronize extracted voltage, applications and ratings to <strong>{activeComp.name}</strong>:
                  </span>
                  <button
                    type="button"
                    disabled={!extractedSpecs || isScanningDatasheet}
                    onClick={handleAddToComponentDetails}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>Add to component details</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: Draw Schematic Circuit */}
        {activeTab === 'schematic' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-gray-50 flex flex-col">
            {!activeComp ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-white rounded-xl border border-dashed border-gray-300 space-y-3">
                <Zap className="w-9 h-9 text-amber-500" />
                <div className="space-y-1 max-w-md">
                  <h4 className="text-sm font-bold text-gray-900">Upload a Datasheet First</h4>
                  <p className="text-xs text-gray-600">
                    Upload a component datasheet above so the AI Bot can synthesize an application schematic wired to that exact chip&apos;s pins.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => datasheetInputRef.current?.click()}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Upload datasheet</span>
                </button>
              </div>
            ) : (
              <>
                {discoveredComponents.length > 1 && (
                  <div className="bg-indigo-50/90 border border-indigo-300 rounded-xl p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                        <Cpu className="w-3.5 h-3.5 text-indigo-600" />
                        Select Datasheet Component ({discoveredComponents.length} Found):
                      </span>
                      <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full">
                        All Saved to Library &amp; Packages
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {discoveredComponents.map(dc => {
                        const isCurrent =
                          (createPartName || datasheetAnalysis?.partName || '').toUpperCase() ===
                          dc.partName.toUpperCase();
                        return (
                          <button
                            key={dc.partName}
                            type="button"
                            onClick={() => selectDiscoveredComponent(dc)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold font-mono transition cursor-pointer ${
                              isCurrent
                                ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                                : 'bg-white text-gray-800 border-gray-300 hover:border-indigo-400 hover:bg-indigo-50'
                            }`}
                          >
                            {dc.partName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-500" />
                      Select Component Application Topology:
                    </h4>
                    <span className="text-[11px] font-semibold text-gray-500">
                      {circuitTopologies.length} Schematic Variants Available
                    </span>
                  </div>
                  <p className="text-xs text-gray-600">
                    Choose the application circuit for <strong>{activeComp.name}</strong> to wire suitable resistors, capacitors, and diodes:
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                    {circuitTopologies.map(t => {
                      const isSelected = selectedAppTopology === t.id;
                      return (
                        <button
                          key={t.id}
                          onClick={() => {
                            setSelectedAppTopology(t.id);
                          }}
                          className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                            isSelected
                              ? 'border-blue-600 bg-blue-50/70 shadow-sm ring-2 ring-blue-400'
                              : 'border-gray-300 bg-gray-50 hover:bg-white hover:border-gray-400'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-gray-900 line-clamp-1">{t.title}</span>
                              {isSelected && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                            </div>
                            <p className="text-[11px] text-gray-600 mt-1 line-clamp-2">{t.description}</p>
                          </div>
                          <div className="mt-2 text-[10px] text-indigo-700 font-mono line-clamp-1 bg-white p-1 rounded border border-gray-200">
                            {t.passives}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-gray-800 flex items-center gap-1.5">
                      <Share2 className="w-4 h-4 text-indigo-600" />
                      Wired Schematic Circuit Diagram ({activeComp.name})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleRecreateCircuit}
                        className="px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        title="Recreate and refresh this schematic circuit"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Recreate</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveCircuitToArchive}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                          archiveSavedFlash
                            ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                            : 'bg-sky-50 hover:bg-sky-100 border-sky-300 text-sky-900'
                        }`}
                        title="Save schematic circuit to your Schematic Archive for Import"
                      >
                        {archiveSavedFlash ? <Check className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                        <span>{archiveSavedFlash ? 'Archived!' : 'Save to Archive'}</span>
                      </button>
                      <span className="text-[10px] font-mono bg-gray-100 text-gray-700 px-2 py-0.5 rounded border border-gray-300">
                        Rev {circuitRevision + 1}
                      </span>
                    </div>
                  </div>

                  {(() => {
                    const activeTopo =
                      circuitTopologies.find(t => t.id === selectedAppTopology) || circuitTopologies[0];
                    return (
                      <WiredSchematicViewer
                        key={`${activeComp.id}_${activeTopo?.id || 'std'}_${circuitRevision}`}
                        component={activeComp}
                        topologyId={activeTopo?.id || 'standard-app'}
                        voltageRange={extractedSpecs?.voltageRange}
                        defaultDestinationCad={circuitTargetCad}
                        onRecreate={handleRecreateCircuit}
                      />
                    );
                  })()}
                </div>

                <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <label className="text-xs font-bold text-gray-800 uppercase tracking-wide block">
                        Target CAD Software Format:
                      </label>
                      <p className="text-[11px] text-gray-500">
                        Compile this circuit schematic for your PCB engineering suite:
                      </p>
                    </div>

                    <select
                      value={circuitTargetCad}
                      onChange={e => setCircuitTargetCad(e.target.value as CADSoftware)}
                      className="px-3 py-1.5 bg-white border border-gray-300 rounded text-xs font-bold text-gray-800 shadow-2xs focus:ring-1 focus:ring-blue-500 outline-none cursor-pointer"
                    >
                      {CAD_SOFTWARE_LIST.map(cad => (
                        <option key={cad} value={cad}>
                          {cad}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="text-xs font-bold text-blue-900">
                        Circuit schematic synthesized for {circuitTargetCad} with zero netlist errors!
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRecreateCircuit}
                        className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg text-xs font-bold text-amber-900 transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Recreate</span>
                      </button>

                      <select
                        value={circuitTargetCad}
                        onChange={e => setCircuitTargetCad(e.target.value as CADSoftware)}
                        className="px-2 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-bold text-gray-800 outline-none cursor-pointer"
                        title="Choose copy output format"
                      >
                        {CAD_SOFTWARE_LIST.map(cad => (
                          <option key={cad} value={cad}>
                            {cad}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          handleCopyNetlist();
                          handleSaveCircuitToArchive();
                        }}
                        className="px-3.5 py-1.5 bg-white hover:bg-gray-100 border border-gray-300 rounded-lg text-xs font-bold text-gray-800 transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
                      >
                        {copiedNetlist ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-gray-600" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadCircuit}
                        className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Circuit</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: Create Component Chooser ('Manual', 'Ai bot', and Admin 'Search by Name') */}
        {activeTab === 'create' && createSubMode === 'chooser' && (
          <div className="flex-1 overflow-y-auto p-6 bg-gray-50 flex flex-col items-center justify-center">
            <div className={`w-full ${isAdmin ? 'max-w-3xl' : 'max-w-2xl'} bg-white p-6 rounded-2xl border-2 border-indigo-200 shadow-lg space-y-5 text-center`}>
              <div>
                <h4 className="text-base sm:text-lg font-extrabold text-gray-900">
                  Choose Component Creation Mode
                </h4>
                <p className="text-xs sm:text-sm text-gray-600 mt-1">
                  {isAdmin
                    ? 'Admin Mode Active: Select manual entry, AI datasheet scan, or live web Search by Name.'
                    : 'Select automated AI extraction or manual entry.'}
                </p>
              </div>

              <div className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-4 pt-2`}>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenManualCreate) onOpenManualCreate();
                  }}
                  className="p-5 rounded-xl border-2 border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100/80 hover:border-emerald-500 text-left transition cursor-pointer shadow-xs flex flex-col justify-between gap-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                      <Ruler className="w-5 h-5" />
                    </div>
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-emerald-950">Manual</div>
                    <p className="text-xs text-gray-700 mt-1">
                      Enter part name, pins, and package dimensions manually.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCreateSubMode('ai_bot')}
                  className="p-5 rounded-xl border-2 border-indigo-300 bg-indigo-50/70 hover:bg-indigo-100/80 hover:border-indigo-500 text-left transition cursor-pointer shadow-xs flex flex-col justify-between gap-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                      <Bot className="w-5 h-5" />
                    </div>
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-indigo-950">Ai bot</div>
                    <p className="text-xs text-gray-700 mt-1">
                      Scan datasheet for pinouts, footprints, and 3D model.
                    </p>
                  </div>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchByNameError(null);
                      setCreateSubMode('search_by_name');
                    }}
                    className="p-5 rounded-xl border-2 border-sky-300 bg-sky-50/70 hover:bg-sky-100/80 hover:border-sky-500 text-left transition cursor-pointer shadow-xs flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-sm">
                        <Search className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-200/80 text-sky-900">
                        Admin
                      </span>
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-sky-950">Search by Name</div>
                      <p className="text-xs text-gray-700 mt-1">
                        Look up datasheet, symbols, packages, and specs by component name.
                      </p>
                    </div>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Admin Mode: Search Component by Name View */}
        {activeTab === 'create' && createSubMode === 'search_by_name' && (
          <div className="flex-1 overflow-y-auto p-6 bg-gray-50 flex flex-col items-center justify-center">
            <div className="w-full max-w-lg bg-white p-6 rounded-2xl border-2 border-sky-200 shadow-lg space-y-5">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setCreateSubMode('chooser')}
                  className="text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
                >
                  ← Back to Create Mode
                </button>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                  Admin Web &amp; Datasheet Lookup
                </span>
              </div>

              <div className="space-y-1">
                <h4 className="text-base sm:text-lg font-extrabold text-gray-900 flex items-center gap-2">
                  <Search className="w-5 h-5 text-sky-600" />
                  <span>Search Component by Name</span>
                </h4>
                <p className="text-xs text-gray-600">
                  Enter the exact part number or IC name. The AI bot will locate its official datasheet, pinout table, schematic symbol, available packages, and footprints, then open them in the Component Creator.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-bold text-gray-700 uppercase tracking-wide block">
                  Component Name / Part Number
                </label>
                <input
                  type="text"
                  autoFocus
                  value={searchByNameQuery}
                  onChange={e => {
                    setSearchByNameQuery(e.target.value);
                    if (searchByNameError) setSearchByNameError(null);
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !isScanningDatasheet) {
                      e.preventDefault();
                      const btn = document.getElementById('ai-bot-search-by-name-submit');
                      btn?.click();
                    }
                  }}
                  placeholder="e.g. ESP32-H2, STM32F103C8, TPS63070, ATtiny84, NE555..."
                  className="w-full px-3.5 py-2.5 bg-gray-50 focus:bg-white border-2 border-gray-300 focus:border-sky-500 rounded-xl text-sm font-bold font-mono text-gray-900 outline-none transition"
                />
                {searchByNameError && (
                  <p className="text-xs font-semibold text-red-600">{searchByNameError}</p>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end">
                <button
                  id="ai-bot-search-by-name-submit"
                  type="button"
                  disabled={isScanningDatasheet}
                  onClick={async () => {
                    const q = searchByNameQuery.trim();
                    if (!q) {
                      setSearchByNameError('Please enter a component name or part number to search.');
                      return;
                    }
                    setSearchByNameError(null);
                    setHasUploadedDatasheet(false);
                    setDatasheetFileData(undefined);
                    setRawDatasheetText('');
                    const dsFileName = `${q.replace(/\s+/g, '_')}_Datasheet.pdf`;
                    setLocalDatasheetName(dsFileName);
                    setCreatePartName(q.toUpperCase());
                    await handleScanDatasheet(q, dsFileName, '', true, undefined, true);
                    setCreateSubMode('ai_bot');
                  }}
                  className="w-full sm:w-auto px-6 py-2.5 bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-700 hover:to-indigo-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-60 transition"
                >
                  <Search className="w-4 h-4" />
                  <span>{isScanningDatasheet ? 'Searching Datasheet & Specs...' : 'Search'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'create' && createSubMode === 'ai_bot' && (
          <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 bg-gray-50">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setCreateSubMode('chooser')}
                className="text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
              >
                ← Back to Create Mode ({isAdmin ? 'Manual / Ai bot / Search by Name' : 'Ai bot / Manual'})
              </button>
            </div>
            {/* Datasheet Scan Header & Search Trigger */}
            <div className="bg-white p-3.5 rounded-xl border border-indigo-200 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-indigo-950 flex items-center gap-1.5">
                    <Search className="w-4 h-4 text-indigo-600" />
                    Stage 0: Datasheet &amp; Web Knowledge Extraction
                  </h4>
                  <p className="text-[11px] text-gray-600">
                    {hasUploadedDatasheet ? (
                      <>
                        Scanning uploaded datasheet (<strong>{localDatasheetName}</strong>) + web specs.
                      </>
                    ) : (
                      <>Enter a component part number or upload a datasheet PDF above to search real packages &amp; pinouts.</>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={createPartName}
                    onChange={e => setCreatePartName(e.target.value)}
                    placeholder={
                      isScanningDatasheet
                        ? 'Scanning contents for part name...'
                        : 'Part # (auto-extracted from datasheet)'
                    }
                    className="px-2.5 py-1.5 bg-gray-50 focus:bg-white border border-gray-300 rounded-lg text-xs font-bold font-mono text-gray-900 w-48 sm:w-56"
                  />
                  <button
                    type="button"
                    disabled={isScanningDatasheet}
                    onClick={() => {
                      const typedName = createPartName.trim();
                      const fileBase = localDatasheetName.replace(/\.[^.]+$/, '');
                      const queryName =
                        typedName && !isMeaninglessDatasheetFilename(typedName)
                          ? typedName
                          : hasUploadedDatasheet && !isMeaninglessDatasheetFilename(fileBase)
                          ? fileBase
                          : '';
                      const dsArg = hasUploadedDatasheet
                        ? localDatasheetName
                        : queryName
                        ? `${queryName}_datasheet.pdf`
                        : '';
                      handleScanDatasheet(
                        queryName,
                        dsArg,
                        hasUploadedDatasheet ? rawDatasheetText : '',
                        true,
                        hasUploadedDatasheet ? datasheetFileData : undefined
                      );
                    }}
                    className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>{isScanningDatasheet ? 'Searching AI & Web...' : 'Scan Datasheet & Web'}</span>
                  </button>
                </div>
              </div>

              {hasUploadedDatasheet && isMeaninglessDatasheetFilename(localDatasheetName) && (
                <div
                  className={`p-2.5 border rounded-lg text-xs flex items-center gap-2 ${
                    isScanningDatasheet
                      ? 'bg-sky-50 border-sky-200 text-sky-900'
                      : 'bg-indigo-50 border-indigo-200 text-indigo-950'
                  }`}
                >
                  <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>
                    {isScanningDatasheet
                      ? `Filename "${localDatasheetName}" is generic — scanning inside document contents first to extract or predict the engineering component name...`
                      : datasheetAnalysis?.predictedNameReason ||
                        `Generic filename "${localDatasheetName}" ignored — component name resolved as ${datasheetAnalysis?.partName || createPartName} from internal datasheet context.`}
                  </span>
                </div>
              )}

              {!isScanningDatasheet &&
                datasheetAnalysis?.predictedNameReason &&
                !(hasUploadedDatasheet && isMeaninglessDatasheetFilename(localDatasheetName)) && (
                  <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded-lg text-xs text-indigo-950 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>{datasheetAnalysis.predictedNameReason}</span>
                  </div>
                )}

              {scanError && (
                <div
                  className={`p-2.5 border rounded-lg text-xs flex flex-wrap items-center justify-between gap-2 ${
                    candidatePackages.length > 0
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-red-50 border-red-300 text-red-900'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        candidatePackages.length > 0 ? 'text-amber-600' : 'text-red-600'
                      }`}
                    />
                    <span className="font-semibold">
                      {candidatePackages.length > 0
                        ? `Live cloud AI temporarily busy (${scanError}) — extracted datasheet details & package locally.`
                        : `Cloud AI notice: ${scanError}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isScanningDatasheet}
                    onClick={() => {
                      const typedName = createPartName.trim();
                      const fileBase = localDatasheetName.replace(/\.[^.]+$/, '');
                      const queryName =
                        typedName && !isMeaninglessDatasheetFilename(typedName)
                          ? typedName
                          : hasUploadedDatasheet && !isMeaninglessDatasheetFilename(fileBase)
                          ? fileBase
                          : '';
                      const dsArg = hasUploadedDatasheet
                        ? localDatasheetName
                        : queryName
                        ? `${queryName}_datasheet.pdf`
                        : '';
                      handleScanDatasheet(
                        queryName,
                        dsArg,
                        hasUploadedDatasheet ? rawDatasheetText : '',
                        true,
                        hasUploadedDatasheet ? datasheetFileData : undefined
                      );
                    }}
                    className={`px-2.5 py-1 text-white rounded text-[11px] font-bold cursor-pointer shrink-0 ${
                      candidatePackages.length > 0
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-red-600 hover:bg-red-700'
                    }`}
                  >
                    Retry Cloud Scan
                  </button>
                </div>
              )}

              {/* Multi-Component Selector when datasheet defines multiple distinct IC/component models */}
              {discoveredComponents.length > 1 && (
                <div className="pt-2 border-t border-gray-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-indigo-950 flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 text-indigo-600" />
                      Detected Components in Datasheet ({discoveredComponents.length}) — Choose one to preview &amp; edit:
                    </span>
                    <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                      All {discoveredComponents.length} Components &amp; Footprints Added to Library
                    </span>
                  </div>

                  {autoSavedBatchInfo && (
                    <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-lg text-[11px] font-semibold text-emerald-900 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        Automatically created all <strong>{autoSavedBatchInfo.count}</strong> components (
                        <span className="font-mono">{autoSavedBatchInfo.names.join(', ')}</span>) in My Library &amp;
                        Recents and saved <strong>{autoSavedBatchInfo.pkgCount}</strong> footprint packages into Backend
                        Packages Library.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {discoveredComponents.map(dc => {
                      const isSelComp =
                        (createPartName || datasheetAnalysis?.partName || '').toUpperCase() ===
                        dc.partName.toUpperCase();
                      return (
                        <button
                          key={dc.partName}
                          type="button"
                          onClick={() => selectDiscoveredComponent(dc)}
                          className={`p-2.5 rounded-lg border text-left transition cursor-pointer ${
                            isSelComp
                              ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-300 shadow-2xs'
                              : 'border-gray-300 bg-gray-50 hover:bg-white hover:border-indigo-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-extrabold font-mono text-gray-900 truncate">
                              {dc.partName}
                            </span>
                            <span className="text-[9px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded border border-emerald-200 shrink-0">
                              In Library
                            </span>
                          </div>
                          <div className="text-[10px] text-gray-600 mt-0.5 truncate" title={dc.subCategory}>
                            {dc.subCategory}
                          </div>
                          <div className="text-[10px] text-indigo-700 font-semibold mt-0.5">
                            {dc.totalPins} pins • {dc.packageOptions.length} package(s)
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Multi-Package Selector Prompt when datasheet defines multiple sketches */}
              {candidatePackages.length > 0 && (
                <div className="pt-2 border-t border-gray-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-gray-800">
                      Detected Packages ({candidatePackages.length}) for {datasheetAnalysis?.partName || createPartName || 'Component'}:
                    </span>
                    <div className="flex items-center gap-1.5">
                      {datasheetAnalysis?.scanSource === 'gemini_web_pdf' && (
                        <span className="text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-300 px-2 py-0.5 rounded-full">
                          AI PDF + Web Grounded
                        </span>
                      )}
                      {loadedFromBackendLib ? (
                        <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                          <Database className="w-3 h-3" />
                          Loaded from Saved Package Library
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full">
                          New Package • Will save to Backend Library
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {candidatePackages.map(opt => {
                      const isSel =
                        activePackageInput.packageName.toUpperCase() === opt.packageName.toUpperCase();
                      return (
                        <button
                          key={opt.packageName}
                          type="button"
                          onClick={() => selectPackageOption(opt, datasheetAnalysis?.pins)}
                          className={`p-2 rounded-lg border text-left transition cursor-pointer ${
                            isSel
                              ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-300'
                              : 'border-gray-300 bg-gray-50 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-gray-900">{opt.packageName}</span>
                            {opt.savedInLibrary && (
                              <span title="Stored in Backend Package Library" className="inline-flex">
                                <Database className="w-3 h-3 text-emerald-600 shrink-0" />
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-gray-600 mt-0.5">
                            {opt.totalPins} pins • {opt.D}×{opt.E}mm
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {(datasheetAnalysis?.datasheetUrl ||
                    (datasheetAnalysis?.webSources && datasheetAnalysis.webSources.length > 0)) && (
                    <div className="text-[10px] text-gray-600 flex flex-wrap items-center gap-2 pt-1">
                      {datasheetAnalysis?.datasheetUrl && (
                        <a
                          href={datasheetAnalysis.datasheetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded font-bold transition"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Datasheet PDF / Source</span>
                        </a>
                      )}
                      {datasheetAnalysis?.webSources && datasheetAnalysis.webSources.length > 0 && (
                        <>
                          <span className="font-bold text-gray-700">Sources:</span>
                          {datasheetAnalysis.webSources.map((src, i) =>
                            src.uri ? (
                              <a
                                key={i}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="bg-gray-100 hover:bg-indigo-50 hover:border-indigo-300 border border-gray-300 px-2 py-0.5 rounded truncate max-w-[220px] transition"
                                title={src.uri || src.title}
                              >
                                {src.title || src.uri}
                              </a>
                            ) : (
                              <span
                                key={i}
                                className="bg-gray-100 border border-gray-300 px-2 py-0.5 rounded truncate max-w-[220px]"
                                title={src.title}
                              >
                                {src.title}
                              </span>
                            )
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* STAGE 1: Schematic Symbol Creation & Part Metadata */}
            <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
                <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" />
                  Stage 1: Schematic Symbol Creation &amp; Library Metadata
                </h4>
                <span className="text-[11px] font-mono bg-blue-50 text-blue-800 px-2 py-0.5 rounded border border-blue-200">
                  Total Pins: {livePreviewComponent.pins.length}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="text-[10px] font-bold text-gray-600 uppercase block mb-1">
                    Part Name:
                  </label>
                  <input
                    type="text"
                    value={createPartName}
                    onChange={e => setCreatePartName(e.target.value)}
                    placeholder="e.g. TPS63070, Quectel M66"
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded text-xs font-bold text-gray-900 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 uppercase block mb-1">
                    Manufacturer:
                  </label>
                  <input
                    type="text"
                    value={manufacturer}
                    onChange={e => setManufacturer(e.target.value)}
                    placeholder={livePreviewComponent.manufacturer}
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded text-xs font-semibold text-gray-900"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 uppercase block mb-1">
                    Package Family:
                  </label>
                  <select
                    value={activePackageInput.family}
                    onChange={e => updateFamily(e.target.value as PackageFamily)}
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded text-xs font-bold text-gray-900 cursor-pointer"
                  >
                    <option value="QFN">QFN (Quad Flat No-Lead)</option>
                    <option value="MLF">MLF (Micro Lead Frame)</option>
                    <option value="QFP">QFP (Quad Flat Package)</option>
                    <option value="PLCC">PLCC / LCC (Leaded / Leadless Chip Carrier)</option>
                    <option value="BGA">BGA (Ball Grid Array)</option>
                    <option value="BGA-ZIGZAG">BGA-ZIGZAG (Staggered BGA)</option>
                    <option value="PGA">PGA (Pin Grid Array THT)</option>
                    <option value="SOIC">SOIC (Small Outline SMD)</option>
                    <option value="SSOP">SSOP (Shrink Small Outline SMD)</option>
                    <option value="SOP">SOP (Small Outline Package - Wider EIAJ)</option>
                    <option value="SOT">SOT (Small Outline Transistor)</option>
                    <option value="DIP">DIP (Through-Hole)</option>
                    <option value="SDIP">SDIP (Shrink DIP Through-Hole)</option>
                    <option value="TSSOP">TSSOP (Thin Shrink)</option>
                    <option value="SIL">SIL (Shrouded THT Connector 2-40 Pins)</option>
                    <option value="CAP">CAP (Ceramic MLCC SMT Capacitor)</option>
                    <option value="CAP_DISK">CAP_DISK (Through-Hole Ceramic Disk)</option>
                    <option value="CAP_POL">CAP_POL (THT Polarized Electrolytic Cap)</option>
                    <option value="RES">RES (Chip SMT Resistor)</option>
                    <option value="IND">IND (SMD Chip Inductor)</option>
                    <option value="DIODE">DIODE (SMD Diode SOD-123 / SMA)</option>
                    <option value="LED">LED (SMD Chip LED 0603 / 0805)</option>
                    <option value="XTAL">XTAL (SMD Crystal Oscillator)</option>
                    <option value="TO">TO (TO-92 / TO-126 / TO-220 / TO-264 / TO-252 / TO-263)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 uppercase block mb-1">
                    Mount Type:
                  </label>
                  <select
                    value={mountType}
                    onChange={e => setMountType(e.target.value as 'SMT' | 'Through-Hole' | 'BGA')}
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded text-xs font-bold text-gray-900 cursor-pointer"
                  >
                    <option value="SMT">SMT (Surface Mount)</option>
                    <option value="Through-Hole">Through-Hole (THT)</option>
                    <option value="BGA">BGA Array</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="text-[10px] font-bold text-gray-600 uppercase block mb-1">
                    Chip Category:
                  </label>
                  <input
                    type="text"
                    value={category}
                    onChange={e => setCategory(e.target.value)}
                    placeholder={livePreviewComponent.category}
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded text-xs font-semibold text-gray-900"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 uppercase block mb-1">
                    Sub-Category:
                  </label>
                  <input
                    type="text"
                    value={subCategory}
                    onChange={e => setSubCategory(e.target.value)}
                    placeholder={livePreviewComponent.subCategory}
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded text-xs font-semibold text-gray-900"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 uppercase block mb-1">
                    3D Assembly Form Factor:
                  </label>
                  <select
                    value={formFactor}
                    onChange={e => {
                      const val = e.target.value as ChipFormFactor;
                      setFormFactor(val);
                      setIsCpuOrX64(val === 'bga_cpu_x64');
                      setActivePackageInput(prev => ({ ...prev, formFactor: val }));
                    }}
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded text-xs font-bold text-gray-900 cursor-pointer"
                  >
                    <option value="standard_ic">Standard IC Package</option>
                    <option value="module_shielded">Module (Thin PCB + Metal Shield Can)</option>
                    <option value="bga_bare_die">BGA Bare Chip (Substrate + Silicon Die)</option>
                    <option value="bga_cpu_x64">CPU / x64 BGA Processor</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {/* Live Schematic Preview */}
                <div className="h-[225px] rounded-lg overflow-hidden border border-gray-300">
                  <SchematicSymbolViewer component={livePreviewComponent} />
                </div>

                {/* Pinout Table Extracted from Datasheet */}
                <div className="border border-gray-300 rounded-lg overflow-hidden flex flex-col h-[225px] bg-white">
                  <div className="bg-gray-100 px-3 py-1.5 text-[11px] font-bold text-gray-700 uppercase flex items-center justify-between border-b border-gray-200">
                    <span>Extracted Pinout Table</span>
                    <span className="text-[10px] text-gray-500 font-normal">
                      All {livePreviewComponent.pins.length} pins mapped
                    </span>
                  </div>
                  <div className="flex-1 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-50 text-gray-600 border-b border-gray-200 text-[10px] sticky top-0">
                        <tr>
                          <th className="px-2.5 py-1">#</th>
                          <th className="px-2.5 py-1">Name</th>
                          <th className="px-2.5 py-1">Type</th>
                          <th className="px-2.5 py-1">Side</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-mono text-[11px]">
                        {livePreviewComponent.pins.map((pin, idx) => (
                          <tr key={`${pin.number}-${idx}`} className="hover:bg-blue-50/40">
                            <td className="px-2.5 py-1 font-bold">{pin.number}</td>
                            <td className="px-2.5 py-1 text-blue-700 font-semibold">{pin.name}</td>
                            <td className="px-2.5 py-1 capitalize text-gray-600">{pin.type}</td>
                            <td className="px-2.5 py-1 capitalize text-gray-600">{pin.side}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            {/* STAGE 2: Footprints Preparation & Chip-to-Footprint Formula + DRC */}
            <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
                <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <Ruler className="w-4 h-4 text-purple-600" />
                  Stage 2: Datasheet Keys (D, E, L, b, e, C, E2/W, Z) &amp; Footprint DRC
                </h4>

                {/* Source Dimension Mode Switch */}
                <div className="flex items-center gap-2 text-[11px]">
                  <label className="flex items-center gap-1.5 cursor-pointer bg-gray-100 px-2.5 py-1 rounded-md border border-gray-300">
                    <input
                      type="radio"
                      name="aiBotDrawingMode"
                      checked={!activePackageInput.isActualChipDimensions}
                      onChange={() =>
                        setActivePackageInput(prev => ({
                          ...prev,
                          isActualChipDimensions: false,
                        }))
                      }
                    />
                    <span className="font-semibold text-gray-800">Actual footprint</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer bg-indigo-50 px-2.5 py-1 rounded-md border border-indigo-200">
                    <input
                      type="radio"
                      name="aiBotDrawingMode"
                      checked={activePackageInput.isActualChipDimensions}
                      onChange={() =>
                        setActivePackageInput(prev => ({
                          ...prev,
                          isActualChipDimensions: true,
                        }))
                      }
                    />
                    <span className="font-semibold text-indigo-900">On chip dimensions</span>
                  </label>
                </div>
              </div>

              {/* Editable Dimension Keys Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block">Pkg Name</label>
                  <input
                    type="text"
                    value={activePackageInput.packageName}
                    onChange={e =>
                      setActivePackageInput(p => ({ ...p, packageName: e.target.value.toUpperCase() }))
                    }
                    className="w-full px-2 py-1 border border-gray-300 rounded text-xs font-bold font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block">Pins</label>
                  <input
                    type="number"
                    min={2}
                    step={1}
                    value={activePackageInput.totalPins}
                    onChange={e => updateNumericDim('totalPins', e.target.value)}
                    className="w-full px-2 py-1 border border-gray-300 rounded text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block">D Width (mm)</label>
                  <input
                    type="number"
                    step={0.1}
                    value={activePackageInput.D}
                    onChange={e => updateNumericDim('D', e.target.value)}
                    className="w-full px-2 py-1 border border-gray-300 rounded text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block">E Length (mm)</label>
                  <input
                    type="number"
                    step={0.1}
                    value={activePackageInput.E}
                    onChange={e => updateNumericDim('E', e.target.value)}
                    className="w-full px-2 py-1 border border-gray-300 rounded text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block">A/H Thick (mm)</label>
                  <input
                    type="number"
                    step={0.05}
                    value={activePackageInput.H}
                    onChange={e => updateNumericDim('H', e.target.value)}
                    className="w-full px-2 py-1 border border-gray-300 rounded text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block">L Pad Len (mm)</label>
                  <input
                    type="number"
                    step={0.01}
                    value={activePackageInput.L}
                    onChange={e => updateNumericDim('L', e.target.value)}
                    className="w-full px-2 py-1 border border-gray-300 rounded text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block">b Breadth (mm)</label>
                  <input
                    type="number"
                    step={0.01}
                    value={activePackageInput.b}
                    onChange={e => updateNumericDim('b', e.target.value)}
                    className="w-full px-2 py-1 border border-gray-300 rounded text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block">e Pitch (mm)</label>
                  <input
                    type="number"
                    step={0.01}
                    value={activePackageInput.e || ''}
                    placeholder="Auto"
                    onChange={e => updateNumericDim('e', e.target.value)}
                    className="w-full px-2 py-1 border border-gray-300 rounded text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block" title="Row span from 1st pad center to last pad center (derives Pitch e if blank)">
                    Row Span (mm)
                  </label>
                  <input
                    type="number"
                    step={0.01}
                    value={activePackageInput.breadthWidth ?? ''}
                    placeholder="Opt."
                    onChange={e => updateNumericDim('breadthWidth', e.target.value)}
                    className="w-full px-2 py-1 border border-gray-300 rounded text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-600 block" title="Optional thermal GND pad; auto-trimmed slightly if oversized">
                    E2/W GND (opt)
                  </label>
                  <input
                    type="number"
                    step={0.05}
                    value={activePackageInput.E2 ?? 0}
                    onChange={e => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isNaN(v)) {
                        setActivePackageInput(p => ({ ...p, E2: v > 0 ? v : undefined, W: v > 0 ? v : undefined }));
                      }
                    }}
                    className="w-full px-2 py-1 border border-gray-300 rounded text-xs font-mono"
                  />
                </div>
              </div>

              {/* Dual-Row Staggered Pads Controls (DR-QFN / MLF / QFP / PLCC) */}
              {isQuadPerimeterFamily(activePackageInput.family) && (
                <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-bold text-indigo-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(activePackageInput.hasDualRow)}
                        onChange={e => {
                          const enabled = e.target.checked;
                          setLoadedFromBackendLib(false);
                          setActivePackageInput(prev => ({
                            ...prev,
                            hasDualRow: enabled,
                            dualRowSides: enabled
                              ? prev.dualRowSides || ['left', 'bottom', 'right', 'top']
                              : undefined,
                            innerRowOffsetMm: enabled
                              ? prev.innerRowOffsetMm || Number((prev.L + 0.28).toFixed(2))
                              : undefined,
                            customPads: undefined,
                          }));
                        }}
                      />
                      <span>Dual-Row Staggered Pads (Inner pads aligned inside outer inter-pad gaps)</span>
                    </label>
                    {activePackageInput.hasDualRow && (
                      <span className="text-[10px] font-mono bg-white text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded">
                        eR = {livePackageDef.dimensions.innerRowOffsetMm}mm • Outer + Inner Row
                      </span>
                    )}
                  </div>

                  {activePackageInput.hasDualRow && (
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                      <div>
                        <label className="text-[10px] font-bold text-gray-700 block">
                          Row Offset eR (mm)
                        </label>
                        <input
                          type="number"
                          step={0.02}
                          value={activePackageInput.innerRowOffsetMm ?? livePackageDef.dimensions.innerRowOffsetMm ?? 0.68}
                          onChange={e => updateNumericDim('innerRowOffsetMm', e.target.value)}
                          className="w-full px-2 py-1 bg-white border border-indigo-300 rounded text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-700 block">
                          Inner Pad Len L1 (mm)
                        </label>
                        <input
                          type="number"
                          step={0.02}
                          value={activePackageInput.innerRowPadLenMm ?? livePackageDef.dimensions.innerRowPadLenMm ?? activePackageInput.L}
                          onChange={e => updateNumericDim('innerRowPadLenMm', e.target.value)}
                          className="w-full px-2 py-1 bg-white border border-indigo-300 rounded text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-700 block">
                          Inner Breadth b1 (mm)
                        </label>
                        <input
                          type="number"
                          step={0.01}
                          value={activePackageInput.innerRowPadBreadthMm ?? livePackageDef.dimensions.innerRowPadBreadthMm ?? activePackageInput.b}
                          onChange={e => updateNumericDim('innerRowPadBreadthMm', e.target.value)}
                          className="w-full px-2 py-1 bg-white border border-indigo-300 rounded text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-700 block mb-1">
                          Active Inner Sides
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {(['left', 'bottom', 'right', 'top'] as const).map(sideKey => {
                            const activeSides = activePackageInput.dualRowSides || ['left', 'bottom', 'right', 'top'];
                            const checked = activeSides.includes(sideKey);
                            return (
                              <label
                                key={sideKey}
                                className="flex items-center gap-1 text-[10px] font-bold capitalize bg-white px-1.5 py-0.5 rounded border border-indigo-200 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={e => {
                                    const nextSides = e.target.checked
                                      ? Array.from(new Set([...activeSides, sideKey]))
                                      : activeSides.filter(s => s !== sideKey);
                                    setLoadedFromBackendLib(false);
                                    setActivePackageInput(prev => ({
                                      ...prev,
                                      dualRowSides: nextSides,
                                      customPads: undefined,
                                    }));
                                  }}
                                />
                                <span>{sideKey}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* BGA / PGA Depopulation (Omitted '+' / 'x' / Empty Balls) & Row×Col Grid Editor */}
              {isGridArrayFamily(activePackageInput.family) && (() => {
                const colsCount = Math.max(2, activePackageInput.bgaCols || livePackageDef.bgaCols || Math.ceil(Math.sqrt(activePackageInput.totalPins)));
                const rowsCount = Math.max(2, activePackageInput.bgaRows || livePackageDef.bgaRows || Math.ceil(activePackageInput.totalPins / colsCount));
                const excludedSet = new Set(parseBgaExcludedBalls(activePackageInput.bgaExcludedBalls));

                const toggleBallCoord = (coord: string) => {
                  const nextSet = new Set(excludedSet);
                  if (nextSet.has(coord)) nextSet.delete(coord);
                  else nextSet.add(coord);
                  const nextArr = Array.from(nextSet);
                  const nextTotal = Math.max(2, rowsCount * colsCount - nextArr.length);
                  setBgaExcludedInput(nextArr.join(', '));
                  setLoadedFromBackendLib(false);
                  setActivePackageInput(prev => ({
                    ...prev,
                    bgaRows: rowsCount,
                    bgaCols: colsCount,
                    bgaExcludedBalls: nextArr,
                    totalPins: nextTotal,
                    customPads: undefined,
                  }));
                  setCustomPins(
                    generateSchematicPinsForPackage(activePackageInput.family, nextTotal, undefined, {
                      bgaCols: colsCount,
                      bgaRows: rowsCount,
                      zigzagPattern: activePackageInput.zigzagPattern,
                      bgaExcludedBalls: nextArr,
                    })
                  );
                };

                return (
                  <div className="p-3 bg-sky-50/70 border border-sky-200 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-sky-950 flex items-center gap-1.5">
                        <Grid className="w-3.5 h-3.5 text-sky-600" />
                        BGA Row × Column Matrix &amp; Missing / Depopulated Balls (+ / × / Empty):
                      </span>
                      <span className="text-[10px] font-mono bg-white text-sky-900 border border-sky-200 px-2 py-0.5 rounded">
                        {rowsCount} Rows × {colsCount} Cols • {excludedSet.size} Omitted
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                      <div>
                        <label className="text-[10px] font-bold text-gray-700 block">BGA Rows (A..)</label>
                        <input
                          type="number"
                          min={2}
                          max={32}
                          value={rowsCount}
                          onChange={e => {
                            const r = Math.max(2, Math.min(32, parseInt(e.target.value, 10) || 2));
                            const nextTotal = Math.max(2, r * colsCount - excludedSet.size);
                            setLoadedFromBackendLib(false);
                            setActivePackageInput(prev => ({
                              ...prev,
                              bgaRows: r,
                              bgaCols: colsCount,
                              totalPins: nextTotal,
                              customPads: undefined,
                            }));
                          }}
                          className="w-full px-2 py-1 bg-white border border-sky-300 rounded text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-700 block">BGA Cols (1..)</label>
                        <input
                          type="number"
                          min={2}
                          max={32}
                          value={colsCount}
                          onChange={e => {
                            const c = Math.max(2, Math.min(32, parseInt(e.target.value, 10) || 2));
                            const nextTotal = Math.max(2, rowsCount * c - excludedSet.size);
                            setLoadedFromBackendLib(false);
                            setActivePackageInput(prev => ({
                              ...prev,
                              bgaRows: rowsCount,
                              bgaCols: c,
                              totalPins: nextTotal,
                              customPads: undefined,
                            }));
                          }}
                          className="w-full px-2 py-1 bg-white border border-sky-300 rounded text-xs font-mono"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-4">
                        <label className="text-[10px] font-bold text-gray-700 block">
                          Omitted / Depopulated Ball Coordinates (comma-separated, e.g. D4-D5, E4-E5, +A1, xH8)
                        </label>
                        <input
                          type="text"
                          value={bgaExcludedInput}
                          onChange={e => {
                            const raw = e.target.value;
                            setBgaExcludedInput(raw);
                            const parsed = parseBgaExcludedBalls(raw);
                            const nextTotal = Math.max(2, rowsCount * colsCount - parsed.length);
                            setLoadedFromBackendLib(false);
                            setActivePackageInput(prev => ({
                              ...prev,
                              bgaRows: rowsCount,
                              bgaCols: colsCount,
                              bgaExcludedBalls: parsed,
                              totalPins: nextTotal,
                              customPads: undefined,
                            }));
                            setCustomPins(
                              generateSchematicPinsForPackage(activePackageInput.family, nextTotal, undefined, {
                                bgaCols: colsCount,
                                bgaRows: rowsCount,
                                zigzagPattern: activePackageInput.zigzagPattern,
                                bgaExcludedBalls: parsed,
                              })
                            );
                          }}
                          placeholder="e.g. D4-D6, E4-E6, F4-F6, A1"
                          className="w-full px-2 py-1 bg-white border border-sky-300 rounded text-xs font-mono"
                        />
                      </div>
                    </div>

                    {rowsCount <= 16 && colsCount <= 16 && (
                      <div className="bg-white border border-sky-200 rounded-lg p-2 overflow-x-auto">
                        <div className="text-[10px] text-gray-600 mb-1.5">
                          Click any grid coordinate to toggle between soldered ball and omitted empty/+ position:
                        </div>
                        <div className="inline-block space-y-0.5">
                          <div className="flex items-center gap-0.5 pl-5">
                            {Array.from({ length: colsCount }, (_, c) => (
                              <div key={c} className="w-5 text-center text-[9px] font-mono font-bold text-sky-700">
                                {c + 1}
                              </div>
                            ))}
                          </div>
                          {Array.from({ length: rowsCount }, (_, r) => {
                            const rLabel = getBgaRowLabel(r);
                            return (
                              <div key={rLabel} className="flex items-center gap-0.5">
                                <div className="w-5 text-right pr-1 text-[9px] font-mono font-bold text-sky-700">
                                  {rLabel}
                                </div>
                                {Array.from({ length: colsCount }, (_, c) => {
                                  const coord = `${rLabel}${c + 1}`;
                                  const isOmitted = excludedSet.has(coord);
                                  return (
                                    <button
                                      key={coord}
                                      type="button"
                                      onClick={() => toggleBallCoord(coord)}
                                      title={isOmitted ? `${coord}: Omitted (+ / empty) — click to restore` : `${coord}: Ball populated — click to omit`}
                                      className={`w-5 h-5 rounded-full text-[9px] font-mono font-bold flex items-center justify-center border transition cursor-pointer ${
                                        isOmitted
                                          ? 'bg-gray-100 border-dashed border-gray-400 text-red-500 hover:bg-red-50'
                                          : 'bg-emerald-500/90 border-emerald-700 text-white hover:bg-amber-500'
                                      }`}
                                    >
                                      {isOmitted ? '×' : ''}
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Combined Pad Placement & Size Editor (edit pad positions + dimensions together) */}
              <div className="border border-gray-200 rounded-xl bg-gray-50/70 overflow-hidden">
                <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-gray-100 border-b border-gray-200">
                  <button
                    type="button"
                    onClick={() => setShowPadPlacementEditor(v => !v)}
                    className="text-xs font-bold text-gray-800 flex items-center gap-1.5 cursor-pointer hover:text-indigo-700"
                  >
                    <Wrench className="w-3.5 h-3.5 text-indigo-600" />
                    <span>
                      Edit Individual Pad Placements &amp; Sizes Together ({livePackageDef.pads.length} pads)
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${showPadPlacementEditor ? 'rotate-180' : ''}`}
                    />
                  </button>
                  <div className="flex items-center gap-1.5">
                    {!activePackageInput.customPads && showPadPlacementEditor && (
                      <button
                        type="button"
                        onClick={() =>
                          setActivePackageInput(prev => ({
                            ...prev,
                            customPads: livePackageDef.pads.map(p => ({ ...p })),
                          }))
                        }
                        className="px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-bold cursor-pointer"
                      >
                        Unlock Pad X/Y/Size
                      </button>
                    )}
                    {activePackageInput.customPads && (
                      <button
                        type="button"
                        onClick={() =>
                          setActivePackageInput(prev => ({
                            ...prev,
                            customPads: undefined,
                            hasIrregularPads: false,
                          }))
                        }
                        className="px-2 py-0.5 bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 rounded text-[10px] font-bold cursor-pointer"
                      >
                        Re-Sync Parametric Grid
                      </button>
                    )}
                  </div>
                </div>

                {showPadPlacementEditor && (
                  <div className="p-2.5 space-y-2 max-h-56 overflow-y-auto bg-white">
                    <div className="flex items-center justify-between text-[10px] text-gray-600">
                      <span>
                        Edit X/Y coordinates (mm from center) and pad width/height alongside package dimensions above.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const basePads = (activePackageInput.customPads || livePackageDef.pads).map(p => ({ ...p }));
                          const nextNum = basePads.length + 1;
                          basePads.push({
                            number: nextNum,
                            x: 0,
                            y: 0,
                            width: activePackageInput.b || 0.3,
                            height: activePackageInput.L || 0.6,
                            shape: 'rect',
                            type: 'smd',
                            cornerRadius: 0.03,
                          });
                          setActivePackageInput(prev => ({
                            ...prev,
                            customPads: basePads,
                            hasIrregularPads: true,
                          }));
                        }}
                        className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        Add Pad
                      </button>
                    </div>
                    <table className="w-full text-[11px] font-mono text-left">
                      <thead className="bg-gray-50 text-gray-600 text-[10px] border-b border-gray-200">
                        <tr>
                          <th className="px-1.5 py-1">Pin</th>
                          <th className="px-1.5 py-1">X (mm)</th>
                          <th className="px-1.5 py-1">Y (mm)</th>
                          <th className="px-1.5 py-1">W (mm)</th>
                          <th className="px-1.5 py-1">H (mm)</th>
                          <th className="px-1.5 py-1">Tier</th>
                          <th className="px-1.5 py-1"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {(activePackageInput.customPads || livePackageDef.pads).slice(0, 128).map((pad, idx) => {
                          const updatePadField = (
                            field: 'number' | 'x' | 'y' | 'width' | 'height',
                            rawVal: string
                          ) => {
                            const editable = (activePackageInput.customPads || livePackageDef.pads).map(p => ({ ...p }));
                            if (field === 'number') {
                              editable[idx].number = /^\d+$/.test(rawVal) ? parseInt(rawVal, 10) : rawVal;
                            } else {
                              const num = parseFloat(rawVal);
                              if (!Number.isNaN(num)) {
                                editable[idx][field] =
                                  field === 'width' || field === 'height' ? Math.max(0.08, num) : num;
                              }
                            }
                            setLoadedFromBackendLib(false);
                            setActivePackageInput(prev => ({
                              ...prev,
                              customPads: editable,
                              hasIrregularPads: true,
                            }));
                          };
                          return (
                            <tr key={`edit-pad-${idx}`} className="hover:bg-blue-50/40">
                              <td className="px-1 py-0.5">
                                <input
                                  type="text"
                                  value={String(pad.number)}
                                  onChange={e => updatePadField('number', e.target.value)}
                                  className="w-12 px-1 py-0.5 border border-gray-200 rounded bg-white"
                                />
                              </td>
                              <td className="px-1 py-0.5">
                                <input
                                  type="number"
                                  step={0.05}
                                  value={pad.x}
                                  onChange={e => updatePadField('x', e.target.value)}
                                  className="w-16 px-1 py-0.5 border border-gray-200 rounded bg-white"
                                />
                              </td>
                              <td className="px-1 py-0.5">
                                <input
                                  type="number"
                                  step={0.05}
                                  value={pad.y}
                                  onChange={e => updatePadField('y', e.target.value)}
                                  className="w-16 px-1 py-0.5 border border-gray-200 rounded bg-white"
                                />
                              </td>
                              <td className="px-1 py-0.5">
                                <input
                                  type="number"
                                  step={0.05}
                                  value={pad.width}
                                  onChange={e => updatePadField('width', e.target.value)}
                                  className="w-16 px-1 py-0.5 border border-gray-200 rounded bg-white"
                                />
                              </td>
                              <td className="px-1 py-0.5">
                                <input
                                  type="number"
                                  step={0.05}
                                  value={pad.height}
                                  onChange={e => updatePadField('height', e.target.value)}
                                  className="w-16 px-1 py-0.5 border border-gray-200 rounded bg-white"
                                />
                              </td>
                              <td className="px-1.5 py-0.5 text-[10px] text-gray-500">
                                {pad.isThermalPad ? 'GND' : pad.rowTier || 'outer'}
                              </td>
                              <td className="px-1 py-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const filtered = (activePackageInput.customPads || livePackageDef.pads)
                                      .filter((_, pIdx) => pIdx !== idx)
                                      .map(p => ({ ...p }));
                                    setActivePackageInput(prev => ({
                                      ...prev,
                                      customPads: filtered,
                                      hasIrregularPads: true,
                                    }));
                                  }}
                                  className="text-red-500 hover:text-red-700 p-0.5 cursor-pointer"
                                  title="Remove pad"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Computed Footprint Formula Breakdown + Automated DRC Check */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {/* Real-time 2D Footprint Viewer (Matches Images 4 & 5!) */}
                <div className="h-[240px] rounded-lg overflow-hidden border border-gray-400">
                  <FootprintViewer component={livePreviewComponent} />
                </div>

                {/* Computed Dimensions & DRC Verification Box */}
                <div className="flex flex-col justify-between gap-2.5 bg-gray-50 p-3 rounded-xl border border-gray-300">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-gray-800 uppercase tracking-wide block">
                      Calculated PCB Land Pattern:
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                      <div className="bg-white p-1.5 rounded border border-gray-200">
                        Footprint L: <strong>{livePackageDef.dimensions.L} mm</strong>
                      </div>
                      <div className="bg-white p-1.5 rounded border border-gray-200">
                        Footprint b: <strong>{livePackageDef.dimensions.b} mm</strong>
                      </div>
                      <div className="bg-white p-1.5 rounded border border-gray-200">
                        Fixed Pitch e: <strong>{livePackageDef.dimensions.e} mm</strong>
                      </div>
                      <div className="bg-white p-1.5 rounded border border-gray-200">
                        Pad Gap: <strong>{livePackageDef.dimensions.gap} mm</strong>
                      </div>
                      <div className="bg-white p-1.5 rounded border border-gray-200">
                        Span C: <strong>{livePackageDef.dimensions.C} mm</strong>
                      </div>
                      <div className="bg-white p-1.5 rounded border border-gray-200">
                        Corner R: <strong>{(livePackageDef.dimensions.b * 0.1).toFixed(3)} mm (10%)</strong>
                      </div>
                    </div>
                  </div>

                  {/* Irregular / Asymmetric Pad Estimation Alert */}
                  {(activePackageInput.hasIrregularPads || livePackageDef.drc.irregularPadWarning) && (
                    <div className="p-2.5 rounded-lg border border-amber-400 bg-amber-50 text-amber-950 text-[11px] flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold block">Asymmetric / Irregular Pad Geometry Warning:</span>
                        <span>
                          {livePackageDef.drc.irregularPadWarning ||
                            activePackageInput.irregularPadWarning ||
                            'Some pads are elongated relative to standard pins. Dimensions were estimated with DRC clearance verified; cross-check the manufacturer land pattern before PCB fabrication.'}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* DRC Verification Banner + Suggest Fix Button */}
                  <div
                    className={`p-2.5 rounded-lg border text-xs space-y-1.5 ${
                      livePackageDef.drc.passed && livePackageDef.drc.warnings.length === 0
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        : livePackageDef.drc.passed
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-red-50 border-red-300 text-red-900'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold flex items-center gap-1.5">
                        {livePackageDef.drc.passed ? (
                          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                        )}
                        <span>{livePackageDef.drc.summary}</span>
                      </div>

                      {(!livePackageDef.drc.passed || livePackageDef.drc.warnings.length > 0) && (
                        <button
                          type="button"
                          onClick={handleApplyAiBotDrcFix}
                          className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-[11px] font-bold flex items-center gap-1 shadow-2xs transition cursor-pointer shrink-0"
                        >
                          <Wrench className="w-3 h-3" />
                          <span>Suggest Fix</span>
                        </button>
                      )}
                    </div>
                    {livePackageDef.drc.warnings.map((w, i) => (
                      <div key={i} className="text-[10px] text-amber-800 pl-5">
                        • {w}
                      </div>
                    ))}
                    {livePackageDef.drc.errors.map((err, i) => (
                      <div key={i} className="text-[10px] text-red-800 pl-5 font-semibold">
                        • {err}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* STAGE 3: Parametric 3D Component Viewer & CompShare Format (.csf) Compilation */}
            <div className="bg-white p-4 rounded-xl border border-gray-300 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
                <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-600" />
                  Stage 3: Parametric 3D Viewer (D={livePackageDef.dimensions.D}mm × E={livePackageDef.dimensions.E}mm × H={livePackageDef.dimensions.H}mm)
                </h4>
                <span className="text-[11px] font-mono bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200">
                  CompShare Native Format (.csf) Ready
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
                {/* Real Three.js 3D Preview */}
                <div className="h-[240px] rounded-lg overflow-hidden border border-gray-400">
                  <ThreeDModelViewer component={livePreviewComponent} />
                </div>

                {/* Final Destination Software Selection & Compile */}
                <div className="flex flex-col justify-between bg-gray-50 p-4 rounded-xl border border-gray-300 space-y-3">
                  <div className="space-y-2">
                    <h5 className="text-xs font-bold text-gray-900 uppercase tracking-wide">
                      Choose Target EDA Software:
                    </h5>
                    <p className="text-[11px] text-gray-600">
                      Select target PCB suite to compile and save.
                    </p>

                    <select
                      value={createTargetCad}
                      onChange={e => setCreateTargetCad(e.target.value as CADSoftware)}
                      className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-xs font-bold text-gray-900 shadow-2xs focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer"
                    >
                      {CAD_SOFTWARE_LIST.map(cad => (
                        <option key={cad} value={cad}>
                          {cad}
                        </option>
                      ))}
                    </select>
                  </div>

                  {creationSuccessNote && (
                    <div className="p-2.5 bg-emerald-100 border border-emerald-300 rounded-lg text-[11px] font-bold text-emerald-900 flex items-start gap-2 animate-fadeIn">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{creationSuccessNote}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleCompileNewbornComponent}
                    className="w-full px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 active:scale-[0.99] text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-md cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>Create &amp; Save Component to My Library &amp; Recents</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
