/**
 * Web authentication service — uses the official Firebase Web SDK (firebase/auth).
 *
 * - Phone OTP: real SMS via Firebase Phone Authentication (RecaptchaVerifier +
 *   signInWithPhoneNumber + confirmationResult.confirm(code)).
 * - Google: real Google OAuth popup via signInWithPopup + GoogleAuthProvider.
 * - Emulator mode: if EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL is set, connects to
 *   Google's local Firebase Auth Emulator (real OTP verification logic, real
 *   ID tokens, zero SMS cost).
 * - Unconfigured mode: never fakes a login. Throws a clear setup-required error.
 *
 * Metro resolves this file on `Platform.OS === 'web'` only (see authService.native.js).
 */
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  updateProfile,
  connectAuthEmulator,
} from 'firebase/auth';
import { authConfig } from '../../config/authConfig';
import { mapFirebaseUserToSessionUser } from '../../utils/authHelpers';
import {
  isValidOtpCode,
  normalizePhoneToE164,
} from '@savimane/validation';

const RECAPTCHA_CONTAINER_ID = 'recaptcha-container';

let firebaseApp = null;
let authInstance = null;
let emulatorConnected = false;
let persistencePromise = null;
let activeRecaptchaVerifier = null;
let activeConfirmationResult = null;
let lastSentE164Phone = null;
let latestRawUser = null;

function getRecaptchaContainer() {
  if (typeof document === 'undefined') return RECAPTCHA_CONTAINER_ID;
  let el = document.getElementById(RECAPTCHA_CONTAINER_ID);
  if (!el) {
    // Defensive fallback if LoginScreen hasn't mounted its hidden View yet.
    el = document.createElement('div');
    el.id = RECAPTCHA_CONTAINER_ID;
    el.style.position = 'fixed';
    el.style.bottom = '0px';
    el.style.right = '0px';
    document.body.appendChild(el);
  }
  return RECAPTCHA_CONTAINER_ID;
}

function clearActiveVerifier() {
  if (activeRecaptchaVerifier) {
    try {
      activeRecaptchaVerifier.clear();
    } catch (e) {
      // Already cleared — safe to ignore.
    }
    activeRecaptchaVerifier = null;
  }
}

function ensureAuth() {
  if (!authConfig.isConfigured || !authConfig.firebaseOptions) {
    const err = new Error('Firebase auth is not configured.');
    err.code = 'auth/unconfigured';
    throw err;
  }

  if (!firebaseApp) {
    firebaseApp =
      getApps().length > 0
        ? getApp()
        : initializeApp(authConfig.firebaseOptions);
  }

  if (!authInstance) {
    authInstance = getAuth(firebaseApp);
    authInstance.languageCode = 'en';
  }

  if (authConfig.mode === 'emulator' && !emulatorConnected) {
    connectAuthEmulatorSafe(authInstance, authConfig.emulatorUrl);
    emulatorConnected = true;
  }

  return authInstance;
}

function connectAuthEmulatorSafe(instance, url) {
  connectAuthEmulator(instance, url, { disableWarnings: true });
  // In local emulator mode only, Firebase's own test setting avoids loading the
  // external reCAPTCHA script. OTP codes are STILL generated & verified by Firebase.
  instance.settings.appVerificationDisabledForTesting = true;
}

function ensurePersistence(auth) {
  if (!persistencePromise) {
    persistencePromise = setPersistence(auth, browserLocalPersistence).catch(
      (err) => {
        persistencePromise = null;
        throw err;
      }
    );
  }
  return persistencePromise;
}

export function getAuthRuntimeInfo() {
  return {
    mode: authConfig.mode,
    isConfigured: authConfig.isConfigured,
    projectId: authConfig.projectId,
    emulatorUrl: authConfig.emulatorUrl,
    platform: 'web',
    sdkLabel: 'Firebase Web SDK',
    nativeFirebaseReady: true,
  };
}

export function subscribeAuthState(onChange) {
  if (!authConfig.isConfigured) {
    const timer = setTimeout(() => onChange(null, null), 0);
    return () => clearTimeout(timer);
  }

  const auth = ensureAuth();
  ensurePersistence(auth).catch(() => {
    // Persistence falls back to session default if browser blocks localStorage.
  });

  return onAuthStateChanged(
    auth,
    (rawUser) => {
      latestRawUser = rawUser || null;
      const sessionUser = rawUser
        ? mapFirebaseUserToSessionUser(rawUser, rawUser.phoneNumber ? 'phone' : null)
        : null;
      onChange(sessionUser, rawUser);
    },
    () => {
      latestRawUser = null;
      onChange(null, null);
    }
  );
}

export async function sendPhoneOtp(phoneInput) {
  const e164Phone = normalizePhoneToE164(phoneInput);
  if (!e164Phone) {
    const err = new Error('Invalid phone number.');
    err.code = 'auth/invalid-phone-number';
    throw err;
  }

  const auth = ensureAuth();
  await ensurePersistence(auth);
  clearActiveVerifier();

  // Recreate a fresh invisible reCAPTCHA verifier per SMS request.
  const verifier = new RecaptchaVerifier(
    auth,
    getRecaptchaContainer(),
    {
      size: 'invisible',
      callback: () => {},
      'expired-callback': () => {},
    }
  );
  activeRecaptchaVerifier = verifier;

  try {
    const confirmationResult = await signInWithPhoneNumber(
      auth,
      e164Phone,
      verifier
    );
    activeConfirmationResult = confirmationResult;
    lastSentE164Phone = e164Phone;
    return {
      e164Phone,
      verificationId: confirmationResult.verificationId || `web-${Date.now()}`,
    };
  } catch (err) {
    clearActiveVerifier();
    throw err;
  }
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

  try {
    const credential = await activeConfirmationResult.confirm(code);
    const rawUser = credential.user;
    latestRawUser = rawUser;
    const idToken = rawUser.getIdToken
      ? await rawUser.getIdToken().catch(() => null)
      : null;
    activeConfirmationResult = null;
    return {
      user: mapFirebaseUserToSessionUser(rawUser, 'phone'),
      idToken,
    };
  } catch (err) {
    throw err;
  }
}

export async function signInWithGoogle() {
  const auth = ensureAuth();
  await ensurePersistence(auth);

  const provider = new GoogleAuthProvider();
  provider.addScope('profile');
  provider.addScope('email');
  provider.setCustomParameters({ prompt: 'select_account' });

  const credential = await signInWithPopup(auth, provider);
  const rawUser = credential.user;
  latestRawUser = rawUser;
  const idToken = rawUser.getIdToken
    ? await rawUser.getIdToken().catch(() => null)
    : null;
  return {
    user: mapFirebaseUserToSessionUser(rawUser, 'google.com'),
    idToken,
  };
}

export async function signOutCurrentUser() {
  clearActiveVerifier();
  activeConfirmationResult = null;
  lastSentE164Phone = null;
  const auth = ensureAuth();
  await signOut(auth);
  latestRawUser = null;
}

export async function updateDisplayName(displayName) {
  const cleanName = String(displayName || '').trim();
  const auth = ensureAuth();
  const current = auth.currentUser || latestRawUser;
  if (!current) {
    return cleanName;
  }
  await updateProfile(current, { displayName: cleanName });
  latestRawUser = auth.currentUser || current;
  return cleanName;
}

export async function getFreshIdToken(forceRefresh = false) {
  const auth = ensureAuth();
  const current = auth.currentUser || latestRawUser;
  if (!current || !current.getIdToken) return null;
  try {
    return await current.getIdToken(forceRefresh);
  } catch (e) {
    return null;
  }
}
