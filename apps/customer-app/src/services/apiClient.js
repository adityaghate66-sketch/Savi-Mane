async function getAuthToken() {
  try {
    const { useAuthStore } = require('../store/useAuthStore');
    const state = useAuthStore.getState();
    if (state && state.idToken) return state.idToken;
  } catch (e) {
    // ignore
  }
  try {
    const authService = require('./auth/authService');
    if (typeof authService.getFreshIdToken === 'function') {
      return await authService.getFreshIdToken();
    }
  } catch (e) {
    // ignore
  }
  return null;
}

async function apiFetch(path, options = {}) {
  const token = await getAuthToken();
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const { API_BASE_URL } = require('../config/apiConfig');
  const url = `${API_BASE_URL}${path.startsWith('/') ? path : '/' + path}`;

  let res;
  try {
    res = await fetch(url, { ...options, headers });
  } catch (e) {
    const err = new Error(
      'Could not reach the SaviMane server. Check your connection and try again.'
    );
    err.code = 'NETWORK_ERROR';
    throw err;
  }

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (e) {
    json = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(
      (json && json.error && json.error.message) ||
        `Request failed (${res.status})`
    );
    err.status = res.status;
    err.code = (json && json.error && json.error.code) || 'REQUEST_FAILED';
    err.details = json && json.error ? json.error.details : undefined;
    err.body = json;
    throw err;
  }
  return json;
}

module.exports = { getAuthToken, apiFetch };
