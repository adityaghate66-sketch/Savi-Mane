import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../store/useAuthStore';
import { isBackendEnabled } from '../config/apiConfig';
import {
  useNotifications,
  useMarkNotificationRead,
} from '../hooks/useAccountQueries';
import { formatDateTime } from '../utils/orderStatus';
import ScreenHeader from '../components/ScreenHeader';
import { LoadingView, ErrorView, EmptyView } from '../components/StateViews';
import { colors } from '../theme/colors';

const TYPE_ICONS = {
  subscription: 'card-outline',
  payment: 'wallet-outline',
  delivery: 'bicycle-outline',
  menu: 'restaurant-outline',
  announcement: 'megaphone-outline',
  general: 'notifications-outline',
};

export default function NotificationsScreen({ navigation }) {
  const isAuthenticated = useAuthStore(
    (state) => state.status === 'authenticated'
  );
  const backendEnabled = isBackendEnabled();
  const live = isAuthenticated && backendEnabled;

  const {
    data: notifications,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useNotifications({ enabled: live });
  const markReadMutation = useMarkNotificationRead();

  const [busyId, setBusyId] = useState(null);
  const [markAllBusy, setMarkAllBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const list = notifications || [];
  const unread = list.filter((item) => !item.isRead);

  const handleMarkRead = async (notification) => {
    if (!live || notification.isRead || busyId || markAllBusy) return;
    setActionError('');
    setBusyId(notification.id);
    try {
      await markReadMutation.mutateAsync(notification.id);
    } catch (err) {
      setActionError(
        err?.message || 'Could not mark this notification as read.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (!live || unread.length === 0 || markAllBusy) return;
    setActionError('');
    setMarkAllBusy(true);
    try {
      for (const item of unread) {
        // Sequential calls keep the per-notification server route simple.
        await markReadMutation.mutateAsync(item.id);
      }
    } catch (err) {
      setActionError(
        err?.message || 'Could not mark all notifications as read.'
      );
    } finally {
      setMarkAllBusy(false);
    }
  };

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title="Notifications"
        subtitle="Delivery updates, payments and announcements"
        rightElement={
          live && unread.length > 0 ? (
            <Pressable
              testID="mark-all-notifications-read"
              accessibilityRole="button"
              disabled={markAllBusy}
              onPress={handleMarkAllRead}
              className="bg-brand-50 border border-brand-200 rounded-full px-3 py-1.5"
            >
              <Text className="text-[11px] font-bold text-brand-800">
                {markAllBusy ? 'Marking…' : 'Mark all read'}
              </Text>
            </Pressable>
          ) : null
        }
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
        refreshControl={
          live ? (
            <RefreshControl
              refreshing={Boolean(isRefetching && !isLoading)}
              onRefresh={() => refetch()}
              tintColor={colors.primary}
            />
          ) : undefined
        }
      >
        {!isAuthenticated ? (
          <View>
            <Text className="text-sm text-stone-600 leading-5">
              Log in to see your notifications and delivery updates.
            </Text>
            <Pressable
              testID="notifications-login-button"
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate('Login', { returnTo: 'HomeTab' })
              }
              className="mt-3 bg-brand-800 rounded-xl py-3 items-center flex-row justify-center"
            >
              <Ionicons name="log-in-outline" size={16} color="#FFFFFF" />
              <Text className="ml-1.5 text-sm font-bold text-white">Log in</Text>
            </Pressable>
          </View>
        ) : !backendEnabled ? (
          <View
            testID="notifications-backend-disabled"
            className="bg-amber-50 border border-amber-200 rounded-3xl p-4"
          >
            <Text className="text-sm font-extrabold text-amber-900">
              Backend is not connected in this build
            </Text>
            <Text className="text-xs text-amber-900/80 mt-1.5 leading-4">
              In-app notifications are stored on the SaviMane server. Set
              EXPO_PUBLIC_API_BASE_URL to load them. No fake notifications are
              shown.
            </Text>
          </View>
        ) : isLoading ? (
          <LoadingView label="Loading your notifications..." />
        ) : isError ? (
          <ErrorView message={error?.message} onRetry={() => refetch()} />
        ) : (
          <>
            {actionError ? (
              <View
                testID="notifications-action-error"
                className="mb-3 bg-red-50 border border-red-200 rounded-2xl p-3.5"
              >
                <Text className="text-xs font-bold text-red-700">
                  {actionError}
                </Text>
              </View>
            ) : null}

            {list.length === 0 ? (
              <EmptyView
                title="No notifications yet"
                message="Order updates, delivery status changes and announcements will appear here."
              />
            ) : (
              <>
                <View className="flex-row items-center justify-between mb-1">
                  <Text
                    testID="notifications-unread-count"
                    className="text-xs font-bold text-stone-600"
                  >
                    {unread.length} unread of {list.length}
                  </Text>
                  <Text className="text-[11px] text-stone-400">
                    Tap an unread item to mark it read
                  </Text>
                </View>

                {list.map((notification) => {
                  const isBusy = busyId === notification.id;
                  const iconName =
                    TYPE_ICONS[notification.type] || TYPE_ICONS.general;
                  return (
                    <Pressable
                      key={notification.id}
                      testID={`notification-card-${notification.id}`}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: notification.isRead }}
                      onPress={() => handleMarkRead(notification)}
                      className={`rounded-3xl border p-4 mt-3 ${
                        notification.isRead
                          ? 'bg-white border-stone-200'
                          : 'bg-brand-50 border-brand-200'
                      }`}
                    >
                      <View className="flex-row items-start">
                        <View
                          className={`w-9 h-9 rounded-xl items-center justify-center ${
                            notification.isRead ? 'bg-stone-100' : 'bg-white'
                          }`}
                        >
                          <Ionicons
                            name={iconName}
                            size={18}
                            color={colors.primary}
                          />
                        </View>
                        <View className="ml-3 flex-1">
                          <View className="flex-row items-center">
                            <Text className="flex-1 text-sm font-extrabold text-stone-900">
                              {notification.title}
                            </Text>
                            {!notification.isRead ? (
                              <View className="w-2.5 h-2.5 rounded-full bg-brand-700 ml-2" />
                            ) : null}
                          </View>
                          <Text className="text-xs text-stone-600 mt-1 leading-4">
                            {notification.body}
                          </Text>
                          <View className="flex-row items-center justify-between mt-2">
                            <Text className="text-[11px] text-stone-400">
                              {formatDateTime(notification.createdAt)}
                              {notification.type
                                ? ` · ${String(notification.type).replace(/_/g, ' ')}`
                                : ''}
                            </Text>
                            {isBusy ? (
                              <ActivityIndicator
                                size="small"
                                color={colors.primary}
                              />
                            ) : !notification.isRead ? (
                              <Text
                                testID={`notification-mark-read-${notification.id}`}
                                className="text-[11px] font-bold text-brand-800"
                              >
                                Mark read
                              </Text>
                            ) : (
                              <Text className="text-[11px] text-stone-400">
                                Read
                              </Text>
                            )}
                          </View>
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
