const { foodItems, plans } = require('@savimane/catalog-data');
const { resolveConfig } = require('../config/config');
const { createPool } = require('./pool');

/**
 * Idempotently upserts the shared starter catalog (84 dishes, 12 plans) into
 * PostgreSQL. `sort_order` preserves the exact array order so menu rotation
 * matches sample mode identically.
 */
async function seedCatalog(dbPool, { log = false } = {}) {
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    for (let i = 0; i < foodItems.length; i += 1) {
      const item = foodItems[i];
      await client.query(
        `INSERT INTO food_items (
           id, name, description, diet, cuisine, meal_type,
           ingredients, nutrition, image_key, allergens, spice_level,
           portion, rating, rating_count, is_active, is_chef_special, sort_order
         ) VALUES (
           $1,$2,$3,$4,$5,$6,
           $7::jsonb,$8::jsonb,$9,$10::jsonb,$11,
           $12,$13,$14,$15,$16,$17
         )
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           diet = EXCLUDED.diet,
           cuisine = EXCLUDED.cuisine,
           meal_type = EXCLUDED.meal_type,
           ingredients = EXCLUDED.ingredients,
           nutrition = EXCLUDED.nutrition,
           image_key = EXCLUDED.image_key,
           allergens = EXCLUDED.allergens,
           spice_level = EXCLUDED.spice_level,
           portion = EXCLUDED.portion,
           rating = EXCLUDED.rating,
           rating_count = EXCLUDED.rating_count,
           is_active = EXCLUDED.is_active,
           is_chef_special = EXCLUDED.is_chef_special,
           sort_order = EXCLUDED.sort_order,
           updated_at = NOW()`,
        [
          item.id,
          item.name,
          item.description,
          item.diet,
          item.cuisine,
          item.mealType,
          JSON.stringify(item.ingredients),
          JSON.stringify(item.nutrition),
          item.imageKey,
          JSON.stringify(item.allergens),
          item.spiceLevel,
          item.portion,
          item.rating,
          item.ratingCount,
          item.isActive,
          item.isChefSpecial,
          i,
        ]
      );
    }

    for (let i = 0; i < plans.length; i += 1) {
      const plan = plans[i];
      await client.query(
        `INSERT INTO plans (
           id, name, tagline, diet, cuisine,
           monthly_price, currency, duration_days, meals_per_day,
           total_meals, per_meal_price, nutrition_per_day, meal_details,
           delivery_details, is_popular, is_active, sort_order
         ) VALUES (
           $1,$2,$3,$4,$5,
           $6,$7,$8,$9,
           $10,$11,$12::jsonb,$13::jsonb,
           $14::jsonb,$15,$16,$17
         )
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           tagline = EXCLUDED.tagline,
           diet = EXCLUDED.diet,
           cuisine = EXCLUDED.cuisine,
           monthly_price = EXCLUDED.monthly_price,
           currency = EXCLUDED.currency,
           duration_days = EXCLUDED.duration_days,
           meals_per_day = EXCLUDED.meals_per_day,
           total_meals = EXCLUDED.total_meals,
           per_meal_price = EXCLUDED.per_meal_price,
           nutrition_per_day = EXCLUDED.nutrition_per_day,
           meal_details = EXCLUDED.meal_details,
           delivery_details = EXCLUDED.delivery_details,
           is_popular = EXCLUDED.is_popular,
           is_active = EXCLUDED.is_active,
           sort_order = EXCLUDED.sort_order,
           updated_at = NOW()`,
        [
          plan.id,
          plan.name,
          plan.tagline,
          plan.diet,
          plan.cuisine,
          plan.monthlyPrice,
          plan.currency,
          plan.durationDays,
          plan.mealsPerDay,
          plan.totalMeals,
          plan.perMealPrice,
          JSON.stringify(plan.nutritionPerDay),
          JSON.stringify(plan.mealDetails),
          JSON.stringify(plan.deliveryDetails),
          plan.isPopular,
          plan.isActive,
          i,
        ]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  if (log) {
    console.log(`Seeded ${foodItems.length} dishes and ${plans.length} plans into PostgreSQL.`);
  }
  return { foodCount: foodItems.length, planCount: plans.length };
}

module.exports = { seedCatalog };

if (require.main === module) {
  const config = resolveConfig();
  const dbPool = createPool(config);
  seedCatalog(dbPool, { log: true })
    .then(() => dbPool.end())
    .catch((err) => {
      console.error('Seed failed:', err.message);
      process.exit(1);
    });
}
