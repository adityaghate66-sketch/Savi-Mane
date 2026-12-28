import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DietBadge from './DietBadge';
import FoodImage from './FoodImage';
import Stars from './Stars';
import { colors } from '../theme/colors';

export default function FoodCard({ item, variant = 'list', onPress }) {
  if (!item) return null;

  if (variant === 'grid') {
    return (
      <Pressable
        testID={`food-card-${item.id}`}
        accessibilityRole="button"
        onPress={onPress}
        className="bg-white rounded-2xl overflow-hidden border border-stone-200"
        style={{ width: '48.5%' }}
      >
        <View>
          <FoodImage
            imageKey={item.imageKey}
            style={{ width: '100%', height: 116 }}
          />
          <View className="absolute top-2 left-2 bg-white rounded-md p-1.5">
            <DietBadge diet={item.diet} size="sm" />
          </View>
          {item.isChefSpecial ? (
            <View className="absolute bottom-2 left-2 bg-amber-500 px-2 py-0.5 rounded-full">
              <Text className="text-[10px] font-bold text-white">
                Chef’s special
              </Text>
            </View>
          ) : null}
        </View>

        <View className="p-3">
          <Text
            numberOfLines={2}
            className="text-sm font-bold text-stone-900"
            style={{ minHeight: 38, lineHeight: 19 }}
          >
            {item.name}
          </Text>

          <View className="flex-row items-center mt-2">
            <Ionicons name="flame-outline" size={12} color={colors.accent} />
            <Text className="ml-1 text-[11px] font-medium text-stone-600">
              {item.nutrition.calories} kcal
            </Text>
            <Text className="mx-1.5 text-stone-300">•</Text>
            <Text className="text-[11px] font-medium text-stone-600">
              {item.nutrition.protein}g P
            </Text>
          </View>

          <View className="flex-row items-center justify-between mt-2">
            <Stars rating={item.rating} size={11} />
            <Ionicons
              name="chevron-forward"
              size={14}
              color={colors.primary}
            />
          </View>
        </View>
      </Pressable>
    );
  }

  const isRail = variant === 'rail';

  return (
    <Pressable
      testID={`food-card-${item.id}`}
      accessibilityRole="button"
      onPress={onPress}
      className={`bg-white rounded-3xl overflow-hidden border border-stone-200 ${
        isRail ? 'mr-3' : 'w-full'
      }`}
      style={{
        width: isRail ? 280 : '100%',
        shadowColor: '#000',
        shadowOpacity: 0.04,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
      }}
    >
      <View>
        <FoodImage
          imageKey={item.imageKey}
          style={{ width: '100%', height: isRail ? 150 : 180 }}
        />
        <View className="absolute top-3 left-3 bg-white rounded-lg px-2 py-1.5">
          <DietBadge diet={item.diet} size="sm" showLabel />
        </View>
        <View className="absolute top-3 right-3 bg-black/60 rounded-full px-2.5 py-1">
          <Text className="text-[11px] font-semibold text-white">
            {item.spiceLevel}
          </Text>
        </View>
      </View>

      <View className="p-4">
        <Text className="text-lg font-bold text-stone-900 leading-6">
          {item.name}
        </Text>
        <Text
          numberOfLines={2}
          className="mt-1.5 text-sm text-stone-600 leading-5"
        >
          {item.description}
        </Text>

        <View className="mt-3 pt-3 border-t border-stone-100">
          <Text numberOfLines={1} className="text-xs text-stone-500">
            <Text className="font-semibold text-stone-700">Ingredients: </Text>
            {item.ingredients.slice(0, 5).join(', ')}
          </Text>
        </View>

        <View className="flex-row flex-wrap mt-3" style={{ gap: 6 }}>
          <View className="bg-amber-50 rounded-full px-2.5 py-1 flex-row items-center">
            <Ionicons name="flame-outline" size={12} color={colors.accent} />
            <Text className="ml-1 text-[11px] font-semibold text-amber-800">
              {item.nutrition.calories} kcal
            </Text>
          </View>
          <View className="bg-green-50 rounded-full px-2.5 py-1">
            <Text className="text-[11px] font-semibold text-green-800">
              {item.nutrition.protein}g protein
            </Text>
          </View>
          <View className="bg-stone-100 rounded-full px-2.5 py-1">
            <Text className="text-[11px] font-semibold text-stone-700">
              {item.nutrition.carbs}g carbs
            </Text>
          </View>
        </View>

        <View className="flex-row items-center justify-between mt-3.5 pt-3 border-t border-stone-100">
          <Stars rating={item.rating} ratingCount={item.ratingCount} />
          <View className="flex-row items-center">
            <Text className="text-xs font-bold text-green-800 mr-1">
              Details
            </Text>
            <Ionicons
              name="arrow-forward-circle"
              size={18}
              color={colors.primary}
            />
          </View>
        </View>
      </View>
    </Pressable>
  );
}
