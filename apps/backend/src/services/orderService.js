const { HttpError } = require('../utils/httpError');
const { isValidUuid } = require('./validators');
const realtimeService = require('./realtimeService');

function mapOrderItem(i) {
  return {
    id: i.id,
    foodItemId: i.food_item_id,
    snapshot: i.food_snapshot || {},
    name: i.food_snapshot?.name || i.food_name || '',
    mealType: i.food_snapshot?.mealType || i.meal_type || null,
    imageKey: i.food_snapshot?.imageKey || null,
    imageUrl: i.food_snapshot?.imageUrl || null,
    quantity: i.quantity,
    unitPrice: Number(i.unit_price || 0),
  };
}

function mapOrder(row) {
  return {
    id: row.id,
    userId: row.user_id,
    subscriptionId: row.subscription_id,
    orderDate: row.order_date,
    mealType: row.meal_type,
    diet: row.diet,
    cuisine: row.cuisine,
    status: row.status,
    totalAmount: Number(row.total_amount),
    addressSnapshot: row.address_snapshot || {},
    readyAt: row.ready_at || null,
    deliveredAt: row.delivered_at || null,
    items: (row.items || []).filter(Boolean).map(mapOrderItem),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function listUserOrders(dbPool, auth, { date, limit = 100 } = {}) {
  const params = [auth.uid];
  let where = 'WHERE o.user_id = $1';
  if (date) {
    const { isISODate } = require('../utils/dates');
    if (!isISODate(date)) throw new HttpError(400, 'VALIDATION_ERROR', 'date must be YYYY-MM-DD.');
    params.push(date);
    where += ` AND o.order_date = $${params.length}`;
  }
  const res = await dbPool.query(
    `SELECT o.*, COALESCE(json_agg(oi.* ORDER BY oi.id) FILTER (WHERE oi.id IS NOT NULL), '[]'::json) AS items
     FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id
     ${where}
     GROUP BY o.id ORDER BY o.order_date DESC,
       CASE o.meal_type WHEN 'BREAKFAST' THEN 1 WHEN 'LUNCH' THEN 2 ELSE 3 END
     LIMIT $${params.length + 1}`,
    [...params, Math.min(Number(limit) || 100, 200)]
  );
  return res.rows.map(mapOrder);
}

async function getOrder(dbPool, auth, orderId) {
  if (!isValidUuid(orderId)) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  const res = await dbPool.query(
    `SELECT o.*, COALESCE(json_agg(oi.* ORDER BY oi.id) FILTER (WHERE oi.id IS NOT NULL), '[]'::json) AS items
     FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE o.id = $1 AND o.user_id = $2 GROUP BY o.id`,
    [orderId, auth.uid]
  );
  if (res.rowCount === 0) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  return mapOrder(res.rows[0]);
}

const ADMIN_ORDER_STATUSES = ['PREPARING', 'READY', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'FAILED'];

async function updateOrderStatus(dbPool, orderId, status) {
  if (!isValidUuid(orderId)) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  if (!ADMIN_ORDER_STATUSES.includes(status)) throw new HttpError(400, 'INVALID_STATUS', 'Invalid order status.');
  const orderRes = await dbPool.query('SELECT * FROM orders WHERE id = $1', [orderId]);
  if (orderRes.rowCount === 0) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  const current = orderRes.rows[0];
  if (current.status === 'DELIVERED' && status !== 'DELIVERED') {
    throw new HttpError(409, 'INVALID_TRANSITION', 'A delivered order cannot be moved back to another status.');
  }
  if (['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(status) && status !== current.status) {
    throw new HttpError(409, 'USE_DELIVERY_APP', 'Picked up, out-for-delivery and delivered statuses are updated by delivery staff.');
  }
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `UPDATE orders
       SET status = $1,
           ready_at = CASE WHEN $1 = 'READY' AND ready_at IS NULL THEN NOW() ELSE ready_at END,
           delivered_at = CASE WHEN $1 = 'DELIVERED' THEN NOW() ELSE delivered_at END,
           updated_at = NOW()
       WHERE id = $2 RETURNING *`,
      [status, orderId]
    );
    if (status === 'READY') {
      await client.query(
        `INSERT INTO delivery_tracking (order_id, status, note) VALUES ($1,'READY','Order prepared by the kitchen')`,
        [orderId]
      );
    }
    if (status === 'CANCELLED' || status === 'FAILED') {
      if (status === 'CANCELLED') {
        await client.query(
          `UPDATE delivery_assignments SET status = 'CANCELLED', updated_at = NOW()
           WHERE order_id = $1 AND status IN ('ASSIGNED','ACCEPTED')`,
          [orderId]
        );
      }
    }
    await client.query('COMMIT');
    const order = mapOrder({ ...res.rows[0], items: [] });
    realtimeService.emitToOrder(orderId, 'order:status', { orderId, status, updatedAt: res.rows[0].updated_at });
    realtimeService.emitToUser(res.rows[0].user_id, 'order:status', { orderId, status });
    return order;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function listOrdersAdmin(dbPool, { date, status, diet, cuisine, mealType, limit = 200 } = {}) {
  const conds = [];
  const params = [];
  if (date) {
    const { isISODate } = require('../utils/dates');
    if (!isISODate(date)) throw new HttpError(400, 'VALIDATION_ERROR', 'date filter must be YYYY-MM-DD.');
    params.push(date); conds.push(`o.order_date = $${params.length}`);
  }
  if (status) { params.push(status); conds.push(`o.status = $${params.length}`); }
  if (diet) { params.push(diet); conds.push(`o.diet = $${params.length}`); }
  if (cuisine) { params.push(cuisine); conds.push(`o.cuisine = $${params.length}`); }
  if (mealType) { params.push(mealType); conds.push(`o.meal_type = $${params.length}`); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  params.push(Math.min(Number(limit) || 200, 500));
  const res = await dbPool.query(
    `SELECT o.*, u.display_name AS user_name, u.phone_e164 AS user_phone,
            da.id AS assignment_id, da.status AS assignment_status, da.delivery_staff_id,
            ds.name AS staff_name,
            (SELECT string_agg(COALESCE(oi.food_snapshot->>'name', 'Dish'), ', ' ORDER BY oi.id)
             FROM order_items oi WHERE oi.order_id = o.id) AS items_summary
     FROM orders o
     LEFT JOIN users u ON u.firebase_uid = o.user_id
     LEFT JOIN delivery_assignments da ON da.order_id = o.id
     LEFT JOIN delivery_staff ds ON ds.id = da.delivery_staff_id
     ${where} ORDER BY o.order_date DESC,
       CASE o.meal_type WHEN 'BREAKFAST' THEN 1 WHEN 'LUNCH' THEN 2 ELSE 3 END, o.created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return res.rows.map((r) => ({
    ...mapOrder(r),
    userName: r.user_name || '',
    userPhone: r.user_phone || '',
    itemsSummary: r.items_summary || '',
    assignmentId: r.assignment_id || null,
    assignmentStatus: r.assignment_status || null,
    deliveryStaffId: r.delivery_staff_id || null,
    staffName: r.staff_name || null,
  }));
}

async function appendTracking(dbPool, orderId, { status, latitude, longitude, note }) {
  if (!isValidUuid(orderId)) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  const res = await dbPool.query(
    `INSERT INTO delivery_tracking (order_id, status, latitude, longitude, note) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [orderId, status, latitude || null, longitude || null, note || null]
  );
  const row = res.rows[0];
  realtimeService.emitToOrder(orderId, 'tracking:update', {
    orderId, status: row.status, latitude: row.latitude, longitude: row.longitude,
    note: row.note, createdAt: row.created_at,
  });
  return row;
}

async function getTracking(dbPool, orderId) {
  if (!isValidUuid(orderId)) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  const res = await dbPool.query(
    'SELECT * FROM delivery_tracking WHERE order_id = $1 ORDER BY created_at ASC, id ASC',
    [orderId]
  );
  return res.rows.map((r) => ({
    id: r.id, status: r.status, latitude: r.latitude, longitude: r.longitude,
    note: r.note, createdAt: r.created_at,
  }));
}

module.exports = {
  mapOrder,
  listUserOrders,
  getOrder,
  updateOrderStatus,
  listOrdersAdmin,
  appendTracking,
  getTracking,
};
