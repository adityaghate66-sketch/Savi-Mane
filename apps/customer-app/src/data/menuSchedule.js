const {
  MEAL_ORDER,
  MEAL_TITLES,
  MEAL_ICONS,
  buildDailyMenuFromItems,
  buildDateTabs,
  dietLabels,
  cuisineLabels,
} = require('@savimane/shared-utils');
const { foodItems } = require('./foodItems');

/**
 * Sample-mode daily menu builder. Uses the exact same pure menu engine as the
 * Express API (`buildDailyMenuFromItems`), just fed with local sample items.
 * (Backend mode calls Express instead — see src/services/menuService.js.)
 */
function buildMenuForDay({ offset = 0, foodPreference, cuisine }) {
  return buildDailyMenuFromItems({
    allItems: foodItems,
    offset,
    foodPreference,
    cuisine,
  });
}

module.exports = {
  MEAL_ORDER,
  MEAL_TITLES,
  MEAL_ICONS,
  buildMenuForDay,
  buildDateTabs,
  dietLabels,
  cuisineLabels,
};
