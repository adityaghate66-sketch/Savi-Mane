/**
 * Dynamic Expo config for the delivery app.
 * Copies EXPO_PUBLIC_* env values into expo.extra so native builds can read
 * them through expo-constants even when process.env is not inlined.
 */
module.exports = ({ config }) => {
  const passThrough = [
    'EXPO_PUBLIC_API_BASE_URL',
    'EXPO_PUBLIC_SOCKET_URL',
    'EXPO_PUBLIC_FIREBASE_API_KEY',
    'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
    'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
    'EXPO_PUBLIC_FIREBASE_APP_ID',
    'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
    'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET',
    'EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL',
  ];
  const extra = { ...(config.extra || {}) };
  for (const key of passThrough) {
    if (process.env[key]) extra[key] = process.env[key];
  }
  return { ...config, extra };
};
