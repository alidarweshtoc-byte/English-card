import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  setPersistence,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

void setPersistence(auth, browserLocalPersistence).catch(() => {
  // ignore persistence fallback errors in strict private browser modes
});

export async function verifyFirestoreConnection(): Promise<{ ok: boolean; error?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code || '').toLowerCase()
        : '';
    const message = error instanceof Error ? error.message : String(error);

    // Default-deny rule on `test/connection` returns permission-denied from the live Firestore server,
    // which confirms the client reached the project database successfully.
    if (code === 'permission-denied' || message.toLowerCase().includes('permission-denied') || message.toLowerCase().includes('missing or insufficient permissions')) {
      return { ok: true };
    }

    console.error('Firestore connection check failed:', error);
    return { ok: false, error: message };
  }
}

async function testConnection() {
  const res = await verifyFirestoreConnection();
  if (!res.ok && res.error?.includes('the client is offline')) {
    console.error('Please check your Firebase configuration.');
  }
}

void testConnection();
