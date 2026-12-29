const { apiFetch } = require('./apiClient');

async function listPayments() {
  const data = await apiFetch('/payments');
  return data.payments || [];
}

async function createPaymentOrder(subscriptionId) {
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
  listPayments,
  createPaymentOrder,
  verifyPayment,
};
