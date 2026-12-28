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

export const useUserStore = create(
  persist(
    (set, get) => ({
      profile: guestProfile,
      addresses: sampleAddresses,
      selectedAddressId: 'addr-home',
      favorites: [],
      notificationsEnabled: true,
      supportTickets: [],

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

        const fallbackName = sessionUser.phoneNumber
          ? 'Foodie'
          : 'SaviMane Member';

        set((state) => ({
          profile: {
            ...state.profile,
            uid: sessionUser.uid,
            name:
              sessionUser.displayName ||
              (sameUserProfile && previous.name && previous.name !== 'Guest User'
                ? previous.name
                : fallbackName),
            email: sessionUser.email || '',
            phone: sessionUser.phoneNumber || '',
            photoURL: sessionUser.photoURL || null,
            memberSince: sameUserProfile && previous.memberSince
              ? previous.memberSince
              : currentMonthYearLabel(),
            isGuestProfile: false,
          },
        }));
      },

      /**
       * Restores guest profile identity on logout so User A's name/email/phone
       * never leak to someone else using the same device.
       * Device-local favorites, addresses and preferences are preserved.
       */
      clearAuthenticatedUser: () =>
        set(() => ({
          profile: { ...guestProfile },
          // Favorites, addresses and food preferences are device-local choices;
          // they stay intact across logout while personal account info resets.
        })),

      selectAddress: (addressId) => {
        const exists = get().addresses.some((a) => a.id === addressId);
        if (exists) {
          set({ selectedAddressId: addressId });
        }
      },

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
