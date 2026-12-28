import React from 'react';
import { View, Text } from 'react-native';
import { FOOD_PREFERENCES } from '@savimane/constants';
import { colors } from '../theme/colors';

/**
 * Classic Indian vegetarian / non-vegetarian symbol:
 * a square border with a solid circle inside.
 */
export default function DietBadge({ diet, size = 'md', showLabel = false }) {
  const isVeg = diet === FOOD_PREFERENCES.VEG;
  const badgeColor = isVeg ? colors.veg : colors.nonVeg;

  const boxSize = size === 'sm' ? 14 : size === 'lg' ? 22 : 18;
  const dotSize = size === 'sm' ? 7 : size === 'lg' ? 11 : 9;

  return (
    <View className="flex-row items-center">
      <View
        style={{
          width: boxSize,
          height: boxSize,
          borderRadius: 3,
          borderWidth: 1.6,
          borderColor: badgeColor,
          backgroundColor: colors.white,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: dotSize,
            height: dotSize,
            borderRadius: dotSize / 2,
            backgroundColor: badgeColor,
          }}
        />
      </View>
      {showLabel ? (
        <Text
          style={{ color: badgeColor }}
          className={
            size === 'sm'
              ? 'ml-1.5 text-xs font-semibold'
              : 'ml-2 text-sm font-bold'
          }
        >
          {isVeg ? 'VEG' : 'NON-VEG'}
        </Text>
      ) : null}
    </View>
  );
}
