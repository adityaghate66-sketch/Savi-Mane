import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatCurrencyINR } from '@savimane/shared-utils';
import { usePreferenceStore } from '../store/usePreferenceStore';
import { useAuthStore } from '../store/useAuthStore';
import { usePlanDetail } from '../hooks/usePlanQueries';
import { getCombinationLabel } from '../utils/menuFilters';
import { cuisineLabels } from '../data/menuSchedule';
import ScreenHeader from '../components/ScreenHeader';
import DietBadge from '../components/DietBadge';
import { LoadingView, ErrorView } from '../components/StateViews';
import { colors } from '../theme/colors';

export default function PlanDetailScreen({ navigation, route }) {
  const planId = route.params?.planId;
  const foodPreference = usePreferenceStore((state) => state.foodPreference);
  const cuisine = usePreferenceStore((state) => state.cuisine);
  const setFoodPreference = usePreferenceStore(
    (state) => state.setFoodPreference
  );
  const setCuisine = usePreferenceStore((state) => state.setCuisine);
  const isAuthenticated = useAuthStore(
    (state) => state.status === 'authenticated'
  );

  const { data: plan, isLoading, isError, error, refetch } =
    usePlanDetail(planId);

  const [showCheckoutNote, setShowCheckoutNote] = useState(false);

  if (!planId) {
    return (
      <View className="flex-1 bg-cream">
        <ScreenHeader title="Plan Details" />
        <ErrorView message="No plan was selected." />
      </View>
    );
  }

  if (isLoading) {
    return (
      <View className="flex-1 bg-cream">
        <ScreenHeader title="Plan Details" />
        <LoadingView label="Loading plan details..." />
      </View>
    );
  }

  if (isError || !plan) {
    return (
      <View className="flex-1 bg-cream">
        <ScreenHeader title="Plan Details" />
        <ErrorView message={error?.message} onRetry={() => refetch()} />
      </View>
    );
  }

  const matchesPreference =
    plan.diet === foodPreference && plan.cuisine === cuisine;

  const handleExplicitPreferenceSwitch = () => {
    setFoodPreference(plan.diet);
    setCuisine(plan.cuisine);
  };

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title="Plan Details"
        subtitle="30-day meal subscription · Stage 1 preview"
      />

      {!matchesPreference ? (
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <View
            testID="plan-preference-mismatch"
            className="bg-white rounded-3xl border border-stone-200 p-5 items-center"
          >
            <Ionicons
              name="swap-horizontal-outline"
              size={40}
              color={colors.accent}
            />
            <Text className="mt-3 text-lg font-extrabold text-stone-900 text-center">
              This plan belongs to a different preference
            </Text>
            <Text className="mt-2 text-sm text-stone-600 text-center leading-5">
              You opened{' '}
              <Text className="font-bold">{plan.name}</Text> (
              {getCombinationLabel(plan.diet, plan.cuisine)}), while your current
              preference is{' '}
              <Text className="font-bold">
                {getCombinationLabel(foodPreference, cuisine)}
              </Text>
              .
            </Text>
            <Text className="mt-2 text-xs text-stone-500 text-center leading-4">
              For dietary safety, details only appear after you explicitly switch
              your preference.
            </Text>

            <Pressable
              testID="switch-preference-for-plan"
              accessibilityRole="button"
              onPress={handleExplicitPreferenceSwitch}
              className="mt-5 w-full bg-brand-800 rounded-2xl py-3.5 items-center"
            >
              <Text className="text-sm font-bold text-white">
                Switch to {getCombinationLabel(plan.diet, plan.cuisine)}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate('Main', { screen: 'PlansTab' })
              }
              className="mt-3 w-full bg-stone-100 rounded-2xl py-3 items-center"
            >
              <Text className="text-sm font-bold text-stone-700">
                Back to matching plans
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        >
          <View className="bg-brand-800 rounded-3xl p-5">
            <View className="flex-row items-center justify-between">
              <View className="bg-white rounded-lg px-2.5 py-1.5">
                <DietBadge diet={plan.diet} size="sm" showLabel />
              </View>
              {plan.isPopular ? (
                <View className="bg-amber-400 rounded-full px-3 py-1">
                  <Text className="text-[10px] font-extrabold text-brand-900">
                    MOST POPULAR
                  </Text>
                </View>
              ) : null}
            </View>

            <Text className="text-xs font-bold text-green-200 uppercase tracking-widest mt-4">
              {cuisineLabels[plan.cuisine]} · Monthly plan
            </Text>
            <Text className="text-3xl font-extrabold text-white mt-1">
              {plan.name}
            </Text>
            <Text className="text-sm text-green-100 mt-1">{plan.tagline}</Text>

            <View className="flex-row items-end mt-5">
              <Text className="text-4xl font-extrabold text-white">
                {formatCurrencyINR(plan.monthlyPrice)}
              </Text>
              <Text className="text-sm text-green-100 ml-2 mb-1.5">
                / {plan.durationDays} days
              </Text>
            </View>
            <Text className="text-xs font-semibold text-amber-200 mt-1">
              That’s just ₹{plan.perMealPrice.toFixed(1)} per wholesome meal
            </Text>
          </View>

          {/* Duration & meal summary */}
          <View className="bg-white rounded-3xl border border-stone-200 p-4 mt-4">
            <Text className="text-base font-extrabold text-stone-900 mb-3">
              Duration &amp; meal details
            </Text>
            <View className="flex-row" style={{ gap: 8 }}>
              <View className="flex-1 bg-stone-50 rounded-2xl p-3 items-center">
                <Text className="text-lg font-extrabold text-brand-900">
                  {plan.durationDays}
                </Text>
                <Text className="text-[11px] text-stone-500">days duration</Text>
              </View>
              <View className="flex-1 bg-stone-50 rounded-2xl p-3 items-center">
                <Text className="text-lg font-extrabold text-brand-900">
                  {plan.totalMeals}
                </Text>
                <Text className="text-[11px] text-stone-500">total meals</Text>
              </View>
              <View className="flex-1 bg-stone-50 rounded-2xl p-3 items-center">
                <Text className="text-lg font-extrabold text-brand-900">
                  {plan.mealsPerDay}
                </Text>
                <Text className="text-[11px] text-stone-500">meals/day</Text>
              </View>
            </View>

            <View className="mt-4" style={{ gap: 9 }}>
              {plan.mealDetails.map((detail) => (
                <View key={detail} className="flex-row items-start">
                  <Ionicons
                    name="checkmark-circle"
                    size={17}
                    color={colors.primaryLight}
                    style={{ marginTop: 1 }}
                  />
                  <Text className="flex-1 ml-2 text-sm text-stone-700 leading-5">
                    {detail}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Nutrition */}
          <View className="bg-white rounded-3xl border border-stone-200 p-4 mt-4">
            <Text className="text-base font-extrabold text-stone-900">
              Daily nutrition targets
            </Text>
            <Text className="text-xs text-stone-500 mt-0.5 mb-3">
              Balanced across breakfast, lunch and dinner
            </Text>
            <View className="flex-row" style={{ gap: 8 }}>
              <View className="flex-1 bg-amber-50 rounded-2xl py-3 items-center">
                <Text className="text-base font-extrabold text-amber-900">
                  {plan.nutritionPerDay.calories}
                </Text>
                <Text className="text-[11px] text-amber-800">kcal</Text>
              </View>
              <View className="flex-1 bg-green-50 rounded-2xl py-3 items-center">
                <Text className="text-base font-extrabold text-green-900">
                  {plan.nutritionPerDay.protein}g
                </Text>
                <Text className="text-[11px] text-green-800">protein</Text>
              </View>
              <View className="flex-1 bg-stone-100 rounded-2xl py-3 items-center">
                <Text className="text-base font-extrabold text-stone-900">
                  {plan.nutritionPerDay.fiber}g
                </Text>
                <Text className="text-[11px] text-stone-600">fiber</Text>
              </View>
            </View>
          </View>

          {/* Delivery details */}
          <View className="bg-white rounded-3xl border border-stone-200 p-4 mt-4">
            <View className="flex-row items-center justify-between">
              <Text className="text-base font-extrabold text-stone-900">
                Delivery details
              </Text>
              <View className="bg-green-100 rounded-full px-2.5 py-1">
                <Text className="text-[11px] font-bold text-green-800">
                  FREE DELIVERY
                </Text>
              </View>
            </View>

            <View className="mt-3" style={{ gap: 8 }}>
              {plan.deliveryDetails.slots.map((slot) => (
                <View key={slot} className="flex-row items-center">
                  <Ionicons
                    name="time-outline"
                    size={16}
                    color={colors.primary}
                  />
                  <Text className="ml-2 text-sm text-stone-700">{slot}</Text>
                </View>
              ))}
            </View>

            <View className="mt-4 pt-3 border-t border-stone-100" style={{ gap: 6 }}>
              <Text className="text-xs text-stone-600">
                <Text className="font-bold text-stone-800">
                  Delivery radius:{' '}
                </Text>
                Within {plan.deliveryDetails.radiusKm} km of our partner kitchens
              </Text>
              <Text className="text-xs text-stone-600">
                <Text className="font-bold text-stone-800">Packaging: </Text>
                {plan.deliveryDetails.packaging}
              </Text>
            </View>
          </View>

          {/* Honest Stage 4 checkout explanation — never fake payments */}
          <View className="bg-amber-50 border border-amber-200 rounded-3xl p-4 mt-4">
            <View className="flex-row items-center">
              <Ionicons
                name="lock-closed-outline"
                size={18}
                color={colors.accent}
              />
              <Text className="ml-2 text-sm font-extrabold text-amber-900">
                {isAuthenticated
                  ? 'You are logged in — Checkout unlocks in Stage 4'
                  : 'Checkout unlocks in Stage 4'}
              </Text>
            </View>
            <Text className="text-xs text-amber-900/80 mt-1.5 leading-4">
              {isAuthenticated
                ? 'Your identity is verified with Firebase (Stage 2 complete). Payments still need backend plan records (Stage 3) and server-verified Razorpay payments (Stage 4). We never fake a payment.'
                : 'Real subscriptions require a user account (Stage 2 — ready above), backend plan records (Stage 3) and server-verified Razorpay payments (Stage 4). Log in now if you like — checkout itself stays honestly closed until Stage 4.'}
            </Text>
          </View>

          <Pressable
            testID="plan-checkout-button"
            accessibilityRole="button"
            onPress={() => setShowCheckoutNote(true)}
            className="mt-4 bg-brand-800 rounded-2xl py-4 items-center flex-row justify-center"
          >
            <Ionicons name="shield-checkmark-outline" size={18} color="#FFFFFF" />
            <Text className="ml-2 text-base font-bold text-white">
              Subscribe · Available in Stage 4
            </Text>
          </Pressable>

          {showCheckoutNote ? (
            <View
              testID="checkout-honesty-note"
              className="mt-3 bg-white border border-stone-300 rounded-2xl p-4"
            >
              <Text className="text-sm font-bold text-stone-900">
                Payment is not connected yet — by design.
              </Text>
              <Text className="text-xs text-stone-600 mt-1 leading-4">
                Nothing was charged and no fake order was created. Once Stage 4 is
                built, this button will start Razorpay Checkout and your plan will
                only activate after our backend verifies the payment signature.
              </Text>
              {!isAuthenticated ? (
                <Pressable
                  testID="plan-checkout-login-button"
                  accessibilityRole="button"
                  onPress={() =>
                    navigation.navigate('Login', { returnTo: 'PlansTab' })
                  }
                  className="mt-3 bg-brand-800 rounded-xl py-2.5 items-center"
                >
                  <Text className="text-xs font-bold text-white">
                    Log in with Phone OTP or Google
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={() =>
              navigation.navigate('Main', { screen: 'MenuTab' })
            }
            className="mt-3 bg-white border border-stone-300 rounded-2xl py-3.5 items-center"
          >
            <Text className="text-sm font-bold text-brand-800">
              Preview dishes in this menu first
            </Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}
