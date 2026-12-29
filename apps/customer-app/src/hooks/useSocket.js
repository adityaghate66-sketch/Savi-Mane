import { useEffect, useRef } from 'react';
import { useAuthStore } from '../store/useAuthStore';
import { isBackendEnabled } from '../config/apiConfig';
import {
  connectSocket,
  disconnectSocket,
  joinOrderRoom,
  leaveOrderRoom,
} from '../services/socketService';

// Shared connection count so multiple screens (Home + Order Detail) can use
// realtime updates without one screen's unmount closing the other's socket.
let consumers = 0;

/**
 * Manages a Socket.IO connection for real-time order status and tracking updates.
 * Callbacks are kept in refs so inline functions don't reconnect the socket.
 */
export function useSocket({ onOrderStatus, onTrackingUpdate } = {}) {
  const isAuthenticated = useAuthStore((state) => state.status === 'authenticated');
  const idToken = useAuthStore((state) => state.idToken);
  const statusCb = useRef(onOrderStatus);
  const trackingCb = useRef(onTrackingUpdate);
  statusCb.current = onOrderStatus;
  trackingCb.current = onTrackingUpdate;

  useEffect(() => {
    if (!isAuthenticated || !idToken || !isBackendEnabled()) return undefined;

    const socket = connectSocket(idToken);
    if (!socket) return undefined;
    consumers += 1;

    const handleStatus = (data) => {
      if (statusCb.current) statusCb.current(data);
    };
    const handleTracking = (data) => {
      if (trackingCb.current) trackingCb.current(data);
    };

    socket.on('order:status', handleStatus);
    socket.on('tracking:update', handleTracking);

    return () => {
      socket.off('order:status', handleStatus);
      socket.off('tracking:update', handleTracking);
      consumers = Math.max(0, consumers - 1);
      if (consumers === 0) disconnectSocket();
    };
  }, [isAuthenticated, idToken]);

  return { joinOrderRoom, leaveOrderRoom };
}
