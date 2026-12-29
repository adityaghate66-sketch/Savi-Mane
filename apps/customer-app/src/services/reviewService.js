const { apiFetch } = require('./apiClient');

async function listReviews(foodItemId) {
  const params = foodItemId
    ? `?foodItemId=${encodeURIComponent(foodItemId)}`
    : '';
  const data = await apiFetch(`/reviews${params}`);
  return data.reviews || [];
}

async function createReview({ foodItemId, rating, title, body }) {
  const data = await apiFetch('/reviews', {
    method: 'POST',
    body: JSON.stringify({ foodItemId, rating, title, body }),
  });
  return data.review;
}

module.exports = {
  listReviews,
  createReview,
};
