import { create } from 'zustand';
import { apiFetch } from './api';
import {
  formatFirebaseError,
  signInDelivery,
  signOutDelivery,
  subscribeDeliveryAuth,
} from './firebase';

let listenerStarted = false;
let authSequence = 0;

export const useAuthStore = create((set, get) => ({
  status: 'loading', // loading | signed_out | signed_in
  user: null,
  staff: null,
  error: '',
  signingIn: false,

  startAuthListener: () => {
    if (listenerStarted) return;
    listenerStarted = true;
    subscribeDeliveryAuth((user) => {
      resolveSession(user, set, get);
    });
  },

  login: async (email, password) => {
    set({ signingIn: true, error: '' });
    try {
      const user = await signInDelivery(email, password);
      await resolveSession(user, set, get, { signOutOnFailure: true });
      const state = get();
      if (state.status !== 'signed_in') {
        throw new Error(state.error || 'Could not verify delivery staff access.');
      }
      return true;
    } catch (err) {
      // Firebase Auth errors have codes; network/API errors already carry readable messages.
      const message = err?.code ? formatFirebaseError(err) : err?.message || 'Sign-in failed.';
      set({ error: message });
      throw new Error(message);
    } finally {
      set({ signingIn: false });
    }
  },

  logout: async () => {
    try {
      await signOutDelivery();
    } finally {
      authSequence += 1;
      set({ status: 'signed_out', user: null, staff: null, error: '', signingIn: false });
    }
  },

  refreshStaff: async () => {
    const user = get().user;
    if (!user) return false;
    return resolveSession(user, set, get);
  },
}));

async function resolveSession(user, set, get, { signOutOnFailure = true } = {}) {
  if (listenerStarted === false) {
    // Allow resolveSession to be called directly from login before listener starts.
  }
  const seq = ++authSequence;
  if (!user) {
    set({ status: 'signed_out', user: null, staff: null });
    return false;
  }
  set({ status: 'loading', user });
  try {
    const token = await user.getIdToken();
    const data = await apiFetch('/delivery/me', { token });
    if (seq !== authSequence) return false;
    set({ status: 'signed_in', staff: data.staff, error: '' });
    return true;
  } catch (err) {
    if (seq !== authSequence) return false;
    const denied = err.status === 403 || err.status === 401;
    const message = denied
      ? 'This account is not an active delivery partner. Ask an admin to activate your delivery staff account.'
      : err.message || 'Could not verify delivery staff access.';
    if (signOutOnFailure) {
      await signOutDelivery().catch(() => {});
    }
    set({ status: 'signed_out', user: null, staff: null, error: message });
    return false;
  }
}
