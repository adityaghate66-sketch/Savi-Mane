/**
 * Stage 3 REAL integration tests — NO mocks, NO fake DB, NO fake tokens.
 *
 * Requirements (verified before tests run, with clear error messages):
 *  1. SaviMane local PostgreSQL running on 127.0.0.1:5433 (`npm run db:start`).
 *  2. Firebase Auth Emulator running on 127.0.0.1:9099 (`npm run firebase:emulator`).
 *
 * What this proves end-to-end:
 *  - Migrations + catalog seed run on a dedicated `savimane_test` database.
 *  - Catalog endpoints filter by diet + cuisine identically to sample mode.
 *  - Protected routes reject missing/garbage tokens with 401.
 *  - Real Phone OTP sign-in against Google's Firebase Auth Emulator yields JWTs
 *    that our Express API verifies via `firebase-admin`.
 *  - Profile, preferences, addresses, favorites and support tickets are written
 *    into real PostgreSQL rows (verified by direct SQL SELECT queries) and
 *    survive a full Express server restart.
 *  - User A can NEVER read/modify/delete/select User B's addresses (404, not 403).
 *  - Support tickets enforce a Postgres-backed hourly rate limit.
 *  - A LIVE-mode Firebase Admin verifier cryptographically rejects emulator
 *    `alg: none` tokens (run in a clean child process without emulator env).
 *  - Every test Firebase account is deleted from the emulator on cleanup.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { createPool } = require('../db/pool');
const { runMigrations } = require('../db/migrate');
const { seedCatalog } = require('../db/seed');
const { createFirebaseVerifier } = require('../firebase/adminAuth');
const { createApp } = require('../app');
const { buildMenuForDay } = require('../../../customer-app/src/data/menuSchedule');
const { foodItems } = require('@savimane/catalog-data');

const EMULATOR_URL = (process.env.FIREBASE_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099').replace(/\/+$/, '');
const PROJECT_ID = 'demo-savimane';
const API_KEY = 'demo-savimane-local-api-key';
const TOOLKIT_BASE = `${EMULATOR_URL}/identitytoolkit.googleapis.com/v1`;
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  'postgres://savimane:savimane_local_dev@127.0.0.1:5433/savimane_test';

// Safety guard: integration tests MUST never touch the `savimane` dev database.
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
  supportTicketHourlyLimit: 5,
  corsOrigins: '*',
};

let dbPool;
let server;
let baseUrl;
let verifier;

const createdTokens = new Set();
const usersByUid = new Map();

async function postEmulator(endpoint, body) {
  const response = await fetch(`${TOOLKIT_BASE}${endpoint}?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  return { status: response.status, ok: response.ok, data };
}

async function signInRealEmulatorUser(phoneDigits) {
  const e164Phone = `+91${phoneDigits}`;
  const send = await postEmulator('/accounts:sendVerificationCode', {
    phoneNumber: e164Phone,
    recaptchaToken: 'emulator-test',
  });
  assert.equal(send.status, 200, JSON.stringify(send.data));

  const codesRes = await fetch(
    `${EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/verificationCodes`
  );
  const codesPayload = await codesRes.json();
  const matching = (codesPayload.verificationCodes || []).filter(
    (c) => c.phoneNumber === e164Phone && c.sessionInfo === send.data.sessionInfo
  );
  assert.ok(matching.length > 0, 'Expected real OTP code from Auth Emulator');
  const code = matching[matching.length - 1].code;

  const verify = await postEmulator('/accounts:signInWithPhoneNumber', {
    sessionInfo: send.data.sessionInfo,
    code,
  });
  assert.equal(verify.status, 200, JSON.stringify(verify.data));

  // Confirm token identity through Firebase Admin (the same verifier as Express).
  const decoded = await verifier.verifyIdToken(verify.data.idToken);
  createdTokens.add(verify.data.idToken);
  const session = {
    uid: decoded.uid || verify.data.localId,
    idToken: verify.data.idToken,
    refreshToken: verify.data.refreshToken,
    phoneNumber: e164Phone,
    claims: decoded,
  };
  usersByUid.set(session.uid, session);
  return session;
}

async function api(method, route, { token, body, rawAuthHeader } = {}) {
  const headers = {};
  if (rawAuthHeader !== undefined) headers.Authorization = rawAuthHeader;
  else if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json };
}

async function startTestServer(pool, cfg = config) {
  const app = createApp({ config: cfg, dbPool: pool, verifier });
  return new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => {
      resolve({ server: s, url: `http://127.0.0.1:${s.address().port}` });
    });
  });
}

function stopTestServer(s) {
  return new Promise((resolve) => s.close(() => resolve()));
}

test.before(async () => {
  // Confirm Firebase Auth Emulator is running.
  const emuHealth = await fetch(`${EMULATOR_URL}/`);
  assert.equal(emuHealth.status, 200, 'Firebase Auth Emulator must run on 9099');

  dbPool = createPool(config);
  await runMigrations(dbPool);
  await seedCatalog(dbPool);
  await dbPool.query(
    'TRUNCATE support_tickets, favorites, addresses, users RESTART IDENTITY CASCADE'
  );
  await dbPool.query("ALTER SEQUENCE support_ticket_seq RESTART WITH 100001");

  verifier = createFirebaseVerifier(config);
  const started = await startTestServer(dbPool);
  server = started.server;
  baseUrl = started.url;
});

test.after(async () => {
  // Delete every test Firebase user from the Auth Emulator.
  for (const idToken of createdTokens) {
    await postEmulator('/accounts:delete', { idToken }).catch(() => {});
  }
  if (server) await stopTestServer(server);
  if (dbPool) {
    await dbPool.query(
      'TRUNCATE support_tickets, favorites, addresses, users CASCADE'
    );
    await dbPool.end();
  }
});

test('health endpoint runs real Postgres SELECT 1 and reports emulator auth mode', async () => {
  const res = await api('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.database, 'connected');
  assert.equal(res.body.authMode, 'emulator');
});

test('catalog endpoints serve real Postgres rows with strict dietary/cuisine safety', async () => {
  const combos = [
    ['VEG', 'NORTH_INDIAN'],
    ['VEG', 'SOUTH_INDIAN'],
    ['NON_VEG', 'NORTH_INDIAN'],
    ['NON_VEG', 'SOUTH_INDIAN'],
  ];
  for (const [diet, cuisine] of combos) {
    for (const offset of [0, 1, 4]) {
      const res = await api('GET', `/api/menu/daily?offset=${offset}&diet=${diet}&cuisine=${cuisine}`);
      assert.equal(res.status, 200);
      // Identical menu rotation to sample mode (proves DB seed + sort_order parity).
      const expected = buildMenuForDay({ offset, foodPreference: diet, cuisine });
      assert.deepEqual(
        res.body.sections.map((s) => s.items.map((i) => i.id)),
        expected.sections.map((s) => s.items.map((i) => i.id))
      );
      for (const section of res.body.sections) {
        assert.equal(section.items.length, 2);
        for (const item of section.items) {
          assert.equal(item.diet, diet);
          assert.equal(item.cuisine, cuisine);
          assert.equal(typeof item.rating, 'number');
        }
      }
    }

    const plans = await api('GET', `/api/plans?diet=${diet}&cuisine=${cuisine}`);
    assert.equal(plans.status, 200);
    assert.equal(plans.body.length, 3);
    for (const p of plans.body) {
      assert.equal(p.diet, diet);
      assert.equal(p.cuisine, cuisine);
      assert.equal(typeof p.monthlyPrice, 'number');
      assert.equal(typeof p.perMealPrice, 'number');
    }
  }

  // Invalid/missing parameters rejected on server (never defaulted to VEG).
  assert.equal((await api('GET', '/api/menu/daily?offset=0&diet=VEGAN&cuisine=NORTH_INDIAN')).status, 400);
  assert.equal((await api('GET', '/api/menu/daily?offset=0&diet=VEG')).status, 400);
  assert.equal((await api('GET', '/api/plans?cuisine=NORTH_INDIAN')).status, 400);
  assert.equal((await api('GET', '/api/menu/daily?offset=-3&diet=VEG&cuisine=NORTH_INDIAN')).status, 400);

  const food = await api('GET', '/api/food/ni-veg-b-1');
  assert.equal(food.status, 200);
  assert.equal(food.body.id, 'ni-veg-b-1');

  const related = await api(
    'GET',
    '/api/food/ni-veg-b-1/related?diet=NON_VEG&cuisine=SOUTH_INDIAN'
  );
  assert.equal(related.status, 200);
  assert.ok(related.body.length > 0);
  for (const item of related.body) {
    assert.equal(item.diet, 'NON_VEG');
    assert.equal(item.cuisine, 'SOUTH_INDIAN');
  }

  assert.equal((await api('GET', '/api/food/nonexistent-dish')).status, 404);
  assert.equal((await api('GET', '/api/plans/no-such-plan')).status, 404);
  assert.equal((await api('GET', '/api/does-not-exist')).status, 404);
});

test('protected routes reject missing, malformed and tampered tokens with 401', async () => {
  const alice = await signInRealEmulatorUser('9900000001');

  assert.equal((await api('GET', '/api/me')).status, 401);
  assert.equal((await api('GET', '/api/me', { rawAuthHeader: 'Basic abc' })).status, 401);
  assert.equal((await api('GET', '/api/me', { token: 'not.a.jwt' })).status, 401);
  assert.equal((await api('POST', '/api/me/addresses', { body: { label: 'X' } })).status, 401);

  // Tamper JWT payload `sub` to another non-existent UID.
  const parts = alice.idToken.split('.');
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  payload.sub = 'attacker-fake-uid-12345';
  payload.user_id = 'attacker-fake-uid-12345';
  parts[1] = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const tampered = await api('GET', '/api/me', { token: parts.join('.') });
  assert.equal(tampered.status, 401, JSON.stringify(tampered.body));

  // Real user still succeeds after failed attempts.
  assert.equal((await api('GET', '/api/me', { token: alice.idToken })).status, 200);
});

test('real Phone OTP login creates user row in Postgres and bootstraps guest data once', async () => {
  const alice = await signInRealEmulatorUser('9900000011');
  const validFoodIds = foodItems.slice(0, 3).map((f) => f.id);

  // First bootstrap: isNewUser = true (201), guest prefs + favorites merged into DB.
  const first = await api('POST', '/api/me/bootstrap', {
    token: alice.idToken,
    body: {
      localFavorites: [...validFoodIds, 'fake-food-id-999'],
      localFoodPreference: 'NON_VEG',
      localCuisine: 'SOUTH_INDIAN',
    },
  });
  assert.equal(first.status, 201);
  assert.equal(first.body.isNewUser, true);
  assert.equal(first.body.user.uid, alice.uid);
  assert.equal(first.body.user.foodPreference, 'NON_VEG');
  assert.equal(first.body.user.cuisine, 'SOUTH_INDIAN');
  assert.deepEqual([...first.body.favorites].sort(), [...validFoodIds].sort());

  // Direct SQL proof: row physically exists in PostgreSQL users + favorites tables.
  const dbUser = await dbPool.query('SELECT * FROM users WHERE firebase_uid = $1', [alice.uid]);
  assert.equal(dbUser.rowCount, 1);
  assert.equal(dbUser.rows[0].food_preference, 'NON_VEG');
  assert.equal(dbUser.rows[0].cuisine, 'SOUTH_INDIAN');
  assert.equal(dbUser.rows[0].phone_e164, '+919900000011');
  const dbFavs = await dbPool.query('SELECT food_id FROM favorites WHERE user_id = $1 ORDER BY food_id', [alice.uid]);
  assert.deepEqual(dbFavs.rows.map((r) => r.food_id), [...validFoodIds].sort());

  // Second bootstrap from another device with different guest prefs: isNewUser=false,
  // server state is NOT overwritten by the new device's guest defaults.
  const second = await api('POST', '/api/me/bootstrap', {
    token: alice.idToken,
    body: { localFoodPreference: 'VEG', localCuisine: 'NORTH_INDIAN', localFavorites: ['ni-veg-b-5'] },
  });
  assert.equal(second.status, 200);
  assert.equal(second.body.isNewUser, false);
  assert.equal(second.body.user.foodPreference, 'NON_VEG');
  assert.deepEqual([...second.body.favorites].sort(), [...validFoodIds].sort());
});

test('PATCH /api/me updates Postgres row and ignores attacker-supplied uid', async () => {
  const alice = await signInRealEmulatorUser('9900000012');
  const bob = await signInRealEmulatorUser('9900000013');

  const res = await api('PATCH', '/api/me', {
    token: alice.idToken,
    body: {
      uid: bob.uid,
      firebase_uid: bob.uid,
      displayName: 'Aarav Verified',
      foodPreference: 'NON_VEG',
      cuisine: 'NORTH_INDIAN',
      notificationsEnabled: false,
      email: 'aarav@example.com',
    },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.uid, alice.uid);
  assert.equal(res.body.user.name, 'Aarav Verified');

  const aliceRow = await dbPool.query('SELECT * FROM users WHERE firebase_uid = $1', [alice.uid]);
  assert.equal(aliceRow.rows[0].display_name, 'Aarav Verified');
  assert.equal(aliceRow.rows[0].notifications_enabled, false);
  const bobRow = await dbPool.query('SELECT * FROM users WHERE firebase_uid = $1', [bob.uid]);
  assert.equal(bobRow.rowCount, 0, "Bob's user row must NOT have been created/modified by Alice's patch");
});

test('addresses persist in Postgres, enforce single default, ownership IDOR 404, and cascade rules', async () => {
  const alice = await signInRealEmulatorUser('9900000021');
  const bob = await signInRealEmulatorUser('9900000022');

  const addrA = (
    await api('POST', '/api/me/addresses', {
      token: alice.idToken,
      body: { label: 'Home', line1: 'Flat 402, Green Meadows', city: 'Bengaluru', pincode: '560038' },
    })
  ).body;
  assert.equal(addrA.addresses.length, 1);
  assert.equal(addrA.addresses[0].isDefault, true);
  assert.equal(addrA.selectedAddressId, addrA.address.id);

  const addrA2Res = await api('POST', '/api/me/addresses', {
    token: alice.idToken,
    body: { label: 'Work', line1: 'Tech Park Tower B', city: 'Bengaluru', pincode: '560102', isDefault: true },
  });
  const addrA2 = addrA2Res.body;
  assert.equal(addrA2.addresses.length, 2);
  assert.equal(addrA2.addresses.find((a) => a.label === 'Home').isDefault, false);
  assert.equal(addrA2.addresses.find((a) => a.label === 'Work').isDefault, true);

  // Database partial unique index proof: exactly 1 default row in Postgres.
  const defaults = await dbPool.query(
    'SELECT COUNT(*)::int AS count FROM addresses WHERE user_id = $1 AND is_default = TRUE',
    [alice.uid]
  );
  assert.equal(defaults.rows[0].count, 1);

  // Bob has his own address; he can NEVER touch Alice's addresses (IDOR -> 404).
  const bobAddr = (
    await api('POST', '/api/me/addresses', {
      token: bob.idToken,
      body: { label: 'Bob Home', line1: '22 MG Road', city: 'Mysuru', pincode: '570001' },
    })
  ).body.address;

  assert.equal(
    (await api('PATCH', `/api/me/addresses/${addrA.address.id}`, {
      token: bob.idToken,
      body: { label: 'HACKED' },
    })).status,
    404
  );
  assert.equal(
    (await api('POST', `/api/me/addresses/${addrA.address.id}/select`, { token: bob.idToken })).status,
    404
  );
  assert.equal(
    (await api('DELETE', `/api/me/addresses/${addrA.address.id}`, { token: bob.idToken })).status,
    404
  );
  assert.equal(
    (await api('PATCH', `/api/me/addresses/${bobAddr.id}`, {
      token: alice.idToken,
      body: { label: 'HACKED' },
    })).status,
    404
  );

  // Malformed UUID returns clean 404, never a Postgres 22P02 500 error.
  assert.equal((await api('PATCH', '/api/me/addresses/not-a-uuid', { token: alice.idToken, body: { label: 'Valid' } })).status, 404);
  assert.equal((await api('DELETE', '/api/me/addresses/123', { token: alice.idToken })).status, 404);

  // Bad pincode rejected with 400 before hitting DB check constraint.
  assert.equal(
    (await api('POST', '/api/me/addresses', {
      token: alice.idToken,
      body: { label: 'Bad', line1: 'Some street', city: 'Bengaluru', pincode: '123' },
    })).status,
    400
  );

  // Bob's data was never modified.
  const bobSnapshot = await api('GET', '/api/me', { token: bob.idToken });
  assert.equal(bobSnapshot.body.addresses.length, 1);
  assert.equal(bobSnapshot.body.addresses[0].label, 'Bob Home');
  assert.equal(bobSnapshot.body.addresses[0].id, bobAddr.id);

  // Deleting the current default promotes another of Alice's addresses.
  const afterDelete = await api('DELETE', `/api/me/addresses/${addrA2.address.id}`, {
    token: alice.idToken,
  });
  assert.equal(afterDelete.status, 200);
  assert.equal(afterDelete.body.addresses.length, 1);
  assert.equal(afterDelete.body.addresses[0].isDefault, true);
  assert.equal(afterDelete.body.selectedAddressId, afterDelete.body.addresses[0].id);

  // Direct DB check for user selected_address_id foreign key consistency.
  const userDb = await dbPool.query('SELECT selected_address_id FROM users WHERE firebase_uid = $1', [alice.uid]);
  assert.equal(userDb.rows[0].selected_address_id, afterDelete.body.addresses[0].id);
});

test('favorites and support tickets persist per user and support tickets are Postgres-rate-limited', async () => {
  const alice = await signInRealEmulatorUser('9900000031');
  const bob = await signInRealEmulatorUser('9900000032');
  const sampleFood = foodItems[10].id;

  // Favorite lifecycle.
  const putFav = await api('PUT', `/api/me/favorites/${sampleFood}`, { token: alice.idToken });
  assert.equal(putFav.status, 200);
  assert.ok(putFav.body.foodIds.includes(sampleFood));
  assert.equal((await api('PUT', '/api/me/favorites/does-not-exist', { token: alice.idToken })).status, 404);

  const favDb = await dbPool.query(
    'SELECT food_id FROM favorites WHERE user_id = $1 AND food_id = $2',
    [alice.uid, sampleFood]
  );
  assert.equal(favDb.rowCount, 1);

  const bobFavs = await api('GET', '/api/me/favorites', { token: bob.idToken });
  assert.ok(!bobFavs.body.foodIds.includes(sampleFood), 'Bob must not see Alice favorites');

  const delFav = await api('DELETE', `/api/me/favorites/${sampleFood}`, { token: alice.idToken });
  assert.ok(!delFav.body.foodIds.includes(sampleFood));

  // Support tickets: validation + real row in support_tickets table.
  assert.equal(
    (await api('POST', '/api/me/support-tickets', {
      token: alice.idToken,
      body: { category: 'Delivery', message: 'tiny' },
    })).status,
    400
  );

  const createdTicket = await api('POST', '/api/me/support-tickets', {
    token: alice.idToken,
    body: { category: 'Delivery', message: 'Lunch delivery arrived late today, please check.' },
  });
  assert.equal(createdTicket.status, 201);
  assert.match(createdTicket.body.ticket.id, /^REQ-\d{6,}$/);
  assert.equal(createdTicket.body.ticket.status, 'SAVED_ON_SERVER');

  const ticketDb = await dbPool.query(
    'SELECT * FROM support_tickets WHERE ticket_code = $1',
    [createdTicket.body.ticket.id]
  );
  assert.equal(ticketDb.rowCount, 1);
  assert.equal(ticketDb.rows[0].user_id, alice.uid);
  assert.equal(ticketDb.rows[0].category, 'Delivery');

  // Bob cannot see Alice's support ticket.
  const bobTickets = await api('GET', '/api/me/support-tickets', { token: bob.idToken });
  assert.equal(bobTickets.body.tickets.length, 0);

  // Postgres-backed rate limit: limit = 5/hour for Alice (1 already created -> 4 more OK, 6th rejected with 429).
  for (let i = 0; i < 4; i += 1) {
    const r = await api('POST', '/api/me/support-tickets', {
      token: alice.idToken,
      body: { category: 'Plans', message: `Follow-up question number ${i + 1} about my plan.` },
    });
    assert.equal(r.status, 201);
  }
  const limited = await api('POST', '/api/me/support-tickets', {
    token: alice.idToken,
    body: { category: 'Plans', message: 'This is the sixth ticket in one hour.' },
  });
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error.code, 'RATE_LIMITED');

  // Rate limit is per-user — Bob can still create a ticket.
  assert.equal(
    (await api('POST', '/api/me/support-tickets', {
      token: bob.idToken,
      body: { category: 'Plans', message: 'Bob asking about his own subscription plans.' },
    })).status,
    201
  );
});

test('data survives a full Express server restart with a brand-new connection pool', async () => {
  const alice = await signInRealEmulatorUser('9900000041');
  await api('PATCH', '/api/me', { token: alice.idToken, body: { displayName: 'Persistent Person' } });
  await api('POST', '/api/me/addresses', {
    token: alice.idToken,
    body: { label: 'Home', line1: '99 Residency Road', city: 'Bengaluru', pincode: '560025' },
  });
  await api('PUT', `/api/me/favorites/${foodItems[20].id}`, { token: alice.idToken });

  // Kill current server and pool completely, then boot a brand-new server instance.
  await stopTestServer(server);
  await dbPool.end();
  dbPool = createPool(config);
  const restarted = await startTestServer(dbPool);
  server = restarted.server;
  baseUrl = restarted.url;

  const me = await api('GET', '/api/me', { token: alice.idToken });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.name, 'Persistent Person');
  assert.equal(me.body.addresses.length, 1);
  assert.equal(me.body.addresses[0].line1, '99 Residency Road');
  assert.ok(me.body.favorites.includes(foodItems[20].id));
});

test('LIVE-mode Firebase Admin verifier cryptographically rejects unsigned emulator tokens', async () => {
  const alice = await signInRealEmulatorUser('9900000051');
  // Run in a clean child process WITHOUT FIREBASE_AUTH_EMULATOR_HOST set.
  // This proves an attacker cannot replay emulator alg:none tokens to a live server.
  const script = `
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    const admin = require('firebase-admin');
    admin.initializeApp({ projectId: 'savimane-live-safety-check' });
    admin.auth().verifyIdToken(${JSON.stringify(alice.idToken)})
      .then(() => { console.log('ACCEPTED'); process.exit(1); })
      .catch((e) => { console.log('REJECTED:' + e.code); process.exit(0); });
  `;
  const result = spawnSync(process.execPath, ['-e', script], {
    cwd: path.resolve(__dirname, '../..'),
    env: { PATH: process.env.PATH, HOME: process.env.HOME },
    encoding: 'utf8',
    timeout: 20000,
  });
  assert.equal(result.status, 0, `Live mode must reject emulator token. Output: ${result.stdout} ${result.stderr}`);
  assert.match(result.stdout, /REJECTED:auth\/argument-error/);
});
