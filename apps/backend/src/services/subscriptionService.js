const { HttpError } = require('../utils/httpError');
const { isValidUuid } = require('./validators');
const { todayISO, isISODate, addDaysISO } = require('../utils/dates');
const { MEAL_ORDER } = require('@savimane/shared-utils');

const GUEST_SAMPLE_ADDRESS = {
  label: 'Home',
  line1: '221 Green Park Avenue',
  line2: '',
  city: 'Bengaluru',
  pincode: '560038',
  landmark: '',
};

/**
 * Which meal slots a plan serves each day.
 * 1 meal/day -> Lunch, 2 meals/day -> Lunch + Dinner, 3 -> all three.
 */
function mealTypesForDay(mealsPerDay) {
  const count = Number(mealsPerDay);
  if (count === 1) return ['LUNCH'];
  if (count === 2) return ['LUNCH', 'DINNER'];
  return MEAL_ORDER;
}

function mapSubscription(row, plan) {
  return {
    id: row.id,
    userId: row.user_id,
    planId: row.plan_id,
    planName: plan ? plan.name : row.plan_name || null,
    diet: row.diet,
    cuisine: row.cuisine,
    status: row.status,
    startDate: row.start_date,
    endDate: row.end_date,
    totalMeals: row.total_meals,
    mealsDelivered: row.meals_delivered,
    priceAmount: Number(row.price_amount || 0),
    currency: row.currency || 'INR',
    addressId: row.address_id || null,
    activatedAt: row.activated_at || null,
    cancelledAt: row.cancelled_at || null,
    createdAt: row.created_at,
  };
}

async function getUserOrThrow(dbPool, auth) {
  const userRes = await dbPool.query('SELECT * FROM users WHERE firebase_uid = $1', [auth.uid]);
  if (userRes.rowCount === 0) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found. Bootstrap first.');
  if (userRes.rows[0].is_active === false) {
    throw new HttpError(403, 'ACCOUNT_DISABLED', 'This account has been disabled. Please contact support.');
  }
  return userRes.rows[0];
}

async function resolveAddress(dbPool, user, addressId) {
  if (addressId !== undefined && addressId !== null && addressId !== '') {
    if (!isValidUuid(addressId)) throw new HttpError(400, 'INVALID_ADDRESS', 'Invalid delivery address.');
    const addr = await dbPool.query(
      'SELECT * FROM addresses WHERE id = $1 AND user_id = $2',
      [addressId, user.firebase_uid]
    );
    if (addr.rowCount === 0) throw new HttpError(404, 'ADDRESS_NOT_FOUND', 'Delivery address not found.');
    return addr.rows[0];
  }
  if (user.selected_address_id) {
    const selected = await dbPool.query(
      'SELECT * FROM addresses WHERE id = $1 AND user_id = $2',
      [user.selected_address_id, user.firebase_uid]
    );
    if (selected.rowCount > 0) return selected.rows[0];
  }
  const fallback = await dbPool.query(
    `SELECT * FROM addresses WHERE user_id = $1
     ORDER BY is_default DESC, created_at ASC LIMIT 1`,
    [user.firebase_uid]
  );
  return fallback.rows[0] || null;
}

/**
 * Creates a PENDING subscription. Nothing is activated and no meal schedule
 * exists until a Razorpay payment has been verified server-side.
 */
async function createSubscription(dbPool, auth, { planId, startDate, addressId } = {}) {
  if (typeof planId !== 'string' || !planId.trim()) {
    throw new HttpError(400, 'PLAN_REQUIRED', 'Choose a subscription plan.');
  }
  const planRes = await dbPool.query('SELECT * FROM plans WHERE id = $1 AND is_active = TRUE', [planId]);
  if (planRes.rowCount === 0) throw new HttpError(404, 'PLAN_NOT_FOUND', 'Plan not found or inactive.');
  const plan = planRes.rows[0];
  const user = await getUserOrThrow(dbPool, auth);

  if (plan.diet !== user.food_preference || plan.cuisine !== user.cuisine) {
    throw new HttpError(
      409,
      'PREFERENCE_MISMATCH',
      'This plan does not match your saved food preference and cuisine. Update your preference first.'
    );
  }

  const today = todayISO();
  const start = startDate || today;
  if (!isISODate(start)) throw new HttpError(400, 'INVALID_START_DATE', 'startDate must be YYYY-MM-DD.');
  if (start < today) throw new HttpError(400, 'START_DATE_IN_PAST', 'The start date cannot be in the past.');
  const latestStart = addDaysISO(today, 30);
  if (start > latestStart) {
    throw new HttpError(400, 'START_DATE_TOO_FAR', 'Subscriptions can start at most 30 days from today.');
  }

  const address = await resolveAddress(dbPool, user, addressId);
  if (!address) {
    throw new HttpError(400, 'DELIVERY_ADDRESS_REQUIRED', 'Add a delivery address before subscribing.');
  }

  const end = addDaysISO(start, Number(plan.duration_days) - 1);
  const totalMeals = Number(plan.duration_days) * Number(plan.meals_per_day);

  const subRes = await dbPool.query(
    `INSERT INTO subscriptions
       (user_id, plan_id, diet, cuisine, status, start_date, end_date, total_meals,
        address_id, price_amount, currency)
     VALUES ($1,$2,$3,$4,'PENDING',$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    [
      auth.uid,
      plan.id,
      plan.diet,
      plan.cuisine,
      start,
      end,
      totalMeals,
      address.id,
      plan.monthly_price,
      plan.currency || 'INR',
    ]
  );
  return mapSubscription(subRes.rows[0], plan);
}

async function listSubscriptions(dbPool, auth) {
  const res = await dbPool.query(
    `SELECT s.*, p.name AS plan_name FROM subscriptions s JOIN plans p ON p.id = s.plan_id
     WHERE s.user_id = $1 ORDER BY s.created_at DESC`,
    [auth.uid]
  );
  return res.rows.map((r) => mapSubscription(r));
}

async function getSubscription(dbPool, auth, id) {
  if (!isValidUuid(id)) throw new HttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription not found.');
  const res = await dbPool.query(
    `SELECT s.*, p.name AS plan_name FROM subscriptions s JOIN plans p ON p.id = s.plan_id
     WHERE s.id = $1 AND s.user_id = $2`,
    [id, auth.uid]
  );
  if (res.rowCount === 0) throw new HttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription not found.');
  return mapSubscription(res.rows[0]);
}

async function cancelSubscription(dbPool, auth, id) {
  if (!isValidUuid(id)) throw new HttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription not found.');
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `UPDATE subscriptions
       SET status = 'CANCELLED', cancelled_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND user_id = $2 AND status IN ('ACTIVE','PENDING')
       RETURNING *`,
      [id, auth.uid]
    );
    if (res.rowCount === 0) {
      throw new HttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Active or pending subscription not found.');
    }
    // Stop future meals. Historical orders are intentionally preserved.
    await client.query(
      `UPDATE orders SET status = 'CANCELLED', updated_at = NOW()
       WHERE subscription_id = $1 AND order_date >= $2
         AND status IN ('PREPARING','READY')`,
      [id, todayISO()]
    );
    await client.query(
      `UPDATE meal_schedules SET status = 'CANCELLED'
       WHERE subscription_id = $1 AND schedule_date >= $2 AND status = 'SCHEDULED'`,
      [id, todayISO()]
    );
    await client.query('COMMIT');
    return mapSubscription(res.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Creates the meal schedule rows for an activated subscription. Safe to call
 * more than once (unique subscription/date/meal + ON CONFLICT DO NOTHING).
 */
async function generateMealScheduleForSubscription(client, subscription, mealsPerDay) {
  let perDay = mealsPerDay;
  if (perDay === undefined || perDay === null) {
    const planRes = await client.query('SELECT meals_per_day FROM plans WHERE id = $1', [subscription.plan_id]);
    perDay = planRes.rows[0]?.meals_per_day || 3;
  }
  const mealTypes = mealTypesForDay(perDay);
  const start = subscription.start_date;
  const end = subscription.end_date;
  let cursor = start;
  let created = 0;
  // Guard against malformed data; plans are validated to a positive duration.
  for (let i = 0; i < 400 && cursor <= end; i += 1) {
    for (const meal of mealTypes) {
      const result = await client.query(
        `INSERT INTO meal_schedules (subscription_id, schedule_date, meal_type, status)
         VALUES ($1,$2,$3,'SCHEDULED')
         ON CONFLICT (subscription_id, schedule_date, meal_type) DO NOTHING`,
        [subscription.id, cursor, meal]
      );
      created += result.rowCount;
    }
    cursor = addDaysISO(cursor, 1);
  }
  return created;
}

function foodSnapshot(food) {
  return {
    id: food.id,
    name: food.name,
    description: food.description,
    diet: food.diet,
    cuisine: food.cuisine,
    mealType: food.meal_type,
    imageKey: food.image_key,
    imageUrl: food.image_url || null,
    nutrition: food.nutrition || {},
    ingredients: food.ingredients || [],
    allergens: food.allergens || [],
    spiceLevel: food.spice_level,
    portion: food.portion,
  };
}

function addressSnapshot(address) {
  if (!address) return {};
  return {
    label: address.label,
    line1: address.line1,
    line2: address.line2 || '',
    city: address.city,
    pincode: address.pincode,
    landmark: address.landmark || '',
  };
}

/**
 * Picks the dishes for one meal of one day:
 *   1. An admin-curated daily menu for that exact date + diet + cuisine, if present.
 *   2. Otherwise the deterministic rotating kitchen menu (2 dishes per meal).
 */
async function pickDishesForMeal(client, { date, diet, cuisine, mealType }) {
  const curated = await client.query(
    `SELECT f.*
     FROM daily_menus dm
     JOIN menu_items mi ON mi.daily_menu_id = dm.id
     JOIN food_items f ON f.id = mi.food_item_id
     WHERE dm.menu_date = $1 AND dm.diet = $2 AND dm.cuisine = $3
       AND mi.meal_type = $4 AND f.is_active = TRUE
     ORDER BY mi.sort_order ASC
     LIMIT 2`,
    [date, diet, cuisine, mealType]
  );
  if (curated.rowCount > 0) return curated.rows;

  const poolRes = await client.query(
    `SELECT * FROM food_items
     WHERE is_active = TRUE AND diet = $1 AND cuisine = $2 AND meal_type = $3
     ORDER BY sort_order ASC`,
    [diet, cuisine, mealType]
  );
  const pool = poolRes.rows;
  if (pool.length === 0) return [];
  const dayNumber = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
  const mealIndex = MEAL_ORDER.indexOf(mealType);
  const startIndex = ((dayNumber * 2) + mealIndex * 2) % pool.length;
  if (pool.length === 1) return [pool[0]];
  return [pool[startIndex], pool[(startIndex + 1) % pool.length]];
}

/**
 * Idempotent daily meal workflow. Running it twice for the same date never
 * creates duplicate orders (transaction + advisory lock + unique index).
 */
async function generateDailyOrders(dbPool, date, { notify = true } = {}) {
  const targetDate = date || todayISO();
  if (!isISODate(targetDate)) throw new HttpError(400, 'INVALID_DATE', 'date must be YYYY-MM-DD.');

  const subsRes = await dbPool.query(
    `SELECT s.*, p.name AS plan_name, p.meals_per_day
     FROM subscriptions s JOIN plans p ON p.id = s.plan_id
     WHERE s.status = 'ACTIVE' AND s.start_date <= $1 AND s.end_date >= $1
     ORDER BY s.created_at ASC`,
    [targetDate]
  );

  const createdOrderIds = [];
  const skippedSubscriptions = [];
  const notifications = [];

  for (const sub of subsRes.rows) {
    const client = await dbPool.connect();
    let committed = false;
    try {
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`meal-gen:${sub.id}:${targetDate}`]);

      const existing = await client.query(
        'SELECT id FROM orders WHERE subscription_id = $1 AND order_date = $2 LIMIT 1',
        [sub.id, targetDate]
      );
      if (existing.rowCount > 0) {
        await client.query('ROLLBACK');
        skippedSubscriptions.push(sub.id);
        continue;
      }

      // Snapshot the delivery address now; later address edits never rewrite
      // historical orders/dispatch slips.
      let address = null;
      if (sub.address_id) {
        const addrRes = await client.query('SELECT * FROM addresses WHERE id = $1', [sub.address_id]);
        address = addrRes.rows[0] || null;
      }
      if (!address) {
        const addrRes = await client.query(
          `SELECT a.* FROM users u JOIN addresses a ON a.id = u.selected_address_id
           WHERE u.firebase_uid = $1`,
          [sub.user_id]
        );
        address = addrRes.rows[0] || null;
      }
      const addrSnap = addressSnapshot(address);

      let madeForSub = 0;
      for (const meal of mealTypesForDay(sub.meals_per_day)) {
        const dishes = await pickDishesForMeal(client, {
          date: targetDate,
          diet: sub.diet,
          cuisine: sub.cuisine,
          mealType: meal,
        });

        const orderRes = await client.query(
          `INSERT INTO orders
             (user_id, subscription_id, order_date, meal_type, diet, cuisine, status, total_amount, address_snapshot)
           VALUES ($1,$2,$3,$4,$5,$6,'PREPARING',0,$7::jsonb)
           ON CONFLICT (subscription_id, order_date, meal_type) WHERE subscription_id IS NOT NULL
           DO NOTHING
           RETURNING id`,
          [sub.user_id, sub.id, targetDate, meal, sub.diet, sub.cuisine, JSON.stringify(addrSnap)]
        );
        if (orderRes.rowCount === 0) continue;
        const orderId = orderRes.rows[0].id;
        for (const dish of dishes) {
          await client.query(
            `INSERT INTO order_items (order_id, food_item_id, food_snapshot, quantity, unit_price)
             VALUES ($1,$2,$3::jsonb,1,0)`,
            [orderId, dish.id, JSON.stringify(foodSnapshot(dish))]
          );
        }
        await client.query(
          `UPDATE meal_schedules SET status = 'ORDERED', food_item_id = $1
           WHERE subscription_id = $2 AND schedule_date = $3 AND meal_type = $4`,
          [dishes[0]?.id || null, sub.id, targetDate, meal]
        );
        createdOrderIds.push(orderId);
        madeForSub += 1;
      }

      if (madeForSub > 0 && notify) {
        const notif = await client.query(
          `INSERT INTO notifications (user_id, audience, title, body, type, reference_key)
           VALUES ($1,'user',$2,$3,'meal',$4)
           ON CONFLICT (reference_key) WHERE reference_key IS NOT NULL DO NOTHING
           RETURNING id`,
          [
            sub.user_id,
            'Today’s meals are scheduled',
            `${madeForSub} meal${madeForSub === 1 ? '' : 's'} for ${targetDate} are being prepared by our kitchen.`,
            `meal:${sub.id}:${targetDate}`,
          ]
        );
        if (notif.rowCount > 0) notifications.push({ userId: sub.user_id, title: 'Today’s meals are scheduled', body: `${madeForSub} meals are being prepared.` });
      }

      await client.query('COMMIT');
      committed = true;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    if (committed) {
      // Best-effort push after commit; never fail the job because FCM is absent.
      const push = notifications.find((n) => n.userId === sub.user_id);
      if (push) {
        const { sendPushToUser } = require('./notificationService');
        await sendPushToUser(dbPool, sub.user_id, push.title, push.body, { type: 'meal', date: targetDate }).catch(() => {});
      }
    }
  }

  return {
    date: targetDate,
    ordersCreated: createdOrderIds.length,
    orderIds: createdOrderIds,
    skippedSubscriptions,
  };
}

async function renewSubscription(dbPool, auth, id) {
  const sub = await getSubscription(dbPool, auth, id);
  if (sub.status !== 'EXPIRED' && sub.status !== 'CANCELLED') {
    throw new HttpError(400, 'INVALID_STATE', 'Only expired or cancelled subscriptions can be renewed.');
  }
  const planRes = await dbPool.query('SELECT * FROM plans WHERE id = $1 AND is_active = TRUE', [sub.planId]);
  if (planRes.rowCount === 0) throw new HttpError(404, 'PLAN_NOT_FOUND', 'The original plan is no longer available.');
  // Renewal creates a fresh PENDING subscription that still must be paid for.
  return createSubscription(dbPool, auth, { planId: sub.planId, addressId: sub.addressId || undefined });
}

module.exports = {
  mapSubscription,
  getUserOrThrow,
  createSubscription,
  listSubscriptions,
  getSubscription,
  cancelSubscription,
  mealTypesForDay,
  generateMealScheduleForSubscription,
  generateDailyOrders,
  pickDishesForMeal,
  foodSnapshot,
  addressSnapshot,
  renewSubscription,
  GUEST_SAMPLE_ADDRESS,
};
