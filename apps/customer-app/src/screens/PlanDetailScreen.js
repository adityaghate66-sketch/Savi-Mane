import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { formatCurrencyINR, getISODateKey } from '@savimane/shared-utils';
import { usePreferenceStore } from '../store/usePreferenceStore';
import { useAuthStore } from '../store/useAuthStore';
import { useUserStore } from '../store/useUserStore';
import { usePlanDetail } from '../hooks/usePlanQueries';
import { isBackendEnabled } from '../config/apiConfig';
import { syncPreferencesToServer } from '../services/accountSync';
import { createSubscription } from '../services/subscriptionService';
import { payForSubscription } from '../services/checkoutService';
import { describePaymentError } from '../services/razorpayCheckout';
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
  const profile = useUserStore((state) => state.profile);
  const addresses = useUserStore((state) => state.addresses);
  const selectedAddressId = useUserStore((state) => state.selectedAddressId);
  const queryClient = useQueryClient();

  const backendEnabled = isBackendEnabled();
  const liveCheckout = isAuthenticated && backendEnabled;

  const { data: plan, isLoading, isError, error, refetch } =
    usePlanDetail(planId);

  const [showCheckoutNote, setShowCheckoutNote] = useState(false);
  const [pendingSub, setPendingSub] = useState(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutStage, setCheckoutStage] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutSuccess, setCheckoutSuccess] = useState('');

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
    syncPreferencesToServer();
  };

  const selectedAddress =
    addresses.find((addr) => addr.id === selectedAddressId) || addresses[0];
  const startDate = getISODateKey(new Date());

  const handleCheckout = async () => {
    if (checkoutBusy) return;
    setCheckoutError('');
    setCheckoutSuccess('');

    if (!backendEnabled) {
      setShowCheckoutNote(true);
      return;
    }
    if (!selectedAddress) {
      setCheckoutError(
        'Add a delivery address before subscribing. Nothing was charged.'
      );
      return;
    }
    if (!plan?.id) return;

    setCheckoutBusy(true);
    try {
      let subscription = pendingSub;
      if (!subscription) {
        setCheckoutStage('Saving your PENDING subscription…');
        // Make sure the server has the same dietary preference selected here.
        await syncPreferencesToServer();
        subscription = await createSubscription({
          planId: plan.id,
          startDate,
          addressId: selectedAddress.id,
        });
        setPendingSub(subscription);
        queryClient.invalidateQueries({ queryKey: ['subscriptions'] });
      }
      if (subscription.status !== 'PENDING' && subscription.status !== undefined) {
        throw new Error(
          `This subscription is already ${String(subscription.status).toLowerCase()} and cannot be paid again.`
        );
      }

      setCheckoutStage('Opening secure Razorpay Checkout…');
      const { verification } = await payForSubscription({
        subscription: { ...subscription, planName: plan.name },
        prefill: {
          name: profile?.name && profile.name !== 'Guest User' ? profile.name : '',
          email: profile?.email || '',
          contact: profile?.phone || '',
        },
      });
      setCheckoutStage('Confirming the verified payment with our server…');
      queryClient.invalidateQueries({ queryKey: ['subscriptions'] });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      if (!verification || !verification.success) {
        throw new Error(
          'The server could not confirm this payment. Your subscription was not activated — please check Payments or contact support.'
        );
      }
      setPendingSub(null);
      setCheckoutSuccess(
        verification.activated
          ? `Payment verified! Your ${plan.name} subscription is now ACTIVE.`
          : `Payment verified! Your ${plan.name} subscription has been updated.`
      );
    } catch (err) {
      queryClient.invalidateQueries({ queryKey: ['subscriptions'] });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      setCheckoutError(describePaymentError(err));
    } finally {
      setCheckoutBusy(false);
      setCheckoutStage('');
    }
  };

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title="Plan Details"
        subtitle={`${plan.durationDays}-day meal subscription`}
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

          {liveCheckout ? (
            <View className="mt-4" style={{ gap: 12 }}>
              <View className="bg-white rounded-3xl border border-stone-200 p-4">
                <Text className="text-base font-extrabold text-stone-900">
                  Delivery address &amp; start date
                </Text>
                {selectedAddress ? (
                  <View className="mt-3 bg-stone-50 rounded-2xl p-3.5">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-sm font-extrabold text-stone-900">
                        {selectedAddress.label}
                      </Text>
                      <Pressable
                        testID="plan-change-address-button"
                        accessibilityRole="button"
                        onPress={() => navigation.navigate('Addresses')}
                        className="bg-brand-50 rounded-full px-3 py-1"
                      >
                        <Text className="text-[11px] font-bold text-brand-800">
                          Manage addresses
                        </Text>
                      </Pressable>
                    </View>
                    <Text className="text-xs text-stone-700 mt-1.5">
                      {selectedAddress.line1}
                      {selectedAddress.line2 ? `, ${selectedAddress.line2}` : ''}
                    </Text>
                    <Text className="text-xs font-semibold text-stone-800 mt-0.5">
                      {selectedAddress.city} – {selectedAddress.pincode}
                    </Text>
                  </View>
                ) : (
                  <View
                    testID="plan-address-required"
                    className="mt-3 bg-amber-50 border border-amber-200 rounded-2xl p-3.5"
                  >
                    <Text className="text-xs font-bold text-amber-900">
                      Add a delivery address before subscribing.
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => navigation.navigate('Addresses')}
                      className="mt-2.5 bg-brand-800 rounded-xl py-2.5 items-center"
                    >
                      <Text className="text-xs font-bold text-white">
                        Add delivery address
                      </Text>
                    </Pressable>
                  </View>
                )}
                <Text className="text-xs text-stone-600 mt-3">
                  Start date: <Text className="font-bold">{startDate}</Text> ·{' '}
                  {plan.durationDays} days · {formatCurrencyINR(plan.monthlyPrice)}
                </Text>
                <Text className="text-[11px] text-stone-500 mt-1 leading-4">
                  Your subscription is created as PENDING. It only becomes ACTIVE
                  after Razorpay payment is verified and captured on our server.
                </Text>
              </View>

              {checkoutSuccess ? (
                <View
                  testID="plan-checkout-success"
                  className="bg-green-50 border border-green-300 rounded-3xl p-4"
                >
                  <View className="flex-row items-center">
                    <Ionicons
                      name="checkmark-circle"
                      size={20}
                      color={colors.primary}
                    />
                    <Text className="ml-2 flex-1 text-sm font-extrabold text-green-900">
                      {checkoutSuccess}
                    </Text>
                  </View>
                  <Pressable
                    testID="plan-checkout-view-subscriptions"
                    accessibilityRole="button"
                    onPress={() => navigation.navigate('Subscriptions')}
                    className="mt-3 bg-brand-800 rounded-xl py-2.5 items-center"
                  >
                    <Text className="text-xs font-bold text-white">
                      View my subscriptions
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  testID="plan-checkout-button"
                  accessibilityRole="button"
                  disabled={checkoutBusy}
                  onPress={handleCheckout}
                  className={`rounded-2xl py-4 items-center flex-row justify-center ${
                    checkoutBusy ? 'bg-brand-600' : 'bg-brand-800'
                  }`}
                >
                  {checkoutBusy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons
                      name="shield-checkmark-outline"
                      size={18}
                      color="#FFFFFF"
                    />
                  )}
                  <Text className="ml-2 text-base font-bold text-white">
                    {checkoutBusy
                      ? 'Processing…'
                      : pendingSub
                        ? `Retry payment · ${formatCurrencyINR(plan.monthlyPrice)}`
                        : `Subscribe & Pay · ${formatCurrencyINR(plan.monthlyPrice)}`}
                  </Text>
                </Pressable>
              )}

              {checkoutBusy && checkoutStage ? (
                <Text
                  testID="plan-checkout-stage"
                  className="text-xs text-stone-600 text-center"
                >
                  {checkoutStage}
                </Text>
              ) : null}

              {checkoutError ? (
                <View
                  testID="plan-checkout-error"
                  className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5"
                >
                  <Text className="text-xs font-bold text-amber-900">
                    {checkoutError}
                  </Text>
                  {pendingSub ? (
                    <Pressable
                      testID="plan-checkout-pending-link"
                      accessibilityRole="button"
                      onPress={() => navigation.navigate('Subscriptions')}
                      className="mt-2.5 self-start bg-white border border-amber-300 rounded-xl px-3 py-1.5"
                    >
                      <Text className="text-[11px] font-bold text-amber-900">
                        View pending subscription
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              {pendingSub && !checkoutBusy && !checkoutSuccess ? (
                <Text className="text-[11px] text-stone-500 text-center">
                  Subscription {String(pendingSub.id).slice(0, 8)}… is saved as
                  PENDING. No charge happens until Razorpay confirms payment.
                </Text>
              ) : null}
            </View>
          ) : (
            <>
              {/* Honest checkout explanation — never fake payments */}
              <View className="bg-amber-50 border border-amber-200 rounded-3xl p-4 mt-4">
                <View className="flex-row items-center">
                  <Ionicons
                    name="lock-closed-outline"
                    size={18}
                    color={colors.accent}
                  />
                  <Text className="ml-2 text-sm font-extrabold text-amber-900">
                    {isAuthenticated
                      ? 'Backend is not connected in this build'
                      : 'Sign in to subscribe with Razorpay'}
                  </Text>
                </View>
                <Text className="text-xs text-amber-900/80 mt-1.5 leading-4">
                  {isAuthenticated
                    ? 'Live subscriptions and server-verified Razorpay payments need EXPO_PUBLIC_API_BASE_URL pointing at the SaviMane API. We never fake a payment — nothing is charged while the backend is disconnected.'
                    : 'Subscriptions are created on our server and activate only after a Razorpay payment is verified server-side. Log in to continue; guest checkout never charges anything.'}
                </Text>
              </View>

              <Pressable
                testID="plan-checkout-button"
                accessibilityRole="button"
                onPress={() => {
                  if (liveCheckout) {
                    handleCheckout();
                    return;
                  }
                  setShowCheckoutNote(true);
                }}
                className="mt-4 bg-brand-800 rounded-2xl py-4 items-center flex-row justify-center"
              >
                <Ionicons
                  name="shield-checkmark-outline"
                  size={18}
                  color="#FFFFFF"
                />
                <Text className="ml-2 text-base font-bold text-white">
                  {isAuthenticated
                    ? 'Subscribe · Backend setup needed'
                    : 'Subscribe · Login required'}
                </Text>
              </Pressable>

              {showCheckoutNote ? (
                <View
                  testID="checkout-honesty-note"
                  className="mt-3 bg-white border border-stone-300 rounded-2xl p-4"
                >
                  <Text className="text-sm font-bold text-stone-900">
                    {isAuthenticated
                      ? 'Backend not connected — nothing was charged.'
                      : 'Payment is not connected for guests — by design.'}
                  </Text>
                  <Text className="text-xs text-stone-600 mt-1 leading-4">
                    {isAuthenticated
                      ? 'Nothing was charged and no fake order was created. Set EXPO_PUBLIC_API_BASE_URL and sign in to create a PENDING subscription and pay with server-verified Razorpay Checkout.'
                      : 'Nothing was charged and no fake order was created. Log in with a real account to create a PENDING subscription and pay through server-verified Razorpay Checkout.'}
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
            </>
          )}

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
