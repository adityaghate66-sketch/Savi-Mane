const { HttpError } = require('../utils/httpError');
const { isValidUuid, isValidFoodId } = require('./validators');

async function rateOrder(dbPool, auth, orderId, { taste, foodQuality, packaging, deliveryExperience, comment }) {
  if (!isValidUuid(orderId)) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  const orderRes = await dbPool.query('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [orderId, auth.uid]);
  if (orderRes.rowCount === 0) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  if (orderRes.rows[0].status !== 'DELIVERED') throw new HttpError(400, 'ORDER_NOT_DELIVERED', 'Only delivered orders can be rated.');

  for (const v of [taste, foodQuality, packaging, deliveryExperience]) {
    if (!Number.isInteger(v) || v < 1 || v > 5) throw new HttpError(400, 'INVALID_RATING', 'Ratings must be 1-5.');
  }
  const cleanComment = comment === undefined || comment === null ? null : String(comment).trim();
  if (cleanComment && cleanComment.length > 1000) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Comment must be 1000 characters or fewer.');
  }

  const res = await dbPool.query(
    `INSERT INTO ratings (order_id, user_id, taste, food_quality, packaging, delivery_experience, comment)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (order_id) DO UPDATE SET taste=$3, food_quality=$4, packaging=$5, delivery_experience=$6, comment=$7
     RETURNING *`,
    [orderId, auth.uid, taste, foodQuality, packaging, deliveryExperience, cleanComment || null]
  );
  const r = res.rows[0];
  return {
    id: r.id, orderId: r.order_id, taste: r.taste, foodQuality: r.food_quality,
    packaging: r.packaging, deliveryExperience: r.delivery_experience,
    comment: r.comment || '', createdAt: r.created_at,
  };
}

async function listReviews(dbPool, { foodItemId, limit = 50 } = {}) {
  const params = [];
  let where = '';
  if (foodItemId) { params.push(foodItemId); where = `WHERE r.food_item_id = $1`; }
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const res = await dbPool.query(
    `SELECT r.*, u.display_name FROM reviews r LEFT JOIN users u ON u.firebase_uid = r.user_id
     ${where} ORDER BY r.created_at DESC LIMIT $${params.length + 1}`,
    [...params, safeLimit]
  );
  return res.rows.map((r) => ({
    id: r.id, userId: r.user_id, userName: r.display_name,
    foodItemId: r.food_item_id, rating: r.rating, title: r.title || '',
    body: r.body || '', adminResponse: r.admin_response || '',
    respondedAt: r.responded_at || null, createdAt: r.created_at,
  }));
}

async function createReview(dbPool, auth, { foodItemId, rating, title, body } = {}) {
  if (!isValidFoodId(foodItemId)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'A valid foodItemId is required.');
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new HttpError(400, 'INVALID_RATING', 'Rating must be 1-5.');
  }
  const cleanTitle = title === undefined || title === null ? '' : String(title).trim();
  const cleanBody = body === undefined || body === null ? '' : String(body).trim();
  if (cleanTitle.length > 120) throw new HttpError(400, 'VALIDATION_ERROR', 'Title must be 120 characters or fewer.');
  if (cleanBody.length < 2 || cleanBody.length > 2000) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Review text must be 2-2000 characters.');
  }
  const food = await dbPool.query('SELECT id FROM food_items WHERE id = $1 AND is_active = TRUE', [foodItemId]);
  if (food.rowCount === 0) throw new HttpError(404, 'FOOD_NOT_FOUND', 'Dish not found.');
  const res = await dbPool.query(
    `INSERT INTO reviews (user_id, food_item_id, rating, title, body) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [auth.uid, foodItemId, rating, cleanTitle || null, cleanBody]
  );
  const r = res.rows[0];
  return {
    id: r.id, userId: r.user_id, foodItemId: r.food_item_id, rating: r.rating,
    title: r.title || '', body: r.body || '', createdAt: r.created_at,
  };
}

module.exports = { rateOrder, listReviews, createReview };
