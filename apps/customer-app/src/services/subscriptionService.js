const { apiFetch } = require('./apiClient');

async function createSubscription({ planId, startDate, addressId }) {
  const body = { planId, startDate };
  if (addressId) body.addressId = addressId;
  const data = await apiFetch('/subscriptions', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return data.subscription;
}

async function listSubscriptions() {
  const data = await apiFetch('/subscriptions');
  return data.subscriptions || [];
}

async function getSubscription(id) {
  const data = await apiFetch(`/subscriptions/${encodeURIComponent(id)}`);
  return data.subscription;
}

async function cancelSubscription(id) {
  const data = await apiFetch(
    `/subscriptions/${encodeURIComponent(id)}/cancel`,
    { method: 'POST' }
  );
  return data.subscription;
}

async function renewSubscription(id) {
  const data = await apiFetch(
    `/subscriptions/${encodeURIComponent(id)}/renew`,
    { method: 'POST' }
  );
  return data.subscription;
}

async function createPaymentOrder({ subscriptionId }) {
  return apiFetch('/payments/create-order', {
    method: 'POST',
    body: JSON.stringify({ subscriptionId }),
  });
}

async function verifyPayment({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) {
  return apiFetch('/payments/verify', {
    method: 'POST',
    body: JSON.stringify({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    }),
  });
}

module.exports = {
  createSubscription,
  listSubscriptions,
  getSubscription,
  cancelSubscription,
  renewSubscription,
  createPaymentOrder,
  verifyPayment,
};
