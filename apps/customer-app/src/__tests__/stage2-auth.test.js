const test = require('node:test');
const assert = require('node:assert/strict');

const {
  AUTH_PROVIDERS,
  DEFAULT_COUNTRY_CODE,
  OTP_CONFIG,
} = require('@savimane/constants');
const {
  isValidE164Phone,
  isValidOtpCode,
  normalizePhoneToE164,
  formatPhoneForDisplay,
} = require('@savimane/validation');

const {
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
} = require('../utils/authHelpers');

test('Stage 2 constants expose auth providers and OTP rules', () => {
  assert.equal(AUTH_PROVIDERS.PHONE, 'phone');
  assert.equal(AUTH_PROVIDERS.GOOGLE, 'google.com');
  assert.equal(DEFAULT_COUNTRY_CODE, '+91');
  assert.equal(OTP_CONFIG.LENGTH, 6);
  assert.ok(OTP_CONFIG.RESEND_COOLDOWN_SECONDS >= 10);
});

test('E.164 validation accepts valid international numbers and rejects bad ones', () => {
  assert.equal(isValidE164Phone('+919876543210'), true);
  assert.equal(isValidE164Phone('+14155552671'), true);
  assert.equal(isValidE164Phone('919876543210'), false); // missing +
  assert.equal(isValidE164Phone('+919876'), false); // too short (<8 digits)
  assert.equal(isValidE164Phone('+91987654321012345'), false); // too long (>15)
  assert.equal(isValidE164Phone('+019876543210'), false); // leading 0 after +
  assert.equal(isValidE164Phone(''), false);
  assert.equal(isValidE164Phone(null), false);
});

test('normalizePhoneToE164 converts Indian local and international inputs', () => {
  assert.equal(normalizePhoneToE164('98765 43210'), '+919876543210');
  assert.equal(normalizePhoneToE164('9876543210'), '+919876543210');
  assert.equal(normalizePhoneToE164('09876543210'), '+919876543210'); // trunk 0 stripped
  assert.equal(normalizePhoneToE164('919876543210'), '+919876543210'); // 91 prefix kept once
  assert.equal(normalizePhoneToE164('+91 98765-43210'), '+919876543210');
  assert.equal(normalizePhoneToE164('0091 98765 43210'), '+919876543210');
  assert.equal(normalizePhoneToE164('+1 (415) 555-2671'), '+14155552671');
  assert.equal(normalizePhoneToE164('4155552671', '+1'), '+14155552671');
});

test('normalizePhoneToE164 rejects garbage, short numbers and malformed + signs', () => {
  assert.equal(normalizePhoneToE164(''), '');
  assert.equal(normalizePhoneToE164('   '), '');
  assert.equal(normalizePhoneToE164('12345'), ''); // too short after cc? +9112345 is 7 digits -> invalid
  assert.equal(normalizePhoneToE164('abcde'), '');
  assert.equal(normalizePhoneToE164('98765abc43210'), '');
  assert.equal(normalizePhoneToE164('++919876543210'), '');
  assert.equal(normalizePhoneToE164('91+9876543210'), '');
  assert.equal(normalizePhoneToE164(null), '');
  assert.equal(normalizePhoneToE164(undefined), '');
});

test('buildE164FromLocalInput combines country-code box with local input', () => {
  assert.equal(
    buildE164FromLocalInput('+91', '98765 43210'),
    '+919876543210'
  );
  assert.equal(buildE164FromLocalInput('91', '09876543210'), '+919876543210');
  assert.equal(buildE164FromLocalInput('+1', '4155552671'), '+14155552671');
  // Full international number typed with + overrides the country-code box.
  assert.equal(
    buildE164FromLocalInput('+91', '+1 415 555 2671'),
    '+14155552671'
  );
  assert.equal(buildE164FromLocalInput('+91', '123'), '');
});

test('OTP code validator requires exactly 6 numeric digits', () => {
  assert.equal(isValidOtpCode('123456'), true);
  assert.equal(isValidOtpCode(' 654321 '), true);
  assert.equal(isValidOtpCode('12345'), false);
  assert.equal(isValidOtpCode('1234567'), false);
  assert.equal(isValidOtpCode('12a456'), false);
  assert.equal(isValidOtpCode(''), false);
  assert.equal(isValidOtpCode(123456), false);
});

test('formatPhoneForDisplay and maskPhoneNumber format Indian numbers cleanly', () => {
  assert.equal(formatPhoneForDisplay('+919876543210'), '+91 98765 43210');
  assert.equal(maskPhoneNumber('+919876543210'), '+91 ••••• •3210');
  assert.equal(formatPhoneForDisplay('not-a-phone'), 'not-a-phone');
});

test('resolveAuthConfig returns unconfigured when live keys are missing', () => {
  const cfg = resolveAuthConfig({});
  assert.equal(cfg.mode, 'unconfigured');
  assert.equal(cfg.isConfigured, false);
  assert.equal(cfg.firebaseOptions, null);
  assert.deepEqual(cfg.missingKeys, [
    'EXPO_PUBLIC_FIREBASE_API_KEY',
    'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
    'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
    'EXPO_PUBLIC_FIREBASE_APP_ID',
  ]);
});

test('resolveAuthConfig enters emulator mode with sensible local defaults', () => {
  const cfg = resolveAuthConfig({
    EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099/',
  });
  assert.equal(cfg.mode, 'emulator');
  assert.equal(cfg.isConfigured, true);
  assert.equal(cfg.emulatorUrl, 'http://127.0.0.1:9099'); // trailing slash stripped
  assert.equal(cfg.projectId, 'demo-savimane');
  assert.equal(cfg.firebaseOptions.projectId, 'demo-savimane');
});

test('resolveAuthConfig rejects invalid emulator URL and enters live mode with all 4 keys', () => {
  const badUrl = resolveAuthConfig({
    EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: 'not-a-url',
  });
  assert.equal(badUrl.mode, 'unconfigured');

  const live = resolveAuthConfig({
    EXPO_PUBLIC_FIREBASE_API_KEY: 'AIzaSyExampleKey123',
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'savimane-test.firebaseapp.com',
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'savimane-test',
    EXPO_PUBLIC_FIREBASE_APP_ID: '1:123456:web:abc123',
    EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: '',
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '123-abc.apps.googleusercontent.com',
  });
  assert.equal(live.mode, 'live');
  assert.equal(live.isConfigured, true);
  assert.equal(live.projectId, 'savimane-test');
  assert.equal(
    live.googleWebClientId,
    '123-abc.apps.googleusercontent.com'
  );
  assert.equal(live.firebaseOptions.storageBucket, undefined);

  const parsed = parseFirebaseEnv({ EXPO_PUBLIC_FIREBASE_API_KEY: '  key  ' });
  assert.equal(parsed.apiKey, 'key');
});

test('resolveEmulatorUrlForPlatform rewrites loopback to 10.0.2.2 on Android only', () => {
  assert.equal(
    resolveEmulatorUrlForPlatform('http://127.0.0.1:9099', 'android'),
    'http://10.0.2.2:9099'
  );
  assert.equal(
    resolveEmulatorUrlForPlatform('http://localhost:9099', 'android'),
    'http://10.0.2.2:9099'
  );
  assert.equal(
    resolveEmulatorUrlForPlatform('http://127.0.0.1:9099', 'web'),
    'http://127.0.0.1:9099'
  );
  assert.equal(
    resolveEmulatorUrlForPlatform('http://192.168.1.20:9099', 'android'),
    'http://192.168.1.20:9099'
  );
});

test('mapFirebaseAuthError handles Firebase JS string codes and friendly targets', () => {
  const wrongCode = mapFirebaseAuthError({
    code: 'auth/invalid-verification-code',
    message: 'Firebase: Error (auth/invalid-verification-code).',
  });
  assert.equal(wrongCode.code, 'auth/invalid-verification-code');
  assert.equal(wrongCode.target, 'otp');
  assert.match(wrongCode.message, /Incorrect OTP/i);

  const jsLongForm = mapFirebaseAuthError({
    message: 'Firebase: The SMS verification code used to create the phone auth credential is invalid. (auth/invalid-verification-code).',
  });
  assert.equal(jsLongForm.code, 'auth/invalid-verification-code');
  assert.equal(jsLongForm.target, 'otp');

  const unconfigured = mapFirebaseAuthError({ code: 'auth/unconfigured' });
  assert.equal(unconfigured.canRetry, false);
  assert.match(unconfigured.message, /Firebase is not configured/i);

  const network = mapFirebaseAuthError({
    code: 'auth/network-request-failed',
  });
  assert.match(network.message, /Network error/i);

  const unknown = mapFirebaseAuthError({ message: 'Custom failure' });
  assert.equal(unknown.message, 'Custom failure');
});

test('mapFirebaseUserToSessionUser maps phone and Google users without faking fields', () => {
  assert.equal(mapFirebaseUserToSessionUser(null), null);
  assert.equal(mapFirebaseUserToSessionUser({}), null);

  const phoneUser = mapFirebaseUserToSessionUser(
    {
      uid: 'uid-phone-1',
      phoneNumber: '+919876543210',
      providerData: [{ providerId: 'phone' }],
    },
    'phone'
  );
  assert.equal(phoneUser.uid, 'uid-phone-1');
  assert.equal(phoneUser.phoneNumber, '+919876543210');
  assert.equal(phoneUser.providerId, 'phone');
  assert.equal(phoneUser.email, null);

  const googleUser = mapFirebaseUserToSessionUser(
    {
      uid: 'uid-google-1',
      email: 'meera@gmail.com',
      displayName: 'Meera Rao',
      photoURL: 'https://lh3.googleusercontent.com/a/photo.jpg',
      providerData: [{ providerId: 'google.com', email: 'meera@gmail.com' }],
    },
    'google.com'
  );
  assert.equal(googleUser.providerId, 'google.com');
  assert.equal(googleUser.email, 'meera@gmail.com');
  assert.deepEqual(googleUser.providers, ['google.com']);
});

test('getAuthDisplayDetails shows honest guest, phone and Google labels', () => {
  const guest = getAuthDisplayDetails(null);
  assert.equal(guest.providerLabel, 'Guest mode (not signed in)');
  assert.equal(guest.isPhoneUser, false);

  const phoneDetails = getAuthDisplayDetails(
    mapFirebaseUserToSessionUser(
      { uid: 'u1', phoneNumber: '+919876543210' },
      'phone'
    )
  );
  assert.equal(phoneDetails.providerLabel, 'Signed in with Phone OTP');
  assert.equal(phoneDetails.isPhoneUser, true);

  const googleDetails = getAuthDisplayDetails(
    mapFirebaseUserToSessionUser(
      {
        uid: 'u2',
        email: 'meera@gmail.com',
        displayName: 'Meera Rao',
        providerData: [{ providerId: 'google.com' }],
      },
      'google.com'
    )
  );
  assert.equal(googleDetails.providerLabel, 'Signed in with Google');
  assert.equal(googleDetails.title, 'Meera Rao');
  assert.equal(googleDetails.initials, 'MR');
  assert.equal(googleDetails.isGoogleUser, true);
});

test('getPostLoginTabName only routes to known safe bottom tabs', () => {
  assert.equal(getPostLoginTabName(null), 'HomeTab');
  assert.equal(getPostLoginTabName('ProfileTab'), 'ProfileTab');
  assert.equal(getPostLoginTabName('Plans'), 'PlansTab');
  assert.equal(getPostLoginTabName('MenuTab'), 'MenuTab');
  assert.equal(getPostLoginTabName('SomethingEvil'), 'HomeTab');
});

test('findLatestVerificationCode returns newest matching code only (or by session)', () => {
  const payload = {
    verificationCodes: [
      { phoneNumber: '+919876543210', code: '111111', sessionInfo: 's1' },
      { phoneNumber: '+911111111111', code: '999999', sessionInfo: 'sOther' },
      { phoneNumber: '+919876543210', code: '222222', sessionInfo: 's2' },
    ],
  };
  assert.equal(findLatestVerificationCode(payload, '+919876543210'), '222222');
  assert.equal(
    findLatestVerificationCode(payload, '+919876543210', 's1'),
    '111111'
  );
  assert.equal(
    findLatestVerificationCode(payload, '+919999999999'),
    null
  );
  assert.equal(findLatestVerificationCode({}, '+919876543210'), null);
});

test('findGoogleWebClientIdInGoogleServices finds client_type 3 only', () => {
  const json = {
    client: [
      {
        oauth_client: [
          {
            client_id: '111-android.apps.googleusercontent.com',
            client_type: 1,
          },
          {
            client_id: '222-web.apps.googleusercontent.com',
            client_type: 3,
          },
        ],
      },
    ],
  };
  assert.equal(
    findGoogleWebClientIdInGoogleServices(json),
    '222-web.apps.googleusercontent.com'
  );
  assert.equal(findGoogleWebClientIdInGoogleServices({ client: [] }), '');
  assert.equal(findGoogleWebClientIdInGoogleServices(null), '');
});
