import React, { useState } from 'react';
import { ElectronicComponent, PcbProject } from '../../types';
import {
  createNewPcbProject,
  loadSavedPcbProjects,
  parseCsfoFileText,
  savePcbProjectToStorage,
} from '../../utils/pcbProjectStorage';
import { PcbLauncherView } from './PcbLauncherView';
import { PcbDesignerWorkspace } from './PcbDesignerWorkspace';
import {
  NewProjectDialog,
  OpenProjectDialog,
  TutorialsDialog,
} from './PcbDialogs';

interface PcbDesignerModuleProps {
  libraryComponents: ElectronicComponent[];
  onExitToCompShare: () => void;
  onRequestNewComponentInCompShare: () => void;
  onCreateCustomComponent?: (comp: ElectronicComponent) => void;
}

export const PcbDesignerModule: React.FC<PcbDesignerModuleProps> = ({
  libraryComponents,
  onExitToCompShare,
  onRequestNewComponentInCompShare,
  onCreateCustomComponent,
}) => {
  const [recentProjects, setRecentProjects] = useState<PcbProject[]>(() =>
    loadSavedPcbProjects()
  );
  const [activeProject, setActiveProject] = useState<PcbProject | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isOpenModalOpen, setIsOpenModalOpen] = useState(false);
  const [isTutorialsOpen, setIsTutorialsOpen] = useState(false);

  const handleConfirmNewProject = (name: string, description: string) => {
    const fresh = createNewPcbProject(name, description);
    const updatedList = savePcbProjectToStorage(fresh);
    setRecentProjects(updatedList);
    setActiveProject(fresh);
    setIsNewModalOpen(false);
  };

  const handleSaveProject = (proj: PcbProject) => {
    const updatedList = savePcbProjectToStorage(proj);
    setRecentProjects(updatedList);
  };

  const handleImportCsfoFile = async (file: File) => {
    const text = await file.text();
    const parsed = parseCsfoFileText(text);
    if (!parsed) return;
    const updatedList = savePcbProjectToStorage(parsed);
    setRecentProjects(updatedList);
    setActiveProject(parsed);
    setIsOpenModalOpen(false);
  };

  return (
    <div className="min-h-screen w-full flex flex-col">
      {!activeProject ? (
        <PcbLauncherView
          recentProjects={recentProjects}
          libraryCount={libraryComponents.length}
          onNewProject={() => setIsNewModalOpen(true)}
          onOpenProjectDialog={() => setIsOpenModalOpen(true)}
          onOpenTutorials={() => setIsTutorialsOpen(true)}
          onSelectRecentProject={proj => setActiveProject(proj)}
          onExitToCompShare={onExitToCompShare}
        />
      ) : (
        <PcbDesignerWorkspace
          project={activeProject}
          libraryComponents={libraryComponents}
          onChangeProject={setActiveProject}
          onSaveProject={handleSaveProject}
          onRequestNewProject={() => setIsNewModalOpen(true)}
          onRequestOpenProject={() => setIsOpenModalOpen(true)}
          onRequestNewComponentInCompShare={onRequestNewComponentInCompShare}
          onCreateCustomComponent={onCreateCustomComponent}
          onBackToLauncher={() => setActiveProject(null)}
          onExitToCompShare={onExitToCompShare}
        />
      )}

      <NewProjectDialog
        isOpen={isNewModalOpen}
        onCancel={() => setIsNewModalOpen(false)}
        onConfirm={handleConfirmNewProject}
      />

      <OpenProjectDialog
        isOpen={isOpenModalOpen}
        savedProjects={recentProjects}
        onClose={() => setIsOpenModalOpen(false)}
        onSelectProject={proj => setActiveProject(proj)}
        onImportCsfoFile={handleImportCsfoFile}
      />

      <TutorialsDialog
        isOpen={isTutorialsOpen}
        onClose={() => setIsTutorialsOpen(false)}
      />
    </div>
  );
};
