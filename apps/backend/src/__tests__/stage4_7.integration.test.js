/**
 * Stage 4–7 real integration tests.
 *
 * Uses the real PostgreSQL `savimane_test` database, the real Firebase Auth
 * Emulator, the real Express app, and a local HTTP mock of Razorpay's REST API
 * (RAZORPAY_API_BASE). Payment signatures, webhook HMACs and amount checks are
 * still computed/verified by the real backend code — nothing is bypassed.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');

const { createPool } = require('../db/pool');
const { runMigrations } = require('../db/migrate');
const { seedCatalog } = require('../db/seed');
const { createFirebaseVerifier } = require('../firebase/adminAuth');
const { createApp } = require('../app');
const { todayISO, addDaysISO } = require('../utils/dates');

const EMULATOR_URL = (process.env.FIREBASE_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099').replace(/\/+$/, '');
const PROJECT_ID = 'demo-savimane';
const API_KEY = 'demo-savimane-local-api-key';
const TOOLKIT_BASE = `${EMULATOR_URL}/identitytoolkit.googleapis.com/v1`;
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  'postgres://savimane:savimane_local_dev@127.0.0.1:5433/savimane_test';

if (!/\/savimane_test(\?|$)/.test(TEST_DATABASE_URL)) {
  throw new Error('Refusing to run integration tests against a non-savimane_test database.');
}

const config = {
  nodeEnv: 'test',
  isProduction: false,
  databaseUrl: TEST_DATABASE_URL,
  databaseSsl: false,
  authMode: 'emulator',
  firebaseProjectId: PROJECT_ID,
  authEmulatorHost: '127.0.0.1:9099',
  firebaseServiceAccountPath: '',
  supportTicketHourlyLimit: 10,
  corsOrigins: '*',
};

const RAZORPAY_KEY_ID = 'rzp_test_savimane_key';
const RAZORPAY_KEY_SECRET = 'rzp_test_savimane_secret';
const RAZORPAY_WEBHOOK_SECRET = 'whsec_savimane_test_secret';

let dbPool;
let server;
let baseUrl;
let verifier;
let gatewayServer;
let gatewayUrl;

const createdTokens = new Set();
const createdUids = new Set();
const RUN_ID = String(Date.now()).slice(-6);
const ctx = {};

function testPhone(n) {
  return `98${RUN_ID}${String(n).padStart(2, '0')}`;
}
function testEmail(prefix) {
  return `${prefix}-${RUN_ID}@example.com`;
}

const mockOrders = new Map();
const mockPayments = new Map();
let orderSeq = 0;
let refundSeq = 0;

const TRUNCATE_SQL = `
  TRUNCATE notification_reads, notifications, payment_events, payments,
    delivery_tracking, delivery_assignments, order_items, orders, meal_schedules,
    subscriptions, daily_menus, menu_items, delivery_staff, admins,
    ratings, reviews, support_tickets, favorites, addresses, users
  RESTART IDENTITY CASCADE
`;

function signPayment(orderId, paymentId, secret = RAZORPAY_KEY_SECRET) {
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

function signWebhook(raw, secret = RAZORPAY_WEBHOOK_SECRET) {
  return crypto.createHmac('sha256', secret).update(raw).digest('hex');
}

async function postEmulator(endpoint, body) {
  const response = await fetch(`${TOOLKIT_BASE}${endpoint}?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  return { status: response.status, ok: response.ok, data };
}

async function signInPhone(digits) {
  const e164Phone = `+91${digits}`;
  const send = await postEmulator('/accounts:sendVerificationCode', {
    phoneNumber: e164Phone,
    recaptchaToken: 'emulator-test',
  });
  assert.equal(send.status, 200, JSON.stringify(send.data));
  const codesRes = await fetch(`${EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/verificationCodes`);
  const codesPayload = await codesRes.json();
  const matching = (codesPayload.verificationCodes || []).filter(
    (c) => c.phoneNumber === e164Phone && c.sessionInfo === send.data.sessionInfo
  );
  assert.ok(matching.length > 0);
  const code = matching[matching.length - 1].code;
  const verify = await postEmulator('/accounts:signInWithPhoneNumber', {
    sessionInfo: send.data.sessionInfo,
    code,
  });
  assert.equal(verify.status, 200, JSON.stringify(verify.data));
  const decoded = await verifier.verifyIdToken(verify.data.idToken);
  const uid = decoded.uid || verify.data.localId;
  createdTokens.add(verify.data.idToken);
  createdUids.add(uid);
  return { token: verify.data.idToken, uid, phone: e164Phone };
}

async function signUpEmail(email, password) {
  const res = await postEmulator('/accounts:signUp', { email, password, returnSecureToken: true });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  const decoded = await verifier.verifyIdToken(res.data.idToken);
  const uid = decoded.uid || res.data.localId;
  createdTokens.add(res.data.idToken);
  createdUids.add(uid);
  return { token: res.data.idToken, uid, email };
}

async function signInEmail(email, password) {
  const res = await fetch(`${TOOLKIT_BASE}/accounts:signInWithPassword?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const data = await res.json();
  assert.equal(res.status, 200, JSON.stringify(data));
  const decoded = await verifier.verifyIdToken(data.idToken);
  const uid = decoded.uid || data.localId;
  createdTokens.add(data.idToken);
  createdUids.add(uid);
  return { token: data.idToken, uid, email };
}

async function api(method, route, { token, body, rawBody, headers: extraHeaders } = {}) {
  const headers = { ...(extraHeaders || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (rawBody !== undefined) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
    payload = rawBody;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${route}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json };
}

async function createCustomer(digits, prefs = {}) {
  const auth = await signInPhone(digits);
  const boot = await api('POST', '/api/me/bootstrap', {
    token: auth.token,
    body: {
      displayName: prefs.displayName || `Test User ${digits.slice(-4)}`,
      localFoodPreference: prefs.foodPreference || 'VEG',
      localCuisine: prefs.cuisine || 'NORTH_INDIAN',
    },
  });
  assert.equal(boot.status, 201, JSON.stringify(boot.body));
  return { ...auth, ...boot.body };
}

function startMockGateway() {
  return new Promise((resolve) => {
    gatewayServer = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString('utf8');
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
      const expectedAuth = `Basic ${Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64')}`;
      const send = (status, data) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      if (req.headers.authorization !== expectedAuth) {
        return send(401, { error: { description: 'Invalid API key' } });
      }
      if (req.method === 'POST' && req.url === '/orders') {
        orderSeq += 1;
        const id = `order_mock_${orderSeq}`;
        const record = {
          id,
          entity: 'order',
          amount: body.amount,
          currency: body.currency || 'INR',
          receipt: body.receipt,
          notes: body.notes || {},
          status: 'created',
        };
        mockOrders.set(id, record);
        return send(200, record);
      }
      const paymentMatch = req.url.match(/^\/payments\/([^/]+)$/);
      if (req.method === 'GET' && paymentMatch) {
        const paymentId = decodeURIComponent(paymentMatch[1]);
        const payment = mockPayments.get(paymentId);
        if (!payment) return send(404, { error: { description: 'Payment not found' } });
        return send(200, payment);
      }
      const refundMatch = req.url.match(/^\/payments\/([^/]+)\/refund$/);
      if (req.method === 'POST' && refundMatch) {
        refundSeq += 1;
        return send(200, {
          id: `rfnd_mock_${refundSeq}`,
          entity: 'refund',
          payment_id: decodeURIComponent(refundMatch[1]),
          amount: body.amount,
          currency: 'INR',
          status: 'processed',
        });
      }
      return send(404, { error: { description: `Unknown mock route ${req.method} ${req.url}` } });
    });
    gatewayServer.listen(0, '127.0.0.1', () => {
      gatewayUrl = `http://127.0.0.1:${gatewayServer.address().port}`;
      resolve();
    });
  });
}

function stopGateway() {
  return new Promise((resolve) => gatewayServer.close(() => resolve()));
}

test.before(async () => {
  const emuHealth = await fetch(`${EMULATOR_URL}/`);
  assert.equal(emuHealth.status, 200, 'Firebase Auth Emulator must run on 9099');
  dbPool = createPool(config);
  await runMigrations(dbPool);
  await dbPool.query(TRUNCATE_SQL);
  // Reset catalog to the exact seeded baseline so admin CRUD tests never leak
  // extra plans/food into other test files.
  await dbPool.query('TRUNCATE plans, food_items CASCADE');
  await seedCatalog(dbPool);
  await dbPool.query("ALTER SEQUENCE support_ticket_seq RESTART WITH 200001");

  await startMockGateway();
  process.env.RAZORPAY_KEY_ID = RAZORPAY_KEY_ID;
  process.env.RAZORPAY_KEY_SECRET = RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_API_BASE = gatewayUrl;

  verifier = createFirebaseVerifier(config);
  const app = createApp({ config, dbPool, verifier });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  for (const uid of createdUids) {
    await verifier.app.auth().deleteUser(uid).catch(() => {});
  }
  if (server) await new Promise((resolve) => server.close(resolve));
  if (gatewayServer) await stopGateway();
  if (dbPool) {
    await dbPool.query(TRUNCATE_SQL).catch(() => {});
    await dbPool.query('TRUNCATE plans, food_items CASCADE').catch(() => {});
    await seedCatalog(dbPool).catch(() => {});
    await dbPool.end();
  }
  delete process.env.RAZORPAY_API_BASE;
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
});

test('admin role enforcement and admin CRUD for customers, plans, food, uploads', async () => {
  const customer = await createCustomer(testPhone(1), { displayName: 'Asha Customer' });
  ctx.customer = customer;
  const addr = await api('POST', '/api/me/addresses', {
    token: customer.token,
    body: { label: 'Home', line1: 'Flat 402, Green Meadows', city: 'Bengaluru', pincode: '560038' },
  });
  assert.equal(addr.status, 201);
  ctx.addressId = addr.body.address.id;
  ctx.addressLine1 = 'Flat 402, Green Meadows';

  // Customer cannot access admin APIs.
  assert.equal((await api('GET', '/api/admin/analytics', { token: customer.token })).status, 403);
  assert.equal((await api('GET', '/api/admin/analytics')).status, 401);

  const adminAuth = await signUpEmail(testEmail('admin-stage47'), 'AdminPass123!');
  await dbPool.query(
    "INSERT INTO admins (firebase_uid, name, email, role) VALUES ($1,'Ops Admin',$2,'super_admin')",
    [adminAuth.uid, adminAuth.email]
  );
  ctx.admin = adminAuth;

  const me = await api('GET', '/api/admin/me', { token: adminAuth.token });
  assert.equal(me.status, 200);
  assert.equal(me.body.admin.email, adminAuth.email);

  const analytics = await api('GET', '/api/admin/analytics', { token: adminAuth.token });
  assert.equal(analytics.status, 200);
  assert.equal(analytics.body.analytics.totalCustomers, 1);
  assert.equal(typeof analytics.body.analytics.revenue, 'number');

  const list = await api('GET', '/api/admin/customers?search=Asha', { token: adminAuth.token });
  assert.equal(list.status, 200);
  assert.equal(list.body.customers.length, 1);
  assert.equal(list.body.customers[0].uid, customer.uid);

  // Customer detail endpoint.
  const detail = await api('GET', `/api/admin/customers/${customer.uid}`, { token: adminAuth.token });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.customer.name, 'Asha Customer');
  assert.equal(detail.body.addresses.length, 1);

  // Disable customer -> API blocked; re-enable -> works.
  const disable = await api('PATCH', `/api/admin/customers/${customer.uid}/active`, {
    token: adminAuth.token,
    body: { isActive: false },
  });
  assert.equal(disable.status, 200);
  assert.equal(disable.body.isActive, false);
  const blocked = await api('GET', '/api/me', { token: customer.token });
  // When Firebase Admin can disable the account the token itself is rejected
  // (401); otherwise the backend still blocks via users.is_active (403).
  assert.ok([401, 403].includes(blocked.status), JSON.stringify(blocked.body));
  assert.ok(['ACCOUNT_DISABLED', 'INVALID_ID_TOKEN'].includes(blocked.body.error.code));
  const blockedSubs = await api('GET', '/api/subscriptions', { token: customer.token });
  assert.ok([401, 403].includes(blockedSubs.status));
  const enable = await api('PATCH', `/api/admin/customers/${customer.uid}/active`, {
    token: adminAuth.token,
    body: { isActive: true },
  });
  assert.equal(enable.status, 200);
  assert.equal((await api('GET', '/api/me', { token: customer.token })).status, 200);

  // Plan CRUD.
  const createPlan = await api('POST', '/api/admin/plans', {
    token: adminAuth.token,
    body: {
      name: 'Admin Test Plan',
      tagline: 'Short trial plan',
      diet: 'VEG',
      cuisine: 'NORTH_INDIAN',
      monthlyPrice: 1000,
      durationDays: 5,
      mealsPerDay: 2,
      nutritionPerDay: { calories: 1400, protein: 55 },
      mealDetails: ['Lunch', 'Dinner'],
      deliveryDetails: { slots: ['Lunch 12:30–2:30 PM'], radiusKm: 8 },
      isPopular: false,
    },
  });
  assert.equal(createPlan.status, 201, JSON.stringify(createPlan.body));
  assert.equal(createPlan.body.plan.monthlyPrice, 1000);
  assert.equal(createPlan.body.plan.totalMeals, 10);
  ctx.testPlan = createPlan.body.plan;
  const patchPlan = await api('PATCH', `/api/admin/plans/${ctx.testPlan.id}`, {
    token: adminAuth.token,
    body: { monthlyPrice: 1250 },
  });
  assert.equal(patchPlan.status, 200);
  assert.equal(patchPlan.body.plan.monthlyPrice, 1250);
  assert.equal(patchPlan.body.plan.durationDays, 5);
  assert.equal(
    (await api('POST', '/api/admin/plans', {
      token: adminAuth.token,
      body: { name: 'Bad Plan', diet: 'VEGAN', cuisine: 'NORTH_INDIAN', monthlyPrice: 100, durationDays: 5, mealsPerDay: 2 },
    })).status,
    400
  );
  assert.equal((await api('DELETE', `/api/admin/plans/${ctx.testPlan.id}`, { token: adminAuth.token })).status, 200);
  const publicPlansAfter = await api('GET', '/api/plans?diet=VEG&cuisine=NORTH_INDIAN');
  assert.ok(!publicPlansAfter.body.some((p) => p.id === ctx.testPlan.id));

  // Food CRUD (imageUrl + validation).
  const createFood = await api('POST', '/api/admin/food', {
    token: adminAuth.token,
    body: {
      name: 'Admin Oats Bowl',
      description: 'Steel-cut oats with fruit and nuts for a filling start.',
      diet: 'VEG',
      cuisine: 'NORTH_INDIAN',
      mealType: 'BREAKFAST',
      ingredients: ['Oats', 'Milk', 'Banana'],
      nutrition: { calories: 320, protein: 12, carbs: 50, fat: 8, fiber: 6 },
      imageKey: 'bowl',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
      allergens: ['Nuts'],
      spiceLevel: 'Mild',
      portion: '1 bowl',
      rating: 4.4,
      ratingCount: 12,
    },
  });
  assert.equal(createFood.status, 201, JSON.stringify(createFood.body));
  assert.equal(createFood.body.food.imageUrl, 'https://res.cloudinary.com/demo/image/upload/sample.jpg');
  ctx.createdFood = createFood.body.food;
  const patchedFood = await api('PATCH', `/api/admin/food/${ctx.createdFood.id}`, {
    token: adminAuth.token,
    body: { name: 'Admin Oats Bowl Deluxe' },
  });
  assert.equal(patchedFood.status, 200);
  assert.equal(patchedFood.body.food.name, 'Admin Oats Bowl Deluxe');
  assert.equal(
    (await api('POST', '/api/admin/food', {
      token: adminAuth.token,
      body: {
        name: 'Bad Image Dish', description: 'Has an insecure image URL value.',
        diet: 'VEG', cuisine: 'NORTH_INDIAN', mealType: 'LUNCH',
        ingredients: ['Rice'], nutrition: { calories: 100, protein: 1, carbs: 1, fat: 1, fiber: 1 },
        imageUrl: 'http://insecure.example.com/a.jpg',
      },
    })).status,
    400
  );
  assert.equal((await api('DELETE', `/api/admin/food/${ctx.createdFood.id}`, { token: adminAuth.token })).status, 200);

  // Cloudinary signature: honest 503 without credentials, real signature with credentials.
  const savedCloud = {
    cloud: process.env.CLOUDINARY_CLOUD_NAME,
    key: process.env.CLOUDINARY_API_KEY,
    secret: process.env.CLOUDINARY_API_SECRET,
  };
  delete process.env.CLOUDINARY_CLOUD_NAME;
  delete process.env.CLOUDINARY_API_KEY;
  delete process.env.CLOUDINARY_API_SECRET;
  const unconfigured = await api('POST', '/api/admin/uploads/cloudinary-signature', {
    token: adminAuth.token,
    body: { folder: 'savimane/food' },
  });
  assert.equal(unconfigured.status, 503);
  assert.equal(unconfigured.body.error.code, 'UPLOADS_NOT_CONFIGURED');
  process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
  process.env.CLOUDINARY_API_KEY = 'demo-key';
  process.env.CLOUDINARY_API_SECRET = 'demo-secret';
  const configured = await api('POST', '/api/admin/uploads/cloudinary-signature', {
    token: adminAuth.token,
    body: { folder: 'savimane/food' },
  });
  assert.equal(configured.status, 200);
  assert.equal(configured.body.upload.cloudName, 'demo-cloud');
  const expectedSig = crypto
    .createHash('sha1')
    .update(`folder=savimane/food&timestamp=${configured.body.upload.timestamp}demo-secret`)
    .digest('hex');
  assert.equal(configured.body.upload.signature, expectedSig);
  if (savedCloud.cloud === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
  else process.env.CLOUDINARY_CLOUD_NAME = savedCloud.cloud;
  if (savedCloud.key === undefined) delete process.env.CLOUDINARY_API_KEY;
  else process.env.CLOUDINARY_API_KEY = savedCloud.key;
  if (savedCloud.secret === undefined) delete process.env.CLOUDINARY_API_SECRET;
  else process.env.CLOUDINARY_API_SECRET = savedCloud.secret;
});

test('subscription stays PENDING until gateway-verified payment activates it', async () => {
  const { token, uid } = ctx.customer;
  const today = todayISO();

  const plans = await api('GET', '/api/plans?diet=VEG&cuisine=NORTH_INDIAN');
  assert.equal(plans.status, 200);
  const plan = plans.body[0];
  ctx.plan = plan;

  const created = await api('POST', '/api/subscriptions', {
    token,
    body: { planId: plan.id, addressId: ctx.addressId, startDate: today },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const sub = created.body.subscription;
  assert.equal(sub.status, 'PENDING');
  assert.equal(sub.priceAmount, plan.monthlyPrice);
  assert.equal(sub.addressId, ctx.addressId);
  assert.equal(sub.activatedAt, null);
  ctx.subscription = sub;

  const schedules = await dbPool.query('SELECT COUNT(*)::int AS count FROM meal_schedules WHERE subscription_id = $1', [sub.id]);
  assert.equal(schedules.rows[0].count, 0, 'No meal schedule may exist before payment');

  // Mismatched diet/cuisine plan is rejected.
  const mismatched = await api('GET', '/api/plans?diet=NON_VEG&cuisine=NORTH_INDIAN');
  const mismatchSub = await api('POST', '/api/subscriptions', {
    token,
    body: { planId: mismatched.body[0].id, startDate: today },
  });
  assert.equal(mismatchSub.status, 409);
  assert.equal(mismatchSub.body.error.code, 'PREFERENCE_MISMATCH');

  // Past start date rejected.
  assert.equal(
    (await api('POST', '/api/subscriptions', {
      token,
      body: { planId: plan.id, startDate: addDaysISO(today, -1) },
    })).status,
    400
  );

  // Create payment order; client-supplied amount is ignored.
  const payCreated = await api('POST', '/api/payments/create-order', {
    token,
    body: { subscriptionId: sub.id, amount: 1 },
  });
  assert.equal(payCreated.status, 201, JSON.stringify(payCreated.body));
  const pay = payCreated.body;
  assert.equal(pay.amount, Math.round(plan.monthlyPrice * 100));
  assert.equal(pay.amountInRupees, plan.monthlyPrice);
  assert.equal(pay.keyId, RAZORPAY_KEY_ID);
  assert.match(pay.razorpayOrderId, /^order_mock_\d+$/);
  assert.equal(mockOrders.get(pay.razorpayOrderId).amount, pay.amount, 'Gateway must receive server-side amount');
  ctx.paymentOrder = pay;

  // Bad signature rejected; subscription remains PENDING.
  const badVerify = await api('POST', '/api/payments/verify', {
    token,
    body: {
      razorpayOrderId: pay.razorpayOrderId,
      razorpayPaymentId: 'pay_mock_bad',
      razorpaySignature: signPayment(pay.razorpayOrderId, 'pay_mock_bad', 'wrong-secret'),
    },
  });
  assert.equal(badVerify.status, 400);
  assert.equal(badVerify.body.error.code, 'PAYMENT_VERIFICATION_FAILED');
  let subRow = await dbPool.query('SELECT status, activated_at FROM subscriptions WHERE id = $1', [sub.id]);
  assert.equal(subRow.rows[0].status, 'PENDING');
  assert.equal(subRow.rows[0].activated_at, null);

  // Registered gateway payment with status captured -> verify activates.
  mockPayments.set('pay_mock_1', {
    id: 'pay_mock_1', entity: 'payment', order_id: pay.razorpayOrderId,
    amount: pay.amount, currency: 'INR', status: 'captured', method: 'upi',
  });
  const verify = await api('POST', '/api/payments/verify', {
    token,
    body: {
      razorpayOrderId: pay.razorpayOrderId,
      razorpayPaymentId: 'pay_mock_1',
      razorpaySignature: signPayment(pay.razorpayOrderId, 'pay_mock_1'),
    },
  });
  assert.equal(verify.status, 200, JSON.stringify(verify.body));
  assert.equal(verify.body.success, true);
  assert.equal(verify.body.activated, true);

  subRow = await dbPool.query('SELECT status, activated_at FROM subscriptions WHERE id = $1', [sub.id]);
  assert.equal(subRow.rows[0].status, 'ACTIVE');
  assert.ok(subRow.rows[0].activated_at);
  const payRow = await dbPool.query('SELECT status, razorpay_payment_id FROM payments WHERE id = $1', [pay.paymentId]);
  assert.equal(payRow.rows[0].status, 'CAPTURED');
  assert.equal(payRow.rows[0].razorpay_payment_id, 'pay_mock_1');
  const scheduleCount = await dbPool.query('SELECT COUNT(*)::int AS count FROM meal_schedules WHERE subscription_id = $1', [sub.id]);
  assert.equal(scheduleCount.rows[0].count, plan.durationDays * plan.mealsPerDay);
  const notif = await dbPool.query(
    "SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND reference_key = $2",
    [uid, `payment:${pay.paymentId}:activated`]
  );
  assert.equal(notif.rows[0].count, 1);

  // Re-verify is idempotent.
  const again = await api('POST', '/api/payments/verify', {
    token,
    body: {
      razorpayOrderId: pay.razorpayOrderId,
      razorpayPaymentId: 'pay_mock_1',
      razorpaySignature: signPayment(pay.razorpayOrderId, 'pay_mock_1'),
    },
  });
  assert.equal(again.status, 200);
  assert.equal(again.body.alreadyProcessed, true);

  const list = await api('GET', '/api/subscriptions', { token });
  assert.ok(list.body.subscriptions.some((s) => s.id === sub.id && s.status === 'ACTIVE'));
});

test('webhook verifies raw-body signature, applies capture once and dedupes retries', async () => {
  const { token } = ctx.customer;
  const created = await api('POST', '/api/subscriptions', {
    token,
    body: { planId: ctx.plan.id, addressId: ctx.addressId, startDate: todayISO() },
  });
  assert.equal(created.status, 201);
  const sub = created.body.subscription;
  ctx.webhookSubscription = sub;

  const payRes = await api('POST', '/api/payments/create-order', {
    token,
    body: { subscriptionId: sub.id },
  });
  assert.equal(payRes.status, 201);
  const pay = payRes.body;
  ctx.webhookPayment = pay;
  mockPayments.set('pay_mock_2', {
    id: 'pay_mock_2', entity: 'payment', order_id: pay.razorpayOrderId,
    amount: pay.amount, currency: 'INR', status: 'captured', method: 'card',
  });

  const event = {
    id: 'evt_mock_capture_1',
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_mock_2',
          entity: 'payment',
          amount: pay.amount,
          currency: 'INR',
          status: 'captured',
          order_id: pay.razorpayOrderId,
          method: 'card',
        },
      },
    },
  };
  const raw = JSON.stringify(event);

  // Signature computed for different bytes is rejected.
  const bad = await api('POST', '/api/payments/webhook', {
    rawBody: raw,
    headers: { 'x-razorpay-signature': signWebhook(`${raw} `) },
  });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'INVALID_WEBHOOK_SIGNATURE');
  assert.equal(
    (await dbPool.query('SELECT status FROM subscriptions WHERE id = $1', [sub.id])).rows[0].status,
    'PENDING'
  );

  // Valid webhook activates the subscription.
  const good = await api('POST', '/api/payments/webhook', {
    rawBody: raw,
    headers: { 'x-razorpay-signature': signWebhook(raw) },
  });
  assert.equal(good.status, 200, JSON.stringify(good.body));
  assert.equal(good.body.received, true);
  assert.equal(good.body.activated, true);
  assert.equal(
    (await dbPool.query('SELECT status FROM subscriptions WHERE id = $1', [sub.id])).rows[0].status,
    'ACTIVE'
  );
  assert.equal(
    (await dbPool.query('SELECT status FROM payments WHERE id = $1', [pay.paymentId])).rows[0].status,
    'CAPTURED'
  );

  // Exact retry is deduped by provider event id.
  const retry = await api('POST', '/api/payments/webhook', {
    rawBody: raw,
    headers: { 'x-razorpay-signature': signWebhook(raw) },
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.duplicate, true);
  const evtCount = await dbPool.query(
    'SELECT COUNT(*)::int AS count FROM payment_events WHERE provider_event_id = $1',
    ['evt_mock_capture_1']
  );
  assert.equal(evtCount.rows[0].count, 1);

  // Wrong amount with a valid signature rolls back cleanly (event not recorded).
  const wrongAmountRaw = JSON.stringify({
    ...event,
    id: 'evt_mock_capture_bad_amount',
    payload: { payment: { entity: { ...event.payload.payment.entity, amount: 1 } } },
  });
  const wrongAmount = await api('POST', '/api/payments/webhook', {
    rawBody: wrongAmountRaw,
    headers: { 'x-razorpay-signature': signWebhook(wrongAmountRaw) },
  });
  assert.equal(wrongAmount.status, 400);
  assert.equal(wrongAmount.body.error.code, 'PAYMENT_AMOUNT_MISMATCH');
  const badEvt = await dbPool.query(
    'SELECT COUNT(*)::int AS count FROM payment_events WHERE provider_event_id = $1',
    ['evt_mock_capture_bad_amount']
  );
  assert.equal(badEvt.rows[0].count, 0);

  // Failed payment webhook marks payment FAILED but does not touch subscription.
  const subPending = await api('POST', '/api/subscriptions', {
    token,
    body: { planId: ctx.plan.id, addressId: ctx.addressId, startDate: todayISO() },
  });
  const payPending = await api('POST', '/api/payments/create-order', {
    token,
    body: { subscriptionId: subPending.body.subscription.id },
  });
  const failedRaw = JSON.stringify({
    id: 'evt_mock_failed_1',
    event: 'payment.failed',
    payload: {
      payment: {
        entity: {
          id: 'pay_mock_failed',
          order_id: payPending.body.razorpayOrderId,
          amount: payPending.body.amount,
          currency: 'INR',
          status: 'failed',
          error_description: 'Insufficient funds',
        },
      },
    },
  });
  const failed = await api('POST', '/api/payments/webhook', {
    rawBody: failedRaw,
    headers: { 'x-razorpay-signature': signWebhook(failedRaw) },
  });
  assert.equal(failed.status, 200);
  assert.equal(
    (await dbPool.query('SELECT status FROM payments WHERE id = $1', [payPending.body.paymentId])).rows[0].status,
    'FAILED'
  );
  assert.equal(
    (await dbPool.query('SELECT status FROM subscriptions WHERE id = $1', [subPending.body.subscription.id])).rows[0].status,
    'PENDING'
  );
  ctx.pendingSubscription = subPending.body.subscription;
  ctx.failedPayment = payPending.body;
});

test('curated daily menus feed order generation; generation is idempotent and preserves snapshots', async () => {
  const { token } = ctx.customer;
  const tomorrow = addDaysISO(todayISO(), 1);

  const dishes = await dbPool.query(
    `SELECT id, name, meal_type FROM food_items
     WHERE diet = 'VEG' AND cuisine = 'NORTH_INDIAN' AND is_active = TRUE
     ORDER BY sort_order`
  );
  const picks = {};
  for (const meal of ['BREAKFAST', 'LUNCH', 'DINNER']) {
    const match = dishes.rows.find((d) => d.meal_type === meal);
    assert.ok(match, `Seeded VEG/NORTH_INDIAN ${meal} dish must exist`);
    picks[meal] = match;
  }
  const curatedIds = [picks.BREAKFAST.id, picks.LUNCH.id, picks.DINNER.id];

  // Invalid menu: wrong diet dish / missing meal.
  const wrongDietDish = await dbPool.query(
    "SELECT id FROM food_items WHERE diet = 'NON_VEG' AND cuisine = 'NORTH_INDIAN' AND meal_type = 'LUNCH' LIMIT 1"
  );
  const invalidMenu = await api('POST', '/api/admin/menus', {
    token: ctx.admin.token,
    body: {
      date: tomorrow, diet: 'VEG', cuisine: 'NORTH_INDIAN',
      foodItemIds: [curatedIds[0], wrongDietDish.rows[0].id, curatedIds[2]],
    },
  });
  assert.equal(invalidMenu.status, 400);
  assert.equal(
    (await api('POST', '/api/admin/menus', {
      token: ctx.admin.token,
      body: { date: tomorrow, diet: 'VEG', cuisine: 'NORTH_INDIAN', foodItemIds: curatedIds.slice(0, 2) },
    })).status,
    400
  );

  const menuRes = await api('POST', '/api/admin/menus', {
    token: ctx.admin.token,
    body: { date: tomorrow, diet: 'VEG', cuisine: 'NORTH_INDIAN', foodItemIds: curatedIds },
  });
  assert.equal(menuRes.status, 201, JSON.stringify(menuRes.body));
  assert.equal(menuRes.body.menu.menuDate, tomorrow);
  ctx.menu = menuRes.body.menu;

  // Public menu for offset=1 serves exactly the curated dishes per meal.
  const publicMenu = await api('GET', '/api/menu/daily?offset=1&diet=VEG&cuisine=NORTH_INDIAN');
  assert.equal(publicMenu.status, 200);
  assert.equal(publicMenu.body.dateISO, tomorrow);
  const byMeal = Object.fromEntries(publicMenu.body.sections.map((s) => [s.mealType, s.items.map((i) => i.id)]));
  assert.deepEqual(byMeal.BREAKFAST, [picks.BREAKFAST.id]);
  assert.deepEqual(byMeal.LUNCH, [picks.LUNCH.id]);
  assert.deepEqual(byMeal.DINNER, [picks.DINNER.id]);

  // Other diet/cuisine remains isolated (unaffected by the curated menu).
  const otherCombo = await api('GET', '/api/menu/daily?offset=1&diet=NON_VEG&cuisine=SOUTH_INDIAN');
  assert.equal(otherCombo.status, 200);
  for (const s of otherCombo.body.sections) {
    for (const item of s.items) {
      assert.equal(item.diet, 'NON_VEG');
      assert.equal(item.cuisine, 'SOUTH_INDIAN');
    }
  }

  // Generate orders for tomorrow.
  const gen = await api('POST', '/api/admin/jobs/generate-orders', {
    token: ctx.admin.token,
    body: { date: tomorrow },
  });
  assert.equal(gen.status, 200, JSON.stringify(gen.body));
  assert.equal(gen.body.ordersCreated, 6, 'Two active 3-meal subscriptions should generate 6 orders');
  assert.equal(gen.body.skippedSubscriptions.length, 0);

  const ordersForSub = await dbPool.query(
    `SELECT * FROM orders WHERE subscription_id = $1 AND order_date = $2 ORDER BY meal_type`,
    [ctx.webhookSubscription.id, tomorrow]
  );
  assert.equal(ordersForSub.rowCount, 3);
  for (const order of ordersForSub.rows) {
    assert.equal(order.status, 'PREPARING');
    assert.equal(order.diet, 'VEG');
    assert.equal(order.cuisine, 'NORTH_INDIAN');
    assert.equal(order.address_snapshot.line1, ctx.addressLine1);
    const items = await dbPool.query('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
    assert.equal(items.rowCount, 1);
    assert.equal(items.rows[0].food_item_id, picks[order.meal_type].id);
    assert.equal(items.rows[0].food_snapshot.name, picks[order.meal_type].name);
    assert.equal(items.rows[0].food_snapshot.diet, 'VEG');
    assert.equal(items.rows[0].food_snapshot.cuisine, 'NORTH_INDIAN');
  }
  const schedules = await dbPool.query(
    `SELECT COUNT(*)::int AS count FROM meal_schedules
     WHERE subscription_id = $1 AND schedule_date = $2 AND status = 'ORDERED'`,
    [ctx.webhookSubscription.id, tomorrow]
  );
  assert.equal(schedules.rows[0].count, 3);
  ctx.ordersTomorrow = ordersForSub.rows;

  // Idempotent re-run creates nothing and skips active subscriptions.
  const countBefore = (await dbPool.query('SELECT COUNT(*)::int AS count FROM orders WHERE order_date = $1', [tomorrow])).rows[0].count;
  const genAgain = await api('POST', '/api/admin/jobs/generate-orders', {
    token: ctx.admin.token,
    body: { date: tomorrow },
  });
  assert.equal(genAgain.status, 200);
  assert.equal(genAgain.body.ordersCreated, 0);
  assert.ok(genAgain.body.skippedSubscriptions.includes(ctx.webhookSubscription.id));
  const countAfter = (await dbPool.query('SELECT COUNT(*)::int AS count FROM orders WHERE order_date = $1', [tomorrow])).rows[0].count;
  assert.equal(countAfter, countBefore);

  // Snapshots stay immutable after address + food edits.
  const originalName = picks.LUNCH.name;
  await api('PATCH', `/api/me/addresses/${ctx.addressId}`, {
    token,
    body: { line1: 'New Address Line 99' },
  });
  await api('PATCH', `/api/admin/food/${picks.LUNCH.id}`, {
    token: ctx.admin.token,
    body: { name: `${originalName} Renamed` },
  });
  const lunchOrder = ctx.ordersTomorrow.find((o) => o.meal_type === 'LUNCH');
  const snapshotAfter = await dbPool.query(
    `SELECT o.address_snapshot, oi.food_snapshot
     FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.id = $1`,
    [lunchOrder.id]
  );
  assert.equal(snapshotAfter.rows[0].address_snapshot.line1, ctx.addressLine1);
  assert.equal(snapshotAfter.rows[0].food_snapshot.name, originalName);
  // Restore food name for clarity in later assertions.
  await api('PATCH', `/api/admin/food/${picks.LUNCH.id}`, {
    token: ctx.admin.token,
    body: { name: originalName },
  });

  // Customer order endpoints: owner sees order, another customer gets 404.
  const other = await createCustomer(testPhone(2), { displayName: 'Other Customer' });
  ctx.otherCustomer = other;
  const ownOrder = await api('GET', `/api/orders/${lunchOrder.id}`, { token });
  assert.equal(ownOrder.status, 200);
  assert.equal(ownOrder.body.order.items.length, 1);
  assert.equal(ownOrder.body.order.items[0].name, originalName);
  assert.equal((await api('GET', `/api/orders/${lunchOrder.id}`, { token: other.token })).status, 404);
  assert.equal((await api('GET', `/api/orders/${lunchOrder.id}/tracking`, { token: other.token })).status, 404);

  const list = await api('GET', `/api/orders?date=${tomorrow}`, { token });
  assert.equal(list.status, 200);
  assert.ok(list.body.orders.length >= 3);
});

test('delivery staff provisioning, assignment ownership, state machine and tracking', async () => {
  const staffEmail = testEmail('delivery-stage47');
  const staffPassword = 'DeliveryPass123!';
  const created = await api('POST', '/api/admin/delivery-staff', {
    token: ctx.admin.token,
    body: {
      name: 'Ravi Courier',
      email: staffEmail,
      phone: '+919811100099',
      password: staffPassword,
      vehicleType: 'bike',
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  ctx.staff = created.body.staff;
  assert.equal(created.body.staff.isActive, true);

  assert.equal(
    (await api('POST', '/api/admin/delivery-staff', {
      token: ctx.admin.token,
      body: { name: 'Dup Courier', email: staffEmail, phone: '+919811100098', password: staffPassword },
    })).status,
    409
  );

  const staffAuth = await signInEmail(staffEmail, staffPassword);
  ctx.staffAuth = staffAuth;

  // Customers cannot call delivery APIs.
  assert.equal((await api('GET', '/api/delivery/me', { token: ctx.customer.token })).status, 403);
  const me = await api('GET', '/api/delivery/me', { token: staffAuth.token });
  assert.equal(me.status, 200);
  assert.equal(me.body.staff.name, 'Ravi Courier');

  // Second staff for cross-staff IDOR check.
  const secondEmail = testEmail('delivery2-stage47');
  const second = await api('POST', '/api/admin/delivery-staff', {
    token: ctx.admin.token,
    body: {
      name: 'Neha Courier',
      email: secondEmail,
      phone: '+919811100097',
      password: staffPassword,
      vehicleType: 'scooter',
    },
  });
  assert.equal(second.status, 201);
  createdUids.add(second.body.staff.uid);
  createdUids.add(ctx.staff.uid);
  const staff2Auth = await signInEmail(secondEmail, staffPassword);

  const lunchOrder = ctx.ordersTomorrow.find((o) => o.meal_type === 'LUNCH');

  // Kitchen marks READY; admin cannot fake delivery statuses.
  const ready = await api('PATCH', `/api/admin/orders/${lunchOrder.id}/status`, {
    token: ctx.admin.token,
    body: { status: 'READY' },
  });
  assert.equal(ready.status, 200);
  assert.ok(ready.body.order.readyAt);
  const blocked = await api('PATCH', `/api/admin/orders/${lunchOrder.id}/status`, {
    token: ctx.admin.token,
    body: { status: 'OUT_FOR_DELIVERY' },
  });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.error.code, 'USE_DELIVERY_APP');

  // Assign to staff 1.
  const assigned = await api('POST', `/api/admin/orders/${lunchOrder.id}/assign`, {
    token: ctx.admin.token,
    body: { deliveryStaffId: ctx.staff.id },
  });
  assert.equal(assigned.status, 201, JSON.stringify(assigned.body));
  const assignment = assigned.body.assignment;
  ctx.assignment = assignment;
  assert.equal(assignment.status, 'ASSIGNED');
  assert.equal(assignment.priority, 2);
  assert.equal(assignment.priorityLabel, 'Medium');
  assert.equal(assignment.address.line1, ctx.addressLine1);
  assert.equal(assignment.items.length, 1);
  const orderAfterAssign = await dbPool.query('SELECT status FROM orders WHERE id = $1', [lunchOrder.id]);
  assert.equal(orderAfterAssign.rows[0].status, 'ASSIGNED');

  const activeList = await api('GET', '/api/delivery/assignments?scope=active', { token: staffAuth.token });
  assert.equal(activeList.status, 200);
  assert.ok(activeList.body.assignments.some((a) => a.id === assignment.id));

  // Other staff cannot read or update this assignment.
  assert.equal((await api('GET', `/api/delivery/assignments/${assignment.id}`, { token: staff2Auth.token })).status, 404);
  assert.equal(
    (await api('PATCH', `/api/delivery/assignments/${assignment.id}/status`, {
      token: staff2Auth.token,
      body: { status: 'ACCEPTED' },
    })).status,
    404
  );

  // Strict state machine.
  const invalidSkip = await api('PATCH', `/api/delivery/assignments/${assignment.id}/status`, {
    token: staffAuth.token,
    body: { status: 'DELIVERED' },
  });
  assert.equal(invalidSkip.status, 409);
  assert.equal(invalidSkip.body.error.code, 'INVALID_TRANSITION');

  const subBefore = await dbPool.query('SELECT meals_delivered FROM subscriptions WHERE id = $1', [ctx.webhookSubscription.id]);

  const accept = await api('PATCH', `/api/delivery/assignments/${assignment.id}/status`, {
    token: staffAuth.token,
    body: { status: 'ACCEPTED' },
  });
  assert.equal(accept.status, 200);
  assert.ok(accept.body.assignment.acceptedAt);

  const picked = await api('PATCH', `/api/delivery/assignments/${assignment.id}/status`, {
    token: staffAuth.token,
    body: { status: 'PICKED_UP' },
  });
  assert.equal(picked.status, 200);
  assert.ok(picked.body.assignment.pickedUpAt);

  // Admin cannot reassign once picked up.
  const reassignBlocked = await api('POST', `/api/admin/orders/${lunchOrder.id}/assign`, {
    token: ctx.admin.token,
    body: { deliveryStaffId: second.body.staff.id },
  });
  assert.equal(reassignBlocked.status, 409);
  assert.equal(reassignBlocked.body.error.code, 'ASSIGNMENT_IN_PROGRESS');

  const location = await api('POST', `/api/delivery/assignments/${assignment.id}/location`, {
    token: staffAuth.token,
    body: { latitude: 12.9716, longitude: 77.5946, note: 'Near pickup point' },
  });
  assert.equal(location.status, 201);
  assert.equal(location.body.success, true);

  const out = await api('PATCH', `/api/delivery/assignments/${assignment.id}/status`, {
    token: staffAuth.token,
    body: { status: 'OUT_FOR_DELIVERY', latitude: 12.972, longitude: 77.595 },
  });
  assert.equal(out.status, 200);
  const delivered = await api('PATCH', `/api/delivery/assignments/${assignment.id}/status`, {
    token: staffAuth.token,
    body: { status: 'DELIVERED' },
  });
  assert.equal(delivered.status, 200);
  assert.ok(delivered.body.assignment.deliveredAt);

  const orderRow = await dbPool.query('SELECT status, delivered_at FROM orders WHERE id = $1', [lunchOrder.id]);
  assert.equal(orderRow.rows[0].status, 'DELIVERED');
  assert.ok(orderRow.rows[0].delivered_at);
  const subAfter = await dbPool.query('SELECT meals_delivered FROM subscriptions WHERE id = $1', [ctx.webhookSubscription.id]);
  assert.equal(subAfter.rows[0].meals_delivered, subBefore.rows[0].meals_delivered + 1);

  const trackingCount = await dbPool.query('SELECT COUNT(*)::int AS count FROM delivery_tracking WHERE order_id = $1', [lunchOrder.id]);
  assert.ok(trackingCount.rows[0].count >= 5);

  const staffTracking = await api('GET', `/api/delivery/assignments/${assignment.id}/tracking`, { token: staffAuth.token });
  assert.equal(staffTracking.status, 200);
  assert.ok(staffTracking.body.tracking.some((t) => t.latitude === 12.9716));

  const history = await api('GET', '/api/delivery/assignments?scope=history', { token: staffAuth.token });
  assert.ok(history.body.assignments.some((a) => a.id === assignment.id && a.status === 'DELIVERED'));
  const activeAfter = await api('GET', '/api/delivery/assignments?scope=active', { token: staffAuth.token });
  assert.ok(!activeAfter.body.assignments.some((a) => a.id === assignment.id));

  const customerTracking = await api('GET', `/api/orders/${lunchOrder.id}/tracking`, { token: ctx.customer.token });
  assert.equal(customerTracking.status, 200);
  assert.ok(customerTracking.body.tracking.length >= 5);

  // Customer notifications include delivery lifecycle.
  const notifications = await dbPool.query(
    "SELECT title FROM notifications WHERE user_id = $1 AND type = 'delivery' ORDER BY created_at ASC",
    [ctx.customer.uid]
  );
  const titles = notifications.rows.map((r) => r.title);
  assert.ok(titles.includes('Delivery partner assigned'));
  assert.ok(titles.includes('Meal delivered'));

  // Delivered order cannot be reassigned.
  const deliveredAssign = await api('POST', `/api/admin/orders/${lunchOrder.id}/assign`, {
    token: ctx.admin.token,
    body: { deliveryStaffId: ctx.staff.id },
  });
  assert.equal(deliveredAssign.status, 409);

  ctx.deliveredOrder = lunchOrder;
});

test('ratings, reviews, support replies, notification reads and broadcasts', async () => {
  const { token, uid } = ctx.customer;
  const otherOrder = ctx.ordersTomorrow.find((o) => o.meal_type === 'BREAKFAST');

  // Cannot rate a non-delivered order.
  const notDelivered = await api('POST', `/api/orders/${otherOrder.id}/rate`, {
    token,
    body: { taste: 5, foodQuality: 5, packaging: 5, deliveryExperience: 5, comment: 'Too early' },
  });
  assert.equal(notDelivered.status, 400);
  assert.equal(notDelivered.body.error.code, 'ORDER_NOT_DELIVERED');

  const rated = await api('POST', `/api/orders/${ctx.deliveredOrder.id}/rate`, {
    token,
    body: { taste: 5, foodQuality: 4, packaging: 5, deliveryExperience: 5, comment: 'Fresh and warm.' },
  });
  assert.equal(rated.status, 201, JSON.stringify(rated.body));
  ctx.rating = rated.body.rating;
  assert.ok(ctx.rating.id);
  assert.equal(ctx.rating.foodQuality, 4);

  assert.equal(
    (await api('POST', `/api/orders/${ctx.deliveredOrder.id}/rate`, {
      token,
      body: { taste: 6, foodQuality: 4, packaging: 5, deliveryExperience: 5 },
    })).status,
    400
  );

  const adminRatings = await api('GET', '/api/admin/ratings', { token: ctx.admin.token });
  assert.equal(adminRatings.status, 200);
  assert.ok(adminRatings.body.ratings.some((r) => r.id === ctx.rating.id));
  const respondRating = await api('PATCH', `/api/admin/ratings/${ctx.rating.id}/response`, {
    token: ctx.admin.token,
    body: { response: 'Thank you for the kind words!' },
  });
  assert.equal(respondRating.status, 200);
  const ratingNotif = await dbPool.query(
    "SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND title = 'SaviMane replied to your rating'",
    [uid]
  );
  assert.equal(ratingNotif.rows[0].count, 1);

  // Reviews: customer creates, admin lists + responds.
  const foodId = ctx.menu.foodItemIds[0];
  const review = await api('POST', '/api/reviews', {
    token,
    body: { foodItemId: foodId, rating: 5, title: 'Loved it', body: 'Really tasty and fresh.' },
  });
  assert.equal(review.status, 201, JSON.stringify(review.body));
  ctx.review = review.body.review;
  assert.equal((await api('POST', '/api/reviews', { token, body: { foodItemId: 'no-such-dish', rating: 5, body: 'Nice food.' } })).status, 404);
  assert.equal((await api('POST', '/api/reviews', { body: { foodItemId: foodId, rating: 5, body: 'Anonymous attempt' } })).status, 401);
  const publicReviews = await api('GET', `/api/reviews?foodItemId=${foodId}`);
  assert.ok(publicReviews.body.reviews.some((r) => r.id === ctx.review.id));
  const adminReviews = await api('GET', '/api/admin/reviews', { token: ctx.admin.token });
  assert.ok(adminReviews.body.reviews.some((r) => r.id === ctx.review.id));
  assert.equal(
    (await api('PATCH', `/api/admin/reviews/${ctx.review.id}/response`, {
      token: ctx.admin.token,
      body: { response: 'Glad you enjoyed it!' },
    })).status,
    200
  );

  // Support ticket lifecycle + admin response notification.
  const ticket = await api('POST', '/api/me/support-tickets', {
    token,
    body: { category: 'Delivery', message: 'Please call before arriving at the gate.' },
  });
  assert.equal(ticket.status, 201);
  const ticketCode = ticket.body.ticket.id;
  const adminTickets = await api('GET', '/api/admin/support-tickets?status=OPEN', { token: ctx.admin.token });
  assert.equal(adminTickets.status, 200);
  const adminTicket = adminTickets.body.tickets.find((t) => t.ticketCode === ticketCode);
  assert.ok(adminTicket);
  assert.equal(
    (await api('PATCH', `/api/admin/support-tickets/${adminTicket.id}`, {
      token: ctx.admin.token,
      body: { status: 'NOT_A_STATUS' },
    })).status,
    400
  );
  const responded = await api('PATCH', `/api/admin/support-tickets/${adminTicket.id}`, {
    token: ctx.admin.token,
    body: { status: 'RESOLVED', response: 'Noted — our rider will call you.' },
  });
  assert.equal(responded.status, 200, JSON.stringify(responded.body));
  assert.equal(responded.body.ticket.status, 'RESOLVED');
  assert.equal(responded.body.ticket.adminResponse, 'Noted — our rider will call you.');
  const myTickets = await api('GET', '/api/me/support-tickets', { token });
  const myTicket = myTickets.body.tickets.find((t) => t.id === ticketCode);
  assert.equal(myTicket.supportStatus, 'RESOLVED');
  assert.equal(myTicket.adminResponse, 'Noted — our rider will call you.');
  assert.ok(myTicket.respondedAt);
  const supportNotif = await dbPool.query(
    "SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND type = 'support'",
    [uid]
  );
  assert.ok(supportNotif.rows[0].count >= 1);

  // Broadcast notification + per-user read state.
  const broadcast = await api('POST', '/api/admin/notifications', {
    token: ctx.admin.token,
    body: { title: 'Festival menu', body: 'Special sweets are available this weekend.', type: 'announcement' },
  });
  assert.equal(broadcast.status, 201, JSON.stringify(broadcast.body));
  assert.equal(broadcast.body.push.configured, false);
  const broadcastId = broadcast.body.notification.id;
  ctx.broadcastId = broadcastId;

  const feed = await api('GET', '/api/notifications', { token });
  assert.equal(feed.status, 200);
  const broadcastEntry = feed.body.notifications.find((n) => n.id === broadcastId);
  assert.ok(broadcastEntry);
  assert.equal(broadcastEntry.isRead, false);

  const mark = await api('POST', `/api/notifications/${broadcastId}/read`, { token });
  assert.equal(mark.status, 200);
  const feedAfter = await api('GET', '/api/notifications', { token });
  assert.equal(feedAfter.body.notifications.find((n) => n.id === broadcastId).isRead, true);

  // Other customer still sees it unread and cannot mark someone else's private notification.
  const otherFeed = await api('GET', '/api/notifications', { token: ctx.otherCustomer.token });
  assert.equal(otherFeed.body.notifications.find((n) => n.id === broadcastId).isRead, false);
  const privateNotif = await dbPool.query(
    "SELECT id FROM notifications WHERE user_id = $1 AND audience = 'user' LIMIT 1",
    [uid]
  );
  assert.ok(privateNotif.rowCount > 0);
  const idorRead = await api('POST', `/api/notifications/${privateNotif.rows[0].id}/read`, {
    token: ctx.otherCustomer.token,
  });
  assert.equal(idorRead.status, 404);

  // Admin broadcast listing tracks reads.
  const adminBroadcasts = await api('GET', '/api/admin/notifications', { token: ctx.admin.token });
  assert.equal(adminBroadcasts.status, 200);
  const listed = adminBroadcasts.body.notifications.find((n) => n.id === broadcastId);
  assert.ok(listed.readCount >= 1);

  // FCM token validation + persistence + delete.
  assert.equal((await api('POST', '/api/me/fcm-token', { token, body: { token: 'short' } })).status, 400);
  const fcmToken = `fcm-test-token-${'x'.repeat(30)}`;
  assert.equal((await api('POST', '/api/me/fcm-token', { token, body: { token: fcmToken } })).status, 200);
  assert.equal(
    (await dbPool.query('SELECT fcm_token FROM users WHERE firebase_uid = $1', [uid])).rows[0].fcm_token,
    fcmToken
  );
  assert.equal((await api('DELETE', '/api/me/fcm-token', { token })).status, 200);
  assert.equal(
    (await dbPool.query('SELECT fcm_token FROM users WHERE firebase_uid = $1', [uid])).rows[0].fcm_token,
    null
  );
});

test('refunds, expiry jobs, honest missing-credential errors and admin detail', async () => {
  // Refund captured webhook payment via mock gateway.
  const refund = await api('POST', `/api/admin/payments/${ctx.webhookPayment.paymentId}/refund`, {
    token: ctx.admin.token,
    body: { notes: 'Customer request' },
  });
  assert.equal(refund.status, 200, JSON.stringify(refund.body));
  assert.equal(refund.body.success, true);
  assert.equal(refund.body.amount, ctx.plan.monthlyPrice);
  assert.equal(
    (await dbPool.query('SELECT status FROM payments WHERE id = $1', [ctx.webhookPayment.paymentId])).rows[0].status,
    'REFUNDED'
  );
  assert.equal(
    (await dbPool.query('SELECT status FROM subscriptions WHERE id = $1', [ctx.webhookSubscription.id])).rows[0].status,
    'CANCELLED'
  );
  const refundAgain = await api('POST', `/api/admin/payments/${ctx.webhookPayment.paymentId}/refund`, {
    token: ctx.admin.token,
    body: {},
  });
  assert.equal(refundAgain.status, 409);
  assert.equal(refundAgain.body.error.code, 'PAYMENT_NOT_REFUNDABLE');

  // Missing Razorpay credentials produces an honest 503 (never fake success).
  const pendingSub = await api('POST', '/api/subscriptions', {
    token: ctx.customer.token,
    body: { planId: ctx.plan.id, addressId: ctx.addressId, startDate: todayISO() },
  });
  assert.equal(pendingSub.status, 201);
  const saved = {
    id: process.env.RAZORPAY_KEY_ID,
    secret: process.env.RAZORPAY_KEY_SECRET,
    webhook: process.env.RAZORPAY_WEBHOOK_SECRET,
  };
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
  const unconfigured = await api('POST', '/api/payments/create-order', {
    token: ctx.customer.token,
    body: { subscriptionId: pendingSub.body.subscription.id },
  });
  assert.equal(unconfigured.status, 503);
  assert.equal(unconfigured.body.error.code, 'PAYMENT_NOT_CONFIGURED');
  process.env.RAZORPAY_KEY_ID = saved.id;
  process.env.RAZORPAY_KEY_SECRET = saved.secret;
  process.env.RAZORPAY_WEBHOOK_SECRET = saved.webhook;

  // Expiry reminder is idempotent per subscription/day window.
  const reminderTarget = addDaysISO(todayISO(), 3);
  await dbPool.query(
    "UPDATE subscriptions SET end_date = $1 WHERE id = $2 AND status = 'ACTIVE'",
    [reminderTarget, ctx.subscription.id]
  );
  const remind1 = await api('POST', '/api/admin/jobs/expiry-reminders', {
    token: ctx.admin.token,
    body: { days: 7 },
  });
  assert.equal(remind1.status, 200, JSON.stringify(remind1.body));
  assert.equal(remind1.body.reminded, 1);
  const remind2 = await api('POST', '/api/admin/jobs/expiry-reminders', {
    token: ctx.admin.token,
    body: { days: 7 },
  });
  assert.equal(remind2.status, 200);
  assert.equal(remind2.body.reminded, 0);

  // Expire subscriptions past end_date; second run is a no-op.
  const expire1 = await api('POST', '/api/admin/jobs/expire-subscriptions', {
    token: ctx.admin.token,
    body: { today: addDaysISO(todayISO(), 31) },
  });
  assert.equal(expire1.status, 200);
  assert.ok(expire1.body.expired >= 1);
  assert.equal(
    (await dbPool.query('SELECT status FROM subscriptions WHERE id = $1', [ctx.subscription.id])).rows[0].status,
    'EXPIRED'
  );
  const expire2 = await api('POST', '/api/admin/jobs/expire-subscriptions', {
    token: ctx.admin.token,
    body: { today: addDaysISO(todayISO(), 31) },
  });
  assert.equal(expire2.body.expired, 0);

  // Renewal creates a fresh PENDING subscription (must still be paid).
  const renewed = await api('POST', `/api/subscriptions/${ctx.subscription.id}/renew`, {
    token: ctx.customer.token,
  });
  assert.equal(renewed.status, 201);
  assert.equal(renewed.body.subscription.status, 'PENDING');
  assert.notEqual(renewed.body.subscription.id, ctx.subscription.id);

  // Admin payments list and customer detail are complete.
  const payments = await api('GET', '/api/admin/payments', { token: ctx.admin.token });
  assert.equal(payments.status, 200);
  assert.ok(payments.body.payments.some((p) => p.id === ctx.webhookPayment.paymentId && p.status === 'REFUNDED'));

  const detail = await api('GET', `/api/admin/customers/${ctx.customer.uid}`, { token: ctx.admin.token });
  assert.equal(detail.status, 200);
  assert.ok(detail.body.subscriptions.length >= 1);
  assert.ok(detail.body.orders.length >= 1);
  assert.ok(detail.body.payments.length >= 1);
  assert.ok(detail.body.tickets.length >= 1);
});
