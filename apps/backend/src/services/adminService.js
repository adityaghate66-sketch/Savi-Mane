const { HttpError } = require('../utils/httpError');
const {
  isValidFoodPreference,
  isValidCuisine,
  isValidEmail,
  isValidPersonName,
} = require('@savimane/validation');
const { isValidUuid } = require('./validators');
const { isISODate, todayISO, addDaysISO } = require('../utils/dates');
const notificationService = require('./notificationService');
const { MEAL_ORDER } = require('@savimane/shared-utils');

async function assertAdmin(dbPool, auth) {
  const res = await dbPool.query('SELECT * FROM admins WHERE firebase_uid = $1 AND is_active = TRUE', [auth.uid]);
  if (res.rowCount === 0) throw new HttpError(403, 'FORBIDDEN', 'Admin access required.');
  return res.rows[0];
}

function mapAdmin(row) {
  return { id: row.id, uid: row.firebase_uid, name: row.name, email: row.email, role: row.role };
}

// ── Analytics ────────────────────────────────────────────────────────────────
async function getAnalytics(dbPool) {
  const today = todayISO();
  const soon = addDaysISO(today, 7);
  const r = await dbPool.query(
    `SELECT
      (SELECT COUNT(*)::int FROM users) AS total_customers,
      (SELECT COUNT(*)::int FROM subscriptions WHERE status = 'ACTIVE') AS active_subscriptions,
      (SELECT COALESCE(SUM(amount),0)::numeric FROM payments WHERE status = 'CAPTURED') AS revenue,
      (SELECT COUNT(*)::int FROM orders WHERE order_date = $1) AS today_meals,
      (SELECT COUNT(*)::int FROM orders WHERE order_date = $1 AND status = 'DELIVERED') AS today_deliveries,
      (SELECT COUNT(*)::int FROM orders WHERE order_date = $1 AND status = 'DELIVERED') AS completed_deliveries,
      (SELECT COUNT(*)::int FROM orders WHERE order_date = $1 AND status IN ('PREPARING','READY','ASSIGNED','ACCEPTED','PICKED_UP','OUT_FOR_DELIVERY')) AS pending_deliveries,
      (SELECT COUNT(*)::int FROM payments WHERE status = 'FAILED') AS failed_payments,
      (SELECT COUNT(*)::int FROM payments WHERE status IN ('CREATED','AUTHORIZED')) AS pending_payments,
      (SELECT COUNT(*)::int FROM subscriptions WHERE status = 'ACTIVE' AND end_date <= $2) AS expiring_subscriptions,
      (SELECT COUNT(*)::int FROM support_tickets WHERE status IN ('OPEN','IN_PROGRESS')) AS open_tickets,
      (SELECT COUNT(*)::int FROM ratings) AS total_ratings,
      (SELECT COALESCE(ROUND(AVG((taste + food_quality + packaging + delivery_experience)::numeric / 4), 2), 0) FROM ratings) AS average_rating`,
    [today, soon]
  );
  const row = r.rows[0];
  return {
    totalCustomers: row.total_customers,
    activeSubscriptions: row.active_subscriptions,
    revenue: Number(row.revenue),
    todayMeals: row.today_meals,
    todayDeliveries: row.today_deliveries,
    completedDeliveries: row.completed_deliveries,
    pendingDeliveries: row.pending_deliveries,
    failedPayments: row.failed_payments,
    pendingPayments: row.pending_payments,
    expiringSubscriptions: row.expiring_subscriptions,
    openTickets: row.open_tickets,
    totalRatings: row.total_ratings,
    averageRating: Number(row.average_rating),
  };
}

// ── Customers ────────────────────────────────────────────────────────────────
async function listCustomers(dbPool, { search, limit = 100 } = {}) {
  const params = [];
  let where = '';
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    where = 'WHERE u.display_name ILIKE $1 OR u.phone_e164 ILIKE $1 OR u.email ILIKE $1 OR u.firebase_uid ILIKE $1';
  }
  const res = await dbPool.query(
    `SELECT u.firebase_uid, u.display_name, u.email, u.phone_e164, u.food_preference, u.cuisine,
            u.is_active, u.created_at,
            (SELECT COUNT(*)::int FROM subscriptions s WHERE s.user_id = u.firebase_uid AND s.status = 'ACTIVE') AS active_subs,
            (SELECT COUNT(*)::int FROM orders o WHERE o.user_id = u.firebase_uid) AS orders_count,
            (SELECT COALESCE(SUM(p.amount),0)::numeric FROM payments p WHERE p.user_id = u.firebase_uid AND p.status = 'CAPTURED') AS total_paid
     FROM users u ${where}
     ORDER BY u.created_at DESC LIMIT $${params.length + 1}`,
    [...params, Math.min(Number(limit) || 100, 200)]
  );
  return res.rows.map((u) => ({
    uid: u.firebase_uid,
    name: u.display_name || 'SaviMane customer',
    email: u.email || '',
    phone: u.phone_e164 || '',
    foodPreference: u.food_preference,
    cuisine: u.cuisine,
    isActive: u.is_active !== false,
    activeSubscriptions: u.active_subs,
    ordersCount: u.orders_count,
    totalPaid: Number(u.total_paid),
    createdAt: u.created_at,
  }));
}

async function getCustomerDetail(dbPool, uid) {
  const userRes = await dbPool.query('SELECT * FROM users WHERE firebase_uid = $1', [uid]);
  if (userRes.rowCount === 0) throw new HttpError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');
  const u = userRes.rows[0];
  const [addresses, subs, orders, payments, tickets] = await Promise.all([
    dbPool.query('SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at ASC', [uid]),
    dbPool.query(
      `SELECT s.*, p.name AS plan_name FROM subscriptions s JOIN plans p ON p.id = s.plan_id
       WHERE s.user_id = $1 ORDER BY s.created_at DESC`,
      [uid]
    ),
    dbPool.query(
      `SELECT o.*, COALESCE(json_agg(json_build_object('name', oi.food_snapshot->>'name', 'mealType', oi.food_snapshot->>'mealType') ORDER BY oi.id) FILTER (WHERE oi.id IS NOT NULL), '[]') AS items
       FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = $1 GROUP BY o.id ORDER BY o.order_date DESC, o.created_at DESC LIMIT 50`,
      [uid]
    ),
    dbPool.query('SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [uid]),
    dbPool.query('SELECT * FROM support_tickets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [uid]),
  ]);
  return {
    customer: {
      uid: u.firebase_uid,
      name: u.display_name || '',
      email: u.email || '',
      phone: u.phone_e164 || '',
      foodPreference: u.food_preference,
      cuisine: u.cuisine,
      notificationsEnabled: Boolean(u.notifications_enabled),
      isActive: u.is_active !== false,
      createdAt: u.created_at,
    },
    addresses: addresses.rows.map((a) => ({
      id: a.id, label: a.label, line1: a.line1, line2: a.line2, city: a.city, pincode: a.pincode,
      landmark: a.landmark, isDefault: a.is_default,
    })),
    subscriptions: subs.rows.map((s) => ({
      id: s.id, planId: s.plan_id, planName: s.plan_name, diet: s.diet, cuisine: s.cuisine, status: s.status,
      startDate: s.start_date, endDate: s.end_date, totalMeals: s.total_meals, mealsDelivered: s.meals_delivered,
      priceAmount: Number(s.price_amount), createdAt: s.created_at,
    })),
    orders: orders.rows.map((o) => ({
      id: o.id, orderDate: o.order_date, mealType: o.meal_type, diet: o.diet, cuisine: o.cuisine,
      status: o.status, totalAmount: Number(o.total_amount), items: o.items, createdAt: o.created_at,
    })),
    payments: payments.rows.map((p) => ({
      id: p.id, subscriptionId: p.subscription_id, razorpayOrderId: p.razorpay_order_id,
      razorpayPaymentId: p.razorpay_payment_id, amount: Number(p.amount), currency: p.currency,
      status: p.status, method: p.method, createdAt: p.created_at,
    })),
    tickets: tickets.rows.map(mapTicketRow),
  };
}

async function setCustomerActive(dbPool, verifier, uid, isActive) {
  if (typeof isActive !== 'boolean') throw new HttpError(400, 'VALIDATION_ERROR', 'isActive must be true or false.');
  const res = await dbPool.query(
    'UPDATE users SET is_active = $1, updated_at = NOW() WHERE firebase_uid = $2 RETURNING firebase_uid',
    [isActive, uid]
  );
  if (res.rowCount === 0) throw new HttpError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');
  // Best-effort Firebase disable; backend also checks users.is_active.
  try {
    if (verifier?.app) await verifier.app.auth().updateUser(uid, { disabled: !isActive });
  } catch (e) {
    // Live mode without a service account cannot disable Firebase sign-in, but
    // the API rejects disabled accounts through userService/auth checks.
  }
  return { uid, isActive };
}

// ── Plans ────────────────────────────────────────────────────────────────────
function mapPlanAdmin(row) {
  return {
    id: row.id, name: row.name, tagline: row.tagline, diet: row.diet, cuisine: row.cuisine,
    monthlyPrice: Number(row.monthly_price), currency: row.currency, durationDays: Number(row.duration_days),
    mealsPerDay: Number(row.meals_per_day), totalMeals: Number(row.total_meals),
    perMealPrice: Number(row.per_meal_price), nutritionPerDay: row.nutrition_per_day || {},
    mealDetails: row.meal_details || [], deliveryDetails: row.delivery_details || {},
    isPopular: Boolean(row.is_popular), isActive: Boolean(row.is_active),
    sortOrder: Number(row.sort_order), createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function requireString(value, field, { min = 2, max = 160 } = {}) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be ${min}-${max} characters.`);
  }
  return value.trim();
}

function optionalNumber(value, field, { min = 0, max = 1000000, integer = false } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be ${integer ? 'a whole number' : 'a number'} between ${min} and ${max}.`);
  }
  return n;
}

function normalizePlan(input) {
  const name = requireString(input.name, 'name', { min: 3, max: 80 });
  const tagline = typeof input.tagline === 'string' ? input.tagline.trim().slice(0, 160) : '';
  if (!isValidFoodPreference(input.diet)) throw new HttpError(400, 'VALIDATION_ERROR', 'diet must be VEG or NON_VEG.');
  if (!isValidCuisine(input.cuisine)) throw new HttpError(400, 'VALIDATION_ERROR', 'cuisine must be NORTH_INDIAN or SOUTH_INDIAN.');
  const monthlyPrice = optionalNumber(input.monthlyPrice, 'monthlyPrice', { min: 1, max: 1000000 });
  const durationDays = optionalNumber(input.durationDays, 'durationDays', { min: 1, max: 365, integer: true });
  const mealsPerDay = optionalNumber(input.mealsPerDay, 'mealsPerDay', { min: 1, max: 3, integer: true });
  const totalMeals = optionalNumber(input.totalMeals ?? durationDays * mealsPerDay, 'totalMeals', { min: 1, max: 1095, integer: true });
  const perMealPrice = input.perMealPrice !== undefined && input.perMealPrice !== ''
    ? optionalNumber(input.perMealPrice, 'perMealPrice', { min: 0, max: 100000 })
    : Math.round((monthlyPrice / totalMeals) * 100) / 100;
  const currency = typeof input.currency === 'string' && /^[A-Z]{3}$/.test(input.currency) ? input.currency : 'INR';
  const nutrition = input.nutritionPerDay && typeof input.nutritionPerDay === 'object' && !Array.isArray(input.nutritionPerDay)
    ? input.nutritionPerDay : {};
  const mealDetails = Array.isArray(input.mealDetails)
    ? input.mealDetails.filter((d) => typeof d === 'string' && d.trim()).map((d) => d.trim()).slice(0, 12)
    : [];
  const deliveryInput = input.deliveryDetails && typeof input.deliveryDetails === 'object' && !Array.isArray(input.deliveryDetails)
    ? input.deliveryDetails : {};
  const slots = Array.isArray(deliveryInput.slots)
    ? deliveryInput.slots.filter((s) => typeof s === 'string' && s.trim()).slice(0, 6)
    : ['Breakfast 7:30–9:30 AM', 'Lunch 12:30–2:30 PM', 'Dinner 7:30–9:30 PM'];
  const deliveryDetails = {
    slots,
    radiusKm: Number.isFinite(Number(deliveryInput.radiusKm)) ? Number(deliveryInput.radiusKm) : 12,
    packaging: typeof deliveryInput.packaging === 'string' && deliveryInput.packaging.trim()
      ? deliveryInput.packaging.trim().slice(0, 120) : 'Sealed, microwave-safe meal boxes',
  };
  return {
    name, tagline, diet: input.diet, cuisine: input.cuisine, monthlyPrice, currency, durationDays,
    mealsPerDay, totalMeals, perMealPrice, nutritionPerDay: nutrition, mealDetails, deliveryDetails,
    isPopular: Boolean(input.isPopular), isActive: input.isActive !== false,
    sortOrder: Number.isFinite(Number(input.sortOrder)) ? Math.trunc(Number(input.sortOrder)) : 0,
  };
}

async function listPlansAdmin(dbPool) {
  const res = await dbPool.query('SELECT * FROM plans ORDER BY sort_order ASC, created_at DESC');
  return res.rows.map(mapPlanAdmin);
}

async function createPlan(dbPool, input = {}) {
  const data = normalizePlan(input);
  let id = slugify(input.id || data.name);
  if (!id) id = `plan-${Date.now().toString(36)}`;
  const existing = await dbPool.query('SELECT id FROM plans WHERE id = $1', [id]);
  if (existing.rowCount > 0) {
    if (input.id) throw new HttpError(409, 'PLAN_EXISTS', 'A plan with this id already exists.');
    id = `${id}-${Date.now().toString(36).slice(-4)}`;
  }
  const res = await dbPool.query(
    `INSERT INTO plans (id, name, tagline, diet, cuisine, monthly_price, currency, duration_days, meals_per_day,
       total_meals, per_meal_price, nutrition_per_day, meal_details, delivery_details, is_popular, is_active, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14::jsonb,$15,$16,$17) RETURNING *`,
    [id, data.name, data.tagline, data.diet, data.cuisine, data.monthlyPrice, data.currency, data.durationDays,
      data.mealsPerDay, data.totalMeals, data.perMealPrice, JSON.stringify(data.nutritionPerDay),
      JSON.stringify(data.mealDetails), JSON.stringify(data.deliveryDetails), data.isPopular, data.isActive, data.sortOrder]
  );
  return mapPlanAdmin(res.rows[0]);
}

async function updatePlan(dbPool, planId, input = {}) {
  const existing = await dbPool.query('SELECT * FROM plans WHERE id = $1', [planId]);
  if (existing.rowCount === 0) throw new HttpError(404, 'PLAN_NOT_FOUND', 'Plan not found.');
  const current = mapPlanAdmin(existing.rows[0]);
  const data = normalizePlan({ ...current, ...input });
  const res = await dbPool.query(
    `UPDATE plans SET name=$2, tagline=$3, diet=$4, cuisine=$5, monthly_price=$6, currency=$7,
       duration_days=$8, meals_per_day=$9, total_meals=$10, per_meal_price=$11, nutrition_per_day=$12::jsonb,
       meal_details=$13::jsonb, delivery_details=$14::jsonb, is_popular=$15, is_active=$16,
       sort_order=$17, updated_at=NOW()
     WHERE id = $1 RETURNING *`,
    [planId, data.name, data.tagline, data.diet, data.cuisine, data.monthlyPrice, data.currency, data.durationDays,
      data.mealsPerDay, data.totalMeals, data.perMealPrice, JSON.stringify(data.nutritionPerDay),
      JSON.stringify(data.mealDetails), JSON.stringify(data.deliveryDetails), data.isPopular, data.isActive, data.sortOrder]
  );
  return mapPlanAdmin(res.rows[0]);
}

async function deactivatePlan(dbPool, planId) {
  const res = await dbPool.query('UPDATE plans SET is_active = FALSE, updated_at = NOW() WHERE id = $1 RETURNING id', [planId]);
  if (res.rowCount === 0) throw new HttpError(404, 'PLAN_NOT_FOUND', 'Plan not found.');
  return { success: true };
}

// ── Food ─────────────────────────────────────────────────────────────────────
function mapFoodAdmin(row) {
  return {
    id: row.id, name: row.name, description: row.description, diet: row.diet, cuisine: row.cuisine,
    mealType: row.meal_type, ingredients: row.ingredients || [], nutrition: row.nutrition || {},
    imageKey: row.image_key, imageUrl: row.image_url || '', allergens: row.allergens || [],
    spiceLevel: row.spice_level, portion: row.portion, rating: Number(row.rating),
    ratingCount: Number(row.rating_count), isActive: Boolean(row.is_active),
    isChefSpecial: Boolean(row.is_chef_special), sortOrder: Number(row.sort_order),
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function toStringArray(value, field, max = 30) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be an array of strings.`);
  const out = [];
  for (const entry of value) {
    if (typeof entry !== 'string') throw new HttpError(400, 'VALIDATION_ERROR', `${field} must contain only strings.`);
    const t = entry.trim();
    if (t) out.push(t.slice(0, 160));
    if (out.length >= max) break;
  }
  return out;
}

function normalizeFood(input) {
  const name = requireString(input.name, 'name', { min: 2, max: 100 });
  const description = requireString(input.description, 'description', { min: 10, max: 1000 });
  if (!isValidFoodPreference(input.diet)) throw new HttpError(400, 'VALIDATION_ERROR', 'diet must be VEG or NON_VEG.');
  if (!isValidCuisine(input.cuisine)) throw new HttpError(400, 'VALIDATION_ERROR', 'cuisine must be NORTH_INDIAN or SOUTH_INDIAN.');
  if (!MEAL_ORDER.includes(input.mealType)) throw new HttpError(400, 'VALIDATION_ERROR', 'mealType must be BREAKFAST, LUNCH or DINNER.');
  const ingredients = toStringArray(input.ingredients, 'ingredients', 30);
  if (ingredients.length === 0) throw new HttpError(400, 'VALIDATION_ERROR', 'Add at least one ingredient.');
  const allergens = toStringArray(input.allergens, 'allergens', 15);
  const nutritionInput = input.nutrition && typeof input.nutrition === 'object' && !Array.isArray(input.nutrition) ? input.nutrition : {};
  const nutrition = {};
  for (const key of ['calories', 'protein', 'carbs', 'fat', 'fiber']) {
    const n = Number(nutritionInput[key]);
    if (!Number.isFinite(n) || n < 0 || n > 5000) throw new HttpError(400, 'VALIDATION_ERROR', `nutrition.${key} must be a non-negative number.`);
    nutrition[key] = n;
  }
  const imageUrl = typeof input.imageUrl === 'string' ? input.imageUrl.trim() : '';
  if (imageUrl && !/^https:\/\//i.test(imageUrl)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'imageUrl must be a secure https URL.');
  }
  return {
    name, description, diet: input.diet, cuisine: input.cuisine, mealType: input.mealType,
    ingredients, nutrition, imageKey: typeof input.imageKey === 'string' && input.imageKey.trim() ? input.imageKey.trim().slice(0, 40) : 'bowl',
    imageUrl: imageUrl || null, allergens,
    spiceLevel: typeof input.spiceLevel === 'string' && input.spiceLevel.trim() ? input.spiceLevel.trim().slice(0, 30) : 'Medium',
    portion: typeof input.portion === 'string' && input.portion.trim() ? input.portion.trim().slice(0, 60) : '1 serving',
    rating: input.rating === undefined || input.rating === '' ? 4.5 : optionalNumber(input.rating, 'rating', { min: 0, max: 5 }),
    ratingCount: input.ratingCount === undefined || input.ratingCount === '' ? 0 : optionalNumber(input.ratingCount, 'ratingCount', { min: 0, max: 10000000, integer: true }),
    isActive: input.isActive !== false, isChefSpecial: Boolean(input.isChefSpecial),
    sortOrder: Number.isFinite(Number(input.sortOrder)) ? Math.trunc(Number(input.sortOrder)) : 0,
  };
}

async function listFoodItemsAdmin(dbPool) {
  const res = await dbPool.query('SELECT * FROM food_items ORDER BY sort_order ASC, created_at DESC');
  return res.rows.map(mapFoodAdmin);
}

async function createFoodItem(dbPool, input = {}) {
  const data = normalizeFood(input);
  let id = slugify(input.id || data.name);
  if (!id) id = `dish-${Date.now().toString(36)}`;
  const existing = await dbPool.query('SELECT id FROM food_items WHERE id = $1', [id]);
  if (existing.rowCount > 0) {
    if (input.id) throw new HttpError(409, 'FOOD_EXISTS', 'A dish with this id already exists.');
    id = `${id}-${Date.now().toString(36).slice(-4)}`;
  }
  const res = await dbPool.query(
    `INSERT INTO food_items (id, name, description, diet, cuisine, meal_type, ingredients, nutrition, image_key,
       image_url, allergens, spice_level, portion, rating, rating_count, is_active, is_chef_special, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11::jsonb,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
    [id, data.name, data.description, data.diet, data.cuisine, data.mealType, JSON.stringify(data.ingredients),
      JSON.stringify(data.nutrition), data.imageKey, data.imageUrl, JSON.stringify(data.allergens), data.spiceLevel,
      data.portion, data.rating, data.ratingCount, data.isActive, data.isChefSpecial, data.sortOrder]
  );
  return mapFoodAdmin(res.rows[0]);
}

async function updateFoodItem(dbPool, foodId, input = {}) {
  const existing = await dbPool.query('SELECT * FROM food_items WHERE id = $1', [foodId]);
  if (existing.rowCount === 0) throw new HttpError(404, 'FOOD_NOT_FOUND', 'Food item not found.');
  const data = normalizeFood({ ...mapFoodAdmin(existing.rows[0]), ...input });
  const res = await dbPool.query(
    `UPDATE food_items SET name=$2, description=$3, diet=$4, cuisine=$5, meal_type=$6, ingredients=$7::jsonb,
       nutrition=$8::jsonb, image_key=$9, image_url=$10, allergens=$11::jsonb, spice_level=$12, portion=$13,
       rating=$14, rating_count=$15, is_active=$16, is_chef_special=$17, sort_order=$18, updated_at=NOW()
     WHERE id = $1 RETURNING *`,
    [foodId, data.name, data.description, data.diet, data.cuisine, data.mealType, JSON.stringify(data.ingredients),
      JSON.stringify(data.nutrition), data.imageKey, data.imageUrl, JSON.stringify(data.allergens), data.spiceLevel,
      data.portion, data.rating, data.ratingCount, data.isActive, data.isChefSpecial, data.sortOrder]
  );
  return mapFoodAdmin(res.rows[0]);
}

async function deactivateFoodItem(dbPool, foodId) {
  const res = await dbPool.query('UPDATE food_items SET is_active = FALSE, updated_at = NOW() WHERE id = $1 RETURNING id', [foodId]);
  if (res.rowCount === 0) throw new HttpError(404, 'FOOD_NOT_FOUND', 'Food item not found.');
  return { success: true };
}

// ── Daily menus ──────────────────────────────────────────────────────────────
function mapMenuAdmin(row) {
  return {
    id: row.id, menuDate: row.menu_date, diet: row.diet, cuisine: row.cuisine,
    items: row.items || [], foodItemIds: (row.items || []).map((i) => i.id),
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

async function listDailyMenus(dbPool, { from, to } = {}) {
  const params = [];
  let where = '';
  if (from && isISODate(from)) { params.push(from); where += ` AND dm.menu_date >= $${params.length}`; }
  if (to && isISODate(to)) { params.push(to); where += ` AND dm.menu_date <= $${params.length}`; }
  const res = await dbPool.query(
    `SELECT dm.*, COALESCE(json_agg(json_build_object('id', f.id, 'name', f.name, 'mealType', mi.meal_type,
        'diet', f.diet, 'cuisine', f.cuisine) ORDER BY mi.sort_order, mi.id)
       FILTER (WHERE f.id IS NOT NULL), '[]'::json) AS items
     FROM daily_menus dm
     LEFT JOIN menu_items mi ON mi.daily_menu_id = dm.id
     LEFT JOIN food_items f ON f.id = mi.food_item_id
     WHERE TRUE ${where}
     GROUP BY dm.id ORDER BY dm.menu_date DESC, dm.created_at DESC LIMIT 200`,
    params
  );
  return res.rows.map(mapMenuAdmin);
}

async function validateMenuInput(dbPool, { date, diet, cuisine, foodItemIds }) {
  if (!isISODate(date)) throw new HttpError(400, 'VALIDATION_ERROR', 'date must be YYYY-MM-DD.');
  if (!isValidFoodPreference(diet)) throw new HttpError(400, 'VALIDATION_ERROR', 'diet must be VEG or NON_VEG.');
  if (!isValidCuisine(cuisine)) throw new HttpError(400, 'VALIDATION_ERROR', 'cuisine must be NORTH_INDIAN or SOUTH_INDIAN.');
  if (!Array.isArray(foodItemIds) || foodItemIds.length === 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Choose dishes for breakfast, lunch and dinner.');
  }
  const uniqueIds = [...new Set(foodItemIds)];
  if (uniqueIds.length > 8) throw new HttpError(400, 'VALIDATION_ERROR', 'A daily menu can contain at most 8 dishes.');
  const res = await dbPool.query('SELECT * FROM food_items WHERE id = ANY($1::text[])', [uniqueIds]);
  if (res.rowCount !== uniqueIds.length) throw new HttpError(400, 'VALIDATION_ERROR', 'One or more selected dishes do not exist.');
  const byMeal = { BREAKFAST: [], LUNCH: [], DINNER: [] };
  for (const id of uniqueIds) {
    const food = res.rows.find((f) => f.id === id);
    if (!food.is_active) throw new HttpError(400, 'VALIDATION_ERROR', `"${food.name}" is inactive and cannot be added to a menu.`);
    if (food.diet !== diet || food.cuisine !== cuisine) {
      throw new HttpError(400, 'VALIDATION_ERROR', `"${food.name}" does not match ${diet} / ${cuisine}.`);
    }
    byMeal[food.meal_type].push(id);
  }
  for (const meal of MEAL_ORDER) {
    if (byMeal[meal].length < 1) throw new HttpError(400, 'VALIDATION_ERROR', `Choose at least one ${meal.toLowerCase()} dish.`);
    if (byMeal[meal].length > 2) throw new HttpError(400, 'VALIDATION_ERROR', `Choose at most two ${meal.toLowerCase()} dishes.`);
  }
  return uniqueIds;
}

async function writeMenuItems(client, menuId, foodIds) {
  await client.query('DELETE FROM menu_items WHERE daily_menu_id = $1', [menuId]);
  for (let i = 0; i < foodIds.length; i += 1) {
    const food = await client.query('SELECT meal_type FROM food_items WHERE id = $1', [foodIds[i]]);
    await client.query(
      'INSERT INTO menu_items (daily_menu_id, food_item_id, meal_type, sort_order) VALUES ($1,$2,$3,$4)',
      [menuId, foodIds[i], food.rows[0].meal_type, i]
    );
  }
}

async function createDailyMenu(dbPool, input = {}, createdBy = null) {
  const foodIds = await validateMenuInput(dbPool, input);
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    const dm = await client.query(
      `INSERT INTO daily_menus (menu_date, diet, cuisine, created_by) VALUES ($1,$2,$3,$4)
       ON CONFLICT (menu_date, diet, cuisine) DO UPDATE SET created_by = EXCLUDED.created_by, updated_at = NOW()
       RETURNING *`,
      [input.date, input.diet, input.cuisine, createdBy]
    );
    await writeMenuItems(client, dm.rows[0].id, foodIds);
    await client.query('COMMIT');
    return getDailyMenuById(dbPool, dm.rows[0].id);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function getDailyMenuById(dbPool, menuId) {
  if (!isValidUuid(menuId)) throw new HttpError(404, 'MENU_NOT_FOUND', 'Menu not found.');
  const res = await dbPool.query(
    `SELECT dm.*, COALESCE(json_agg(json_build_object('id', f.id, 'name', f.name, 'mealType', mi.meal_type,
        'diet', f.diet, 'cuisine', f.cuisine) ORDER BY mi.sort_order, mi.id)
       FILTER (WHERE f.id IS NOT NULL), '[]'::json) AS items
     FROM daily_menus dm
     LEFT JOIN menu_items mi ON mi.daily_menu_id = dm.id
     LEFT JOIN food_items f ON f.id = mi.food_item_id
     WHERE dm.id = $1 GROUP BY dm.id`,
    [menuId]
  );
  if (res.rowCount === 0) throw new HttpError(404, 'MENU_NOT_FOUND', 'Menu not found.');
  return mapMenuAdmin(res.rows[0]);
}

async function updateDailyMenu(dbPool, menuId, input = {}) {
  if (!isValidUuid(menuId)) throw new HttpError(404, 'MENU_NOT_FOUND', 'Menu not found.');
  const existing = await getDailyMenuById(dbPool, menuId);
  const merged = {
    date: input.date ?? existing.menuDate,
    diet: input.diet ?? existing.diet,
    cuisine: input.cuisine ?? existing.cuisine,
    foodItemIds: input.foodItemIds ?? existing.foodItemIds,
  };
  const foodIds = await validateMenuInput(dbPool, merged);
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    try {
      await client.query(
        'UPDATE daily_menus SET menu_date=$1, diet=$2, cuisine=$3, updated_at=NOW() WHERE id=$4',
        [merged.date, merged.diet, merged.cuisine, menuId]
      );
    } catch (err) {
      if (err?.code === '23505') throw new HttpError(409, 'MENU_EXISTS', 'A menu already exists for that date and category.');
      throw err;
    }
    await writeMenuItems(client, menuId, foodIds);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return getDailyMenuById(dbPool, menuId);
}

async function deleteDailyMenu(dbPool, menuId) {
  if (!isValidUuid(menuId)) throw new HttpError(404, 'MENU_NOT_FOUND', 'Menu not found.');
  const res = await dbPool.query('DELETE FROM daily_menus WHERE id = $1 RETURNING id', [menuId]);
  if (res.rowCount === 0) throw new HttpError(404, 'MENU_NOT_FOUND', 'Menu not found.');
  return { success: true };
}

// ── Delivery staff accounts ──────────────────────────────────────────────────
function mapStaff(row) {
  return {
    id: row.id, uid: row.firebase_uid, name: row.name, phone: row.phone_e164, email: row.email || '',
    vehicleType: row.vehicle_type, isActive: Boolean(row.is_active), createdAt: row.created_at,
  };
}

async function listDeliveryStaff(dbPool) {
  const res = await dbPool.query('SELECT * FROM delivery_staff ORDER BY created_at DESC');
  return res.rows.map(mapStaff);
}

async function createDeliveryStaff(dbPool, verifier, input = {}) {
  const name = requireString(input.name, 'name', { min: 2, max: 80 });
  if (!isValidPersonName(name)) throw new HttpError(400, 'VALIDATION_ERROR', 'Enter a valid staff name.');
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!isValidEmail(email)) throw new HttpError(400, 'VALIDATION_ERROR', 'A valid login email is required.');
  const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new HttpError(400, 'VALIDATION_ERROR', 'Phone must be in E.164 format (e.g. +919876543210).');
  const password = typeof input.password === 'string' ? input.password : '';
  if (password.length < 8 || password.length > 128) throw new HttpError(400, 'VALIDATION_ERROR', 'Temporary password must be 8-128 characters.');
  const vehicleType = ['bike', 'scooter', 'car', 'cycle'].includes(input.vehicleType) ? input.vehicleType : 'bike';

  const dup = await dbPool.query('SELECT id FROM delivery_staff WHERE lower(email) = lower($1)', [email]);
  if (dup.rowCount > 0) throw new HttpError(409, 'STAFF_EXISTS', 'Delivery staff with this email already exists.');

  let firebaseUser;
  try {
    firebaseUser = await verifier.app.auth().createUser({ email, password, displayName: name });
  } catch (err) {
    const code = err?.code || '';
    if (code === 'auth/email-already-exists') throw new HttpError(409, 'EMAIL_IN_USE', 'This email is already registered in Firebase.');
    if (code === 'auth/insufficient-permission' || code === 'auth/invalid-credential' || code === 'app/invalid-credential') {
      throw new HttpError(503, 'STAFF_LOGIN_UNAVAILABLE', 'Creating delivery logins requires a Firebase service account in live mode. Add FIREBASE_SERVICE_ACCOUNT_PATH.');
    }
    throw new HttpError(400, 'AUTH_PROVISION_FAILED', err?.message || 'Could not create delivery login.');
  }

  try {
    const res = await dbPool.query(
      `INSERT INTO delivery_staff (firebase_uid, name, phone_e164, email, vehicle_type)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [firebaseUser.uid, name, phone, email, vehicleType]
    );
    return mapStaff(res.rows[0]);
  } catch (err) {
    await verifier.app.auth().deleteUser(firebaseUser.uid).catch(() => {});
    if (err?.code === '23505') throw new HttpError(409, 'STAFF_EXISTS', 'Delivery staff account already exists.');
    throw err;
  }
}

async function setDeliveryStaffActive(dbPool, verifier, id, isActive) {
  if (!isValidUuid(id)) throw new HttpError(404, 'STAFF_NOT_FOUND', 'Delivery staff not found.');
  if (typeof isActive !== 'boolean') throw new HttpError(400, 'VALIDATION_ERROR', 'isActive must be true or false.');
  const res = await dbPool.query(
    'UPDATE delivery_staff SET is_active = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
    [isActive, id]
  );
  if (res.rowCount === 0) throw new HttpError(404, 'STAFF_NOT_FOUND', 'Delivery staff not found.');
  if (res.rows[0].firebase_uid) {
    try {
      await verifier.app.auth().updateUser(res.rows[0].firebase_uid, { disabled: !isActive });
    } catch (e) {
      // API access is already blocked by deliveryService.getStaffId checking is_active.
    }
  }
  return mapStaff(res.rows[0]);
}

async function deactivateDeliveryStaff(dbPool, verifier, id) {
  return setDeliveryStaffActive(dbPool, verifier, id, false);
}

// ── Payments / tickets / feedback ────────────────────────────────────────────
async function listAdminPayments(dbPool, { status } = {}) {
  const allowed = ['CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED'];
  const params = [];
  let where = '';
  if (status && allowed.includes(status)) {
    params.push(status);
    where = 'WHERE p.status = $1';
  }
  const res = await dbPool.query(
    `SELECT p.*, u.display_name AS user_name, u.phone_e164 AS user_phone
     FROM payments p LEFT JOIN users u ON u.firebase_uid = p.user_id
     ${where} ORDER BY p.created_at DESC LIMIT 200`,
    params
  );
  return res.rows.map((p) => ({
    id: p.id, userId: p.user_id, userName: p.user_name || '', userPhone: p.user_phone || '',
    subscriptionId: p.subscription_id, razorpayOrderId: p.razorpay_order_id,
    razorpayPaymentId: p.razorpay_payment_id, amount: Number(p.amount), currency: p.currency,
    status: p.status, method: p.method, createdAt: p.created_at, updatedAt: p.updated_at,
  }));
}

function mapTicketRow(t) {
  return {
    id: t.id, ticketCode: t.ticket_code, userId: t.user_id, userName: t.user_name || '',
    userPhone: t.user_phone || '', category: t.category, message: t.message, status: t.status,
    adminResponse: t.admin_response || '', respondedAt: t.responded_at || null,
    createdAt: t.created_at,
  };
}

async function listSupportTickets(dbPool, { status } = {}) {
  const allowed = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
  const params = [];
  let where = '';
  if (status && allowed.includes(status)) { params.push(status); where = 'WHERE t.status = $1'; }
  const res = await dbPool.query(
    `SELECT t.*, u.display_name AS user_name, u.phone_e164 AS user_phone
     FROM support_tickets t LEFT JOIN users u ON u.firebase_uid = t.user_id
     ${where} ORDER BY t.created_at DESC LIMIT 200`,
    params
  );
  return res.rows.map(mapTicketRow);
}

async function updateSupportTicket(dbPool, id, { status, response }, admin) {
  if (!isValidUuid(id)) throw new HttpError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
  const current = await dbPool.query('SELECT * FROM support_tickets WHERE id = $1', [id]);
  if (current.rowCount === 0) throw new HttpError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
  const allowed = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
  const nextStatus = status === undefined ? current.rows[0].status : status;
  if (!allowed.includes(nextStatus)) throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid ticket status.');
  const responseText = response === undefined ? current.rows[0].admin_response : String(response || '').trim();
  if (responseText && responseText.length > 2000) throw new HttpError(400, 'VALIDATION_ERROR', 'Response must be 2000 characters or fewer.');
  const responseChanged = Boolean(responseText) && responseText !== (current.rows[0].admin_response || '');
  const finalRes = await dbPool.query(
    `UPDATE support_tickets t
     SET status = $2, admin_response = $3,
         responded_by = CASE WHEN $4::boolean THEN $5 ELSE t.responded_by END,
         responded_at = CASE WHEN $4::boolean THEN NOW() ELSE t.responded_at END
     FROM (SELECT firebase_uid, display_name, phone_e164 FROM users) u
     WHERE t.id = $1 AND u.firebase_uid = t.user_id
     RETURNING t.*, u.display_name AS user_name, u.phone_e164 AS user_phone`,
    [id, nextStatus, responseText || null, responseChanged, admin.firebase_uid || admin.uid]
  );
  const ticket = finalRes.rows[0];
  if (responseChanged) {
    await notificationService.notifyUser(dbPool, {
      userId: ticket.user_id,
      title: `Support update · ${ticket.ticket_code}`,
      body: responseText.slice(0, 300),
      type: 'support',
      data: { ticketId: ticket.id },
    });
  }
  return mapTicketRow(ticket);
}

async function listRatingsAdmin(dbPool) {
  const res = await dbPool.query(
    `SELECT r.*, u.display_name AS user_name, u.phone_e164 AS user_phone, o.order_date, o.meal_type,
            o.diet, o.cuisine
     FROM ratings r
     LEFT JOIN users u ON u.firebase_uid = r.user_id
     LEFT JOIN orders o ON o.id = r.order_id
     ORDER BY r.created_at DESC LIMIT 200`
  );
  return res.rows.map((r) => ({
    id: r.id, orderId: r.order_id, userId: r.user_id, userName: r.user_name || '', userPhone: r.user_phone || '',
    orderDate: r.order_date, mealType: r.meal_type, diet: r.diet, cuisine: r.cuisine,
    taste: r.taste, foodQuality: r.food_quality, packaging: r.packaging,
    deliveryExperience: r.delivery_experience, comment: r.comment || '',
    adminResponse: r.admin_response || '', respondedAt: r.responded_at || null, createdAt: r.created_at,
  }));
}

async function respondToRating(dbPool, id, response, admin) {
  if (!isValidUuid(id)) throw new HttpError(404, 'RATING_NOT_FOUND', 'Rating not found.');
  const text = String(response || '').trim();
  if (text.length < 2 || text.length > 2000) throw new HttpError(400, 'VALIDATION_ERROR', 'Response must be 2-2000 characters.');
  const res = await dbPool.query(
    `UPDATE ratings SET admin_response = $2, responded_by = $3, responded_at = NOW()
     WHERE id = $1 RETURNING *`,
    [id, text, admin.firebase_uid || admin.uid]
  );
  if (res.rowCount === 0) throw new HttpError(404, 'RATING_NOT_FOUND', 'Rating not found.');
  await notificationService.notifyUser(dbPool, {
    userId: res.rows[0].user_id,
    title: 'SaviMane replied to your rating',
    body: text.slice(0, 300),
    type: 'support',
    data: { ratingId: id },
  });
  return { success: true };
}

async function listReviewsAdmin(dbPool) {
  const res = await dbPool.query(
    `SELECT r.*, u.display_name AS user_name, f.name AS food_name
     FROM reviews r LEFT JOIN users u ON u.firebase_uid = r.user_id
     LEFT JOIN food_items f ON f.id = r.food_item_id
     ORDER BY r.created_at DESC LIMIT 200`
  );
  return res.rows.map((r) => ({
    id: r.id, userId: r.user_id, userName: r.user_name || '', foodItemId: r.food_item_id,
    foodName: r.food_name || '', rating: r.rating, title: r.title || '', body: r.body || '',
    adminResponse: r.admin_response || '', createdAt: r.created_at,
  }));
}

async function respondToReview(dbPool, id, response, admin) {
  if (!isValidUuid(id)) throw new HttpError(404, 'REVIEW_NOT_FOUND', 'Review not found.');
  const text = String(response || '').trim();
  if (text.length < 2 || text.length > 2000) throw new HttpError(400, 'VALIDATION_ERROR', 'Response must be 2-2000 characters.');
  const res = await dbPool.query(
    `UPDATE reviews SET admin_response = $2, responded_by = $3, responded_at = NOW()
     WHERE id = $1 RETURNING *`,
    [id, text, admin.firebase_uid || admin.uid]
  );
  if (res.rowCount === 0) throw new HttpError(404, 'REVIEW_NOT_FOUND', 'Review not found.');
  return { success: true };
}

module.exports = {
  assertAdmin,
  mapAdmin,
  getAnalytics,
  listCustomers,
  getCustomerDetail,
  setCustomerActive,
  mapPlanAdmin,
  listPlansAdmin,
  createPlan,
  updatePlan,
  deactivatePlan,
  mapFoodAdmin,
  listFoodItemsAdmin,
  createFoodItem,
  updateFoodItem,
  deactivateFoodItem,
  mapMenuAdmin,
  listDailyMenus,
  createDailyMenu,
  updateDailyMenu,
  deleteDailyMenu,
  getDailyMenuById,
  listDeliveryStaff,
  createDeliveryStaff,
  setDeliveryStaffActive,
  deactivateDeliveryStaff,
  listAdminPayments,
  listSupportTickets,
  updateSupportTicket,
  listRatingsAdmin,
  respondToRating,
  listReviewsAdmin,
  respondToReview,
  slugify,
};
