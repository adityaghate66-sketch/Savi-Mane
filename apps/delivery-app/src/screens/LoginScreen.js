import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useAuthStore } from '../useAuthStore';
import { API_BASE_URL, isFirebaseConfigured } from '../config';
import { colors } from '../theme';

export default function LoginScreen() {
  const login = useAuthStore((s) => s.login);
  const signingIn = useAuthStore((s) => s.signingIn);
  const authError = useAuthStore((s) => s.error);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState('');

  async function handleSubmit() {
    setLocalError('');
    if (!email.trim() || !password) {
      setLocalError('Enter your delivery partner email and password.');
      return;
    }
    try {
      await login(email, password);
    } catch (e) {
      // error is already stored in the auth store and shown below
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.logoRow}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>🛵</Text>
          </View>
          <View>
            <Text style={styles.title}>SaviMane Delivery</Text>
            <Text style={styles.subtitle}>Delivery partner console</Text>
          </View>
        </View>

        {!isFirebaseConfigured ? (
          <View style={styles.warnBox}>
            <Text style={styles.warnTitle}>Firebase is not configured</Text>
            <Text style={styles.warnText}>
              Copy apps/delivery-app/.env.example to apps/delivery-app/.env and add your Firebase web app keys.
              For local testing set EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099 and start
              the Auth Emulator (`npm run firebase:emulator`).
            </Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            testID="delivery-login-email"
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            placeholder="partner@savimane.local"
            placeholderTextColor="#A8A29E"
          />
          <Text style={[styles.label, { marginTop: 12 }]}>Password</Text>
          <TextInput
            testID="delivery-login-password"
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            placeholder="••••••••"
            placeholderTextColor="#A8A29E"
          />
          {localError || authError ? (
            <Text testID="delivery-login-error" style={styles.error}>
              {localError || authError}
            </Text>
          ) : null}
          <Pressable
            testID="delivery-login-submit"
            accessibilityRole="button"
            disabled={signingIn}
            onPress={handleSubmit}
            style={[styles.primaryBtn, signingIn && { opacity: 0.6 }]}
          >
            {signingIn ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
            <Text style={styles.primaryBtnText}>{signingIn ? 'Signing in…' : 'Sign in'}</Text>
          </Pressable>
          <Text style={styles.hint}>
            Login uses Firebase Email/Password authentication. Only accounts in the backend delivery_staff
            table can access assignments. API: {API_BASE_URL}
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  container: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  logoRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  logo: {
    width: 52, height: 52, borderRadius: 16, backgroundColor: colors.primaryDark,
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  logoText: { fontSize: 24 },
  title: { fontSize: 22, fontWeight: '800', color: colors.primaryDark },
  subtitle: { fontSize: 12, color: colors.muted, marginTop: 2 },
  warnBox: { backgroundColor: colors.warningBg, borderColor: '#FDE68A', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 14 },
  warnTitle: { fontSize: 13, fontWeight: '700', color: colors.warning },
  warnText: { fontSize: 12, color: colors.warning, marginTop: 4, lineHeight: 18 },
  card: { backgroundColor: colors.card, borderRadius: 18, padding: 18, borderWidth: 1, borderColor: colors.border },
  label: { fontSize: 12, fontWeight: '700', color: colors.text, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.text, backgroundColor: '#FFFFFF' },
  error: { color: colors.danger, fontSize: 12, marginTop: 10, lineHeight: 17 },
  primaryBtn: { marginTop: 16, backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 13, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  hint: { fontSize: 11, color: colors.muted, marginTop: 14, lineHeight: 16 },
});
