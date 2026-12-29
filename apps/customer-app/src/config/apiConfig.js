function resolveApiBaseUrl() {
  const fromEnv =
    (typeof process !== 'undefined' &&
      process.env &&
      process.env.EXPO_PUBLIC_API_BASE_URL) ||
    '';
  if (fromEnv) return String(fromEnv).replace(/\/+$/, '');
  return 'http://127.0.0.1:4000/api';
}

const API_BASE_URL = resolveApiBaseUrl();

/**
 * The customer UI keeps working in honest offline/sample mode until an API base
 * URL is configured in apps/customer-app/.env. When it IS configured, account,
 * subscription, order, payment and support flows call the real backend.
 */
function isBackendEnabled() {
  return Boolean(
    typeof process !== 'undefined' &&
      process.env &&
      process.env.EXPO_PUBLIC_API_BASE_URL
  );
}

// Older modules used this name for the public catalog toggle; keep the alias.
const isBackendCatalogEnabled = isBackendEnabled;

function resolveRealtimeBaseUrl() {
  const explicit =
    (typeof process !== 'undefined' &&
      process.env &&
      process.env.EXPO_PUBLIC_SOCKET_URL) ||
    '';
  if (explicit) return String(explicit).replace(/\/+$/, '');
  try {
    const parsed = new URL(API_BASE_URL);
    return parsed.origin;
  } catch (e) {
    return 'http://127.0.0.1:4000';
  }
}

module.exports = {
  API_BASE_URL,
  isBackendEnabled,
  isBackendCatalogEnabled,
  resolveRealtimeBaseUrl,
};
