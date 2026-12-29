const { apiFetch } = require('./apiClient');

async function listOrders(date) {
  const params = date ? `?date=${encodeURIComponent(date)}` : '';
  const data = await apiFetch(`/orders${params}`);
  return data.orders || [];
}

async function getOrder(orderId) {
  const data = await apiFetch(`/orders/${encodeURIComponent(orderId)}`);
  return data.order;
}

async function getOrderTracking(orderId) {
  const data = await apiFetch(
    `/orders/${encodeURIComponent(orderId)}/tracking`
  );
  return data.tracking || [];
}

async function rateOrder(orderId, payload) {
  const data = await apiFetch(
    `/orders/${encodeURIComponent(orderId)}/rate`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return data.rating;
}

module.exports = {
  listOrders,
  getOrder,
  getOrderTracking,
  rateOrder,
};
