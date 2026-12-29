import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as accountService from '../services/accountService';
import * as orderService from '../services/orderService';
import * as paymentService from '../services/paymentService';
import * as notificationService from '../services/notificationService';
import * as reviewService from '../services/reviewService';
import { useUserStore } from '../store/useUserStore';

export function useOrder(orderId, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['order', orderId],
    queryFn: () => orderService.getOrder(orderId),
    enabled: Boolean(orderId) && enabled,
  });
}

export function useOrderTracking(orderId, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['order-tracking', orderId],
    queryFn: () => orderService.getOrderTracking(orderId),
    enabled: Boolean(orderId) && enabled,
  });
}

export function usePayments({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['payments'],
    queryFn: () => paymentService.listPayments(),
    enabled,
  });
}

export function useNotifications({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationService.listNotifications(),
    enabled,
  });
}

export function useReviews(foodItemId, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['reviews', foodItemId],
    queryFn: () => reviewService.listReviews(foodItemId),
    enabled: Boolean(foodItemId) && enabled,
  });
}

export function useSupportTickets({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['support-tickets'],
    queryFn: () => accountService.listSupportTickets(),
    enabled,
  });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (notificationId) =>
      notificationService.markNotificationRead(notificationId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export function useCreateReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => reviewService.createReview(payload),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ['reviews', variables.foodItemId] });
    },
  });
}

export function useRateOrder(orderId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => orderService.rateOrder(orderId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['order', orderId] });
    },
  });
}

export function useCreateSupportTicket() {
  const qc = useQueryClient();
  const addServerTicket = useUserStore((state) => state.addServerTicket);
  return useMutation({
    mutationFn: (payload) => accountService.createSupportTicket(payload),
    onSuccess: (ticket) => {
      addServerTicket(ticket);
      qc.invalidateQueries({ queryKey: ['support-tickets'] });
    },
  });
}

export function useUpdateProfile() {
  const applyServerSnapshot = useUserStore(
    (state) => state.applyServerSnapshot
  );
  return useMutation({
    mutationFn: (patch) => accountService.updateProfile(patch),
    onSuccess: (user) => {
      const store = useUserStore.getState();
      if (!user) return;
      applyServerSnapshot({
        user: {
          ...user,
          selectedAddressId:
            user.selectedAddressId !== undefined
              ? user.selectedAddressId
              : store.selectedAddressId,
        },
        addresses: store.addresses,
        favorites: store.favorites,
        supportTickets: store.supportTickets,
      });
    },
  });
}

/**
 * Address mutations sync the authoritative server address list + selected id
 * straight into Zustand so Home and Profile update everywhere.
 */
export function useAddressMutations() {
  const qc = useQueryClient();
  const setAddresses = useUserStore((state) => state.setAddresses);

  const createAddress = useMutation({
    mutationFn: (input) => accountService.createAddress(input),
    onSuccess: (result) => {
      setAddresses(result.addresses, result.selectedAddressId);
      qc.invalidateQueries({ queryKey: ['addresses'] });
    },
  });

  const updateAddress = useMutation({
    mutationFn: ({ addressId, patch }) =>
      accountService.updateAddress(addressId, patch),
    onSuccess: (result) => {
      setAddresses(result.addresses, result.selectedAddressId);
      qc.invalidateQueries({ queryKey: ['addresses'] });
    },
  });

  const deleteAddress = useMutation({
    mutationFn: (addressId) => accountService.deleteAddress(addressId),
    onSuccess: (result) => {
      setAddresses(result.addresses, result.selectedAddressId);
      qc.invalidateQueries({ queryKey: ['addresses'] });
    },
  });

  const selectAddress = useMutation({
    mutationFn: (addressId) => accountService.selectAddress(addressId),
    onSuccess: (result) => {
      setAddresses(result.addresses, result.selectedAddressId);
      qc.invalidateQueries({ queryKey: ['addresses'] });
    },
  });

  return { createAddress, updateAddress, deleteAddress, selectAddress };
}

export function useToggleFavorite() {
  const qc = useQueryClient();
  const setFavorites = useUserStore((state) => state.setFavorites);
  return useMutation({
    mutationFn: ({ foodId, isFavorite }) =>
      isFavorite
        ? accountService.removeFavorite(foodId)
        : accountService.addFavorite(foodId),
    onSuccess: (foodIds) => {
      setFavorites(foodIds);
      qc.invalidateQueries({ queryKey: ['favorites'] });
    },
  });
}
