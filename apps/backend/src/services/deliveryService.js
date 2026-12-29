const { HttpError } = require('../utils/httpError');
const { isValidUuid } = require('./validators');
const realtimeService = require('./realtimeService');
const notificationService = require('./notificationService');

const ACTIVE_STATUSES = ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY'];
const HISTORY_STATUSES = ['DELIVERED', 'FAILED', 'CANCELLED'];
const TRANSITIONS = {
  ASSIGNED: ['ACCEPTED'],
  ACCEPTED: ['PICKED_UP', 'FAILED'],
  PICKED_UP: ['OUT_FOR_DELIVERY', 'FAILED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED'],
};
const MEAL_PRIORITY = { BREAKFAST: 1, LUNCH: 2, DINNER: 3 };
const PRIORITY_LABEL = { 1: 'High', 2: 'Medium', 3: 'Normal' };
const STATUS_MESSAGES = {
  ACCEPTED: ['Delivery partner accepted your order', 'Your delivery partner has accepted the order and will pick it up shortly.'],
  PICKED_UP: ['Your meal has been picked up', 'Your order has been picked up from the kitchen.'],
  OUT_FOR_DELIVERY: ['Your meal is out for delivery', 'Your delivery partner is on the way. Track live updates in the app.'],
  DELIVERED: ['Meal delivered', 'Enjoy your meal! You can now rate your food and delivery experience.'],
  FAILED: ['Delivery could not be completed', 'We could not complete this delivery. Our support team will contact you.'],
};

async function getStaffForAuth(dbPool, auth) {
  const res = await dbPool.query(
    'SELECT id, firebase_uid, name, phone_e164, email, vehicle_type, is_active FROM delivery_staff WHERE firebase_uid = $1 AND is_active = TRUE',
    [auth.uid]
  );
  if (res.rowCount === 0) throw new HttpError(403, 'FORBIDDEN', 'Active delivery staff access required.');
  return res.rows[0];
}

function mapAssignment(row) {
  const priority = MEAL_PRIORITY[row.meal_type] || 3;
  return {
    id: row.id,
    orderId: row.order_id,
    staffId: row.delivery_staff_id,
    staffName: row.staff_name || null,
    status: row.status,
    assignedAt: row.assigned_at,
    acceptedAt: row.accepted_at || null,
    pickedUpAt: row.picked_up_at || null,
    outForDeliveryAt: row.out_for_delivery_at || null,
    deliveredAt: row.delivered_at || null,
    failedAt: row.failed_at || null,
    orderDate: row.order_date,
    mealType: row.meal_type,
    orderStatus: row.order_status,
    diet: row.diet,
    cuisine: row.cuisine,
    priority,
    priorityLabel: PRIORITY_LABEL[priority],
    address: row.address_snapshot || {},
    userId: row.user_id,
    userName: row.user_name || 'SaviMane customer',
    userPhone: row.user_phone || '',
    items: row.items || [],
    createdAt: row.created_at,
  };
}

const ASSIGNMENT_SELECT = `
  SELECT da.*, o.order_date, o.meal_type, o.status AS order_status, o.diet, o.cuisine,
         o.user_id, o.address_snapshot, o.created_at,
         u.display_name AS user_name, u.phone_e164 AS user_phone,
         ds.name AS staff_name,
         COALESCE((
           SELECT json_agg(json_build_object(
             'foodItemId', oi.food_item_id,
             'name', oi.food_snapshot->>'name',
             'description', oi.food_snapshot->>'description',
             'imageKey', oi.food_snapshot->>'imageKey',
             'imageUrl', oi.food_snapshot->>'imageUrl',
             'mealType', oi.food_snapshot->>'mealType',
             'calories', (oi.food_snapshot->'nutrition'->>'calories')::numeric,
             'quantity', oi.quantity
           ) ORDER BY oi.id)
           FROM order_items oi WHERE oi.order_id = o.id
         ), '[]'::json) AS items
  FROM delivery_assignments da
  JOIN orders o ON o.id = da.order_id
  LEFT JOIN users u ON u.firebase_uid = o.user_id
  LEFT JOIN delivery_staff ds ON ds.id = da.delivery_staff_id
`;

async function listAssignments(dbPool, { staffId, status, date, activeOnly = false, historyOnly = false, limit = 100 } = {}) {
  const conds = [];
  const params = [];
  if (staffId) { params.push(staffId); conds.push(`da.delivery_staff_id = $${params.length}`); }
  if (status) {
    if (![...ACTIVE_STATUSES, ...HISTORY_STATUSES].includes(status)) {
      throw new HttpError(400, 'INVALID_STATUS', 'Invalid delivery status filter.');
    }
    params.push(status); conds.push(`da.status = $${params.length}`);
  }
  if (activeOnly) conds.push(`da.status IN ('ASSIGNED','ACCEPTED','PICKED_UP','OUT_FOR_DELIVERY')`);
  if (historyOnly) conds.push(`da.status IN ('DELIVERED','FAILED','CANCELLED')`);
  if (date) { params.push(date); conds.push(`o.order_date = $${params.length}`); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  params.push(Math.min(Number(limit) || 100, 200));
  const res = await dbPool.query(
    `${ASSIGNMENT_SELECT} ${where}
     ORDER BY CASE WHEN da.status IN ('DELIVERED','FAILED','CANCELLED') THEN 1 ELSE 0 END,
              o.order_date ASC, CASE o.meal_type WHEN 'BREAKFAST' THEN 1 WHEN 'LUNCH' THEN 2 ELSE 3 END, da.assigned_at ASC
     LIMIT $${params.length}`,
    params
  );
  return res.rows.map(mapAssignment);
}

async function getAssignment(dbPool, id, { staffId } = {}) {
  if (!isValidUuid(id)) throw new HttpError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found.');
  const params = [id];
  let extra = '';
  if (staffId) { params.push(staffId); extra = ' AND da.delivery_staff_id = $2'; }
  const res = await dbPool.query(`${ASSIGNMENT_SELECT} WHERE da.id = $1${extra}`, params);
  if (res.rowCount === 0) throw new HttpError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found.');
  return mapAssignment(res.rows[0]);
}

/**
 * Admin dispatch: assigns (or re-assigns) a delivery partner. Only assignments
 * that have not been picked up yet can be reassigned.
 */
async function assignDelivery(dbPool, { orderId, deliveryStaffId } = {}) {
  if (!isValidUuid(orderId)) throw new HttpError(400, 'INVALID_ORDER', 'A valid orderId is required.');
  if (!isValidUuid(deliveryStaffId)) throw new HttpError(400, 'INVALID_STAFF', 'A valid deliveryStaffId is required.');

  const client = await dbPool.connect();
  let assignmentId;
  let staff;
  let userId;
  try {
    await client.query('BEGIN');
    const orderRes = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (orderRes.rowCount === 0) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    const order = orderRes.rows[0];
    if (['DELIVERED', 'CANCELLED', 'FAILED'].includes(order.status)) {
      throw new HttpError(409, 'ORDER_NOT_ASSIGNABLE', `Order is ${order.status.toLowerCase()} and cannot be assigned.`);
    }
    const staffRes = await client.query('SELECT * FROM delivery_staff WHERE id = $1 AND is_active = TRUE', [deliveryStaffId]);
    if (staffRes.rowCount === 0) throw new HttpError(404, 'STAFF_NOT_FOUND', 'Active delivery staff not found.');
    staff = staffRes.rows[0];

    const existing = await client.query('SELECT * FROM delivery_assignments WHERE order_id = $1 FOR UPDATE', [orderId]);
    if (existing.rowCount > 0) {
      const prev = existing.rows[0];
      if (['PICKED_UP', 'OUT_FOR_DELIVERY'].includes(prev.status)) {
        throw new HttpError(409, 'ASSIGNMENT_IN_PROGRESS', 'This order has already been picked up and cannot be reassigned.');
      }
      if (prev.status === 'DELIVERED') throw new HttpError(409, 'ORDER_NOT_ASSIGNABLE', 'Delivered orders cannot be reassigned.');
      const upd = await client.query(
        `UPDATE delivery_assignments
         SET delivery_staff_id = $1, status = 'ASSIGNED', assigned_at = NOW(), accepted_at = NULL,
             picked_up_at = NULL, out_for_delivery_at = NULL, delivered_at = NULL, failed_at = NULL, updated_at = NOW()
         WHERE id = $2 RETURNING id`,
        [deliveryStaffId, prev.id]
      );
      assignmentId = upd.rows[0].id;
    } else {
      const ins = await client.query(
        `INSERT INTO delivery_assignments (order_id, delivery_staff_id) VALUES ($1,$2) RETURNING id`,
        [orderId, deliveryStaffId]
      );
      assignmentId = ins.rows[0].id;
    }
    await client.query("UPDATE orders SET status = 'ASSIGNED', updated_at = NOW() WHERE id = $1", [orderId]);
    await client.query(
      `INSERT INTO delivery_tracking (order_id, status, note) VALUES ($1,'ASSIGNED','Delivery partner assigned')`,
      [orderId]
    );
    userId = order.user_id;
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  realtimeService.emitToOrder(orderId, 'order:status', { orderId, status: 'ASSIGNED', updatedAt: new Date().toISOString() });
  realtimeService.emitToUser(userId, 'order:status', { orderId, status: 'ASSIGNED' });
  if (staff.firebase_uid) {
    realtimeService.emitToUser(staff.firebase_uid, 'assignment:new', { assignmentId, orderId });
  }
  await notificationService
    .notifyUser(dbPool, {
      userId,
      title: 'Delivery partner assigned',
      body: 'A delivery partner has been assigned to your order.',
      type: 'delivery',
      data: { orderId },
    })
    .catch(() => {});

  return getAssignment(dbPool, assignmentId);
}

/**
 * Delivery status transition with strict state machine + ownership check.
 * Every transition writes a tracking event and notifies the customer.
 */
async function updateAssignmentStatus(dbPool, assignmentId, auth, { status, note, latitude, longitude } = {}, { staffId } = {}) {
  if (!isValidUuid(assignmentId)) throw new HttpError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found.');
  if (typeof status !== 'string' || !Object.values(TRANSITIONS).flat().includes(status)) {
    throw new HttpError(400, 'INVALID_STATUS', 'Invalid delivery status.');
  }
  let lat = null;
  let lng = null;
  if (latitude !== undefined && latitude !== null) {
    lat = Number(latitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new HttpError(400, 'VALIDATION_ERROR', 'latitude must be between -90 and 90.');
  }
  if (longitude !== undefined && longitude !== null) {
    lng = Number(longitude);
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw new HttpError(400, 'VALIDATION_ERROR', 'longitude must be between -180 and 180.');
  }
  if ((lat === null) !== (lng === null)) throw new HttpError(400, 'VALIDATION_ERROR', 'latitude and longitude must be provided together.');
  const cleanNote = note === undefined || note === null ? null : String(note).trim().slice(0, 300) || null;

  const timestampColumn = {
    ACCEPTED: 'accepted_at',
    PICKED_UP: 'picked_up_at',
    OUT_FOR_DELIVERY: 'out_for_delivery_at',
    DELIVERED: 'delivered_at',
    FAILED: 'failed_at',
  }[status];

  const client = await dbPool.connect();
  let assignment;
  let order;
  let previousStatus;
  let transitionedAt;
  try {
    await client.query('BEGIN');
    const params = [assignmentId];
    let scope = '';
    if (staffId) { params.push(staffId); scope = ' AND delivery_staff_id = $2'; }
    const found = await client.query(`SELECT * FROM delivery_assignments WHERE id = $1${scope} FOR UPDATE`, params);
    if (found.rowCount === 0) throw new HttpError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found.');
    const current = found.rows[0];
    previousStatus = current.status;
    const allowed = TRANSITIONS[current.status] || [];
    if (!allowed.includes(status)) {
      throw new HttpError(409, 'INVALID_TRANSITION', `Cannot change delivery from ${current.status} to ${status}.`);
    }
    const upd = await client.query(
      `UPDATE delivery_assignments
       SET status = $1, ${timestampColumn} = NOW(), updated_at = NOW()
       WHERE id = $2 RETURNING *`,
      [status, assignmentId]
    );
    assignment = upd.rows[0];
    transitionedAt = assignment[timestampColumn];
    const orderRes = await client.query(
      `UPDATE orders
       SET status = $1,
           delivered_at = CASE WHEN $1 = 'DELIVERED' THEN NOW() ELSE delivered_at END,
           updated_at = NOW()
       WHERE id = $2 RETURNING *`,
      [status, assignment.order_id]
    );
    order = orderRes.rows[0];
    const trackNote = cleanNote || STATUS_MESSAGES[status]?.[0] || status;
    await client.query(
      `INSERT INTO delivery_tracking (order_id, status, latitude, longitude, note) VALUES ($1,$2,$3,$4,$5)`,
      [assignment.order_id, status, lat, lng, trackNote]
    );
    if (status === 'DELIVERED' && order.subscription_id) {
      await client.query(
        'UPDATE subscriptions SET meals_delivered = meals_delivered + 1, updated_at = NOW() WHERE id = $1',
        [order.subscription_id]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const payload = { orderId: assignment.order_id, status, updatedAt: new Date().toISOString(), note: cleanNote };
  realtimeService.emitToOrder(assignment.order_id, 'order:status', payload);
  realtimeService.emitToUser(order.user_id, 'order:status', payload);
  if (staffId) {
    realtimeService.emitToOrder(assignment.order_id, 'tracking:update', {
      orderId: assignment.order_id, status, latitude: lat, longitude: lng, note: cleanNote, createdAt: new Date().toISOString(),
    });
  }
  const message = STATUS_MESSAGES[status];
  if (message && previousStatus !== status) {
    const stamp = transitionedAt ? new Date(transitionedAt).getTime() : Date.now();
    await notificationService
      .notifyUser(dbPool, {
        userId: order.user_id,
        title: message[0],
        body: message[1],
        type: 'delivery',
        referenceKey: `delivery-status:${assignment.id}:${status}:${stamp}`,
        data: { orderId: assignment.order_id, status },
      })
      .catch(() => {});
  }

  return getAssignment(dbPool, assignmentId, staffId ? { staffId } : {});
}

/** Stores a live GPS ping for an assignment owned by the calling staff member. */
async function appendLocation(dbPool, assignmentId, auth, { latitude, longitude, note } = {}, { staffId } = {}) {
  if (!isValidUuid(assignmentId)) throw new HttpError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found.');
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new HttpError(400, 'VALIDATION_ERROR', 'latitude must be between -90 and 90.');
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw new HttpError(400, 'VALIDATION_ERROR', 'longitude must be between -180 and 180.');
  const params = [assignmentId];
  let scope = '';
  if (staffId) { params.push(staffId); scope = ' AND delivery_staff_id = $2'; }
  const found = await dbPool.query(
    `SELECT da.order_id, da.status, o.user_id FROM delivery_assignments da JOIN orders o ON o.id = da.order_id
     WHERE da.id = $1${scope}`,
    params
  );
  if (found.rowCount === 0) throw new HttpError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found.');
  if (!ACTIVE_STATUSES.includes(found.rows[0].status)) {
    throw new HttpError(409, 'ASSIGNMENT_NOT_ACTIVE', 'Location can only be shared for an active delivery.');
  }
  const cleanNote = note ? String(note).trim().slice(0, 200) : null;
  const res = await dbPool.query(
    `INSERT INTO delivery_tracking (order_id, status, latitude, longitude, note) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [found.rows[0].order_id, found.rows[0].status, lat, lng, cleanNote]
  );
  realtimeService.emitToOrder(found.rows[0].order_id, 'tracking:update', {
    orderId: found.rows[0].order_id, status: res.rows[0].status, latitude: lat, longitude: lng,
    note: cleanNote, createdAt: res.rows[0].created_at,
  });
  return { success: true, trackingId: res.rows[0].id };
}

module.exports = {
  ACTIVE_STATUSES,
  HISTORY_STATUSES,
  TRANSITIONS,
  getStaffForAuth,
  mapAssignment,
  listAssignments,
  getAssignment,
  assignDelivery,
  updateAssignmentStatus,
  appendLocation,
};
