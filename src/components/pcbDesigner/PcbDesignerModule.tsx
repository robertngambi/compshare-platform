import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ElectronicComponent, PcbProject } from '../../types';
import {
  auth,
  deletePcbProjectFromCloud,
  formatAuthError,
  getPcbProjectFromCloud,
  savePcbProjectToCloud,
  signInWithGooglePopup,
  subscribeUserPcbProjects,
} from '../../firebase';
import {
  createNewPcbProject,
  deletePcbProjectFromStorage,
  loadSavedPcbProjects,
  mergePcbProjects,
  normalizePcbProject,
  parseCsfoFileText,
  persistPcbProjectListToStorage,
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
}

export const PcbDesignerModule: React.FC<PcbDesignerModuleProps> = ({
  libraryComponents,
  onExitToCompShare,
  onRequestNewComponentInCompShare,
}) => {
  const [recentProjects, setRecentProjects] = useState<PcbProject[]>(() =>
    loadSavedPcbProjects()
  );
  const [cloudProjectIds, setCloudProjectIds] = useState<Set<string>>(() => new Set());
  const [cloudUid, setCloudUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [isCloudVerified, setIsCloudVerified] = useState<boolean>(
    () => Boolean(auth.currentUser?.emailVerified)
  );
  const [isLoadingCloud, setIsLoadingCloud] = useState<boolean>(false);
  const [activeProject, setActiveProject] = useState<PcbProject | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isOpenModalOpen, setIsOpenModalOpen] = useState(false);
  const [isTutorialsOpen, setIsTutorialsOpen] = useState(false);

  const dirtyProjectRef = useRef<PcbProject | null>(null);
  const localSaveTimerRef = useRef<number | null>(null);
  const cloudSaveTimerRef = useRef<number | null>(null);
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const migratedUidsRef = useRef<Set<string>>(new Set());
  const activeProjectIdRef = useRef<string | null>(null);
  const userEditedSinceOpenRef = useRef<boolean>(false);

  useEffect(() => {
    activeProjectIdRef.current = activeProject?.id || null;
  }, [activeProject]);

  const clearDebounceTimers = useCallback(() => {
    if (localSaveTimerRef.current !== null) {
      window.clearTimeout(localSaveTimerRef.current);
      localSaveTimerRef.current = null;
    }
    if (cloudSaveTimerRef.current !== null) {
      window.clearTimeout(cloudSaveTimerRef.current);
      cloudSaveTimerRef.current = null;
    }
  }, []);

  const persistProjectNow = useCallback(
    (proj: PcbProject, preserveUpdatedAt = false) => {
      const stamped: PcbProject = {
        ...proj,
        updatedAt: preserveUpdatedAt && proj.updatedAt ? proj.updatedAt : Date.now(),
      };
      const updatedList = savePcbProjectToStorage(stamped, true);
      setRecentProjects(updatedList);
      if (auth.currentUser?.emailVerified) {
        void savePcbProjectToCloud(stamped)
          .then(res => {
            if (res.saved) {
              setCloudProjectIds(prev => {
                if (prev.has(stamped.id)) return prev;
                const next = new Set(prev);
                next.add(stamped.id);
                return next;
              });
            }
          })
          .catch(() => {
            // error already logged in handleFirestoreError; local backup remains saved
          });
      }
      return stamped;
    },
    []
  );

  const flushDirtyProject = useCallback(() => {
    clearDebounceTimers();
    const dirty = dirtyProjectRef.current;
    if (!dirty) return;
    dirtyProjectRef.current = null;
    persistProjectNow(dirty, true);
  }, [clearDebounceTimers, persistProjectNow]);

  useEffect(() => {
    const unsub = onAuthStateChanged(
      auth,
      fbUser => {
        setCloudUid(fbUser?.uid || null);
        setIsCloudVerified(Boolean(fbUser?.emailVerified));
      },
      err => {
        console.warn('Cloud auth listener error:', formatAuthError(err));
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!cloudUid) {
      setCloudProjectIds(new Set());
      setIsLoadingCloud(false);
      return;
    }

    setIsLoadingCloud(true);
    const unsub = subscribeUserPcbProjects(cloudUid, cloudList => {
      setIsLoadingCloud(false);
      const nextCloudIds = new Set(cloudList.map(p => p.id));
      setCloudProjectIds(nextCloudIds);

      const localList = loadSavedPcbProjects();
      const merged = mergePcbProjects(localList, cloudList, deletedIdsRef.current);
      persistPcbProjectListToStorage(merged);
      setRecentProjects(merged);

      // One-time migration per signed-in session: push existing local-only or newer local projects to Firestore
      if (auth.currentUser?.emailVerified && !migratedUidsRef.current.has(cloudUid)) {
        migratedUidsRef.current.add(cloudUid);
        const cloudById = new Map(cloudList.map(p => [p.id, p]));
        localList.forEach(lp => {
          if (deletedIdsRef.current.has(lp.id)) return;
          const cp = cloudById.get(lp.id);
          if (!cp || (lp.updatedAt || 0) > (cp.updatedAt || 0)) {
            void savePcbProjectToCloud(lp).catch(() => {
              // ignore migration failures; user can save manually when online
            });
          }
        });
      }
    });

    return () => unsub();
  }, [cloudUid]);

  useEffect(() => {
    const handleUnload = () => {
      flushDirtyProject();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushDirtyProject();
      }
    };
    window.addEventListener('beforeunload', handleUnload);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      document.removeEventListener('visibilitychange', handleVisibility);
      flushDirtyProject();
    };
  }, [flushDirtyProject]);

  const handleProjectChange = useCallback(
    (next: PcbProject) => {
      userEditedSinceOpenRef.current = true;
      const stamped: PcbProject = {
        ...next,
        updatedAt: Date.now(),
      };
      setActiveProject(stamped);
      dirtyProjectRef.current = stamped;

      if (localSaveTimerRef.current !== null) {
        window.clearTimeout(localSaveTimerRef.current);
      }
      localSaveTimerRef.current = window.setTimeout(() => {
        localSaveTimerRef.current = null;
        if (dirtyProjectRef.current) {
          const updatedList = savePcbProjectToStorage(dirtyProjectRef.current, true);
          setRecentProjects(updatedList);
        }
      }, 400);

      if (cloudSaveTimerRef.current !== null) {
        window.clearTimeout(cloudSaveTimerRef.current);
      }
      cloudSaveTimerRef.current = window.setTimeout(() => {
        cloudSaveTimerRef.current = null;
        const toSave = dirtyProjectRef.current;
        if (!toSave) return;
        dirtyProjectRef.current = null;
        if (auth.currentUser?.emailVerified) {
          void savePcbProjectToCloud(toSave)
            .then(res => {
              if (res.saved) {
                setCloudProjectIds(prev => {
                  if (prev.has(toSave.id)) return prev;
                  const nextSet = new Set(prev);
                  nextSet.add(toSave.id);
                  return nextSet;
                });
              }
            })
            .catch(() => {
              // local backup already persisted
            });
        }
      }, 2500);
    },
    []
  );

  const handleSelectProject = useCallback(
    (proj: PcbProject) => {
      flushDirtyProject();
      const normalized = normalizePcbProject(proj);
      userEditedSinceOpenRef.current = false;
      setActiveProject(normalized);
      dirtyProjectRef.current = null;

      if (auth.currentUser) {
        const targetId = normalized.id;
        void getPcbProjectFromCloud(targetId)
          .then(cloudProj => {
            if (!cloudProj) return;
            if (activeProjectIdRef.current !== targetId) return;
            if (userEditedSinceOpenRef.current) return;
            if ((cloudProj.updatedAt || 0) >= (normalized.updatedAt || 0)) {
              const normCloud = normalizePcbProject(cloudProj);
              setActiveProject(normCloud);
              const updatedList = savePcbProjectToStorage(normCloud, true);
              setRecentProjects(updatedList);
            }
          })
          .catch(() => {
            // keep local/cached copy open
          });
      }
    },
    [flushDirtyProject]
  );

  const handleConfirmNewProject = (name: string, description: string) => {
    flushDirtyProject();
    const fresh = createNewPcbProject(name, description);
    const saved = persistProjectNow(fresh, true);
    userEditedSinceOpenRef.current = false;
    setActiveProject(saved);
    setIsNewModalOpen(false);
  };

  const handleSaveProject = useCallback(
    (proj: PcbProject) => {
      clearDebounceTimers();
      dirtyProjectRef.current = null;
      const saved = persistProjectNow(proj, false);
      setActiveProject(saved);
    },
    [clearDebounceTimers, persistProjectNow]
  );

  const handleImportCsfoFile = async (file: File) => {
    const text = await file.text();
    const parsed = parseCsfoFileText(text);
    if (!parsed) return;
    flushDirtyProject();
    const saved = persistProjectNow(parsed, false);
    userEditedSinceOpenRef.current = false;
    setActiveProject(saved);
    setIsOpenModalOpen(false);
  };

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      deletedIdsRef.current.add(projectId);
      if (dirtyProjectRef.current?.id === projectId) {
        dirtyProjectRef.current = null;
        clearDebounceTimers();
      }
      const remaining = deletePcbProjectFromStorage(projectId);
      setRecentProjects(remaining);
      setCloudProjectIds(prev => {
        if (!prev.has(projectId)) return prev;
        const next = new Set(prev);
        next.delete(projectId);
        return next;
      });
      if (activeProjectIdRef.current === projectId) {
        setActiveProject(null);
      }
      if (auth.currentUser?.emailVerified) {
        void deletePcbProjectFromCloud(projectId).catch(() => {
          // already removed locally
        });
      }
    },
    [clearDebounceTimers]
  );

  const handleBackToLauncher = useCallback(() => {
    flushDirtyProject();
    setActiveProject(null);
  }, [flushDirtyProject]);

  const handleExit = useCallback(() => {
    flushDirtyProject();
    onExitToCompShare();
  }, [flushDirtyProject, onExitToCompShare]);

  const handleSignInToCloud = useCallback(() => {
    void signInWithGooglePopup().catch(err => {
      console.warn('Cloud sign-in unavailable:', formatAuthError(err));
    });
  }, []);

  return (
    <div className="min-h-screen w-full flex flex-col">
      {!activeProject ? (
        <PcbLauncherView
          recentProjects={recentProjects}
          cloudProjectIds={cloudProjectIds}
          isCloudSignedIn={Boolean(cloudUid && isCloudVerified)}
          isLoadingCloud={isLoadingCloud}
          libraryCount={libraryComponents.length}
          onNewProject={() => setIsNewModalOpen(true)}
          onOpenProjectDialog={() => setIsOpenModalOpen(true)}
          onOpenTutorials={() => setIsTutorialsOpen(true)}
          onSelectRecentProject={handleSelectProject}
          onSignInToCloud={handleSignInToCloud}
          onExitToCompShare={handleExit}
        />
      ) : (
        <PcbDesignerWorkspace
          project={activeProject}
          libraryComponents={libraryComponents}
          onChangeProject={handleProjectChange}
          onSaveProject={handleSaveProject}
          onRequestNewProject={() => setIsNewModalOpen(true)}
          onRequestOpenProject={() => setIsOpenModalOpen(true)}
          onRequestNewComponentInCompShare={onRequestNewComponentInCompShare}
          onBackToLauncher={handleBackToLauncher}
          onExitToCompShare={handleExit}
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
        cloudProjectIds={cloudProjectIds}
        isCloudSignedIn={Boolean(cloudUid && isCloudVerified)}
        isLoadingCloud={isLoadingCloud}
        onClose={() => setIsOpenModalOpen(false)}
        onSelectProject={handleSelectProject}
        onDeleteProject={handleDeleteProject}
        onSignInToCloud={handleSignInToCloud}
        onImportCsfoFile={handleImportCsfoFile}
      />

      <TutorialsDialog
        isOpen={isTutorialsOpen}
        onClose={() => setIsTutorialsOpen(false)}
      />
    </div>
  );
};
