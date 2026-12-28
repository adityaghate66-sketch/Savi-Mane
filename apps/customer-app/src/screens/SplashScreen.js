import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import FoodImage from '../components/FoodImage';
import { useAuthStore } from '../store/useAuthStore';
import { colors } from '../theme/colors';

const FEATURE_PILLS = [
  { icon: 'leaf-outline', label: 'Veg & Non-Veg choice' },
  { icon: 'restaurant-outline', label: 'North & South Indian' },
  { icon: 'shield-checkmark-outline', label: 'Phone OTP & Google login' },
];

const MIN_SPLASH_MS = 1400;

export default function SplashScreen({ navigation }) {
  const navigatedRef = useRef(false);
  const authStatus = useAuthStore((state) => state.status);
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setMinTimeElapsed(true), MIN_SPLASH_MS);
    return () => clearTimeout(timer);
  }, []);

  // Navigate only once BOTH the brand splash time and Firebase's initial
  // session check (onAuthStateChanged first callback) are complete.
  useEffect(() => {
    if (
      !minTimeElapsed ||
      authStatus === 'initializing' ||
      navigatedRef.current
    ) {
      return;
    }
    navigatedRef.current = true;

    if (authStatus === 'authenticated') {
      navigation.replace('Main', { screen: 'HomeTab' });
    } else {
      navigation.replace('Login');
    }
  }, [minTimeElapsed, authStatus, navigation]);

  const handleGoToLogin = () => {
    if (navigatedRef.current) return;
    navigatedRef.current = true;
    if (authStatus === 'authenticated') {
      navigation.replace('Main', { screen: 'HomeTab' });
    } else {
      navigation.replace('Login');
    }
  };

  const handleExploreAsGuest = () => {
    if (navigatedRef.current) return;
    navigatedRef.current = true;
    navigation.replace('Main', { screen: 'HomeTab' });
  };

  return (
    <View testID="splash-screen" style={{ flex: 1 }}>
      <LinearGradient
        colors={['#0F3D21', '#14532D', '#1B6B3A']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ flex: 1 }}
      >
        <SafeAreaView className="flex-1 px-6 justify-between py-6">
          <View className="items-center mt-2">
            <View className="w-20 h-20 rounded-3xl bg-white/15 items-center justify-center border border-white/25">
              <Ionicons name="leaf" size={42} color="#FEF3C7" />
            </View>
            <Text className="mt-4 text-4xl font-extrabold text-white tracking-tight">
              SaviMane
            </Text>
            <Text className="mt-2 text-sm font-medium text-green-100 text-center">
              Healthy Food Subscription &amp; Delivery
            </Text>
          </View>

          <View className="rounded-3xl overflow-hidden border-4 border-white/20">
            <FoodImage
              imageKey="tableSpread"
              style={{ width: '100%', height: 210 }}
            />
          </View>

          <View>
            <Text className="text-2xl font-extrabold text-white text-center leading-8">
              Ghar-jaisa khana,{'\n'}fresh every single day.
            </Text>
            <Text className="mt-2 text-xs text-green-100 text-center leading-5">
              Chef-prepared North &amp; South Indian meals tailored to your Veg or
              Non-Veg preference.
            </Text>

            <View className="mt-4" style={{ gap: 8 }}>
              {FEATURE_PILLS.map((pill) => (
                <View
                  key={pill.label}
                  className="flex-row items-center bg-white/10 rounded-2xl px-4 py-2"
                >
                  <Ionicons name={pill.icon} size={16} color="#FEF3C7" />
                  <Text className="ml-2.5 text-xs font-semibold text-white">
                    {pill.label}
                  </Text>
                </View>
              ))}
            </View>

            <Pressable
              testID="splash-login-button"
              accessibilityRole="button"
              onPress={handleGoToLogin}
              className="mt-5 bg-amber-400 rounded-2xl py-3.5 flex-row items-center justify-center"
            >
              <Text className="text-base font-extrabold text-brand-900 mr-2">
                {authStatus === 'authenticated'
                  ? 'Continue to SaviMane'
                  : 'Log in / Sign up'}
              </Text>
              <Ionicons name="arrow-forward" size={18} color="#0F3D21" />
            </Pressable>

            <Pressable
              testID="splash-enter-button"
              accessibilityRole="button"
              onPress={handleExploreAsGuest}
              className="mt-2.5 rounded-2xl py-2.5 items-center"
            >
              <Text className="text-xs font-semibold text-green-100">
                Explore menus as guest
              </Text>
            </Pressable>

            <View className="mt-1 flex-row items-center justify-center">
              {authStatus === 'initializing' ? (
                <ActivityIndicator size="small" color="#BBF7D0" />
              ) : (
                <Ionicons name="checkmark-circle" size={14} color="#BBF7D0" />
              )}
              <Text className="ml-2 text-[11px] text-green-100">
                {authStatus === 'initializing'
                  ? 'Checking saved login session…'
                  : authStatus === 'authenticated'
                    ? 'Welcome back — you are signed in.'
                    : 'Ready — no active login session'}
              </Text>
            </View>

            <Text className="mt-3 text-[11px] text-green-200/80 text-center">
              Stage 2 · Real Firebase Phone OTP &amp; Google Sign-In
            </Text>
          </View>
        </SafeAreaView>
      </LinearGradient>
    </View>
  );
}
