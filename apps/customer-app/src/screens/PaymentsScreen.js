import React from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatCurrencyINR } from '@savimane/shared-utils';
import { useAuthStore } from '../store/useAuthStore';
import { isBackendEnabled } from '../config/apiConfig';
import { usePayments } from '../hooks/useAccountQueries';
import { formatDateTime } from '../utils/orderStatus';
import ScreenHeader from '../components/ScreenHeader';
import { LoadingView, ErrorView, EmptyView } from '../components/StateViews';
import { colors } from '../theme/colors';

const PAYMENT_STATUS_STYLES = {
  CAPTURED: { badge: 'bg-green-100', text: 'text-green-800', label: 'CAPTURED' },
  CREATED: { badge: 'bg-amber-100', text: 'text-amber-800', label: 'CREATED' },
  PENDING: { badge: 'bg-amber-100', text: 'text-amber-800', label: 'PENDING' },
  FAILED: { badge: 'bg-red-100', text: 'text-red-700', label: 'FAILED' },
  REFUNDED: { badge: 'bg-sky-100', text: 'text-sky-800', label: 'REFUNDED' },
  PARTIALLY_REFUNDED: {
    badge: 'bg-sky-100',
    text: 'text-sky-800',
    label: 'PARTIALLY REFUNDED',
  },
};

function paymentStyle(status) {
  return (
    PAYMENT_STATUS_STYLES[status] || {
      badge: 'bg-stone-100',
      text: 'text-stone-700',
      label: status || 'UNKNOWN',
    }
  );
}

export default function PaymentsScreen({ navigation }) {
  const isAuthenticated = useAuthStore(
    (state) => state.status === 'authenticated'
  );
  const backendEnabled = isBackendEnabled();
  const live = isAuthenticated && backendEnabled;

  const {
    data: payments,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = usePayments({ enabled: live });

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title="Payments"
        subtitle="Server-recorded Razorpay payment attempts"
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
              Log in to see the payment history for your subscriptions.
            </Text>
            <Pressable
              testID="payments-login-button"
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
            testID="payments-backend-disabled"
            className="bg-amber-50 border border-amber-200 rounded-3xl p-4"
          >
            <Text className="text-sm font-extrabold text-amber-900">
              Backend is not connected in this build
            </Text>
            <Text className="text-xs text-amber-900/80 mt-1.5 leading-4">
              Payments are recorded by the SaviMane server after Razorpay
              verification. Set EXPO_PUBLIC_API_BASE_URL to see real payment
              history — no sample payments are invented.
            </Text>
          </View>
        ) : isLoading ? (
          <LoadingView label="Loading your payments..." />
        ) : isError ? (
          <ErrorView message={error?.message} onRetry={() => refetch()} />
        ) : !payments || payments.length === 0 ? (
          <EmptyView
            title="No payments yet"
            message="When you pay for a PENDING subscription through Razorpay, the verified payment will be listed here."
          />
        ) : (
          <>
            {payments.map((payment) => {
              const style = paymentStyle(payment.status);
              return (
                <View
                  key={payment.id}
                  testID={`payment-card-${payment.id}`}
                  className="bg-white rounded-3xl border border-stone-200 p-4 mt-3"
                >
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center flex-1 pr-2">
                      <Ionicons
                        name="wallet-outline"
                        size={19}
                        color={colors.primary}
                      />
                      <Text className="ml-2 text-base font-extrabold text-stone-900">
                        {formatCurrencyINR(payment.amount)}{' '}
                        <Text className="text-xs font-semibold text-stone-500">
                          {payment.currency || 'INR'}
                        </Text>
                      </Text>
                    </View>
                    <View
                      className={`${style.badge} rounded-full px-2.5 py-0.5`}
                    >
                      <Text className={`text-[10px] font-bold ${style.text}`}>
                        {style.label}
                      </Text>
                    </View>
                  </View>

                  <View className="mt-3" style={{ gap: 4 }}>
                    <Text className="text-xs text-stone-600">
                      Paid on {formatDateTime(payment.createdAt)}
                    </Text>
                    {payment.method ? (
                      <Text className="text-[11px] text-stone-500">
                        Method: {payment.method}
                      </Text>
                    ) : null}
                    {payment.razorpayPaymentId ? (
                      <Text className="text-[11px] text-stone-500">
                        Razorpay payment: {payment.razorpayPaymentId}
                      </Text>
                    ) : null}
                    <Text className="text-[11px] text-stone-400">
                      Order: {payment.razorpayOrderId}
                    </Text>
                    <Text className="text-[11px] text-stone-400">
                      Subscription: {String(payment.subscriptionId).slice(0, 8)}…
                    </Text>
                  </View>
                </View>
              );
            })}

            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Subscriptions')}
              className="mt-4 bg-white border border-stone-300 rounded-2xl py-3 items-center"
            >
              <Text className="text-sm font-bold text-brand-800">
                View my subscriptions
              </Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </View>
  );
}
