import Constants from 'expo-constants';
import { resolveAuthConfig } from '../utils/authHelpers';

// Metro inlines EXPO_PUBLIC_* from .env at bundle time; app.config.js also copies
// them into Constants.expoConfig.extra.firebase as a reliable fallback.
const extraFirebase =
  (Constants.expoConfig && Constants.expoConfig.extra && Constants.expoConfig.extra.firebase) ||
  {};

const envLike = {
  EXPO_PUBLIC_FIREBASE_API_KEY:
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY ||
    extraFirebase.EXPO_PUBLIC_FIREBASE_API_KEY ||
    '',
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN:
    process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ||
    extraFirebase.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ||
    '',
  EXPO_PUBLIC_FIREBASE_PROJECT_ID:
    process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ||
    extraFirebase.EXPO_PUBLIC_FIREBASE_PROJECT_ID ||
    '',
  EXPO_PUBLIC_FIREBASE_APP_ID:
    process.env.EXPO_PUBLIC_FIREBASE_APP_ID ||
    extraFirebase.EXPO_PUBLIC_FIREBASE_APP_ID ||
    '',
  EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
    process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ||
    extraFirebase.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ||
    '',
  EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET:
    process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ||
    extraFirebase.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ||
    '',
  EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID:
    process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID ||
    extraFirebase.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID ||
    '',
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
    extraFirebase.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
    '',
  EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
    extraFirebase.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
    '',
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ||
    extraFirebase.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ||
    '',
  EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL:
    process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL ||
    extraFirebase.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL ||
    '',
};

export const authConfig = resolveAuthConfig(envLike);
