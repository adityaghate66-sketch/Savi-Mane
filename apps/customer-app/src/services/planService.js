const {
  isValidFoodPreference,
  isValidCuisine,
} = require('@savimane/validation');
const { plans } = require('../data/plans');

async function fetchPlans({ foodPreference, cuisine }) {
  if (!isValidFoodPreference(foodPreference)) {
    throw new Error('Invalid food preference for plans.');
  }
  if (!isValidCuisine(cuisine)) {
    throw new Error('Invalid cuisine for plans.');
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
