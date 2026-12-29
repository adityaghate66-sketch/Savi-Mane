import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sampleAddresses } from '../data/sampleProfile';

/**
 * Guest profile used before login (and restored after logout).
 * We intentionally do NOT show a fake person's name/email to a signed-out user.
 */
export const guestProfile = {
  name: 'Guest User',
  email: '',
  phone: '',
  photoURL: null,
  memberSince: '',
  isGuestProfile: true,
};

function currentMonthYearLabel() {
  return new Date().toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

function captureGuestSnapshot(state) {
  return {
    profile: { ...guestProfile, ...state.profile },
    addresses: state.addresses,
    selectedAddressId: state.selectedAddressId,
    favorites: state.favorites,
    notificationsEnabled: state.notificationsEnabled,
    supportTickets: state.supportTickets,
  };
}

export const useUserStore = create(
  persist(
    (set, get) => ({
      profile: guestProfile,
      addresses: sampleAddresses,
      selectedAddressId: 'addr-home',
      favorites: [],
      notificationsEnabled: true,
      supportTickets: [],
      guestSnapshot: null,
      cloudSynced: false,
      cloudSyncError: '',

      updateProfile: (updates) =>
        set((state) => ({
          profile: { ...state.profile, ...updates },
        })),

      /**
       * Syncs real Firebase-authenticated identity (from Phone OTP or Google)
       * into the profile shown across Home, Profile and Edit Profile.
       */
      applyAuthenticatedUser: (sessionUser) => {
        if (!sessionUser) return;
        const previous = get().profile || guestProfile;
        const sameUserProfile =
          !previous.isGuestProfile &&
          (previous.uid ? previous.uid === sessionUser.uid : false);

        set((state) => {
          const snapshotSource =
            !sameUserProfile && !state.guestSnapshot && previous.isGuestProfile
              ? captureGuestSnapshot(state)
              : state.guestSnapshot;

          const fallbackName = sessionUser.phoneNumber
            ? 'Foodie'
            : 'SaviMane Member';

          return {
            guestSnapshot: snapshotSource || null,
            cloudSynced: false,
            cloudSyncError: '',
            profile: {
              ...state.profile,
              uid: sessionUser.uid,
              name:
                sessionUser.displayName ||
                (sameUserProfile &&
                previous.name &&
                previous.name !== 'Guest User'
                  ? previous.name
                  : fallbackName),
              email: sessionUser.email || '',
              phone: sessionUser.phoneNumber || '',
              photoURL: sessionUser.photoURL || null,
              memberSince:
                sameUserProfile && previous.memberSince
                  ? previous.memberSince
                  : currentMonthYearLabel(),
              isGuestProfile: false,
            },
          };
        });
      },

      /**
       * Applies the authoritative account snapshot returned by
       * POST /api/me/bootstrap or GET /api/me.
       */
      applyServerSnapshot: (snapshot) => {
        if (!snapshot || !snapshot.user) return;
        const user = snapshot.user;
        const addresses = Array.isArray(snapshot.addresses)
          ? snapshot.addresses
          : [];
        const selectedAddressId =
          user.selectedAddressId ||
          (addresses.find((a) => a.isDefault) || {}).id ||
          (addresses[0] || {}).id ||
          null;

        set((state) => ({
          profile: {
            ...state.profile,
            uid: user.uid || state.profile.uid,
            name: user.name || user.displayName || state.profile.name,
            email: user.email || '',
            phone: user.phone || '',
            memberSince: user.memberSince || state.profile.memberSince,
            isGuestProfile: false,
          },
          addresses,
          selectedAddressId,
          favorites: Array.isArray(snapshot.favorites)
            ? snapshot.favorites
            : [],
          notificationsEnabled: user.notificationsEnabled !== false,
          supportTickets: Array.isArray(snapshot.supportTickets)
            ? snapshot.supportTickets
            : [],
          cloudSynced: true,
          cloudSyncError: '',
        }));
      },

      setCloudSyncError: (message) =>
        set({ cloudSyncError: message || '' }),

      /**
       * Restores guest profile identity on logout so User A's name/email/phone
       * never leak to someone else using the same device. The pre-login guest
       * snapshot (addresses, favorites, preferences, tickets) is restored too.
       */
      clearAuthenticatedUser: () =>
        set((state) => {
          const snap = state.guestSnapshot;
          if (snap) {
            return {
              profile: { ...guestProfile, ...(snap.profile || {}) },
              addresses: snap.addresses || sampleAddresses,
              selectedAddressId:
                snap.selectedAddressId || sampleAddresses[0].id,
              favorites: snap.favorites || [],
              notificationsEnabled:
                snap.notificationsEnabled !== undefined
                  ? snap.notificationsEnabled
                  : true,
              supportTickets: snap.supportTickets || [],
              guestSnapshot: null,
              cloudSynced: false,
              cloudSyncError: '',
            };
          }
          return {
            profile: { ...guestProfile },
            guestSnapshot: null,
            cloudSynced: false,
            cloudSyncError: '',
          };
        }),

      selectAddress: (addressId) => {
        const exists = get().addresses.some((a) => a.id === addressId);
        if (exists) {
          set({ selectedAddressId: addressId });
        }
      },

      setAddresses: (addresses, selectedAddressId) =>
        set((state) => ({
          addresses: Array.isArray(addresses) ? addresses : state.addresses,
          selectedAddressId:
            selectedAddressId !== undefined
              ? selectedAddressId
              : state.selectedAddressId,
        })),

      setFavorites: (foodIds) =>
        set({ favorites: Array.isArray(foodIds) ? foodIds : [] }),

      setSupportTickets: (tickets) =>
        set({
          supportTickets: Array.isArray(tickets) ? tickets : [],
        }),

      addServerTicket: (ticket) =>
        set((state) => ({
          supportTickets: [
            ticket,
            ...state.supportTickets.filter((t) => t.id !== ticket.id),
          ],
        })),

      toggleFavorite: (foodId) =>
        set((state) => ({
          favorites: state.favorites.includes(foodId)
            ? state.favorites.filter((id) => id !== foodId)
            : [...state.favorites, foodId],
        })),

      setNotificationsEnabled: (enabled) =>
        set({ notificationsEnabled: Boolean(enabled) }),

      addSupportTicket: ({ category, message }) => {
        const newTicket = {
          id: `REQ-${Date.now().toString().slice(-6)}`,
          category,
          message: message.trim(),
          createdAt: new Date().toISOString(),
          status: 'SAVED_ON_DEVICE',
        };
        set((state) => ({
          supportTickets: [newTicket, ...state.supportTickets],
        }));
        return newTicket;
      },
    }),
    {
      name: '@savimane/user-state',
      version: 2,
      storage: createJSONStorage(() => AsyncStorage),
      // Version 1 (Stage 1) stored a sample customer profile (Aarav Sharma).
      // Reset that placeholder on upgrade so Stage 2 never mistakes sample data
      // for a logged-in user, while keeping their addresses and favorites.
      migrate: (persistedState, version) => {
        const state = persistedState || {};
        if (version < 2) {
          return {
            ...state,
            profile: { ...guestProfile },
          };
        }
        return state;
      },
    }
  )
);
