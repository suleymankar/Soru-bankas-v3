import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'suleymankar60@gmail.com';

export function isBootstrappedAdminEmail(email: string | null | undefined): boolean {
  return typeof email === 'string' && email.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
}

export function getUserCandidateEmails(user: User | null | undefined): string[] {
  if (!user) return [];
  const emails: string[] = [];
  if (typeof user.email === 'string' && user.email.trim()) {
    emails.push(user.email.trim());
  }
  if (Array.isArray(user.providerData)) {
    for (const provider of user.providerData) {
      if (typeof provider?.email === 'string' && provider.email.trim()) {
        emails.push(provider.email.trim());
      }
    }
  }
  return Array.from(new Set(emails));
}

export function isBootstrappedAdminUser(user: User | null | undefined): boolean {
  return getUserCandidateEmails(user).some((email) => isBootstrappedAdminEmail(email));
}

export function isQuotaExceededError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  if (code === 'resource-exhausted' || code.includes('resource-exhausted')) {
    return true;
  }
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    message.includes('quota exceeded') ||
    message.includes('quota limit exceeded') ||
    message.includes('resource_exhausted') ||
    message.includes('free daily read units') ||
    message.includes('free daily write units') ||
    message.includes('free tier database')
  );
}

export function formatCloudErrorMessage(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (isQuotaExceededError(raw)) {
    return 'Firestore ücretsiz günlük okuma/yazma kotası doldu. Çalışmalarınız bu cihazda güvenle kaydediliyor; kota Pasifik saatine göre gece yarısı (TSİ ~11:00) sıfırlanır veya Firebase Console üzerinden yükseltilebilir.';
  }
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      if (isQuotaExceededError(parsed.error)) {
        return 'Firestore ücretsiz günlük okuma/yazma kotası doldu. Çalışmalarınız bu cihazda güvenle kaydediliyor; kota her gün otomatik sıfırlanır.';
      }
      const pathHint = parsed.path ? ` (${parsed.path})` : '';
      if (parsed.error.toLowerCase().includes('permission') || parsed.error.toLowerCase().includes('insufficient')) {
        return `Firebase yetki reddi${pathHint}: Güvenlik kuralları bu işleme izin vermedi.`;
      }
      return `Bulut hatası${pathHint}: ${parsed.error}`;
    }
  } catch {
    // Raw string error
  }
  return raw.length > 220 ? `${raw.slice(0, 220)}...` : raw;
}

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
] as const;

const app = initializeApp(firebaseConfig);

const typedFirebaseConfig = firebaseConfig as typeof firebaseConfig & {
  firestoreDatabaseId?: string;
};
const FIRESTORE_DATABASE_ID =
  typedFirebaseConfig.firestoreDatabaseId ||
  'ai-studio-sorubankasv3-906c7f36-3c86-41bd-842d-7dd2844f3a77';

export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;

// Named Firestore database ID from firebase-applet-config.json
export const db = getFirestore(app, FIRESTORE_DATABASE_ID);
export const auth = getAuth(app);
// Standart Google girişi yalnızca temel profil/e-posta kullanır (Drive izni sadece Admin Drive seçicisinde istenir)
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let isSigningIn = false;

onAuthStateChanged(auth, (user) => {
  if (!user && !isSigningIn) {
    cachedDriveAccessToken = null;
  }
});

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
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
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
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  if (isQuotaExceededError(error)) {
    console.warn('Firestore Quota Warning: ', JSON.stringify(errInfo));
  } else {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGooglePopup(): Promise<User> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } finally {
    isSigningIn = false;
  }
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

export async function requestDriveAccessToken(forcePrompt = false): Promise<string> {
  if (!forcePrompt && cachedDriveAccessToken) {
    return cachedDriveAccessToken;
  }
  try {
    isSigningIn = true;
    const driveProvider = new GoogleAuthProvider();
    for (const scope of WORKSPACE_SCOPES) {
      driveProvider.addScope(scope);
    }
    driveProvider.setCustomParameters({
      prompt: forcePrompt ? 'consent select_account' : 'select_account',
    });
    const result = await signInWithPopup(auth, driveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Drive erişim belirteci alınamadı.');
    }
    cachedDriveAccessToken = credential.accessToken;
    return cachedDriveAccessToken;
  } finally {
    isSigningIn = false;
  }
}

export async function signOutFromFirebase(): Promise<void> {
  cachedDriveAccessToken = null;
  await signOut(auth);
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}
