import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { connectStorageEmulator, getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Local testing only (docs/firebase-setup.md): VITE_USE_EMULATORS=true points the app at the
// Firebase emulators from firebase.json instead of the real project. Off unless set.
const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';
const EMULATOR_HOST = '127.0.0.1';

let app = null;
let auth = null;
let db = null;
let storage = null;

export function isFirebaseConfigured() {
  return Boolean(import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID);
}

function firebaseApp() {
  if (!app) app = initializeApp(firebaseConfig);
  return app;
}

export function getFirebaseApp() {
  if (!isFirebaseConfigured()) return null;
  return firebaseApp();
}

export function getFirebaseAuth() {
  if (!isFirebaseConfigured()) return null;
  if (!auth) {
    auth = getAuth(firebaseApp());
    if (useEmulators) connectAuthEmulator(auth, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true });
  }
  return auth;
}

export function getFirestoreDb() {
  if (!isFirebaseConfigured()) return null;
  if (!db) {
    db = getFirestore(firebaseApp());
    if (useEmulators) connectFirestoreEmulator(db, EMULATOR_HOST, 8180);
  }
  return db;
}

/** Firebase Storage: payment screenshots and the payment QR image (storage.rules). */
export function getFirebaseStorage() {
  if (!isFirebaseConfigured()) return null;
  if (!storage) {
    storage = getStorage(firebaseApp());
    if (useEmulators) connectStorageEmulator(storage, EMULATOR_HOST, 9199);
  }
  return storage;
}
