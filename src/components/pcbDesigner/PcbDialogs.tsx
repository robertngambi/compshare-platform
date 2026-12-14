import React, { useState, useRef } from 'react';
import { X, Upload, BookOpen, FolderOpen, Sliders } from 'lucide-react';
import { PcbProject, PcbSetupConfig } from '../../types';
import { createDefaultLayers } from '../../utils/pcbProjectStorage';

interface NewProjectDialogProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: (name: string, description: string) => void;
}

export const NewProjectDialog: React.FC<NewProjectDialogProps> = ({
  isOpen,
  onCancel,
  onConfirm,
}) => {
  const [name, setName] = useState('Project 1');
  const [description, setDescription] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(name.trim() || 'Project 1', description.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white border-2 border-slate-700 rounded-xl shadow-2xl overflow-hidden text-slate-900"
      >
        <div className="px-4 py-3 bg-gradient-to-r from-[#0e6b87] to-[#117a49] text-white flex items-center justify-between">
          <h3 className="text-sm font-bold">New CompShare PCB Project</h3>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded hover:bg-white/20 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Project name
            </label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Motor Driver RevA"
              autoFocus
              required
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Project brief description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Short summary of your PCB circuit, target layers, or board role..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
            />
          </div>
        </div>

        <div className="px-4 py-3 bg-slate-100 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-1.5 rounded-lg bg-[#117a49] hover:bg-[#0e633b] text-xs font-bold text-white cursor-pointer"
          >
            Ok
          </button>
        </div>
      </form>
    </div>
  );
};

interface OpenProjectDialogProps {
  isOpen: boolean;
  savedProjects: PcbProject[];
  onClose: () => void;
  onSelectProject: (project: PcbProject) => void;
  onImportCsfoFile: (file: File) => void;
}

export const OpenProjectDialog: React.FC<OpenProjectDialogProps> = ({
  isOpen,
  savedProjects,
  onClose,
  onSelectProject,
  onImportCsfoFile,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg bg-white border-2 border-slate-700 rounded-xl shadow-2xl overflow-hidden text-slate-900">
        <div className="px-4 py-3 bg-[#0e6b87] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4" />
            <h3 className="text-sm font-bold">Open PCB Project (.csfo)</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/20 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="flex items-center justify-between p-3 bg-sky-50 border border-sky-200 rounded-lg">
            <div className="text-xs text-slate-700">
              Load an exported <code className="font-bold">.csfo</code> project file from your computer
            </div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Browse File</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csfo,.json"
              className="hidden"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) onImportCsfoFile(file);
                e.target.value = '';
              }}
            />
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto">
            <div className="text-xs font-bold text-slate-600 uppercase">Saved Workspace Projects</div>
            {savedProjects.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 bg-slate-50 rounded-lg">
                No saved local projects found.
              </div>
            ) : (
              savedProjects.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onSelectProject(p);
                    onClose();
                  }}
                  className="w-full text-left p-2.5 rounded-lg bg-slate-50 hover:bg-emerald-50/70 transition flex items-center justify-between cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">{p.name}.csfo</div>
                    <div className="text-[11px] text-slate-500 truncate max-w-xs">{p.description}</div>
                  </div>
                  <div className="text-[11px] text-slate-500 text-right">
                    <div>{p.components.length} parts</div>
                    <div>{new Date(p.updatedAt).toLocaleDateString()}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface EditSetupDialogProps {
  isOpen: boolean;
  setup: PcbSetupConfig;
  onClose: () => void;
  onSave: (nextSetup: PcbSetupConfig) => void;
}

const PCB_COLORS = [
  { label: 'Dark Green', value: '#0f3d1f' },
  { label: 'Classic Green', value: '#1e5226' },
  { label: 'Matte Black', value: '#181c22' },
  { label: 'Royal Blue', value: '#1d4ed8' },
  { label: 'Crimson Red', value: '#b91c1c' },
  { label: 'Arctic White', value: '#e2e8f0' },
];

const SILK_COLORS = [
  { label: 'White', value: '#ffffff' },
  { label: 'Black', value: '#0f172a' },
  { label: 'Yellow', value: '#facc15' },
];

const LAYER_SWATCHES = ['#e11d48', '#2563eb', '#ea580c', '#eab308', '#facc15', '#84cc16', '#15803d', '#0ea5e9'];

export const EditSetupDialog: React.FC<EditSetupDialogProps> = ({
  isOpen,
  setup,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<PcbSetupConfig>(setup);

  React.useEffect(() => {
    if (isOpen) {
      setDraft({
        ...setup,
        clearanceMm: setup.clearanceMm ?? 0.2,
        padToTraceClearanceMm: setup.padToTraceClearanceMm ?? 0.25,
        zonalClearanceMm: setup.zonalClearanceMm ?? 0.35,
      });
    }
  }, [isOpen, setup]);

  if (!isOpen) return null;

  const updateLayerProp = (
    layerId: string,
    key: 'color' | 'thickness',
    value: string
  ) => {
    setDraft(prev => ({
      ...prev,
      layers: prev.layers.map(l => (l.id === layerId ? { ...l, [key]: value } : l)),
    }));
  };

  const handleLayerCountChange = (count: 1 | 2 | 4 | 6) => {
    const baseLayers = createDefaultLayers(count);
    setDraft(prev => ({
      ...prev,
      layerCount: count,
      boardMode: count === 1 ? 'single_layer' : prev.boardMode === 'single_layer' ? 'standard' : prev.boardMode,
      layers: baseLayers.map(b => {
        const existing = prev.layers.find(l => l.id === b.id);
        return existing ? { ...b, color: existing.color, thickness: existing.thickness } : b;
      }),
    }));
  };

  const topLayer = draft.layers.find(l => l.id === 'top')!;
  const bottomLayer = draft.layers.find(l => l.id === 'bottom')!;
  const inner1Layer = draft.layers.find(l => l.id === 'inner1')!;
  const inner2Layer = draft.layers.find(l => l.id === 'inner2')!;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-4xl bg-white border-2 border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-slate-900">
        {/* Title */}
        <div className="px-5 py-3 border-b border-slate-300 flex items-center justify-between bg-slate-50">
          <h3 className="text-lg font-extrabold text-[#d97706]">Edit</h3>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-slate-200 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Column 1: Compact PCB Setup */}
          <div className="md:col-span-4 space-y-2 md:border-r md:border-slate-300 md:pr-3">
            <h4 className="text-sm font-extrabold text-[#16a34a]">PCB Setup</h4>

            <div className="grid grid-cols-2 items-center gap-1.5">
              <label className="text-[11px] font-semibold text-slate-700">Layers:</label>
              <select
                value={draft.layerCount}
                onChange={e => handleLayerCountChange(Number(e.target.value) as 1 | 2 | 4 | 6)}
                className="w-full px-2 py-1 border border-slate-400 rounded text-xs bg-white"
              >
                <option value={1}>1</option>
                <option value={2}>2</option>
                <option value={4}>4</option>
                <option value={6}>6</option>
              </select>
            </div>

            <div className="grid grid-cols-2 items-center gap-1.5">
              <label className="text-[11px] font-semibold text-slate-700">PCB Thickness:</label>
              <select
                value={draft.boardThickness}
                onChange={e => setDraft(prev => ({ ...prev, boardThickness: e.target.value }))}
                className="w-full px-2 py-1 border border-slate-400 rounded text-xs bg-white"
              >
                <option value="0.8mm">0.8mm</option>
                <option value="1.0mm">1.0mm</option>
                <option value="1.2mm">1.2mm</option>
                <option value="1.6mm">1.6mm</option>
                <option value="2.0mm">2.0mm</option>
              </select>
            </div>

            <div className="grid grid-cols-2 items-center gap-1.5">
              <label className="text-[11px] font-semibold text-slate-700">Copper thick:</label>
              <select
                value={draft.copperThickness}
                onChange={e => setDraft(prev => ({ ...prev, copperThickness: e.target.value }))}
                className="w-full px-2 py-1 border border-slate-400 rounded text-xs bg-white"
              >
                <option value="0.018mm">0.018mm (0.5 oz)</option>
                <option value="0.035mm">0.035mm (1 oz)</option>
                <option value="0.070mm">0.070mm (2 oz)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 items-center gap-1.5">
              <label className="text-[11px] font-semibold text-slate-700">PCB color:</label>
              <div className="flex items-center gap-1.5">
                <span
                  className="w-4 h-4 rounded border border-slate-400 shrink-0"
                  style={{ backgroundColor: draft.pcbColor }}
                />
                <select
                  value={draft.pcbColor}
                  onChange={e => setDraft(prev => ({ ...prev, pcbColor: e.target.value }))}
                  className="w-full px-1.5 py-1 border border-slate-400 rounded text-xs bg-white"
                >
                  {PCB_COLORS.map(c => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 items-center gap-1.5">
              <label className="text-[11px] font-semibold text-slate-700">Silk color:</label>
              <div className="flex items-center gap-1.5">
                <span
                  className="w-4 h-4 rounded border border-slate-400 shrink-0"
                  style={{ backgroundColor: draft.silkscreenColor }}
                />
                <select
                  value={draft.silkscreenColor}
                  onChange={e => setDraft(prev => ({ ...prev, silkscreenColor: e.target.value }))}
                  className="w-full px-1.5 py-1 border border-slate-400 rounded text-xs bg-white"
                >
                  {SILK_COLORS.map(c => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 items-center gap-1.5">
              <label className="text-[11px] font-semibold text-slate-700">Silk-text size:</label>
              <select
                value={draft.silkTextSize}
                onChange={e => setDraft(prev => ({ ...prev, silkTextSize: e.target.value }))}
                className="w-full px-2 py-1 border border-slate-400 rounded text-xs bg-white"
              >
                <option value="10px">10px</option>
                <option value="12px">12px</option>
                <option value="14px">14px</option>
                <option value="16px">16px</option>
              </select>
            </div>

            <div className="grid grid-cols-2 items-center gap-1.5">
              <label className="text-[11px] font-semibold text-slate-700">Silk-text font:</label>
              <select
                value={draft.silkTextFont}
                onChange={e => setDraft(prev => ({ ...prev, silkTextFont: e.target.value }))}
                className="w-full px-2 py-1 border border-slate-400 rounded text-xs bg-white"
              >
                <option value="Mogan Gothic">Mogan Gothic</option>
                <option value="Arial">Arial</option>
                <option value="JetBrains Mono">JetBrains Mono</option>
                <option value="Roboto">Roboto</option>
              </select>
            </div>
          </div>

          {/* Column 2: PCB Layers set up */}
          <div className="md:col-span-5 space-y-2.5 md:border-r md:border-slate-300 md:pr-3">
            <h4 className="text-sm font-extrabold text-[#0284c7]">PCB Layers set up</h4>
            <div className="grid grid-cols-12 text-[11px] font-bold text-slate-500">
              <div className="col-span-3" />
              <div className="col-span-5">Color:</div>
              <div className="col-span-4">Thickness:</div>
            </div>

            {[
              { label: 'Top:', layer: topLayer },
              { label: 'Bottom:', layer: bottomLayer },
              { label: 'Second:', layer: inner1Layer },
              { label: 'Third:', layer: inner2Layer },
            ].map((row, idx) => (
              <React.Fragment key={row.layer.id}>
                {idx === 2 && <div className="border-t border-slate-300 my-1" />}
                <div className="grid grid-cols-12 items-center gap-1.5">
                  <div className="col-span-3 text-[11px] font-semibold text-slate-700 text-right">
                    {row.label}
                  </div>
                  <div className="col-span-5 flex items-center gap-1 border border-slate-400 rounded px-1.5 py-1">
                    <span
                      className="w-5 h-3.5 rounded shrink-0"
                      style={{ backgroundColor: row.layer.color }}
                    />
                    <select
                      value={row.layer.color}
                      onChange={e => updateLayerProp(row.layer.id, 'color', e.target.value)}
                      className="w-full text-[11px] bg-white focus:outline-none"
                    >
                      {LAYER_SWATCHES.map(hex => (
                        <option key={hex} value={hex}>
                          {hex}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-4">
                    <select
                      value={row.layer.thickness}
                      onChange={e => updateLayerProp(row.layer.id, 'thickness', e.target.value)}
                      className="w-full px-1.5 py-1 border border-slate-400 rounded text-[11px] bg-white"
                    >
                      <option value="Auto">Auto</option>
                      <option value="0.018mm">0.018mm</option>
                      <option value="0.035mm">0.035mm</option>
                      <option value="0.070mm">0.070mm</option>
                    </select>
                  </div>
                </div>
              </React.Fragment>
            ))}

            <div className="pt-3 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 cursor-pointer">
                <input
                  type="radio"
                  name="pcbBoardMode"
                  checked={draft.boardMode === 'single_layer'}
                  onChange={() => setDraft(prev => ({ ...prev, boardMode: 'single_layer' }))}
                  className="accent-blue-700"
                />
                <span>Single Layer PCB</span>
              </label>

              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 cursor-pointer">
                <input
                  type="radio"
                  name="pcbBoardMode"
                  checked={draft.boardMode === 'flexible'}
                  onChange={() => setDraft(prev => ({ ...prev, boardMode: 'flexible' }))}
                  className="accent-blue-700"
                />
                <span>Flexible PCB</span>
              </label>
            </div>
          </div>

          {/* Column 3: Clearance Set up */}
          <div className="md:col-span-3 space-y-3">
            <h4 className="text-sm font-extrabold text-[#ea580c]">Clearance Set up</h4>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Pad to pad clearance (mm):
              </label>
              <input
                type="number"
                step="0.05"
                min="0.05"
                max="5"
                value={draft.clearanceMm}
                onChange={e =>
                  setDraft(prev => ({
                    ...prev,
                    clearanceMm: Math.max(0.05, Number(e.target.value) || 0.2),
                  }))
                }
                className="w-full px-2.5 py-1 border border-slate-400 rounded font-mono text-xs bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Pad to Trace Clearance (mm):
              </label>
              <input
                type="number"
                step="0.05"
                min="0.05"
                max="5"
                value={draft.padToTraceClearanceMm ?? 0.25}
                onChange={e =>
                  setDraft(prev => ({
                    ...prev,
                    padToTraceClearanceMm: Math.max(0.05, Number(e.target.value) || 0.25),
                  }))
                }
                className="w-full px-2.5 py-1 border border-slate-400 rounded font-mono text-xs bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Zonal Clearance (mm):
              </label>
              <input
                type="number"
                step="0.05"
                min="0.05"
                max="5"
                value={draft.zonalClearanceMm ?? 0.35}
                onChange={e =>
                  setDraft(prev => ({
                    ...prev,
                    zonalClearanceMm: Math.max(0.05, Number(e.target.value) || 0.35),
                  }))
                }
                className="w-full px-2.5 py-1 border border-slate-400 rounded font-mono text-xs bg-white"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-100 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="px-5 py-1.5 rounded-lg bg-[#0e6b87] hover:bg-[#095369] text-xs font-bold text-white cursor-pointer"
          >
            Apply Setup
          </button>
        </div>
      </div>
    </div>
  );
};

interface SpecificationsDialogProps {
  isOpen: boolean;
  setup: PcbSetupConfig;
  onClose: () => void;
  onSave: (nextSetup: PcbSetupConfig) => void;
}

export const SpecificationsDialog: React.FC<SpecificationsDialogProps> = ({
  isOpen,
  setup,
  onClose,
  onSave,
}) => {
  const [boardWidthMm, setBoardWidthMm] = useState(setup.boardWidthMm);
  const [boardHeightMm, setBoardHeightMm] = useState(setup.boardHeightMm);
  const [traceWidthMm, setTraceWidthMm] = useState(setup.traceWidthMm);
  const [clearanceMm, setClearanceMm] = useState(setup.clearanceMm);
  const [viaDrillMm, setViaDrillMm] = useState(setup.viaDrillMm);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md bg-white border-2 border-slate-700 rounded-xl shadow-2xl overflow-hidden text-slate-900">
        <div className="px-4 py-3 bg-slate-800 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold">PCB Specifications &amp; Design Rules</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/20 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Board Width (mm)</label>
            <input
              type="number"
              min={20}
              max={400}
              step={1}
              value={boardWidthMm}
              onChange={e => setBoardWidthMm(Number(e.target.value) || 100)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Board Height (mm)</label>
            <input
              type="number"
              min={20}
              max={400}
              step={1}
              value={boardHeightMm}
              onChange={e => setBoardHeightMm(Number(e.target.value) || 72)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Default Trace Width (mm)</label>
            <input
              type="number"
              min={0.1}
              max={5}
              step={0.05}
              value={traceWidthMm}
              onChange={e => setTraceWidthMm(Number(e.target.value) || 0.35)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Min Clearance (mm)</label>
            <input
              type="number"
              min={0.1}
              max={2}
              step={0.05}
              value={clearanceMm}
              onChange={e => setClearanceMm(Number(e.target.value) || 0.2)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
          <div className="col-span-2">
            <label className="block font-bold text-slate-700 mb-1">Standard Via Drill (mm)</label>
            <input
              type="number"
              min={0.2}
              max={2}
              step={0.05}
              value={viaDrillMm}
              onChange={e => setViaDrillMm(Number(e.target.value) || 0.4)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
        </div>

        <div className="px-4 py-3 bg-slate-100 border-t flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 border border-slate-300 rounded text-xs font-bold bg-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({
                ...setup,
                boardWidthMm,
                boardHeightMm,
                traceWidthMm,
                clearanceMm,
                viaDrillMm,
              });
              onClose();
            }}
            className="px-4 py-1.5 rounded text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
          >
            Save Specs
          </button>
        </div>
      </div>
    </div>
  );
};

interface TutorialsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TutorialsDialog: React.FC<TutorialsDialogProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-xl bg-white border-2 border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-slate-900">
        <div className="px-5 py-3 bg-gradient-to-r from-[#0e6b87] to-[#117a49] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4" />
            <h3 className="text-sm font-bold">CompShare PCB Designer Quick Guide</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/20 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs leading-relaxed text-slate-700">
          <div className="p-3 rounded-lg bg-sky-50">
            <strong className="text-sky-900 block mb-1">Step 1: Schematic Sheet Capture</strong>
            Click the <strong>Library</strong> button in the left sidebar to browse live parts from your CompShare Library. Click any part to place it onto the warm cream schematic sheet. Use the <strong>Trace/Wire</strong> tool, <strong>VCC</strong>, and <strong>GND</strong> pins to connect component terminals.
          </div>
          <div className="p-3 rounded-lg bg-emerald-50">
            <strong className="text-emerald-900 block mb-1">Step 2: PCB Layout &amp; Routing</strong>
            Switch to the <strong>PCB layout</strong> tab. Your placed schematic components appear inside the dark PCB board workspace with rounded 10%-radius copper pads and ratsnest net airwires. Drag or rotate parts (using the rotation box on the left), choose an active layer on the right sidebar, and draw copper traces, vias, and zones.
          </div>
          <div className="p-3 rounded-lg bg-amber-50">
            <strong className="text-amber-900 block mb-1">Step 3: 3D View &amp; Manufacturing Outputs</strong>
            Open <strong>Edit</strong> to configure layer stack, PCB thickness, and solder mask color, preview your assembled board in the <strong>3D View</strong> tab, and export Gerber, BOM, CSV, DXF, STEP, or PDF files from the <strong>Outputs</strong> menu.
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-100 border-t flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-1.5 rounded-lg bg-[#0e6b87] hover:bg-[#095369] text-white text-xs font-bold cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
