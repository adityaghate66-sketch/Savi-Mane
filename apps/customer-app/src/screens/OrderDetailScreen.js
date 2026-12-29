import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatCurrencyINR } from '@savimane/shared-utils';
import { useAuthStore } from '../store/useAuthStore';
import { isBackendEnabled } from '../config/apiConfig';
import {
  useOrder,
  useOrderTracking,
  useRateOrder,
} from '../hooks/useAccountQueries';
import { useSocket } from '../hooks/useSocket';
import {
  DELIVERY_STEPS,
  getOrderStatusMeta,
  getTrackingStepIndex,
  getDeliveryHeadline,
  formatDateTime,
} from '../utils/orderStatus';
import { MEAL_TITLES, cuisineLabels } from '../data/menuSchedule';
import ScreenHeader from '../components/ScreenHeader';
import { LoadingView, ErrorView } from '../components/StateViews';
import { colors } from '../theme/colors';

const RATING_FIELDS = [
  { key: 'taste', label: 'Taste' },
  { key: 'foodQuality', label: 'Food quality' },
  { key: 'packaging', label: 'Packaging' },
  { key: 'deliveryExperience', label: 'Delivery experience' },
];

const EMPTY_RATINGS = {
  taste: 0,
  foodQuality: 0,
  packaging: 0,
  deliveryExperience: 0,
};

function RatingRow({ label, value, onSelect, fieldKey, disabled }) {
  return (
    <View className="flex-row items-center justify-between mt-3">
      <Text className="text-xs font-bold text-stone-700 flex-1">{label}</Text>
      <View className="flex-row items-center" style={{ gap: 4 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            testID={`rating-${fieldKey}-${n}`}
            accessibilityRole="button"
            accessibilityLabel={`${label} ${n} out of 5`}
            disabled={disabled}
            onPress={() => onSelect(n)}
            hitSlop={4}
          >
            <Ionicons
              name={n <= value ? 'star' : 'star-outline'}
              size={24}
              color={n <= value ? colors.accent : '#D6D3D1'}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function OrderDetailScreen({ navigation, route }) {
  const orderId = route.params?.orderId;
  const isAuthenticated = useAuthStore(
    (state) => state.status === 'authenticated'
  );
  const backendEnabled = isBackendEnabled();
  const live = isAuthenticated && backendEnabled;

  const orderQuery = useOrder(orderId, { enabled: live && Boolean(orderId) });
  const trackingQuery = useOrderTracking(orderId, {
    enabled: live && Boolean(orderId),
  });
  const rateOrderMutation = useRateOrder(orderId);

  const order = orderQuery.data;
  const tracking = trackingQuery.data || [];

  const refetchOrder = orderQuery.refetch;
  const refetchTracking = trackingQuery.refetch;
  const handleRealtimeUpdate = () => {
    if (!live) return;
    refetchOrder();
    refetchTracking();
  };

  const { joinOrderRoom, leaveOrderRoom } = useSocket({
    onOrderStatus: handleRealtimeUpdate,
    onTrackingUpdate: handleRealtimeUpdate,
  });

  useEffect(() => {
    if (!live || !orderId) return undefined;
    joinOrderRoom(orderId);
    return () => leaveOrderRoom(orderId);
  }, [live, orderId, joinOrderRoom, leaveOrderRoom]);

  const [ratings, setRatings] = useState(EMPTY_RATINGS);
  const [comment, setComment] = useState('');
  const [ratingError, setRatingError] = useState('');
  const [ratingSuccess, setRatingSuccess] = useState('');

  const setRatingField = (key, value) => {
    setRatings((prev) => ({ ...prev, [key]: value }));
    if (ratingError) setRatingError('');
    if (ratingSuccess) setRatingSuccess('');
  };

  const handleSubmitRating = async () => {
    if (rateOrderMutation.isPending) return;
    setRatingError('');
    setRatingSuccess('');
    for (const field of RATING_FIELDS) {
      const value = ratings[field.key];
      if (!Number.isInteger(value) || value < 1 || value > 5) {
        setRatingError(`Choose a ${field.label.toLowerCase()} rating from 1 to 5.`);
        return;
      }
    }
    if (comment.trim().length > 1000) {
      setRatingError('Comment must be 1000 characters or fewer.');
      return;
    }
    try {
      await rateOrderMutation.mutateAsync({
        taste: ratings.taste,
        foodQuality: ratings.foodQuality,
        packaging: ratings.packaging,
        deliveryExperience: ratings.deliveryExperience,
        comment: comment.trim(),
      });
      setRatingSuccess('Thanks! Your delivery rating was saved to your account.');
      setComment('');
    } catch (err) {
      setRatingError(
        err?.message || 'Could not save your rating. Please try again.'
      );
    }
  };

  const handleRefresh = () => {
    if (!live) return;
    orderQuery.refetch();
    trackingQuery.refetch();
  };

  const renderBody = () => {
    if (!isAuthenticated) {
      return (
        <View>
          <Text className="text-sm text-stone-600 leading-5">
            Log in to view this order, its delivery timeline and tracking.
          </Text>
          <Pressable
            testID="order-detail-login-button"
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
      );
    }

    if (!backendEnabled) {
      return (
        <View
          testID="order-detail-backend-disabled"
          className="bg-amber-50 border border-amber-200 rounded-3xl p-4"
        >
          <Text className="text-sm font-extrabold text-amber-900">
            Backend is not connected in this build
          </Text>
          <Text className="text-xs text-amber-900/80 mt-1.5 leading-4">
            Order details, tracking and ratings are stored on the SaviMane
            server. Set EXPO_PUBLIC_API_BASE_URL to use them. No sample order is
            shown here.
          </Text>
        </View>
      );
    }

    if (!orderId) {
      return <ErrorView message="No order was selected." />;
    }

    if (orderQuery.isLoading) {
      return <LoadingView label="Loading order details..." />;
    }

    if (orderQuery.isError || !order) {
      return (
        <ErrorView
          message={orderQuery.error?.message}
          onRetry={() => orderQuery.refetch()}
        />
      );
    }

    const meta = getOrderStatusMeta(order.status);
    const currentIndex = getTrackingStepIndex(order.status);
    const isStopped =
      order.status === 'CANCELLED' || order.status === 'FAILED';
    const headline = getDeliveryHeadline(order.status, order.deliveredAt);
    const address = order.addressSnapshot || {};
    const hasAddress =
      address.line1 || address.city || address.pincode || address.label;

    return (
      <>
        {/* Status + 5-step progress */}
        <View className="bg-white rounded-3xl border border-stone-200 p-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center flex-1 pr-2">
              <Ionicons
                name="bicycle-outline"
                size={20}
                color={colors.primary}
              />
              <Text className="ml-2 text-base font-extrabold text-stone-900">
                {MEAL_TITLES[order.mealType] || order.mealType} order
              </Text>
            </View>
            <View className={`${meta.badgeClass} rounded-full px-2.5 py-0.5`}>
              <Text
                testID="order-detail-status"
                className={`text-[10px] font-bold ${meta.textClass}`}
              >
                {meta.label}
              </Text>
            </View>
          </View>

          <View className="mt-3 bg-brand-50 rounded-2xl px-3.5 py-3">
            <Text className="text-base font-extrabold text-brand-900">
              {headline}
            </Text>
            <Text className="text-xs text-stone-600 mt-0.5">
              {order.orderDate} ·{' '}
              {cuisineLabels[order.cuisine] || order.cuisine} ·{' '}
              {order.diet === 'VEG' ? 'Veg' : 'Non-Veg'}
            </Text>
          </View>

          {isStopped ? (
            <View className="mt-3 bg-red-50 border border-red-200 rounded-2xl p-3">
              <Text className="text-xs font-bold text-red-700">
                {order.status === 'CANCELLED'
                  ? 'This order was cancelled. No delivery is scheduled.'
                  : 'This delivery could not be completed. Please contact support if you need help.'}
              </Text>
            </View>
          ) : (
            <View className="mt-3.5" style={{ gap: 8 }}>
              {DELIVERY_STEPS.map((step, index) => {
                const done = index < currentIndex;
                const current = index === currentIndex;
                return (
                  <View
                    key={step}
                    className="flex-row items-center"
                    style={{ opacity: done || current ? 1 : 0.65 }}
                  >
                    <Ionicons
                      name={
                        done
                          ? 'checkmark-circle'
                          : current
                            ? 'radio-button-on'
                            : 'ellipse-outline'
                      }
                      size={19}
                      color={done || current ? colors.primary : '#D6D3D1'}
                    />
                    <Text
                      className={`ml-2.5 text-sm ${
                        current
                          ? 'font-extrabold text-brand-900'
                          : done
                            ? 'font-semibold text-stone-800'
                            : 'font-medium text-stone-500'
                      }`}
                    >
                      {step}
                    </Text>
                    {current ? (
                      <View className="ml-2 bg-green-100 rounded-full px-2 py-0.5">
                        <Text className="text-[10px] font-bold text-green-800">
                          NOW
                        </Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* Items */}
        <View className="bg-white rounded-3xl border border-stone-200 p-4 mt-4">
          <Text className="text-base font-extrabold text-stone-900">
            Items in this order
          </Text>
          {order.items && order.items.length > 0 ? (
            <View className="mt-2">
              {order.items.map((item) => (
                <View
                  key={item.id}
                  className="flex-row items-center justify-between py-2.5 border-b border-stone-100"
                >
                  <View className="flex-1 pr-2">
                    <Text className="text-sm font-bold text-stone-800">
                      {item.name || 'Dish'}
                    </Text>
                    <Text className="text-[11px] text-stone-500 mt-0.5">
                      {MEAL_TITLES[item.mealType] || item.mealType || 'Meal'} · Qty{' '}
                      {item.quantity}
                    </Text>
                  </View>
                  <Text className="text-xs font-bold text-stone-700">
                    {formatCurrencyINR(
                      Number(item.unitPrice || 0) * Number(item.quantity || 0)
                    )}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text className="text-xs text-stone-500 mt-2">
              No items were recorded for this order.
            </Text>
          )}
          <View className="flex-row items-center justify-between mt-3 pt-2">
            <Text className="text-sm font-extrabold text-stone-900">Total</Text>
            <Text className="text-sm font-extrabold text-brand-900">
              {formatCurrencyINR(order.totalAmount)}
            </Text>
          </View>
        </View>

        {/* Delivery address snapshot */}
        <View className="bg-white rounded-3xl border border-stone-200 p-4 mt-4">
          <View className="flex-row items-center">
            <Ionicons
              name="location-outline"
              size={19}
              color={colors.primary}
            />
            <Text className="ml-2 text-base font-extrabold text-stone-900">
              Delivery address
            </Text>
          </View>
          {hasAddress ? (
            <View className="mt-3 bg-stone-50 rounded-2xl p-3.5">
              {address.label ? (
                <Text className="text-sm font-extrabold text-stone-900">
                  {address.label}
                </Text>
              ) : null}
              {address.line1 ? (
                <Text className="text-xs text-stone-700 mt-1">
                  {address.line1}
                  {address.line2 ? `, ${address.line2}` : ''}
                </Text>
              ) : null}
              {address.city || address.pincode ? (
                <Text className="text-xs font-semibold text-stone-800 mt-0.5">
                  {address.city || ''}
                  {address.city && address.pincode ? ' – ' : ''}
                  {address.pincode || ''}
                </Text>
              ) : null}
              {address.landmark ? (
                <Text className="text-[11px] text-stone-500 mt-1">
                  Landmark: {address.landmark}
                </Text>
              ) : null}
            </View>
          ) : (
            <Text className="text-xs text-stone-500 mt-2">
              No address snapshot was saved with this order.
            </Text>
          )}
          <Text className="text-[11px] text-stone-400 mt-2 leading-4">
            Saved at order time — later edits to your address book never change
            this delivery record.
          </Text>
        </View>

        {/* Tracking timeline */}
        <View className="bg-white rounded-3xl border border-stone-200 p-4 mt-4">
          <View className="flex-row items-center justify-between">
            <Text className="text-base font-extrabold text-stone-900">
              Tracking timeline
            </Text>
            <View className="bg-green-100 rounded-full px-2.5 py-0.5">
              <Text className="text-[10px] font-bold text-green-800">LIVE</Text>
            </View>
          </View>

          {trackingQuery.isLoading ? (
            <View className="mt-3 flex-row items-center">
              <ActivityIndicator size="small" color={colors.primary} />
              <Text className="ml-2 text-xs text-stone-500">
                Loading tracking updates…
              </Text>
            </View>
          ) : trackingQuery.isError ? (
            <View className="mt-3">
              <Text className="text-xs text-red-600">
                {trackingQuery.error?.message ||
                  'Could not load tracking updates.'}
              </Text>
              <Pressable
                testID="order-tracking-retry"
                accessibilityRole="button"
                onPress={() => trackingQuery.refetch()}
                className="mt-2 self-start bg-brand-800 rounded-lg px-3 py-1.5"
              >
                <Text className="text-[11px] font-bold text-white">
                  Try again
                </Text>
              </Pressable>
            </View>
          ) : tracking.length === 0 ? (
            <Text className="text-xs text-stone-500 mt-2 leading-4">
              Tracking events will appear here as the kitchen and delivery
              partner update your order.
            </Text>
          ) : (
            <View className="mt-3">
              {tracking.map((entry, index) => {
                const entryMeta = getOrderStatusMeta(entry.status);
                const hasCoords =
                  entry.latitude !== null &&
                  entry.latitude !== undefined &&
                  entry.longitude !== null &&
                  entry.longitude !== undefined;
                return (
                  <View
                    key={entry.id}
                    testID={`tracking-entry-${entry.id}`}
                    className="flex-row"
                  >
                    <View className="items-center mr-3">
                      <View
                        className={`w-2.5 h-2.5 rounded-full mt-1 ${
                          index === tracking.length - 1
                            ? 'bg-brand-700'
                            : 'bg-stone-300'
                        }`}
                      />
                      {index < tracking.length - 1 ? (
                        <View className="w-px flex-1 bg-stone-200 my-1" />
                      ) : null}
                    </View>
                    <View className="flex-1 pb-4">
                      <Text className="text-xs font-extrabold text-stone-800">
                        {entryMeta.label}
                      </Text>
                      {entry.note ? (
                        <Text className="text-[11px] text-stone-600 mt-0.5 leading-4">
                          {entry.note}
                        </Text>
                      ) : null}
                      <Text className="text-[11px] text-stone-400 mt-0.5">
                        {formatDateTime(entry.createdAt)}
                        {hasCoords
                          ? ` · ${Number(entry.latitude).toFixed(4)}, ${Number(entry.longitude).toFixed(4)}`
                          : ''}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* Delivered-order rating */}
        {order.status === 'DELIVERED' ? (
          <View className="bg-white rounded-3xl border border-stone-200 p-4 mt-4">
            <Text className="text-base font-extrabold text-stone-900">
              Rate this delivery
            </Text>
            <Text className="text-xs text-stone-500 mt-0.5">
              Your feedback helps the kitchen and delivery team.
            </Text>

            {RATING_FIELDS.map((field) => (
              <RatingRow
                key={field.key}
                fieldKey={field.key}
                label={field.label}
                value={ratings[field.key]}
                disabled={rateOrderMutation.isPending}
                onSelect={(value) => setRatingField(field.key, value)}
              />
            ))}

            <TextInput
              testID="order-rating-comment"
              value={comment}
              onChangeText={(text) => {
                setComment(text);
                if (ratingError) setRatingError('');
              }}
              placeholder="Optional comment about this delivery"
              placeholderTextColor="#A8A29E"
              multiline
              maxLength={1000}
              editable={!rateOrderMutation.isPending}
              className="mt-4 bg-stone-50 border border-stone-200 rounded-2xl px-3.5 py-3 text-sm text-stone-900"
              style={{ minHeight: 76, textAlignVertical: 'top' }}
            />

            {ratingError ? (
              <View
                testID="order-rating-error"
                className="mt-3 bg-red-50 border border-red-200 rounded-2xl p-3"
              >
                <Text className="text-xs font-bold text-red-700">
                  {ratingError}
                </Text>
              </View>
            ) : null}
            {ratingSuccess ? (
              <View
                testID="order-rating-success"
                className="mt-3 bg-green-50 border border-green-300 rounded-2xl p-3"
              >
                <Text className="text-xs font-bold text-green-900">
                  {ratingSuccess}
                </Text>
              </View>
            ) : null}

            <Pressable
              testID="order-rating-submit"
              accessibilityRole="button"
              disabled={rateOrderMutation.isPending}
              onPress={handleSubmitRating}
              className={`mt-4 rounded-2xl py-3 items-center flex-row justify-center ${
                rateOrderMutation.isPending ? 'bg-brand-600' : 'bg-brand-800'
              }`}
            >
              {rateOrderMutation.isPending ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="star-outline" size={17} color="#FFFFFF" />
              )}
              <Text className="ml-1.5 text-sm font-bold text-white">
                {rateOrderMutation.isPending
                  ? 'Saving rating…'
                  : 'Submit rating'}
              </Text>
            </Pressable>
          </View>
        ) : order.status !== 'CANCELLED' && order.status !== 'FAILED' ? (
          <View className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 mt-4">
            <Text className="text-[11px] text-stone-500 leading-4">
              You can rate this order once it is marked DELIVERED.
            </Text>
          </View>
        ) : null}

        <Text className="text-[11px] text-stone-400 mt-4 leading-4">
          Order {String(order.id).slice(0, 8)}… · placed{' '}
          {formatDateTime(order.createdAt)}. Status updates arrive over Socket.IO;
          pull down or tap refresh if your connection drops.
        </Text>
      </>
    );
  };

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title="Order Details"
        subtitle="Live tracking and delivery record"
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={
          live && orderId ? (
            <RefreshControl
              refreshing={Boolean(
                (orderQuery.isRefetching && !orderQuery.isLoading) ||
                  (trackingQuery.isRefetching && !trackingQuery.isLoading)
              )}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          ) : undefined
        }
      >
        {renderBody()}
      </ScrollView>
    </View>
  );
}
