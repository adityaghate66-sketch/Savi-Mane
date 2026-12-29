import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as subscriptionService from '../services/subscriptionService';
import * as orderService from '../services/orderService';

export function useSubscriptions({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['subscriptions'],
    queryFn: () => subscriptionService.listSubscriptions(),
    enabled,
  });
}

export function useOrders(date, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['orders', date || 'all'],
    queryFn: () => orderService.listOrders(date),
    enabled,
  });
}

export function useCreateSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input) => subscriptionService.createSubscription(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['subscriptions'] }),
  });
}

export function useCancelSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (subscriptionId) =>
      subscriptionService.cancelSubscription(subscriptionId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['subscriptions'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useRenewSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (subscriptionId) =>
      subscriptionService.renewSubscription(subscriptionId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['subscriptions'] }),
  });
}
