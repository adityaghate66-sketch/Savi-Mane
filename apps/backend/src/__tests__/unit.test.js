const test = require('node:test');
const assert = require('node:assert/strict');

const { resolveConfig } = require('../config/config');
const { createRequireAuth } = require('../middleware/authMiddleware');
const { errorHandler } = require('../middleware/errorHandler');
const { HttpError } = require('../utils/httpError');
const {
  mapFoodRow,
  mapPlanRow,
  mapUserRow,
  mapAddressRow,
  mapTicketRow,
} = require('../models/mappers');
const {
  isValidUuid,
  assertDietAndCuisine,
  parseMenuOffset,
  validateProfilePatch,
  validateAddressInput,
  validateSupportTicketInput,
  validateBootstrapInput,
} = require('../services/validators');

test('resolveConfig defaults to emulator on port 4000 with local Postgres 5433 URL', () => {
  const config = resolveConfig({});
  assert.equal(config.port, 4000);
  assert.equal(config.authMode, 'emulator');
  assert.equal(config.firebaseProjectId, 'demo-savimane');
  assert.match(config.databaseUrl, /@127\.0\.0\.1:5433\/savimane$/);
  assert.equal(config.supportTicketHourlyLimit, 10);
});

test('resolveConfig refuses emulator tokens in production', () => {
  assert.throws(
    () => resolveConfig({ NODE_ENV: 'production', FIREBASE_AUTH_MODE: 'emulator' }),
    /Refusing to start/
  );
  assert.throws(
    () => resolveConfig({ NODE_ENV: 'production' }),
    /Refusing to start/
  );
  const prod = resolveConfig({
    NODE_ENV: 'production',
    FIREBASE_AUTH_MODE: 'live',
    FIREBASE_PROJECT_ID: 'savimane-prod-real',
    PORT: '8080',
  });
  assert.equal(prod.isProduction, true);
  assert.equal(prod.port, 8080);
});

test('resolveConfig refuses live mode without a real non-demo project ID or bad PORT', () => {
  assert.throws(
    () => resolveConfig({ FIREBASE_AUTH_MODE: 'live', FIREBASE_PROJECT_ID: '' }),
    /FIREBASE_PROJECT_ID/
  );
  assert.throws(
    () =>
      resolveConfig({
        FIREBASE_AUTH_MODE: 'live',
        FIREBASE_PROJECT_ID: 'demo-savimane',
      }),
    /FIREBASE_PROJECT_ID/
  );
  assert.throws(() => resolveConfig({ PORT: '99999' }), /Invalid PORT/);
  assert.throws(() => resolveConfig({ PORT: 'abc' }), /Invalid PORT/);
});

test('requireAuth rejects missing/malformed bearer and maps verified token claims', async () => {
  const fakeVerifier = {
    async verifyIdToken(token) {
      if (token !== 'good-token') {
        const err = new Error('bad token');
        err.code = 'auth/argument-error';
        throw err;
      }
      return {
        uid: 'uid-from-token',
        phone_number: '+919876543210',
        name: 'Real User',
      };
    },
  };
  const requireAuth = createRequireAuth(fakeVerifier);

  const runCase = (headers) =>
    new Promise((resolve) => {
      let nextErr = 'NOT_CALLED';
      const req = { headers };
      const res = {};
      requireAuth(req, res, (err) => {
        nextErr = err || null;
        resolve({ err: nextErr, req });
      });
    });

  assert.equal((await runCase({})).err.status, 401);
  assert.equal((await runCase({ authorization: 'Basic abc' })).err.status, 401);
  assert.equal((await runCase({ authorization: 'Bearer ' })).err.status, 401);
  assert.equal(
    (await runCase({ authorization: 'Bearer garbage.jwt.here' })).err.status,
    401
  );

  const ok = await runCase({ authorization: 'bearer good-token' });
  assert.equal(ok.err, null);
  assert.equal(ok.req.auth.uid, 'uid-from-token');
  assert.equal(ok.req.auth.phoneNumber, '+919876543210');
});

test('mappers convert Postgres NUMERIC strings and timestamps into client shapes', () => {
  const food = mapFoodRow({
    id: 'ni-veg-b-1',
    name: 'Paratha',
    description: 'desc',
    diet: 'VEG',
    cuisine: 'NORTH_INDIAN',
    meal_type: 'BREAKFAST',
    ingredients: ['Wheat'],
    nutrition: { calories: 520 },
    image_key: 'toast',
    allergens: ['Gluten'],
    spice_level: 'Medium',
    portion: '2 pcs',
    rating: '4.8',
    rating_count: '412',
    is_active: true,
    is_chef_special: false,
  });
  assert.equal(food.rating, 4.8);
  assert.equal(typeof food.rating, 'number');
  assert.equal(food.ratingCount, 412);
  assert.equal(food.mealType, 'BREAKFAST');
  assert.equal(food.imageKey, 'toast');

  const plan = mapPlanRow({
    id: 'p1',
    name: 'Plan',
    tagline: 't',
    diet: 'VEG',
    cuisine: 'NORTH_INDIAN',
    monthly_price: '4999.00',
    currency: 'INR',
    duration_days: 30,
    meals_per_day: 3,
    total_meals: 90,
    per_meal_price: '55.50',
    nutrition_per_day: {},
    meal_details: [],
    delivery_details: {},
    is_popular: true,
    is_active: true,
  });
  assert.equal(plan.monthlyPrice, 4999);
  assert.equal(plan.perMealPrice, 55.5);

  const ticket = mapTicketRow({
    ticket_code: 'REQ-100001',
    category: 'Delivery',
    message: 'Where is my lunch today?',
    created_at: new Date('2026-12-28T10:00:00.000Z'),
    status: 'OPEN',
  });
  assert.equal(ticket.id, 'REQ-100001');
  assert.equal(ticket.status, 'SAVED_ON_SERVER');
  assert.equal(ticket.supportStatus, 'OPEN');
  assert.equal(ticket.createdAt, '2026-12-28T10:00:00.000Z');

  const user = mapUserRow({
    firebase_uid: 'abc',
    display_name: 'Asha',
    email: null,
    phone_e164: '+919999999999',
    food_preference: 'VEG',
    cuisine: 'NORTH_INDIAN',
    notifications_enabled: true,
    selected_address_id: null,
    created_at: new Date('2026-12-01T00:00:00.000Z'),
  });
  assert.equal(user.uid, 'abc');
  assert.equal(user.name, 'Asha');
  assert.equal(user.email, '');

  const addr = mapAddressRow({
    id: '11111111-1111-1111-1111-111111111111',
    label: 'Home',
    line1: 'Flat 1',
    line2: 'Street',
    city: 'Bengaluru',
    pincode: '560001',
    landmark: 'Park',
    is_default: true,
  });
  assert.equal(addr.isDefault, true);
  assert.equal(addr.pincode, '560001');
});

test('profile patch whitelist never accepts attacker-supplied uid/role and validates fields', () => {
  const patch = validateProfilePatch({
    uid: 'someone-else',
    firebase_uid: 'someone-else',
    role: 'ADMIN',
    displayName: '  Priya Rao ',
    foodPreference: 'NON_VEG',
    cuisine: 'SOUTH_INDIAN',
    notificationsEnabled: false,
  });
  assert.deepEqual(patch, {
    display_name: 'Priya Rao',
    food_preference: 'NON_VEG',
    cuisine: 'SOUTH_INDIAN',
    notifications_enabled: false,
  });

  assert.throws(() => validateProfilePatch({ displayName: 'A' }), (err) => err instanceof HttpError && err.status === 400);
  assert.throws(() => validateProfilePatch({ foodPreference: 'VEGAN' }), /highlighted profile/);
  assert.throws(() => validateProfilePatch({ email: 'not-an-email' }), /highlighted profile/);

  const emptyEmail = validateProfilePatch({ email: '   ' });
  assert.equal(emptyEmail.email, null);
});

test('address validator enforces 6-digit Indian pincode and required fields', () => {
  const good = validateAddressInput({
    label: ' Home ',
    line1: ' Flat 402 ',
    line2: '',
    city: 'Bengaluru',
    pincode: '560038',
    landmark: '',
    isDefault: true,
  });
  assert.equal(good.label, 'Home');
  assert.equal(good.pincode, '560038');
  assert.equal(good.is_default, true);

  for (const badPin of ['12345', '1234567', '56abcd', '00000x']) {
    assert.throws(
      () => validateAddressInput({ label: 'Home', line1: 'Flat 1', city: 'Bengaluru', pincode: badPin }),
      (err) => err.status === 400 && Boolean(err.details.pincode)
    );
  }

  const partial = validateAddressInput({ line2: 'New floor' }, { partial: true });
  assert.deepEqual(partial, { line2: 'New floor' });
});

test('support ticket, menu offset and bootstrap validators enforce bounds', () => {
  assert.throws(() => validateSupportTicketInput({ category: 'Other', message: 'hello world' }), /Category/);
  assert.throws(() => validateSupportTicketInput({ category: 'Plans', message: 'short' }), /10 and 2000/);
  assert.deepEqual(validateSupportTicketInput({ category: 'Plans', message: '  Need help with my plan.  ' }), {
    category: 'Plans',
    message: 'Need help with my plan.',
  });

  assert.equal(parseMenuOffset(undefined), 0);
  assert.equal(parseMenuOffset('7'), 7);
  assert.throws(() => parseMenuOffset('-1'), /between 0 and 30/);
  assert.throws(() => parseMenuOffset('1.5'), /between 0 and 30/);
  assert.throws(() => parseMenuOffset('31'), /between 0 and 30/);
  assert.throws(() => assertDietAndCuisine('VEGAN', 'NORTH_INDIAN'), /diet must be/);

  assert.equal(isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidUuid('addr-home'), false);

  const boot = validateBootstrapInput({
    localFavorites: ['ni-veg-b-1', 'ni-veg-b-1', 'BAD ID!!'],
    localFoodPreference: 'NON_VEG',
    localCuisine: 'SOUTH_INDIAN',
  });
  assert.deepEqual(boot.favorites, ['ni-veg-b-1']);
  assert.equal(boot.foodPreference, 'NON_VEG');
  assert.equal(boot.cuisine, 'SOUTH_INDIAN');
});

test('errorHandler maps HttpError and Postgres codes without leaking stack traces', () => {
  const run = (err) => {
    let captured = null;
    const res = {
      statusCode: 0,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        captured = body;
      },
    };
    errorHandler(err, { method: 'GET', originalUrl: '/api/test' }, res, () => {});
    return { status: res.statusCode, body: captured };
  };

  assert.deepEqual(run(new HttpError(404, 'FOOD_NOT_FOUND', 'Missing')).status, 404);
  assert.equal(run({ code: '23505' }).status, 409);
  assert.equal(run({ code: '23503' }).status, 400);
  assert.equal(run({ code: '23514' }).status, 400);
  assert.equal(run({ type: 'entity.parse.failed' }).status, 400);

  const serverErr = run(new Error('secret DB password leak stack'));
  assert.equal(serverErr.status, 500);
  assert.equal(serverErr.body.error.code, 'INTERNAL_ERROR');
  assert.ok(!JSON.stringify(serverErr.body).includes('password'));
});
