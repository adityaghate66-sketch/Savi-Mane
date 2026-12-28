import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Pressable,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { DEFAULT_COUNTRY_CODE, AUTH_PROVIDERS } from '@savimane/constants';
import { authConfig } from '../config/authConfig';
import { useAuthStore } from '../store/useAuthStore';
import {
  buildE164FromLocalInput,
  mapFirebaseAuthError,
} from '../utils/authHelpers';
import { resetToPostLogin } from '../utils/authNavigation';
import AuthModeBanner from '../components/auth/AuthModeBanner';
import { colors } from '../theme/colors';

export default function LoginScreen({ navigation, route }) {
  const requestPhoneOtp = useAuthStore((state) => state.requestPhoneOtp);
  const signInWithGoogle = useAuthStore((state) => state.signInWithGoogle);
  const isAuthenticated = useAuthStore(
    (state) => state.status === 'authenticated'
  );

  const returnTo = route?.params?.returnTo || null;

  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [generalError, setGeneralError] = useState('');
  const [generalErrorCode, setGeneralErrorCode] = useState('');
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const clearErrors = () => {
    setPhoneError('');
    setGeneralError('');
    setGeneralErrorCode('');
  };

  const handleSendOtp = async () => {
    if (isSendingOtp || !authConfig.isConfigured) return;
    clearErrors();

    const e164 = buildE164FromLocalInput(countryCode, phoneInput);
    if (!e164) {
      setPhoneError(
        'Please enter a valid 10-digit mobile number (e.g. 98765 43210) or a full international number starting with +.'
      );
      return;
    }

    setIsSendingOtp(true);
    try {
      await requestPhoneOtp({ e164Phone: e164, returnTo });
      navigation.navigate('OtpVerification', { returnTo });
    } catch (error) {
      const mapped = mapFirebaseAuthError(error);
      if (mapped.target === 'phone') {
        setPhoneError(mapped.message);
      } else {
        setGeneralError(mapped.message);
        setGeneralErrorCode(mapped.code);
      }
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isGoogleLoading || !authConfig.isConfigured) return;
    clearErrors();
    setIsGoogleLoading(true);
    try {
      await signInWithGoogle();
      resetToPostLogin(navigation, returnTo);
    } catch (error) {
      const mapped = mapFirebaseAuthError(error);
      setGeneralError(mapped.message);
      setGeneralErrorCode(mapped.code);
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleContinueAsGuest = () => {
    clearErrors();
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.replace('Main', { screen: 'HomeTab' });
    }
  };

  return (
    <View testID="login-screen" className="flex-1 bg-cream">
      <SafeAreaView edges={['top']} style={{ backgroundColor: colors.primary }}>
        <LinearGradient colors={['#0F3D21', '#14532D']} style={{ paddingBottom: 24 }}>
          <View className="px-5 pt-3 flex-row items-center justify-between">
            {navigation.canGoBack() ? (
              <Pressable
                testID="login-back-button"
                accessibilityRole="button"
                accessibilityLabel="Go back"
                onPress={() => navigation.goBack()}
                className="w-10 h-10 rounded-full bg-white/15 items-center justify-center"
              >
                <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
              </Pressable>
            ) : (
              <View className="w-10 h-10 rounded-full bg-white/15 items-center justify-center">
                <Ionicons name="leaf" size={22} color="#FEF3C7" />
              </View>
            )}
            <View className="bg-white/15 rounded-full px-3 py-1">
              <Text className="text-[11px] font-bold text-green-100">
                Stage 2 · Secure Login
              </Text>
            </View>
          </View>

          <View className="px-5 pt-5">
            <Text className="text-3xl font-extrabold text-white">
              {isAuthenticated ? 'Account signed in' : 'Welcome to SaviMane'}
            </Text>
            <Text className="mt-2 text-sm text-green-100 leading-5">
              {isAuthenticated
                ? 'You are already signed in. Continue to your dashboard or browse menus.'
                : 'Sign in with your phone number or Google to manage your healthy meal subscription.'}
            </Text>
          </View>
        </LinearGradient>
      </SafeAreaView>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      >
        <AuthModeBanner />

        {/* Phone Number Login Card */}
        <View className="bg-white rounded-3xl border border-stone-200 p-4">
          <View className="flex-row items-center mb-3">
            <View className="w-9 h-9 rounded-xl bg-brand-50 items-center justify-center">
              <Ionicons name="call-outline" size={19} color={colors.primary} />
            </View>
            <View className="ml-2.5 flex-1">
              <Text className="text-base font-extrabold text-stone-900">
                Continue with phone number
              </Text>
              <Text className="text-xs text-stone-500">
                We’ll verify with a 6-digit OTP
              </Text>
            </View>
          </View>

          <Text className="text-xs font-bold text-stone-600 mb-1.5">
            Mobile number
          </Text>
          <View className="flex-row items-stretch" style={{ gap: 8 }}>
            <View className="bg-stone-50 border border-stone-300 rounded-2xl px-3 justify-center items-center">
              <TextInput
                testID="country-code-input"
                value={countryCode}
                onChangeText={(value) => {
                  setCountryCode(value);
                  if (phoneError) setPhoneError('');
                }}
                keyboardType="phone-pad"
                maxLength={5}
                className="text-sm font-bold text-stone-900 text-center min-w-[36px] py-3"
              />
            </View>
            <TextInput
              testID="phone-input"
              value={phoneInput}
              onChangeText={(value) => {
                setPhoneInput(value);
                if (phoneError) setPhoneError('');
              }}
              onSubmitEditing={handleSendOtp}
              keyboardType="phone-pad"
              autoComplete="tel"
              maxLength={20}
              placeholder="98765 43210"
              placeholderTextColor="#A8A29E"
              className="flex-1 bg-stone-50 border border-stone-300 rounded-2xl px-4 py-3 text-base text-stone-900"
            />
          </View>
          <Text className="text-[11px] text-stone-500 mt-2">
            India default is +91. You can also type a full international number
            starting with + directly in the number box.
          </Text>

          {phoneError ? (
            <View
              testID="phone-auth-error"
              className="mt-3 bg-red-50 border border-red-200 rounded-2xl px-3.5 py-2.5 flex-row items-start"
            >
              <Ionicons name="alert-circle" size={16} color="#DC2626" />
              <Text className="ml-2 flex-1 text-xs text-red-700 leading-4">
                {phoneError}
              </Text>
            </View>
          ) : null}

          <Pressable
            testID="send-otp-button"
            accessibilityRole="button"
            disabled={isSendingOtp || !authConfig.isConfigured}
            onPress={handleSendOtp}
            className={`mt-4 rounded-2xl py-3.5 items-center justify-center flex-row ${
              isSendingOtp || !authConfig.isConfigured
                ? 'bg-stone-300'
                : 'bg-brand-800'
            }`}
          >
            {isSendingOtp ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : null}
            <Text
              className={`text-sm font-bold text-white ${
                isSendingOtp ? 'ml-2' : ''
              }`}
            >
              {isSendingOtp ? 'Sending OTP…' : 'Send OTP'}
            </Text>
          </Pressable>
        </View>

        {/* OR divider */}
        <View className="flex-row items-center my-5">
          <View className="flex-1 h-px bg-stone-200" />
          <Text className="mx-3 text-xs font-bold text-stone-400">OR</Text>
          <View className="flex-1 h-px bg-stone-200" />
        </View>

        {/* Google Sign-In */}
        <Pressable
          testID="google-signin-button"
          accessibilityRole="button"
          disabled={isGoogleLoading || !authConfig.isConfigured}
          onPress={handleGoogleSignIn}
          className={`bg-white border border-stone-300 rounded-2xl py-3.5 px-4 flex-row items-center justify-center ${
            isGoogleLoading || !authConfig.isConfigured ? 'opacity-50' : ''
          }`}
        >
          {isGoogleLoading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <View className="w-7 h-7 rounded-full bg-white border border-stone-200 items-center justify-center mr-2.5">
              <Ionicons name="logo-google" size={16} color="#4285F4" />
            </View>
          )}
          <Text className="text-sm font-bold text-stone-800 ml-2">
            {isGoogleLoading
              ? 'Opening Google sign-in…'
              : 'Continue with Google'}
          </Text>
        </Pressable>

        {generalError ? (
          <View
            testID="login-general-error"
            className="mt-3 bg-red-50 border border-red-200 rounded-2xl px-3.5 py-3"
          >
            <View className="flex-row items-start">
              <Ionicons name="alert-circle" size={16} color="#DC2626" />
              <Text className="ml-2 flex-1 text-xs text-red-700 leading-4">
                {generalError}
              </Text>
            </View>
            {generalErrorCode ? (
              <Text
                testID="login-general-error-code"
                className="text-[10px] font-semibold text-red-500 mt-1.5 ml-6"
              >
                {generalErrorCode}
              </Text>
            ) : null}
          </View>
        ) : null}

        {isAuthenticated ? (
          <Pressable
            testID="already-logged-in-continue"
            accessibilityRole="button"
            onPress={() => resetToPostLogin(navigation, returnTo)}
            className="mt-5 bg-brand-50 border border-brand-200 rounded-2xl py-3.5 items-center"
          >
            <Text className="text-sm font-bold text-brand-800">
              Continue to SaviMane Home
            </Text>
          </Pressable>
        ) : (
          <View className="mt-6">
            <Pressable
              testID="continue-guest-button"
              accessibilityRole="button"
              onPress={handleContinueAsGuest}
              className="bg-transparent border border-stone-300 rounded-2xl py-3.5 items-center"
            >
              <Text className="text-sm font-bold text-stone-700">
                Continue browsing as guest
              </Text>
            </Pressable>
            <Text className="text-[11px] text-stone-500 text-center mt-2.5 leading-4 px-2">
              Guests can explore sample menus and plans. You only need an account
              to manage your profile, subscription and deliveries.
            </Text>
          </View>
        )}

        {/* Recaptcha container used by Firebase Phone Auth on Web (invisible) */}
        {Platform.OS === 'web' ? (
          <View nativeID="recaptcha-container" />
        ) : null}

        <Text className="text-[11px] text-stone-400 text-center mt-6 leading-4 px-2">
          By continuing, you agree to SaviMane’s Terms of Service and Privacy
          Policy. Your OTP and Google credentials are verified directly by
          Firebase — never stored as plain passwords in this app.
        </Text>
      </ScrollView>
    </View>
  );
}
