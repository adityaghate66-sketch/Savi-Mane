import { useQuery } from '@tanstack/react-query';
import { usePreferenceStore } from '../store/usePreferenceStore';
import {
  fetchDailyMenu,
  fetchFoodItemById,
  fetchRelatedFoodItems,
} from '../services/menuService';

export function useDailyMenu(offset = 0) {
  const foodPreference = usePreferenceStore((state) => state.foodPreference);
  const cuisine = usePreferenceStore((state) => state.cuisine);

  return useQuery({
    queryKey: ['daily-menu', offset, foodPreference, cuisine],
    queryFn: () => fetchDailyMenu({ offset, foodPreference, cuisine }),
  });
}

export function useFoodItem(foodId) {
  return useQuery({
    queryKey: ['food-item', foodId],
    queryFn: () => fetchFoodItemById(foodId),
    enabled: Boolean(foodId),
  });
}

export function useRelatedFoodItems(foodId) {
  const foodPreference = usePreferenceStore((state) => state.foodPreference);
  const cuisine = usePreferenceStore((state) => state.cuisine);

  return useQuery({
    queryKey: ['related-food', foodId, foodPreference, cuisine],
    queryFn: () =>
      fetchRelatedFoodItems({ foodId, foodPreference, cuisine }),
    enabled: Boolean(foodId),
  });
}
