const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// JavaScript-only project: stop NativeWind from generating nativewind-env.d.ts
// (a TypeScript declaration file) on Expo start / expo-doctor runs.
module.exports = withNativeWind(config, {
  input: './global.css',
  disableTypeScriptGeneration: true,
});
