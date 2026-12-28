/**
 * Real Firebase Auth Emulator verification test (NO mocks, NO fake server).
 *
 * Talks directly to Google's official Firebase Auth Emulator (Identity Toolkit
 * REST API — the exact endpoints firebase/auth calls under the hood) and proves:
 *  1. Invalid phone numbers are rejected.
 *  2. Sending OTP creates a real Firebase verification session (`sessionInfo`).
 *  3. A wrong OTP code is rejected by Firebase with INVALID_CODE.
 *  4. The real OTP code (read from Firebase's own emulator verificationCodes API,
 *     matched by sessionInfo + phone via our app's helper) is ACCEPTED.
 *  5. Firebase returns a real `localId` (UID), `idToken` JWT and `phoneNumber`.
 *  6. Our `mapFirebaseUserToSessionUser` helper maps that real response cleanly.
 *  7. Firebase's `accounts:lookup` confirms the `idToken` belongs to that phone.
 *  8. Cleans up by deleting the test account from the emulator using its idToken.
 *
 * Prerequisite: run `npm run firebase:emulator` in another terminal first.
 * Usage: npm run firebase:verify-auth
 */
const assert = require('node:assert/strict');
const path = require('node:path');

const appSrcDir = path.resolve(__dirname, '../apps/customer-app/src');
const {
  normalizePhoneToE164,
  isValidOtpCode,
} = require(path.resolve(__dirname, '../packages/validation/index.js'));
const {
  findLatestVerificationCode,
  mapFirebaseUserToSessionUser,
} = require(path.join(appSrcDir, 'utils/authHelpers.js'));

const EMULATOR_URL = (
  process.env.FIREBASE_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099'
).replace(/\/+$/, '');
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'demo-savimane';
const API_KEY = 'demo-savimane-local-api-key';
const TOOLKIT_BASE = `${EMULATOR_URL}/identitytoolkit.googleapis.com`;

async function postJson(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, ok: response.ok, data };
}

async function run() {
  console.log(`Connecting to real Firebase Auth Emulator at ${EMULATOR_URL} ...`);

  // 0. Emulator must actually be running — fail loudly with instructions if not.
  try {
    const health = await fetch(`${EMULATOR_URL}/`);
    assert.equal(health.status, 200);
  } catch (err) {
    console.error(
      `\n✖ Firebase Auth Emulator is NOT running at ${EMULATOR_URL}.\n` +
        `  Start it first in a separate terminal with:\n` +
        `    npm run firebase:emulator\n`
    );
    process.exit(1);
  }

  const e164Phone = normalizePhoneToE164('98123 45670');
  assert.equal(e164Phone, '+919812345670');
  console.log(`✔ Phone normalization: '98123 45670' -> ${e164Phone}`);

  // 1. Invalid phone rejected by our client-side validator before any network call.
  assert.equal(normalizePhoneToE164('12'), '');
  assert.equal(normalizePhoneToE164('not-a-phone'), '');
  console.log('✔ Client-side validator blocks invalid phone numbers');

  // 2. Send OTP (Firebase creates sessionInfo and generates a real one-time code).
  const send = await postJson(
    `${TOOLKIT_BASE}/v1/accounts:sendVerificationCode?key=${API_KEY}`,
    { phoneNumber: e164Phone, recaptchaToken: 'emulator-test' }
  );
  assert.equal(
    send.status,
    200,
    `sendVerificationCode failed: ${JSON.stringify(send.data)}`
  );
  assert.ok(send.data.sessionInfo, 'Expected Firebase sessionInfo');
  console.log('✔ Firebase generated real sessionInfo for OTP session');

  // 3. Fetch the real code from Firebase emulator's official API (for negative check).
  const codesRes = await fetch(
    `${EMULATOR_URL}/emulator/v1/projects/${encodeURIComponent(
      PROJECT_ID
    )}/verificationCodes`
  );
  assert.equal(codesRes.status, 200);
  const codesPayload = await codesRes.json();
  const realCode = findLatestVerificationCode(
    codesPayload,
    e164Phone,
    send.data.sessionInfo
  );
  assert.ok(isValidOtpCode(realCode), 'Expected a 6-digit code from emulator');

  // Pick a wrong code that is guaranteed different from the real one.
  const wrongCode = realCode === '000000' ? '111111' : '000000';

  // 4. Wrong OTP must be REJECTED by Firebase.
  const wrongAttempt = await postJson(
    `${TOOLKIT_BASE}/v1/accounts:signInWithPhoneNumber?key=${API_KEY}`,
    { sessionInfo: send.data.sessionInfo, code: wrongCode }
  );
  assert.equal(wrongAttempt.status, 400, 'Wrong OTP must never succeed!');
  assert.equal(wrongAttempt.data.error?.message, 'INVALID_CODE');
  console.log(
    `✔ Wrong OTP (${wrongCode}) was rejected by Firebase with INVALID_CODE`
  );

  // 5. Correct OTP is accepted by Firebase and returns real tokens.
  const rightAttempt = await postJson(
    `${TOOLKIT_BASE}/v1/accounts:signInWithPhoneNumber?key=${API_KEY}`,
    { sessionInfo: send.data.sessionInfo, code: realCode }
  );
  assert.equal(
    rightAttempt.status,
    200,
    `Correct OTP failed: ${JSON.stringify(rightAttempt.data)}`
  );
  assert.ok(rightAttempt.data.idToken, 'Firebase must issue an idToken');
  assert.ok(rightAttempt.data.localId, 'Firebase must issue a UID (localId)');
  assert.equal(rightAttempt.data.phoneNumber, e164Phone);
  console.log(
    `✔ Correct OTP verified by Firebase! Real UID: ${rightAttempt.data.localId}`
  );

  // 6. Our session-user mapper produces accurate state from the real response.
  const sessionUser = mapFirebaseUserToSessionUser(
    {
      uid: rightAttempt.data.localId,
      phoneNumber: rightAttempt.data.phoneNumber,
      providerData: [{ providerId: 'phone' }],
    },
    'phone'
  );
  assert.equal(sessionUser.uid, rightAttempt.data.localId);
  assert.equal(sessionUser.phoneNumber, e164Phone);
  assert.equal(sessionUser.providerId, 'phone');
  console.log('✔ mapFirebaseUserToSessionUser maps real Firebase user correctly');

  // 7. Token verification: accounts:lookup verifies the signed idToken server-side.
  const lookup = await postJson(
    `${TOOLKIT_BASE}/v1/accounts:lookup?key=${API_KEY}`,
    { idToken: rightAttempt.data.idToken }
  );
  assert.equal(lookup.status, 200);
  assert.equal(lookup.data.users?.[0]?.phoneNumber, e164Phone);
  assert.equal(lookup.data.users?.[0]?.localId, rightAttempt.data.localId);
  console.log('✔ Firebase verified the real ID token via accounts:lookup');

  // 8. Cleanup: delete the test account using its own Firebase idToken.
  const del = await postJson(
    `${TOOLKIT_BASE}/v1/accounts:delete?key=${API_KEY}`,
    { idToken: rightAttempt.data.idToken }
  );
  assert.equal(del.status, 200);
  console.log('✔ Test account cleaned up via Firebase accounts:delete');

  console.log(
    '\nAll 8 real Firebase Auth checks passed — zero mocks, zero fake OTPs.\n'
  );
}

run().catch((err) => {
  console.error('\n✖ Firebase auth verification test FAILED:', err);
  process.exit(1);
});
