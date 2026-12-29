import React, { useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MEAL_TYPES } from '@savimane/constants';
import { sampleDeliveriesByMeal } from '../data/sampleProfile';
import { MEAL_TITLES } from '../data/menuSchedule';
import {
  DELIVERY_STEPS as LIVE_DELIVERY_STEPS,
  getOrderStatusMeta,
  getTrackingStepIndex,
  getDeliveryHeadline,
} from '../utils/orderStatus';
import { colors } from '../theme/colors';

// Labels for the guest sample timeline (kept in sync with DELIVERY_STEPS util).
const DELIVERY_STEPS = [
  'Order prepared',
  'Accepted by staff',
  'Picked up',
  'Out for delivery',
  'Delivered',
];

const MEAL_TABS = [
  { value: MEAL_TYPES.BREAKFAST, icon: 'sunny-outline' },
  { value: MEAL_TYPES.LUNCH, icon: 'partly-sunny-outline' },
  { value: MEAL_TYPES.DINNER, icon: 'moon-outline' },
];

/**
 * Delivery status card for Breakfast, Lunch and Dinner.
 * - Guest/offline mode: clearly-labelled sample timeline.
 * - Live mode: real orders for today from the backend, mapped onto the same
 *   5-step delivery tracker (updates via Socket.IO + React Query refresh).
 */
export default function DeliveryTracker({
  orders = [],
  live = false,
  loading = false,
  error = '',
  onRetry,
  onOpenOrder,
}) {
  const [selectedMeal, setSelectedMeal] = useState(MEAL_TYPES.LUNCH);

  const sampleDelivery = sampleDeliveriesByMeal[selectedMeal];
  const liveOrder = live
    ? (orders || []).find((order) => order.mealType === selectedMeal)
    : null;

  const statusMeta = liveOrder ? getOrderStatusMeta(liveOrder.status) : null;
  // Guest/sample mode uses the sample timeline step; live mode mirrors the
  // real order status (or -1 when no order is scheduled for that meal).
  const currentIndex = live
    ? liveOrder
      ? getTrackingStepIndex(liveOrder.status)
      : -1
    : sampleDelivery?.currentStepIndex ?? 0;
  const isStopped = liveOrder
    ? liveOrder.status === 'CANCELLED' || liveOrder.status === 'FAILED'
    : false;

  const headline = live
    ? liveOrder
      ? getDeliveryHeadline(liveOrder.status, liveOrder.deliveredAt)
      : `No ${MEAL_TITLES[selectedMeal]} order scheduled`
    : sampleDelivery.eta;

  const currentStageLabel = live
    ? liveOrder
      ? statusMeta.label
      : 'Not scheduled'
    : DELIVERY_STEPS[currentIndex];

  return (
    <View
      testID="delivery-status-card"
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
          <Ionicons name="bicycle-outline" size={20} color={colors.primary} />
          <Text className="ml-2 text-base font-extrabold text-stone-900">
            Delivery status
          </Text>
        </View>
        <View
          className={`rounded-full px-2.5 py-0.5 ${
            live ? 'bg-green-100' : 'bg-amber-100'
          }`}
        >
          <Text
            className={`text-[10px] font-bold ${
              live ? 'text-green-800' : 'text-amber-800'
            }`}
          >
            {live ? 'LIVE' : 'SAMPLE DATA'}
          </Text>
        </View>
      </View>

      <View className="flex-row bg-stone-100 rounded-2xl p-1 mt-3.5">
        {MEAL_TABS.map((tab) => {
          const active = selectedMeal === tab.value;
          return (
            <Pressable
              key={tab.value}
              testID={`delivery-meal-${tab.value}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setSelectedMeal(tab.value)}
              className={`flex-1 flex-row items-center justify-center py-2 rounded-xl ${
                active ? 'bg-white' : ''
              }`}
              style={
                active
                  ? {
                      shadowColor: '#000',
                      shadowOpacity: 0.06,
                      shadowRadius: 4,
                      elevation: 1,
                    }
                  : null
              }
            >
              <Ionicons
                name={tab.icon}
                size={15}
                color={active ? colors.primary : colors.textMuted}
              />
              <Text
                className={`ml-1.5 text-xs font-bold ${
                  active ? 'text-brand-800' : 'text-stone-500'
                }`}
              >
                {MEAL_TITLES[tab.value]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {live && loading ? (
        <View className="mt-4 flex-row items-center justify-center py-4">
          <ActivityIndicator size="small" color={colors.primary} />
          <Text className="ml-2 text-xs text-stone-600">
            Loading today’s deliveries…
          </Text>
        </View>
      ) : null}

      {live && error ? (
        <View className="mt-3 bg-red-50 border border-red-200 rounded-2xl p-3">
          <Text className="text-xs text-red-700">{error}</Text>
          {onRetry ? (
            <Pressable
              testID="delivery-retry-button"
              accessibilityRole="button"
              onPress={onRetry}
              className="mt-2 self-start bg-brand-800 rounded-lg px-3 py-1.5"
            >
              <Text className="text-[11px] font-bold text-white">Try again</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {(!live || (!loading && !error)) && (
        <>
          <View className="mt-4 flex-row items-center justify-between bg-brand-50 rounded-2xl px-3.5 py-3">
            <View className="flex-1 pr-2">
              <Text
                testID="delivery-eta"
                className="text-base font-extrabold text-brand-900"
              >
                {headline}
              </Text>
              <Text className="text-xs text-stone-600 mt-0.5">
                Current stage:{' '}
                <Text testID="delivery-current-stage" className="font-bold">
                  {currentStageLabel}
                </Text>
              </Text>
            </View>
            {!live || liveOrder ? (
              <View className="bg-brand-800 rounded-full px-2.5 py-1">
                <Text className="text-[11px] font-bold text-white">
                  {live && liveOrder && isStopped
                    ? '—'
                    : `${currentIndex + 1}/${LIVE_DELIVERY_STEPS.length}`}
                </Text>
              </View>
            ) : null}
          </View>

          {live && liveOrder && isStopped ? (
            <View className="mt-3 bg-red-50 border border-red-200 rounded-2xl p-3">
              <Text className="text-xs font-bold text-red-700">
                {liveOrder.status === 'CANCELLED'
                  ? 'This order was cancelled. No delivery is scheduled.'
                  : 'The delivery partner could not complete this delivery. Please contact support if you need help.'}
              </Text>
            </View>
          ) : null}

          {!live || liveOrder ? (
            <View className="mt-3.5" style={{ gap: 8 }}>
              {LIVE_DELIVERY_STEPS.map((step, index) => {
                const done = !isStopped && index < currentIndex;
                const current = !isStopped && index === currentIndex;
                const iconName = done
                  ? 'checkmark-circle'
                  : current
                    ? 'radio-button-on'
                    : 'ellipse-outline';
                const iconColor = done || current ? colors.primary : '#D6D3D1';
                return (
                  <View
                    key={step}
                    className="flex-row items-center"
                    style={{ opacity: done || current ? 1 : 0.65 }}
                  >
                    <Ionicons name={iconName} size={19} color={iconColor} />
                    <Text
                      className={`ml-2.5 text-sm ${
                        current
                          ? 'font-extrabold text-brand-900'
                          : done
                            ? 'font-semibold text-stone-800'
                            : 'font-medium text-stone-500'
                      }`}
                    >
                      {step}
                    </Text>
                    {current ? (
                      <View className="ml-2 bg-green-100 rounded-full px-2 py-0.5">
                        <Text className="text-[10px] font-bold text-green-800">
                          NOW
                        </Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : (
            <Text className="mt-3 text-xs text-stone-500 leading-5">
              Orders appear here once your ACTIVE subscription generates today’s
              meal schedule.
            </Text>
          )}

          {live && liveOrder ? (
            <View className="mt-4 pt-3 border-t border-stone-100">
              <View className="flex-row items-center justify-between">
                <View className="flex-row items-center flex-1 pr-2">
                  <Ionicons
                    name="location-outline"
                    size={18}
                    color={colors.accent}
                  />
                  <Text
                    numberOfLines={1}
                    className="ml-1.5 text-xs font-semibold text-stone-700 flex-1"
                  >
                    {liveOrder.addressSnapshot?.label
                      ? `${liveOrder.addressSnapshot.label}, ${liveOrder.addressSnapshot.city || ''}`
                      : 'Delivery address saved on order'}
                  </Text>
                </View>
                {onOpenOrder ? (
                  <Pressable
                    testID="delivery-open-order-button"
                    accessibilityRole="button"
                    onPress={() => onOpenOrder(liveOrder.id)}
                    className="bg-brand-800 rounded-xl px-3 py-1.5"
                  >
                    <Text className="text-[11px] font-bold text-white">
                      Track order
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <Text className="text-[11px] text-stone-400 mt-2">
                Live updates arrive over Socket.IO. Pull to refresh anytime.
              </Text>
            </View>
          ) : null}

          {!live ? (
            <>
              <View className="flex-row items-center justify-between mt-4 pt-3 border-t border-stone-100">
                <View className="flex-row items-center">
                  <Ionicons
                    name="person-circle-outline"
                    size={20}
                    color={colors.accent}
                  />
                  <Text className="ml-1.5 text-xs font-semibold text-stone-700">
                    {sampleDelivery.partnerName}
                  </Text>
                </View>
                {sampleDelivery.partnerRating ? (
                  <View className="flex-row items-center">
                    <Ionicons name="star" size={13} color={colors.accent} />
                    <Text className="ml-1 text-xs font-bold text-stone-700">
                      {sampleDelivery.partnerRating}
                    </Text>
                  </View>
                ) : null}
              </View>

              <Text className="text-[11px] text-stone-400 mt-2">
                Sample preview data — log in with the backend connected for live
                order tracking.
              </Text>
            </>
          ) : null}
        </>
      )}
    </View>
  );
}
