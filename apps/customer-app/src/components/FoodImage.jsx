import React, { useState } from 'react';
import { View, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { foodImages } from '../data/images';
import { colors } from '../theme/colors';

export default function FoodImage({
  imageKey,
  style,
  borderRadius = 0,
}) {
  const [failed, setFailed] = useState(false);
  const source = foodImages[imageKey];

  if (!source || failed) {
    return (
      <View
        style={[
          {
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius,
          },
          style,
        ]}
      >
        <Ionicons name="restaurant-outline" size={34} color={colors.primary} />
      </View>
    );
  }

  return (
    <Image
      source={source}
      resizeMode="cover"
      onError={() => setFailed(true)}
      style={[{ borderRadius }, style]}
    />
  );
}
