const { Queue, Worker } = require('bullmq');
const notificationService = require('../services/notificationService');
const subscriptionService = require('../services/subscriptionService');
const { todayISO, addDaysISO } = require('../utils/dates');

const redisOptions = {
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
};

let redisAvailable = false;
let orderQueue = null;
let expiryQueue = null;
let expireQueue = null;
let workers = [];

async function tryConnectRedis() {
  try {
    const Redis = require('ioredis');
    const r = new Redis({ ...redisOptions, lazyConnect: true, maxRetriesPerRequest: 1 });
    r.on('error', () => {});
    await r.connect();
    await r.ping();
    r.disconnect();
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * Daily meal generation. Delegates to the single idempotent implementation in
 * subscriptionService (advisory lock + unique index + curated menus + address
 * snapshot). Safe to run multiple times for the same date.
 */
async function processDailyGenerationJob(dbPool, jobData) {
  return subscriptionService.generateDailyOrders(dbPool, jobData?.date);
}

/**
 * Marks ACTIVE subscriptions whose end date has passed as EXPIRED. Idempotent
 * and sends one notification per subscription (reference_key dedupe).
 */
async function expireSubscriptions(dbPool, { today } = {}) {
  const targetDate = today || todayISO();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(targetDate))) {
    const { HttpError } = require('../utils/httpError');
    throw new HttpError(400, 'INVALID_DATE', 'today must be YYYY-MM-DD.');
  }
  const res = await dbPool.query(
    `UPDATE subscriptions
     SET status = 'EXPIRED', updated_at = NOW()
     WHERE status = 'ACTIVE' AND end_date < $1
     RETURNING id, user_id, end_date`,
    [targetDate]
  );
  for (const sub of res.rows) {
    await notificationService
      .notifyUser(dbPool, {
        userId: sub.user_id,
        title: 'Subscription expired',
        body: `Your subscription ended on ${sub.end_date}. Renew from the app to keep receiving meals.`,
        type: 'subscription',
        referenceKey: `subscription-expired:${sub.id}`,
        data: { subscriptionId: sub.id },
      })
      .catch(() => {});
  }
  return { expired: res.rows.length, subscriptionIds: res.rows.map((r) => r.id) };
}

async function processExpireSubscriptionsJob(dbPool, jobData) {
  return expireSubscriptions(dbPool, { today: jobData?.today });
}

/**
 * Sends renewal reminders for ACTIVE subscriptions expiring within `days`.
 * Uses notification reference keys so retries never duplicate reminders.
 */
async function processExpiryReminderJob(dbPool, jobData) {
  const daysInput = Number(jobData?.days);
  const days = Number.isInteger(daysInput) && daysInput > 0 && daysInput <= 60 ? daysInput : 7;
  const today = todayISO();
  const targetStr = addDaysISO(today, days);

  const subs = await dbPool.query(
    `SELECT * FROM subscriptions
     WHERE status = 'ACTIVE' AND end_date <= $1 AND end_date >= $2
     ORDER BY end_date ASC`,
    [targetStr, today]
  );

  let reminded = 0;
  for (const sub of subs.rows) {
    const { notification } = await notificationService.notifyUser(dbPool, {
      userId: sub.user_id,
      title: 'Subscription expiring soon',
      body: `Your subscription ends on ${sub.end_date}. Renew to continue service.`,
      type: 'subscription',
      referenceKey: `expiry-reminder:${sub.id}:${sub.end_date}:${days}`,
      data: { subscriptionId: sub.id },
    });
    if (notification) reminded += 1;
  }
  return { reminded, candidates: subs.rows.length, days, date: targetStr };
}

async function startScheduler(dbPool, io, config) {
  if (redisAvailable) return true;
  const available = await tryConnectRedis();
  if (!available) {
    console.warn('Redis not available; BullMQ worker/scheduler disabled (manual admin job endpoints still work).');
    return false;
  }
  redisAvailable = true;

  try {
    orderQueue = new Queue('order-generation', { connection: redisOptions });
    expiryQueue = new Queue('expiry-reminder', { connection: redisOptions });
    expireQueue = new Queue('subscription-expiry', { connection: redisOptions });

    // Job schedulers are idempotent: restarting the server updates the same
    // schedule instead of creating duplicate repeatable jobs.
    await orderQueue.upsertJobScheduler(
      'daily-generate-scheduler',
      { pattern: '0 0 * * *' },
      { name: 'daily-generate', data: {} }
    );
    await expireQueue.upsertJobScheduler(
      'expire-subscriptions-scheduler',
      { pattern: '10 0 * * *' },
      { name: 'expire-subscriptions', data: {} }
    );
    await expiryQueue.upsertJobScheduler(
      'expiry-reminder-scheduler',
      { pattern: '0 8 * * *' },
      { name: 'expiry-reminder', data: { days: 7 } }
    );

    workers = [
      new Worker(
        'order-generation',
        async (job) => processDailyGenerationJob(dbPool, job.data),
        { connection: redisOptions }
      ),
      new Worker(
        'subscription-expiry',
        async (job) => processExpireSubscriptionsJob(dbPool, job.data),
        { connection: redisOptions }
      ),
      new Worker(
        'expiry-reminder',
        async (job) => processExpiryReminderJob(dbPool, job.data),
        { connection: redisOptions }
      ),
    ];
    for (const w of workers) {
      w.on('failed', (job, err) => {
        console.error(`[worker] job ${job?.name} failed:`, err?.message || err);
      });
    }

    console.log('BullMQ scheduler started.');
    return true;
  } catch (e) {
    console.warn('BullMQ setup failed:', e.message);
    return false;
  }
}

async function stopScheduler() {
  for (const w of workers) {
    await w.close().catch(() => {});
  }
  workers = [];
  for (const q of [orderQueue, expiryQueue, expireQueue]) {
    if (q) await q.close().catch(() => {});
  }
  orderQueue = null;
  expiryQueue = null;
  expireQueue = null;
  redisAvailable = false;
}

// Export for manual trigger (admin endpoint).
async function generateDailyOrders(dbPool, date) {
  return processDailyGenerationJob(dbPool, { date });
}

async function sendExpiryReminders(dbPool, days) {
  return processExpiryReminderJob(dbPool, { days });
}

module.exports = {
  startScheduler,
  stopScheduler,
  generateDailyOrders,
  sendExpiryReminders,
  expireSubscriptions,
  processDailyGenerationJob,
  processExpiryReminderJob,
  processExpireSubscriptionsJob,
};
