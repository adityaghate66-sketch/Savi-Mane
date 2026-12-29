import { useEffect } from 'react';
import { useAuthStore } from '../store/useAuthStore';
import { useUserStore } from '../store/useUserStore';
import { isBackendEnabled } from '../config/apiConfig';
import {
  ensureAccountSynced,
  resetAccountSync,
} from '../services/accountSync';

/**
 * Runs once per authenticated Firebase user: bootstraps/merges the PostgreSQL
 * account and hydrates Zustand stores with server-authoritative profile,
 * addresses, favorites, preferences and support tickets.
 */
export function useAccountSync() {
  const status = useAuthStore((state) => state.status);
  const uid = useAuthStore((state) => state.user?.uid || null);
  const idToken = useAuthStore((state) => state.idToken);

  useEffect(() => {
    if (status !== 'authenticated' || !uid) {
      resetAccountSync();
      return;
    }
    if (!isBackendEnabled() || !idToken) return;
    ensureAccountSynced().catch(() => {
      // Error message is stored on useUserStore.cloudSyncError for the UI.
    });
  }, [status, uid, idToken]);

  const retryCloudSync = async () => {
    try {
      await ensureAccountSynced({ force: true });
      return true;
    } catch (e) {
      return false;
    }
  };

  const cloudSynced = useUserStore((state) => state.cloudSynced);
  const cloudSyncError = useUserStore((state) => state.cloudSyncError);

  return {
    backendEnabled: isBackendEnabled(),
    cloudSynced,
    cloudSyncError,
    retryCloudSync,
  };
}
