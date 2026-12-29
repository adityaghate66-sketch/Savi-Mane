const fs = require('node:fs');
const path = require('node:path');
const admin = require('firebase-admin');

/**
 * Creates a Firebase Admin token verifier for ONE explicit mode per process.
 *
 * Important security facts verified empirically with firebase-admin v13:
 *  - In emulator mode, Firebase ID tokens are unsigned JWTs (`alg: "none"`).
 *    Admin SDK checks expiry, audience, issuer AND that the user still exists
 *    in the emulator, but does NOT verify a cryptographic signature.
 *    Therefore emulator mode is for local development/tests ONLY.
 *  - In live mode (FIREBASE_AUTH_EMULATOR_HOST deleted from process.env),
 *    Admin SDK cryptographically verifies Google's RS256 signatures and
 *    rejects emulator `alg: none` tokens (`auth/argument-error`).
 *
 * @param {object} config resolved config from resolveConfig()
 * @returns {{ verifyIdToken: (token: string) => Promise<object>, mode: string, projectId: string }}
 */
function createFirebaseVerifier(config) {
  if (config.authMode === 'emulator') {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = config.authEmulatorHost;
  } else {
    // Never leave emulator host set in live mode — process-global in Admin SDK.
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  }

  const appOptions = { projectId: config.firebaseProjectId };
  let hasServiceAccount = false;

  if (config.firebaseServiceAccountPath) {
    const keyPath = path.resolve(config.firebaseServiceAccountPath);
    if (!fs.existsSync(keyPath)) {
      throw new Error(
        `FIREBASE_SERVICE_ACCOUNT_PATH file not found: ${keyPath}`
      );
    }
    const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
    appOptions.credential = admin.credential.cert(serviceAccount);
    hasServiceAccount = true;
  }

  // Named app keeps initialization deterministic and avoids "already exists"
  // collisions in tests that create more than one verifier.
  const appName = `savimane-backend-${config.authMode}`;
  const existing = admin.apps.find((app) => app && app.name === appName);
  const firebaseApp = existing || admin.initializeApp(appOptions, appName);

  // checkRevoked requires service-account credentials; without them, signature,
  // expiry, audience and issuer checks still run cryptographically in live mode.
  const checkRevoked = config.authMode === 'live' && hasServiceAccount;
  const authInstance = firebaseApp.auth();

  return {
    mode: config.authMode,
    projectId: config.firebaseProjectId,
    app: firebaseApp,
    checkRevoked,
    async verifyIdToken(idToken) {
      return authInstance.verifyIdToken(idToken, checkRevoked);
    },
  };
}

module.exports = { createFirebaseVerifier };
