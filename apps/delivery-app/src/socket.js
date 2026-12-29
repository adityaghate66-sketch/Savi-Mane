import { io } from 'socket.io-client';
import { SOCKET_URL } from './config';
import { getAuthToken } from './api';

/**
 * Connects to the backend Socket.IO server with a fresh Firebase ID token.
 * The function form of `auth` makes socket.io reconnect with a new token if
 * the old one expires after the original connection.
 */
export function createStaffSocket({ onOrderStatus, onTrackingUpdate } = {}) {
  const socket = io(SOCKET_URL, {
    auth: (cb) => {
      getAuthToken()
        .then((token) => cb({ token }))
        .catch(() => cb({ token: '' }));
    },
    transports: ['websocket', 'polling'],
  });
  if (onOrderStatus) socket.on('order:status', onOrderStatus);
  if (onTrackingUpdate) socket.on('tracking:update', onTrackingUpdate);
  return socket;
}
