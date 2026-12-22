import { app } from './firebaseAuth';
export { auth, googleProvider } from './firebaseAuth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

// Keep optional record properties out of Firestore instead of sending undefined values.
// Enable IndexedDB offline persistence in browser/WebView environments so writes made
// offline are preserved across app restarts and automatically sync when online.
// Vite hot reload may reuse an already initialized instance, so fall back to that instance.
const hasIndexedDb = typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';

let firestore;
try {
  firestore = initializeFirestore(
    app,
    {
      ignoreUndefinedProperties: true,
      experimentalAutoDetectLongPolling: true,
      ...(hasIndexedDb
        ? {
            localCache: persistentLocalCache({
              tabManager: persistentMultipleTabManager(),
            }),
          }
        : {}),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch (error) {
  if (!(error instanceof Error) || !error.message.includes('already been initialized')) throw error;
  firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}
export const db = firestore;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export function handleFirestoreError(error: unknown, operationType: OperationType, _path: string | null): never {
  if (error instanceof Error && !('code' in error)) throw error;
  const code = error instanceof Error && 'code' in error && typeof error.code === 'string' && /^[a-z-]+$/.test(error.code)
    ? error.code : 'unknown';
  console.error('Firestore operation failed', { operationType, code });
  if (code === 'permission-denied') throw new Error('Database access denied. Check your account permissions.');
  if (code === 'unavailable') throw new Error('Database unavailable. Check your connection and try again.');
  throw new Error(`Database operation failed (${code}).`);
}

/**
 * Validates active connection to Firestore backend
 */
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    // Attempting a server read check to test connectivity
    await getDocFromServer(doc(db, 'settings', 'test_connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration or internet connection.');
      return false;
    }
    // Any permission or missing doc error still confirms server reachability
    return true;
  }
}
