const {
  isValidFoodPreference,
  isValidCuisine,
} = require('@savimane/validation');
const { foodItems } = require('../data/foodItems');
const { buildMenuForDay } = require('../data/menuSchedule');
const { matchesPreference } = require('../utils/menuFilters');
const { isBackendCatalogEnabled } = require('../config/apiConfig');

const MOCK_NETWORK_DELAY_MS = 180;

function delay(ms = MOCK_NETWORK_DELAY_MS) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mapBackendMenu(menu) {
  // Backend already returns the same shape; normalize just in case.
  return menu;
}

async function fetchDailyMenu({ offset = 0, foodPreference, cuisine }) {
  if (!isValidFoodPreference(foodPreference)) {
    throw new Error('Invalid food preference requested.');
  }
  if (!isValidCuisine(cuisine)) {
    throw new Error('Invalid cuisine requested.');
  }

  if (isBackendCatalogEnabled()) {
    try {
      const { apiFetch } = require('./apiClient');
      const params = new URLSearchParams({
        offset: String(offset ?? 0),
        diet: foodPreference,
        cuisine,
      });
      return await apiFetch(`/menu/daily?${params.toString()}`);
    } catch (e) {
      // Fall back to sample data so the UI never breaks offline.
    }
  }

  await delay();
  return buildMenuForDay({ offset, foodPreference, cuisine });
}

async function fetchFoodItemById(foodId) {
  if (isBackendCatalogEnabled()) {
    try {
      const { apiFetch } = require('./apiClient');
      return await apiFetch(`/food/${encodeURIComponent(foodId)}`);
    } catch (e) {
      // Fall back to sample data.
    }
  }
  await delay(140);
  const item = foodItems.find((entry) => entry.id === foodId && entry.isActive);
  if (!item) {
    throw new Error('This dish could not be found or is no longer available.');
  }
  return item;
}

async function fetchRelatedFoodItems({ foodId, foodPreference, cuisine }) {
  if (isBackendCatalogEnabled()) {
    try {
      const { apiFetch } = require('./apiClient');
      const params = new URLSearchParams({ diet: foodPreference, cuisine });
      return await apiFetch(`/food/${encodeURIComponent(foodId)}/related?${params.toString()}`);
    } catch (e) {
      // Fall back to sample data.
    }
  }
  await delay(140);
  const target = foodItems.find((entry) => entry.id === foodId);
  if (!target) return [];

  return foodItems
    .filter(
      (item) =>
        item.isActive &&
        item.id !== foodId &&
        item.mealType === target.mealType &&
        matchesPreference(item, foodPreference, cuisine)
    )
    .slice(0, 5);
}

module.exports = {
  fetchDailyMenu,
  fetchFoodItemById,
  fetchRelatedFoodItems,
};