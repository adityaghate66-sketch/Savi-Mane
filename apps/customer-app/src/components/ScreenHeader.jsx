import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';

export default function ScreenHeader({ title, subtitle, rightElement }) {
  const navigation = useNavigation();

  return (
    <SafeAreaView edges={['top']} className="bg-cream border-b border-stone-200">
      <View className="flex-row items-center px-4 py-3">
        <Pressable
          testID="back-button"
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => {
            if (navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Main', { screen: 'HomeTab' });
            }
          }}
          className="w-10 h-10 rounded-full bg-white border border-stone-200 items-center justify-center"
        >
          <Ionicons name="arrow-back" size={20} color={colors.primary} />
        </Pressable>
        <View className="flex-1 ml-3 pr-2">
          <Text numberOfLines={1} className="text-lg font-extrabold text-stone-900">
            {title}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} className="text-xs text-stone-500">
              {subtitle}
            </Text>
          ) : null}
        </View>
        {rightElement || null}
      </View>
    </SafeAreaView>
  );
}
