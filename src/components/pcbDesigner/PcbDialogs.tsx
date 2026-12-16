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

interface NamePromptPopupProps {
  isOpen: boolean;
  title: string;
  label: string;
  placeholder: string;
  initialValue?: string;
  subtitle?: string;
  onCancel: () => void;
  onConfirm: (name: string) => void;
}

const NamePromptPopup: React.FC<NamePromptPopupProps> = ({
  isOpen,
  title,
  label,
  placeholder,
  initialValue = '',
  subtitle,
  onCancel,
  onConfirm,
}) => {
  const [value, setValue] = useState(initialValue);

  React.useEffect(() => {
    if (isOpen) setValue(initialValue);
  }, [isOpen, initialValue]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    onConfirm(trimmed);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm bg-white border-2 border-slate-700 rounded-xl shadow-2xl overflow-hidden text-slate-900"
      >
        <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-300 flex items-center justify-between">
          <h4 className="text-sm font-extrabold text-slate-800">{title}</h4>
          <button type="button" onClick={onCancel} className="p-1 rounded hover:bg-slate-200 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-2.5">
          {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">{label}</label>
            <input
              type="text"
              value={value}
              onChange={e => setValue(e.target.value)}
              placeholder={placeholder}
              autoFocus
              required
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>
        <div className="px-4 py-2.5 bg-slate-100 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-[#0e6b87] hover:bg-[#095369] text-xs font-bold text-white cursor-pointer"
          >
            Ok
          </button>
        </div>
      </form>
    </div>
  );
};

export interface SchematicEditDraft {
  name: string;
  description: string;
  version: string;
  company: string;
  pageSize: 'A4' | 'A3' | 'A2' | 'A1';
}

interface EditSchematicDialogProps {
  isOpen: boolean;
  project: PcbProject;
  onClose: () => void;
  onSave: (draft: SchematicEditDraft) => void;
  onCreateNewPage: (pageName: string, currentDraft: SchematicEditDraft) => void;
}

export const EditSchematicDialog: React.FC<EditSchematicDialogProps> = ({
  isOpen,
  project,
  onClose,
  onSave,
  onCreateNewPage,
}) => {
  const activePage =
    (project.schematicPages || []).find(p => p.id === project.activeSchematicPageId) ||
    (project.schematicPages || [])[0];
  const currentPageSize = activePage?.pageSize || project.schematicPageSize || 'A4';

  const [draft, setDraft] = useState<SchematicEditDraft>({
    name: project.name,
    description: project.description || '',
    version: project.version || '1.0',
    company: project.company || 'CompShare Studio',
    pageSize: currentPageSize,
  });
  const [pagesConnected, setPagesConnected] = useState(false);
  const [isNewPagePromptOpen, setIsNewPagePromptOpen] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      const p =
        (project.schematicPages || []).find(pg => pg.id === project.activeSchematicPageId) ||
        (project.schematicPages || [])[0];
      setDraft({
        name: project.name,
        description: project.description || '',
        version: project.version || '1.0',
        company: project.company || 'CompShare Studio',
        pageSize: p?.pageSize || project.schematicPageSize || 'A4',
      });
      setPagesConnected(false);
      setIsNewPagePromptOpen(false);
    }
  }, [isOpen, project]);

  if (!isOpen) return null;

  const pageCount = project.schematicPages?.length || 1;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-5xl bg-white border-2 border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-slate-900">
          <div className="px-6 py-3.5 border-b border-slate-300 flex items-center justify-between bg-slate-50">
            <h3 className="text-lg font-extrabold text-[#d97706]">Edit</h3>
            <button type="button" onClick={onClose} className="p-1 rounded hover:bg-slate-200 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Column 1: Edit Project Details */}
            <div className="md:col-span-5 space-y-3 md:border-r md:border-slate-300 md:pr-5">
              <h4 className="text-sm font-extrabold text-[#16a34a]">Edit Project Details</h4>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Project name:
                </label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={e => setDraft(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="Project 1"
                  className="w-full px-2.5 py-1.5 border border-slate-400 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Details:
                </label>
                <textarea
                  rows={3}
                  value={draft.description}
                  onChange={e => setDraft(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Project summary or schematic notes..."
                  className="w-full px-2.5 py-1.5 border border-slate-400 rounded text-xs bg-white resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Version:
                  </label>
                  <input
                    type="text"
                    value={draft.version}
                    onChange={e => setDraft(prev => ({ ...prev, version: e.target.value }))}
                    placeholder="1.0"
                    className="w-full px-2.5 py-1.5 border border-slate-400 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Company:
                  </label>
                  <input
                    type="text"
                    value={draft.company}
                    onChange={e => setDraft(prev => ({ ...prev, company: e.target.value }))}
                    placeholder="Company name"
                    className="w-full px-2.5 py-1.5 border border-slate-400 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>

            {/* Column 2: Change Schematic Page */}
            <div className="md:col-span-4 space-y-3 md:border-r md:border-slate-300 md:pr-5">
              <h4 className="text-sm font-extrabold text-[#0284c7]">Change Schematic Page</h4>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Sheet Size (A4 – A1):
                </label>
                <select
                  value={draft.pageSize}
                  onChange={e =>
                    setDraft(prev => ({
                      ...prev,
                      pageSize: e.target.value as SchematicEditDraft['pageSize'],
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-400 rounded text-xs bg-white font-semibold"
                >
                  <option value="A4">A4 (297 × 210 mm)</option>
                  <option value="A3">A3 (420 × 297 mm)</option>
                  <option value="A2">A2 (594 × 420 mm)</option>
                  <option value="A1">A1 (841 × 594 mm)</option>
                </select>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1 text-[11px] text-slate-600">
                <div>
                  <span className="font-bold text-slate-800">Active Sheet:</span>{' '}
                  {activePage?.name || 'Page 1'}
                </div>
                <div>
                  <span className="font-bold text-slate-800">Total Pages:</span> {pageCount}
                </div>
                <p className="text-[10px] text-slate-500 pt-1">
                  Project name, version, and company appear automatically in the bottom-right schematic title block.
                </p>
              </div>
            </div>

            {/* Column 3: Multi-Page Linking */}
            <div className="md:col-span-3 space-y-3">
              <h4 className="text-sm font-extrabold text-[#ea580c]">Schematic Pages</h4>

              <button
                type="button"
                onClick={() => setPagesConnected(true)}
                className={`w-full px-3 py-2 rounded-lg border text-xs font-bold transition cursor-pointer ${
                  pagesConnected
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                    : 'bg-white border-slate-400 hover:bg-slate-50 text-slate-800'
                }`}
              >
                Connect Other pages
              </button>

              <button
                type="button"
                disabled={!pagesConnected}
                onClick={() => setIsNewPagePromptOpen(true)}
                className={`w-full px-3 py-2 rounded-lg text-xs font-bold transition ${
                  pagesConnected
                    ? 'bg-[#0e6b87] hover:bg-[#095369] text-white cursor-pointer shadow-sm'
                    : 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed'
                }`}
              >
                Open new page
              </button>

              <p className="text-[10px] text-slate-500 leading-relaxed">
                Click <strong>Connect Other pages</strong> first to enable opening a new linked schematic page under <strong>{draft.name || project.name}</strong>.
              </p>
            </div>
          </div>

          <div className="px-6 py-3.5 bg-slate-100 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave({
                  ...draft,
                  name: draft.name.trim() || project.name,
                  version: draft.version.trim() || '1.0',
                  company: draft.company.trim(),
                });
                onClose();
              }}
              className="px-5 py-1.5 rounded-lg bg-[#0e6b87] hover:bg-[#095369] text-xs font-bold text-white cursor-pointer"
            >
              Apply Setup
            </button>
          </div>
        </div>
      </div>

      <NamePromptPopup
        isOpen={isNewPagePromptOpen}
        title="Open New Schematic Page"
        subtitle={`Under project "${draft.name || project.name}"`}
        label="New page name"
        placeholder={`e.g. Page ${pageCount + 1} - Power Stage`}
        initialValue={`Page ${pageCount + 1}`}
        onCancel={() => setIsNewPagePromptOpen(false)}
        onConfirm={pageName => {
          setIsNewPagePromptOpen(false);
          onCreateNewPage(pageName, {
            ...draft,
            name: draft.name.trim() || project.name,
            version: draft.version.trim() || '1.0',
            company: draft.company.trim(),
          });
          onClose();
        }}
      />
    </>
  );
};

interface EditSetupDialogProps {
  isOpen: boolean;
  setup: PcbSetupConfig;
  projectName?: string;
  boardCount?: number;
  onClose: () => void;
  onSave: (nextSetup: PcbSetupConfig) => void;
  onCreateNewPcb?: (boardName: string, currentSetup: PcbSetupConfig) => void;
}

const PCB_COLORS = [
  { label: 'Classic Green (Default)', value: '#1e5226' },
  { label: 'Dark Green', value: '#0f3d1f' },
  { label: 'Blue', value: '#1d4ed8' },
  { label: 'Yellow', value: '#eab308' },
  { label: 'Red', value: '#b91c1c' },
  { label: 'Brown', value: '#78350f' },
  { label: 'Black', value: '#181c22' },
  { label: 'White', value: '#e2e8f0' },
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
  projectName,
  boardCount = 1,
  onClose,
  onSave,
  onCreateNewPcb,
}) => {
  const [draft, setDraft] = useState<PcbSetupConfig>(setup);
  const [isNewPcbPromptOpen, setIsNewPcbPromptOpen] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setDraft({
        ...setup,
        includeReferences: setup.includeReferences !== false,
        includePartValues: setup.includePartValues !== false,
        clearanceMm: setup.clearanceMm ?? 0.2,
        padToTraceClearanceMm: setup.padToTraceClearanceMm ?? 0.25,
        zonalClearanceMm: setup.zonalClearanceMm ?? 0.35,
        maskClearanceMm: setup.maskClearanceMm ?? 0.1,
      });
      setIsNewPcbPromptOpen(false);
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
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-5xl bg-white border-2 border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-slate-900">
          {/* Title */}
          <div className="px-6 py-3.5 border-b border-slate-300 flex items-center justify-between bg-slate-50">
            <h3 className="text-lg font-extrabold text-[#d97706]">Edit</h3>
            <button type="button" onClick={onClose} className="p-1 rounded hover:bg-slate-200 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Column 1: Compact PCB Setup */}
            <div className="md:col-span-4 space-y-2.5 md:border-r md:border-slate-300 md:pr-4">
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
                <div>
                  <input
                    type="text"
                    list="pcb-board-thickness-presets"
                    value={draft.boardThickness}
                    onChange={e => setDraft(prev => ({ ...prev, boardThickness: e.target.value }))}
                    placeholder="e.g. 1.6mm"
                    className="w-full px-2 py-1 border border-slate-400 rounded text-xs bg-white focus:outline-none focus:border-blue-600"
                  />
                  <datalist id="pcb-board-thickness-presets">
                    <option value="0.6mm" />
                    <option value="0.8mm" />
                    <option value="1.0mm" />
                    <option value="1.2mm" />
                    <option value="1.6mm" />
                    <option value="2.0mm" />
                    <option value="2.4mm" />
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 items-center gap-1.5">
                <label className="text-[11px] font-semibold text-slate-700">Copper thick:</label>
                <div>
                  <input
                    type="text"
                    list="pcb-copper-thickness-presets"
                    value={draft.copperThickness}
                    onChange={e => setDraft(prev => ({ ...prev, copperThickness: e.target.value }))}
                    placeholder="e.g. 0.035mm"
                    className="w-full px-2 py-1 border border-slate-400 rounded text-xs bg-white focus:outline-none focus:border-blue-600"
                  />
                  <datalist id="pcb-copper-thickness-presets">
                    <option value="0.018mm" />
                    <option value="0.035mm" />
                    <option value="0.070mm" />
                    <option value="0.105mm" />
                  </datalist>
                </div>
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
                <div>
                  <input
                    type="text"
                    list="pcb-silk-size-presets"
                    value={draft.silkTextSize}
                    onChange={e => setDraft(prev => ({ ...prev, silkTextSize: e.target.value }))}
                    placeholder="e.g. 12px or 1.4mm"
                    className="w-full px-2 py-1 border border-slate-400 rounded text-xs bg-white focus:outline-none focus:border-blue-600"
                  />
                  <datalist id="pcb-silk-size-presets">
                    <option value="8px" />
                    <option value="10px" />
                    <option value="12px" />
                    <option value="14px" />
                    <option value="16px" />
                    <option value="18px" />
                    <option value="20px" />
                    <option value="24px" />
                  </datalist>
                </div>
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
                  <option value="Courier New">Courier New</option>
                  <option value="Georgia">Georgia</option>
                  <option value="Verdana">Verdana</option>
                  <option value="Consolas">Consolas</option>
                </select>
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-1.5">
                <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.includeReferences !== false}
                    onChange={e =>
                      setDraft(prev => ({ ...prev, includeReferences: e.target.checked }))
                    }
                    className="accent-emerald-700 rounded"
                  />
                  <span>Include preferences</span>
                </label>
                <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.includePartValues !== false}
                    onChange={e =>
                      setDraft(prev => ({ ...prev, includePartValues: e.target.checked }))
                    }
                    className="accent-emerald-700 rounded"
                  />
                  <span>Include part values</span>
                </label>
              </div>
            </div>

            {/* Column 2: PCB Layers set up */}
            <div className="md:col-span-5 space-y-2.5 md:border-r md:border-slate-300 md:pr-4">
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
            <div className="md:col-span-3 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-2.5">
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

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Mask clearance (mm):
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.02"
                    max="2"
                    value={draft.maskClearanceMm ?? 0.1}
                    onChange={e =>
                      setDraft(prev => ({
                        ...prev,
                        maskClearanceMm: Math.max(0.02, Number(e.target.value) || 0.1),
                      }))
                    }
                    className="w-full px-2.5 py-1 border border-slate-400 rounded font-mono text-xs bg-white"
                  />
                </div>
              </div>

              {onCreateNewPcb && (
                <div className="pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setIsNewPcbPromptOpen(true)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#117a49] hover:bg-[#0e633b] text-white text-xs font-bold shadow-xs cursor-pointer transition"
                  >
                    Create new PCB
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="px-6 py-3.5 bg-slate-100 border-t border-slate-200 flex items-center justify-end gap-2">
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

      {onCreateNewPcb && (
        <NamePromptPopup
          isOpen={isNewPcbPromptOpen}
          title="Create New PCB Board"
          subtitle={projectName ? `Under project "${projectName}"` : undefined}
          label="New PCB board name"
          placeholder={`e.g. PCB ${boardCount + 1}`}
          initialValue={`PCB ${boardCount + 1}`}
          onCancel={() => setIsNewPcbPromptOpen(false)}
          onConfirm={boardName => {
            setIsNewPcbPromptOpen(false);
            onCreateNewPcb(boardName, draft);
            onClose();
          }}
        />
      )}
    </>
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
