const test = require('node:test');
const assert = require('node:assert/strict');

const {
  FOOD_PREFERENCES,
  CUISINES,
  MEAL_TYPES,
} = require('@savimane/constants');
const {
  formatCurrencyINR,
  getMealWindowLabel,
} = require('@savimane/shared-utils');
const {
  isValidFoodPreference,
  isValidCuisine,
  isValidPersonName,
  isValidEmail,
  isValidPhoneNumber,
} = require('@savimane/validation');

const { foodItems } = require('../data/foodItems');
const { plans } = require('../data/plans');
const { buildMenuForDay, buildDateTabs } = require('../data/menuSchedule');
const {
  filterFoodItems,
  matchesPreference,
  getCombinationLabel,
  getMealSectionsSummary,
} = require('../utils/menuFilters');
const {
  fetchDailyMenu,
  fetchFoodItemById,
  fetchRelatedFoodItems,
} = require('../services/menuService');
const { fetchPlans, fetchPlanById } = require('../services/planService');

const DIETS = [FOOD_PREFERENCES.VEG, FOOD_PREFERENCES.NON_VEG];
const CUISINE_LIST = [CUISINES.NORTH_INDIAN, CUISINES.SOUTH_INDIAN];
const MEALS = [MEAL_TYPES.BREAKFAST, MEAL_TYPES.LUNCH, MEAL_TYPES.DINNER];

// Whole-word matching so "Eggplant" never triggers "egg".
const NON_VEG_REGEX =
  /\b(eggs?|chicken|fish|prawns?|shrimp|mutton|lamb|meat|keema|crab|salmon|tuna|omelette|omelet)\b/i;

test('food dataset has 84 dishes, 7 per cuisine/diet/meal bucket, unique IDs', () => {
  assert.equal(foodItems.length, 84);
  const ids = new Set(foodItems.map((item) => item.id));
  assert.equal(ids.size, 84, 'every dish id must be unique');

  for (const cuisine of CUISINE_LIST) {
    for (const diet of DIETS) {
      for (const mealType of MEALS) {
        const bucket = foodItems.filter(
          (item) =>
            item.cuisine === cuisine &&
            item.diet === diet &&
            item.mealType === mealType &&
            item.isActive
        );
        assert.equal(
          bucket.length,
          7,
          `Expected 7 dishes in ${cuisine}/${diet}/${mealType}, got ${bucket.length}`
        );
      }
    }
  }
});

test('diet labels are honest: VEG never contains meat/egg, NON_VEG contains real non-veg ingredients', () => {
  for (const item of foodItems) {
    const searchable = `${item.name} ${item.description} ${item.ingredients.join(' ')}`;
    if (item.diet === FOOD_PREFERENCES.VEG) {
      assert.equal(
        NON_VEG_REGEX.test(searchable),
        false,
        `VEG dish "${item.name}" appears to contain non-veg ingredients`
      );
    } else {
      assert.equal(
        NON_VEG_REGEX.test(searchable),
        true,
        `NON_VEG dish "${item.name}" has no identifiable egg/chicken/fish/prawn ingredient`
      );
    }

    assert.ok(item.ingredients.length >= 5, `${item.name} needs ingredients`);
    assert.ok(item.nutrition.calories > 0, `${item.name} needs calories`);
    assert.ok(item.nutrition.protein > 0, `${item.name} needs protein`);
    assert.ok(item.rating >= 3 && item.rating <= 5, `${item.name} needs rating`);
    assert.ok(typeof item.imageKey === 'string' && item.imageKey.length > 0);
    assert.ok(item.description.length > 30, `${item.name} needs description`);
  }
});

test('all 4 combinations x 5 days x 3 meals are non-empty and 100% preference-compatible', () => {
  const labelSet = new Set();

  for (const diet of DIETS) {
    for (const cuisine of CUISINE_LIST) {
      labelSet.add(getCombinationLabel(diet, cuisine));

      for (let offset = 0; offset < 5; offset += 1) {
        const menu = buildMenuForDay({ offset, foodPreference: diet, cuisine });
        assert.equal(menu.sections.length, 3);
        assert.equal(menu.foodPreference, diet);
        assert.equal(menu.cuisine, cuisine);
        assert.equal(menu.offset, offset);

        for (const section of menu.sections) {
          assert.ok(section.items.length >= 2, `${section.title} needs >=2 dishes`);
          for (const item of section.items) {
            assert.equal(item.diet, diet, `Diet leak on offset ${offset}`);
            assert.equal(item.cuisine, cuisine, `Cuisine leak on offset ${offset}`);
            assert.equal(item.mealType, section.mealType);
          }
        }
      }
    }
  }

  assert.deepEqual(
    [...labelSet].sort(),
    [
      'North Indian Non-Veg',
      'North Indian Veg',
      'South Indian Non-Veg',
      'South Indian Veg',
    ].sort()
  );
});

test('Today, Tomorrow and the 3 Upcoming days all serve varied dish pairs', () => {
  for (const diet of DIETS) {
    for (const cuisine of CUISINE_LIST) {
      for (const mealType of MEALS) {
        const pairKeys = new Set();
        for (let offset = 0; offset < 5; offset += 1) {
          const menu = buildMenuForDay({
            offset,
            foodPreference: diet,
            cuisine,
          });
          const section = menu.sections.find((s) => s.mealType === mealType);
          pairKeys.add(section.items.map((item) => item.id).sort().join('|'));
        }
        assert.equal(
          pairKeys.size,
          5,
          `${cuisine}/${diet}/${mealType} should have 5 distinct day menus`
        );
      }
    }
  }

  const tabs = buildDateTabs(5);
  assert.equal(tabs.length, 5);
  assert.equal(tabs[0].badge, 'Today');
  assert.equal(tabs[1].badge, 'Tomorrow');
  assert.equal(tabs[2].badge, 'Upcoming');
});

test('menuService fetchDailyMenu & fetchFoodItemById validate input and never cross diets/cuisines', async () => {
  for (const diet of DIETS) {
    for (const cuisine of CUISINE_LIST) {
      const menu = await fetchDailyMenu({
        offset: 1,
        foodPreference: diet,
        cuisine,
      });
      assert.equal(menu.badge, 'Tomorrow');
      for (const section of menu.sections) {
        for (const item of section.items) {
          assert.ok(matchesPreference(item, diet, cuisine));
        }
      }
    }
  }

  await assert.rejects(
    fetchDailyMenu({
      offset: 0,
      foodPreference: 'VEGAN',
      cuisine: CUISINES.NORTH_INDIAN,
    }),
    /Invalid food preference/
  );

  await assert.rejects(
    fetchDailyMenu({
      offset: 0,
      foodPreference: FOOD_PREFERENCES.VEG,
      cuisine: 'ITALIAN',
    }),
    /Invalid cuisine/
  );

  const sample = foodItems[0];
  const found = await fetchFoodItemById(sample.id);
  assert.equal(found.id, sample.id);

  await assert.rejects(
    fetchFoodItemById('does-not-exist'),
    /could not be found/
  );
});

test('related food items and filterFoodItems strictly respect diet AND cuisine', async () => {
  for (const diet of DIETS) {
    for (const cuisine of CUISINE_LIST) {
      const target = foodItems.find(
        (item) => item.diet === diet && item.cuisine === cuisine
      );
      const related = await fetchRelatedFoodItems({
        foodId: target.id,
        foodPreference: diet,
        cuisine,
      });
      assert.ok(related.length > 0);
      for (const item of related) {
        assert.notEqual(item.id, target.id);
        assert.equal(item.diet, diet);
        assert.equal(item.cuisine, cuisine);
        assert.equal(item.mealType, target.mealType);
      }

      const filtered = filterFoodItems(foodItems, diet, cuisine);
      assert.equal(filtered.length, 21); // 7 per meal x 3 meals
      assert.ok(filtered.every((item) => matchesPreference(item, diet, cuisine)));
    }
  }
});

test('plans dataset and planService filter to exact 4 combinations and validate input', async () => {
  assert.equal(plans.length, 12);

  for (const diet of DIETS) {
    for (const cuisine of CUISINE_LIST) {
      const result = await fetchPlans({ foodPreference: diet, cuisine });
      assert.equal(result.length, 3, `Expected 3 plans for ${diet}/${cuisine}`);
      for (const plan of result) {
        assert.equal(plan.diet, diet);
        assert.equal(plan.cuisine, cuisine);
        assert.equal(plan.durationDays, 30);
        assert.equal(plan.totalMeals, 90);
        assert.ok(plan.monthlyPrice >= 3999 && plan.monthlyPrice <= 6499);
        assert.ok(plan.perMealPrice > 0);
        assert.ok(plan.nutritionPerDay.calories > 1000);
        assert.ok(plan.nutritionPerDay.protein > 40);
        assert.equal(plan.deliveryDetails.slots.length, 3);
        assert.equal(plan.deliveryDetails.isFreeDelivery, true);
        assert.ok(plan.mealDetails.length >= 5);

        const fullPlan = await fetchPlanById(plan.id);
        assert.equal(fullPlan.id, plan.id);
      }
      assert.equal(result.filter((p) => p.isPopular).length, 1);
    }
  }

  await assert.rejects(
    fetchPlans({ foodPreference: 'JAIN', cuisine: CUISINES.NORTH_INDIAN }),
    /Invalid food preference/
  );
  await assert.rejects(fetchPlanById('not-a-plan'), /not found/);
});

test('shared constants, validation and utility helpers behave as expected', () => {
  assert.equal(isValidFoodPreference('VEG'), true);
  assert.equal(isValidFoodPreference('NON_VEG'), true);
  assert.equal(isValidFoodPreference('EGG'), false);
  assert.equal(isValidCuisine('NORTH_INDIAN'), true);
  assert.equal(isValidCuisine('SOUTH_INDIAN'), true);
  assert.equal(isValidCuisine('CHINESE'), false);

  assert.equal(isValidPersonName('Aarav'), true);
  assert.equal(isValidPersonName(' A '), false);
  assert.equal(isValidEmail('aarav@example.com'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidPhoneNumber('+91 98765 43210'), true);
  assert.equal(isValidPhoneNumber('12345'), false);

  assert.ok(formatCurrencyINR(4999).includes('4,999'));
  assert.equal(getMealWindowLabel(MEAL_TYPES.BREAKFAST), '7:30 AM – 9:30 AM');

  const summary = getMealSectionsSummary([
    {
      items: [
        { nutrition: { calories: 500, protein: 20 } },
        { nutrition: { calories: 400, protein: 15 } },
      ],
    },
    {
      items: [{ nutrition: { calories: 600, protein: 25 } }],
    },
  ]);
  assert.deepEqual(summary, { totalItems: 3, calories: 1500, protein: 60 });
});
