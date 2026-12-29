import React from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatCurrencyINR } from '@savimane/shared-utils';
import { useAuthStore } from '../store/useAuthStore';
import { isBackendEnabled } from '../config/apiConfig';
import { useOrders } from '../hooks/useSubscriptionQueries';
import {
  getOrderStatusMeta,
  formatDateTime,
} from '../utils/orderStatus';
import { MEAL_TITLES } from '../data/menuSchedule';
import ScreenHeader from '../components/ScreenHeader';
import { LoadingView, ErrorView, EmptyView } from '../components/StateViews';
import { colors } from '../theme/colors';

function orderItemsSummary(order) {
  const items = order?.items || [];
  if (items.length === 0) return 'No items recorded';
  return items.map((item) => item.name || 'Dish').join(', ');
}

export default function OrdersScreen({ navigation }) {
  const isAuthenticated = useAuthStore(
    (state) => state.status === 'authenticated'
  );
  const backendEnabled = isBackendEnabled();
  const live = isAuthenticated && backendEnabled;

  const {
    data: orders,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useOrders(undefined, { enabled: live });

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title="My Orders"
        subtitle="Every meal delivery from your subscriptions"
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
        refreshControl={
          live ? (
            <RefreshControl
              refreshing={Boolean(isRefetching && !isLoading)}
              onRefresh={() => refetch()}
              tintColor={colors.primary}
            />
          ) : undefined
        }
      >
        {!isAuthenticated ? (
          <View>
            <Text className="text-sm text-stone-600 leading-5">
              Log in to see your real meal orders and track deliveries.
            </Text>
            <Pressable
              testID="orders-login-button"
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate('Login', { returnTo: 'HomeTab' })
              }
              className="mt-3 bg-brand-800 rounded-xl py-3 items-center flex-row justify-center"
            >
              <Ionicons name="log-in-outline" size={16} color="#FFFFFF" />
              <Text className="ml-1.5 text-sm font-bold text-white">Log in</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Main', { screen: 'HomeTab' })}
              className="mt-3 bg-white border border-stone-300 rounded-xl py-3 items-center"
            >
              <Text className="text-sm font-bold text-brand-800">
                Back to Home
              </Text>
            </Pressable>
          </View>
        ) : !backendEnabled ? (
          <View
            testID="orders-backend-disabled"
            className="bg-amber-50 border border-amber-200 rounded-3xl p-4"
          >
            <Text className="text-sm font-extrabold text-amber-900">
              Backend is not connected in this build
            </Text>
            <Text className="text-xs text-amber-900/80 mt-1.5 leading-4">
              Live orders and tracking need EXPO_PUBLIC_API_BASE_URL pointing at
              the SaviMane API. No sample orders are shown here because nothing
              has been ordered yet.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Main', { screen: 'PlansTab' })}
              className="mt-3 bg-brand-800 rounded-xl py-2.5 items-center"
            >
              <Text className="text-xs font-bold text-white">Browse plans</Text>
            </Pressable>
          </View>
        ) : isLoading ? (
          <LoadingView label="Loading your orders..." />
        ) : isError ? (
          <ErrorView message={error?.message} onRetry={() => refetch()} />
        ) : !orders || orders.length === 0 ? (
          <EmptyView
            title="No orders yet"
            message="Once an ACTIVE subscription generates a daily meal, your order and live tracking will appear here."
          />
        ) : (
          <>
            <Text className="text-xs text-stone-500 mb-1">
              {orders.length} order{orders.length === 1 ? '' : 's'} · sorted by
              newest first
            </Text>
            {orders.map((order) => {
              const meta = getOrderStatusMeta(order.status);
              return (
                <Pressable
                  key={order.id}
                  testID={`order-card-${order.id}`}
                  accessibilityRole="button"
                  onPress={() =>
                    navigation.navigate('OrderDetail', { orderId: order.id })
                  }
                  className="bg-white rounded-3xl border border-stone-200 p-4 mt-3"
                >
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center flex-1 pr-2">
                      <Ionicons
                        name="receipt-outline"
                        size={19}
                        color={colors.primary}
                      />
                      <Text className="ml-2 text-base font-extrabold text-stone-900 flex-1">
                        {MEAL_TITLES[order.mealType] || order.mealType} ·{' '}
                        {order.orderDate}
                      </Text>
                    </View>
                    <View
                      className={`${meta.badgeClass} rounded-full px-2.5 py-0.5`}
                    >
                      <Text
                        testID={`order-status-${order.id}`}
                        className={`text-[10px] font-bold ${meta.textClass}`}
                      >
                        {meta.label}
                      </Text>
                    </View>
                  </View>

                  <Text className="text-xs text-stone-600 mt-2 leading-4">
                    {orderItemsSummary(order)}
                  </Text>
                  {order.addressSnapshot?.label ? (
                    <View className="flex-row items-center mt-1.5">
                      <Ionicons
                        name="location-outline"
                        size={13}
                        color={colors.textMuted}
                      />
                      <Text className="ml-1 text-[11px] text-stone-500">
                        {order.addressSnapshot.label}
                        {order.addressSnapshot.city
                          ? `, ${order.addressSnapshot.city}`
                          : ''}
                      </Text>
                    </View>
                  ) : null}

                  <View className="flex-row items-center justify-between mt-3 pt-2.5 border-t border-stone-100">
                    <Text className="text-[11px] text-stone-500">
                      {formatDateTime(order.createdAt)}
                    </Text>
                    <View className="flex-row items-center">
                      <Text className="text-xs font-bold text-stone-700 mr-1.5">
                        {formatCurrencyINR(order.totalAmount)}
                      </Text>
                      <Ionicons
                        name="chevron-forward"
                        size={15}
                        color={colors.textMuted}
                      />
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </>
        )}
      </ScrollView>
    </View>
  );
}
