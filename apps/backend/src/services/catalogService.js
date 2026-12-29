const {
  buildDailyMenuFromItems,
  getDayOffset,
  getISODateKey,
} = require('@savimane/shared-utils');
const { HttpError } = require('../utils/httpError');
const { mapFoodRow, mapPlanRow } = require('../models/mappers');
const { assertDietAndCuisine, parseMenuOffset } = require('./validators');

/**
 * Catalog reads come from PostgreSQL `food_items` and `plans` tables.
 * Every menu/plan query filters by BOTH diet and cuisine on the server.
 * Admin-curated daily menus (daily_menus) override the rotating kitchen menu
 * for the exact requested date.
 */
async function getDailyMenu(dbPool, { offset, diet, cuisine }) {
  assertDietAndCuisine(diet, cuisine);
  const safeOffset = parseMenuOffset(offset);

  const [foodResult, curatedResult] = await Promise.all([
    dbPool.query(
      `SELECT * FROM food_items
       WHERE is_active = TRUE AND diet = $1 AND cuisine = $2
       ORDER BY sort_order ASC`,
      [diet, cuisine]
    ),
    (async () => {
      const dateISO = getISODateKey(getDayOffset(safeOffset));
      return dbPool.query(
        `SELECT mi.meal_type AS menu_meal_type, f.*
         FROM daily_menus dm
         JOIN menu_items mi ON mi.daily_menu_id = dm.id
         JOIN food_items f ON f.id = mi.food_item_id
         WHERE dm.menu_date = $1 AND dm.diet = $2 AND dm.cuisine = $3
           AND f.is_active = TRUE
         ORDER BY mi.meal_type, mi.sort_order ASC, mi.id ASC`,
        [dateISO, diet, cuisine]
      );
    })(),
  ]);

  const curatedByMeal = {};
  for (const row of curatedResult.rows) {
    const meal = row.menu_meal_type;
    if (!curatedByMeal[meal]) curatedByMeal[meal] = [];
    if (curatedByMeal[meal].length < 2) curatedByMeal[meal].push(mapFoodRow(row));
  }

  return buildDailyMenuFromItems({
    allItems: foodResult.rows.map(mapFoodRow),
    offset: safeOffset,
    foodPreference: diet,
    cuisine,
    curatedByMeal,
  });
}

async function getFoodById(dbPool, foodId) {
  const { rows } = await dbPool.query(
    'SELECT * FROM food_items WHERE id = $1 AND is_active = TRUE',
    [foodId]
  );
  if (rows.length === 0) {
    throw new HttpError(
      404,
      'FOOD_NOT_FOUND',
      'This dish could not be found or is no longer available.'
    );
  }
  return mapFoodRow(rows[0]);
}

async function getRelatedFood(dbPool, { foodId, diet, cuisine }) {
  assertDietAndCuisine(diet, cuisine);

  const targetResult = await dbPool.query(
    'SELECT id, meal_type FROM food_items WHERE id = $1 AND is_active = TRUE',
    [foodId]
  );
  if (targetResult.rows.length === 0) {
    throw new HttpError(
      404,
      'FOOD_NOT_FOUND',
      'This dish could not be found or is no longer available.'
    );
  }

  const { rows } = await dbPool.query(
    `SELECT * FROM food_items
     WHERE is_active = TRUE
       AND id <> $1
       AND meal_type = $2
       AND diet = $3
       AND cuisine = $4
     ORDER BY sort_order ASC
     LIMIT 5`,
    [foodId, targetResult.rows[0].meal_type, diet, cuisine]
  );
  return rows.map(mapFoodRow);
}

async function listPlans(dbPool, { diet, cuisine }) {
  assertDietAndCuisine(diet, cuisine);
  const { rows } = await dbPool.query(
    `SELECT * FROM plans
     WHERE is_active = TRUE AND diet = $1 AND cuisine = $2
     ORDER BY sort_order ASC`,
    [diet, cuisine]
  );
  return rows.map(mapPlanRow);
}

async function getPlanById(dbPool, planId) {
  const { rows } = await dbPool.query(
    'SELECT * FROM plans WHERE id = $1 AND is_active = TRUE',
    [planId]
  );
  if (rows.length === 0) {
    throw new HttpError(404, 'PLAN_NOT_FOUND', 'Subscription plan not found.');
  }
  return mapPlanRow(rows[0]);
}

module.exports = {
  getDailyMenu,
  getFoodById,
  getRelatedFood,
  listPlans,
  getPlanById,
};
