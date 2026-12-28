import React from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';

export default function Stars({ rating = 0, ratingCount, size = 13 }) {
  const fullStars = Math.floor(rating);
  const hasHalfStar = rating - fullStars >= 0.3;

  const icons = [];
  for (let i = 1; i <= 5; i += 1) {
    let name = 'star-outline';
    if (i <= fullStars) {
      name = 'star';
    } else if (i === fullStars + 1 && hasHalfStar) {
      name = 'star-half';
    }
    icons.push(
      <Ionicons
        key={i}
        name={name}
        size={size}
        color={colors.accent}
        style={{ marginRight: 1 }}
      />
    );
  }

  return (
    <View className="flex-row items-center">
      {icons}
      <Text className="ml-1 text-xs font-semibold text-stone-700">
        {Number(rating).toFixed(1)}
      </Text>
      {typeof ratingCount === 'number' ? (
        <Text className="ml-1 text-xs text-stone-500">
          ({ratingCount})
        </Text>
      ) : null}
    </View>
  );
}
