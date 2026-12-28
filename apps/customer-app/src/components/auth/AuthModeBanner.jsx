import React from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { authConfig } from '../../config/authConfig';
import { getRuntimeAuthInfo } from '../../store/useAuthStore';

/**
 * Honest status banner showing WHERE authentication is running:
 *  - emulator:     real Firebase Auth Emulator locally (no SMS charges)
 *  - live:         real Firebase project (real SMS + live Google accounts)
 *  - unconfigured: Firebase keys missing — never fakes a login
 */
export default function AuthModeBanner() {
  const runtime = getRuntimeAuthInfo();

  if (authConfig.mode === 'emulator') {
    return (
      <View
        testID="auth-mode-banner"
        className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 mb-4 flex-row items-start"
      >
        <Ionicons name="flask-outline" size={18} color="#1D4ED8" />
        <View className="ml-2.5 flex-1">
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-extrabold text-blue-900">
              Local Firebase Emulator
            </Text>
            <View className="bg-blue-100 rounded-full px-2 py-0.5">
              <Text
                testID="auth-mode-badge-emulator"
                className="text-[10px] font-bold text-blue-800"
              >
                EMULATOR
              </Text>
            </View>
          </View>
          <Text className="text-[11px] text-blue-800 mt-1 leading-4">
            Real Firebase Auth code runs against the emulator on{' '}
            {authConfig.emulatorUrl} (project {authConfig.projectId}). Phone OTPs
            are real Firebase codes verified by Firebase — no paid SMS is sent.
          </Text>
        </View>
      </View>
    );
  }

  if (authConfig.mode === 'live') {
    return (
      <View
        testID="auth-mode-banner"
        className="bg-green-50 border border-green-200 rounded-2xl p-3.5 mb-4 flex-row items-start"
      >
        <Ionicons
          name="shield-checkmark-outline"
          size={18}
          color="#166534"
        />
        <View className="ml-2.5 flex-1">
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-extrabold text-green-900">
              Live Firebase Authentication
            </Text>
            <View className="bg-green-100 rounded-full px-2 py-0.5">
              <Text
                testID="auth-mode-badge-live"
                className="text-[10px] font-bold text-green-800"
              >
                LIVE
              </Text>
            </View>
          </View>
          <Text className="text-[11px] text-green-800 mt-1 leading-4">
            Real SMS OTP and live Google accounts on project{' '}
            {authConfig.projectId} ({runtime.sdkLabel}).
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View
      testID="auth-mode-banner"
      className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 mb-4"
    >
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center flex-1 pr-2">
          <Ionicons name="warning-outline" size={18} color="#92400E" />
          <Text className="ml-2 text-xs font-extrabold text-amber-950">
            Firebase setup needed — no fake login here
          </Text>
        </View>
        <View className="bg-amber-100 rounded-full px-2 py-0.5">
          <Text
            testID="auth-mode-badge-unconfigured"
            className="text-[10px] font-bold text-amber-900"
          >
            NOT SET UP
          </Text>
        </View>
      </View>
      <Text className="text-[11px] text-amber-900 mt-2 leading-4">
        SaviMane uses real Firebase Authentication for Phone OTP and Google. To
        test right now for free without a Firebase cloud project, run{' '}
        <Text className="font-bold">npm run firebase:emulator</Text> in Terminal 1
        and uncomment EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL in{' '}
        <Text className="font-bold">apps/customer-app/.env</Text> (or run{' '}
        <Text className="font-bold">npm run firebase:setup</Text>), then restart Expo.
        {'\n\n'}To use real SMS &amp; live Google accounts, add your Firebase web
        keys from Firebase Console → Project Settings to{' '}
        <Text className="font-bold">apps/customer-app/.env</Text>. Full steps are in README.
      </Text>
    </View>
  );
}
