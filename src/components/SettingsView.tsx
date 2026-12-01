import React from 'react';
import { Settings as SettingsIcon, Palette, HardDrive, ShieldCheck, Download, RefreshCw, Check } from 'lucide-react';
import { CADSoftware, ThemeBottomColor } from '../types';
import { CAD_SOFTWARE_LIST } from '../utils/converterEngine';

interface SettingsViewProps {
  defaultCad: CADSoftware;
  onChangeDefaultCad: (cad: CADSoftware) => void;
  checkComponents: boolean;
  onToggleCheckComponents: () => void;
  currentTheme: ThemeBottomColor;
  onChangeTheme: (theme: ThemeBottomColor) => void;
  isOnline: boolean;
  onToggleOnline: () => void;
  onExportBackup: () => void;
  onResetStorage: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  defaultCad,
  onChangeDefaultCad,
  checkComponents,
  onToggleCheckComponents,
  currentTheme,
  onChangeTheme,
  isOnline,
  onToggleOnline,
  onExportBackup,
  onResetStorage,
}) => {
  const themes: { id: ThemeBottomColor; name: string; bgClass: string; desc: string }[] = [
    { id: 'blue', name: 'Light Blue', bgClass: 'bg-sky-400', desc: 'Classic CAD Cyan / Sky gradient' },
    { id: 'black', name: 'Light Black', bgClass: 'bg-zinc-700', desc: 'Dark Slate monochrome studio' },
    { id: 'orange', name: 'Orange', bgClass: 'bg-amber-500', desc: 'Warm amber engineering palette' },
    { id: 'green', name: 'Green', bgClass: 'bg-emerald-600', desc: 'FR4 PCB green substrate theme' },
    { id: 'brown', name: 'Brown', bgClass: 'bg-amber-800', desc: 'Vintage bakelite & copper tone' },
  ];

  return (
    <div className="flex-1 p-6 overflow-y-auto space-y-6">
      <div className="flex items-center gap-2 border-b border-gray-300 pb-3">
        <SettingsIcon className="w-5 h-5 text-gray-700" />
        <h2 className="text-base font-bold text-gray-900">Platform Settings</h2>
      </div>

      <div className="space-y-4 max-w-xl">
        {/* Bottom Theme & Background Styling (Transferred from sidebar) */}
        <div className="bg-white/80 p-4 rounded-xl border border-gray-300 shadow-xs space-y-3">
          <div>
            <h4 className="text-sm font-bold text-gray-800 flex items-center gap-1.5">
              <Palette className="w-4 h-4 text-sky-600" />
              Bottom Theme & Background Gradient
            </h4>
            <p className="text-xs text-gray-500 mt-0.5">
              Select your preferred bottom background gradient color for the entire platform:
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1">
            {themes.map(t => {
              const isSelected = currentTheme === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => onChangeTheme(t.id)}
                  title={t.desc}
                  className={`p-3 rounded-xl border text-center transition flex flex-col items-center gap-2 cursor-pointer relative ${
                    isSelected
                      ? 'border-gray-900 bg-white shadow-md ring-2 ring-blue-500 scale-[1.02]'
                      : 'border-gray-200 bg-gray-50/80 hover:bg-white hover:border-gray-300'
                  }`}
                >
                  <div className="relative">
                    <span className={`w-8 h-8 rounded-full border-2 border-white shadow-xs block ${t.bgClass}`} />
                    {isSelected && (
                      <span className="absolute -top-1 -right-1 bg-blue-600 text-white rounded-full p-0.5 shadow-xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-bold text-gray-800 leading-tight">{t.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Default CAD Target */}
        <div className="bg-white/80 p-4 rounded-xl border border-gray-300 shadow-xs space-y-2">
          <label className="block text-xs font-bold text-gray-800 uppercase tracking-wide">
            Default Target CAD Software:
          </label>
          <select
            value={defaultCad}
            onChange={e => onChangeDefaultCad(e.target.value as CADSoftware)}
            className="w-full px-3 py-2 bg-white border border-gray-300 rounded text-sm text-gray-800 font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
          >
            {CAD_SOFTWARE_LIST.map(cad => (
              <option key={cad} value={cad}>
                {cad}
              </option>
            ))}
          </select>
          <p className="text-xs text-gray-500">
            Pre-selected format in the 'Convert to:' box when opening the converter.
          </p>
        </div>

        {/* Verification Check */}
        <div className="bg-white/80 p-4 rounded-xl border border-gray-300 shadow-xs flex items-center justify-between">
          <div>
            <h4 className="text-sm font-bold text-gray-800 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              Automated Electrical Rules Check (ERC)
            </h4>
            <p className="text-xs text-gray-500 mt-0.5">
              Validate pin directions, power nets, and footprint dimensions during conversion.
            </p>
          </div>
          <input
            type="checkbox"
            checked={checkComponents}
            onChange={onToggleCheckComponents}
            className="w-5 h-5 rounded text-blue-600 cursor-pointer"
          />
        </div>

        {/* Cloud Sync & Offline Mode */}
        <div className="bg-white/80 p-4 rounded-xl border border-gray-300 shadow-xs flex items-center justify-between">
          <div>
            <h4 className="text-sm font-bold text-gray-800 flex items-center gap-1.5">
              <RefreshCw className="w-4 h-4 text-emerald-600" />
              Network & Offline Mode
            </h4>
            <p className="text-xs text-gray-500 mt-0.5">
              {isOnline
                ? 'Cloud synchronization active. All changes synced across devices.'
                : 'Offline mode active. All conversions running completely in browser memory.'}
            </p>
          </div>
          <button
            onClick={onToggleOnline}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
              isOnline
                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                : 'bg-amber-100 text-amber-800 border border-amber-300'
            }`}
          >
            {isOnline ? 'Online (Synced)' : 'Offline (Local)'}
          </button>
        </div>

        {/* Local Storage & Backup */}
        <div className="bg-white/80 p-4 rounded-xl border border-gray-300 shadow-xs space-y-3">
          <h4 className="text-sm font-bold text-gray-800 flex items-center gap-1.5">
            <HardDrive className="w-4 h-4 text-purple-600" />
            Data Storage & Backup
          </h4>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={onExportBackup}
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 border border-gray-400 rounded-lg text-xs font-semibold text-gray-800 flex items-center gap-1.5 transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Component Library JSON
            </button>
            <button
              onClick={onResetStorage}
              className="px-4 py-2 bg-red-50 hover:bg-red-100 border border-red-300 rounded-lg text-xs font-semibold text-red-700 transition cursor-pointer"
            >
              Reset to Factory Defaults
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
