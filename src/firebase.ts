import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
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
import { ElectronicComponent, UserProfile } from './types';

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
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
