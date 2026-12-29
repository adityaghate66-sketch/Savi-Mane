import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { formatCurrencyINR } from '@savimane/shared-utils';
import { useAuthStore } from '../store/useAuthStore';
import { useUserStore } from '../store/useUserStore';
import { isBackendEnabled } from '../config/apiConfig';
import {
  useSubscriptions,
  useCancelSubscription,
  useRenewSubscription,
} from '../hooks/useSubscriptionQueries';
import { payForSubscription } from '../services/checkoutService';
import { describePaymentError } from '../services/razorpayCheckout';
import ScreenHeader from '../components/ScreenHeader';
import { LoadingView, ErrorView, EmptyView } from '../components/StateViews';
import { colors } from '../theme/colors';

const STATUS_STYLES = {
  ACTIVE: { badge: 'bg-green-100', text: 'text-green-800', label: 'ACTIVE' },
  PENDING: { badge: 'bg-amber-100', text: 'text-amber-800', label: 'PENDING' },
  CANCELLED: { badge: 'bg-red-100', text: 'text-red-700', label: 'CANCELLED' },
  EXPIRED: { badge: 'bg-stone-200', text: 'text-stone-700', label: 'EXPIRED' },
};

function statusStyle(status) {
  return (
    STATUS_STYLES[status] || {
      badge: 'bg-stone-100',
      text: 'text-stone-700',
      label: status || 'UNKNOWN',
    }
  );
}

export default function SubscriptionsScreen({ navigation }) {
  const isAuthenticated = useAuthStore(
    (state) => state.status === 'authenticated'
  );
  const profile = useUserStore((state) => state.profile);
  const backendEnabled = isBackendEnabled();
  const live = isAuthenticated && backendEnabled;
  const queryClient = useQueryClient();

  const [payingId, setPayingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [renewingId, setRenewingId] = useState(null);
  const [paymentError, setPaymentError] = useState('');
  const [paymentMessage, setPaymentMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  const {
    data: subscriptions,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useSubscriptions({ enabled: live });

  const cancelMutation = useCancelSubscription();
  const renewMutation = useRenewSubscription();

  const handlePay = async (subscription) => {
    if (payingId) return;
    setPaymentError('');
    setPaymentMessage('');
    setPayingId(subscription.id);
    try {
      const { verification } = await payForSubscription({
        subscription,
        prefill: {
          name:
            profile?.name && profile.name !== 'Guest User' ? profile.name : '',
          email: profile?.email || '',
          contact: profile?.phone || '',
        },
      });
      await queryClient.invalidateQueries({ queryKey: ['subscriptions'] });
      await queryClient.invalidateQueries({ queryKey: ['payments'] });
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      if (!verification || !verification.success) {
        throw new Error(
          'The server could not confirm this payment. Your subscription was not activated.'
        );
      }
      setPaymentMessage(
        verification.activated
          ? `Payment verified. Your ${subscription.planName || 'subscription'} is now ACTIVE.`
          : `Payment verified. Your ${subscription.planName || 'subscription'} has been updated.`
      );
    } catch (err) {
      setPaymentError(describePaymentError(err));
      queryClient.invalidateQueries({ queryKey: ['subscriptions'] });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
    } finally {
      setPayingId(null);
    }
  };

  const handleCancel = async (subscription) => {
    if (cancellingId) return;
    setActionError('');
    setActionMessage('');
    setCancellingId(subscription.id);
    try {
      await cancelMutation.mutateAsync(subscription.id);
      setActionMessage(
        `${subscription.planName || 'Subscription'} was cancelled. Future meals are stopped and historical orders are kept.`
      );
    } catch (err) {
      setActionError(err?.message || 'Could not cancel this subscription.');
    } finally {
      setCancellingId(null);
    }
  };

  const handleRenew = async (subscription) => {
    if (renewingId) return;
    setActionError('');
    setActionMessage('');
    setRenewingId(subscription.id);
    try {
      const renewed = await renewMutation.mutateAsync(subscription.id);
      setActionMessage(
        `Renewal created as ${renewed?.status || 'PENDING'}. Pay for it below to activate your new plan.`
      );
    } catch (err) {
      setActionError(err?.message || 'Could not renew this subscription.');
    } finally {
      setRenewingId(null);
    }
  };

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title="My Subscriptions"
        subtitle="Server-verified plans and payments"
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
            <Text className="mb-2 text-sm text-stone-600">
              Log in to view your subscriptions, pay pending plans and manage
              renewals.
            </Text>
            <Pressable
              testID="home-login-button"
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate('Login', { returnTo: 'PlansTab' })
              }
              className="mt-3 bg-brand-800 rounded-xl py-3 items-center flex-row justify-center"
            >
              <Ionicons name="log-in-outline" size={16} color="#FFFFFF" />
              <Text className="ml-1.5 text-sm font-bold text-white">Log in</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Main', { screen: 'PlansTab' })}
              className="mt-3 bg-white border border-stone-300 rounded-xl py-3 items-center"
            >
              <Text className="text-sm font-bold text-brand-800">
                Browse plans
              </Text>
            </Pressable>
          </View>
        ) : !backendEnabled ? (
          <View
            testID="subscriptions-backend-disabled"
            className="bg-amber-50 border border-amber-200 rounded-3xl p-4"
          >
            <Text className="text-sm font-extrabold text-amber-900">
              Backend is not connected in this build
            </Text>
            <Text className="text-xs text-amber-900/80 mt-1.5 leading-4">
              Live subscriptions need EXPO_PUBLIC_API_BASE_URL pointing at the
              SaviMane API. Nothing is faked here — browse plans while the
              backend connection is off.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Main', { screen: 'PlansTab' })}
              className="mt-3 bg-brand-800 rounded-xl py-2.5 items-center"
            >
              <Text className="text-xs font-bold text-white">Browse plans</Text>
            </Pressable>
          </View>
        ) : isLoading ? (
          <LoadingView label="Loading your subscriptions..." />
        ) : isError ? (
          <ErrorView message={error?.message} onRetry={() => refetch()} />
        ) : (
          <>
            {paymentMessage ? (
              <View
                testID="subscription-payment-success"
                className="mb-3 bg-green-50 border border-green-300 rounded-2xl p-3.5"
              >
                <Text className="text-xs font-bold text-green-900">
                  {paymentMessage}
                </Text>
              </View>
            ) : null}
            {paymentError ? (
              <View
                testID="subscription-payment-error"
                className="mb-3 bg-amber-50 border border-amber-200 rounded-2xl p-3.5"
              >
                <Text className="text-xs font-bold text-amber-900">
                  {paymentError}
                </Text>
              </View>
            ) : null}
            {actionMessage ? (
              <View
                testID="subscription-action-success"
                className="mb-3 bg-green-50 border border-green-300 rounded-2xl p-3.5"
              >
                <Text className="text-xs font-bold text-green-900">
                  {actionMessage}
                </Text>
              </View>
            ) : null}
            {actionError ? (
              <View
                testID="subscription-action-error"
                className="mb-3 bg-red-50 border border-red-200 rounded-2xl p-3.5"
              >
                <Text className="text-xs font-bold text-red-700">
                  {actionError}
                </Text>
              </View>
            ) : null}

            {!subscriptions || subscriptions.length === 0 ? (
              <EmptyView
                title="No subscriptions yet"
                message="Choose a plan matched to your food preference. Subscriptions stay PENDING until Razorpay payment is verified by our server."
              />
            ) : (
              subscriptions.map((sub) => {
                const style = statusStyle(sub.status);
                const isPaying = payingId === sub.id;
                const isCancelling = cancellingId === sub.id;
                const isRenewing = renewingId === sub.id;
                const canPay = sub.status === 'PENDING';
                const canCancel =
                  sub.status === 'ACTIVE' || sub.status === 'PENDING';
                const canRenew =
                  sub.status === 'EXPIRED' || sub.status === 'CANCELLED';
                const busy = Boolean(payingId || cancellingId || renewingId);

                return (
                  <View
                    key={sub.id}
                    testID={`subscription-card-${sub.id}`}
                    className="bg-white rounded-3xl border border-stone-200 p-4 mt-3"
                  >
                    <View className="flex-row items-center justify-between">
                      <View className="flex-row items-center flex-1 pr-2">
                        <Ionicons
                          name="card-outline"
                          size={19}
                          color={colors.primary}
                        />
                        <Text className="ml-2 text-base font-extrabold text-stone-900 flex-1">
                          {sub.planName || 'Plan'}
                        </Text>
                      </View>
                      <View className={`${style.badge} rounded-full px-2.5 py-0.5`}>
                        <Text className={`text-[10px] font-bold ${style.text}`}>
                          {style.label}
                        </Text>
                      </View>
                    </View>

                    <View className="mt-3">
                      <Text className="text-sm font-semibold text-stone-700">
                        {sub.startDate} – {sub.endDate}
                      </Text>
                      <Text className="text-xs text-stone-500 mt-1">
                        {sub.totalMeals} meals · {sub.mealsDelivered} delivered
                        {sub.priceAmount > 0
                          ? ` · ${formatCurrencyINR(sub.priceAmount)}`
                          : ''}
                      </Text>
                      {sub.status === 'PENDING' ? (
                        <Text className="text-[11px] text-amber-800 mt-1.5 leading-4">
                          Waiting for server-verified Razorpay payment. No meals
                          are scheduled until this plan is ACTIVE.
                        </Text>
                      ) : null}
                    </View>

                    <View className="flex-row mt-3" style={{ gap: 8 }}>
                      {canPay ? (
                        <Pressable
                          testID={`subscription-pay-${sub.id}`}
                          accessibilityRole="button"
                          disabled={busy}
                          onPress={() => handlePay(sub)}
                          className={`flex-1 rounded-xl py-2.5 items-center flex-row justify-center ${
                            busy ? 'bg-brand-600' : 'bg-brand-800'
                          }`}
                        >
                          {isPaying ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : null}
                          <Text className="text-xs font-bold text-white ml-1">
                            {isPaying ? 'Opening Razorpay…' : 'Pay now'}
                          </Text>
                        </Pressable>
                      ) : null}

                      {canRenew ? (
                        <Pressable
                          testID={`subscription-renew-${sub.id}`}
                          accessibilityRole="button"
                          disabled={busy}
                          onPress={() => handleRenew(sub)}
                          className="flex-1 bg-brand-50 border border-brand-200 rounded-xl py-2.5 items-center flex-row justify-center"
                        >
                          {isRenewing ? (
                            <ActivityIndicator size="small" color={colors.primary} />
                          ) : null}
                          <Text className="text-xs font-bold text-brand-800 ml-1">
                            {isRenewing ? 'Renewing…' : 'Renew plan'}
                          </Text>
                        </Pressable>
                      ) : null}

                      {canCancel ? (
                        <Pressable
                          testID={`subscription-cancel-${sub.id}`}
                          accessibilityRole="button"
                          disabled={busy}
                          onPress={() => handleCancel(sub)}
                          className="flex-1 bg-red-50 border border-red-200 rounded-xl py-2.5 items-center flex-row justify-center"
                        >
                          {isCancelling ? (
                            <ActivityIndicator size="small" color="#DC2626" />
                          ) : null}
                          <Text className="text-xs font-bold text-red-700 ml-1">
                            {isCancelling ? 'Cancelling…' : 'Cancel'}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>

                    <Pressable
                      testID={`subscription-view-plan-${sub.id}`}
                      accessibilityRole="button"
                      onPress={() =>
                        navigation.navigate('PlanDetail', { planId: sub.planId })
                      }
                      className="mt-2 bg-stone-50 rounded-xl py-2.5 items-center"
                    >
                      <Text className="text-xs font-bold text-stone-700">
                        View plan details
                      </Text>
                    </Pressable>
                  </View>
                );
              })
            )}

            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Main', { screen: 'PlansTab' })}
              className="mt-4 bg-white border border-stone-300 rounded-2xl py-3 items-center"
            >
              <Text className="text-sm font-bold text-brand-800">
                Browse more plans
              </Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </View>
  );
}
