import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FOOD_PREFERENCES, CUISINES } from '@savimane/constants';
import {
  isValidFoodPreference,
  isValidCuisine,
} from '@savimane/validation';

export const usePreferenceStore = create(
  persist(
    (set) => ({
      foodPreference: FOOD_PREFERENCES.VEG,
      cuisine: CUISINES.NORTH_INDIAN,
      setFoodPreference: (foodPreference) => {
        if (isValidFoodPreference(foodPreference)) {
          set({ foodPreference });
        }
      },
      setCuisine: (cuisine) => {
        if (isValidCuisine(cuisine)) {
          set({ cuisine });
        }
      },
    }),
    {
      name: '@savimane/food-preferences',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
