const { HttpError } = require('../utils/httpError');
const fcmService = require('./fcmService');

function mapNotification(row) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    type: row.type,
    audience: row.audience,
    isRead: Boolean(row.is_read),
    createdAt: row.created_at,
  };
}

function cleanText(value, field, { min = 1, max = 2000 } = {}) {
  if (typeof value !== 'string') throw new HttpError(400, 'VALIDATION_ERROR', `${field} is required.`);
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be ${min}-${max} characters.`);
  }
  return trimmed;
}

async function listNotifications(dbPool, auth, { limit = 100 } = {}) {
  const res = await dbPool.query(
    `SELECT n.*,
            (n.is_read OR EXISTS (
              SELECT 1 FROM notification_reads nr
              WHERE nr.notification_id = n.id AND nr.user_id = $1
            )) AS is_read
     FROM notifications n
     WHERE n.user_id = $1 OR n.audience = 'all'
     ORDER BY n.created_at DESC
     LIMIT $2`,
    [auth.uid, limit]
  );
  return res.rows.map(mapNotification);
}

async function markRead(dbPool, auth, id) {
  const { isValidUuid } = require('./validators');
  if (!isValidUuid(id)) throw new HttpError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
  const found = await dbPool.query(
    "SELECT id FROM notifications WHERE id = $1 AND (user_id = $2 OR audience = 'all')",
    [id, auth.uid]
  );
  if (found.rowCount === 0) throw new HttpError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
  await dbPool.query(
    `INSERT INTO notification_reads (notification_id, user_id) VALUES ($1,$2)
     ON CONFLICT (notification_id, user_id) DO NOTHING`,
    [id, auth.uid]
  );
  await dbPool.query('UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2', [id, auth.uid]);
  return { success: true };
}

/** Inserts a notification. Optional referenceKey makes retries idempotent. */
async function createNotification(
  dbPool,
  { userId, audience = 'user', title, body, type = 'general', referenceKey = null, createdBy = null }
) {
  const cleanTitle = cleanText(title, 'title', { max: 140 });
  const cleanBody = cleanText(body, 'body', { max: 2000 });
  const res = await dbPool.query(
    `INSERT INTO notifications (user_id, audience, title, body, type, reference_key, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (reference_key) WHERE reference_key IS NOT NULL DO NOTHING
     RETURNING *`,
    [userId || null, audience, cleanTitle, cleanBody, type || 'general', referenceKey, createdBy]
  );
  if (res.rowCount === 0) return null; // duplicate scheduled notification
  return mapNotification(res.rows[0]);
}

async function sendPushToUser(dbPool, userId, title, body, data = {}) {
  return fcmService.sendFcmToUser(dbPool, userId, title, body, data).catch(() => ({
    sent: false,
    reason: 'FCM_SEND_FAILED',
  }));
}

/** Creates a user notification and attempts a push (push failure never throws). */
async function notifyUser(dbPool, { userId, title, body, type = 'general', referenceKey = null, data = {} }) {
  const notification = await createNotification(dbPool, {
    userId,
    audience: 'user',
    title,
    body,
    type,
    referenceKey,
  });
  let push = { sent: false, reason: 'DUPLICATE_NOTIFICATION' };
  if (notification) {
    push = await sendPushToUser(dbPool, userId, title, body, { ...data, type });
  }
  return { notification, push };
}

/**
 * Admin broadcast. Stored as one announcement visible to every customer;
 * per-user "read" state lives in notification_reads.
 */
async function broadcastNotification(dbPool, { title, body, type, createdBy, audience = 'all' }) {
  const cleanTitle = cleanText(title, 'title', { max: 140 });
  const cleanBody = cleanText(body, 'body', { max: 2000 });
  const allowedTypes = ['announcement', 'menu', 'delivery', 'subscription', 'general'];
  const cleanType = allowedTypes.includes(type) ? type : 'announcement';
  // The customer feed only distinguishes targeted user notifications from
  // global announcements. Delivery/admin audiences are not customer broadcasts.
  const resolvedAudience = audience === 'delivery' || audience === 'admin' ? 'delivery' : 'all';

  const res = await dbPool.query(
    `INSERT INTO notifications (user_id, audience, title, body, type, created_by)
     VALUES (NULL,$1,$2,$3,$4,$5) RETURNING *`,
    [resolvedAudience, cleanTitle, cleanBody, cleanType, createdBy || null]
  );
  const notification = mapNotification(res.rows[0]);

  // Best-effort push to every registered customer device. In local/emulator
  // mode this returns FCM_NOT_CONFIGURED and nothing is falsely claimed.
  let pushSent = 0;
  let pushSkipped = 0;
  if (resolvedAudience === 'all' && fcmService.isPushConfigured()) {
    const users = await dbPool.query(
      'SELECT firebase_uid FROM users WHERE fcm_token IS NOT NULL AND notifications_enabled = TRUE'
    );
    for (const row of users.rows) {
      const result = await sendPushToUser(dbPool, row.firebase_uid, cleanTitle, cleanBody, {
        type: cleanType,
        notificationId: notification.id,
      });
      if (result.sent) pushSent += 1;
      else pushSkipped += 1;
    }
  }
  return { notification, push: { configured: fcmService.isPushConfigured(), sent: pushSent, skipped: pushSkipped } };
}

async function listAdminBroadcasts(dbPool, { limit = 100 } = {}) {
  const res = await dbPool.query(
    `SELECT n.*,
            (SELECT COUNT(*)::int FROM notification_reads nr WHERE nr.notification_id = n.id) AS read_count
     FROM notifications n
     WHERE n.audience IN ('all','delivery') AND n.user_id IS NULL
     ORDER BY n.created_at DESC LIMIT $1`,
    [limit]
  );
  return res.rows.map((r) => ({ ...mapNotification(r), readCount: r.read_count }));
}

module.exports = {
  listNotifications,
  markRead,
  createNotification,
  notifyUser,
  sendPushToUser,
  broadcastNotification,
  listAdminBroadcasts,
};
