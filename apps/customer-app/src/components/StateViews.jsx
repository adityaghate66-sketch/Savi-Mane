import React from 'react';
import { View, Text, ActivityIndicator, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';

export function LoadingView({ label = 'Loading fresh menu...' }) {
  return (
    <View
      testID="loading-view"
      className="py-10 px-6 items-center justify-center"
    >
      <ActivityIndicator size="large" color={colors.primary} />
      <Text className="mt-3 text-sm font-medium text-stone-600">
        {label}
      </Text>
      <View className="w-full mt-6" style={{ gap: 12 }}>
        {[0, 1, 2].map((idx) => (
          <View
            key={idx}
            className="h-20 rounded-2xl bg-stone-200"
            style={{ opacity: 0.7 - idx * 0.15 }}
          />
        ))}
      </View>
    </View>
  );
}

export function ErrorView({ message, onRetry }) {
  return (
    <View
      testID="error-view"
      className="m-4 p-6 rounded-3xl bg-red-50 border border-red-200 items-center"
    >
      <Ionicons
        name="cloud-offline-outline"
        size={36}
        color={colors.nonVeg}
      />
      <Text className="mt-3 text-base font-bold text-stone-900 text-center">
        Couldn’t load this right now
      </Text>
      <Text className="mt-1.5 text-sm text-stone-600 text-center">
        {message || 'Something went wrong. Please try again.'}
      </Text>
      {onRetry ? (
        <Pressable
          testID="retry-button"
          accessibilityRole="button"
          onPress={onRetry}
          className="mt-4 bg-brand-800 px-5 py-2.5 rounded-full"
        >
          <Text className="text-sm font-bold text-white">Try again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyView({
  title = 'Nothing here yet',
  message = 'Try changing your filters or preferences.',
}) {
  return (
    <View
      testID="empty-view"
      className="m-4 p-6 rounded-3xl bg-white border border-dashed border-stone-300 items-center"
    >
      <Ionicons name="nutrition-outline" size={32} color={colors.primary} />
      <Text className="mt-2.5 text-base font-bold text-stone-900 text-center">
        {title}
      </Text>
      <Text className="mt-1 text-sm text-stone-500 text-center">
        {message}
      </Text>
    </View>
  );
}
