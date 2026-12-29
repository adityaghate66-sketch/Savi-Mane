'use client';
import { getApps, getApp, initializeApp } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signOut,
  setPersistence,
  browserLocalPersistence,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
};

const emulatorUrl = (process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL || '').trim();

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

let authInstance = null;

export function getFirebaseAuth() {
  if (typeof window === 'undefined') return null;
  if (!isFirebaseConfigured) return null;
  if (!authInstance) {
    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    authInstance = getAuth(app);
    if (emulatorUrl) {
      // Emulator mode: real Firebase Auth against the local Auth Emulator.
      connectAuthEmulator(authInstance, emulatorUrl, { disableWarnings: true });
    }
    setPersistence(authInstance, browserLocalPersistence).catch(() => {});
  }
  return authInstance;
}

export async function signInWithEmail(email, password) {
  const auth = getFirebaseAuth();
  if (!auth) {
    const err = new Error(
      'Firebase is not configured. Set NEXT_PUBLIC_FIREBASE_API_KEY, NEXT_PUBLIC_FIREBASE_PROJECT_ID and NEXT_PUBLIC_FIREBASE_APP_ID in apps/admin-dashboard/.env.local.'
    );
    err.code = 'auth/unconfigured';
    throw err;
  }
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signOutAdmin() {
  const auth = getFirebaseAuth();
  if (auth) await signOut(auth);
}

export function subscribeAdminAuth(callback) {
  const auth = getFirebaseAuth();
  if (!auth) {
    const timer = setTimeout(() => callback(null), 0);
    return () => clearTimeout(timer);
  }
  return onIdTokenChanged(auth, (user) => callback(user || null));
}

export function formatAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/unconfigured') return err.message;
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/invalid-email') return 'Enter a valid email address.';
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a moment and try again.';
  if (code === 'auth/network-request-failed') return 'Network error. Check that the Firebase Auth Emulator or live project is reachable.';
  return err?.message || 'Sign-in failed.';
}
