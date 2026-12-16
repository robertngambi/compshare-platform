import React, { useMemo, useState } from 'react';
import { RefreshCw, Search, X } from 'lucide-react';
import { ElectronicComponent } from '../../types';
import { resolveComponentTaxonomy } from '../../utils/componentClassifier';

interface PcbPartLibraryModalProps {
  isOpen: boolean;
  components: ElectronicComponent[];
  onPlaceComponent: (comp: ElectronicComponent) => void;
  onClose: () => void;
}

export const PcbPartLibraryModal: React.FC<PcbPartLibraryModalProps> = ({
  isOpen,
  components,
  onPlaceComponent,
  onClose,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('ALL');
  const [highlightedId, setHighlightedId] = useState<string | null>(
    components[0]?.id || null
  );
  const [refreshTick, setRefreshTick] = useState(0);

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
      if (selectedCategory === 'ALL' || item.category === selectedCategory) {
        if (item.subCategory) set.add(item.subCategory);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedComponents, selectedCategory]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedComponents.filter(({ comp, category, subCategory }) => {
      if (selectedCategory !== 'ALL' && category !== selectedCategory) return false;
      if (selectedSubCategory !== 'ALL' && subCategory !== selectedSubCategory) return false;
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
      enrichedComponents.find(r => r.comp.id === highlightedId) ||
      filteredRows[0] ||
      null,
    [filteredRows, enrichedComponents, highlightedId]
  );

  if (!isOpen) return null;

  const activeComp = activeEntry?.comp || null;

  // Compute crisp miniature SVG schematic symbol for bottom-left preview box
  const renderSchematicSymbolPreview = () => {
    if (!activeComp) {
      return (
        <div className="h-full flex items-center justify-center text-xs text-slate-500 text-center px-3">
          Select a component row to preview its schematic symbol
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-6">
      <div className="w-full max-w-4xl h-[82vh] max-h-[650px] bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-900">
        {/* Top Bar matching Screenshot: Orange "Part library", Refresh, Close */}
        <div className="px-5 py-3 bg-slate-50 flex items-center justify-between shrink-0">
          <h2 className="text-lg font-extrabold text-[#ea580c]">Part library</h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setRefreshTick(t => t + 1)}
              title="Refresh CompShare Component Library"
              className="px-4 py-1.5 rounded-full bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close Part Library"
              className="p-1.5 rounded-lg text-slate-600 hover:text-black hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Split Workspace */}
        <div className="flex-1 flex overflow-hidden p-3 gap-3 bg-slate-50">
          {/* LEFT PANEL: Categories -> Sub Categories -> Active part schematic symbol */}
          <div className="w-56 sm:w-64 flex flex-col rounded-xl bg-white shadow-sm shrink-0 overflow-hidden">
            {/* Categories Box */}
            <div className="px-3 py-1.5 bg-slate-100/80 text-xs font-bold text-slate-800">
              Categories
            </div>
            <div className="flex-1 min-h-[110px] overflow-y-auto divide-y divide-slate-100 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('ALL');
                  setSelectedSubCategory('ALL');
                }}
                className={`w-full text-left px-2.5 py-1.5 cursor-pointer ${
                  selectedCategory === 'ALL'
                    ? 'bg-sky-100 font-bold text-sky-900'
                    : 'hover:bg-slate-100 text-slate-800'
                }`}
              >
                All Categories ({enrichedComponents.length})
              </button>
              {categoriesList.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat);
                    setSelectedSubCategory('ALL');
                  }}
                  className={`w-full text-left px-2.5 py-1.5 truncate cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-sky-100 font-bold text-sky-900'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                  title={cat}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Sub Categories Box */}
            <div className="px-3 py-1.5 bg-slate-100/80 text-xs font-bold text-slate-800">
              Sub Categories
            </div>
            <div className="h-28 overflow-y-auto divide-y divide-slate-100 text-xs">
              <button
                type="button"
                onClick={() => setSelectedSubCategory('ALL')}
                className={`w-full text-left px-2.5 py-1 cursor-pointer ${
                  selectedSubCategory === 'ALL'
                    ? 'bg-emerald-100 font-bold text-emerald-900'
                    : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                All Sub-Categories
              </button>
              {subCategoriesList.map(sub => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSelectedSubCategory(sub)}
                  className={`w-full text-left px-2.5 py-1 truncate cursor-pointer ${
                    selectedSubCategory === sub
                      ? 'bg-emerald-100 font-bold text-emerald-900'
                      : 'hover:bg-slate-100 text-slate-700'
                  }`}
                  title={sub}
                >
                  {sub}
                </button>
              ))}
            </div>

            {/* Active part schematic symbol Preview Box */}
            <div className="h-44 bg-[#fdf2ce] p-1.5 flex flex-col">
              <div className="text-[10px] font-bold text-slate-700 text-center">
                Active part schematic symbol
              </div>
              <div className="flex-1 overflow-hidden">
                {renderSchematicSymbolPreview()}
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: Search bar + Components Table (Name | Part details | Package details) */}
          <div className="flex-1 flex flex-col overflow-hidden gap-2">
            {/* Search bar */}
            <div className="relative shrink-0">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search component ..."
                autoFocus
                className="w-full pl-9 pr-4 py-1.5 rounded-full bg-white shadow-sm text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Components Table */}
            <div className="flex-1 rounded-xl shadow-sm overflow-y-auto bg-white">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-100 text-slate-800 z-10">
                  <tr>
                    <th className="py-2 px-3 font-semibold w-1/4">
                      Name
                    </th>
                    <th className="py-2 px-3 font-semibold w-2/5">
                      Part details
                    </th>
                    <th className="py-2 px-3 font-semibold">
                      Package details
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-10 text-center text-slate-500">
                        No components match the current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map(({ comp }) => {
                      const isSel = activeComp?.id === comp.id;
                      const dims = comp.packageSpec?.dimensions;
                      const pkgDetail = dims
                        ? `${comp.packageType} (${dims.D}×${dims.E}mm • ${comp.pins.length}p)`
                        : `${comp.packageType} • ${comp.pins.length} pins`;
                      return (
                        <tr
                          key={comp.id}
                          onClick={() => setHighlightedId(comp.id)}
                          onDoubleClick={() => onPlaceComponent(comp)}
                          title="Click to inspect symbol • Double-click to place component"
                          className={`cursor-pointer transition ${
                            isSel
                              ? 'bg-sky-100 text-slate-950 font-semibold'
                              : 'hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <td className="py-2 px-3 truncate max-w-[140px]">
                            {comp.name}
                          </td>
                          <td className="py-2 px-3 truncate max-w-[230px] text-slate-600">
                            {comp.description || `${comp.manufacturer || 'Standard'} component`}
                          </td>
                          <td className="py-2 px-3 truncate max-w-[160px] text-slate-700">
                            {pkgDetail}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Bottom Action Bar: hint on left, Select & Close buttons on bottom right */}
            <div className="flex items-center justify-between pt-1 shrink-0">
              <span className="text-[11px] text-slate-500">
                Double-click any component row or click <strong>Select</strong> to place it on canvas.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 shadow-sm cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={!activeComp}
                  onClick={() => {
                    if (activeComp) onPlaceComponent(activeComp);
                  }}
                  className="px-5 py-1.5 rounded-lg bg-[#0e6b87] hover:bg-[#095369] disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                >
                  Select
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
