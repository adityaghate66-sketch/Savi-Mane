const { FOOD_PREFERENCES, CUISINES } = require('@savimane/constants');

function matchesPreference(item, foodPreference, cuisine) {
  return item.diet === foodPreference && item.cuisine === cuisine;
}

function filterFoodItems(items, foodPreference, cuisine) {
  return items.filter((item) => matchesPreference(item, foodPreference, cuisine));
}

function getCombinationLabel(foodPreference, cuisine) {
  const dietLabel =
    foodPreference === FOOD_PREFERENCES.NON_VEG ? 'Non-Veg' : 'Veg';
  const cuisineLabel =
    cuisine === CUISINES.SOUTH_INDIAN ? 'South Indian' : 'North Indian';
  return `${cuisineLabel} ${dietLabel}`;
}

function getMealSectionsSummary(mealSections) {
  return mealSections.reduce(
    (acc, section) => {
      acc.totalItems += section.items.length;
      acc.calories += section.items.reduce(
        (sum, item) => sum + item.nutrition.calories,
        0
      );
      acc.protein += section.items.reduce(
        (sum, item) => sum + item.nutrition.protein,
        0
      );
      return acc;
    },
    { totalItems: 0, calories: 0, protein: 0 }
  );
}

module.exports = {
  matchesPreference,
  filterFoodItems,
  getCombinationLabel,
  getMealSectionsSummary,
};
