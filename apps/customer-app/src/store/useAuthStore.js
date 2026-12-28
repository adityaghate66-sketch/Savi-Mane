import { create } from 'zustand';
import * as authService from '../services/auth/authService';
import { OTP_CONFIG } from '@savimane/constants';
import { formatPhoneForDisplay } from '@savimane/validation';
import { maskPhoneNumber } from '../utils/authHelpers';
import { useUserStore } from './useUserStore';

// Module-level singleton guard so React StrictMode or multiple mounts never
// subscribe to onAuthStateChanged more than once.
let listenerStarted = false;
let unsubscribeAuth = null;
let authEventSequence = 0;

async function resolveUserIdToken(rawUser) {
  try {
    if (rawUser && typeof rawUser.getIdToken === 'function') {
      return await rawUser.getIdToken();
    }
  } catch (e) {
    // Token refresh can fail offline; session user object is still valid.
  }
  return null;
}

export const useAuthStore = create((set, get) => ({
  // 'initializing' | 'authenticated' | 'unauthenticated'
  status: 'initializing',
  user: null,
  idToken: null,
  authMethod: null, // 'phone' | 'google.com'
  pendingOtp: null, // { e164Phone, formattedPhone, maskedPhone, verificationId, sentAt, returnTo }
  resendAvailableAt: 0,

  /**
   * Subscribes to Firebase's real onAuthStateChanged stream.
   * Firebase persists the session itself (localStorage on web, native storage
   * on Android/iOS), so this restores sessions automatically on reload/restart.
   */
  startAuthListener: () => {
    if (listenerStarted) return;
    listenerStarted = true;

    try {
      unsubscribeAuth = authService.subscribeAuthState((sessionUser, rawUser) => {
        const sequence = ++authEventSequence;

        if (sessionUser) {
          resolveUserIdToken(rawUser).then((idToken) => {
            // Ignore stale async token resolutions if auth changed meanwhile.
            if (sequence !== authEventSequence) return;

            const authMethod = sessionUser.providerId || 'phone';
            useUserStore.getState().applyAuthenticatedUser(sessionUser);
            set({
              status: 'authenticated',
              user: sessionUser,
              idToken,
              authMethod,
              pendingOtp: null,
            });
          });
        } else {
          if (sequence !== authEventSequence) return;
          const wasAuthenticated = get().status === 'authenticated';
          if (wasAuthenticated) {
            useUserStore.getState().clearAuthenticatedUser();
          }
          set({
            status: 'unauthenticated',
            user: null,
            idToken: null,
            authMethod: null,
          });
        }
      });
    } catch (error) {
      // Even if config is missing, never leave the app stuck on Splash.
      set({
        status: 'unauthenticated',
        user: null,
        idToken: null,
      });
    }
  },

  /**
   * Sends a real OTP to `e164Phone` via Firebase and stores non-sensitive
   * metadata needed by OtpVerificationScreen.
   * NOTE: the ConfirmationResult object itself is kept inside authService
   * (module memory), never serialized into Zustand/AsyncStorage.
   */
  requestPhoneOtp: async ({ e164Phone, returnTo = null }) => {
    const result = await authService.sendPhoneOtp(e164Phone);
    set({
      pendingOtp: {
        e164Phone: result.e164Phone,
        formattedPhone: formatPhoneForDisplay(result.e164Phone),
        maskedPhone: maskPhoneNumber(result.e164Phone),
        verificationId: result.verificationId,
        sentAt: Date.now(),
        returnTo,
      },
      resendAvailableAt:
        Date.now() + OTP_CONFIG.RESEND_COOLDOWN_SECONDS * 1000,
    });
    return result;
  },

  resendPhoneOtp: async () => {
    const pending = get().pendingOtp;
    if (!pending || !pending.e164Phone) {
      const err = new Error('No phone number in pending OTP state.');
      err.code = 'auth/missing-verification-id';
      throw err;
    }
    return get().requestPhoneOtp({
      e164Phone: pending.e164Phone,
      returnTo: pending.returnTo,
    });
  },

  confirmOtp: async (code) => {
    const result = await authService.confirmPhoneOtp(code);
    if (result.user) {
      useUserStore.getState().applyAuthenticatedUser(result.user);
      set({
        status: 'authenticated',
        user: result.user,
        idToken: result.idToken || null,
        authMethod: result.user.providerId || 'phone',
        pendingOtp: null,
      });
    }
    return result.user;
  },

  signInWithGoogle: async () => {
    const result = await authService.signInWithGoogle();
    if (result.user) {
      useUserStore.getState().applyAuthenticatedUser(result.user);
      set({
        status: 'authenticated',
        user: result.user,
        idToken: result.idToken || null,
        authMethod: result.user.providerId || 'google.com',
        pendingOtp: null,
      });
    }
    return result.user;
  },

  clearPendingOtp: () => set({ pendingOtp: null }),

  updateUserDisplayNameLocal: (displayName) => {
    set((state) => ({
      user: state.user ? { ...state.user, displayName } : state.user,
    }));
  },

  signOut: async () => {
    await authService.signOutCurrentUser();
    authEventSequence += 1;
    useUserStore.getState().clearAuthenticatedUser();
    set({
      status: 'unauthenticated',
      user: null,
      idToken: null,
      authMethod: null,
      pendingOtp: null,
      resendAvailableAt: 0,
    });
  },
}));

export function getRuntimeAuthInfo() {
  return authService.getAuthRuntimeInfo();
}
