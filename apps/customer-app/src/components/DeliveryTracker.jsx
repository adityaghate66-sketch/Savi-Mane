import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MEAL_TYPES } from '@savimane/constants';
import {
  DELIVERY_STEPS,
  sampleDeliveriesByMeal,
} from '../data/sampleProfile';
import { MEAL_TITLES } from '../data/menuSchedule';
import { colors } from '../theme/colors';

const MEAL_TABS = [
  { value: MEAL_TYPES.BREAKFAST, icon: 'sunny-outline' },
  { value: MEAL_TYPES.LUNCH, icon: 'partly-sunny-outline' },
  { value: MEAL_TYPES.DINNER, icon: 'moon-outline' },
];

/**
 * Shows sample delivery tracking for Breakfast, Lunch and Dinner.
 * Stage 1 uses local sample statuses; Stage 7 replaces them with Socket.IO events.
 */
export default function DeliveryTracker() {
  const [selectedMeal, setSelectedMeal] = useState(MEAL_TYPES.LUNCH);

  const delivery = sampleDeliveriesByMeal[selectedMeal];
  const currentIndex = delivery.currentStepIndex;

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
        <View className="bg-amber-100 rounded-full px-2.5 py-0.5">
          <Text className="text-[10px] font-bold text-amber-800">
            SAMPLE DATA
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

      <View className="mt-4 flex-row items-center justify-between bg-brand-50 rounded-2xl px-3.5 py-3">
        <View className="flex-1 pr-2">
          <Text
            testID="delivery-eta"
            className="text-base font-extrabold text-brand-900"
          >
            {delivery.eta}
          </Text>
          <Text className="text-xs text-stone-600 mt-0.5">
            Current stage:{' '}
            <Text testID="delivery-current-stage" className="font-bold">
              {DELIVERY_STEPS[currentIndex]}
            </Text>
          </Text>
        </View>
        <View className="bg-brand-800 rounded-full px-2.5 py-1">
          <Text className="text-[11px] font-bold text-white">
            {currentIndex + 1}/{DELIVERY_STEPS.length}
          </Text>
        </View>
      </View>

      <View className="mt-3.5" style={{ gap: 8 }}>
        {DELIVERY_STEPS.map((step, index) => {
          const done = index < currentIndex;
          const current = index === currentIndex;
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

      <View className="flex-row items-center justify-between mt-4 pt-3 border-t border-stone-100">
        <View className="flex-row items-center">
          <Ionicons name="person-circle-outline" size={20} color={colors.accent} />
          <Text className="ml-1.5 text-xs font-semibold text-stone-700">
            {delivery.partnerName}
          </Text>
        </View>
        {delivery.partnerRating ? (
          <View className="flex-row items-center">
            <Ionicons name="star" size={13} color={colors.accent} />
            <Text className="ml-1 text-xs font-bold text-stone-700">
              {delivery.partnerRating}
            </Text>
          </View>
        ) : null}
      </View>

      <Text className="text-[11px] text-stone-400 mt-2">
        Sample tracking for Stage 1 UI. Live Socket.IO tracking arrives in Stage 7.
      </Text>
    </View>
  );
}
