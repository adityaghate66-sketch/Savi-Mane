import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatCurrencyINR } from '@savimane/shared-utils';
import DietBadge from './DietBadge';
import { cuisineLabels } from '../data/menuSchedule';
import { colors } from '../theme/colors';

/**
 * Plan summary card used on the Plans tab.
 * Only renders plans that already match the user's active diet + cuisine
 * (filtered in planService and double-checked here).
 */
export default function PlanCard({ plan, activeFoodPreference, activeCuisine, onPress }) {
  if (
    !plan ||
    plan.diet !== activeFoodPreference ||
    plan.cuisine !== activeCuisine
  ) {
    return null;
  }

  return (
    <Pressable
      testID={`plan-card-${plan.id}`}
      accessibilityRole="button"
      onPress={onPress}
      className="bg-white rounded-3xl border border-stone-200 overflow-hidden mb-4"
      style={{
        shadowColor: '#000',
        shadowOpacity: 0.05,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
      }}
    >
      {plan.isPopular ? (
        <View className="bg-brand-800 px-4 py-2 flex-row items-center justify-between">
          <Text className="text-xs font-extrabold text-white tracking-widest">
            MOST POPULAR
          </Text>
          <Ionicons name="sparkles" size={14} color={colors.accentSoft} />
        </View>
      ) : null}

      <View className="p-4">
        <View className="flex-row items-center justify-between">
          <View className="bg-green-50 rounded-lg px-2 py-1.5">
            <DietBadge diet={plan.diet} size="sm" showLabel />
          </View>
          <Text className="text-xs font-bold text-stone-600">
            {cuisineLabels[plan.cuisine]}
          </Text>
        </View>

        <Text className="text-xl font-extrabold text-stone-900 mt-3">
          {plan.name}
        </Text>
        <Text className="text-sm text-stone-500 mt-0.5">{plan.tagline}</Text>

        <View className="flex-row items-end mt-3 flex-wrap">
          <Text className="text-3xl font-extrabold text-stone-900">
            {formatCurrencyINR(plan.monthlyPrice)}
          </Text>
          <Text className="text-sm font-medium text-stone-500 ml-1.5 mb-1">
            / month
          </Text>
          <View className="ml-auto bg-amber-50 rounded-full px-2.5 py-1 mb-0.5">
            <Text className="text-xs font-bold text-amber-800">
              ₹{plan.perMealPrice.toFixed(1)}/meal
            </Text>
          </View>
        </View>

        <View className="flex-row items-center mt-3 bg-stone-50 rounded-2xl px-3 py-2.5" style={{ gap: 12 }}>
          <View className="flex-row items-center">
            <Ionicons name="calendar-outline" size={14} color={colors.primary} />
            <Text className="ml-1 text-xs font-semibold text-stone-700">
              {plan.durationDays} days
            </Text>
          </View>
          <View className="flex-row items-center">
            <Ionicons name="restaurant-outline" size={14} color={colors.primary} />
            <Text className="ml-1 text-xs font-semibold text-stone-700">
              {plan.totalMeals} meals
            </Text>
          </View>
          <View className="flex-row items-center">
            <Ionicons name="cart-outline" size={14} color={colors.primary} />
            <Text className="ml-1 text-xs font-semibold text-stone-700">
              {plan.mealsPerDay}/day
            </Text>
          </View>
        </View>

        <Text className="text-xs font-bold text-stone-500 uppercase tracking-wider mt-4 mb-2">
          Daily nutrition target
        </Text>
        <View className="flex-row" style={{ gap: 8 }}>
          <View className="flex-1 bg-amber-50 rounded-xl py-2.5 items-center">
            <Text className="text-sm font-extrabold text-amber-900">
              {plan.nutritionPerDay.calories}
            </Text>
            <Text className="text-[11px] text-amber-800">kcal/day</Text>
          </View>
          <View className="flex-1 bg-green-50 rounded-xl py-2.5 items-center">
            <Text className="text-sm font-extrabold text-green-900">
              {plan.nutritionPerDay.protein}g
            </Text>
            <Text className="text-[11px] text-green-800">protein</Text>
          </View>
          <View className="flex-1 bg-stone-100 rounded-xl py-2.5 items-center">
            <Text className="text-sm font-extrabold text-stone-900">
              {plan.nutritionPerDay.fiber}g
            </Text>
            <Text className="text-[11px] text-stone-600">fiber</Text>
          </View>
        </View>

        <View className="mt-4" style={{ gap: 6 }}>
          {plan.mealDetails.slice(0, 3).map((detail) => (
            <View key={detail} className="flex-row items-start">
              <Ionicons
                name="checkmark-circle"
                size={15}
                color={colors.primaryLight}
                style={{ marginTop: 1 }}
              />
              <Text className="flex-1 ml-2 text-xs text-stone-700 leading-4">
                {detail}
              </Text>
            </View>
          ))}
          <Text className="text-xs font-semibold text-brand-700 ml-6">
            +{plan.mealDetails.length - 3} more benefits
          </Text>
        </View>

        <View className="flex-row items-center mt-4 pt-3 border-t border-stone-100">
          <Ionicons name="bicycle-outline" size={17} color={colors.primary} />
          <Text className="ml-1.5 flex-1 text-xs text-stone-600">
            Free delivery · {plan.deliveryDetails.radiusKm} km radius · Eco packaging
          </Text>
        </View>

        <View className="mt-3 bg-brand-800 rounded-2xl py-3 items-center">
          <Text className="text-sm font-bold text-white">
            View full plan details
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
