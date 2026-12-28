import { useQuery } from '@tanstack/react-query';
import { usePreferenceStore } from '../store/usePreferenceStore';
import { fetchPlans, fetchPlanById } from '../services/planService';

export function usePlans() {
  const foodPreference = usePreferenceStore((state) => state.foodPreference);
  const cuisine = usePreferenceStore((state) => state.cuisine);

  return useQuery({
    queryKey: ['plans', foodPreference, cuisine],
    queryFn: () => fetchPlans({ foodPreference, cuisine }),
  });
}

export function usePlanDetail(planId) {
  return useQuery({
    queryKey: ['plan-detail', planId],
    queryFn: () => fetchPlanById(planId),
    enabled: Boolean(planId),
  });
}
