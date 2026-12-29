import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import LoginScreen from './src/screens/LoginScreen';
import AssignmentsScreen from './src/screens/AssignmentsScreen';
import DetailScreen from './src/screens/DetailScreen';
import { useAuthStore } from './src/useAuthStore';
import { colors } from './src/theme';

const Stack = createNativeStackNavigator();

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.bg,
    card: '#FFFFFF',
    text: colors.text,
    border: colors.border,
  },
};

function LoadingScreen() {
  return (
    <View style={styles.splash}>
      <View style={styles.logo}>
        <Text style={{ fontSize: 28 }}>🛵</Text>
      </View>
      <Text style={styles.title}>SaviMane Delivery</Text>
      <ActivityIndicator size="small" color={colors.primary} style={{ marginTop: 16 }} />
      <Text style={styles.subtitle}>Checking your session…</Text>
    </View>
  );
}

export default function App() {
  const status = useAuthStore((s) => s.status);
  const startAuthListener = useAuthStore((s) => s.startAuthListener);

  useEffect(() => {
    startAuthListener();
  }, [startAuthListener]);

  return (
    <SafeAreaProvider>
      {status === 'loading' ? (
        <LoadingScreen />
      ) : (
        <NavigationContainer theme={navTheme}>
          <Stack.Navigator
            key={status === 'signed_in' ? 'staff' : 'guest'}
            screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
          >
            {status === 'signed_in' ? (
              <>
                <Stack.Screen name="Assignments" component={AssignmentsScreen} />
                <Stack.Screen name="History" component={AssignmentsScreen} />
                <Stack.Screen name="Detail" component={DetailScreen} />
              </>
            ) : (
              <Stack.Screen name="Login" component={LoginScreen} options={{ animation: 'fade' }} />
            )}
          </Stack.Navigator>
        </NavigationContainer>
      )}
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: 24 },
  logo: { width: 64, height: 64, borderRadius: 20, backgroundColor: '#D1FAE5', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '800', color: colors.primaryDark, marginTop: 14 },
  subtitle: { fontSize: 12, color: colors.muted, marginTop: 8 },
});
