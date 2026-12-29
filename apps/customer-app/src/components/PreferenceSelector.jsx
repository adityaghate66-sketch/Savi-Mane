import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FOOD_PREFERENCES, CUISINES } from '@savimane/constants';
import { usePreferenceStore } from '../store/usePreferenceStore';
import { getCombinationLabel } from '../utils/menuFilters';
import { syncPreferencesToServer } from '../services/accountSync';
import DietBadge from './DietBadge';
import { colors } from '../theme/colors';

/**
 * Reusable preference selector:
 *  - Two prominent VEG and NON-VEG buttons
 *  - North Indian and South Indian cuisine buttons
 * Selection is stored globally with Zustand + AsyncStorage so every screen
 * (Home, Menu, Plans, Profile) stays in sync immediately.
 */
export default function PreferenceSelector({ compact = false }) {
  const foodPreference = usePreferenceStore((state) => state.foodPreference);
  const cuisine = usePreferenceStore((state) => state.cuisine);
  const setFoodPreference = usePreferenceStore(
    (state) => state.setFoodPreference
  );
  const setCuisine = usePreferenceStore((state) => state.setCuisine);

  const combinationLabel = getCombinationLabel(foodPreference, cuisine);

  const handleDietSelect = (value) => {
    setFoodPreference(value);
    syncPreferencesToServer();
  };

  const handleCuisineSelect = (value) => {
    setCuisine(value);
    syncPreferencesToServer();
  };

  const diets = [
    {
      value: FOOD_PREFERENCES.VEG,
      label: 'VEG',
      testID: 'preference-veg',
      borderSelected: 'border-green-600 bg-green-50',
      iconColor: colors.veg,
      checkColor: colors.veg,
    },
    {
      value: FOOD_PREFERENCES.NON_VEG,
      label: 'NON-VEG',
      testID: 'preference-non-veg',
      borderSelected: 'border-red-600 bg-red-50',
      iconColor: colors.nonVeg,
      checkColor: colors.nonVeg,
    },
  ];

  const cuisines = [
    {
      value: CUISINES.NORTH_INDIAN,
      label: 'North Indian',
      testID: 'cuisine-north',
      icon: 'restaurant-outline',
    },
    {
      value: CUISINES.SOUTH_INDIAN,
      label: 'South Indian',
      testID: 'cuisine-south',
      icon: 'leaf-outline',
    },
  ];

  return (
    <View
      className={`bg-white rounded-3xl border border-stone-200 ${
        compact ? 'p-3.5' : 'p-4'
      }`}
      style={{
        shadowColor: '#0F3D21',
        shadowOpacity: 0.05,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
      }}
    >
      <View className="flex-row items-center justify-between mb-3">
        <Text className="text-xs font-bold tracking-widest text-stone-500 uppercase">
          Food preference
        </Text>
        <View className="flex-row items-center">
          <Ionicons
            name="checkmark-done-outline"
            size={14}
            color={colors.primaryLight}
          />
          <Text className="ml-1 text-[11px] font-medium text-stone-500">
            Saved on device
          </Text>
        </View>
      </View>

      <View className="flex-row" style={{ gap: 12 }}>
        {diets.map((diet) => {
          const selected = foodPreference === diet.value;
          return (
            <Pressable
              key={diet.value}
              testID={diet.testID}
              accessibilityRole="button"
              accessibilityLabel={diet.label}
              accessibilityState={{ selected }}
              onPress={() => handleDietSelect(diet.value)}
              className={`flex-1 flex-row items-center justify-center rounded-2xl border-2 ${
                compact ? 'py-3' : 'py-4'
              } ${
                selected
                  ? diet.borderSelected
                  : 'bg-stone-50 border-stone-200'
              }`}
            >
              <DietBadge
                diet={diet.value}
                size={compact ? 'md' : 'lg'}
              />
              <Text
                style={{
                  color: selected ? diet.checkColor : colors.textMuted,
                }}
                className={`ml-2.5 font-extrabold tracking-wide ${
                  compact ? 'text-base' : 'text-lg'
                }`}
              >
                {diet.label}
              </Text>
              {selected ? (
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color={diet.checkColor}
                  style={{ marginLeft: 8 }}
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <View className={`flex-row items-center justify-between ${compact ? 'mt-3.5 mb-2' : 'mt-4 mb-2.5'}`}>
        <Text className="text-xs font-bold tracking-widest text-stone-500 uppercase">
          Cuisine
        </Text>
      </View>

      <View className="flex-row" style={{ gap: 10 }}>
        {cuisines.map((item) => {
          const selected = cuisine === item.value;
          return (
            <Pressable
              key={item.value}
              testID={item.testID}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected }}
              onPress={() => handleCuisineSelect(item.value)}
              className={`flex-1 flex-row items-center justify-center rounded-2xl ${
                compact ? 'py-2.5' : 'py-3'
              } ${
                selected ? 'bg-brand-800' : 'bg-stone-100'
              }`}
            >
              <Ionicons
                name={item.icon}
                size={17}
                color={selected ? colors.white : colors.textMuted}
              />
              <Text
                className={`ml-2 font-bold text-sm ${
                  selected ? 'text-white' : 'text-stone-700'
                }`}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View className="flex-row items-center mt-3 pt-3 border-t border-stone-100">
        <View className="w-2 h-2 rounded-full bg-green-600 mr-2" />
        <Text className="text-xs text-stone-600">
          Showing:{' '}
          <Text className="font-bold text-stone-900">
            {combinationLabel}
          </Text>
        </Text>
      </View>
    </View>
  );
}
