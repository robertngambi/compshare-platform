import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  signInWithPopup,
  UserCredential,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDoc,
  getDocFromServer,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { ElectronicComponent, PcbCustomPadPreset, PcbProject, UserProfile } from './types';

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
// Avoid eagerly attaching popupRedirectResolver at startup: Firebase proactively
// opens the hidden cross-origin __/auth/iframe on Safari/mobile/iOS, which throws
// unhandled auth/network-request-failed errors when third-party frames or slow
// connections time out. Attach browserPopupRedirectResolver only on explicit popup sign-in.
export const auth = (() => {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
    });
  } catch {
    return getAuth(app);
  }
})();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code || '';
  const msg = err instanceof Error ? err.message : String(err || '');
  if (code === 'auth/network-request-failed' || msg.includes('auth/network-request-failed')) {
    return 'Unable to reach Firebase authentication servers. Check your internet connection or disable strict tracking/ad blockers for this site, then try again.';
  }
  if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
    return 'Google sign-in window was closed.';
  }
  if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
    return 'Sign-in pop-up was blocked by your browser. Allow pop-ups for this site and try again.';
  }
  if (code === 'auth/cancelled-popup-request' || msg.includes('cancelled-popup-request')) {
    return 'Sign-in request was cancelled. Please try again.';
  }
  return msg.replace(/^Firebase:\s*/i, '') || 'Authentication failed.';
}

export async function signInWithGooglePopup(): Promise<UserCredential> {
  return signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (val === null || typeof val !== 'object') return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function stripUndefinedDeep<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map(item => stripUndefinedDeep(item)) as unknown as T;
  }
  if (isPlainObject(val)) {
    const out: Record<string, unknown> = {};
    Object.entries(val).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    });
    return out as T;
  }
  return val;
}

export function toFirestoreSafeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `comp_${Date.now()}`;
}

export function buildSharedComponentPayload(
  comp: ElectronicComponent,
  ownerUid: string,
  ownerName: string,
  includeCreateFields: boolean
) {
  const safeId = toFirestoreSafeId(comp.id);
  const safeStr = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
  const safeSizeBytes = Number(comp.sizeBytes);
  const safeTs = Number(comp.conversionTimestamp);
  const rawPayload: Record<string, unknown> = {
    name: safeStr(comp.name, 'Unnamed').trim().slice(0, 160) || 'Unnamed',
    folderName: safeStr(comp.folderName, `${comp.name || 'Comp'}_Lib`).slice(0, 180),
    fileName: safeStr(comp.fileName, `${comp.name || 'Comp'}.csf`).slice(0, 180),
    manufacturer: safeStr(comp.manufacturer).slice(0, 120),
    category: safeStr(comp.category).slice(0, 120),
    subCategory: safeStr(comp.subCategory).slice(0, 120),
    formFactor: safeStr(comp.formFactor, 'standard_ic').slice(0, 64),
    mountType: safeStr(comp.mountType, 'SMT').slice(0, 40),
    destinationSoftware: String(comp.destinationSoftware || 'CompShare Format (.csf)').slice(0, 80),
    description: safeStr(comp.description).slice(0, 2000),
    packageType: safeStr(comp.packageType, 'SOIC-8').trim().slice(0, 100) || 'SOIC-8',
    pins: Array.isArray(comp.pins)
      ? comp.pins.filter(p => p && typeof p === 'object').slice(0, 512)
      : [],
    pads: Array.isArray(comp.pads)
      ? comp.pads.filter(p => p && typeof p === 'object').slice(0, 512)
      : [],
    ercVerified: Boolean(comp.ercVerified),
    updatedAt: serverTimestamp(),
  };

  if (includeCreateFields) {
    rawPayload.id = safeId;
    rawPayload.origin = safeStr(comp.origin, 'CompShare Cloud Library').slice(0, 160);
    rawPayload.isCpuOrX64 = Boolean(comp.isCpuOrX64);
    rawPayload.createdBySoftware = Boolean(comp.createdBySoftware);
    rawPayload.sourceSoftware = String(comp.sourceSoftware || 'CompShare Format (.csf)').slice(0, 80);
    rawPayload.size = String(comp.size || '12KB').slice(0, 32);
    rawPayload.sizeBytes = Number.isFinite(safeSizeBytes) && safeSizeBytes >= 0 ? Math.round(safeSizeBytes) : 12000;
    rawPayload.type = comp.type === 'Imported' ? 'Imported' : 'Converted';
    rawPayload.conversionDate = String(
      comp.conversionDate || new Date().toISOString().split('T')[0]
    ).slice(0, 32);
    rawPayload.conversionTimestamp = Number.isFinite(safeTs) && safeTs > 0 ? safeTs : Date.now();
    rawPayload.ownerId = ownerUid;
    rawPayload.ownerName = safeStr(ownerName, 'CompShare Engineer').slice(0, 120);
    rawPayload.visibility = 'public';
    rawPayload.createdAt = serverTimestamp();
    if (Array.isArray(comp.filesIncluded)) {
      rawPayload.filesIncluded = comp.filesIncluded
        .map(f => String(f || '').slice(0, 120))
        .filter(Boolean)
        .slice(0, 24);
    }
  }

  if (typeof comp.applicationNotes === 'string' && comp.applicationNotes) {
    rawPayload.applicationNotes = comp.applicationNotes.slice(0, 2000);
  }
  if (typeof comp.datasheetName === 'string' && comp.datasheetName) {
    rawPayload.datasheetName = comp.datasheetName.slice(0, 180);
  }
  if (typeof comp.datasheetUrl === 'string' && comp.datasheetUrl) {
    rawPayload.datasheetUrl = comp.datasheetUrl.slice(0, 512);
  }
  if (typeof comp.customImage === 'string' && comp.customImage.length <= 15500) {
    rawPayload.customImage = comp.customImage;
  }
  if (comp.packageSpec && typeof comp.packageSpec === 'object') {
    rawPayload.packageSpec = {
      ...comp.packageSpec,
      pads: Array.isArray(comp.packageSpec.pads) ? comp.packageSpec.pads.slice(0, 256) : [],
    };
  }
  if (comp.drcReport && typeof comp.drcReport === 'object') {
    rawPayload.drcReport = comp.drcReport;
  }

  return stripUndefinedDeep(rawPayload);
}

const componentSyncQueue = new Map<string, Promise<void>>();
const userSyncQueue = new Map<string, Promise<void>>();

function enqueueByKey(
  queueMap: Map<string, Promise<void>>,
  key: string,
  task: () => Promise<void>
): Promise<void> {
  const previous = queueMap.get(key) || Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const tracked = next.finally(() => {
    if (queueMap.get(key) === tracked) {
      queueMap.delete(key);
    }
  });
  queueMap.set(key, tracked);
  return next;
}

function isTransientOfflineError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: string; message?: string };
  const code = String(errObj.code || '').toLowerCase();
  const msg = String(errObj.message || '').toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('failed to get document because the client is offline')
  );
}

export async function syncComponentToCloud(comp: ElectronicComponent): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const safeId = toFirestoreSafeId(comp.id);
  return enqueueByKey(componentSyncQueue, safeId, async () => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) return;
    const path = `shared_components/${safeId}`;
    const docRef = doc(db, 'shared_components', safeId);

    let existed = false;
    let existingOwnerId: string | undefined;
    let hasValidBase = true;
    try {
      const snap = await getDoc(docRef);
      existed = snap.exists();
      if (existed) {
        const existingData = snap.data() || {};
        existingOwnerId = typeof existingData.ownerId === 'string' ? existingData.ownerId : undefined;
        hasValidBase = Boolean(existingData.id && existingData.createdAt && existingData.ownerId);
        if (
          existingOwnerId !== activeUser.uid &&
          activeUser.email !== 'robertngambi303@gmail.com'
        ) {
          return;
        }
      }
    } catch (err) {
      if (isTransientOfflineError(err)) {
        return;
      }
      existed = false;
    }

    try {
      if (!existed) {
        const createPayload = buildSharedComponentPayload(
          comp,
          activeUser.uid,
          activeUser.displayName || comp.ownerName || 'CompShare Engineer',
          true
        );
        await setDoc(docRef, createPayload);
      } else if (!hasValidBase && (existingOwnerId === activeUser.uid || activeUser.email === 'robertngambi303@gmail.com')) {
        await deleteDoc(docRef);
        const createPayload = buildSharedComponentPayload(
          comp,
          activeUser.uid,
          activeUser.displayName || comp.ownerName || 'CompShare Engineer',
          true
        );
        await setDoc(docRef, createPayload);
      } else {
        const updatePayload = buildSharedComponentPayload(
          comp,
          existingOwnerId || activeUser.uid,
          activeUser.displayName || comp.ownerName || 'CompShare Engineer',
          false
        );
        await updateDoc(docRef, updatePayload);
      }
    } catch (error) {
      if (isTransientOfflineError(error)) {
        return;
      }
      handleFirestoreError(error, existed ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  });
}

export async function syncUserProfileToCloud(profile: UserProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const uid = user.uid;
  return enqueueByKey(userSyncQueue, uid, async () => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) return;
    const path = `users/${activeUser.uid}`;
    const userRef = doc(db, 'users', activeUser.uid);
    try {
      const snap = await getDoc(userRef);
      const rawName = String(profile.fullName || activeUser.displayName || 'Engineer').trim();
      const safeFullName = (rawName || 'Engineer').slice(0, 120);
      const rawEmail = String(profile.email || activeUser.email || 'user@example.com').trim();
      const safeEmail = (rawEmail.length >= 3 ? rawEmail : activeUser.email || 'user@example.com').slice(0, 180);
      const rawAvatar = String(profile.avatarUrl || activeUser.photoURL || '');
      const safeAvatar = rawAvatar.startsWith('data:')
        ? String(activeUser.photoURL || '').slice(0, 512)
        : rawAvatar.slice(0, 512);
      const safeProvider: 'email' | 'google' | 'apple' =
        profile.provider === 'google' || profile.provider === 'apple' ? profile.provider : 'email';

      const mutableFields = stripUndefinedDeep({
        fullName: safeFullName,
        email: safeEmail,
        phoneNumber: String(profile.phoneNumber || '').slice(0, 40),
        companyName: String(profile.companyName || '').slice(0, 120),
        country: String(profile.country || '').slice(0, 80),
        avatarUrl: safeAvatar,
        provider: safeProvider,
        lastLoginTimestamp: Date.now(),
        updatedAt: serverTimestamp(),
      });
      if (!snap.exists()) {
        await setDoc(userRef, {
          id: activeUser.uid,
          ...mutableFields,
          createdAt: serverTimestamp(),
        });
      } else {
        const existingData = snap.data() || {};
        const hasValidBase =
          existingData.id === activeUser.uid && Boolean(existingData.createdAt);
        if (!hasValidBase) {
          await deleteDoc(userRef);
          await setDoc(userRef, {
            id: activeUser.uid,
            ...mutableFields,
            createdAt: serverTimestamp(),
          });
        } else {
          try {
            await updateDoc(userRef, mutableFields);
          } catch (updateErr) {
            if (isTransientOfflineError(updateErr)) return;
            // Recreate clean schema doc if legacy extra fields caused rules rejection
            await deleteDoc(userRef);
            await setDoc(userRef, {
              id: activeUser.uid,
              ...mutableFields,
              createdAt: serverTimestamp(),
            });
          }
        }
      }
    } catch (error) {
      if (isTransientOfflineError(error)) {
        return;
      }
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

export async function deleteCloudComponent(componentId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const safeId = toFirestoreSafeId(componentId);
  const path = `shared_components/${safeId}`;
  try {
    await deleteDoc(doc(db, 'shared_components', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeSharedComponents(
  onComponents: (cloudItems: ElectronicComponent[]) => void
): () => void {
  const path = 'shared_components';
  const q = query(
    collection(db, path),
    where('visibility', '==', 'public'),
    limit(100)
  );
  return onSnapshot(
    q,
    snapshot => {
      const list: ElectronicComponent[] = [];
      snapshot.forEach(docSnap => {
        const d = docSnap.data() as Record<string, unknown>;
        if (!d || typeof d.name !== 'string' || typeof d.packageType !== 'string') return;
        list.push({
          id: String(d.id || docSnap.id),
          name: d.name,
          folderName: String(d.folderName || `${d.name}_Lib`),
          fileName: String(d.fileName || `${d.name}.csf`),
          origin: String(d.origin || 'CompShare Cloud Library'),
          manufacturer: typeof d.manufacturer === 'string' ? d.manufacturer : undefined,
          category: typeof d.category === 'string' ? d.category : undefined,
          subCategory: typeof d.subCategory === 'string' ? d.subCategory : undefined,
          formFactor: d.formFactor as ElectronicComponent['formFactor'],
          isCpuOrX64: Boolean(d.isCpuOrX64),
          createdBySoftware: Boolean(d.createdBySoftware),
          mountType: (d.mountType as ElectronicComponent['mountType']) || 'SMT',
          sourceSoftware: String(d.sourceSoftware || 'CompShare Format (.csf)'),
          destinationSoftware: String(d.destinationSoftware || 'CompShare Format (.csf)'),
          size: String(d.size || '12KB'),
          sizeBytes: Number(d.sizeBytes) || 12000,
          type: d.type === 'Imported' ? 'Imported' : 'Converted',
          conversionDate: String(d.conversionDate || ''),
          conversionTimestamp: Number(d.conversionTimestamp) || Date.now(),
          ownerId: String(d.ownerId || ''),
          ownerName: String(d.ownerName || 'CompShare Engineer'),
          customImage: typeof d.customImage === 'string' ? d.customImage : undefined,
          description: String(d.description || ''),
          applicationNotes: typeof d.applicationNotes === 'string' ? d.applicationNotes : undefined,
          datasheetName: typeof d.datasheetName === 'string' ? d.datasheetName : undefined,
          datasheetUrl: typeof d.datasheetUrl === 'string' ? d.datasheetUrl : undefined,
          packageType: d.packageType,
          packageSpec: d.packageSpec as ElectronicComponent['packageSpec'],
          pins: Array.isArray(d.pins) ? (d.pins as ElectronicComponent['pins']) : [],
          pads: Array.isArray(d.pads) ? (d.pads as ElectronicComponent['pads']) : [],
          filesIncluded: Array.isArray(d.filesIncluded) ? (d.filesIncluded as string[]) : undefined,
          ercVerified: Boolean(d.ercVerified),
          drcReport: d.drcReport as ElectronicComponent['drcReport'],
        });
      });
      list.sort((a, b) => (b.conversionTimestamp || 0) - (a.conversionTimestamp || 0));
      onComponents(list);
    },
    error => {
      if (isTransientOfflineError(error)) {
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

const slotSyncQueue = new Map<string, Promise<void>>();

export async function syncSharedSlotToCloud(preset: PcbCustomPadPreset): Promise<void> {
  if (preset.baseKind !== 'tht_slot' || preset.shape !== 'slot') return;
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const safeId = toFirestoreSafeId(preset.id);
  return enqueueByKey(slotSyncQueue, safeId, async () => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) return;
    const path = `shared_slots/${safeId}`;
    const docRef = doc(db, 'shared_slots', safeId);

    let existed = false;
    let existingOwnerId: string | undefined;
    try {
      const snap = await getDoc(docRef);
      existed = snap.exists();
      if (existed) {
        const d = snap.data() || {};
        existingOwnerId = typeof d.ownerId === 'string' ? d.ownerId : undefined;
        if (
          existingOwnerId !== activeUser.uid &&
          activeUser.email !== 'robertngambi303@gmail.com'
        ) {
          return;
        }
      }
    } catch (err) {
      if (isTransientOfflineError(err)) return;
      existed = false;
    }

    const safeLength = Math.max(0.2, Math.min(100, Number(preset.lengthMm) || 2.8));
    const safeBreadth = Math.max(0.2, Math.min(100, Number(preset.breadthMm) || 1.5));
    const safeOuterR = Math.max(0.1, Math.min(50, Number(preset.outerRadiusMm ?? safeBreadth / 2) || 0.75));
    const safeDrillR = Math.max(0.05, Math.min(45, Number(preset.drillRadiusMm ?? 0.4) || 0.4));
    const safeName = String(preset.name || 'Custom Slot').trim().slice(0, 120) || 'Custom Slot';
    const ownerName = String(activeUser.displayName || 'CompShare Engineer').trim().slice(0, 120);
    const mutableFields: Record<string, unknown> = {
      name: safeName,
      lengthMm: safeLength,
      breadthMm: safeBreadth,
      outerRadiusMm: safeOuterR,
      drillRadiusMm: safeDrillR,
      addStitches: Boolean(preset.addStitches),
      ownerName,
      updatedAt: serverTimestamp(),
    };
    if (preset.addStitches && preset.stitchCount) {
      mutableFields.stitchCount = Math.max(1, Math.min(64, Math.round(preset.stitchCount)));
    }

    try {
      if (!existed) {
        await setDoc(docRef, {
          id: safeId,
          baseKind: 'tht_slot',
          mountType: 'tht',
          shape: 'slot',
          ownerId: activeUser.uid,
          visibility: 'public',
          createdAt: serverTimestamp(),
          ...mutableFields,
        });
      } else {
        await updateDoc(docRef, mutableFields);
      }
    } catch (error) {
      if (isTransientOfflineError(error)) return;
      handleFirestoreError(error, existed ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  });
}

export async function deleteSharedSlotFromCloud(slotId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const safeId = toFirestoreSafeId(slotId);
  const path = `shared_slots/${safeId}`;
  try {
    await deleteDoc(doc(db, 'shared_slots', safeId));
  } catch (error) {
    if (isTransientOfflineError(error)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeSharedSlots(
  onSlots: (slots: PcbCustomPadPreset[]) => void
): () => void {
  const path = 'shared_slots';
  const q = query(
    collection(db, path),
    where('visibility', '==', 'public'),
    limit(100)
  );
  return onSnapshot(
    q,
    snapshot => {
      const list: PcbCustomPadPreset[] = [];
      snapshot.forEach(docSnap => {
        const d = docSnap.data() as Record<string, unknown>;
        if (!d || typeof d.name !== 'string') return;
        list.push({
          id: String(d.id || docSnap.id),
          baseKind: 'tht_slot',
          name: d.name,
          mountType: 'tht',
          shape: 'slot',
          lengthMm: Number(d.lengthMm) || 2.8,
          breadthMm: Number(d.breadthMm) || 1.5,
          outerRadiusMm: typeof d.outerRadiusMm === 'number' ? d.outerRadiusMm : undefined,
          drillRadiusMm: Number(d.drillRadiusMm) || 0.4,
          addStitches: Boolean(d.addStitches),
          stitchCount: typeof d.stitchCount === 'number' ? d.stitchCount : undefined,
        });
      });
      onSlots(list);
    },
    error => {
      if (isTransientOfflineError(error)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

const pcbProjectSyncQueue = new Map<string, Promise<unknown>>();
const knownCloudPcbProjectIds = new Set<string>();

function sanitizePcbValueForFirestore(val: unknown): unknown {
  if (val === null || val === undefined) return undefined;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    if (val.startsWith('data:') && val.length > 2000) return undefined;
    return val.length > 16000 ? val.slice(0, 16000) : val;
  }
  if (Array.isArray(val)) {
    const out: unknown[] = [];
    for (let i = 0; i < val.length; i += 1) {
      const cleaned = sanitizePcbValueForFirestore(val[i]);
      if (cleaned !== undefined) out.push(cleaned);
    }
    return out;
  }
  if (isPlainObject(val)) {
    const out: Record<string, unknown> = {};
    Object.entries(val).forEach(([k, v]) => {
      if (v === undefined) return;
      const cleaned = sanitizePcbValueForFirestore(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    });
    return out;
  }
  return undefined;
}

function sanitizeMapList(arr: unknown, maxLen: number): Record<string, unknown>[] {
  if (!Array.isArray(arr)) return [];
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < arr.length && out.length < maxLen; i += 1) {
    const cleaned = sanitizePcbValueForFirestore(arr[i]);
    if (cleaned && isPlainObject(cleaned)) {
      out.push(cleaned);
    }
  }
  return out;
}

function buildPcbProjectPayload(
  project: PcbProject,
  ownerUid: string,
  includeCreateFields: boolean
): { payload: Record<string, unknown>; estimatedBytes: number; safeId: string } {
  const safeId = toFirestoreSafeId(project.id);
  const safeName = String(project.name || 'Untitled PCB').trim().slice(0, 160) || 'Untitled PCB';
  const safeDescription = String(project.description || '').slice(0, 2000);
  const rawSetup = sanitizePcbValueForFirestore(project.setup);
  const safeSetup = isPlainObject(rawSetup) ? rawSetup : {};
  const nowMs = Date.now();
  const updatedAtMs = Number.isFinite(Number(project.updatedAt)) && Number(project.updatedAt) > 0
    ? Math.round(Number(project.updatedAt))
    : nowMs;
  const createdAtMs = Number.isFinite(Number(project.createdAt)) && Number(project.createdAt) > 0
    ? Math.round(Number(project.createdAt))
    : updatedAtMs;

  const dataOnly: Record<string, unknown> = {
    name: safeName,
    description: safeDescription,
    setup: safeSetup,
    components: sanitizeMapList(project.components, 500),
    wires: sanitizeMapList(project.wires, 1500),
    powerPorts: sanitizeMapList(project.powerPorts, 500),
    traces: sanitizeMapList(project.traces, 2000),
    vias: sanitizeMapList(project.vias, 2000),
    zones: sanitizeMapList(project.zones, 200),
    customPads: sanitizeMapList(project.customPads, 1000),
    graphics: sanitizeMapList(project.graphics, 1000),
    updatedAtMs,
  };

  if (typeof project.version === 'string' && project.version) {
    dataOnly.version = project.version.slice(0, 40);
  }
  if (typeof project.company === 'string' && project.company) {
    dataOnly.company = project.company.slice(0, 160);
  }
  if (
    project.schematicPageSize === 'A4' ||
    project.schematicPageSize === 'A3' ||
    project.schematicPageSize === 'A2' ||
    project.schematicPageSize === 'A1'
  ) {
    dataOnly.schematicPageSize = project.schematicPageSize;
  }
  if (typeof project.activeSchematicPageId === 'string' && project.activeSchematicPageId) {
    dataOnly.activeSchematicPageId = project.activeSchematicPageId.slice(0, 128);
  }
  if (Array.isArray(project.schematicPages) && project.schematicPages.length > 0) {
    dataOnly.schematicPages = sanitizeMapList(project.schematicPages, 32);
  }
  if (typeof project.activePcbBoardId === 'string' && project.activePcbBoardId) {
    dataOnly.activePcbBoardId = project.activePcbBoardId.slice(0, 128);
  }
  if (Array.isArray(project.pcbBoards) && project.pcbBoards.length > 0) {
    dataOnly.pcbBoards = sanitizeMapList(project.pcbBoards, 16);
  }
  if (Array.isArray(project.customPadPresets) && project.customPadPresets.length > 0) {
    dataOnly.customPadPresets = sanitizeMapList(project.customPadPresets, 200);
  }

  if (includeCreateFields) {
    dataOnly.id = safeId;
    dataOnly.ownerId = ownerUid;
    dataOnly.createdAtMs = createdAtMs;
  }

  let estimatedBytes = 0;
  try {
    estimatedBytes = JSON.stringify(dataOnly).length;
  } catch {
    estimatedBytes = 0;
  }

  const payload: Record<string, unknown> = {
    ...dataOnly,
    updatedAt: serverTimestamp(),
  };
  if (includeCreateFields) {
    payload.createdAt = serverTimestamp();
  }

  return { payload, estimatedBytes, safeId };
}

function docDataToPcbProject(docId: string, d: Record<string, unknown>): PcbProject | null {
  if (!d || typeof d.name !== 'string') return null;
  const updatedAtMs =
    typeof d.updatedAtMs === 'number' && Number.isFinite(d.updatedAtMs)
      ? d.updatedAtMs
      : Date.now();
  const createdAtMs =
    typeof d.createdAtMs === 'number' && Number.isFinite(d.createdAtMs)
      ? d.createdAtMs
      : updatedAtMs;

  return {
    id: String(d.id || docId),
    name: d.name,
    description: typeof d.description === 'string' ? d.description : '',
    version: typeof d.version === 'string' ? d.version : undefined,
    company: typeof d.company === 'string' ? d.company : undefined,
    schematicPageSize: d.schematicPageSize as PcbProject['schematicPageSize'],
    activeSchematicPageId:
      typeof d.activeSchematicPageId === 'string' ? d.activeSchematicPageId : undefined,
    schematicPages: Array.isArray(d.schematicPages)
      ? (d.schematicPages as PcbProject['schematicPages'])
      : undefined,
    activePcbBoardId:
      typeof d.activePcbBoardId === 'string' ? d.activePcbBoardId : undefined,
    pcbBoards: Array.isArray(d.pcbBoards)
      ? (d.pcbBoards as PcbProject['pcbBoards'])
      : undefined,
    createdAt: createdAtMs,
    updatedAt: updatedAtMs,
    setup: (d.setup && isPlainObject(d.setup) ? d.setup : {}) as unknown as PcbProject['setup'],
    components: Array.isArray(d.components) ? (d.components as PcbProject['components']) : [],
    wires: Array.isArray(d.wires) ? (d.wires as PcbProject['wires']) : [],
    powerPorts: Array.isArray(d.powerPorts) ? (d.powerPorts as PcbProject['powerPorts']) : [],
    traces: Array.isArray(d.traces) ? (d.traces as PcbProject['traces']) : [],
    vias: Array.isArray(d.vias) ? (d.vias as PcbProject['vias']) : [],
    zones: Array.isArray(d.zones) ? (d.zones as PcbProject['zones']) : [],
    customPads: Array.isArray(d.customPads) ? (d.customPads as PcbProject['customPads']) : [],
    customPadPresets: Array.isArray(d.customPadPresets)
      ? (d.customPadPresets as PcbProject['customPadPresets'])
      : undefined,
    graphics: Array.isArray(d.graphics) ? (d.graphics as PcbProject['graphics']) : [],
  };
}

export interface CloudPcbSaveResult {
  saved: boolean;
  id: string;
  reason?: 'unauthenticated' | 'offline' | 'too_large' | 'error';
  error?: string;
}

export async function savePcbProjectToCloud(project: PcbProject): Promise<CloudPcbSaveResult> {
  const user = auth.currentUser;
  const safeId = toFirestoreSafeId(project.id);
  if (!user || !user.emailVerified) {
    return { saved: false, id: safeId, reason: 'unauthenticated' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { saved: false, id: safeId, reason: 'offline' };
  }

  const queueKey = `${user.uid}:${safeId}`;
  const prev = pcbProjectSyncQueue.get(queueKey) || Promise.resolve();

  let result: CloudPcbSaveResult = { saved: false, id: safeId, reason: 'error' };
  const task = prev.catch(() => undefined).then(async () => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) {
      result = { saved: false, id: safeId, reason: 'unauthenticated' };
      return;
    }

    const cacheKey = `${activeUser.uid}:${safeId}`;
    const path = `users/${activeUser.uid}/pcb_projects/${safeId}`;
    const docRef = doc(db, 'users', activeUser.uid, 'pcb_projects', safeId);

    // Pre-flight size check against Firestore 1 MB document limit
    const preflight = buildPcbProjectPayload(project, activeUser.uid, true);
    if (preflight.estimatedBytes > 900_000) {
      result = {
        saved: false,
        id: safeId,
        reason: 'too_large',
        error: 'Project exceeds single cloud document size limit (900 KB).',
      };
      return;
    }

    let existed = knownCloudPcbProjectIds.has(cacheKey);
    let hasValidBase = true;
    if (!existed) {
      try {
        const snap = await getDoc(docRef);
        existed = snap.exists();
        if (existed) {
          const d = snap.data() || {};
          hasValidBase = Boolean(
            d.id === safeId && d.ownerId === activeUser.uid && d.createdAt && typeof d.createdAtMs === 'number'
          );
          if (hasValidBase) {
            knownCloudPcbProjectIds.add(cacheKey);
          }
        }
      } catch (err) {
        if (isTransientOfflineError(err)) {
          result = { saved: false, id: safeId, reason: 'offline' };
          return;
        }
        existed = false;
      }
    }

    try {
      if (!existed) {
        await setDoc(docRef, preflight.payload);
        knownCloudPcbProjectIds.add(cacheKey);
        result = { saved: true, id: safeId };
      } else if (!hasValidBase) {
        await deleteDoc(docRef);
        await setDoc(docRef, preflight.payload);
        knownCloudPcbProjectIds.add(cacheKey);
        result = { saved: true, id: safeId };
      } else {
        const updateBuilt = buildPcbProjectPayload(project, activeUser.uid, false);
        try {
          await updateDoc(docRef, updateBuilt.payload);
          result = { saved: true, id: safeId };
        } catch (updateErr) {
          const errCode = (updateErr as { code?: string } | null)?.code;
          if (errCode === 'not-found') {
            knownCloudPcbProjectIds.delete(cacheKey);
            await setDoc(docRef, preflight.payload);
            knownCloudPcbProjectIds.add(cacheKey);
            result = { saved: true, id: safeId };
          } else {
            throw updateErr;
          }
        }
      }
    } catch (error) {
      if (isTransientOfflineError(error)) {
        result = { saved: false, id: safeId, reason: 'offline' };
        return;
      }
      console.error('Failed to save PCB project to Firestore:', path, error);
      result = {
        saved: false,
        id: safeId,
        reason: 'error',
        error: error instanceof Error ? error.message : String(error),
      };
      handleFirestoreError(error, existed ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  });

  const tracked = task.finally(() => {
    if (pcbProjectSyncQueue.get(queueKey) === tracked) {
      pcbProjectSyncQueue.delete(queueKey);
    }
  });
  pcbProjectSyncQueue.set(queueKey, tracked);
  await task.catch(() => undefined);
  return result;
}

export async function getPcbProjectFromCloud(projectId: string): Promise<PcbProject | null> {
  const user = auth.currentUser;
  if (!user) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const safeId = toFirestoreSafeId(projectId);
  const path = `users/${user.uid}/pcb_projects/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid, 'pcb_projects', safeId));
    if (!snap.exists()) return null;
    knownCloudPcbProjectIds.add(`${user.uid}:${safeId}`);
    return docDataToPcbProject(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    if (isTransientOfflineError(error)) return null;
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function deletePcbProjectFromCloud(projectId: string): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const safeId = toFirestoreSafeId(projectId);
  const path = `users/${user.uid}/pcb_projects/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'pcb_projects', safeId));
    knownCloudPcbProjectIds.delete(`${user.uid}:${safeId}`);
    return true;
  } catch (error) {
    if (isTransientOfflineError(error)) return false;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserPcbProjects(
  uid: string,
  onProjects: (projects: PcbProject[]) => void
): () => void {
  const path = `users/${uid}/pcb_projects`;
  const q = query(collection(db, 'users', uid, 'pcb_projects'), limit(50));
  return onSnapshot(
    q,
    snapshot => {
      const list: PcbProject[] = [];
      snapshot.forEach(docSnap => {
        knownCloudPcbProjectIds.add(`${uid}:${docSnap.id}`);
        const parsed = docDataToPcbProject(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (parsed) {
          list.push(parsed);
        }
      });
      list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      onProjects(list);
    },
    error => {
      if (isTransientOfflineError(error)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
