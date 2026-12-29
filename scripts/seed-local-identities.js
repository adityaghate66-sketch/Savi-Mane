#!/usr/bin/env node
/**
 * Creates local demo Admin + Delivery partner identities in the Firebase Auth
 * Emulator and links them to PostgreSQL rows (admins / delivery_staff).
 *
 * Real role checks still happen on the backend: admin routes require the
 * verified Firebase token's UID to exist in `admins`, and delivery routes
 * require it to exist in `delivery_staff`. Nothing is bypassed.
 *
 * Usage (from repo root):
 *   npm run firebase:emulator     # terminal 1
 *   npm run db:start              # terminal 2 (Postgres on 127.0.0.1:5433)
 *   npm run backend:setup         # migrations + catalog seed
 *   npm run seed:identities       # creates/refreshes demo accounts
 *
 * Then uncomment the emulator URL in:
 *   apps/admin-dashboard/.env.local   (NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=...)
 *   apps/delivery-app/.env            (EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=...)
 */

const path = require('node:path');
const { Pool } = require('pg');

const EMULATOR_URL = (
  process.env.FIREBASE_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099'
).replace(/\/+$/, '');
const EMULATOR_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID || 'demo-savimane';
const API_KEY =
  process.env.FIREBASE_EMULATOR_API_KEY || 'demo-savimane-local-api-key';
const TOOLKIT_BASE = `${EMULATOR_URL}/identitytoolkit.googleapis.com/v1`;
const DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgres://savimane:savimane_local_dev@127.0.0.1:5433/savimane';
const API_BASE = (
  process.env.SAVIMANE_API_BASE_URL || 'http://127.0.0.1:4000/api'
).replace(/\/+$/, '');

const DEMO_PASSWORD = process.env.SAVIMANE_DEMO_PASSWORD || 'SaviMane@12345';

const IDENTITIES = [
  {
    kind: 'admin',
    email: process.env.SAVIMANE_ADMIN_EMAIL || 'admin@savimane.local',
    password: DEMO_PASSWORD,
    name: 'SaviMane Admin',
    role: 'super_admin',
  },
  {
    kind: 'delivery',
    email: process.env.SAVIMANE_DELIVERY_EMAIL || 'delivery@savimane.local',
    password: DEMO_PASSWORD,
    name: 'Ravi Kumar',
    phone: '+919800000001',
    vehicleType: 'bike',
  },
];

async function emulatorPost(endpoint, body) {
  const res = await fetch(`${TOOLKIT_BASE}${endpoint}?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch (e) {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

async function ensureFirebaseUser({ email, password, name }) {
  const created = await emulatorPost('/accounts:signUp', {
    email,
    password,
    displayName: name,
    returnSecureToken: true,
  });
  if (created.ok && created.data?.localId) {
    return { uid: created.data.localId, idToken: created.data.idToken, created: true };
  }

  // Account may already exist from a previous run: sign in instead.
  const signedIn = await emulatorPost('/accounts:signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  });
  if (signedIn.ok && signedIn.data?.localId) {
    return {
      uid: signedIn.data.localId,
      idToken: signedIn.data.idToken,
      created: false,
    };
  }

  const message =
    created.data?.error?.message || signedIn.data?.error?.message || 'unknown error';
  throw new Error(
    `Could not create or sign in Firebase emulator user ${email}: ${message}. ` +
      'If the account exists with a different password, delete it in the Auth Emulator or pass SAVIMANE_DEMO_PASSWORD.'
  );
}

async function verifyRoleAgainstBackend(kind, idToken) {
  try {
    const res = await fetch(`${API_BASE}/${kind}/me`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) {
      return { verified: false, status: res.status, message: await res.text() };
    }
    const body = await res.json();
    return { verified: true, status: res.status, body };
  } catch (e) {
    return { verified: false, status: 0, message: 'Backend not reachable (skipped live check)' };
  }
}

async function main() {
  try {
    const res = await fetch(`${EMULATOR_URL}/`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (e) {
    console.error(
      `Cannot reach Firebase Auth Emulator at ${EMULATOR_URL}.\n` +
        'Start it first from the repo root: npm run firebase:emulator'
    );
    process.exit(1);
  }

  const pool = new Pool({ connectionString: DATABASE_URL });
  try {
    await pool.query('SELECT 1');
  } catch (e) {
    await pool.end();
    console.error(
      `Cannot connect to PostgreSQL at ${DATABASE_URL.replace(/:\/\/[^@]+@/, '://***@')}.\n` +
        'Start it with npm run db:start and run npm run backend:setup first.'
    );
    process.exit(1);
  }

  console.log(`Firebase Auth Emulator: ${EMULATOR_URL} (project ${EMULATOR_PROJECT_ID})`);
  console.log(`PostgreSQL: ${DATABASE_URL.replace(/:\/\/[^@]+@/, '://***@')}\n`);

  const summary = [];

  for (const identity of IDENTITIES) {
    const { uid, idToken, created } = await ensureFirebaseUser(identity);

    if (identity.kind === 'admin') {
      await pool.query(
        `INSERT INTO admins (firebase_uid, name, email, role, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (firebase_uid)
         DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email,
                       role = EXCLUDED.role, is_active = TRUE`,
        [uid, identity.name, identity.email, identity.role]
      );
    } else {
      await pool.query(
        `INSERT INTO delivery_staff
           (firebase_uid, name, phone_e164, email, vehicle_type, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         ON CONFLICT (firebase_uid)
         DO UPDATE SET name = EXCLUDED.name, phone_e164 = EXCLUDED.phone_e164,
                       email = EXCLUDED.email, vehicle_type = EXCLUDED.vehicle_type,
                       is_active = TRUE`,
        [
          uid,
          identity.name,
          identity.phone,
          identity.email,
          identity.vehicleType,
        ]
      );
    }

    const liveCheck = await verifyRoleAgainstBackend(identity.kind, idToken);
    summary.push({ ...identity, uid, created, liveCheck });
  }

  console.log('Demo identities ready:\n');
  for (const item of summary) {
    console.log(`  ${item.kind === 'admin' ? 'Admin dashboard' : 'Delivery app'}`);
    console.log(`    Email:    ${item.email}`);
    console.log(`    Password: ${item.password}`);
    console.log(`    Firebase UID: ${item.uid} (${item.created ? 'newly created' : 'existing account refreshed'})`);
    if (item.kind === 'delivery') {
      console.log(`    Phone:    ${item.phone}`);
    }
    if (item.liveCheck.verified) {
      console.log(`    Backend role check: PASS (/api/${item.kind}/me)`);
    } else if (item.liveCheck.status === 0) {
      console.log('    Backend role check: skipped (start the backend to verify live)');
    } else {
      console.log(
        `    Backend role check: FAIL HTTP ${item.liveCheck.status} ${String(
          item.liveCheck.message || ''
        ).slice(0, 160)}`
      );
    }
    console.log('');
  }

  console.log('Next steps:');
  console.log('  1. Backend:  npm run backend:start');
  console.log('  2. Admin:    copy apps/admin-dashboard/.env.local.example -> .env.local,');
  console.log('               uncomment NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL, then npm run admin:dev');
  console.log('               open http://localhost:3001 and sign in with the admin email/password above.');
  console.log('  3. Delivery: copy apps/delivery-app/.env.example -> .env, uncomment');
  console.log('               EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL, then npm run delivery:start');
  console.log('               sign in with the delivery email/password above.');
  console.log('\nThese are LOCAL emulator accounts only — never use these demo credentials in production.');

  await pool.end();
}

main().catch((err) => {
  console.error(`\nFailed: ${err.message}`);
  process.exit(1);
});
