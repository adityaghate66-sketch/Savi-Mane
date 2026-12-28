import React from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MEAL_TITLES, cuisineLabels } from '../data/menuSchedule';
import { usePreferenceStore } from '../store/usePreferenceStore';
import { useUserStore } from '../store/useUserStore';
import { useFoodItem, useRelatedFoodItems } from '../hooks/useMenuQueries';
import {
  matchesPreference,
  filterFoodItems,
  getCombinationLabel,
} from '../utils/menuFilters';
import ScreenHeader from '../components/ScreenHeader';
import DietBadge from '../components/DietBadge';
import FoodImage from '../components/FoodImage';
import Stars from '../components/Stars';
import FoodCard from '../components/FoodCard';
import SectionHeader from '../components/SectionHeader';
import { LoadingView, ErrorView } from '../components/StateViews';
import { colors } from '../theme/colors';

export default function FoodDetailScreen({ navigation, route }) {
  const foodId = route.params?.foodId;

  const foodPreference = usePreferenceStore((state) => state.foodPreference);
  const cuisine = usePreferenceStore((state) => state.cuisine);
  const setFoodPreference = usePreferenceStore(
    (state) => state.setFoodPreference
  );
  const setCuisine = usePreferenceStore((state) => state.setCuisine);

  const favorites = useUserStore((state) => state.favorites);
  const toggleFavorite = useUserStore((state) => state.toggleFavorite);

  const { data: item, isLoading, isError, error, refetch } = useFoodItem(foodId);
  const { data: relatedItems } = useRelatedFoodItems(foodId);

  if (!foodId) {
    return (
      <View className="flex-1 bg-cream">
        <ScreenHeader title="Dish Details" />
        <ErrorView message="No dish was selected." />
      </View>
    );
  }

  if (isLoading) {
    return (
      <View className="flex-1 bg-cream">
        <ScreenHeader title="Dish Details" />
        <LoadingView label="Plating this dish..." />
      </View>
    );
  }

  if (isError || !item) {
    return (
      <View className="flex-1 bg-cream">
        <ScreenHeader title="Dish Details" />
        <ErrorView message={error?.message} onRetry={() => refetch()} />
      </View>
    );
  }

  // CRITICAL DIETARY SAFETY RULE:
  // Never render a mismatched dish's details unless the user explicitly switches.
  const compatible = matchesPreference(item, foodPreference, cuisine);

  if (!compatible) {
    return (
      <View className="flex-1 bg-cream">
        <ScreenHeader title="Preference check" subtitle="Dietary safety first" />
        <View className="p-4">
          <View
            testID="food-preference-mismatch"
            className="bg-white rounded-3xl border border-stone-200 p-6 items-center"
          >
            <View className="w-16 h-16 rounded-full bg-amber-50 items-center justify-center">
              <Ionicons
                name="shield-checkmark-outline"
                size={32}
                color={colors.accent}
              />
            </View>
            <Text className="mt-4 text-xl font-extrabold text-stone-900 text-center">
              This dish doesn’t match your current preference
            </Text>
            <Text className="mt-2.5 text-sm text-stone-600 text-center leading-5">
              Your current preference is{' '}
              <Text className="font-bold text-stone-900">
                {getCombinationLabel(foodPreference, cuisine)}
              </Text>
              . To protect your dietary choice, we don’t show dishes outside it.
            </Text>

            <View className="mt-4 bg-stone-50 rounded-2xl px-4 py-3 items-center">
              <Text className="text-xs text-stone-500">
                This link points to a{' '}
                <Text className="font-bold">
                  {getCombinationLabel(item.diet, item.cuisine)}
                </Text>{' '}
                {MEAL_TITLES[item.mealType]?.toLowerCase()} dish.
              </Text>
            </View>

            <Pressable
              testID="switch-preference-for-dish"
              accessibilityRole="button"
              onPress={() => {
                // Explicit user consent — this is what updates Zustand + AsyncStorage.
                setFoodPreference(item.diet);
                setCuisine(item.cuisine);
              }}
              className="mt-5 w-full bg-brand-800 rounded-2xl py-3.5 items-center"
            >
              <Text className="text-sm font-bold text-white">
                Switch to {getCombinationLabel(item.diet, item.cuisine)} to view
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate('Main', { screen: 'HomeTab' })
              }
              className="mt-3 w-full bg-stone-100 rounded-2xl py-3 items-center"
            >
              <Text className="text-sm font-bold text-stone-700">
                Keep my preference &amp; go Home
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  const isFavorite = favorites.includes(item.id);
  const safeRelated = filterFoodItems(
    relatedItems || [],
    foodPreference,
    cuisine
  );

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title={MEAL_TITLES[item.mealType] || 'Dish Details'}
        subtitle={getCombinationLabel(item.diet, item.cuisine)}
        rightElement={
          <Pressable
            testID="favorite-button"
            accessibilityRole="button"
            accessibilityLabel={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
            onPress={() => toggleFavorite(item.id)}
            className={`w-10 h-10 rounded-full items-center justify-center border ${
              isFavorite
                ? 'bg-red-50 border-red-200'
                : 'bg-white border-stone-200'
            }`}
          >
            <Ionicons
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={21}
              color={isFavorite ? '#DC2626' : colors.primary}
            />
          </Pressable>
        }
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        <View testID="food-detail-content">
          <View>
            <FoodImage
              imageKey={item.imageKey}
              style={{ width: '100%', height: 250 }}
            />
            <View className="absolute top-3 left-4 bg-white rounded-lg px-2.5 py-1.5">
              <DietBadge diet={item.diet} size="sm" showLabel />
            </View>
            {item.isChefSpecial ? (
              <View className="absolute bottom-3 left-4 bg-amber-500 rounded-full px-3 py-1">
                <Text className="text-xs font-bold text-white">
                  Chef’s special
                </Text>
              </View>
            ) : null}
            <View className="absolute bottom-3 right-4 bg-black/65 rounded-full px-3 py-1">
              <Text className="text-xs font-semibold text-white">
                Spice: {item.spiceLevel}
              </Text>
            </View>
          </View>

          <View className="px-4 pt-4">
            <Text className="text-xs font-bold text-brand-700 uppercase tracking-widest">
              {cuisineLabels[item.cuisine]} · {MEAL_TITLES[item.mealType]}
            </Text>
            <Text className="text-2xl font-extrabold text-stone-900 mt-1 leading-8">
              {item.name}
            </Text>

            <View className="flex-row items-center justify-between mt-2.5">
              <Stars rating={item.rating} ratingCount={item.ratingCount} />
              <View className="flex-row items-center">
                <Ionicons name="flame-outline" size={14} color={colors.accent} />
                <Text className="ml-1 text-xs font-bold text-stone-700">
                  {item.nutrition.calories} kcal
                </Text>
              </View>
            </View>

            <View className="bg-white rounded-2xl border border-stone-200 p-3.5 mt-4">
              <View className="flex-row items-start">
                <Ionicons
                  name="restaurant-outline"
                  size={17}
                  color={colors.primary}
                  style={{ marginTop: 2 }}
                />
                <View className="ml-2.5 flex-1">
                  <Text className="text-xs font-bold text-stone-500 uppercase">
                    Serving portion
                  </Text>
                  <Text className="text-sm font-semibold text-stone-800 mt-0.5">
                    {item.portion}
                  </Text>
                </View>
              </View>
            </View>

            <Text className="text-base font-extrabold text-stone-900 mt-6 mb-2">
              About this dish
            </Text>
            <Text className="text-sm text-stone-700 leading-6">
              {item.description}
            </Text>

            {/* Nutrition */}
            <Text className="text-base font-extrabold text-stone-900 mt-6 mb-3">
              Nutrition per serving
            </Text>
            <View
              className="flex-row flex-wrap"
              style={{ gap: 8 }}
              testID="nutrition-grid"
            >
              {[
                {
                  label: 'Calories',
                  value: `${item.nutrition.calories}`,
                  unit: 'kcal',
                  bg: 'bg-amber-50',
                  text: 'text-amber-900',
                },
                {
                  label: 'Protein',
                  value: `${item.nutrition.protein}`,
                  unit: 'grams',
                  bg: 'bg-green-50',
                  text: 'text-green-900',
                },
                {
                  label: 'Carbs',
                  value: `${item.nutrition.carbs}`,
                  unit: 'grams',
                  bg: 'bg-orange-50',
                  text: 'text-orange-900',
                },
                {
                  label: 'Fat',
                  value: `${item.nutrition.fat}`,
                  unit: 'grams',
                  bg: 'bg-yellow-50',
                  text: 'text-yellow-900',
                },
                {
                  label: 'Fiber',
                  value: `${item.nutrition.fiber}`,
                  unit: 'grams',
                  bg: 'bg-stone-100',
                  text: 'text-stone-900',
                },
              ].map((stat) => (
                <View
                  key={stat.label}
                  className={`${stat.bg} rounded-2xl p-3 items-center`}
                  style={{ width: '31.5%' }}
                >
                  <Text className="text-[11px] font-semibold text-stone-500">
                    {stat.label}
                  </Text>
                  <Text className={`text-xl font-extrabold mt-0.5 ${stat.text}`}>
                    {stat.value}
                  </Text>
                  <Text className="text-[10px] text-stone-500">{stat.unit}</Text>
                </View>
              ))}
            </View>

            {/* Ingredients */}
            <View className="mt-6">
              <Text className="text-base font-extrabold text-stone-900 mb-1">
                Ingredients ({item.ingredients.length})
              </Text>
              <Text className="text-xs text-stone-500 mb-3">
                Freshly cooked every morning in small batches
              </Text>
              <View className="flex-row flex-wrap" style={{ gap: 8 }}>
                {item.ingredients.map((ingredient) => (
                  <View
                    key={ingredient}
                    className="bg-white border border-stone-200 rounded-full px-3 py-1.5"
                  >
                    <Text className="text-xs font-semibold text-stone-700">
                      {ingredient}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            {/* Allergens */}
            <View className="mt-6 bg-amber-50 border border-amber-200 rounded-2xl p-4">
              <View className="flex-row items-center">
                <Ionicons
                  name="alert-circle-outline"
                  size={18}
                  color={colors.accent}
                />
                <Text className="ml-1.5 text-sm font-extrabold text-amber-900">
                  Allergen information
                </Text>
              </View>
              <View className="flex-row flex-wrap mt-2.5" style={{ gap: 8 }}>
                {item.allergens && item.allergens.length > 0 ? (
                  item.allergens.map((allergen) => (
                    <View
                      key={allergen}
                      className="bg-white rounded-full px-2.5 py-1 border border-amber-200"
                    >
                      <Text className="text-xs font-bold text-amber-900">
                        {allergen}
                      </Text>
                    </View>
                  ))
                ) : (
                  <Text className="text-xs text-amber-900">
                    No common allergens listed in sample data
                  </Text>
                )}
              </View>
              <Text className="text-[11px] text-amber-900/80 mt-2.5 leading-4">
                Sample allergen info for Stage 1. Dishes are prepared in shared
                kitchens that handle dairy, gluten, nuts and soy.
              </Text>
            </View>

            {/* Related dishes (guaranteed same preference) */}
            {safeRelated.length > 0 ? (
              <View className="mt-7">
                <SectionHeader
                  title="You may also like"
                  subtitle={`More ${getCombinationLabel(foodPreference, cuisine)} dishes`}
                />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingRight: 16 }}
                >
                  {safeRelated.map((related) => (
                    <FoodCard
                      key={related.id}
                      item={related}
                      variant="rail"
                      onPress={() =>
                        navigation.push('FoodDetail', {
                          foodId: related.id,
                        })
                      }
                    />
                  ))}
                </ScrollView>
              </View>
            ) : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
