const { HttpError } = require('../utils/httpError');

/**
 * Express middleware requiring `Authorization: Bearer <Firebase ID token>`.
 * Verifies the token with Firebase Admin (`verifyIdToken`) and sets `req.auth`.
 * User identity ALWAYS comes from the verified token — never from body/query.
 */
function createRequireAuth(verifier) {
  return async function requireAuth(req, res, next) {
    try {
      const header = req.headers.authorization || '';
      const match = /^Bearer\s+(.+)$/i.exec(header.trim());
      if (!match || !match[1].trim()) {
        throw new HttpError(
          401,
          'UNAUTHENTICATED',
          'Please log in to continue. Missing Bearer token.'
        );
      }

      const idToken = match[1].trim();
      let decoded;
      try {
        decoded = await verifier.verifyIdToken(idToken);
      } catch (verifyError) {
        const code = verifyError?.code || '';
        let message = 'Your login session could not be verified. Please log in again.';
        if (code === 'auth/id-token-expired') {
          message = 'Your login session has expired. Please log in again.';
        } else if (code === 'auth/id-token-revoked') {
          message = 'Your login session was revoked. Please log in again.';
        }
        throw new HttpError(401, 'INVALID_ID_TOKEN', message);
      }

      const uid = decoded.uid || decoded.sub;
      if (!uid || typeof uid !== 'string') {
        throw new HttpError(401, 'INVALID_ID_TOKEN', 'Token is missing a user ID.');
      }

      req.auth = {
        uid,
        phoneNumber: decoded.phone_number || null,
        email: decoded.email || null,
        name: decoded.name || null,
      };
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Blocks customers whose account has been disabled by an admin. Used on
 * customer-facing routes (after createRequireAuth). A missing user row is
 * allowed when `allowMissing` is true so onboarding (`/api/me`, `/bootstrap`)
 * can create it on first login.
 */
function createRequireActiveUser(dbPool, { allowMissing = false } = {}) {
  return async function requireActiveUser(req, res, next) {
    try {
      const result = await dbPool.query(
        'SELECT is_active FROM users WHERE firebase_uid = $1',
        [req.auth.uid]
      );
      if (result.rowCount === 0) {
        if (allowMissing) return next();
        throw new HttpError(403, 'ACCOUNT_DISABLED', 'This account is not active. Please contact support.');
      }
      if (result.rows[0].is_active === false) {
        throw new HttpError(403, 'ACCOUNT_DISABLED', 'This account has been disabled. Please contact support.');
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = { createRequireAuth, createRequireActiveUser };
