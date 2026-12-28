import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { MEAL_TYPES } from '@savimane/constants';
import { usePreferenceStore } from '../store/usePreferenceStore';
import { useDailyMenu } from '../hooks/useMenuQueries';
import { filterFoodItems, getCombinationLabel } from '../utils/menuFilters';
import { buildDateTabs, cuisineLabels, dietLabels } from '../data/menuSchedule';
import PreferenceSelector from '../components/PreferenceSelector';
import FoodCard from '../components/FoodCard';
import { LoadingView, ErrorView, EmptyView } from '../components/StateViews';
import { colors } from '../theme/colors';

const DATE_TABS = buildDateTabs(5);

const MEAL_FILTERS = [
  { value: 'ALL', label: 'All meals' },
  { value: MEAL_TYPES.BREAKFAST, label: 'Breakfast' },
  { value: MEAL_TYPES.LUNCH, label: 'Lunch' },
  { value: MEAL_TYPES.DINNER, label: 'Dinner' },
];

export default function MenuScreen({ navigation }) {
  const foodPreference = usePreferenceStore((state) => state.foodPreference);
  const cuisine = usePreferenceStore((state) => state.cuisine);

  const [selectedOffset, setSelectedOffset] = useState(0);
  const [selectedMealFilter, setSelectedMealFilter] = useState('ALL');

  const { data: menu, isLoading, isError, error, refetch } =
    useDailyMenu(selectedOffset);

  const combinationLabel = getCombinationLabel(foodPreference, cuisine);

  const visibleSections = menu
    ? menu.sections.filter(
        (section) =>
          selectedMealFilter === 'ALL' ||
          section.mealType === selectedMealFilter
      )
    : [];

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-cream">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        <View className="px-4 pt-2">
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-1 pr-2">
              <Text className="text-2xl font-extrabold text-brand-900">
                Daily Menu
              </Text>
              <Text className="text-xs text-stone-500 mt-0.5">
                Today, Tomorrow &amp; Upcoming menus tailored to you
              </Text>
            </View>
            <Pressable
              testID="menu-support-button"
              accessibilityRole="button"
              onPress={() => navigation.navigate('Support')}
              className="w-10 h-10 rounded-full bg-white border border-stone-200 items-center justify-center"
            >
              <Ionicons name="headset-outline" size={20} color={colors.primary} />
            </Pressable>
          </View>

          <PreferenceSelector compact />
        </View>

        {/* Date tabs: Today, Tomorrow, and 3 Upcoming days */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-4"
          contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
        >
          {DATE_TABS.map((tab) => {
            const selected = selectedOffset === tab.offset;
            return (
              <Pressable
                key={tab.offset}
                testID={`menu-date-tab-${tab.offset}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setSelectedOffset(tab.offset)}
                className={`px-4 py-2.5 rounded-2xl border items-center min-w-[92px] ${
                  selected
                    ? 'bg-brand-800 border-brand-800'
                    : 'bg-white border-stone-200'
                }`}
              >
                <Text
                  className={`text-sm font-extrabold ${
                    selected ? 'text-white' : 'text-stone-900'
                  }`}
                >
                  {tab.title}
                </Text>
                <Text
                  className={`text-[11px] mt-0.5 font-medium ${
                    selected ? 'text-green-100' : 'text-stone-500'
                  }`}
                >
                  {tab.subtitle}
                </Text>
                {tab.offset > 1 ? (
                  <View
                    className={`mt-1 rounded-full px-1.5 py-0.5 ${
                      selected ? 'bg-white/20' : 'bg-amber-100'
                    }`}
                  >
                    <Text
                      className={`text-[9px] font-bold ${
                        selected ? 'text-white' : 'text-amber-800'
                      }`}
                    >
                      Upcoming
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Meal-type quick filter */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-3.5"
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
        >
          {MEAL_FILTERS.map((filter) => {
            const active = selectedMealFilter === filter.value;
            return (
              <Pressable
                key={filter.value}
                testID={`menu-meal-filter-${filter.value}`}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setSelectedMealFilter(filter.value)}
                className={`px-3.5 py-2 rounded-full border ${
                  active
                    ? 'bg-green-100 border-green-600'
                    : 'bg-white border-stone-200'
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    active ? 'text-green-800' : 'text-stone-600'
                  }`}
                >
                  {filter.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {isLoading ? (
          <View className="px-4">
            <LoadingView label="Loading fresh menu..." />
          </View>
        ) : null}

        {isError ? (
          <ErrorView message={error?.message} onRetry={() => refetch()} />
        ) : null}

        {!isLoading && !isError && menu ? (
          <View className="px-4 mt-4">
            <View
              testID="menu-selected-day-banner"
              className="bg-white rounded-3xl border border-stone-200 p-4 mb-5"
            >
              <View className="flex-row items-center justify-between">
                <View className="bg-brand-800 rounded-full px-3 py-1">
                  <Text
                    testID="menu-selected-day-badge"
                    className="text-xs font-extrabold text-white"
                  >
                    {menu.badge}
                  </Text>
                </View>
                <Text className="text-xs font-bold text-brand-800">
                  {dietLabels[foodPreference]} · {cuisineLabels[cuisine]}
                </Text>
              </View>
              <Text className="text-lg font-extrabold text-stone-900 mt-2.5">
                {menu.fullDateLabel}
              </Text>
              <Text className="text-xs text-stone-500 mt-0.5">
                Showing {combinationLabel} dishes only — incompatible items are
                never mixed in.
              </Text>
            </View>

            {visibleSections.length === 0 ? (
              <EmptyView
                title="No meals for this filter"
                message="Try choosing All meals to see Breakfast, Lunch and Dinner."
              />
            ) : null}

            <View style={{ gap: 24 }}>
              {visibleSections.map((section) => {
                const safeItems = filterFoodItems(
                  section.items,
                  foodPreference,
                  cuisine
                );

                return (
                  <View
                    key={section.mealType}
                    testID={`menu-section-${section.mealType}`}
                  >
                    <View className="bg-white rounded-2xl border border-stone-200 px-4 py-3 mb-3 flex-row items-center justify-between">
                      <View className="flex-row items-center">
                        <View className="w-9 h-9 rounded-xl bg-brand-100 items-center justify-center">
                          <Ionicons
                            name={section.icon}
                            size={19}
                            color={colors.primary}
                          />
                        </View>
                        <View className="ml-2.5">
                          <Text className="text-base font-extrabold text-stone-900">
                            {section.title}
                          </Text>
                          <View className="flex-row items-center mt-0.5">
                            <Ionicons
                              name="time-outline"
                              size={12}
                              color={colors.textMuted}
                            />
                            <Text className="ml-1 text-xs text-stone-500">
                              {section.window}
                            </Text>
                          </View>
                        </View>
                      </View>
                      <Text className="text-xs font-bold text-brand-700">
                        {safeItems.length} dishes
                      </Text>
                    </View>

                    {safeItems.length === 0 ? (
                      <EmptyView
                        title={`No ${section.title.toLowerCase()} dishes found`}
                        message="Try another day or preference."
                      />
                    ) : (
                      <View style={{ gap: 12 }}>
                        {safeItems.map((item) => (
                          <FoodCard
                            key={item.id}
                            item={item}
                            variant="list"
                            onPress={() =>
                              navigation.navigate('FoodDetail', {
                                foodId: item.id,
                              })
                            }
                          />
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
