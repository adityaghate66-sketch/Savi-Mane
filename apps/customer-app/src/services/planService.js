const {
  isValidFoodPreference,
  isValidCuisine,
} = require('@savimane/validation');
const { plans } = require('../data/plans');
const { isBackendCatalogEnabled } = require('../config/apiConfig');

async function fetchPlans({ foodPreference, cuisine }) {
  if (!isValidFoodPreference(foodPreference)) {
    throw new Error('Invalid food preference for plans.');
  }
  if (!isValidCuisine(cuisine)) {
    throw new Error('Invalid cuisine for plans.');
  }

  if (isBackendCatalogEnabled()) {
    try {
      const { apiFetch } = require('./apiClient');
      const params = new URLSearchParams({ diet: foodPreference, cuisine });
      const result = await apiFetch(`/plans?${params.toString()}`);
      return Array.isArray(result) ? result : result.plans || [];
    } catch (e) {
      // Fall back to sample data.
    }
  }

  await new Promise((resolve) => setTimeout(resolve, 160));

  return plans.filter(
    (plan) =>
      plan.isActive &&
      plan.diet === foodPreference &&
      plan.cuisine === cuisine
  );
}

async function fetchPlanById(planId) {
  if (isBackendCatalogEnabled()) {
    try {
      const { apiFetch } = require('./apiClient');
      return await apiFetch(`/plans/${encodeURIComponent(planId)}`);
    } catch (e) {
      // Fall back to sample data.
    }
  }

  await new Promise((resolve) => setTimeout(resolve, 120));
  const plan = plans.find((entry) => entry.id === planId && entry.isActive);
  if (!plan) {
    throw new Error('Subscription plan not found.');
  }
  return plan;
}

module.exports = {
  fetchPlans,
  fetchPlanById,
};