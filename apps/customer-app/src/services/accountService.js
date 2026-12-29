const { apiFetch } = require('./apiClient');

async function getAccount() {
  return apiFetch('/me');
}

async function bootstrapAccount({
  localFavorites = [],
  localFoodPreference = null,
  localCuisine = null,
  displayName = '',
} = {}) {
  return apiFetch('/me/bootstrap', {
    method: 'POST',
    body: JSON.stringify({
      localFavorites,
      localFoodPreference,
      localCuisine,
      displayName,
    }),
  });
}

async function updateProfile(patch) {
  const data = await apiFetch('/me', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.user;
}

async function listAddresses() {
  const data = await apiFetch('/me/addresses');
  return data.addresses || [];
}

async function createAddress(input) {
  return apiFetch('/me/addresses', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

async function updateAddress(addressId, patch) {
  return apiFetch(`/me/addresses/${encodeURIComponent(addressId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

async function deleteAddress(addressId) {
  return apiFetch(`/me/addresses/${encodeURIComponent(addressId)}`, {
    method: 'DELETE',
  });
}

async function selectAddress(addressId) {
  return apiFetch(
    `/me/addresses/${encodeURIComponent(addressId)}/select`,
    { method: 'POST' }
  );
}

async function addFavorite(foodId) {
  const data = await apiFetch(
    `/me/favorites/${encodeURIComponent(foodId)}`,
    { method: 'PUT' }
  );
  return data.foodIds || [];
}

async function removeFavorite(foodId) {
  const data = await apiFetch(
    `/me/favorites/${encodeURIComponent(foodId)}`,
    { method: 'DELETE' }
  );
  return data.foodIds || [];
}

async function mergeFavorites(foodIds = []) {
  const data = await apiFetch('/me/favorites/merge', {
    method: 'POST',
    body: JSON.stringify({ foodIds }),
  });
  return data.foodIds || [];
}

async function listSupportTickets() {
  const data = await apiFetch('/me/support-tickets');
  return data.tickets || [];
}

async function createSupportTicket({ category, message }) {
  const data = await apiFetch('/me/support-tickets', {
    method: 'POST',
    body: JSON.stringify({ category, message }),
  });
  return data.ticket;
}

async function registerFcmToken(token) {
  return apiFetch('/me/fcm-token', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}

async function unregisterFcmToken() {
  return apiFetch('/me/fcm-token', { method: 'DELETE' });
}

module.exports = {
  getAccount,
  bootstrapAccount,
  updateProfile,
  listAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
  selectAddress,
  addFavorite,
  removeFavorite,
  mergeFavorites,
  listSupportTickets,
  createSupportTicket,
  registerFcmToken,
  unregisterFcmToken,
};
