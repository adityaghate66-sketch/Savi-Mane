/**
 * Firebase Cloud Messaging sender.
 *
 * Real push delivery ONLY happens when the backend runs in live Firebase mode
 * with a service-account credential (`FIREBASE_SERVICE_ACCOUNT_PATH`). In
 * emulator/local mode there is no FCM credential, so we honestly report
 * `sent: false` and the in-app notification remains the source of truth.
 */
let firebaseApp = null;

function setApp(app) {
  firebaseApp = app || null;
}

function isPushConfigured() {
  return Boolean(
    firebaseApp &&
      typeof firebaseApp.messaging === 'function' &&
      firebaseApp.options &&
      firebaseApp.options.credential
  );
}

function stringifyData(data) {
  const out = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (v !== undefined && v !== null) out[k] = String(v);
  }
  return out;
}

async function sendFcmToUser(dbPool, uid, title, body, data = {}) {
  if (!isPushConfigured()) return { sent: false, reason: 'FCM_NOT_CONFIGURED' };
  const res = await dbPool.query(
    'SELECT fcm_token, notifications_enabled FROM users WHERE firebase_uid = $1',
    [uid]
  );
  if (res.rowCount === 0) return { sent: false, reason: 'USER_NOT_FOUND' };
  const user = res.rows[0];
  if (!user.notifications_enabled) return { sent: false, reason: 'NOTIFICATIONS_DISABLED' };
  if (!user.fcm_token) return { sent: false, reason: 'NO_DEVICE_TOKEN' };

  try {
    await firebaseApp.messaging().send({
      token: user.fcm_token,
      notification: { title, body },
      data: stringifyData(data),
    });
    return { sent: true };
  } catch (err) {
    const code = err?.errorInfo?.code || err?.code || 'FCM_SEND_FAILED';
    // Token no longer valid → remove it so we do not retry forever.
    if (
      code === 'messaging/registration-token-not-registered' ||
      code === 'messaging/invalid-registration-token' ||
      code === 'messaging/invalid-argument'
    ) {
      await dbPool
        .query('UPDATE users SET fcm_token = NULL WHERE firebase_uid = $1 AND fcm_token = $2', [uid, user.fcm_token])
        .catch(() => {});
    }
    return { sent: false, reason: code };
  }
}

module.exports = { setApp, isPushConfigured, sendFcmToUser };
