import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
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

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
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

function stripUndefinedDeep<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map(item => stripUndefinedDeep(item)) as unknown as T;
  }
  if (val !== null && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(val as Record<string, unknown>).forEach(([k, v]) => {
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
  const rawPayload: Record<string, unknown> = {
    name: (comp.name || 'Unnamed').slice(0, 160),
    folderName: (comp.folderName || `${comp.name}_Lib`).slice(0, 180),
    fileName: (comp.fileName || `${comp.name}.csf`).slice(0, 180),
    manufacturer: (comp.manufacturer || '').slice(0, 120),
    category: (comp.category || '').slice(0, 120),
    subCategory: (comp.subCategory || '').slice(0, 120),
    formFactor: (comp.formFactor || 'standard_ic').slice(0, 64),
    mountType: comp.mountType || 'SMT',
    destinationSoftware: String(comp.destinationSoftware || 'CompShare Format (.csf)').slice(0, 80),
    description: (comp.description || '').slice(0, 2000),
    packageType: (comp.packageType || 'SOIC-8').slice(0, 100),
    pins: (comp.pins || []).slice(0, 512),
    pads: (comp.pads || []).slice(0, 512),
    ercVerified: Boolean(comp.ercVerified),
    updatedAt: serverTimestamp(),
  };

  if (includeCreateFields) {
    rawPayload.id = safeId;
    rawPayload.origin = (comp.origin || 'CompShare Cloud Library').slice(0, 160);
    rawPayload.isCpuOrX64 = Boolean(comp.isCpuOrX64);
    rawPayload.createdBySoftware = Boolean(comp.createdBySoftware);
    rawPayload.sourceSoftware = String(comp.sourceSoftware || 'CompShare Format (.csf)').slice(0, 80);
    rawPayload.size = String(comp.size || '12KB').slice(0, 32);
    rawPayload.sizeBytes = Math.round(Number(comp.sizeBytes) || 12000);
    rawPayload.type = comp.type === 'Imported' ? 'Imported' : 'Converted';
    rawPayload.conversionDate = String(
      comp.conversionDate || new Date().toISOString().split('T')[0]
    ).slice(0, 32);
    rawPayload.conversionTimestamp = Number(comp.conversionTimestamp) || Date.now();
    rawPayload.ownerId = ownerUid;
    rawPayload.ownerName = (ownerName || 'CompShare Engineer').slice(0, 120);
    rawPayload.visibility = 'public';
    rawPayload.createdAt = serverTimestamp();
    if (comp.filesIncluded) {
      rawPayload.filesIncluded = comp.filesIncluded.slice(0, 24);
    }
  }

  if (comp.applicationNotes) rawPayload.applicationNotes = comp.applicationNotes.slice(0, 2000);
  if (comp.datasheetName) rawPayload.datasheetName = comp.datasheetName.slice(0, 180);
  if (comp.datasheetUrl) rawPayload.datasheetUrl = comp.datasheetUrl.slice(0, 512);
  if (comp.customImage && comp.customImage.length <= 15500) {
    rawPayload.customImage = comp.customImage;
  }
  if (comp.packageSpec) {
    rawPayload.packageSpec = {
      ...comp.packageSpec,
      pads: (comp.packageSpec.pads || []).slice(0, 256),
    };
  }
  if (comp.drcReport) {
    rawPayload.drcReport = comp.drcReport;
  }

  return stripUndefinedDeep(rawPayload);
}

export async function syncComponentToCloud(comp: ElectronicComponent): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const safeId = toFirestoreSafeId(comp.id);
  const path = `shared_components/${safeId}`;
  const docRef = doc(db, 'shared_components', safeId);

  let existed = false;
  try {
    const snap = await getDoc(docRef);
    existed = snap.exists();
    if (existed && snap.data()?.ownerId !== user.uid) {
      return;
    }
  } catch {
    // Doc doesn't exist or unreadable; fall through to create attempt
    existed = false;
  }

  try {
    if (!existed) {
      const createPayload = buildSharedComponentPayload(
        comp,
        user.uid,
        user.displayName || comp.ownerName || 'CompShare Engineer',
        true
      );
      await setDoc(docRef, createPayload);
    } else {
      const updatePayload = buildSharedComponentPayload(
        comp,
        user.uid,
        user.displayName || comp.ownerName || 'CompShare Engineer',
        false
      );
      await updateDoc(docRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, existed ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function syncUserProfileToCloud(profile: UserProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    const mutableFields = stripUndefinedDeep({
      fullName: (profile.fullName || user.displayName || 'Engineer').slice(0, 120),
      email: (profile.email || user.email || 'user@example.com').slice(0, 180),
      phoneNumber: (profile.phoneNumber || '').slice(0, 40),
      companyName: (profile.companyName || '').slice(0, 120),
      country: (profile.country || '').slice(0, 80),
      avatarUrl: (profile.avatarUrl || user.photoURL || '').slice(0, 512),
      provider: profile.provider || 'google',
      lastLoginTimestamp: Date.now(),
      updatedAt: serverTimestamp(),
    });
    if (!snap.exists()) {
      await setDoc(userRef, {
        id: user.uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, mutableFields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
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
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
