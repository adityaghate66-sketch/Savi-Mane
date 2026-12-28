import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { usePreferenceStore } from '../store/usePreferenceStore';
import { usePlans } from '../hooks/usePlanQueries';
import { getCombinationLabel } from '../utils/menuFilters';
import PreferenceSelector from '../components/PreferenceSelector';
import PlanCard from '../components/PlanCard';
import { LoadingView, ErrorView, EmptyView } from '../components/StateViews';
import { colors } from '../theme/colors';

export default function PlansScreen({ navigation }) {
  const foodPreference = usePreferenceStore((state) => state.foodPreference);
  const cuisine = usePreferenceStore((state) => state.cuisine);

  const { data: plans, isLoading, isError, error, refetch } = usePlans();

  // Double-filter on screen as a safety net on top of planService filtering.
  const matchingPlans = (plans || []).filter(
    (plan) => plan.diet === foodPreference && plan.cuisine === cuisine
  );

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-cream">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        <View className="px-4 pt-2">
          <Text className="text-2xl font-extrabold text-brand-900">
            Subscription Plans
          </Text>
          <Text className="text-xs text-stone-500 mt-1 mb-4">
            30 days · 3 meals a day · 90 meals per month · Free delivery
          </Text>

          <PreferenceSelector compact />

          <View
            testID="plans-preview-banner"
            className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 mt-4 flex-row"
          >
            <Ionicons
              name="shield-checkmark-outline"
              size={20}
              color={colors.accent}
            />
            <View className="flex-1 ml-2.5">
              <Text className="text-xs font-extrabold text-amber-900">
                Stage 1 preview — no fake checkout here
              </Text>
              <Text className="text-xs text-amber-900/80 mt-1 leading-4">
                Explore every plan matched to {getCombinationLabel(foodPreference, cuisine)}.
                Login, live subscriptions and verified Razorpay payments come in
                Stages 2–4.
              </Text>
            </View>
          </View>

          <View className="mt-5 mb-2">
            <Text className="text-lg font-extrabold text-stone-900">
              Plans for {getCombinationLabel(foodPreference, cuisine)}
            </Text>
            <Text className="text-xs text-stone-500">
              Switch VEG / NON-VEG or cuisine above to compare all 4 combinations.
            </Text>
          </View>

          {isLoading ? (
            <LoadingView label="Finding the right plans for you..." />
          ) : null}

          {isError ? (
            <ErrorView message={error?.message} onRetry={() => refetch()} />
          ) : null}

          {!isLoading && !isError && matchingPlans.length === 0 ? (
            <EmptyView
              title="No plans for this combination"
              message="Try switching your diet or cuisine preference above."
            />
          ) : null}

          <View className="mt-2">
            {matchingPlans.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                activeFoodPreference={foodPreference}
                activeCuisine={cuisine}
                onPress={() =>
                  navigation.navigate('PlanDetail', { planId: plan.id })
                }
              />
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
