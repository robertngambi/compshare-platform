import React, { useMemo, useState } from 'react';
import { Eye, RefreshCw, Search, X } from 'lucide-react';
import { ElectronicComponent, StoredPackageDefinition } from '../../types';
import { resolveComponentTaxonomy } from '../../utils/componentClassifier';
import { getPackageLibrary } from '../../utils/packageLibrary';
import { SchematicSymbolViewer } from '../SchematicSymbolViewer';
import { FootprintViewer } from '../FootprintViewer';
import { ThreeDModelViewer } from '../ThreeDModelViewer';

interface PcbPartLibraryModalProps {
  isOpen: boolean;
  components: ElectronicComponent[];
  onPlaceComponent: (comp: ElectronicComponent) => void;
  onOverrideComponentFootprint?: (componentId: string, pkg: StoredPackageDefinition) => void;
  onClose: () => void;
}

const shortLabel = (name: string, maxLen = 22): string => {
  const cleaned = name
    .replace('Integrated Circuits (ICs)', 'ICs')
    .replace('Resistors & Potentiometers', 'Resistors')
    .replace('Capacitors', 'Caps')
    .replace('Inductors & Transformers', 'Inductors')
    .replace('Diodes & Rectifiers', 'Diodes')
    .replace('Transistors & MOSFETs', 'Transistors')
    .replace('Connectors & Headers', 'Connectors')
    .replace('Switches & Buttons', 'Switches')
    .replace('Displays & Indicators', 'Displays')
    .replace('Optoelectronics', 'Opto')
    .replace('Voltage Regulators', 'Regulators')
    .replace('Power Management', 'Power')
    .replace('General Purpose', 'General')
    .replace('Through-Hole', 'THT');
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
};

export const PcbPartLibraryModal: React.FC<PcbPartLibraryModalProps> = ({
  isOpen,
  components,
  onPlaceComponent,
  onOverrideComponentFootprint,
  onClose,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('');
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [viewSelectedPkgId, setViewSelectedPkgId] = useState<string>('');
  const [footprintNotice, setFootprintNotice] = useState<string | null>(null);

  const enrichedComponents = useMemo(() => {
    void refreshTick;
    return components.map(c => {
      const tax = resolveComponentTaxonomy(c);
      return {
        comp: c,
        category: c.category || tax.category || 'Integrated Circuits (ICs)',
        subCategory: c.subCategory || tax.subCategory || 'General Purpose',
      };
    });
  }, [components, refreshTick]);

  const categoriesList = useMemo(() => {
    const set = new Set<string>();
    enrichedComponents.forEach(item => {
      if (item.category) set.add(item.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedComponents]);

  const subCategoriesList = useMemo(() => {
    const set = new Set<string>();
    enrichedComponents.forEach(item => {
      if (!selectedCategory || selectedCategory === 'ALL' || item.category === selectedCategory) {
        if (item.subCategory) set.add(item.subCategory);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedComponents, selectedCategory]);

  const hasActiveFilter = Boolean(
    searchQuery.trim() || selectedCategory || selectedSubCategory
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q && !selectedCategory && !selectedSubCategory) return [];
    return enrichedComponents.filter(({ comp, category, subCategory }) => {
      if (selectedCategory && selectedCategory !== 'ALL' && category !== selectedCategory) return false;
      if (selectedSubCategory && selectedSubCategory !== 'ALL' && subCategory !== selectedSubCategory) return false;
      if (!q) return true;
      return (
        comp.name.toLowerCase().includes(q) ||
        comp.packageType.toLowerCase().includes(q) ||
        (comp.description || '').toLowerCase().includes(q) ||
        category.toLowerCase().includes(q) ||
        subCategory.toLowerCase().includes(q)
      );
    });
  }, [enrichedComponents, selectedCategory, selectedSubCategory, searchQuery]);

  const activeEntry = useMemo(
    () =>
      filteredRows.find(r => r.comp.id === highlightedId) ||
      filteredRows[0] ||
      null,
    [filteredRows, highlightedId]
  );

  const packageChoices = useMemo(() => {
    if (!isViewModalOpen || !activeEntry) return [];
    const pinCount = activeEntry.comp.pins?.length || 0;
    const allPkgs = getPackageLibrary();
    const matchingPin = allPkgs.filter(p => p.totalPins === pinCount);
    const others = allPkgs.filter(p => p.totalPins !== pinCount).slice(0, 80);
    return [...matchingPin, ...others];
  }, [isViewModalOpen, activeEntry]);

  const previewComponent = useMemo<ElectronicComponent | null>(() => {
    if (!activeEntry) return null;
    const base = activeEntry.comp;
    if (!viewSelectedPkgId) return base;
    const chosenPkg = packageChoices.find(p => p.id === viewSelectedPkgId);
    if (!chosenPkg) return base;
    return {
      ...base,
      packageType: chosenPkg.packageName,
      packageSpec: chosenPkg,
      pads: chosenPkg.pads,
      mountType: chosenPkg.mountType,
    };
  }, [activeEntry, viewSelectedPkgId, packageChoices]);

  if (!isOpen) return null;

  const activeComp = activeEntry?.comp || null;

  const openViewModal = () => {
    if (!activeComp) return;
    setViewSelectedPkgId(activeComp.packageSpec?.id || '');
    setFootprintNotice(null);
    setIsViewModalOpen(true);
  };

  const handleApplyFootprint = () => {
    if (!activeComp || !viewSelectedPkgId) return;
    const chosenPkg = packageChoices.find(p => p.id === viewSelectedPkgId);
    if (!chosenPkg) return;
    onOverrideComponentFootprint?.(activeComp.id, chosenPkg);
    setFootprintNotice(`Footprint switched to ${chosenPkg.packageName} for this project.`);
  };

  // Compact miniature SVG schematic symbol for bottom-left preview box
  const renderSchematicSymbolPreview = () => {
    if (!activeComp) {
      return (
        <div className="h-full flex items-center justify-center text-[10px] text-slate-500 text-center px-2">
          Select a component to preview its symbol
        </div>
      );
    }

    if (activeComp.packageType === 'POWER-SYM' || activeComp.name.toUpperCase() === 'GND') {
      return (
        <svg viewBox="0 0 210 120" className="w-full h-full">
          <line x1={105} y1={22} x2={105} y2={52} stroke="#991b1b" strokeWidth={2.5} />
          <circle cx={105} cy={22} r={3.5} fill="#dc2626" />
          <line x1={75} y1={52} x2={135} y2={52} stroke="#991b1b" strokeWidth={2.8} />
          <line x1={85} y1={62} x2={125} y2={62} stroke="#991b1b" strokeWidth={2.3} />
          <line x1={95} y1={72} x2={115} y2={72} stroke="#991b1b" strokeWidth={1.8} />
          <text x={105} y={96} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#991b1b">
            {activeComp.name}
          </text>
        </svg>
      );
    }

    const pins = activeComp.pins || [];
    const leftPins = pins.filter(p => p.side === 'left');
    const rightPins = pins.filter(p => p.side === 'right');
    const topPins = pins.filter(p => p.side === 'top');
    const bottomPins = pins.filter(p => p.side === 'bottom');
    const hasExplicitSides = leftPins.length + rightPins.length + topPins.length + bottomPins.length > 0;
    const fallbackLeft = hasExplicitSides ? leftPins : pins.slice(0, Math.ceil(pins.length / 2));
    const fallbackRight = hasExplicitSides ? rightPins : pins.slice(Math.ceil(pins.length / 2));

    const hasTopBot = topPins.length > 0 || bottomPins.length > 0;
    const maxVisible = Math.max(fallbackLeft.length, fallbackRight.length, 2);
    const bodyH = Math.min(130, Math.max(hasTopBot ? 74 : 58, maxVisible * 14 + (hasTopBot ? 24 : 0)));
    const boxY = hasTopBot ? 28 : 20;
    const vbH = boxY + bodyH + (hasTopBot ? 28 : 22);

    return (
      <svg viewBox={`0 0 210 ${vbH}`} className="w-full h-full">
        <rect
          x={55}
          y={boxY}
          width={100}
          height={bodyH}
          fill="#fef08a"
          stroke="#991b1b"
          strokeWidth={1.5}
        />
        <text
          x={105}
          y={11}
          textAnchor="middle"
          fontSize="10"
          fontWeight="bold"
          fill="#1e3a8a"
        >
          {activeComp.name}
        </text>
        {fallbackLeft.slice(0, 8).map((p, idx) => {
          const topPad = topPins.length > 0 ? 14 : 0;
          const botPad = bottomPins.length > 0 ? 14 : 0;
          const usable = Math.max(24, bodyH - topPad - botPad);
          const y = boxY + topPad + ((idx + 1) * usable) / (Math.min(fallbackLeft.length, 8) + 1);
          return (
            <g key={`l-${p.number}-${idx}`}>
              <line x1={32} y1={y} x2={55} y2={y} stroke="#991b1b" strokeWidth={1.3} />
              <text x={58} y={y + 3} fontSize="7" fill="#1e293b">
                {p.name.slice(0, 8)}
              </text>
            </g>
          );
        })}
        {fallbackRight.slice(0, 8).map((p, idx) => {
          const topPad = topPins.length > 0 ? 14 : 0;
          const botPad = bottomPins.length > 0 ? 14 : 0;
          const usable = Math.max(24, bodyH - topPad - botPad);
          const y = boxY + topPad + ((idx + 1) * usable) / (Math.min(fallbackRight.length, 8) + 1);
          return (
            <g key={`r-${p.number}-${idx}`}>
              <line x1={155} y1={y} x2={178} y2={y} stroke="#991b1b" strokeWidth={1.3} />
              <text x={152} y={y + 3} textAnchor="end" fontSize="7" fill="#1e293b">
                {p.name.slice(0, 8)}
              </text>
            </g>
          );
        })}
        {topPins.slice(0, 8).map((p, idx) => {
          const count = Math.min(topPins.length, 8);
          const x = 55 + ((idx + 1) * 100) / (count + 1);
          const ny = boxY + 4;
          return (
            <g key={`t-${p.number}-${idx}`}>
              <line x1={x} y1={boxY - 14} x2={x} y2={boxY} stroke="#991b1b" strokeWidth={1.3} />
              <text x={x + 2} y={ny} transform={`rotate(-90 ${x + 2} ${ny})`} textAnchor="end" fontSize="6.5" fill="#1e293b">
                {p.name.slice(0, 6)}
              </text>
            </g>
          );
        })}
        {bottomPins.slice(0, 8).map((p, idx) => {
          const count = Math.min(bottomPins.length, 8);
          const x = 55 + ((idx + 1) * 100) / (count + 1);
          const ny = boxY + bodyH - 4;
          return (
            <g key={`b-${p.number}-${idx}`}>
              <line x1={x} y1={boxY + bodyH} x2={x} y2={boxY + bodyH + 14} stroke="#991b1b" strokeWidth={1.3} />
              <text x={x + 2} y={ny} transform={`rotate(-90 ${x + 2} ${ny})`} textAnchor="start" fontSize="6.5" fill="#1e293b">
                {p.name.slice(0, 6)}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-5">
      <div className="w-full max-w-4xl h-[82vh] max-h-[640px] bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-900">
        {/* Top Bar */}
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h2 className="text-base font-extrabold text-[#ea580c]">Part library</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRefreshTick(t => t + 1)}
              title="Refresh CompShare Component Library"
              className="px-3 py-1 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-800 flex items-center gap-1 shadow-xs cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close Part Library"
              className="p-1 rounded-lg text-slate-600 hover:text-black hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Split Workspace */}
        <div className="flex-1 flex overflow-hidden p-2 gap-2 bg-slate-50">
          {/* LEFT PANEL: Compact Categories -> Sub Categories -> Active symbol */}
          <div className="w-44 sm:w-48 flex flex-col rounded-xl bg-white shadow-xs border border-slate-200 shrink-0 overflow-hidden">
            <div className="px-2 py-1 bg-slate-100 text-[10px] font-bold uppercase tracking-wide text-slate-700">
              Categories
            </div>
            <div className="flex-1 min-h-[100px] overflow-y-auto divide-y divide-slate-100 text-[10px]">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('ALL');
                  setSelectedSubCategory('ALL');
                }}
                className={`w-full text-left px-2 py-0.5 leading-tight cursor-pointer ${
                  selectedCategory === 'ALL'
                    ? 'bg-sky-100 font-bold text-sky-900'
                    : 'hover:bg-slate-100 text-slate-800'
                }`}
              >
                All ({enrichedComponents.length})
              </button>
              {categoriesList.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat);
                    setSelectedSubCategory('ALL');
                  }}
                  className={`w-full text-left px-2 py-0.5 leading-tight truncate cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-sky-100 font-bold text-sky-900'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                  title={cat}
                >
                  {shortLabel(cat, 22)}
                </button>
              ))}
            </div>

            <div className="px-2 py-1 bg-slate-100 text-[10px] font-bold uppercase tracking-wide text-slate-700 border-t border-slate-200">
              Sub Categories
            </div>
            <div className="h-24 overflow-y-auto divide-y divide-slate-100 text-[10px]">
              <button
                type="button"
                onClick={() => setSelectedSubCategory('ALL')}
                className={`w-full text-left px-2 py-0.5 leading-tight cursor-pointer ${
                  selectedSubCategory === 'ALL'
                    ? 'bg-emerald-100 font-bold text-emerald-900'
                    : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                All Subs
              </button>
              {subCategoriesList.map(sub => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSelectedSubCategory(sub)}
                  className={`w-full text-left px-2 py-0.5 leading-tight truncate cursor-pointer ${
                    selectedSubCategory === sub
                      ? 'bg-emerald-100 font-bold text-emerald-900'
                      : 'hover:bg-slate-100 text-slate-700'
                  }`}
                  title={sub}
                >
                  {shortLabel(sub, 20)}
                </button>
              ))}
            </div>

            <div className="h-40 bg-[#fdf2ce] p-1 flex flex-col border-t border-amber-200">
              <div className="text-[9px] font-bold text-slate-700 text-center">
                Symbol preview
              </div>
              <div className="flex-1 overflow-hidden">
                {renderSchematicSymbolPreview()}
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: Search bar + View button + Compact Components Table */}
          <div className="flex-1 flex flex-col overflow-hidden gap-1.5">
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search component ..."
                  autoFocus
                  className="w-full pl-8 pr-3 py-1 rounded-full bg-white border border-slate-200 shadow-xs text-[11px] focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <button
                type="button"
                disabled={!activeComp}
                onClick={openViewModal}
                title="View schematic, footprint, 3D model, and change footprint for this project"
                className="px-3 py-1 rounded-full bg-white hover:bg-sky-50 border border-slate-300 disabled:opacity-40 text-[11px] font-bold text-[#0e6b87] flex items-center gap-1 shadow-xs cursor-pointer shrink-0"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>View</span>
              </button>
            </div>

            {/* Compact Components Table */}
            <div className="flex-1 rounded-xl border border-slate-200 shadow-xs overflow-y-auto bg-white">
              <table className="w-full text-left border-collapse text-[10px]">
                <thead className="sticky top-0 bg-slate-100 text-slate-800 z-10 border-b border-slate-200">
                  <tr>
                    <th className="py-1 px-2 font-bold w-1/4">Name</th>
                    <th className="py-1 px-2 font-bold w-2/5">Part details</th>
                    <th className="py-1 px-2 font-bold">Package details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-slate-500 text-[11px]">
                        {hasActiveFilter
                          ? 'No components match the current filter.'
                          : 'Search above or select a category / sub category to display components.'}
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map(({ comp }) => {
                      const isSel = activeComp?.id === comp.id;
                      const dims = comp.packageSpec?.dimensions;
                      const pkgDetail = dims
                        ? `${comp.packageType} (${dims.D}×${dims.E}mm • ${comp.pins.length}p)`
                        : `${comp.packageType} • ${comp.pins.length}p`;
                      return (
                        <tr
                          key={comp.id}
                          onClick={() => setHighlightedId(comp.id)}
                          onDoubleClick={() => onPlaceComponent(comp)}
                          title="Click to inspect • Double-click to place"
                          className={`cursor-pointer transition leading-tight ${
                            isSel
                              ? 'bg-sky-100 text-slate-950 font-semibold'
                              : 'hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <td className="py-0.5 px-2 truncate max-w-[140px]">
                            {comp.name}
                          </td>
                          <td className="py-0.5 px-2 truncate max-w-[240px] text-slate-600">
                            {comp.description || `${comp.manufacturer || 'Standard'} component`}
                          </td>
                          <td className="py-0.5 px-2 truncate max-w-[165px] text-slate-700">
                            {pkgDetail}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Bottom Action Bar */}
            <div className="flex items-center justify-between pt-0.5 shrink-0">
              <span className="text-[10px] text-slate-500">
                Double-click a row or click <strong>Select</strong> to place. Use <strong>View</strong> to inspect 3D or change footprint.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={!activeComp}
                  onClick={() => {
                    if (activeComp) onPlaceComponent(activeComp);
                  }}
                  className="px-4 py-1 rounded-lg bg-[#0e6b87] hover:bg-[#095369] disabled:opacity-40 text-[11px] font-bold text-white cursor-pointer"
                >
                  Select
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Component View Modal (Schematic + Footprint + 3D View + Change Footprint) */}
      {isViewModalOpen && previewComponent && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4"
          onClick={() => setIsViewModalOpen(false)}
        >
          <div
            className="w-full max-w-5xl h-[82vh] max-h-[680px] bg-white border-2 border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-900"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-extrabold text-[#ea580c]">
                  {previewComponent.name}
                </h3>
                <p className="text-[10px] text-slate-600">
                  {previewComponent.packageType} • {previewComponent.pins?.length || 0} pins • {previewComponent.category || 'Component'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={viewSelectedPkgId}
                  onChange={e => {
                    setViewSelectedPkgId(e.target.value);
                    setFootprintNotice(null);
                  }}
                  className="px-2 py-1 border border-slate-300 rounded text-[11px] bg-white max-w-[200px]"
                  title="Choose an alternate footprint package"
                >
                  <option value="">Current ({activeComp?.packageType})</option>
                  {packageChoices.map(pkg => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.packageName} ({pkg.totalPins}p • {pkg.mountType})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!viewSelectedPkgId || !onOverrideComponentFootprint}
                  onClick={handleApplyFootprint}
                  className="px-3 py-1 rounded bg-[#117a49] hover:bg-[#0d6039] disabled:opacity-40 text-[11px] font-bold text-white cursor-pointer"
                >
                  Apply Footprint
                </button>
                <button
                  type="button"
                  onClick={() => setIsViewModalOpen(false)}
                  className="p-1 rounded hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {footprintNotice && (
              <div className="px-5 py-1.5 bg-emerald-50 border-b border-emerald-200 text-[11px] font-semibold text-emerald-800">
                {footprintNotice}
              </div>
            )}

            <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-3 p-3 bg-slate-100 overflow-hidden">
              <div className="bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden">
                <div className="px-2.5 py-1 bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-700">
                  Schematic Symbol
                </div>
                <div className="flex-1 min-h-[200px] overflow-hidden p-1">
                  <SchematicSymbolViewer component={previewComponent} />
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden">
                <div className="px-2.5 py-1 bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-700">
                  PCB Footprint ({previewComponent.packageType})
                </div>
                <div className="flex-1 min-h-[200px] overflow-hidden p-1">
                  <FootprintViewer component={previewComponent} />
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden">
                <div className="px-2.5 py-1 bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-700">
                  3D View
                </div>
                <div className="flex-1 min-h-[200px] overflow-hidden">
                  <ThreeDModelViewer component={previewComponent} />
                </div>
              </div>
            </div>

            <div className="px-5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
              <span className="text-[10px] text-slate-600 truncate max-w-xl">
                {previewComponent.description || 'No description provided.'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsViewModalOpen(false)}
                  className="px-3.5 py-1 rounded bg-white border border-slate-300 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onPlaceComponent(previewComponent);
                    setIsViewModalOpen(false);
                  }}
                  className="px-4 py-1 rounded bg-[#0e6b87] hover:bg-[#095369] text-[11px] font-bold text-white cursor-pointer"
                >
                  Place on Canvas
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
