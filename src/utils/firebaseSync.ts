import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getFirestore, onSnapshot, setDoc } from 'firebase/firestore';
import type { AILearningProfile, AITrendItem, UserSetupProfile } from '../types';
import type { loadCalendarState } from './shifts';

type CalendarStateSnapshot = ReturnType<typeof loadCalendarState>;

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyBNVTPfES-OEJzaBmxD39YoLiucMMiltDs',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'operion-48959.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'operion-48959',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'operion-48959.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '202321013523',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:202321013523:web:00a4a7fa94a3a8b369c8e6',
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(app);
export const firestoreDb = getFirestore(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const CLIENT_DEVICE_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export interface CloudUserState {
  calendarState?: CalendarStateSnapshot;
  savedTrends?: AITrendItem[];
  dismissedTrendIds?: string[];
  masteryByProject?: Record<string, number>;
  masteryByTrend?: Record<string, number>;
  aiProfile?: AILearningProfile | null;
  userSetup?: UserSetupProfile;
  theme?: 'light' | 'dark';
  updatedAt?: number;
  updatedByDevice?: string;
}

export type SyncStatus = 'disconnected' | 'connecting' | 'synced' | 'syncing' | 'error';

export function subscribeAuthUser(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(firebaseAuth, callback);
}

export async function resolveRedirectSignIn(): Promise<User | null> {
  const result = await getRedirectResult(firebaseAuth);
  return result?.user || null;
}

export async function signInWithGoogleCloud(): Promise<User | null> {
  await setPersistence(firebaseAuth, browserLocalPersistence);
  try {
    const result = await signInWithPopup(firebaseAuth, googleProvider);
    return result.user;
  } catch (err: any) {
    const code = String(err?.code || '');
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(firebaseAuth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signInWithGoogleRedirect(): Promise<void> {
  await setPersistence(firebaseAuth, browserLocalPersistence);
  await signInWithRedirect(firebaseAuth, googleProvider);
}

export async function signOutGoogleCloud(): Promise<void> {
  await signOut(firebaseAuth);
}

function getUserStateDocRef(uid: string) {
  return doc(firestoreDb, 'users', uid, 'operion', 'state');
}

export function subscribeUserCloudState(
  uid: string,
  onRemoteUpdate: (data: CloudUserState | null) => void,
  onError: (err: Error) => void
): () => void {
  const ref = getUserStateDocRef(uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onRemoteUpdate(null);
        return;
      }
      const data = snap.data() as CloudUserState;
      onRemoteUpdate(data);
    },
    (err) => {
      onError(err);
    }
  );
}

export async function saveUserCloudState(uid: string, state: CloudUserState): Promise<void> {
  const ref = getUserStateDocRef(uid);
  // Firestore rechaza valores undefined en objetos anidados; sanitizar antes de guardar
  const sanitized = JSON.parse(
    JSON.stringify({
      ...state,
      updatedAt: Date.now(),
      updatedByDevice: CLIENT_DEVICE_ID,
    })
  );
  await setDoc(ref, sanitized, { merge: true });
}
