const fs = require('node:fs');
const path = require('node:path');

/**
 * Dynamic Expo config (JavaScript only — app.config.js).
 *
 * Why this file exists alongside app.json:
 * 1. Passes Firebase web config & emulator URL from `.env` (EXPO_PUBLIC_*) into
 *    `expo.extra` so both web and native bundles can read them.
 * 2. Only enables `@react-native-firebase` native plugins + google-services.json
 *    copying when those native config files actually exist in this folder.
 *    That way a beginner can run `expo start` on web-first setup without
 *    crashing on missing google-services.json, and once they drop their real
 *    google-services.json / GoogleService-Info.plist into apps/customer-app/
 *    the native Firebase plugins activate automatically on the next prebuild.
 *
 * Note: bare `npx expo prebuild` builds both platforms and therefore needs BOTH
 * files when plugins are enabled. Prefer `npx expo run:android` (Android file
 * only) or `npx expo run:ios` (iOS file only) — each prebuilds only its platform.
 */
module.exports = ({ config }) => {
  const projectRoot = __dirname;
  const googleServicesJsonPath = path.join(projectRoot, 'google-services.json');
  const googleServiceInfoPlistPath = path.join(
    projectRoot,
    'GoogleService-Info.plist'
  );

  const hasAndroidFirebaseFile = fs.existsSync(googleServicesJsonPath);
  const hasIosFirebaseFile = fs.existsSync(googleServiceInfoPlistPath);

  const basePlugins = (config.plugins || []).filter(
    (plugin) =>
      plugin !== '@react-native-firebase/app' &&
      plugin !== '@react-native-firebase/auth' &&
      plugin !== '@react-native-google-signin/google-signin'
  );

  const plugins = [...basePlugins];
  if (hasAndroidFirebaseFile || hasIosFirebaseFile) {
    plugins.push('@react-native-firebase/app');
    plugins.push('@react-native-firebase/auth');
    // Google Sign-In native plugin reads REVERSED_CLIENT_ID / GIDClientID and
    // google-services.json settings automatically from the Firebase files above.
    plugins.push('@react-native-google-signin/google-signin');
  }

  const android = { ...config.android };
  const ios = { ...config.ios };

  if (hasAndroidFirebaseFile) {
    android.googleServicesFile = './google-services.json';
  }
  if (hasIosFirebaseFile) {
    ios.googleServicesFile = './GoogleService-Info.plist';
  }

  return {
    ...config,
    android,
    ios,
    plugins,
    extra: {
      ...(config.extra || {}),
      firebase: {
        EXPO_PUBLIC_FIREBASE_API_KEY:
          process.env.EXPO_PUBLIC_FIREBASE_API_KEY || '',
        EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN:
          process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
        EXPO_PUBLIC_FIREBASE_PROJECT_ID:
          process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || '',
        EXPO_PUBLIC_FIREBASE_APP_ID:
          process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '',
        EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
          process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
        EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET:
          process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
        EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID:
          process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID || '',
        EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID:
          process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '',
        EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID:
          process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || '',
        EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID:
          process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '',
        EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL:
          process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL || '',
      },
      nativeFirebaseFiles: {
        android: hasAndroidFirebaseFile,
        ios: hasIosFirebaseFile,
      },
    },
  };
};
