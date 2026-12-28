import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';

export default function SectionHeader({
  title,
  subtitle,
  rightLabel,
  onRightPress,
}) {
  return (
    <View className="flex-row items-center justify-between mb-3">
      <View className="flex-1 pr-2">
        <Text className="text-lg font-extrabold text-stone-900">
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-xs text-stone-500 mt-0.5">{subtitle}</Text>
        ) : null}
      </View>
      {rightLabel && onRightPress ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRightPress}
          className="flex-row items-center py-1"
        >
          <Text className="text-xs font-bold text-green-800 mr-0.5">
            {rightLabel}
          </Text>
          <Ionicons
            name="chevron-forward"
            size={14}
            color={colors.primary}
          />
        </Pressable>
      ) : null}
    </View>
  );
}
