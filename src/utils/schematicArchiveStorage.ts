import type { CADSoftware, ElectronicComponent } from '../types';

export interface SavedSchematicCircuit {
  id: string;
  componentId: string;
  componentName: string;
  packageType: string;
  topologyId: string;
  topologyTitle: string;
  description: string;
  targetCad: CADSoftware;
  netlistText: string;
  createdAt: number;
  updatedAt: number;
  componentSnapshot: Pick<ElectronicComponent, 'id' | 'name' | 'packageType' | 'category' | 'manufacturer' | 'pins' | 'pads'>;
}

const ARCHIVE_KEY = 'compshare_schematic_archive_v1';

export function loadSchematicArchive(): SavedSchematicCircuit[] {
  try {
    const raw = window.localStorage.getItem(ARCHIVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSchematicArchive(items: SavedSchematicCircuit[]): void {
  try {
    window.localStorage.setItem(ARCHIVE_KEY, JSON.stringify(items.slice(0, 120)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function upsertSchematicArchiveEntry(entry: SavedSchematicCircuit): SavedSchematicCircuit[] {
  const existing = loadSchematicArchive();
  const idx = existing.findIndex(
    item =>
      item.id === entry.id ||
      (item.componentName.toUpperCase() === entry.componentName.toUpperCase() &&
        item.topologyId === entry.topologyId)
  );
  let next: SavedSchematicCircuit[];
  if (idx >= 0) {
    next = [...existing];
    next[idx] = { ...entry, id: existing[idx].id, createdAt: existing[idx].createdAt, updatedAt: Date.now() };
  } else {
    next = [{ ...entry, createdAt: Date.now(), updatedAt: Date.now() }, ...existing];
  }
  saveSchematicArchive(next);
  return next;
}

export function deleteSchematicArchiveEntry(id: string): SavedSchematicCircuit[] {
  const next = loadSchematicArchive().filter(item => item.id !== id);
  saveSchematicArchive(next);
  return next;
}
