import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Switch,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { formatPhoneForDisplay } from '@savimane/validation';
import { usePreferenceStore } from '../store/usePreferenceStore';
import { useUserStore } from '../store/useUserStore';
import { useAuthStore } from '../store/useAuthStore';
import { queryClient } from '../store/queryClient';
import { getAuthDisplayDetails } from '../utils/authHelpers';
import { isBackendEnabled } from '../config/apiConfig';
import { useAccountSync } from '../hooks/useAccountSync';
import { useAddressMutations } from '../hooks/useAccountQueries';
import * as accountService from '../services/accountService';
import { foodItems } from '../data/foodItems';
import { filterFoodItems, getCombinationLabel } from '../utils/menuFilters';
import PreferenceSelector from '../components/PreferenceSelector';
import FoodCard from '../components/FoodCard';
import SectionHeader from '../components/SectionHeader';
import { colors } from '../theme/colors';

export default function ProfileScreen({ navigation }) {
  const foodPreference = usePreferenceStore((state) => state.foodPreference);
  const cuisine = usePreferenceStore((state) => state.cuisine);

  const profile = useUserStore((state) => state.profile);
  const addresses = useUserStore((state) => state.addresses);
  const selectedAddressId = useUserStore((state) => state.selectedAddressId);
  const selectAddress = useUserStore((state) => state.selectAddress);
  const favorites = useUserStore((state) => state.favorites);
  const notificationsEnabled = useUserStore(
    (state) => state.notificationsEnabled
  );
  const setNotificationsEnabled = useUserStore(
    (state) => state.setNotificationsEnabled
  );

  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const signOut = useAuthStore((state) => state.signOut);
  const isAuthenticated = status === 'authenticated' && Boolean(user);
  const backendEnabled = isBackendEnabled();
  const live = isAuthenticated && backendEnabled;

  const { cloudSynced, cloudSyncError, retryCloudSync } = useAccountSync();
  const { selectAddress: selectAddressServer } = useAddressMutations();

  const details = getAuthDisplayDetails(user, profile?.name);

  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [addressError, setAddressError] = useState('');
  const [settingsError, setSettingsError] = useState('');
  const [settingsBusy, setSettingsBusy] = useState(false);

  const allFavoriteItems = foodItems.filter((item) =>
    favorites.includes(item.id)
  );
  // Never show favorite dishes that conflict with the active preference.
  const compatibleFavorites = filterFoodItems(
    allFavoriteItems,
    foodPreference,
    cuisine
  );
  const hiddenFavoritesCount =
    allFavoriteItems.length - compatibleFavorites.length;

  const handleConfirmLogout = async () => {
    if (isLoggingOut) return;
    setLogoutError('');
    setIsLoggingOut(true);
    try {
      await signOut();
      queryClient.clear();
      navigation.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    } catch (error) {
      setLogoutError(
        error?.message ||
          'Could not log out cleanly. Please check your connection and try again.'
      );
      setIsLoggingOut(false);
    }
  };

  const handleSelectAddress = async (addressId) => {
    setAddressError('');
    if (!live) {
      selectAddress(addressId);
      return;
    }
    try {
      await selectAddressServer.mutateAsync(addressId);
    } catch (err) {
      setAddressError(
        err?.message || 'Could not update your selected delivery address.'
      );
    }
  };

  const handleToggleNotifications = async (value) => {
    setSettingsError('');
    setNotificationsEnabled(value);
    if (!live) return;
    setSettingsBusy(true);
    try {
      const updated = await accountService.updateProfile({
        notificationsEnabled: value,
      });
      setNotificationsEnabled(updated?.notificationsEnabled !== false);
    } catch (err) {
      setNotificationsEnabled(!value);
      setSettingsError(
        err?.message || 'Could not save your notification preference.'
      );
    } finally {
      setSettingsBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-cream">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
      >
        <View className="flex-row items-center justify-between mb-4">
          <View>
            <Text className="text-2xl font-extrabold text-brand-900">
              Profile
            </Text>
            <Text className="text-xs text-stone-500 mt-0.5">
              Your account, food preferences and saved dishes
            </Text>
          </View>
          <View
            testID="profile-auth-status-pill"
            className={`rounded-full px-2.5 py-1 ${
              isAuthenticated ? 'bg-green-100' : 'bg-amber-100'
            }`}
          >
            <Text
              className={`text-[10px] font-bold ${
                isAuthenticated ? 'text-green-800' : 'text-amber-800'
              }`}
            >
              {isAuthenticated ? 'SIGNED IN' : 'GUEST'}
            </Text>
          </View>
        </View>

        {/* User identity card */}
        <View className="bg-white rounded-3xl border border-stone-200 p-4">
          <View className="flex-row items-center">
            {profile?.photoURL ? (
              <Image
                source={{ uri: profile.photoURL }}
                style={{ width: 64, height: 64, borderRadius: 32 }}
              />
            ) : (
              <View className="w-16 h-16 rounded-full bg-brand-800 items-center justify-center">
                <Text className="text-xl font-extrabold text-white">
                  {details.initials}
                </Text>
              </View>
            )}
            <View className="ml-3.5 flex-1">
              <Text
                testID="profile-display-name"
                className="text-lg font-extrabold text-stone-900"
              >
                {profile?.name}
              </Text>
              <View
                testID="auth-provider-badge"
                className="self-start bg-brand-50 rounded-full px-2.5 py-0.5 mt-1"
              >
                <Text className="text-[11px] font-bold text-brand-800">
                  {details.providerLabel}
                </Text>
              </View>
              {profile?.email ? (
                <Text
                  testID="profile-email"
                  className="text-xs text-stone-600 mt-1"
                >
                  {profile.email}
                </Text>
              ) : null}
              {profile?.phone ? (
                <Text
                  testID="profile-phone"
                  className="text-xs text-stone-600 mt-0.5"
                >
                  {formatPhoneForDisplay(profile.phone)}
                </Text>
              ) : null}
            </View>
          </View>
          <View className="flex-row items-center justify-between mt-4 pt-3 border-t border-stone-100">
            <Text className="text-xs text-stone-500">
              {isAuthenticated
                ? `Account since ${profile?.memberSince || '2026'}`
                : 'Browsing as guest on this device'}
            </Text>
            <Pressable
              testID="open-edit-profile"
              accessibilityRole="button"
              onPress={() => navigation.navigate('EditProfile')}
              className="flex-row items-center bg-brand-50 rounded-xl px-3 py-1.5"
            >
              <Ionicons
                name="create-outline"
                size={14}
                color={colors.primary}
              />
              <Text className="ml-1 text-xs font-bold text-brand-800">
                Edit profile
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Cloud sync status for authenticated accounts */}
        {isAuthenticated && backendEnabled ? (
          <View
            testID="cloud-sync-status"
            className={`rounded-2xl p-3.5 mt-3 border ${
              cloudSyncError
                ? 'bg-red-50 border-red-200'
                : cloudSynced
                  ? 'bg-green-50 border-green-200'
                  : 'bg-sky-50 border-sky-200'
            }`}
          >
            <View className="flex-row items-center">
              <Ionicons
                name={
                  cloudSyncError
                    ? 'cloud-offline-outline'
                    : cloudSynced
                      ? 'cloud-done-outline'
                      : 'cloud-upload-outline'
                }
                size={18}
                color={cloudSyncError ? '#DC2626' : colors.primary}
              />
              <Text className="ml-2 flex-1 text-xs font-bold text-stone-800">
                {cloudSyncError
                  ? 'Cloud sync failed'
                  : cloudSynced
                    ? 'Cloud sync active'
                    : 'Syncing your account…'}
              </Text>
            </View>
            <Text className="text-[11px] text-stone-600 mt-1.5 leading-4">
              {cloudSyncError
                ? cloudSyncError
                : cloudSynced
                  ? 'Your profile, addresses, favorites and support tickets are saved to your SaviMane account.'
                  : 'Fetching your saved account details from the SaviMane server.'}
            </Text>
            {cloudSyncError ? (
              <Pressable
                testID="cloud-sync-retry-button"
                accessibilityRole="button"
                onPress={() => retryCloudSync()}
                className="mt-2.5 self-start bg-brand-800 rounded-xl px-3 py-1.5"
              >
                <Text className="text-[11px] font-bold text-white">Retry sync</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {isAuthenticated && !backendEnabled ? (
          <View
            testID="cloud-sync-disabled"
            className="rounded-2xl p-3.5 mt-3 bg-amber-50 border border-amber-200"
          >
            <Text className="text-xs font-bold text-amber-900">
              Cloud sync is off in this build
            </Text>
            <Text className="text-[11px] text-amber-900/80 mt-1 leading-4">
              Firebase sign-in is real, but settings EXPO_PUBLIC_API_BASE_URL
              connects the account, addresses, favorites and subscriptions to
              the SaviMane backend.
            </Text>
          </View>
        ) : null}

        {/* Guest -> Login prompt OR Authenticated session & Logout */}
        {!isAuthenticated ? (
          <View
            testID="guest-login-card"
            className="bg-white rounded-3xl border border-brand-200 p-4 mt-4"
          >
            <View className="flex-row items-center">
              <View className="w-10 h-10 rounded-xl bg-brand-50 items-center justify-center">
                <Ionicons
                  name="person-add-outline"
                  size={20}
                  color={colors.primary}
                />
              </View>
              <Text className="ml-2.5 flex-1 text-base font-extrabold text-stone-900">
                Sign in to your account
              </Text>
            </View>
            <Text className="text-xs text-stone-600 mt-2.5 leading-5">
              Log in with your phone number (OTP) or Google account. Your login
              session will be verified by Firebase Authentication — not stored
              as a fake local profile.
            </Text>
            <Pressable
              testID="profile-login-button"
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate('Login', { returnTo: 'ProfileTab' })
              }
              className="mt-3.5 bg-brand-800 rounded-2xl py-3.5 items-center"
            >
              <Text className="text-sm font-bold text-white">
                Log in with Phone or Google
              </Text>
            </Pressable>
          </View>
        ) : (
          <View
            testID="auth-session-card"
            className="bg-white rounded-3xl border border-green-200 p-4 mt-4"
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center">
                <Ionicons
                  name="shield-checkmark"
                  size={19}
                  color={colors.primary}
                />
                <Text className="ml-2 text-sm font-extrabold text-stone-900">
                  Firebase session active
                </Text>
              </View>
              <View className="w-2.5 h-2.5 rounded-full bg-green-500" />
            </View>

            <View className="mt-3 pt-3 border-t border-stone-100" style={{ gap: 8 }}>
              <View className="flex-row justify-between">
                <Text className="text-xs text-stone-500">Sign-in method</Text>
                <Text className="text-xs font-bold text-stone-800">
                  {details.isGoogleUser ? 'Google' : 'Phone OTP'}
                </Text>
              </View>
              {user?.phoneNumber ? (
                <View className="flex-row justify-between items-center">
                  <Text className="text-xs text-stone-500">
                    Verified phone
                  </Text>
                  <View className="flex-row items-center">
                    <Ionicons name="checkmark-circle" size={13} color="#16A34A" />
                    <Text className="ml-1 text-xs font-bold text-stone-800">
                      {formatPhoneForDisplay(user.phoneNumber)}
                    </Text>
                  </View>
                </View>
              ) : null}
              {user?.email ? (
                <View className="flex-row justify-between">
                  <Text className="text-xs text-stone-500">Account email</Text>
                  <Text
                    numberOfLines={1}
                    className="text-xs font-bold text-stone-800 ml-3 flex-shrink"
                  >
                    {user.email}
                  </Text>
                </View>
              ) : null}
              <View className="flex-row justify-between items-center">
                <Text className="text-xs text-stone-500">Firebase UID</Text>
                <Text
                  testID="profile-uid"
                  className="text-[11px] font-mono text-stone-700"
                >
                  {user?.uid}
                </Text>
              </View>
            </View>

            <Text className="text-[11px] text-stone-500 mt-3 leading-4">
              Firebase keeps you signed in on this device across app restarts
              until you log out.
            </Text>

            <Pressable
              testID="logout-button"
              accessibilityRole="button"
              onPress={() => {
                setLogoutConfirmOpen(true);
                setLogoutError('');
              }}
              className="mt-4 bg-red-50 border border-red-200 rounded-2xl py-3 flex-row items-center justify-center"
            >
              <Ionicons name="log-out-outline" size={18} color="#DC2626" />
              <Text className="ml-2 text-sm font-bold text-red-700">
                Log out
              </Text>
            </Pressable>

            {logoutConfirmOpen ? (
              <View
                testID="logout-confirm-box"
                className="mt-3 bg-stone-50 border border-stone-200 rounded-2xl p-3.5"
              >
                <Text className="text-xs font-bold text-stone-900">
                  Log out of SaviMane on this device?
                </Text>
                <Text className="text-[11px] text-stone-600 mt-1 leading-4">
                  You will need to verify your phone OTP or Google account again
                  next time you log in. Local favorites and food preferences are
                  kept on this device.
                </Text>
                <View className="flex-row mt-3" style={{ gap: 10 }}>
                  <Pressable
                    testID="cancel-logout-button"
                    accessibilityRole="button"
                    onPress={() => setLogoutConfirmOpen(false)}
                    className="flex-1 bg-white border border-stone-300 rounded-xl py-2.5 items-center"
                  >
                    <Text className="text-xs font-bold text-stone-700">
                      Cancel
                    </Text>
                  </Pressable>
                  <Pressable
                    testID="confirm-logout-button"
                    accessibilityRole="button"
                    disabled={isLoggingOut}
                    onPress={handleConfirmLogout}
                    className="flex-1 bg-red-600 rounded-xl py-2.5 items-center flex-row justify-center"
                  >
                    {isLoggingOut ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : null}
                    <Text className="ml-1.5 text-xs font-bold text-white">
                      {isLoggingOut ? 'Logging out…' : 'Yes, log out'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {logoutError ? (
              <Text
                testID="logout-error"
                className="text-xs text-red-600 mt-2 text-center"
              >
                {logoutError}
              </Text>
            ) : null}
          </View>
        )}

        {/* Account & orders shortcuts */}
        <View className="bg-white rounded-3xl border border-stone-200 mt-4 overflow-hidden">
          {[
            {
              label: 'Subscriptions & plans',
              icon: 'card-outline',
              screen: 'Subscriptions',
              testID: 'profile-subscriptions-link',
            },
            {
              label: 'My orders',
              icon: 'receipt-outline',
              screen: 'Orders',
              testID: 'profile-orders-link',
            },
            {
              label: 'Payments',
              icon: 'wallet-outline',
              screen: 'Payments',
              testID: 'profile-payments-link',
            },
            {
              label: 'Notifications',
              icon: 'notifications-outline',
              screen: 'Notifications',
              testID: 'profile-notifications-link',
            },
            {
              label: 'Delivery addresses',
              icon: 'location-outline',
              screen: 'Addresses',
              testID: 'profile-addresses-link',
            },
          ].map((item, index) => (
            <Pressable
              key={item.screen}
              testID={item.testID}
              accessibilityRole="button"
              onPress={() => navigation.navigate(item.screen)}
              className={`flex-row items-center justify-between px-4 py-3.5 ${
                index > 0 ? 'border-t border-stone-100' : ''
              }`}
            >
              <View className="flex-row items-center">
                <Ionicons name={item.icon} size={19} color={colors.primary} />
                <Text className="ml-2.5 text-sm font-bold text-stone-800">
                  {item.label}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={17}
                color={colors.textMuted}
              />
            </Pressable>
          ))}
        </View>

        {/* Food preference */}
        <Text className="text-base font-extrabold text-stone-900 mt-6 mb-2.5">
          Food preference
        </Text>
        <PreferenceSelector compact />

        {/* Saved addresses */}
        <View className="mt-6">
          <SectionHeader
            title="Saved addresses"
            subtitle={
              live
                ? 'Synced to your account — selected address is used for deliveries'
                : 'Selected address is used for Home delivery info'
            }
            rightLabel="Manage"
            onRightPress={() => navigation.navigate('Addresses')}
          />
          {addressError ? (
            <Text
              testID="profile-address-error"
              className="text-xs text-red-600 mb-2"
            >
              {addressError}
            </Text>
          ) : null}
          {addresses.length === 0 ? (
            <View className="bg-white rounded-2xl border border-dashed border-stone-300 p-5 items-center">
              <Ionicons name="location-outline" size={26} color={colors.primary} />
              <Text className="mt-2 text-sm font-bold text-stone-800">
                No saved addresses
              </Text>
              <Text className="mt-1 text-xs text-stone-500 text-center">
                Add a delivery address so we know where to bring your meals.
              </Text>
              <Pressable
                testID="profile-add-address-button"
                accessibilityRole="button"
                onPress={() => navigation.navigate('Addresses')}
                className="mt-3 bg-brand-800 rounded-xl px-3.5 py-2"
              >
                <Text className="text-xs font-bold text-white">
                  Add delivery address
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {addresses.map((addr) => {
                const selected = addr.id === selectedAddressId;
                return (
                  <Pressable
                    key={addr.id}
                    testID={`profile-address-${addr.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => handleSelectAddress(addr.id)}
                    className={`bg-white rounded-2xl p-4 border flex-row items-start ${
                      selected ? 'border-green-600' : 'border-stone-200'
                    }`}
                  >
                    <Ionicons
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={20}
                      color={selected ? colors.primary : '#A8A29E'}
                    />
                    <View className="ml-3 flex-1">
                      <View className="flex-row items-center">
                        <Text className="text-sm font-extrabold text-stone-900">
                          {addr.label}
                        </Text>
                        {selected ? (
                          <View className="ml-2 bg-green-100 rounded-full px-2 py-0.5">
                            <Text className="text-[10px] font-bold text-green-800">
                              Delivering here
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text className="text-xs text-stone-700 mt-1">
                        {addr.line1}
                        {addr.line2 ? `, ${addr.line2}` : ''}
                      </Text>
                      <Text className="text-xs font-semibold text-stone-800 mt-0.5">
                        {addr.city} – {addr.pincode}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {/* Favorites */}
        <View className="mt-6">
          <SectionHeader
            title={`My favorites (${favorites.length})`}
            subtitle={
              live
                ? 'Synced to your account — heart any dish to save it'
                : 'Heart any dish to save it on this device'
            }
          />
          {allFavoriteItems.length === 0 ? (
            <View className="bg-white rounded-2xl border border-dashed border-stone-300 p-5 items-center">
              <Ionicons name="heart-outline" size={28} color={colors.primary} />
              <Text className="mt-2 text-sm font-bold text-stone-800">
                No favorite dishes yet
              </Text>
              <Text className="mt-1 text-xs text-stone-500 text-center">
                Open any dish from Home or Menu and tap the heart icon.
              </Text>
            </View>
          ) : compatibleFavorites.length === 0 ? (
            <View
              testID="favorites-hidden-notice"
              className="bg-amber-50 rounded-2xl border border-amber-200 p-4"
            >
              <Text className="text-xs font-bold text-amber-900">
                {hiddenFavoritesCount} saved dish(es) hidden for dietary safety
              </Text>
              <Text className="text-xs text-amber-900/80 mt-1 leading-4">
                They belong to a different Veg/Non-Veg or cuisine preference.
                Switch your preference above to view them.
              </Text>
            </View>
          ) : (
            <View>
              {hiddenFavoritesCount > 0 ? (
                <Text className="text-xs text-amber-800 mb-2.5">
                  {hiddenFavoritesCount} other favorite(s) hidden because they
                  don’t match {getCombinationLabel(foodPreference, cuisine)}.
                </Text>
              ) : null}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingRight: 16 }}
              >
                {compatibleFavorites.map((item) => (
                  <FoodCard
                    key={item.id}
                    item={item}
                    variant="rail"
                    onPress={() =>
                      navigation.navigate('FoodDetail', {
                        foodId: item.id,
                      })
                    }
                  />
                ))}
              </ScrollView>
            </View>
          )}
        </View>

        {/* Settings & support */}
        <View className="bg-white rounded-3xl border border-stone-200 p-4 mt-6">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center flex-1 pr-2">
              <Ionicons
                name="notifications-outline"
                size={20}
                color={colors.primary}
              />
              <View className="ml-2.5 flex-1">
                <Text className="text-sm font-bold text-stone-900">
                  Meal reminders
                </Text>
                <Text className="text-xs text-stone-500">
                  {live
                    ? settingsBusy
                      ? 'Saving to your account…'
                      : 'Synced to your account'
                    : 'Stored on this device'}
                </Text>
              </View>
            </View>
            <Switch
              testID="notifications-switch"
              value={notificationsEnabled}
              onValueChange={handleToggleNotifications}
              disabled={settingsBusy}
              trackColor={{ false: '#D6D3D1', true: '#86EFAC' }}
              thumbColor={notificationsEnabled ? colors.primary : '#FFFFFF'}
            />
          </View>

          {settingsError ? (
            <Text
              testID="profile-settings-error"
              className="text-xs text-red-600 mt-2"
            >
              {settingsError}
            </Text>
          ) : null}

          <Text className="text-[11px] text-stone-500 mt-2.5 leading-4">
            In-app notifications are saved to your account and appear in the
            Notifications screen. Device push delivery is not enabled in this
            build unless a native Firebase Messaging build is configured.
          </Text>

          <Pressable
            testID="profile-support-button"
            accessibilityRole="button"
            onPress={() => navigation.navigate('Support')}
            className="flex-row items-center justify-between mt-4 pt-4 border-t border-stone-100"
          >
            <View className="flex-row items-center">
              <Ionicons
                name="headset-outline"
                size={20}
                color={colors.primary}
              />
              <Text className="ml-2.5 text-sm font-bold text-stone-900">
                Customer support &amp; FAQs
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        </View>

        {/* Honest explanation of what is real */}
        <View className="bg-brand-50 rounded-2xl p-4 mt-5">
          <Text className="text-xs font-extrabold text-brand-900">
            What is real — and what is local sample data?
          </Text>
          <Text className="text-xs text-brand-900/80 mt-1.5 leading-4">
            {live
              ? 'Firebase verifies your identity. Your profile, addresses, favorites, support tickets, subscriptions and payments are stored in the SaviMane PostgreSQL backend. Menus come from the backend catalog; Razorpay payments activate plans only after server verification.'
              : 'Phone OTP login, Google sign-in, staying signed in after reload, and Logout are real Firebase Authentication. Menus, addresses, favorites, subscription status and delivery tracking are local sample data on this device until EXPO_PUBLIC_API_BASE_URL connects the backend.'}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
