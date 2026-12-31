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
import {
  collection,
  deleteDoc,
  doc,
  getFirestore,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import type { AILearningProfile, AITrendItem, UserSetupProfile, VoiceIdeaItem } from '../types';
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
  voiceIdeas?: VoiceIdeaItem[];
  voiceInboxKey?: string;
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

/**
 * Escucha la bandeja directa de MacroDroid / Soundcore P40i en Firestore:
 * voice_inbox/{inboxKey}/ideas
 * Al recibir una nota de voz, la entrega a la app y la limpia de la bandeja.
 */
export function subscribeMacroDroidInbox(
  inboxKey: string,
  onIncoming: (entries: Array<{ id: string; text: string; createdAt: string }>) => void
): () => void {
  if (!inboxKey) return () => {};
  const colRef = collection(firestoreDb, 'voice_inbox', inboxKey, 'ideas');
  return onSnapshot(
    colRef,
    (snap) => {
      if (snap.empty) return;
      const incoming: Array<{ id: string; text: string; createdAt: string }> = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as any;
        const text = String(data?.text || data?.idea || data?.content || '').trim();
        if (text) {
          incoming.push({
            id: docSnap.id,
            text,
            createdAt: String(data?.createdAt || new Date().toISOString()),
          });
        }
        // Limpiar el documento procesado para no duplicarlo en futuros dispositivos
        deleteDoc(docSnap.ref).catch(() => {
          // ignorar si las reglas solo permiten lectura/escritura
        });
      });
      if (incoming.length > 0) {
        onIncoming(incoming);
      }
    },
    () => {
      // silencioso si aún no se activan las reglas de voice_inbox en Firestore
    }
  );
}
