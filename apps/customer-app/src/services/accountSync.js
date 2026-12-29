import { useAuthStore } from '../store/useAuthStore';
import { useUserStore } from '../store/useUserStore';
import { usePreferenceStore } from '../store/usePreferenceStore';
import { isBackendEnabled } from '../config/apiConfig';
import * as accountService from './accountService';

let inFlight = null;
let syncedUid = null;

/**
 * Ensures the authenticated Firebase user has a PostgreSQL account row and
 * merges first-login guest state. Safe to call repeatedly; concurrent calls
 * share the same promise. When the backend env URL is absent this is a no-op
 * and the app stays in honest local/guest mode.
 */
export function ensureAccountSynced({ force = false } = {}) {
  if (!isBackendEnabled()) {
    return Promise.resolve(null);
  }
  const auth = useAuthStore.getState();
  if (auth.status !== 'authenticated' || !auth.user?.uid) {
    return Promise.resolve(null);
  }
  const uid = auth.user.uid;
  if (!force && syncedUid === uid) return Promise.resolve(null);
  if (inFlight && inFlight.uid === uid) return inFlight.promise;

  const userStore = useUserStore.getState();
  const prefStore = usePreferenceStore.getState();
  const profileName =
    userStore.profile?.name && userStore.profile.name !== 'Guest User'
      ? userStore.profile.name
      : '';

  const promise = accountService
    .bootstrapAccount({
      localFavorites: userStore.favorites,
      localFoodPreference: prefStore.foodPreference,
      localCuisine: prefStore.cuisine,
      displayName: profileName,
    })
    .then((snapshot) => {
      if (useAuthStore.getState().user?.uid !== uid) return snapshot;
      useUserStore.getState().applyServerSnapshot(snapshot);
      const serverPref = snapshot.user?.foodPreference;
      const serverCuisine = snapshot.user?.cuisine;
      const prefState = usePreferenceStore.getState();
      if (serverPref && serverPref !== prefState.foodPreference) {
        prefState.setFoodPreference(serverPref);
      }
      if (serverCuisine && serverCuisine !== prefState.cuisine) {
        prefState.setCuisine(serverCuisine);
      }
      syncedUid = uid;
      return snapshot;
    })
    .catch((err) => {
      if (useAuthStore.getState().user?.uid === uid) {
        useUserStore
          .getState()
          .setCloudSyncError(
            err?.message ||
              'Could not sync your account with the server. Please retry.'
          );
      }
      throw err;
    })
    .finally(() => {
      if (inFlight && inFlight.promise === promise) inFlight = null;
    });

  inFlight = { uid, promise };
  return promise;
}

export function resetAccountSync() {
  syncedUid = null;
  inFlight = null;
}

export function isAccountSynced() {
  const auth = useAuthStore.getState();
  return Boolean(
    auth.user?.uid && syncedUid === auth.user.uid && useUserStore.getState().cloudSynced
  );
}

/**
 * Pushes the user's active dietary preference to the backend so subscription
 * validation on the server always matches what they selected in the app.
 */
export async function syncPreferencesToServer() {
  if (!isBackendEnabled()) return null;
  const auth = useAuthStore.getState();
  if (auth.status !== 'authenticated' || !auth.user?.uid) return null;
  const pref = usePreferenceStore.getState();
  const uid = auth.user.uid;
  try {
    await ensureAccountSynced();
    if (useAuthStore.getState().user?.uid !== uid) return null;
    const updated = await accountService.updateProfile({
      foodPreference: pref.foodPreference,
      cuisine: pref.cuisine,
    });
    const userStore = useUserStore.getState();
    if (useAuthStore.getState().user?.uid === uid) {
      userStore.applyServerSnapshot({
        user: {
          ...updated,
          selectedAddressId: userStore.selectedAddressId,
        },
        addresses: userStore.addresses,
        favorites: userStore.favorites,
        supportTickets: userStore.supportTickets,
      });
    }
    return updated;
  } catch (err) {
    if (useAuthStore.getState().user?.uid === uid) {
      useUserStore
        .getState()
        .setCloudSyncError(
          err?.message || 'Could not sync your food preference with the server.'
        );
    }
    return null;
  }
}
