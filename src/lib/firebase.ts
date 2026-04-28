import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, (firebaseConfig as any).firestoreDatabaseId);
export const auth = getAuth(app);

async function testConnection() {
  try {
    // Attempting to read a standard collection to verify connection
    await getDocFromServer(doc(db, 'areas', 'connection-test'));
  } catch (error) {
    console.warn("Firestore connection check info:", error);
  }
}
testConnection();
