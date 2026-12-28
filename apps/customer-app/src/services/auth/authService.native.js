/**
 * Native (Android / iOS) authentication service.
 *
 * Uses @react-native-firebase/app + @react-native-firebase/auth (native Firebase
 * SDKs) for:
 *   - Phone OTP: native SMS verification via signInWithPhoneNumber + confirm(code).
 *   - Google sign-in: native Google account picker via
 *     @react-native-google-signin/google-signin -> real Google idToken -> Firebase
 *     GoogleAuthProvider.credential(idToken) + signInWithCredential.
 *
 * IMPORTANT (honest platform note):
 * Standard Expo Go does NOT bundle Firebase or Google Sign-In native code.
 * Native auth therefore requires a development build (`npx expo run:android` /
 * `npx expo run:ios` after `npx expo prebuild`, or EAS Build — expo-dev-client is
 * already installed) plus google-services.json / GoogleService-Info.plist.
 * If native modules are missing (e.g. inside Expo Go), we NEVER fake a login —
 * we throw `auth/native-module-missing` / `auth/native-google-module-missing`
 * with clear instructions.
 *
 * Metro resolves this file on Android/iOS only (web uses authService.web.js).
 */
import { Platform, TurboModuleRegistry } from 'react-native';
import { authConfig } from '../../config/authConfig';
import {
  mapFirebaseUserToSessionUser,
  resolveEmulatorUrlForPlatform,
} from '../../utils/authHelpers';
import {
  isValidOtpCode,
  normalizePhoneToE164,
} from '@savimane/validation';

let rnfbAuthModule = null;
let authInstance = null;
let emulatorConnected = false;
let activeConfirmationResult = null;
let lastSentE164Phone = null;
let latestRawUser = null;
let googleSigninLib = null;
let googleConfigured = false;

function checkNativeFirebaseModules() {
  try {
    const appModule = TurboModuleRegistry.get('NativeRNFBTurboApp');
    const authModule = TurboModuleRegistry.get('NativeRNFBTurboAuth');
    return Boolean(appModule && authModule);
  } catch (e) {
    return false;
  }
}

function checkNativeGoogleModule() {
  try {
    return Boolean(TurboModuleRegistry.get('RNGoogleSignin'));
  } catch (e) {
    return false;
  }
}

/**
 * Lazy-loads Google Sign-In ONLY after confirming the native TurboModule exists.
 * (The package calls TurboModuleRegistry.getEnforcing at import time, which
 * would throw in Expo Go if imported at the top level.)
 */
function getGoogleSigninLib() {
  if (!checkNativeGoogleModule()) {
    const err = new Error('Native Google Sign-In module is not linked.');
    err.code = 'auth/native-google-module-missing';
    throw err;
  }
  if (!googleSigninLib) {
    try {
      googleSigninLib = require('@react-native-google-signin/google-signin');
    } catch (e) {
      const err = new Error(e?.message || 'Could not load Google Sign-In.');
      err.code = 'auth/native-google-module-missing';
      throw err;
    }
  }
  return googleSigninLib;
}

function ensureNativeAuth() {
  if (!authConfig.isConfigured) {
    const err = new Error('Firebase auth is not configured.');
    err.code = 'auth/unconfigured';
    throw err;
  }

  if (!checkNativeFirebaseModules()) {
    const err = new Error('Native Firebase Auth module is not registered.');
    err.code = 'auth/native-module-missing';
    throw err;
  }

  if (!rnfbAuthModule) {
    try {
      rnfbAuthModule = require('@react-native-firebase/auth');
    } catch (e) {
      const err = new Error(
        e && e.message ? e.message : 'Failed to load Firebase native module.'
      );
      err.code = 'auth/native-module-missing';
      throw err;
    }
  }

  if (!authInstance) {
    authInstance = rnfbAuthModule.getAuth();
  }

  if (authConfig.mode === 'emulator' && !emulatorConnected) {
    const emulatorUrl = resolveEmulatorUrlForPlatform(
      authConfig.emulatorUrl,
      Platform.OS
    );
    // Note: Android emulator reaches host 127.0.0.1 via 10.0.2.2 automatically.
    rnfbAuthModule.connectAuthEmulator(authInstance, emulatorUrl, {
      disableWarnings: true,
    });
    if (authInstance.settings) {
      authInstance.settings.appVerificationDisabledForTesting = true;
    }
    emulatorConnected = true;
  }

  return authInstance;
}

export function getAuthRuntimeInfo() {
  return {
    mode: authConfig.mode,
    isConfigured: authConfig.isConfigured,
    projectId: authConfig.projectId,
    emulatorUrl: resolveEmulatorUrlForPlatform(
      authConfig.emulatorUrl,
      Platform.OS
    ),
    platform: Platform.OS,
    sdkLabel: 'React Native Firebase (native SDK)',
    nativeFirebaseReady: checkNativeFirebaseModules(),
  };
}

export function subscribeAuthState(onChange) {
  // Never block Splash if Firebase isn't configured or native modules aren't linked.
  if (!authConfig.isConfigured || !checkNativeFirebaseModules()) {
    const timer = setTimeout(() => onChange(null, null), 0);
    return () => clearTimeout(timer);
  }

  const auth = ensureNativeAuth();
  return rnfbAuthModule.onAuthStateChanged(auth, (rawUser) => {
    latestRawUser = rawUser || null;
    const sessionUser = rawUser
      ? mapFirebaseUserToSessionUser(
          rawUser,
          rawUser.phoneNumber ? 'phone' : null
        )
      : null;
    onChange(sessionUser, rawUser);
  });
}

export async function sendPhoneOtp(phoneInput) {
  const e164Phone = normalizePhoneToE164(phoneInput);
  if (!e164Phone) {
    const err = new Error('Invalid phone number.');
    err.code = 'auth/invalid-phone-number';
    throw err;
  }

  const auth = ensureNativeAuth();
  // Native SDKs own SMS verification & app verification (Play Integrity / reCAPTCHA).
  const confirmationResult = await rnfbAuthModule.signInWithPhoneNumber(
    auth,
    e164Phone
  );
  activeConfirmationResult = confirmationResult;
  lastSentE164Phone = e164Phone;
  return {
    e164Phone,
    verificationId:
      confirmationResult.verificationId || `native-${Date.now()}`,
  };
}

export async function confirmPhoneOtp(codeInput) {
  const code = String(codeInput || '').trim();
  if (!isValidOtpCode(code)) {
    const err = new Error('OTP must be 6 digits.');
    err.code = 'auth/missing-verification-code';
    throw err;
  }

  if (!activeConfirmationResult) {
    const err = new Error('No active OTP confirmation session.');
    err.code = 'auth/missing-verification-id';
    throw err;
  }

  const credential = await activeConfirmationResult.confirm(code);
  const rawUser = credential.user;
  latestRawUser = rawUser;
  const idToken =
    rawUser && rawUser.getIdToken
      ? await rawUser.getIdToken().catch(() => null)
      : null;
  activeConfirmationResult = null;
  return {
    user: mapFirebaseUserToSessionUser(rawUser, 'phone'),
    idToken,
  };
}

function mapNativeGoogleError(err) {
  const code = String(err?.code || '');
  const mapped = new Error(err?.message || 'Google sign-in failed.');

  if (
    code === 'SIGN_IN_CANCELLED' ||
    code === '-5' ||
    /cancel/i.test(err?.message || '')
  ) {
    mapped.code = 'auth/popup-closed-by-user';
  } else if (code === 'PLAY_SERVICES_NOT_AVAILABLE') {
    mapped.code = 'auth/google-signin-unavailable';
  } else if (code === 'NETWORK_ERROR' || /network/i.test(err?.message || '')) {
    mapped.code = 'auth/network-request-failed';
  } else if (code.startsWith('auth/')) {
    mapped.code = code;
  } else {
    mapped.code = code ? `auth/${code}` : 'auth/google-signin-failed';
  }
  return mapped;
}

export async function signInWithGoogle() {
  const auth = ensureNativeAuth();
  const { GoogleSignin, statusCodes } = getGoogleSigninLib();

  if (!googleConfigured) {
    GoogleSignin.configure({
      // webClientId is required on Android to obtain an ID token whose audience
      // Firebase accepts. On iOS, GIDClientID from GoogleService-Info.plist is used
      // automatically, and passing webClientId also links tokens to Firebase.
      ...(authConfig.googleWebClientId
        ? { webClientId: authConfig.googleWebClientId }
        : {}),
      offlineAccess: false,
    });
    googleConfigured = true;
  }

  try {
    if (Platform.OS === 'android') {
      await GoogleSignin.hasPlayServices({
        showPlayServicesUpdateDialog: true,
      });
    }

    const response = await GoogleSignin.signIn();
    if (response.type === 'cancelled') {
      const cancelErr = new Error('Google sign-in was cancelled.');
      cancelErr.code = 'auth/popup-closed-by-user';
      throw cancelErr;
    }

    const idToken = response?.data?.idToken;
    if (!idToken) {
      const noTokenErr = new Error('Google did not return an ID token.');
      noTokenErr.code = 'auth/missing-google-id-token';
      throw noTokenErr;
    }

    const credential = rnfbAuthModule.GoogleAuthProvider.credential(
      idToken,
      response?.data?.accessToken || null
    );
    const userCredential = await rnfbAuthModule.signInWithCredential(
      auth,
      credential
    );
    const rawUser = userCredential.user || auth.currentUser;
    latestRawUser = rawUser;
    const firebaseIdToken =
      rawUser && rawUser.getIdToken
        ? await rawUser.getIdToken().catch(() => null)
        : null;

    return {
      user: mapFirebaseUserToSessionUser(rawUser, 'google.com'),
      idToken: firebaseIdToken,
    };
  } catch (err) {
    // Re-throw our own typed errors untouched.
    if (err && err.code && String(err.code).startsWith('auth/')) {
      throw err;
    }
    if (statusCodes && err && err.code === statusCodes.SIGN_IN_CANCELLED) {
      const cancelErr = new Error('Google sign-in was cancelled.');
      cancelErr.code = 'auth/popup-closed-by-user';
      throw cancelErr;
    }
    throw mapNativeGoogleError(err);
  }
}

export async function signOutCurrentUser() {
  activeConfirmationResult = null;
  lastSentE164Phone = null;
  const auth = ensureNativeAuth();

  // Best-effort sign out of Google so next sign-in shows the account picker.
  try {
    if (checkNativeGoogleModule()) {
      const { GoogleSignin } = getGoogleSigninLib();
      await GoogleSignin.signOut().catch(() => {});
    }
  } catch (e) {
    // Google session cleanup failure must not block Firebase signOut.
  }

  await rnfbAuthModule.signOut(auth);
  latestRawUser = null;
}

export async function updateDisplayName(displayName) {
  const cleanName = String(displayName || '').trim();
  const auth = ensureNativeAuth();
  const current = auth.currentUser || latestRawUser;
  if (!current) return cleanName;

  if (typeof current.updateProfile === 'function') {
    const updated = await current.updateProfile({ displayName: cleanName });
    latestRawUser = updated || current;
  } else {
    await rnfbAuthModule.updateProfile(current, { displayName: cleanName });
    latestRawUser = auth.currentUser || current;
  }
  return cleanName;
}

export async function getFreshIdToken(forceRefresh = false) {
  try {
    const auth = ensureNativeAuth();
    const current = auth.currentUser || latestRawUser;
    if (!current || !current.getIdToken) return null;
    return await current.getIdToken(forceRefresh);
  } catch (e) {
    return null;
  }
}
