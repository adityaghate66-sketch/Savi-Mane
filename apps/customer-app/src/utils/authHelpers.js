const {
  AUTH_PROVIDERS,
  DEFAULT_COUNTRY_CODE,
} = require('@savimane/constants');
const {
  isValidE164Phone,
  normalizePhoneToE164,
  formatPhoneForDisplay,
} = require('@savimane/validation');

/**
 * Pure helper functions for Stage 2 authentication.
 * This file is CommonJS and has NO React Native / Firebase imports, so it can be
 * unit-tested directly with `node --test` and also bundled by Metro.
 */

/**
 * Parses raw environment-like object into a clean Firebase config object.
 */
function parseFirebaseEnv(env = {}) {
  const clean = (value) =>
    typeof value === 'string' && value.trim() ? value.trim() : '';

  let emulatorUrl = clean(env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL);
  if (emulatorUrl) {
    emulatorUrl = emulatorUrl.replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(emulatorUrl)) {
      emulatorUrl = '';
    }
  }

  return {
    apiKey: clean(env.EXPO_PUBLIC_FIREBASE_API_KEY),
    authDomain: clean(env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN),
    projectId: clean(env.EXPO_PUBLIC_FIREBASE_PROJECT_ID),
    appId: clean(env.EXPO_PUBLIC_FIREBASE_APP_ID),
    messagingSenderId: clean(env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID),
    storageBucket: clean(env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET),
    measurementId: clean(env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID),
    googleWebClientId: clean(env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID),
    googleAndroidClientId: clean(env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID),
    googleIosClientId: clean(env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID),
    emulatorUrl,
  };
}

/**
 * Decides whether auth runs in 'live' Firebase, local 'emulator', or 'unconfigured'.
 *
 * - Emulator mode works even without a Firebase cloud project: if emulatorUrl is
 *   set and projectId is missing, we use the local demo project id 'demo-savimane'.
 * - Live mode requires the 4 core Firebase web config fields.
 */
function resolveAuthConfig(env = {}) {
  const parsed = parseFirebaseEnv(env);
  const requiredLiveFields = [
    ['EXPO_PUBLIC_FIREBASE_API_KEY', parsed.apiKey],
    ['EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN', parsed.authDomain],
    ['EXPO_PUBLIC_FIREBASE_PROJECT_ID', parsed.projectId],
    ['EXPO_PUBLIC_FIREBASE_APP_ID', parsed.appId],
  ];
  const missingKeys = requiredLiveFields
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (parsed.emulatorUrl) {
    return {
      mode: 'emulator',
      isConfigured: true,
      projectId: parsed.projectId || 'demo-savimane',
      emulatorUrl: parsed.emulatorUrl,
      missingKeys: [],
      firebaseOptions: {
        apiKey: parsed.apiKey || 'demo-savimane-local-api-key',
        authDomain: parsed.authDomain || '127.0.0.1',
        projectId: parsed.projectId || 'demo-savimane',
        appId: parsed.appId || '1:000000000000:web:0000000000000000',
        messagingSenderId: parsed.messagingSenderId || '000000000000',
      },
      googleWebClientId: parsed.googleWebClientId,
      googleAndroidClientId: parsed.googleAndroidClientId,
      googleIosClientId: parsed.googleIosClientId,
    };
  }

  if (missingKeys.length === 0) {
    return {
      mode: 'live',
      isConfigured: true,
      projectId: parsed.projectId,
      emulatorUrl: '',
      missingKeys: [],
      firebaseOptions: {
        apiKey: parsed.apiKey,
        authDomain: parsed.authDomain,
        projectId: parsed.projectId,
        appId: parsed.appId,
        ...(parsed.messagingSenderId
          ? { messagingSenderId: parsed.messagingSenderId }
          : {}),
        ...(parsed.storageBucket
          ? { storageBucket: parsed.storageBucket }
          : {}),
        ...(parsed.measurementId
          ? { measurementId: parsed.measurementId }
          : {}),
      },
      googleWebClientId: parsed.googleWebClientId,
      googleAndroidClientId: parsed.googleAndroidClientId,
      googleIosClientId: parsed.googleIosClientId,
    };
  }

  return {
    mode: 'unconfigured',
    isConfigured: false,
    projectId: parsed.projectId || '',
    emulatorUrl: '',
    missingKeys,
    firebaseOptions: null,
    googleWebClientId: parsed.googleWebClientId,
    googleAndroidClientId: parsed.googleAndroidClientId,
    googleIosClientId: parsed.googleIosClientId,
  };
}

/**
 * Combines the country-code box (e.g. '+91') and the phone input into E.164.
 * If the user typed a full international number starting with '+', that wins.
 */
function buildE164FromLocalInput(
  countryCode,
  localInput,
  fallbackCountryCode = DEFAULT_COUNTRY_CODE
) {
  if (typeof localInput !== 'string') return '';
  const trimmed = localInput.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) {
    return normalizePhoneToE164(trimmed, fallbackCountryCode);
  }
  const ccDigits = String(countryCode || fallbackCountryCode).replace(/\D/g, '');
  if (!ccDigits) {
    return normalizePhoneToE164(trimmed, fallbackCountryCode);
  }
  let localDigits = trimmed.replace(/\D/g, '');
  const alreadyHasCountryCode =
    localDigits.length === ccDigits.length + 10 &&
    localDigits.startsWith(ccDigits);

  let fullDigits = localDigits;
  if (!alreadyHasCountryCode) {
    // Strip local trunk '0' (e.g. 09876543210 -> 9876543210) before adding CC.
    if (localDigits.length === 11 && localDigits.startsWith('0')) {
      localDigits = localDigits.slice(1);
    }
    fullDigits = `${ccDigits}${localDigits}`;
  }
  return normalizePhoneToE164(`+${fullDigits}`, fallbackCountryCode);
}

/**
 * Friendly, beginner-readable messages for real Firebase Auth error codes.
 * Never swallows errors silently: returns the code + clear next action.
 */
function mapFirebaseAuthError(error) {
  const rawCode = (error && (error.code || error.errorCode)) || '';
  const rawMessage = (error && error.message) || '';
  // Firebase JS SDK codes look like "auth/invalid-phone-number" OR messages like
  // "Firebase: Error (auth/invalid-phone-number)." Extract the inner auth/... code.
  const codeMatch = String(rawCode).match(/auth\/[a-z0-9-]+/i);
  const messageMatch = String(rawMessage).match(/auth\/[a-z0-9-]+/i);
  const innerMatch = codeMatch || messageMatch;
  const normalizedRaw = String(rawCode);
  const code = innerMatch
    ? innerMatch[0]
    : normalizedRaw.replace(/^firebase:/, '').split(' ')[0];

  const table = {
    'auth/invalid-phone-number': {
      message:
        'Please enter a valid mobile number (10 digits for India, or include +country code).',
      target: 'phone',
      canRetry: true,
    },
    'auth/missing-phone-number': {
      message: 'Please enter your mobile number to receive an OTP.',
      target: 'phone',
      canRetry: true,
    },
    'auth/invalid-verification-code': {
      message:
        'Incorrect OTP. Please check the 6-digit code and try again (or tap Resend).',
      target: 'otp',
      canRetry: true,
    },
    'auth/missing-verification-code': {
      message: 'Please enter the 6-digit OTP sent to your phone.',
      target: 'otp',
      canRetry: true,
    },
    'auth/code-expired':
      {
        message: 'This OTP has expired. Tap Resend OTP to get a fresh code.',
        target: 'otp',
        canRetry: true,
      },
    'auth/session-expired': {
      message:
        'Your OTP session expired. Please go back and request a new OTP.',
      target: 'otp',
      canRetry: true,
    },
    'auth/missing-verification-id': {
      message:
        'Your OTP session is no longer active (for example after a page reload). Please go back and request a new OTP.',
      target: 'otp',
      canRetry: true,
    },
    'auth/invalid-verification-id': {
      message:
        'We could not match this OTP session. Please request a new OTP.',
      target: 'otp',
      canRetry: true,
    },
    'auth/too-many-requests': {
      message:
        'Too many attempts from this device. Please wait a few minutes before trying again.',
      target: 'form',
      canRetry: true,
    },
    'auth/quota-exceeded': {
      message:
        'Firebase SMS quota for this project has been reached. Check your Firebase Console usage or use the local emulator for testing.',
      target: 'form',
      canRetry: true,
    },
    'auth/network-request-failed': {
      message:
        'Network error. Please check your internet connection (and make sure the emulator is running in emulator mode), then try again.',
      target: 'form',
      canRetry: true,
    },
    'auth/popup-closed-by-user': {
      message: 'Google sign-in was closed before finishing. Tap Continue with Google to try again.',
      target: 'google',
      canRetry: true,
    },
    'auth/cancelled-popup-request': {
      message: 'Google sign-in was cancelled. Please try again once.',
      target: 'google',
      canRetry: true,
    },
    'auth/popup-blocked': {
      message:
        'Your browser blocked the Google sign-in popup. Allow popups for this site and tap Continue with Google again.',
      target: 'google',
      canRetry: true,
    },
    'auth/operation-not-allowed': {
      message:
        'This sign-in method is not enabled in your Firebase project. Enable Phone or Google under Firebase Console → Authentication → Sign-in method.',
      target: 'form',
      canRetry: true,
    },
    'auth/unauthorized-domain': {
      message:
        'This domain is not authorised for Google sign-in. Add localhost (or your domain) under Firebase Console → Authentication → Settings → Authorized domains.',
      target: 'google',
      canRetry: true,
    },
    'auth/account-exists-with-different-credential': {
      message:
        'An account already exists with the same email but a different sign-in method. Try signing in with the method you used earlier.',
      target: 'google',
      canRetry: true,
    },
    'auth/user-disabled': {
      message:
        'This user account has been disabled. Contact SaviMane support for help.',
      target: 'form',
      canRetry: false,
    },
    'auth/credential-already-in-use': {
      message:
        'This Google account is already linked to another SaviMane user.',
      target: 'google',
      canRetry: true,
    },
    'auth/invalid-api-key': {
      message:
        'The Firebase API key in your configuration is invalid. Check EXPO_PUBLIC_FIREBASE_API_KEY in apps/customer-app/.env.',
      target: 'form',
      canRetry: false,
    },
    'auth/app-not-authorized': {
      message:
        'This app is not authorised for Firebase Phone Auth. Check that your Android/iOS app package and SHA-1 fingerprints are registered in Firebase Console.',
      target: 'form',
      canRetry: true,
    },
    'auth/captcha-check-failed': {
      message:
        'The security check (reCAPTCHA) failed. Please try again, or check your browser network.',
      target: 'phone',
      canRetry: true,
    },
    'auth/unconfigured': {
      message:
        'Firebase is not configured yet. Copy apps/customer-app/.env.example to .env and add your Firebase keys (or enable the local Firebase Auth Emulator), then restart Expo.',
      target: 'form',
      canRetry: false,
    },
    'auth/native-module-missing': {
      message:
        'Firebase native module is not in this app build. Standard Expo Go does not include Firebase native code — run a development build (`npx expo run:android` or `npx expo run:ios`) or test on Web.',
      target: 'form',
      canRetry: false,
    },
    'auth/missing-google-client-id': {
      message:
        'Missing Google Web client ID for native sign-in. Copy the Web client ID from Firebase Console → Authentication → Sign-in method → Google (or from google-services.json client_type 3) into EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in apps/customer-app/.env. (Or run npm run firebase:setup to fill it automatically.)',
      target: 'google',
      canRetry: false,
    },
    'auth/missing-google-id-token': {
      message:
        'Google sign-in succeeded but did not return an ID token. Set EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID (Web client ID) and make sure your Android SHA-1 fingerprint is added in Firebase Console.',
      target: 'google',
      canRetry: true,
    },
    'auth/google-signin-unavailable': {
      message:
        'Google Play Services is not available or out of date on this device/emulator. Update Google Play Services and try again.',
      target: 'google',
      canRetry: true,
    },
    'auth/native-google-module-missing': {
      message:
        'Native Google Sign-In module is missing in this build. Build a development build with `npx expo run:android` (needs google-services.json) or `npx expo run:ios` (needs GoogleService-Info.plist).',
      target: 'google',
      canRetry: false,
    },
    'auth/emulator-only-feature': {
      message:
        'Fetching codes automatically only works with the local Firebase Auth Emulator. In live mode, please check the SMS sent to your phone.',
      target: 'otp',
      canRetry: false,
    },
    'auth/missing-client-identifier': {
      message:
        'Missing app verification identifier. Please retry phone verification.',
      target: 'phone',
      canRetry: true,
    },
  };

  if (table[code]) {
    return { code: code || 'auth/unknown', canRetry: true, ...table[code] };
  }

  if (code.startsWith('auth/')) {
    return {
      code,
      message: `Firebase sign-in error (${code}). Please try again or check your Firebase Console settings.`,
      target: 'form',
      canRetry: true,
    };
  }

  return {
    code: code || 'auth/unknown',
    message:
      (error && error.message) ||
      'Something went wrong during sign-in. Please try again.',
    target: 'form',
    canRetry: true,
  };
}

/**
 * Normalizes a Firebase User object (from either firebase/auth JS SDK or
 * @react-native-firebase/auth) into a small plain object safe for Zustand state.
 */
function mapFirebaseUserToSessionUser(rawUser, fallbackProviderId = null) {
  if (!rawUser || !rawUser.uid) return null;

  const providerData = Array.isArray(rawUser.providerData)
    ? rawUser.providerData
    : [];
  const providers = providerData
    .map((p) => p && p.providerId)
    .filter(Boolean);
  if (providers.length === 0 && fallbackProviderId) {
    providers.push(fallbackProviderId);
  }

  const primaryProvider =
    rawUser.providerId && rawUser.providerId !== 'firebase'
      ? rawUser.providerId
      : providers[0] ||
        (rawUser.phoneNumber
          ? AUTH_PROVIDERS.PHONE
          : rawUser.email
            ? AUTH_PROVIDERS.GOOGLE
            : fallbackProviderId);

  const firstProviderProfile = providerData[0] || {};

  return {
    uid: String(rawUser.uid),
    displayName: rawUser.displayName || firstProviderProfile.displayName || null,
    email: rawUser.email || firstProviderProfile.email || null,
    phoneNumber: rawUser.phoneNumber || null,
    photoURL: rawUser.photoURL || firstProviderProfile.photoURL || null,
    providerId: primaryProvider || AUTH_PROVIDERS.PHONE,
    providers,
    isAnonymous: Boolean(rawUser.isAnonymous),
  };
}

function maskPhoneNumber(e164Phone) {
  if (!isValidE164Phone(e164Phone)) return e164Phone || '';
  const digits = e164Phone.slice(1);
  const last4 = digits.slice(-4);
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ••••• •${last4}`;
  }
  return `+${digits.slice(0, 2)} •••• ${last4}`;
}

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'SM';
  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function getAuthDisplayDetails(sessionUser, profileNameOverride) {
  if (!sessionUser) {
    return {
      title: profileNameOverride || 'Guest User',
      subtitle: 'Browsing as guest — log in to sync your account',
      initials: getInitials(profileNameOverride || 'Guest User'),
      providerLabel: 'Guest mode (not signed in)',
      formattedPhone: '',
      isPhoneUser: false,
      isGoogleUser: false,
    };
  }

  const isPhoneUser = Boolean(sessionUser.phoneNumber) ||
    sessionUser.providerId === AUTH_PROVIDERS.PHONE;
  const isGoogleUser = sessionUser.providers.includes(AUTH_PROVIDERS.GOOGLE) ||
    sessionUser.providerId === AUTH_PROVIDERS.GOOGLE;

  const formattedPhone = sessionUser.phoneNumber
    ? formatPhoneForDisplay(sessionUser.phoneNumber)
    : '';

  const title =
    profileNameOverride ||
    sessionUser.displayName ||
    (formattedPhone ? `Foodie (${formattedPhone.slice(-5)})` : 'SaviMane Member');

  const subtitle =
    sessionUser.email ||
    formattedPhone ||
    (sessionUser.uid ? `Account ID: ${sessionUser.uid.slice(0, 8)}…` : '');

  const providerLabel = isGoogleUser
    ? 'Signed in with Google'
    : isPhoneUser
      ? 'Signed in with Phone OTP'
      : 'Signed in';

  return {
    title,
    subtitle,
    initials: getInitials(sessionUser.displayName || profileNameOverride || (sessionUser.email ? sessionUser.email.split('@')[0] : formattedPhone.slice(-2))),
    providerLabel,
    formattedPhone,
    isPhoneUser,
    isGoogleUser,
  };
}

/**
 * Finds the newest real OTP code generated by the Firebase Auth Emulator for a
 * phone number from the emulator's official REST response.
 *
 * Response shape: { verificationCodes: [{ code, phoneNumber, sessionInfo }] }
 */
function findLatestVerificationCode(
  emulatorResponse,
  e164Phone,
  sessionInfo = null
) {
  const list =
    emulatorResponse && Array.isArray(emulatorResponse.verificationCodes)
      ? emulatorResponse.verificationCodes
      : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const entry = list[i];
    if (
      entry &&
      entry.phoneNumber === e164Phone &&
      typeof entry.code === 'string' &&
      (!sessionInfo || entry.sessionInfo === sessionInfo)
    ) {
      return entry.code;
    }
  }
  return null;
}

/**
 * Resolves the local emulator URL for a given platform.
 * The Android emulator cannot reach the host computer's 127.0.0.1 directly —
 * Android reserves 10.0.2.2 as the alias to host loopback.
 */
function resolveEmulatorUrlForPlatform(emulatorUrl, platform) {
  if (!emulatorUrl) return '';
  if (platform !== 'android') return emulatorUrl;
  return emulatorUrl
    .replace(/^http:\/\/127\.0\.0\.1(?=:)/i, 'http://10.0.2.2')
    .replace(/^http:\/\/localhost(?=:)/i, 'http://10.0.2.2');
}

/**
 * Extracts the Web OAuth client ID (client_type === 3) from a parsed
 * google-services.json file. Returns '' when not present.
 */
function findGoogleWebClientIdInGoogleServices(googleServicesJson) {
  if (!googleServicesJson || typeof googleServicesJson !== 'object') return '';
  const clients = Array.isArray(googleServicesJson.client)
    ? googleServicesJson.client
    : [];
  for (const c of clients) {
    const oauthClients = c && c.oauth_client;
    if (!Array.isArray(oauthClients)) continue;
    for (const oc of oauthClients) {
      if (oc && oc.client_type === 3 && oc.client_id) {
        return String(oc.client_id);
      }
    }
  }
  return '';
}

/**
 * Maps an optional returnTo route name to a safe Main bottom-tab screen.
 * Defaults to HomeTab so users never get stranded after login.
 */
function getPostLoginTabName(returnTo) {
  if (returnTo === 'ProfileTab' || returnTo === 'Profile') return 'ProfileTab';
  if (returnTo === 'PlansTab' || returnTo === 'Plans') return 'PlansTab';
  if (returnTo === 'MenuTab' || returnTo === 'Menu') return 'MenuTab';
  return 'HomeTab';
}

module.exports = {
  parseFirebaseEnv,
  resolveAuthConfig,
  buildE164FromLocalInput,
  mapFirebaseAuthError,
  mapFirebaseUserToSessionUser,
  maskPhoneNumber,
  getAuthDisplayDetails,
  findLatestVerificationCode,
  getPostLoginTabName,
  resolveEmulatorUrlForPlatform,
  findGoogleWebClientIdInGoogleServices,
};
