import Constants from 'expo-constants';

const extra = (Constants.expoConfig && Constants.expoConfig.extra) || {};

function env(name) {
  if (typeof process !== 'undefined' && process.env && process.env[name]) {
    return process.env[name];
  }
  return extra[name] || '';
}

export const API_BASE_URL = String(
  env('EXPO_PUBLIC_API_BASE_URL') || 'http://127.0.0.1:4000/api'
).replace(/\/+$/, '');

export const SOCKET_URL = String(
  env('EXPO_PUBLIC_SOCKET_URL') || API_BASE_URL.replace(/\/api$/, '')
).replace(/\/+$/, '');

export const authEmulatorUrl = String(env('EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL') || '').trim();

export const firebaseConfig = {
  apiKey: env('EXPO_PUBLIC_FIREBASE_API_KEY'),
  authDomain: env('EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN'),
  projectId: env('EXPO_PUBLIC_FIREBASE_PROJECT_ID'),
  appId: env('EXPO_PUBLIC_FIREBASE_APP_ID'),
  messagingSenderId: env('EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID'),
  storageBucket: env('EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET'),
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);
