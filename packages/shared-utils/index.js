const { getISODateKey, getDayOffset, getMealWindowLabel } = require('./dateCore');
const menuCore = require('./menuCore');

function formatCurrencyINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(dateInput, options) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return date.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(options || {}),
  });
}

module.exports = {
  formatCurrencyINR,
  formatDate,
  getISODateKey,
  getDayOffset,
  getMealWindowLabel,
  ...menuCore,
};
