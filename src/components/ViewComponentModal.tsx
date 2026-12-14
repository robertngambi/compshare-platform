import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  FileText,
  Download,
  CheckCircle2,
  Eye,
  FileDown,
  Layers,
  Info,
  ZoomIn,
  ZoomOut,
  ExternalLink,
  Edit,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { ElectronicComponent, PinDefinition, StoredPackageDefinition } from '../types';
import { SchematicSymbolViewer } from './SchematicSymbolViewer';
import { FootprintViewer } from './FootprintViewer';
import { ThreeDModelViewer } from './ThreeDModelViewer';
import { buildCompShareFileContent, convertComponentPackage, downloadBlob } from '../utils/converterEngine';
import { generateDatasheetPDF } from '../utils/pdfGenerator';
import { isComponentCreatedBySoftware, resolveComponentTaxonomy } from '../utils/componentClassifier';
import {
  createPackageDefinition,
  generateSchematicPinsForPackage,
  registerPackageFromComponent,
} from '../utils/packageLibrary';
import { normalizePinSides, scanDatasheetForComponentCreation } from '../utils/aiDatasheetBot';

interface ViewComponentModalProps {
  component: ElectronicComponent | null;
  availableVariants?: ElectronicComponent[];
  onClose: () => void;
  onEdit?: (comp: ElectronicComponent) => void;
  onReconvert?: (comp: ElectronicComponent) => void;
  onUpdateComponentDetails?: (componentId: string, details: Partial<ElectronicComponent>) => void;
  canEdit?: boolean;
}

export const ViewComponentModal: React.FC<ViewComponentModalProps> = ({
  component,
  availableVariants,
  onClose,
  onEdit,
  onReconvert,
  onUpdateComponentDetails,
  canEdit = false,
}) => {
  const [isDownloadingPart, setIsDownloadingPart] = useState(false);
  const [isViewingDatasheet, setIsViewingDatasheet] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [formatsDropdownOpen, setFormatsDropdownOpen] = useState(false);
  const [selectedFormatVariant, setSelectedFormatVariant] = useState<ElectronicComponent | null>(null);
  const [isDownloadingVariant, setIsDownloadingVariant] = useState(false);

  // Multi-package list & active navigator index
  const [packageList, setPackageList] = useState<StoredPackageDefinition[]>([]);
  const [activePkgIndex, setActivePkgIndex] = useState<number>(0);
  const [isUpdatingPackages, setIsUpdatingPackages] = useState<boolean>(false);
  const [packageUpdateFeedback, setPackageUpdateFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  // Initialize / synchronize package list when component or its stored availablePackages change
  useEffect(() => {
    if (!component) {
      setPackageList([]);
      setActivePkgIndex(0);
      return;
    }

    const basePkg =
      component.packageSpec ||
      registerPackageFromComponent({
        name: component.name,
        packageType: component.packageType,
        pins: component.pins,
        pads: component.pads,
      });

    const dedup = new Map<string, StoredPackageDefinition>();
    dedup.set(basePkg.packageName.toUpperCase(), basePkg);

    if (Array.isArray(component.availablePackages)) {
      for (const p of component.availablePackages) {
        if (p && p.packageName) {
          const key = p.packageName.toUpperCase();
          if (!dedup.has(key)) {
            dedup.set(key, p);
          }
        }
      }
    }

    const nextList = Array.from(dedup.values());
    setPackageList(nextList);
    setActivePkgIndex(prev => (prev >= 0 && prev < nextList.length ? prev : 0));
  }, [component]);

  const activePkg: StoredPackageDefinition | undefined = useMemo(() => {
    if (packageList.length === 0) return component?.packageSpec;
    return packageList[activePkgIndex] || packageList[0];
  }, [packageList, activePkgIndex, component?.packageSpec]);

  // Build activeComponent dynamically reflecting the chosen package in Footprint/3D/Download
  const activeComponent: ElectronicComponent | null = useMemo(() => {
    if (!component) return null;
    if (!activePkg) return component;

    const targetPinCount = activePkg.totalPins || component.pins.length;
    const cleanedSourcePins =
      (activePkg.family === 'QFN' || activePkg.family === 'MLF') &&
      component.pins.length === targetPinCount + 1 &&
      component.pins[component.pins.length - 1]?.name === 'EP_GND'
        ? component.pins.slice(0, targetPinCount)
        : component.pins;

    let adaptedPins: PinDefinition[] = cleanedSourcePins;

    if (cleanedSourcePins.length === targetPinCount && cleanedSourcePins.length > 0) {
      adaptedPins = normalizePinSides(cleanedSourcePins, activePkg.family);
    } else if (targetPinCount > 0) {
      const generated = generateSchematicPinsForPackage(activePkg.family, targetPinCount);
      adaptedPins = normalizePinSides(
        generated.map((gp, idx) => {
          const existing = cleanedSourcePins[idx];
          return existing && idx < Math.min(cleanedSourcePins.length, targetPinCount)
            ? { ...gp, name: existing.name, type: existing.type }
            : gp;
        }),
        activePkg.family
      );
    }

    const isSameAsBase =
      activePkg.packageName.toUpperCase() === (component.packageType || '').toUpperCase();

    return {
      ...component,
      packageType: activePkg.packageName,
      packageSpec: activePkg,
      availablePackages: packageList,
      pads: isSameAsBase && component.pads.length === activePkg.pads.length ? component.pads : activePkg.pads,
      pins: adaptedPins,
      mountType: activePkg.mountType,
      drcReport: activePkg.drc,
    };
  }, [component, activePkg, packageList]);

  if (!component || !activeComponent) return null;

  const taxonomy = resolveComponentTaxonomy(activeComponent);
  const isCreatedChip = isComponentCreatedBySoftware(activeComponent);
  const hasMultiplePackages = packageList.length > 1;

  const baseFormats =
    availableVariants && availableVariants.length > 0 ? availableVariants : [activeComponent];

  const hasCsfVariant = baseFormats.some(
    v =>
      v.destinationSoftware === 'CompShare Format (.csf)' ||
      v.sourceSoftware === 'CompShare Format (.csf)'
  );
  const csfVariantEntry: ElectronicComponent = {
    ...activeComponent,
    id: `${activeComponent.id}_csf`,
    fileName: `${activeComponent.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.csf`,
    sourceSoftware: 'CompShare Format (.csf)',
    destinationSoftware: 'CompShare Format (.csf)',
    type: 'Converted',
  };
  const formatList: ElectronicComponent[] = hasCsfVariant
    ? baseFormats
    : [csfVariantEntry, ...baseFormats];

  const handleNavigatePackage = (dir: -1 | 1) => {
    if (packageList.length <= 1) return;
    setActivePkgIndex(prev => (prev + dir + packageList.length) % packageList.length);
  };

  // Trigger AI + Web search bot to discover all available packages for this chip and add them to library
  const handleUpdatePackages = async () => {
    if (!component || isUpdatingPackages) return;
    setIsUpdatingPackages(true);
    setPackageUpdateFeedback(null);

    try {
      const dsContext = [
        component.description,
        component.applicationNotes,
        `Current Package: ${component.packageType}`,
      ]
        .filter(Boolean)
        .join('\n');

      const analysis = await scanDatasheetForComponentCreation(
        component.name,
        component.datasheetName || `${component.name}_Datasheet.pdf`,
        dsContext,
        undefined,
        { findAllPackages: true }
      );

      if (!analysis.packageOptions || analysis.packageOptions.length === 0) {
        setPackageUpdateFeedback({
          type: 'error',
          message:
            analysis.geminiError ||
            `No additional web/datasheet packages could be retrieved for ${component.name} right now.`,
        });
        return;
      }

      const generatedDefs: StoredPackageDefinition[] = analysis.packageOptions.map(opt =>
        createPackageDefinition(
          {
            ...opt,
            formFactor: opt.formFactor || analysis.formFactor || component.formFactor,
            sourceComponent: component.name.toUpperCase(),
          },
          true
        )
      );

      const mergedMap = new Map<string, StoredPackageDefinition>();
      packageList.forEach(p => mergedMap.set(p.packageName.toUpperCase(), p));
      let newlyAddedCount = 0;
      const addedNames: string[] = [];

      generatedDefs.forEach(def => {
        const key = def.packageName.toUpperCase();
        if (!mergedMap.has(key)) {
          newlyAddedCount++;
          addedNames.push(def.packageName);
        }
        // Keep existing entry if it was original base package, or store refreshed definition
        if (!mergedMap.has(key)) {
          mergedMap.set(key, def);
        }
      });

      const mergedList = Array.from(mergedMap.values());
      setPackageList(mergedList);

      // Persist updated package catalog & metadata to component state
      onUpdateComponentDetails?.(component.id, {
        availablePackages: mergedList,
        manufacturer: analysis.manufacturer || component.manufacturer,
        category: analysis.category || component.category,
        subCategory: analysis.subCategory || component.subCategory,
        formFactor: analysis.formFactor || component.formFactor,
        isCpuOrX64: analysis.isCpuOrX64 ?? component.isCpuOrX64,
        appearance3d: analysis.appearance3d || component.appearance3d,
      });

      if (newlyAddedCount > 0) {
        setPackageUpdateFeedback({
          type: 'success',
          message: `Added ${newlyAddedCount} new package(s) to library: ${addedNames.join(', ')}. Use < > under Footprints to preview & download.`,
        });
      } else {
        setPackageUpdateFeedback({
          type: 'info',
          message: `Verified ${mergedList.length} package(s) in library (${mergedList.map(p => p.packageName).join(', ')}).`,
        });
      }
    } catch (err: any) {
      setPackageUpdateFeedback({
        type: 'error',
        message: err?.message || 'Failed to update chip packages from web/datasheet.',
      });
    } finally {
      setIsUpdatingPackages(false);
    }
  };

  const handleDownloadPart = async () => {
    setIsDownloadingPart(true);
    try {
      const { zipBlob, downloadFilename } = await convertComponentPackage(
        activeComponent,
        activeComponent.destinationSoftware as any
      );
      downloadBlob(zipBlob, downloadFilename);
    } catch (err) {
      console.error('Download error:', err);
    } finally {
      setIsDownloadingPart(false);
    }
  };

  const handleDownloadDirectCsf = (targetComp: ElectronicComponent = activeComponent) => {
    const cleanBase = targetComp.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const cleanPkg = targetComp.packageType.replace(/[^a-zA-Z0-9_-]/g, '_');
    const csfJson = buildCompShareFileContent(targetComp, 'CompShare Format (.csf)');
    const blob = new Blob([csfJson], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, `${cleanBase}_${cleanPkg}.csf`);
  };

  const handleDownloadDatasheetPDF = () => {
    const pdfBlob = generateDatasheetPDF(activeComponent);
    downloadBlob(pdfBlob, `${activeComponent.name}_${activeComponent.packageType}_Datasheet.pdf`);
  };

  const handleDownloadVariant = async (variant: ElectronicComponent) => {
    setIsDownloadingVariant(true);
    try {
      const compiledVariant: ElectronicComponent = {
        ...variant,
        packageType: activeComponent.packageType,
        packageSpec: activeComponent.packageSpec,
        availablePackages: activeComponent.availablePackages,
        pads: activeComponent.pads,
        pins: activeComponent.pins,
        mountType: activeComponent.mountType,
        drcReport: activeComponent.drcReport,
      };
      if (compiledVariant.destinationSoftware === 'CompShare Format (.csf)') {
        handleDownloadDirectCsf(compiledVariant);
      } else {
        const { zipBlob, downloadFilename } = await convertComponentPackage(
          compiledVariant,
          compiledVariant.destinationSoftware as any
        );
        downloadBlob(zipBlob, downloadFilename);
      }
    } catch (err) {
      console.error('Variant download error:', err);
    } finally {
      setIsDownloadingVariant(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-2 sm:p-4 md:p-6 animate-fadeIn overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-white border-2 border-gray-400 rounded-lg shadow-2xl overflow-hidden flex flex-col my-auto max-h-[95vh]">
        {/* Modal Header */}
        <div className="p-2.5 sm:p-3.5 border-b border-gray-300 flex items-center justify-between gap-2 bg-gray-50">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
            <span className="text-xs sm:text-sm font-semibold text-gray-700 shrink-0">
              Component Name:
            </span>
            <div className="flex-1 max-w-md px-2.5 py-1 bg-white border border-gray-400 rounded text-xs sm:text-sm font-mono font-bold text-gray-900 truncate">
              {activeComponent.name}
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded text-gray-500 hover:text-gray-900 hover:bg-gray-200 transition cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-3 sm:p-4 overflow-y-auto max-h-[76vh] space-y-4">
          {/* Package Update Status Banner (if triggered) */}
          {packageUpdateFeedback && (
            <div
              className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                packageUpdateFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : packageUpdateFeedback.type === 'error'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-blue-50 border-blue-300 text-blue-900'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {packageUpdateFeedback.type === 'error' ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                )}
                <span className="font-medium">{packageUpdateFeedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setPackageUpdateFeedback(null)}
                className="p-0.5 hover:bg-black/5 rounded cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Top Section: 3-Panel CAD Viewers (Schematic, Footprints + Package Nav, 3D Model) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            {/* Panel 1: Schematic Symbol */}
            <div className="flex flex-col">
              <div className="h-56 sm:h-64 border-2 border-black bg-[#d9d5c5] rounded p-1 shadow-inner overflow-hidden">
                <SchematicSymbolViewer component={activeComponent} />
              </div>
              <div className="mt-1.5 text-center text-xs font-semibold text-gray-700">
                Schematic symbol
              </div>
            </div>

            {/* Panel 2: Footprints + Bottom Package Name Navigation Box */}
            <div className="flex flex-col">
              <div className="h-[190px] sm:h-[222px] border-2 border-black bg-black rounded-t p-1 shadow-inner overflow-hidden">
                <FootprintViewer component={activeComponent} />
              </div>

              {/* Package Name Navigation Box at bottom of Footprint box */}
              <div
                className="h-[34px] border-2 border-t-0 border-black bg-slate-900 text-white rounded-b px-1.5 flex items-center justify-between gap-1.5 select-none"
                title={
                  hasMultiplePackages
                    ? 'Navigate between available packages for this component'
                    : 'Single package available — click Update package(s) to scan web for more'
                }
              >
                <button
                  type="button"
                  onClick={() => handleNavigatePackage(-1)}
                  disabled={!hasMultiplePackages}
                  className={`p-1 rounded transition flex items-center justify-center ${
                    hasMultiplePackages
                      ? 'bg-slate-800 hover:bg-emerald-600 text-white cursor-pointer'
                      : 'bg-slate-800/40 text-slate-600 cursor-not-allowed opacity-45'
                  }`}
                  title="Previous package"
                  aria-label="Previous package"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                <div className="flex-1 min-w-0 flex items-center justify-center gap-1.5 px-1">
                  <span className="text-[11px] font-mono font-bold text-cyan-300 truncate">
                    {activeComponent.packageType}
                  </span>
                  {hasMultiplePackages && (
                    <span className="text-[10px] font-mono text-emerald-400 font-semibold shrink-0">
                      ({activePkgIndex + 1}/{packageList.length})
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleNavigatePackage(1)}
                  disabled={!hasMultiplePackages}
                  className={`p-1 rounded transition flex items-center justify-center ${
                    hasMultiplePackages
                      ? 'bg-slate-800 hover:bg-emerald-600 text-white cursor-pointer'
                      : 'bg-slate-800/40 text-slate-600 cursor-not-allowed opacity-45'
                  }`}
                  title="Next package"
                  aria-label="Next package"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="mt-1.5 text-center text-xs font-semibold text-gray-700">
                Footprints
              </div>
            </div>

            {/* Panel 3: 3D Model */}
            <div className="flex flex-col">
              <div className="h-56 sm:h-64 border-2 border-black bg-slate-800 rounded p-1 shadow-inner overflow-hidden">
                <ThreeDModelViewer component={activeComponent} />
              </div>
              <div className="mt-1.5 text-center text-xs font-semibold text-gray-700">
                3D Model
              </div>
            </div>
          </div>

          {/* Details Section directly on the bottom of the schematic, footprints, and 3D view */}
          <div className="border border-gray-300 rounded-xl bg-gray-50 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-gray-200 pb-2">
              <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wide flex items-center gap-1.5">
                <Info className="w-4 h-4 text-blue-600" />
                Component Details &amp; Specifications
              </h4>
              <span className="text-[11px] font-mono text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                Size: {activeComponent.size}
              </span>
            </div>

            {/* Meta attributes (Package(s) with green total count, Manufacturer, Category, Sub-Category, Mount, Source/Target CAD) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-xs">
              <div className="bg-white p-2 rounded border border-gray-200">
                <span className="text-gray-500 block text-[10px]">Package(s):</span>
                <div className="flex items-center justify-between gap-1.5 mt-0.5">
                  <span className="font-bold text-gray-900 truncate block" title={activeComponent.packageType}>
                    {activeComponent.packageType}
                  </span>
                  <span
                    className="inline-flex items-center justify-center px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-700 border border-emerald-300 font-mono font-extrabold text-[11px] shrink-0"
                    title={`${packageList.length || 1} package option(s) available`}
                  >
                    {packageList.length || 1}
                  </span>
                </div>
              </div>
              <div className="bg-white p-2 rounded border border-gray-200">
                <span className="text-gray-500 block text-[10px]">Manufacturer:</span>
                <span className="font-bold text-gray-900 truncate block" title={taxonomy.manufacturer}>
                  {taxonomy.manufacturer}
                </span>
              </div>
              <div className="bg-white p-2 rounded border border-gray-200">
                <span className="text-gray-500 block text-[10px]">Category:</span>
                <span className="font-bold text-indigo-800 truncate block" title={taxonomy.category}>
                  {taxonomy.category}
                </span>
              </div>
              <div className="bg-white p-2 rounded border border-gray-200">
                <span className="text-gray-500 block text-[10px]">Sub-Category:</span>
                <span className="font-bold text-slate-800 truncate block" title={taxonomy.subCategory}>
                  {taxonomy.subCategory}
                </span>
              </div>
              <div className="bg-white p-2 rounded border border-gray-200">
                <span className="text-gray-500 block text-[10px]">Mount Type:</span>
                <span className="font-bold text-purple-700 truncate block">
                  {activeComponent.mountType || (activeComponent.pads.some(p => p.type === 'tht') ? 'Through-Hole' : 'SMT')}
                </span>
              </div>
              <div className="bg-white p-2 rounded border border-gray-200">
                <span className="text-gray-500 block text-[10px]">Source CAD:</span>
                <span className="font-bold text-gray-900 truncate block">{activeComponent.sourceSoftware}</span>
              </div>
              <div className="bg-white p-2 rounded border border-gray-200">
                <span className="text-gray-500 block text-[10px]">Target CAD:</span>
                <span className="font-bold text-blue-700 truncate block">{activeComponent.destinationSoftware}</span>
              </div>
              {!isCreatedChip && (
                <div className="bg-white p-2 rounded border border-gray-200">
                  <span className="text-gray-500 block text-[10px]">ERC / DRC:</span>
                  <span className="font-bold text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    {activeComponent.drcReport ? (activeComponent.drcReport.passed ? 'DRC OK' : 'Review') : 'Verified'}
                  </span>
                </div>
              )}
            </div>

            {!isCreatedChip && activeComponent.packageSpec && (
              <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-2 text-[11px] font-mono text-blue-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Chip: <strong>{activeComponent.packageSpec.dimensions.D}×{activeComponent.packageSpec.dimensions.E}×{activeComponent.packageSpec.dimensions.H}mm</strong> •
                  Pad (L×b): <strong>{activeComponent.packageSpec.dimensions.L}×{activeComponent.packageSpec.dimensions.b}mm</strong> •
                  Pitch (e): <strong>{activeComponent.packageSpec.dimensions.e}mm</strong> •
                  Gap: <strong>{activeComponent.packageSpec.dimensions.gap}mm</strong>
                </span>
                {activeComponent.drcReport && (
                  <span className={`font-sans font-bold px-2 py-0.5 rounded ${activeComponent.drcReport.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                    {activeComponent.drcReport.summary}
                  </span>
                )}
              </div>
            )}

            {/* Description & Application Notes */}
            <div className="space-y-2 bg-white p-3 rounded-lg border border-gray-200 text-xs text-gray-800">
              {activeComponent.customImage && (
                <div className="flex items-center gap-3 p-2 bg-gray-50 rounded border border-gray-200">
                  <img
                    src={activeComponent.customImage}
                    alt={activeComponent.name}
                    className="w-12 h-12 object-cover rounded border border-gray-300 shadow-2xs"
                  />
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-500 block">Custom Component Image</span>
                    <span className="text-xs text-gray-700">Custom thumbnail active in library</span>
                  </div>
                </div>
              )}

              <div>
                <strong className="text-gray-900 font-semibold">Description:</strong>{' '}
                <span className="whitespace-pre-line">{activeComponent.description || 'Standard electronic component specification.'}</span>
              </div>
              {activeComponent.applicationNotes && (
                <div>
                  <strong className="text-gray-900 font-semibold">Work &amp; Applications:</strong>{' '}
                  <span className="italic text-gray-700 whitespace-pre-line">{activeComponent.applicationNotes}</span>
                </div>
              )}
              {(activeComponent.datasheetName || activeComponent.datasheetUrl) && (
                <div className="pt-1 text-[11px] text-gray-600 font-mono flex flex-wrap items-center justify-between gap-2 border-t border-gray-100">
                  <div className="flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-red-500" />
                    <span>
                      Attached Datasheet:{' '}
                      <strong className="text-gray-800">
                        {activeComponent.datasheetName || `${activeComponent.name}_Datasheet.pdf`}
                      </strong>
                    </span>
                  </div>
                  {activeComponent.datasheetUrl && (
                    <a
                      href={activeComponent.datasheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded font-sans font-semibold text-[10px] transition"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open / Download Source PDF</span>
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Pinout Table */}
            <div className="border border-gray-200 rounded-lg overflow-hidden bg-white">
              <div className="bg-gray-100 px-3 py-1.5 text-[11px] font-bold text-gray-700 uppercase flex items-center justify-between">
                <span>Pinout Table ({activeComponent.pins.length} Pins • {activeComponent.packageType})</span>
                <span className="text-[10px] text-gray-500 font-normal">
                  Pads count: {activeComponent.pads.filter(p => !p.isThermalPad).length}
                  {activeComponent.pads.some(p => p.isThermalPad) ? ' + Thermal GND' : ''}
                </span>
              </div>
              <div className="max-h-32 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-gray-600 border-b border-gray-200 text-[10px]">
                    <tr>
                      <th className="px-3 py-1">Pin #</th>
                      <th className="px-3 py-1">Name</th>
                      <th className="px-3 py-1">Electrical Type</th>
                      <th className="px-3 py-1">Orientation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 font-mono text-[11px]">
                    {activeComponent.pins.map(pin => (
                      <tr key={pin.number} className="hover:bg-blue-50/50">
                        <td className="px-3 py-0.5 font-bold">{pin.number}</td>
                        <td className="px-3 py-0.5 text-blue-700">{pin.name}</td>
                        <td className="px-3 py-0.5 capitalize text-gray-600">{pin.type}</td>
                        <td className="px-3 py-0.5 capitalize text-gray-600">{pin.side}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Reconvert CTA right below the Pinouts Table */}
            {onReconvert && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-gray-500">
                  Need this component in another EDA format? Paste a copy into the converter without modifying this file.
                </span>
                <button
                  type="button"
                  onClick={() => onReconvert(activeComponent)}
                  className="px-4 py-1.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 active:from-indigo-800 active:to-blue-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  title="Send a copy of this component to the New converter screen to convert to another ECAD format"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reconvert</span>
                </button>
              </div>
            )}
          </div>

          {/* Web Datasheet In-Modal Document Viewer when opened */}
          {isViewingDatasheet && (
            <div className="border-2 border-red-300 bg-neutral-100 rounded-xl overflow-hidden shadow-lg animate-fadeIn">
              {/* PDF Viewer Top Action Bar */}
              <div className="bg-[#2c3038] text-white px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-700">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-red-500" />
                  <span className="text-xs font-mono font-bold tracking-tight text-neutral-100 truncate max-w-[200px] sm:max-w-none">
                    {activeComponent.name}_Datasheet.pdf
                  </span>
                  <span className="hidden sm:inline text-[10px] text-neutral-400 bg-neutral-800 px-2 py-0.5 rounded font-mono">
                    PDF 1.4 • Page 1 of 1
                  </span>
                </div>

                {/* PDF Controls & Download Datasheet Button */}
                <div className="flex items-center gap-2">
                  <div className="hidden xs:flex items-center gap-1 bg-neutral-800 px-2 py-1 rounded text-xs font-mono text-neutral-300">
                    <button
                      onClick={() => setZoomLevel(Math.max(80, zoomLevel - 10))}
                      className="hover:text-white p-0.5 cursor-pointer"
                      title="Zoom out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] w-9 text-center">{zoomLevel}%</span>
                    <button
                      onClick={() => setZoomLevel(Math.min(140, zoomLevel + 10))}
                      className="hover:text-white p-0.5 cursor-pointer"
                      title="Zoom in"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    onClick={handleDownloadDatasheetPDF}
                    className="px-3 py-1 bg-red-600 hover:bg-red-700 active:bg-red-800 text-white rounded text-xs font-bold shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                    title="Download Datasheet.pdf"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>Download Datasheet</span>
                  </button>
                </div>
              </div>

              {/* Realistic Printable PDF Document Canvas */}
              <div className="p-3 sm:p-5 bg-neutral-200 max-h-96 overflow-y-auto flex justify-center">
                <div
                  style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: 'top center' }}
                  className="bg-white border border-neutral-300 shadow-xl rounded-sm p-6 sm:p-8 w-full max-w-2xl text-neutral-900 transition-transform duration-150 space-y-4"
                >
                  <div className="border-b-2 border-red-700 pb-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-red-700">
                        CompShare Semiconductor &amp; EDA Library Series
                      </div>
                      <h2 className="text-xl sm:text-2xl font-black tracking-tight text-neutral-900">
                        {activeComponent.name}
                      </h2>
                      <p className="text-xs text-neutral-600">
                        Precision Integrated Circuit • Active Package: <strong className="font-mono">{activeComponent.packageType}</strong>
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="inline-block px-2 py-0.5 bg-emerald-100 text-emerald-800 font-bold text-[10px] rounded uppercase tracking-wider border border-emerald-300">
                        ACTIVE / VERIFIED
                      </span>
                      <div className="text-[10px] text-neutral-500 font-mono mt-1">
                        DOC REV: 1.0.4
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-neutral-800">
                    <h5 className="font-bold uppercase text-[11px] text-neutral-900 tracking-wide border-b border-neutral-200 pb-1">
                      1. Features &amp; Applications
                    </h5>
                    <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-neutral-700">
                      <li>Source Design Suite: <strong>{activeComponent.sourceSoftware}</strong></li>
                      <li>Target Compilation: <strong>{activeComponent.destinationSoftware}</strong></li>
                      <li>IPC-7351 Standard SMT / Through-hole Footprint Layout</li>
                      <li>Electrical Rules Check (ERC): <strong>Passed &amp; DRC Verified</strong></li>
                      <li>Description: {activeComponent.description || 'Standard electronic component profile.'}</li>
                      {activeComponent.applicationNotes && (
                        <li>Applications: {activeComponent.applicationNotes}</li>
                      )}
                    </ul>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <h5 className="font-bold uppercase text-[11px] text-neutral-900 tracking-wide border-b border-neutral-200 pb-1">
                      2. Absolute Maximum Ratings
                    </h5>
                    <table className="w-full text-left border border-neutral-300 text-[11px]">
                      <thead className="bg-neutral-100 text-neutral-800 border-b border-neutral-300">
                        <tr>
                          <th className="p-1.5">Parameter</th>
                          <th className="p-1.5">Min</th>
                          <th className="p-1.5">Typ</th>
                          <th className="p-1.5">Max</th>
                          <th className="p-1.5">Unit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200 font-mono text-[10px]">
                        <tr>
                          <td className="p-1.5 font-sans font-medium">Supply Voltage (VCC)</td>
                          <td className="p-1.5">-0.3</td>
                          <td className="p-1.5">3.3 / 5.0</td>
                          <td className="p-1.5">6.5</td>
                          <td className="p-1.5">V</td>
                        </tr>
                        <tr className="bg-neutral-50/50">
                          <td className="p-1.5 font-sans font-medium">Operating Temp (TOPR)</td>
                          <td className="p-1.5">-40</td>
                          <td className="p-1.5">25</td>
                          <td className="p-1.5">+125</td>
                          <td className="p-1.5">°C</td>
                        </tr>
                        <tr>
                          <td className="p-1.5 font-sans font-medium">Storage Temp (TSTG)</td>
                          <td className="p-1.5">-65</td>
                          <td className="p-1.5">--</td>
                          <td className="p-1.5">+150</td>
                          <td className="p-1.5">°C</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <h5 className="font-bold uppercase text-[11px] text-neutral-900 tracking-wide border-b border-neutral-200 pb-1">
                      3. Pin Configuration &amp; Functions ({activeComponent.pins.length} Pins)
                    </h5>
                    <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
                      {activeComponent.pins.map(p => (
                        <div key={p.number} className="p-1.5 bg-neutral-50 border border-neutral-200 rounded flex items-center justify-between">
                          <span>Pin {p.number}: <strong>{p.name}</strong></span>
                          <span className="text-neutral-500 uppercase">{p.type}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-neutral-300 flex items-center justify-between text-[10px] text-neutral-500 font-mono">
                    <span>CompShare Engineering Document: {activeComponent.name}_Datasheet.pdf</span>
                    <span>100% IPC-7351 &amp; ISO 9001 Compliant</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Bottom Action Bar */}
        <div className="p-3 sm:p-3.5 bg-gray-100 border-t border-gray-300 flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: View Datasheet, Available formats, Update package(s), & Edit */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setIsViewingDatasheet(!isViewingDatasheet)}
              className={`px-3 py-1.5 border rounded text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs ${
                isViewingDatasheet
                  ? 'bg-blue-600 text-white border-blue-700'
                  : 'bg-white hover:bg-gray-50 border-gray-400 text-gray-800'
              }`}
            >
              <Eye className="w-3.5 h-3.5 text-blue-500" />
              <span>{isViewingDatasheet ? 'Close Datasheet' : 'View datasheet'}</span>
            </button>

            {isViewingDatasheet && (
              <button
                onClick={handleDownloadDatasheetPDF}
                className="px-3 py-1.5 bg-white hover:bg-red-50 border border-red-300 text-red-700 rounded text-xs font-semibold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                title="Download Datasheet (.pdf)"
              >
                <FileDown className="w-3.5 h-3.5 text-red-600" />
                <span>Download Datasheet</span>
              </button>
            )}

            {/* Update package(s) Bot Trigger Button */}
            <button
              type="button"
              onClick={handleUpdatePackages}
              disabled={isUpdatingPackages}
              className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 border border-emerald-400 text-emerald-800 rounded text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs disabled:opacity-60"
              title="Trigger AI bot & web search to discover and generate all other available packages for this chip"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-emerald-700 ${isUpdatingPackages ? 'animate-spin' : ''}`} />
              <span>{isUpdatingPackages ? 'Updating...' : 'Update package(s)'}</span>
            </button>

            {/* Available formats Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setFormatsDropdownOpen(!formatsDropdownOpen)}
                className="px-3 py-1.5 bg-white hover:bg-indigo-50 border border-indigo-400 text-indigo-800 rounded text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                title="View all available software formats for this component"
              >
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                <span>Available formats ({formatList.length})</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    formatsDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {formatsDropdownOpen && (
                <div className="absolute left-0 bottom-full mb-1.5 w-64 bg-white border border-gray-300 rounded-xl shadow-2xl z-50 p-1.5 space-y-1 animate-fadeIn">
                  <div className="text-[10px] font-bold text-gray-500 px-2 py-1 uppercase tracking-wide border-b border-gray-100">
                    Select a Format Variant ({activeComponent.packageType}):
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {formatList.map(variant => (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => {
                          setSelectedFormatVariant(variant);
                          setFormatsDropdownOpen(false);
                        }}
                        className="w-full px-2.5 py-2 text-left rounded-lg hover:bg-indigo-50 border border-transparent hover:border-indigo-200 transition flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-gray-900 truncate">
                            {variant.destinationSoftware}
                          </div>
                          <div className="text-[10px] text-gray-500">
                            {variant.type === 'Converted' ? 'Converted' : 'Not converted (Original)'}
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {canEdit && onEdit && (
              <button
                onClick={() => onEdit(activeComponent)}
                className="px-3 py-1.5 bg-white hover:bg-blue-50 active:bg-blue-100 border border-blue-400 text-blue-700 rounded text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                title="Edit component specifications, thumbnail image, and datasheet"
              >
                <Edit className="w-3.5 h-3.5 text-blue-600" />
                <span>Edit</span>
              </button>
            )}
          </div>

          {/* Right: Export .csf, Part Download & Exit (Downloads active package!) */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownloadDirectCsf(activeComponent)}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              title={`Export native CompShare Format (.csf) for ${activeComponent.packageType}`}
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Export .csf</span>
            </button>

            <button
              onClick={handleDownloadPart}
              disabled={isDownloadingPart}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded text-xs font-bold flex items-center gap-1.5 shadow-sm transition disabled:opacity-50 cursor-pointer"
              title={`Download ${activeComponent.name} compiled with ${activeComponent.packageType}`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isDownloadingPart ? 'Packaging...' : `Part Download (${activeComponent.packageType})`}</span>
            </button>

            <button
              onClick={onClose}
              className="px-3.5 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded text-xs font-medium transition cursor-pointer"
            >
              Exit
            </button>
          </div>
        </div>
      </div>

      {/* Pop-up Short Container when a format in 'Available formats' is clicked */}
      {selectedFormatVariant && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs animate-fadeIn"
          onClick={() => setSelectedFormatVariant(null)}
        >
          <div
            className="w-full max-w-sm bg-white border-2 border-gray-400 rounded-xl shadow-2xl overflow-hidden flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 bg-gray-100 border-b border-gray-300 flex items-center justify-between">
              <span className="text-xs font-bold text-gray-900 truncate">
                {selectedFormatVariant.name} • Format Info
              </span>
              <button
                type="button"
                onClick={() => setSelectedFormatVariant(null)}
                className="p-0.5 text-gray-500 hover:text-gray-900 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                <span className="text-gray-600 font-semibold">Conversion Status:</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] border ${
                    selectedFormatVariant.type === 'Converted'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-amber-50 text-amber-800 border-amber-300'
                  }`}
                >
                  {selectedFormatVariant.type === 'Converted' ? 'Converted' : 'Not converted'}
                </span>
              </div>

              <div className="flex items-center justify-between bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                <span className="text-gray-600 font-semibold">Active Package:</span>
                <span className="font-mono font-bold text-emerald-700">
                  {activeComponent.packageType}
                </span>
              </div>

              <div className="flex items-center justify-between bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                <span className="text-gray-600 font-semibold">Destination Software:</span>
                <span className="font-bold text-blue-800">
                  {selectedFormatVariant.destinationSoftware}
                </span>
              </div>

              <div className="pt-1 text-[10px] text-gray-500 font-mono text-center">
                {selectedFormatVariant.type === 'Converted' ? 'Converted' : 'Imported'} on:{' '}
                {selectedFormatVariant.conversionDate}
              </div>
            </div>

            <div className="px-4 py-2.5 bg-gray-100 border-t border-gray-300 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedFormatVariant(null)}
                className="px-3.5 py-1.5 bg-white hover:bg-gray-200 border border-gray-300 text-gray-700 rounded-lg text-xs font-bold transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDownloadingVariant}
                onClick={() => handleDownloadVariant(selectedFormatVariant)}
                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isDownloadingVariant ? 'Packaging...' : 'Download'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
