import React from 'react';
import {
  FolderOpen,
  BookOpen,
  FilePlus2,
  Clock,
  ArrowLeft,
  Cpu,
  Layers,
  Box,
  Cloud,
} from 'lucide-react';
import { PcbProject } from '../../types';

interface PcbLauncherViewProps {
  recentProjects: PcbProject[];
  cloudProjectIds?: Set<string>;
  isCloudSignedIn?: boolean;
  isLoadingCloud?: boolean;
  libraryCount: number;
  onNewProject: () => void;
  onOpenProjectDialog: () => void;
  onOpenTutorials: () => void;
  onSelectRecentProject: (project: PcbProject) => void;
  onSignInToCloud?: () => void;
  onExitToCompShare: () => void;
}

export const PcbLauncherView: React.FC<PcbLauncherViewProps> = ({
  recentProjects,
  cloudProjectIds,
  isCloudSignedIn = false,
  isLoadingCloud = false,
  libraryCount,
  onNewProject,
  onOpenProjectDialog,
  onOpenTutorials,
  onSelectRecentProject,
  onSignInToCloud,
  onExitToCompShare,
}) => {
  const topFiveRecents = recentProjects.slice(0, 5);

  return (
    <div className="min-h-screen w-full flex flex-col bg-gradient-to-br from-[#0b4f8c] via-[#0e6b87] to-[#117a49] text-white select-none overflow-y-auto">
      {/* Top Bar */}
      <header className="w-full px-5 sm:px-8 py-4 flex items-center justify-between border-b border-white/15 bg-black/15 backdrop-blur-xs">
        <div className="flex items-center gap-3">
          <div className="bg-white rounded-xl px-3 py-1.5 shadow-md">
            <img
              src="/assets/aistudio/CSPCB_1_dc9f2750.png"
              alt="CompShare PCB"
              className="h-9 sm:h-11 object-contain"
            />
          </div>
          <div className="hidden sm:block">
            <div className="text-sm font-bold tracking-wide text-white">
              CompShare PCB Designer
            </div>
            <div className="text-xs text-emerald-100/90">
              Connected Live to CompShare Component Libraries ({libraryCount} Parts)
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onExitToCompShare}
          className="px-4 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold text-white flex items-center gap-2 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to CompShare</span>
        </button>
      </header>

      {/* Main Blue & Green Launcher Body */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-8 py-8 flex flex-col justify-between gap-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left Hero / Introductory Context */}
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-emerald-400/20 border border-emerald-300/40 text-emerald-100 text-xs font-bold">
              <span>Full-Time Schematic, PCB Layout &amp; 3D Board Engineering Suite</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight tracking-tight text-white">
              Design Complete PCBs Directly from Your CompShare Component Library
            </h1>

            <p className="text-sm sm:text-base text-blue-50/90 leading-relaxed max-w-2xl">
              Welcome to <strong>CompShare PCB Designer</strong>. Every component you import, create, or extract from datasheets inside CompShare appears automatically in your live PCB parts library. Start on a structured schematic sheet, route multi-layer copper traces in dark PCB layout view, and inspect the assembled board in real-time 3D.
            </p>

            {/* Primary Launcher Buttons */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onNewProject}
                className="px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 font-extrabold text-sm shadow-lg flex items-center gap-2 transition cursor-pointer"
              >
                <FilePlus2 className="w-5 h-5" />
                <span>New project</span>
              </button>

              <button
                type="button"
                onClick={onOpenProjectDialog}
                className="px-6 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 active:bg-sky-600 text-slate-950 font-extrabold text-sm shadow-lg flex items-center gap-2 transition cursor-pointer"
              >
                <FolderOpen className="w-5 h-5" />
                <span>Open projects</span>
              </button>

              <button
                type="button"
                onClick={onOpenTutorials}
                className="px-5 py-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white font-bold text-sm shadow-md flex items-center gap-2 transition cursor-pointer"
              >
                <BookOpen className="w-5 h-5" />
                <span>Tutorials</span>
              </button>
            </div>
          </div>

          {/* Right Workflow Cards */}
          <div className="lg:col-span-5 grid grid-cols-1 gap-3">
            <div className="p-4 rounded-2xl bg-white/10 border border-white/20 backdrop-blur-xs flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-sky-400/25 text-sky-100 shrink-0">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">1. Schematic Capture</h3>
                <p className="text-xs text-blue-100/90 mt-0.5">
                  Place CompShare library symbols, VCC/GND rails, wires, and designators on a standard drafting title-block sheet.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white/10 border border-white/20 backdrop-blur-xs flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-400/25 text-emerald-100 shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">2. Dark Multi-Layer PCB Layout</h3>
                <p className="text-xs text-blue-100/90 mt-0.5">
                  Arrange rounded-pad footprints, follow schematic ratsnest airwires, route Top/Bottom/Inner copper tracks, vias, and zones.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white/10 border border-white/20 backdrop-blur-xs flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-teal-300/25 text-teal-100 shrink-0">
                <Box className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">3. 3D Board Preview &amp; Fabrication Outputs</h3>
                <p className="text-xs text-blue-100/90 mt-0.5">
                  Verify PCB thickness, solder mask color, traces, and mounted ICs in 3D, then export Gerber, BOM, CSV, DXF, STEP, or PDF.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Recent Projects (List of up to 5) */}
        <section className="rounded-2xl bg-slate-950/35 border border-white/20 p-4 sm:p-5 backdrop-blur-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-emerald-300" />
              <h2 className="text-sm font-bold tracking-wide text-white uppercase">
                Recent Projects (Last 5)
              </h2>
            </div>
            <div className="flex items-center gap-2.5 text-xs">
              {isCloudSignedIn ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-200/90">
                  <Cloud className="w-3.5 h-3.5" />
                  <span>
                    {isLoadingCloud
                      ? 'Loading from Firebase...'
                      : `${topFiveRecents.length} / 5 synced to Firebase`}
                  </span>
                </span>
              ) : (
                <>
                  <span className="text-amber-100/90">
                    {topFiveRecents.length} / 5 stored locally
                  </span>
                  {onSignInToCloud && (
                    <button
                      type="button"
                      onClick={onSignInToCloud}
                      className="px-2.5 py-1 rounded-md bg-white/15 hover:bg-white/25 border border-white/25 text-[11px] font-bold text-white cursor-pointer transition"
                    >
                      Sign in for cloud save
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {topFiveRecents.length === 0 ? (
            <div className="py-6 text-center text-xs sm:text-sm text-blue-100/80 border border-dashed border-white/20 rounded-xl">
              {isLoadingCloud
                ? 'Loading your saved PCB projects from Firebase...'
                : (
                  <>
                    No recent PCB projects yet. Click <strong>New project</strong> above to create your first <code className="px-1.5 py-0.5 bg-black/25 rounded">.csfo</code> board design.
                  </>
                )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {topFiveRecents.map(proj => {
                const isCloudSaved = Boolean(cloudProjectIds?.has(proj.id));
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => onSelectRecentProject(proj)}
                    className="text-left p-3.5 rounded-xl bg-white/10 hover:bg-emerald-500/25 border border-white/20 hover:border-emerald-300 transition flex flex-col justify-between gap-2 cursor-pointer group"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="text-xs font-extrabold text-white group-hover:text-emerald-200 truncate">
                          {proj.name}.csfo
                        </div>
                        {isCloudSaved && (
                          <Cloud
                            className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                            aria-label="Saved in Firebase"
                          />
                        )}
                      </div>
                      <p className="text-[11px] text-blue-100/80 line-clamp-2 mt-1">
                        {proj.description || 'PCB layout project'}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-emerald-200/90 pt-2 border-t border-white/10">
                      <span>{proj.components.length} parts</span>
                      <span>{new Date(proj.updatedAt).toLocaleDateString()}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
