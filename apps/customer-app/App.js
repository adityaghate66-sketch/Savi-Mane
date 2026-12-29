import 'react-native-gesture-handler';
import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import './global.css';
import AppNavigator from './src/navigation/AppNavigator';
import { queryClient } from './src/store/queryClient';
import { useAuthStore } from './src/store/useAuthStore';
import { useAccountSync } from './src/hooks/useAccountSync';
import { colors } from './src/theme/colors';

/**
 * Root of the SaviMane customer app.
 * Provider order matters:
 *  1. GestureHandlerRootView -> required for React Navigation gestures & Pressables
 *  2. SafeAreaProvider       -> gives every screen notch/status-bar safe areas
 *  3. QueryClientProvider    -> powers TanStack Query (menus, plans, dishes)
 *  4. AppNavigator           -> React Navigation (Splash -> Login/OTP -> Tabs)
 *
 * On mount we also subscribe to Firebase's onAuthStateChanged once so real
 * sessions (restored from localStorage / native storage) are reflected in
 * Zustand before Splash finishes navigating.
 */
function AccountSyncBridge() {
  useAccountSync();
  return null;
}

export default function App() {
  useEffect(() => {
    useAuthStore.getState().startAuthListener();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" backgroundColor={colors.background} />
          <AccountSyncBridge />
          <AppNavigator />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
