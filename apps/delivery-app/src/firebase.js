import { Platform } from 'react-native';
import { getApps, getApp, initializeApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  getReactNativePersistence,
  browserLocalPersistence,
  connectAuthEmulator,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signOut,
  setPersistence,
} from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authEmulatorUrl, firebaseConfig, isFirebaseConfigured } from './config';

let authInstance = null;
let emulatorConnected = false;

export function getFirebaseAuth() {
  if (!isFirebaseConfigured) return null;
  if (authInstance) return authInstance;
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

  if (Platform.OS === 'web') {
    authInstance = getAuth(app);
    setPersistence(authInstance, browserLocalPersistence).catch(() => {});
  } else if (typeof getReactNativePersistence === 'function') {
    try {
      authInstance = initializeAuth(app, {
        persistence: getReactNativePersistence(AsyncStorage),
      });
    } catch (e) {
      authInstance = getAuth(app);
    }
  } else {
    authInstance = getAuth(app);
  }

  if (authEmulatorUrl && !emulatorConnected) {
    connectAuthEmulator(authInstance, authEmulatorUrl, { disableWarnings: true });
    emulatorConnected = true;
  }
  return authInstance;
}

export async function signInDelivery(email, password) {
  const auth = getFirebaseAuth();
  if (!auth) {
    const err = new Error(
      'Firebase is not configured. Set EXPO_PUBLIC_FIREBASE_API_KEY, EXPO_PUBLIC_FIREBASE_PROJECT_ID and EXPO_PUBLIC_FIREBASE_APP_ID in apps/delivery-app/.env.'
    );
    err.code = 'auth/unconfigured';
    throw err;
  }
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signOutDelivery() {
  const auth = getFirebaseAuth();
  if (auth) await signOut(auth);
}

export function subscribeDeliveryAuth(callback) {
  const auth = getFirebaseAuth();
  if (!auth) {
    const timer = setTimeout(() => callback(null), 0);
    return () => clearTimeout(timer);
  }
  return onIdTokenChanged(auth, (user) => callback(user || null));
}

export function formatFirebaseError(err) {
  const code = err?.code || '';
  if (code === 'auth/unconfigured') return err.message;
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/invalid-email') return 'Enter a valid email address.';
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait and try again.';
  if (code === 'auth/network-request-failed') return 'Network error. Check the Auth Emulator or your connection.';
  return err?.message || 'Sign-in failed.';
}
