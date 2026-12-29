import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { formatDate, getISODateKey } from '@savimane/shared-utils';
import { usePreferenceStore } from '../store/usePreferenceStore';
import { useUserStore } from '../store/useUserStore';
import { useAuthStore } from '../store/useAuthStore';
import { isBackendEnabled } from '../config/apiConfig';
import { useDailyMenu } from '../hooks/useMenuQueries';
import { useSocket } from '../hooks/useSocket';
import { useSubscriptions, useOrders } from '../hooks/useSubscriptionQueries';
import { useAddressMutations } from '../hooks/useAccountQueries';
import { filterFoodItems, getCombinationLabel } from '../utils/menuFilters';
import { sampleSubscription } from '../data/sampleProfile';
import PreferenceSelector from '../components/PreferenceSelector';
import FoodCard from '../components/FoodCard';
import DeliveryTracker from '../components/DeliveryTracker';
import SectionHeader from '../components/SectionHeader';
import { LoadingView, ErrorView } from '../components/StateViews';
import { colors } from '../theme/colors';

export default function HomeScreen({ navigation }) {
  const foodPreference = usePreferenceStore((state) => state.foodPreference);
  const cuisine = usePreferenceStore((state) => state.cuisine);

  const profile = useUserStore((state) => state.profile);
  const isAuthenticated = useAuthStore(
    (state) => state.status === 'authenticated'
  );
  const addresses = useUserStore((state) => state.addresses);
  const selectedAddressId = useUserStore((state) => state.selectedAddressId);
  const selectAddressLocal = useUserStore((state) => state.selectAddress);

  const backendEnabled = isBackendEnabled();
  const live = isAuthenticated && backendEnabled;
  const today = getISODateKey(new Date());

  const [addressPickerOpen, setAddressPickerOpen] = useState(false);
  const [addressError, setAddressError] = useState('');

  const {
    data: todayMenu,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useDailyMenu(0);

  const subscriptionsQuery = useSubscriptions({ enabled: live });
  const ordersQuery = useOrders(today, { enabled: live });
  const { selectAddress: selectAddressServer } = useAddressMutations();

  const refetchOrders = ordersQuery.refetch;
  const handleRealtimeUpdate = useCallback(() => {
    if (live) refetchOrders();
  }, [live, refetchOrders]);

  // Socket.IO for real-time order status and tracking.
  const { joinOrderRoom, leaveOrderRoom } = useSocket({
    onOrderStatus: handleRealtimeUpdate,
    onTrackingUpdate: handleRealtimeUpdate,
  });

  const realOrders = live ? ordersQuery.data || [] : [];
  // Stable string key avoids re-subscribing on every render from a fresh array.
  const orderIdsKey = realOrders.map((order) => order.id).join(',');
  useEffect(() => {
    if (!live || !orderIdsKey) return undefined;
    const ids = orderIdsKey.split(',');
    ids.forEach((id) => joinOrderRoom(id));
    return () => ids.forEach((id) => leaveOrderRoom(id));
  }, [live, orderIdsKey, joinOrderRoom, leaveOrderRoom]);

  const firstName = (profile?.name || 'Foodie').split(' ')[0];
  const selectedAddress =
    addresses.find((addr) => addr.id === selectedAddressId) || addresses[0];

  const combinationLabel = getCombinationLabel(foodPreference, cuisine);
  const daysUsed = sampleSubscription.totalDays - sampleSubscription.daysRemaining;
  const sampleProgressPercent = Math.round(
    (daysUsed / sampleSubscription.totalDays) * 100
  );

  const subscriptions = live ? subscriptionsQuery.data || [] : [];
  const activeSubscription = subscriptions.find((sub) => sub.status === 'ACTIVE');
  const pendingSubscription = subscriptions.find((sub) => sub.status === 'PENDING');
  const featuredSubscription =
    activeSubscription || pendingSubscription || subscriptions[0] || null;
  const liveSubscriptionTitle = activeSubscription
    ? activeSubscription.planName || 'Active plan'
    : pendingSubscription
      ? pendingSubscription.planName || 'Pending plan'
      : 'No active subscription';
  const liveSubscriptionNote = activeSubscription
    ? 'Active · meals scheduled daily'
    : pendingSubscription
      ? 'Payment pending · pay to activate'
      : 'Choose a plan to start your meal subscription';
  const liveProgressPercent =
    activeSubscription && activeSubscription.totalMeals > 0
      ? Math.round(
          (activeSubscription.mealsDelivered / activeSubscription.totalMeals) * 100
        )
      : 0;

  const handleSelectAddress = async (addressId) => {
    setAddressPickerOpen(false);
    if (!live) {
      selectAddressLocal(addressId);
      return;
    }
    setAddressError('');
    try {
      await selectAddressServer.mutateAsync(addressId);
    } catch (err) {
      setAddressError(
        err?.message || 'Could not update your delivery address. Please try again.'
      );
    }
  };

  const handleRefresh = () => {
    refetch();
    if (live) {
      subscriptionsQuery.refetch();
      ordersQuery.refetch();
    }
  };

  const isRefreshing = Boolean(
    (isRefetching && !isLoading) ||
      (live && (subscriptionsQuery.isRefetching || ordersQuery.isRefetching))
  );

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-cream">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
          />
        }
      >
        {/* Compact brand bar with today's date and support shortcut */}
        <View className="px-4 pt-2 pb-3 flex-row items-center justify-between">
          <View className="flex-row items-center flex-1 pr-2">
            <View className="w-11 h-11 rounded-2xl bg-brand-800 items-center justify-center">
              <Ionicons name="leaf" size={24} color="#FEF3C7" />
            </View>
            <View className="ml-2.5 flex-1">
              <Text className="text-xl font-extrabold text-brand-900 tracking-tight">
                SaviMane
              </Text>
              <Text className="text-[11px] font-medium text-stone-500">
                {formatDate(new Date())}
              </Text>
            </View>
          </View>
          <View className="flex-row items-center" style={{ gap: 8 }}>
            {isAuthenticated ? (
              <Pressable
                testID="home-account-button"
                accessibilityRole="button"
                accessibilityLabel="Open your profile"
                onPress={() => navigation.navigate('ProfileTab')}
                className="h-10 px-3 rounded-full bg-brand-50 border border-brand-200 flex-row items-center"
              >
                <Ionicons
                  name="person-circle"
                  size={20}
                  color={colors.primary}
                />
                <Text className="ml-1.5 text-xs font-bold text-brand-800">
                  Account
                </Text>
              </Pressable>
            ) : (
              <Pressable
                testID="home-login-button"
                accessibilityRole="button"
                onPress={() =>
                  navigation.navigate('Login', { returnTo: 'HomeTab' })
                }
                className="h-10 px-3.5 rounded-full bg-brand-800 flex-row items-center"
              >
                <Ionicons name="log-in-outline" size={16} color="#FFFFFF" />
                <Text className="ml-1.5 text-xs font-bold text-white">
                  Log in
                </Text>
              </Pressable>
            )}
            <Pressable
              testID="home-support-icon-button"
              accessibilityRole="button"
              accessibilityLabel="Customer support"
              onPress={() => navigation.navigate('Support')}
              className="w-10 h-10 rounded-full bg-white border border-stone-200 items-center justify-center"
            >
              <Ionicons
                name="headset-outline"
                size={20}
                color={colors.primary}
              />
            </Pressable>
          </View>
        </View>

        <View className="px-4">
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-1 pr-2">
              <Text className="text-lg font-bold text-stone-800">
                Hello, {firstName}
              </Text>
              <Text className="text-xs text-stone-500">
                What’s cooking in your kitchen today?
              </Text>
            </View>
            <View
              className={`rounded-full px-2.5 py-1 ${
                live ? 'bg-green-100' : 'bg-amber-100'
              }`}
            >
              <Text
                className={`text-[10px] font-bold ${
                  live ? 'text-green-800' : 'text-amber-800'
                }`}
              >
                {live
                  ? 'LIVE ACCOUNT'
                  : isAuthenticated
                    ? 'FIREBASE AUTH'
                    : 'BROWSING AS GUEST'}
              </Text>
            </View>
          </View>

          {/* 1. Food preference selector is ALWAYS at the very top */}
          <View testID="home-preference-top">
            <PreferenceSelector />
          </View>

          {/* 2. Subscription status: live account data OR clearly-labelled sample */}
          <View
            testID="subscription-status-card"
            className="bg-white rounded-3xl border border-stone-200 p-4 mt-4"
            style={{
              shadowColor: '#000',
              shadowOpacity: 0.04,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 3 },
              elevation: 2,
            }}
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center">
                <Ionicons
                  name="card-outline"
                  size={19}
                  color={colors.primary}
                />
                <Text className="ml-2 text-base font-extrabold text-stone-900">
                  Subscription status
                </Text>
              </View>
              {live ? (
                <View
                  className={`rounded-full px-2.5 py-0.5 ${
                    activeSubscription
                      ? 'bg-green-100'
                      : pendingSubscription
                        ? 'bg-amber-100'
                        : 'bg-stone-100'
                  }`}
                >
                  <Text
                    className={`text-[10px] font-bold ${
                      activeSubscription
                        ? 'text-green-800'
                        : pendingSubscription
                          ? 'text-amber-800'
                          : 'text-stone-700'
                    }`}
                  >
                    {activeSubscription
                      ? 'ACTIVE'
                      : pendingSubscription
                        ? 'PENDING'
                        : 'NO PLAN'}
                  </Text>
                </View>
              ) : (
                <View className="bg-amber-100 rounded-full px-2.5 py-0.5">
                  <Text className="text-[10px] font-bold text-amber-800">
                    SAMPLE DATA
                  </Text>
                </View>
              )}
            </View>

            {live ? (
              subscriptionsQuery.isLoading ? (
                <View className="mt-3 flex-row items-center">
                  <Text className="text-xs text-stone-500">
                    Loading your subscriptions…
                  </Text>
                </View>
              ) : (
                <>
                  <View className="flex-row items-center justify-between mt-3">
                    <View className="flex-1 pr-2">
                      <Text className="text-lg font-extrabold text-brand-900">
                        {liveSubscriptionTitle}
                      </Text>
                      <View className="flex-row items-center mt-1">
                        <View
                          className={`w-2 h-2 rounded-full mr-1.5 ${
                            activeSubscription
                              ? 'bg-green-500'
                              : pendingSubscription
                                ? 'bg-amber-500'
                                : 'bg-stone-400'
                          }`}
                        />
                        <Text className="text-xs font-bold text-stone-700">
                          {subscriptionsQuery.isError
                            ? 'Could not refresh subscription'
                            : liveSubscriptionNote}
                        </Text>
                      </View>
                    </View>
                    <Pressable
                      testID="home-view-plans-button"
                      accessibilityRole="button"
                      onPress={() => navigation.navigate('PlansTab')}
                      className="bg-brand-50 rounded-xl px-3 py-2 flex-row items-center"
                    >
                      <Text className="text-xs font-bold text-brand-800 mr-1">
                        View plans
                      </Text>
                      <Ionicons
                        name="chevron-forward"
                        size={14}
                        color={colors.primary}
                      />
                    </Pressable>
                  </View>

                  {activeSubscription ? (
                    <View className="mt-4">
                      <View className="flex-row justify-between mb-1.5">
                        <Text className="text-xs font-semibold text-stone-600">
                          {activeSubscription.mealsDelivered} of{' '}
                          {activeSubscription.totalMeals} meals delivered
                        </Text>
                        <Text className="text-xs font-semibold text-stone-600">
                          {activeSubscription.startDate} –{' '}
                          {activeSubscription.endDate}
                        </Text>
                      </View>
                      <View className="h-2.5 bg-stone-100 rounded-full overflow-hidden">
                        <View
                          className="h-full bg-brand-600 rounded-full"
                          style={{ width: `${liveProgressPercent}%` }}
                        />
                      </View>
                      <Pressable
                        testID="home-manage-subscriptions-button"
                        accessibilityRole="button"
                        onPress={() => navigation.navigate('Subscriptions')}
                        className="mt-3 self-start bg-brand-50 rounded-xl px-3 py-1.5"
                      >
                        <Text className="text-xs font-bold text-brand-800">
                          Manage subscriptions
                        </Text>
                      </Pressable>
                    </View>
                  ) : pendingSubscription ? (
                    <Pressable
                      testID="home-pay-pending-button"
                      accessibilityRole="button"
                      onPress={() => navigation.navigate('Subscriptions')}
                      className="mt-3 bg-brand-800 rounded-xl py-2.5 items-center"
                    >
                      <Text className="text-xs font-bold text-white">
                        Pay now to activate
                      </Text>
                    </Pressable>
                  ) : (
                    <Text className="text-xs text-stone-500 mt-2 leading-4">
                      Subscribe to a plan and pay through Razorpay. Plans activate
                      only after server-side payment verification.
                    </Text>
                  )}
                </>
              )
            ) : (
              <>
                <View className="flex-row items-center justify-between mt-3">
                  <View>
                    <Text className="text-lg font-extrabold text-brand-900">
                      {sampleSubscription.planName}
                    </Text>
                    <View className="flex-row items-center mt-1">
                      <View className="w-2 h-2 rounded-full bg-green-500 mr-1.5" />
                      <Text className="text-xs font-bold text-green-700">
                        Active (sample preview)
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    testID="home-view-plans-button"
                    accessibilityRole="button"
                    onPress={() => navigation.navigate('PlansTab')}
                    className="bg-brand-50 rounded-xl px-3 py-2 flex-row items-center"
                  >
                    <Text className="text-xs font-bold text-brand-800 mr-1">
                      View plans
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={14}
                      color={colors.primary}
                    />
                  </Pressable>
                </View>

                <View className="mt-4">
                  <View className="flex-row justify-between mb-1.5">
                    <Text className="text-xs font-semibold text-stone-600">
                      {sampleSubscription.daysRemaining} of{' '}
                      {sampleSubscription.totalDays} days remaining
                    </Text>
                    <Text className="text-xs font-semibold text-stone-600">
                      {sampleSubscription.mealsDelivered}/
                      {sampleSubscription.totalMeals} meals delivered
                    </Text>
                  </View>
                  <View className="h-2.5 bg-stone-100 rounded-full overflow-hidden">
                    <View
                      className="h-full bg-brand-600 rounded-full"
                      style={{ width: `${sampleProgressPercent}%` }}
                    />
                  </View>
                  <Text className="text-xs text-stone-500 mt-2">
                    Renews on {sampleSubscription.renewsOn} · Sample data only;
                    log in with the backend connected for your real subscription.
                  </Text>
                </View>
              </>
            )}
          </View>

          {/* 3. Delivery status with 5-stage tracker */}
          <DeliveryTracker
            orders={realOrders}
            live={live}
            loading={live && ordersQuery.isLoading}
            error={
              live && ordersQuery.isError
                ? ordersQuery.error?.message ||
                  'Could not load today’s deliveries.'
                : ''
            }
            onRetry={() => ordersQuery.refetch()}
            onOpenOrder={(orderId) =>
              navigation.navigate('OrderDetail', { orderId })
            }
          />

          {/* 4. Saved delivery address */}
          <View
            testID="saved-address-card"
            className="bg-white rounded-3xl border border-stone-200 p-4 mt-4"
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center">
                <Ionicons
                  name="location-outline"
                  size={19}
                  color={colors.primary}
                />
                <Text className="ml-2 text-base font-extrabold text-stone-900">
                  Delivery address
                </Text>
              </View>
              <View className="flex-row items-center" style={{ gap: 10 }}>
                <Pressable
                  testID="manage-addresses-button"
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('Addresses')}
                >
                  <Text className="text-xs font-bold text-brand-700">Manage</Text>
                </Pressable>
                {addresses.length > 0 ? (
                  <Pressable
                    testID="toggle-address-picker"
                    accessibilityRole="button"
                    onPress={() => setAddressPickerOpen((open) => !open)}
                    className="flex-row items-center"
                  >
                    <Text className="text-xs font-bold text-brand-700 mr-1">
                      {addressPickerOpen ? 'Close' : 'Change'}
                    </Text>
                    <Ionicons
                      name={addressPickerOpen ? 'chevron-up' : 'chevron-down'}
                      size={14}
                      color={colors.primary}
                    />
                  </Pressable>
                ) : null}
              </View>
            </View>

            {addressError ? (
              <Text
                testID="home-address-error"
                className="text-xs text-red-600 mt-2"
              >
                {addressError}
              </Text>
            ) : null}

            {selectedAddress ? (
              <View className="mt-3 bg-stone-50 rounded-2xl p-3.5">
                <View className="flex-row items-center">
                  <View className="bg-white border border-stone-200 rounded-md px-2 py-0.5">
                    <Text className="text-xs font-bold text-stone-800">
                      {selectedAddress.label}
                    </Text>
                  </View>
                  <Text className="ml-2 text-xs text-stone-500">
                    {live && !selectedAddress.isDefault
                      ? 'Selected delivery address'
                      : 'Default delivery address'}
                  </Text>
                </View>
                <Text className="text-sm font-semibold text-stone-800 mt-2">
                  {selectedAddress.line1}
                </Text>
                <Text className="text-xs text-stone-600 mt-0.5">
                  {selectedAddress.line2}
                </Text>
                <Text className="text-xs font-bold text-stone-800 mt-1">
                  {selectedAddress.city} – {selectedAddress.pincode}
                </Text>
                <Text className="text-[11px] text-stone-500 mt-1">
                  Landmark: {selectedAddress.landmark || 'Not specified'}
                </Text>
              </View>
            ) : (
              <View className="mt-3 bg-amber-50 border border-amber-200 rounded-2xl p-3.5">
                <Text className="text-xs font-bold text-amber-900">
                  No delivery address saved yet
                </Text>
                <Text className="text-[11px] text-amber-900/80 mt-1 leading-4">
                  Add an address to receive meals and subscribe to a plan.
                </Text>
                <Pressable
                  testID="home-add-address-button"
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('Addresses')}
                  className="mt-2.5 self-start bg-brand-800 rounded-xl px-3 py-1.5"
                >
                  <Text className="text-[11px] font-bold text-white">
                    Add delivery address
                  </Text>
                </Pressable>
              </View>
            )}

            {addressPickerOpen ? (
              <View className="mt-3" style={{ gap: 8 }}>
                {addresses.map((addr) => {
                  const selected = addr.id === selectedAddress?.id;
                  return (
                    <Pressable
                      key={addr.id}
                      testID={`select-address-${addr.id}`}
                      accessibilityRole="button"
                      onPress={() => handleSelectAddress(addr.id)}
                      className={`p-3 rounded-2xl border flex-row items-center ${
                        selected
                          ? 'border-green-600 bg-green-50'
                          : 'border-stone-200 bg-white'
                      }`}
                    >
                      <Ionicons
                        name={
                          selected
                            ? 'radio-button-on'
                            : 'radio-button-off'
                        }
                        size={19}
                        color={selected ? colors.primary : '#A8A29E'}
                      />
                      <View className="ml-2.5 flex-1">
                        <Text className="text-sm font-bold text-stone-800">
                          {addr.label}
                        </Text>
                        <Text className="text-xs text-stone-600">
                          {addr.line1}, {addr.city} {addr.pincode}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>

          {/* Quick links to account history */}
          <View className="flex-row mt-4" style={{ gap: 8 }}>
            {[
              {
                label: 'Orders',
                icon: 'receipt-outline',
                screen: 'Orders',
                testID: 'home-orders-button',
              },
              {
                label: 'Subscriptions',
                icon: 'card-outline',
                screen: 'Subscriptions',
                testID: 'home-subscriptions-button',
              },
              {
                label: 'Notifications',
                icon: 'notifications-outline',
                screen: 'Notifications',
                testID: 'home-notifications-button',
              },
            ].map((link) => (
              <Pressable
                key={link.screen}
                testID={link.testID}
                accessibilityRole="button"
                onPress={() => navigation.navigate(link.screen)}
                className="flex-1 bg-white border border-stone-200 rounded-2xl py-3 items-center"
              >
                <Ionicons name={link.icon} size={19} color={colors.primary} />
                <Text className="text-[11px] font-bold text-stone-700 mt-1">
                  {link.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* 5. Today's Breakfast, Lunch and Dinner */}
          <View className="mt-6">
            <SectionHeader
              title="Today’s meals"
              subtitle={`${combinationLabel} · Breakfast, Lunch & Dinner`}
              rightLabel="Full menu"
              onRightPress={() => navigation.navigate('MenuTab')}
            />

            {isLoading ? <LoadingView label="Loading today’s fresh menu..." /> : null}

            {isError ? (
              <ErrorView
                message={error?.message}
                onRetry={() => refetch()}
              />
            ) : null}

            {!isLoading && !isError && todayMenu ? (
              <View style={{ gap: 22 }}>
                {todayMenu.sections.map((section) => {
                  // Defensive double-filter: screens never render incompatible items.
                  const safeItems = filterFoodItems(
                    section.items,
                    foodPreference,
                    cuisine
                  );

                  return (
                    <View
                      key={section.mealType}
                      testID={`home-meal-section-${section.mealType}`}
                    >
                      <View className="flex-row items-center justify-between mb-3">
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
                              Today’s {section.title}
                            </Text>
                            <Text className="text-xs text-stone-500">
                              Delivery window: {section.window}
                            </Text>
                          </View>
                        </View>
                        <View className="bg-white border border-stone-200 rounded-full px-2.5 py-1">
                          <Text className="text-[11px] font-bold text-stone-600">
                            {safeItems.length} options
                          </Text>
                        </View>
                      </View>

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
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>

          {/* 6. Customer support access */}
          <Pressable
            testID="home-support-card"
            accessibilityRole="button"
            onPress={() => navigation.navigate('Support')}
            className="mt-6 bg-brand-800 rounded-3xl p-5 flex-row items-center"
          >
            <View className="w-12 h-12 rounded-2xl bg-white/15 items-center justify-center">
              <Ionicons name="headset" size={26} color="#FEF3C7" />
            </View>
            <View className="flex-1 ml-3.5">
              <Text className="text-base font-extrabold text-white">
                Need help with your meals?
              </Text>
              <Text className="text-xs text-green-100 mt-0.5 leading-4">
                FAQs, delivery help &amp; support requests. Sample helpline: 1800-419-7272
              </Text>
            </View>
            <Ionicons name="arrow-forward" size={20} color="#FEF3C7" />
          </Pressable>

          <Text className="text-center text-[11px] text-stone-400 mt-5 leading-4">
            {live
              ? 'Signed in with Firebase · subscriptions, delivery and account data are live from the SaviMane API.'
              : isAuthenticated
                ? 'Signed in with Firebase. Backend is not connected in this build — menus, subscription and delivery cards show local sample data.'
                : 'SaviMane · Login is real Firebase Auth; menus, subscription and delivery statuses are local sample data.'}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
