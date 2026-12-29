import { isBackendEnabled, resolveRealtimeBaseUrl } from '../config/apiConfig';

let socket = null;
const joinedRooms = new Set();

function getFreshToken(fallbackToken) {
  try {
    const { useAuthStore } = require('../store/useAuthStore');
    const token = useAuthStore.getState().idToken;
    if (token) return token;
  } catch (e) {
    // Store not available (tests) — fall back to the supplied token.
  }
  return fallbackToken || '';
}

export function getSocket() {
  return socket;
}

export function connectSocket(token) {
  if (!isBackendEnabled()) return null;
  if (socket) return socket;
  try {
    const { io } = require('socket.io-client');
    socket = io(resolveRealtimeBaseUrl(), {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      auth: (cb) => cb({ token: getFreshToken(token) }),
    });
    socket.on('connect', () => {
      joinedRooms.forEach((roomId) => socket.emit('join:order', roomId));
    });
    return socket;
  } catch (e) {
    return null;
  }
}

export function disconnectSocket() {
  if (socket) {
    try {
      socket.disconnect();
    } catch (e) {
      // ignore disconnect errors
    }
    socket = null;
  }
  joinedRooms.clear();
}

export function joinOrderRoom(orderId) {
  if (!orderId) return;
  joinedRooms.add(orderId);
  if (socket && socket.connected) {
    socket.emit('join:order', orderId);
  }
}

export function leaveOrderRoom(orderId) {
  if (!orderId) return;
  joinedRooms.delete(orderId);
  if (socket && socket.connected) socket.emit('leave:order', orderId);
}

export function resetSocketRoom() {
  joinedRooms.clear();
}
