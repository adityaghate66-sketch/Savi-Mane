import { registerFcmToken as apiRegisterFcmToken } from '../services/accountService';
import { apiFetch } from '../services/apiClient';

/**
 * Registers a real device FCM token on the server (`POST /api/me/fcm-token`).
 * Only call this after obtaining a token from Firebase Messaging in a native
 * build; this app never invents or manually pastes a token.
 */
export async function registerFcmToken(token) {
  if (!token) throw new Error('FCM token is required.');
  return apiRegisterFcmToken(token);
}

export async function unregisterFcmToken() {
  return apiFetch('/me/fcm-token', { method: 'DELETE' });
}

/**
 * Push delivery requires a native Firebase Messaging build and server-side
 * service-account credentials. Until those exist the app reports that honestly
 * while in-app notifications are still persisted and synced via PostgreSQL.
 */
export function useFcmToken() {
  return {
    isSupported: false,
    token: null,
    status: 'unavailable',
    message:
      'Push delivery is not enabled in this build. In-app notifications are still available.',
  };
}
