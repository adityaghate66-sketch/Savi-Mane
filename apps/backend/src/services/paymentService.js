const crypto = require('node:crypto');
const { HttpError } = require('../utils/httpError');
const { isValidUuid } = require('./validators');
const subscriptionService = require('./subscriptionService');
const realtimeService = require('./realtimeService');

const DEFAULT_RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';

function razorpayConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return null;
  return {
    keyId,
    keySecret,
    apiBase: (process.env.RAZORPAY_API_BASE || DEFAULT_RAZORPAY_API_BASE).replace(/\/+$/, ''),
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  };
}

function requireRazorpayConfig() {
  const cfg = razorpayConfig();
  if (!cfg) {
    throw new HttpError(
      503,
      'PAYMENT_NOT_CONFIGURED',
      'Razorpay is not configured on the server. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to apps/backend/.env.'
    );
  }
  return cfg;
}

function timingSafeHexEqual(expectedHex, receivedHex) {
  if (typeof receivedHex !== 'string' || !/^[a-f0-9]+$/i.test(receivedHex)) return false;
  const expected = Buffer.from(expectedHex, 'utf8');
  const received = Buffer.from(receivedHex.toLowerCase(), 'utf8');
  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(expected, received);
}

function verifySignature(orderId, paymentId, signature, secret) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  return timingSafeHexEqual(expected, signature);
}

function verifyWebhookSignature(rawBody, signature, secret) {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return timingSafeHexEqual(expected, signature);
}

async function razorpayRequest(cfg, path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${cfg.apiBase}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString('base64')}`,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    throw new HttpError(502, 'PAYMENT_GATEWAY_UNREACHABLE', 'Could not reach Razorpay. Please try again.');
  }
  let data = null;
  try {
    data = await res.json();
  } catch (err) {
    data = null;
  }
  if (!res.ok) {
    throw new HttpError(
      502,
      'PAYMENT_GATEWAY_ERROR',
      data?.error?.description || 'Razorpay rejected the request.'
    );
  }
  return data;
}

function mapPayment(row) {
  return {
    id: row.id,
    subscriptionId: row.subscription_id,
    razorpayOrderId: row.razorpay_order_id,
    razorpayPaymentId: row.razorpay_payment_id,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    method: row.method,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Creates a Razorpay order for an existing PENDING subscription. The amount is
 * ALWAYS taken from the database (never trusted from the request body).
 */
async function createPaymentOrder(dbPool, auth, { subscriptionId } = {}) {
  const cfg = requireRazorpayConfig();
  if (!isValidUuid(subscriptionId)) {
    throw new HttpError(400, 'INVALID_SUBSCRIPTION', 'subscriptionId is required.');
  }
  const subRes = await dbPool.query(
    'SELECT * FROM subscriptions WHERE id = $1 AND user_id = $2',
    [subscriptionId, auth.uid]
  );
  if (subRes.rowCount === 0) throw new HttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription not found.');
  const sub = subRes.rows[0];
  if (sub.status !== 'PENDING') {
    throw new HttpError(409, 'SUBSCRIPTION_NOT_PAYABLE', `Subscription is ${sub.status.toLowerCase()} and cannot be paid.`);
  }
  const amount = Number(sub.price_amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new HttpError(400, 'INVALID_AMOUNT', 'Subscription amount is not valid.');
  }
  const amountPaise = Math.round(amount * 100);
  const receipt = `sub_${sub.id.replace(/-/g, '').slice(0, 24)}_${Date.now().toString(36)}`.slice(0, 40);

  const rpData = await razorpayRequest(cfg, '/orders', {
    method: 'POST',
    body: {
      amount: amountPaise,
      currency: sub.currency || 'INR',
      receipt,
      notes: { subscriptionId: sub.id, userId: auth.uid },
    },
  });
  if (!rpData || typeof rpData.id !== 'string') {
    throw new HttpError(502, 'PAYMENT_GATEWAY_ERROR', 'Razorpay returned an invalid order.');
  }

  const payRes = await dbPool.query(
    `INSERT INTO payments (user_id, subscription_id, razorpay_order_id, amount, currency, status)
     VALUES ($1,$2,$3,$4,$5,'CREATED') RETURNING *`,
    [auth.uid, sub.id, rpData.id, amount, sub.currency || 'INR']
  );
  const payment = payRes.rows[0];
  await dbPool.query(
    `INSERT INTO payment_events (payment_id, event_type, payload)
     VALUES ($1,'order.created',$2::jsonb)`,
    [payment.id, JSON.stringify({ razorpayOrderId: rpData.id, amount: amountPaise, currency: sub.currency || 'INR' })]
  );

  return {
    paymentId: payment.id,
    subscriptionId: sub.id,
    razorpayOrderId: rpData.id,
    amount: amountPaise, // Razorpay Checkout expects the smallest currency unit.
    amountInRupees: amount,
    currency: sub.currency || 'INR',
    keyId: cfg.keyId,
  };
}

/**
 * Applies a verified successful payment inside an existing SQL transaction.
 * Marks the payment CAPTURED, activates the subscription, generates its meal
 * schedule and writes an idempotent confirmation notification.
 */
async function applyPaymentSuccess(client, payment, { providerPaymentId, method, eventType, payload, providerEventId }) {
  const paymentId = payment.id;
  if (payment.status === 'CAPTURED' && payment.subscription_id) {
    return { success: true, alreadyProcessed: true, paymentId, subscriptionId: payment.subscription_id };
  }

  const subRes = await client.query('SELECT * FROM subscriptions WHERE id = $1 FOR UPDATE', [payment.subscription_id]);
  if (subRes.rowCount === 0) throw new HttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription for this payment no longer exists.');
  const sub = subRes.rows[0];
  if (sub.user_id !== payment.user_id) throw new HttpError(409, 'PAYMENT_OWNERSHIP_MISMATCH', 'Payment does not belong to this subscription.');

  const expectedPaise = Math.round(Number(payment.amount) * 100);
  const actualPaise = payload?.amount;
  if (actualPaise !== undefined && Number(actualPaise) !== expectedPaise) {
    throw new HttpError(400, 'PAYMENT_AMOUNT_MISMATCH', 'Paid amount does not match the subscription amount.');
  }
  if (payload?.currency && String(payload.currency).toUpperCase() !== String(payment.currency).trim().toUpperCase()) {
    throw new HttpError(400, 'PAYMENT_CURRENCY_MISMATCH', 'Paid currency does not match the subscription currency.');
  }

  await client.query(
    `UPDATE payments
     SET razorpay_payment_id = $1, status = 'CAPTURED', method = COALESCE($2, method), updated_at = NOW()
     WHERE id = $3`,
    [providerPaymentId, method || null, paymentId]
  );
  if (providerEventId) {
    await client.query(
      `INSERT INTO payment_events (payment_id, event_type, payload, provider_event_id)
       VALUES ($1,$2,$3::jsonb,$4)
       ON CONFLICT (provider_event_id) WHERE provider_event_id IS NOT NULL DO NOTHING`,
      [paymentId, eventType || 'payment.captured', JSON.stringify(payload || {}), providerEventId]
    );
    await client.query(
      'UPDATE payment_events SET payment_id = $1 WHERE provider_event_id = $2 AND payment_id IS NULL',
      [paymentId, providerEventId]
    );
  } else {
    await client.query(
      `INSERT INTO payment_events (payment_id, event_type, payload) VALUES ($1,$2,$3::jsonb)`,
      [paymentId, eventType || 'payment.captured', JSON.stringify(payload || {})]
    );
  }

  let activated = false;
  if (sub.status === 'PENDING') {
    await client.query(
      `UPDATE subscriptions SET status = 'ACTIVE', activated_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [sub.id]
    );
    const scheduleCount = await subscriptionService.generateMealScheduleForSubscription(client, sub);
    await client.query(
      `INSERT INTO notifications (user_id, audience, title, body, type, reference_key)
       VALUES ($1,'user','Payment confirmed — subscription active',$2,'payment',$3)
       ON CONFLICT (reference_key) WHERE reference_key IS NOT NULL DO NOTHING`,
      [
        sub.user_id,
        `Your payment was verified. Your ${scheduleCount} scheduled meals are now active.`,
        `payment:${paymentId}:activated`,
      ]
    );
    activated = true;
  }

  return { success: true, alreadyProcessed: false, paymentId, subscriptionId: sub.id, activated };
}

async function pushPaymentConfirmation(dbPool, result) {
  if (!result.activated) return;
  const sub = await dbPool.query('SELECT user_id, end_date FROM subscriptions WHERE id = $1', [result.subscriptionId]);
  if (sub.rowCount === 0) return;
  const userId = sub.rows[0].user_id;
  const { sendPushToUser } = require('./notificationService');
  await sendPushToUser(
    dbPool,
    userId,
    'Payment confirmed — subscription active',
    `Your SaviMane plan is active until ${sub.rows[0].end_date}.`,
    { type: 'payment', subscriptionId: result.subscriptionId }
  );
  realtimeService.emitToUser(userId, 'subscription:updated', {
    subscriptionId: result.subscriptionId,
    status: 'ACTIVE',
  });
}

/**
 * Server-side verification for Razorpay Checkout success callbacks.
 * Verifies the HMAC signature AND confirms the captured payment/amount with
 * Razorpay's API before activating anything.
 */
async function verifyPayment(dbPool, auth, { razorpayOrderId, razorpayPaymentId, razorpaySignature } = {}) {
  const cfg = requireRazorpayConfig();
  if (typeof razorpayOrderId !== 'string' || typeof razorpayPaymentId !== 'string' || typeof razorpaySignature !== 'string') {
    throw new HttpError(400, 'VALIDATION_ERROR', 'razorpayOrderId, razorpayPaymentId and razorpaySignature are required.');
  }
  const payRes = await dbPool.query(
    'SELECT * FROM payments WHERE razorpay_order_id = $1 AND user_id = $2',
    [razorpayOrderId, auth.uid]
  );
  if (payRes.rowCount === 0) throw new HttpError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
  const payment = payRes.rows[0];

  if (payment.status === 'CAPTURED') {
    return { success: true, alreadyProcessed: true, paymentId: payment.id, subscriptionId: payment.subscription_id };
  }
  if (!verifySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature, cfg.keySecret)) {
    await dbPool.query(
      `INSERT INTO payment_events (payment_id, event_type, payload) VALUES ($1,'verify.signature_failed',$2::jsonb)`,
      [payment.id, JSON.stringify({ razorpayPaymentId })]
    ).catch(() => {});
    throw new HttpError(400, 'PAYMENT_VERIFICATION_FAILED', 'Invalid payment signature.');
  }

  // Independent gateway confirmation: status, order, amount and currency.
  const gatewayPayment = await razorpayRequest(cfg, `/payments/${encodeURIComponent(razorpayPaymentId)}`);
  if (gatewayPayment.order_id !== razorpayOrderId) {
    throw new HttpError(400, 'PAYMENT_ORDER_MISMATCH', 'Payment does not belong to this order.');
  }
  if (Number(gatewayPayment.amount) !== Math.round(Number(payment.amount) * 100)) {
    throw new HttpError(400, 'PAYMENT_AMOUNT_MISMATCH', 'Paid amount does not match the order.');
  }
  const gwCurrency = String(gatewayPayment.currency || '').toUpperCase();
  if (gwCurrency !== String(payment.currency).trim().toUpperCase()) {
    throw new HttpError(400, 'PAYMENT_CURRENCY_MISMATCH', 'Paid currency does not match the order.');
  }
  if (gatewayPayment.status !== 'captured') {
    throw new HttpError(409, 'PAYMENT_NOT_CAPTURED', `Payment is ${gatewayPayment.status || 'not captured'}; subscription was not activated.`);
  }

  const client = await dbPool.connect();
  let result;
  try {
    await client.query('BEGIN');
    const locked = await client.query('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [payment.id]);
    result = await applyPaymentSuccess(client, locked.rows[0], {
      providerPaymentId: gatewayPayment.id,
      method: gatewayPayment.method,
      eventType: 'payment.captured',
      payload: {
        source: 'verify',
        razorpayOrderId,
        razorpayPaymentId: gatewayPayment.id,
        amount: gatewayPayment.amount,
        currency: gatewayPayment.currency,
        status: gatewayPayment.status,
        method: gatewayPayment.method || null,
      },
    });
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  await pushPaymentConfirmation(dbPool, result);
  return result;
}

function gatewayEntity(event) {
  const payload = event?.payload || {};
  return payload.payment?.entity || payload.refund?.entity || null;
}

/**
 * Razorpay webhook. Signature is checked against the exact raw request body
 * (captured by express.json verify hook). Provider event IDs make retries
 * idempotent.
 */
async function handleWebhook(dbPool, { rawBody, body, signature }) {
  const cfg = razorpayConfig();
  if (!cfg) throw new HttpError(503, 'PAYMENT_NOT_CONFIGURED', 'Razorpay is not configured on the server.');
  if (!cfg.webhookSecret) {
    throw new HttpError(503, 'WEBHOOK_NOT_CONFIGURED', 'RAZORPAY_WEBHOOK_SECRET is not configured.');
  }
  if (!rawBody || typeof signature !== 'string' || !verifyWebhookSignature(rawBody, signature, cfg.webhookSecret)) {
    throw new HttpError(400, 'INVALID_WEBHOOK_SIGNATURE', 'Invalid webhook signature.');
  }
  const event = body || {};
  if (typeof event.event !== 'string' || !event.payload) {
    throw new HttpError(400, 'INVALID_WEBHOOK', 'Webhook payload is missing event/payload.');
  }
  const providerEventId = typeof event.id === 'string' && event.id ? event.id : null;
  const entity = gatewayEntity(event);
  const eventType = event.event;

  const client = await dbPool.connect();
  let pushResult = null;
  try {
    await client.query('BEGIN');

    if (providerEventId) {
      const recorded = await client.query(
        `INSERT INTO payment_events (event_type, payload, provider_event_id)
         VALUES ($1,$2::jsonb,$3)
         ON CONFLICT (provider_event_id) WHERE provider_event_id IS NOT NULL DO NOTHING
         RETURNING id`,
        [eventType, JSON.stringify(event), providerEventId]
      );
      if (recorded.rowCount === 0) {
        await client.query('ROLLBACK');
        return { received: true, duplicate: true };
      }
    }

    if (eventType === 'payment.captured' || eventType === 'payment.authorized') {
      if (!entity) throw new HttpError(400, 'INVALID_WEBHOOK', 'Missing payment entity.');
      const payRes = await client.query(
        'SELECT * FROM payments WHERE razorpay_order_id = $1 FOR UPDATE',
        [entity.order_id]
      );
      if (payRes.rowCount === 0) {
        await client.query('COMMIT');
        return { received: true, ignored: true, reason: 'PAYMENT_NOT_FOUND' };
      }
      const payment = payRes.rows[0];
      if (String(entity.order_id) !== payment.razorpay_order_id) {
        throw new HttpError(400, 'PAYMENT_ORDER_MISMATCH', 'Webhook order mismatch.');
      }
      if (Number(entity.amount) !== Math.round(Number(payment.amount) * 100)) {
        throw new HttpError(400, 'PAYMENT_AMOUNT_MISMATCH', 'Webhook amount mismatch.');
      }
      if (String(entity.currency || '').toUpperCase() !== String(payment.currency).trim().toUpperCase()) {
        throw new HttpError(400, 'PAYMENT_CURRENCY_MISMATCH', 'Webhook currency mismatch.');
      }
      // Only a genuinely captured payment activates a subscription. An
      // "authorized" event is recorded but waits for capture.
      if (eventType === 'payment.captured' && (entity.status === 'captured' || entity.captured === true)) {
        pushResult = await applyPaymentSuccess(client, payment, {
          providerPaymentId: entity.id,
          method: entity.method,
          eventType,
          payload: event,
          providerEventId,
        });
      }
    } else if (eventType === 'payment.failed') {
      if (entity?.order_id) {
        const payRes = await client.query(
          `UPDATE payments SET status = 'FAILED', razorpay_payment_id = COALESCE($1, razorpay_payment_id),
             method = COALESCE($2, method), updated_at = NOW()
           WHERE razorpay_order_id = $3 AND status IN ('CREATED','FAILED')
           RETURNING *`,
          [entity.id || null, entity.method || null, entity.order_id]
        );
        if (payRes.rowCount > 0) {
          await client.query(
            `INSERT INTO payment_events (payment_id, event_type, payload) VALUES ($1,'payment.failed',$2::jsonb)`,
            [payRes.rows[0].id, JSON.stringify({ reason: entity.error_description || entity.error_code || 'failed' })]
          );
        }
      }
    } else if (eventType === 'refund.processed' || eventType === 'refund.created') {
      if (entity?.payment_id) {
        const payRes = await client.query(
          `UPDATE payments SET status = CASE WHEN $1 = 'refund.processed' THEN 'REFUNDED' ELSE status END,
             updated_at = NOW()
           WHERE razorpay_payment_id = $2 RETURNING *`,
          [eventType, entity.payment_id]
        );
        if (payRes.rowCount > 0 && eventType === 'refund.processed') {
          await client.query(
            `INSERT INTO payment_events (payment_id, event_type, payload) VALUES ($1,$2,$3::jsonb)`,
            [payRes.rows[0].id, eventType, JSON.stringify({ refundId: entity.id, amount: entity.amount })]
          );
        }
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  if (pushResult) await pushPaymentConfirmation(dbPool, pushResult);
  return { received: true, processed: Boolean(pushResult), activated: Boolean(pushResult?.activated) };
}

async function listPayments(dbPool, auth) {
  const res = await dbPool.query(
    'SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC',
    [auth.uid]
  );
  return res.rows.map(mapPayment);
}

/**
 * Admin-initiated full refund via Razorpay's refunds API. Requires a captured
 * payment with a real Razorpay payment id. Never fakes a refund.
 */
async function refundPayment(dbPool, adminAuth, paymentId, { amount, notes } = {}) {
  const cfg = requireRazorpayConfig();
  if (!isValidUuid(paymentId)) throw new HttpError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
  const payRes = await dbPool.query('SELECT * FROM payments WHERE id = $1', [paymentId]);
  if (payRes.rowCount === 0) throw new HttpError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
  const payment = payRes.rows[0];
  if (payment.status !== 'CAPTURED') {
    throw new HttpError(409, 'PAYMENT_NOT_REFUNDABLE', 'Only captured payments can be refunded.');
  }
  if (!payment.razorpay_payment_id) {
    throw new HttpError(409, 'PAYMENT_NOT_REFUNDABLE', 'Payment has no Razorpay payment id.');
  }
  const maxPaise = Math.round(Number(payment.amount) * 100);
  let refundPaise = maxPaise;
  if (amount !== undefined) {
    const rupees = Number(amount);
    if (!Number.isFinite(rupees) || rupees <= 0 || Math.round(rupees * 100) > maxPaise) {
      throw new HttpError(400, 'INVALID_REFUND_AMOUNT', 'Refund amount must be positive and not exceed the payment amount.');
    }
    refundPaise = Math.round(rupees * 100);
  }
  const body = { amount: refundPaise, speed: 'normal', notes: { reason: notes || 'Admin refund', adminUid: adminAuth.uid } };
  const refund = await razorpayRequest(cfg, `/payments/${encodeURIComponent(payment.razorpay_payment_id)}/refund`, {
    method: 'POST',
    body,
  });

  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    if (refundPaise === maxPaise) {
      await client.query("UPDATE payments SET status = 'REFUNDED', updated_at = NOW() WHERE id = $1", [payment.id]);
    }
    await client.query(
      `INSERT INTO payment_events (payment_id, event_type, payload) VALUES ($1,'refund.created',$2::jsonb)`,
      [payment.id, JSON.stringify({ refundId: refund.id, amount: refund.amount, full: refundPaise === maxPaise })]
    );
    if (payment.subscription_id && refundPaise === maxPaise) {
      await client.query(
        `UPDATE subscriptions SET status = 'CANCELLED', cancelled_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND status = 'ACTIVE'`,
        [payment.subscription_id]
      );
    }
    await client.query(
      `INSERT INTO notifications (user_id, audience, title, body, type, reference_key)
       VALUES ($1,'user','Refund initiated',$2,'payment',$3)
       ON CONFLICT (reference_key) WHERE reference_key IS NOT NULL DO NOTHING`,
      [payment.user_id, `A refund of ₹${(refundPaise / 100).toFixed(2)} was initiated to your original payment method.`, `refund:${refund.id}`]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return { success: true, refundId: refund.id, amount: refundPaise / 100, status: refund.status || 'processed' };
}

module.exports = {
  razorpayConfig,
  verifySignature,
  verifyWebhookSignature,
  createPaymentOrder,
  verifyPayment,
  handleWebhook,
  listPayments,
  mapPayment,
  refundPayment,
};
