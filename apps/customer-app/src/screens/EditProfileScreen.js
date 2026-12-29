import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  isValidPersonName,
  isValidEmail,
  isValidPhoneNumber,
  formatPhoneForDisplay,
} from '@savimane/validation';
import { useUserStore } from '../store/useUserStore';
import { useAuthStore } from '../store/useAuthStore';
import { updateDisplayName } from '../services/auth/authService';
import { mapFirebaseAuthError } from '../utils/authHelpers';
import { isBackendEnabled } from '../config/apiConfig';
import * as accountService from '../services/accountService';
import ScreenHeader from '../components/ScreenHeader';
import { colors } from '../theme/colors';

export default function EditProfileScreen({ navigation }) {
  const profile = useUserStore((state) => state.profile);
  const updateProfile = useUserStore((state) => state.updateProfile);

  const isAuthenticated = useAuthStore(
    (state) => state.status === 'authenticated'
  );
  const user = useAuthStore((state) => state.user);
  const updateUserDisplayNameLocal = useAuthStore(
    (state) => state.updateUserDisplayNameLocal
  );

  const phoneIsVerified = Boolean(isAuthenticated && user?.phoneNumber);
  const isGoogleAccount = Boolean(
    user && user.providers && user.providers.includes('google.com')
  );
  const backendEnabled = isBackendEnabled();
  const cloudProfile = isAuthenticated && backendEnabled;

  const [name, setName] = useState(profile?.name || '');
  const [email, setEmail] = useState(profile?.email || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const validate = () => {
    const nextErrors = {};
    if (!isValidPersonName(name)) {
      nextErrors.name = 'Please enter your full name (at least 2 characters).';
    }
    // Email is optional for phone-only accounts, required-format if provided.
    if (email.trim() && !isValidEmail(email)) {
      nextErrors.email = 'Please enter a valid email address (or leave blank).';
    }
    // Phone is required-format only when editable and non-empty.
    if (!phoneIsVerified && phone.trim() && !isValidPhoneNumber(phone)) {
      nextErrors.phone = 'Please enter a valid phone number (10+ digits).';
    }
    return nextErrors;
  };

  const handleSave = async () => {
    if (isSaving) return;
    const nextErrors = validate();
    setErrors(nextErrors);
    setSaved(false);
    setServerError('');

    if (Object.keys(nextErrors).length > 0) return;

    const cleanName = name.trim();
    setIsSaving(true);
    try {
      // When signed in, update the real Firebase Auth displayName too.
      if (isAuthenticated && cleanName !== (user?.displayName || '')) {
        await updateDisplayName(cleanName);
        updateUserDisplayNameLocal(cleanName);
      }

      if (cloudProfile) {
        const patch = { displayName: cleanName };
        if (!isGoogleAccount) patch.email = email.trim();
        const updated = await accountService.updateProfile(patch);
        updateProfile({
          name: updated?.name || updated?.displayName || cleanName,
          email: updated?.email ?? (isGoogleAccount ? profile?.email || '' : email.trim()),
          phone: phoneIsVerified ? user.phoneNumber : profile?.phone || '',
        });
      } else {
        updateProfile({
          name: cleanName,
          email: email.trim(),
          phone: phoneIsVerified ? user.phoneNumber : phone.trim(),
        });
      }
      setSaved(true);
    } catch (error) {
      if (error?.code && String(error.code).startsWith('auth/')) {
        const mapped = mapFirebaseAuthError(error);
        setServerError(mapped.message);
      } else {
        setServerError(
          error?.message ||
            'Could not save your profile changes. Please try again.'
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDone = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('Main', { screen: 'ProfileTab' });
    }
  };

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title="Edit Profile"
        subtitle={
          cloudProfile
            ? 'Updates your Firebase profile and SaviMane account'
            : isAuthenticated
              ? 'Name updates your Firebase profile'
              : 'Guest edits are saved on this device'
        }
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      >
        <View className="bg-white rounded-3xl border border-stone-200 p-4">
          <Text className="text-xs font-bold text-stone-600 mb-1.5">
            Full name
          </Text>
          <TextInput
            testID="input-name"
            value={name}
            onChangeText={(value) => {
              setName(value);
              if (saved) setSaved(false);
            }}
            autoCapitalize="words"
            placeholder="Your full name"
            placeholderTextColor="#A8A29E"
            className="bg-stone-50 border border-stone-200 rounded-2xl px-4 py-3 text-sm text-stone-900"
          />
          {errors.name ? (
            <Text testID="error-name" className="text-xs text-red-600 mt-1.5">
              {errors.name}
            </Text>
          ) : null}
          {isAuthenticated ? (
            <Text className="text-[11px] text-stone-500 mt-1.5">
              Updates your Firebase account display name.
            </Text>
          ) : null}

          <Text className="text-xs font-bold text-stone-600 mb-1.5 mt-4">
            Email address {isGoogleAccount ? '(from Google)' : '(optional)'}
          </Text>
          <TextInput
            testID="input-email"
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              if (saved) setSaved(false);
            }}
            editable={!isGoogleAccount}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="you@example.com"
            placeholderTextColor="#A8A29E"
            className={`rounded-2xl px-4 py-3 text-sm text-stone-900 border ${
              isGoogleAccount
                ? 'bg-stone-100 border-stone-200 text-stone-600'
                : 'bg-stone-50 border-stone-200'
            }`}
          />
          {isGoogleAccount ? (
            <Text className="text-[11px] text-stone-500 mt-1.5">
              This email comes from your Google account.
            </Text>
          ) : null}
          {errors.email ? (
            <Text testID="error-email" className="text-xs text-red-600 mt-1.5">
              {errors.email}
            </Text>
          ) : null}

          <View className="flex-row items-center justify-between mb-1.5 mt-4">
            <Text className="text-xs font-bold text-stone-600">
              Phone number {phoneIsVerified ? '' : '(optional)'}
            </Text>
            {phoneIsVerified ? (
              <View
                testID="phone-verified-badge"
                className="bg-green-100 rounded-full px-2.5 py-0.5 flex-row items-center"
              >
                <Ionicons name="checkmark-circle" size={12} color="#15803D" />
                <Text className="text-[10px] font-bold text-green-800 ml-1">
                  OTP VERIFIED
                </Text>
              </View>
            ) : null}
          </View>
          <TextInput
            testID="input-phone"
            value={phoneIsVerified ? formatPhoneForDisplay(phone) : phone}
            onChangeText={(value) => {
              setPhone(value);
              if (saved) setSaved(false);
            }}
            editable={!phoneIsVerified}
            keyboardType="phone-pad"
            placeholder="+91 98765 43210"
            placeholderTextColor="#A8A29E"
            className={`rounded-2xl px-4 py-3 text-sm border ${
              phoneIsVerified
                ? 'bg-stone-100 border-stone-200 text-stone-700 font-semibold'
                : 'bg-stone-50 border-stone-200 text-stone-900'
            }`}
          />
          {phoneIsVerified ? (
            <Text className="text-[11px] text-stone-500 mt-1.5 leading-4">
              Verified via Firebase OTP. Changing a login phone number requires
              OTP re-verification.
            </Text>
          ) : null}
          {errors.phone ? (
            <Text testID="error-phone" className="text-xs text-red-600 mt-1.5">
              {errors.phone}
            </Text>
          ) : null}

          <Pressable
            testID="save-profile-button"
            accessibilityRole="button"
            disabled={isSaving}
            onPress={handleSave}
            className="mt-6 bg-brand-800 rounded-2xl py-3.5 items-center flex-row justify-center"
          >
            {isSaving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : null}
            <Text
              className={`text-sm font-bold text-white ${
                isSaving ? 'ml-2' : ''
              }`}
            >
              {isSaving
                ? 'Saving…'
                : isAuthenticated
                  ? 'Save profile'
                  : 'Save on this device'}
            </Text>
          </Pressable>

          {serverError ? (
            <View
              testID="profile-save-error"
              className="mt-3 bg-red-50 border border-red-200 rounded-2xl p-3"
            >
              <Text className="text-xs text-red-700 leading-4">
                {serverError}
              </Text>
            </View>
          ) : null}
        </View>

        {saved ? (
          <View
            testID="profile-saved-banner"
            className="mt-4 bg-green-50 border border-green-300 rounded-3xl p-4"
          >
            <View className="flex-row items-center">
              <Ionicons
                name="checkmark-circle"
                size={20}
                color={colors.primary}
              />
              <Text className="ml-2 text-sm font-extrabold text-green-900">
                {isAuthenticated
                  ? 'Profile updated!'
                  : 'Profile saved on this device!'}
              </Text>
            </View>
            <Text className="text-xs text-green-900/80 mt-1.5 leading-4">
              {cloudProfile
                ? 'Your name and email are updated on Firebase Auth and saved to your SaviMane account.'
                : isAuthenticated
                  ? 'Your name is updated on Firebase Auth and saved locally. Set EXPO_PUBLIC_API_BASE_URL to sync profile changes to the cloud database.'
                  : 'Changes are stored in AsyncStorage on this device. Log in to attach a verified Firebase account.'}
            </Text>
            <Pressable
              testID="profile-saved-done"
              accessibilityRole="button"
              onPress={handleDone}
              className="mt-3 bg-green-800 rounded-xl py-2.5 items-center"
            >
              <Text className="text-xs font-bold text-white">
                Done — back to Profile
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View className="bg-amber-50 rounded-2xl p-4 mt-4 border border-amber-200">
          <Text className="text-xs text-amber-900 leading-4">
            {cloudProfile
              ? 'Firebase Authentication verifies your identity, and your name and email are synced to your SaviMane account. Delivery addresses, favorites and food preferences are managed from Home and Profile.'
              : 'Firebase Authentication verifies your identity and stores your login phone, email and display name. Your delivery addresses, favorites and preferences stay on this device until EXPO_PUBLIC_API_BASE_URL connects the SaviMane backend.'}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}
