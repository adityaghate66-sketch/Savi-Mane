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
  supportCategories,
  sampleFaqs,
} from '../data/sampleProfile';
import { useUserStore } from '../store/useUserStore';
import { useAuthStore } from '../store/useAuthStore';
import { isBackendEnabled } from '../config/apiConfig';
import {
  useSupportTickets,
  useCreateSupportTicket,
} from '../hooks/useAccountQueries';
import ScreenHeader from '../components/ScreenHeader';
import SectionHeader from '../components/SectionHeader';
import { colors } from '../theme/colors';

const TICKET_CATEGORIES = supportCategories.filter((cat) => cat !== 'All');

function formatTicketTime(isoString) {
  try {
    return new Date(isoString).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (e) {
    return isoString;
  }
}

export default function SupportScreen() {
  const supportTickets = useUserStore((state) => state.supportTickets);
  const addSupportTicket = useUserStore((state) => state.addSupportTicket);

  const isAuthenticated = useAuthStore(
    (state) => state.status === 'authenticated'
  );
  const serverMode = isAuthenticated && isBackendEnabled();

  const [faqFilter, setFaqFilter] = useState('All');
  const [openFaqId, setOpenFaqId] = useState('faq-1');

  const [ticketCategory, setTicketCategory] = useState('Delivery');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [lastTicket, setLastTicket] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const ticketsQuery = useSupportTickets({ enabled: serverMode });
  const createTicketMutation = useCreateSupportTicket();

  const visibleFaqs = sampleFaqs.filter(
    (faq) => faqFilter === 'All' || faq.category === faqFilter
  );

  const visibleTickets = serverMode
    ? Array.isArray(ticketsQuery.data) && ticketsQuery.data.length > 0
      ? ticketsQuery.data
      : supportTickets
    : supportTickets;

  const handleSubmitTicket = async () => {
    const trimmed = message.trim();
    if (trimmed.length < 10) {
      setFormError('Please describe your issue in at least 10 characters.');
      setLastTicket(null);
      return;
    }
    if (trimmed.length > 2000) {
      setFormError('Please keep your message under 2000 characters.');
      setLastTicket(null);
      return;
    }

    setFormError('');
    setSubmitError('');

    if (!serverMode) {
      const ticket = addSupportTicket({
        category: ticketCategory,
        message: trimmed,
      });
      setLastTicket(ticket);
      setMessage('');
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const ticket = await createTicketMutation.mutateAsync({
        category: ticketCategory,
        message: trimmed,
      });
      setLastTicket(ticket);
      setMessage('');
    } catch (err) {
      setSubmitError(
        err?.message ||
          'Could not send your support request. Please check your connection and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title="Customer Support"
        subtitle={
          serverMode
            ? 'FAQs & support requests saved to your account'
            : 'FAQs & on-device support requests'
        }
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      >
        {/* Honest explanation banner */}
        {serverMode ? (
          <View
            testID="support-server-banner"
            className="bg-green-50 border border-green-200 rounded-2xl p-3.5 flex-row"
          >
            <Ionicons
              name="shield-checkmark-outline"
              size={20}
              color={colors.primary}
            />
            <View className="flex-1 ml-2.5">
              <Text className="text-xs font-extrabold text-green-900">
                Support requests are saved to your account
              </Text>
              <Text className="text-xs text-green-900/80 mt-1 leading-4">
                Requests you submit are stored in the SaviMane backend so our
                support team can review and respond. FAQs and contact numbers
                below are sample content.
              </Text>
            </View>
          </View>
        ) : (
          <View className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex-row">
            <Ionicons
              name="information-circle-outline"
              size={20}
              color={colors.accent}
            />
            <View className="flex-1 ml-2.5">
              <Text className="text-xs font-extrabold text-amber-900">
                {isAuthenticated
                  ? 'Backend not connected — requests stay on this device'
                  : 'Support preview · requests stay on this device'}
              </Text>
              <Text className="text-xs text-amber-900/80 mt-1 leading-4">
                Contact details and FAQs below are sample content. Requests you
                submit are saved on this device only — nothing is sent to a
                server until the backend is connected.
              </Text>
            </View>
          </View>
        )}

        {/* Sample contact cards */}
        <View className="flex-row mt-4" style={{ gap: 10 }}>
          <View className="flex-1 bg-white rounded-2xl border border-stone-200 p-3.5">
            <Ionicons name="call-outline" size={22} color={colors.primary} />
            <Text className="text-xs font-bold text-stone-500 mt-2">
              Sample helpline
            </Text>
            <Text className="text-sm font-extrabold text-stone-900 mt-0.5">
              1800-419-7272
            </Text>
            <Text className="text-[11px] text-stone-500 mt-1">
              7:00 AM – 10:00 PM daily
            </Text>
          </View>
          <View className="flex-1 bg-white rounded-2xl border border-stone-200 p-3.5">
            <Ionicons name="mail-outline" size={22} color={colors.primary} />
            <Text className="text-xs font-bold text-stone-500 mt-2">
              Support email (sample)
            </Text>
            <Text className="text-xs font-extrabold text-stone-900 mt-0.5">
              care@savimane.example
            </Text>
            <Text className="text-[11px] text-stone-500 mt-1">
              .example = placeholder domain
            </Text>
          </View>
        </View>

        {/* FAQs */}
        <View className="mt-6">
          <SectionHeader
            title="Frequently asked questions"
            subtitle="Tap a question to read the answer"
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="mb-3"
            contentContainerStyle={{ gap: 8, paddingRight: 16 }}
          >
            {supportCategories.map((category) => {
              const active = faqFilter === category;
              return (
                <Pressable
                  key={category}
                  testID={`faq-filter-${category}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setFaqFilter(category)}
                  className={`px-3.5 py-2 rounded-full border ${
                    active
                      ? 'bg-brand-800 border-brand-800'
                      : 'bg-white border-stone-200'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      active ? 'text-white' : 'text-stone-600'
                    }`}
                  >
                    {category}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={{ gap: 10 }}>
            {visibleFaqs.map((faq) => {
              const isOpen = openFaqId === faq.id;
              return (
                <View
                  key={faq.id}
                  className="bg-white rounded-2xl border border-stone-200 overflow-hidden"
                >
                  <Pressable
                    testID={`faq-question-${faq.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isOpen }}
                    onPress={() =>
                      setOpenFaqId(isOpen ? null : faq.id)
                    }
                    className="p-4 flex-row items-center justify-between"
                  >
                    <Text className="flex-1 text-sm font-bold text-stone-900 pr-2 leading-5">
                      {faq.question}
                    </Text>
                    <Ionicons
                      name={isOpen ? 'chevron-up' : 'chevron-down'}
                      size={18}
                      color={colors.primary}
                    />
                  </Pressable>
                  {isOpen ? (
                    <View
                      testID={`faq-answer-${faq.id}`}
                      className="px-4 pb-4"
                    >
                      <Text className="text-sm text-stone-600 leading-5">
                        {faq.answer}
                      </Text>
                      <View className="mt-2 self-start bg-stone-100 rounded-full px-2.5 py-0.5">
                        <Text className="text-[10px] font-semibold text-stone-600">
                          {faq.category}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>

        {/* Create a support request */}
        <View className="bg-white rounded-3xl border border-stone-200 p-4 mt-6">
          <Text className="text-base font-extrabold text-stone-900">
            Create a support request
          </Text>
          <Text className="text-xs text-stone-500 mt-0.5 mb-3">
            {serverMode
              ? 'Saved to your account · Sent to support'
              : 'Saved on this device · Not sent to a server yet'}
          </Text>

          <Text className="text-xs font-bold text-stone-600 mb-2">
            Category
          </Text>
          <View className="flex-row flex-wrap mb-3" style={{ gap: 8 }}>
            {TICKET_CATEGORIES.map((category) => {
              const active = ticketCategory === category;
              return (
                <Pressable
                  key={category}
                  testID={`ticket-category-${category}`}
                  accessibilityRole="button"
                  onPress={() => setTicketCategory(category)}
                  className={`px-3 py-1.5 rounded-full border ${
                    active
                      ? 'bg-green-100 border-green-600'
                      : 'bg-stone-50 border-stone-200'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      active ? 'text-green-800' : 'text-stone-600'
                    }`}
                  >
                    {category}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text className="text-xs font-bold text-stone-600 mb-1.5">
            Your message
          </Text>
          <TextInput
            testID="ticket-message-input"
            value={message}
            onChangeText={(value) => {
              setMessage(value);
              if (formError) setFormError('');
              if (submitError) setSubmitError('');
              if (lastTicket) setLastTicket(null);
            }}
            multiline
            numberOfLines={4}
            placeholder="Tell us what’s happening — for example, a delivery timing question…"
            placeholderTextColor="#A8A29E"
            textAlignVertical="top"
            className="bg-stone-50 border border-stone-200 rounded-2xl px-3.5 py-3 text-sm text-stone-900"
            style={{ minHeight: 104 }}
          />

          {formError ? (
            <Text testID="ticket-form-error" className="text-xs text-red-600 mt-2">
              {formError}
            </Text>
          ) : null}

          {submitError ? (
            <View
              testID="ticket-submit-error"
              className="mt-2 bg-red-50 border border-red-200 rounded-xl p-2.5"
            >
              <Text className="text-xs text-red-700">{submitError}</Text>
            </View>
          ) : null}

          <Pressable
            testID="submit-ticket-button"
            accessibilityRole="button"
            disabled={isSubmitting}
            onPress={handleSubmitTicket}
            className={`mt-4 rounded-2xl py-3.5 items-center flex-row justify-center ${
              isSubmitting ? 'bg-brand-600' : 'bg-brand-800'
            }`}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : null}
            <Text className="text-sm font-bold text-white">
              {serverMode
                ? isSubmitting
                  ? 'Sending request…'
                  : 'Send support request'
                : 'Save request on this device'}
            </Text>
          </Pressable>

          {lastTicket ? (
            <View
              testID="ticket-confirmation"
              className="mt-4 bg-green-50 border border-green-300 rounded-2xl p-3.5"
            >
              <View className="flex-row items-center">
                <Ionicons
                  name="checkmark-circle"
                  size={18}
                  color={colors.primary}
                />
                <Text className="ml-1.5 text-xs font-extrabold text-green-900">
                  {lastTicket.status === 'SAVED_ON_SERVER'
                    ? `Request ${lastTicket.id} saved to your account`
                    : `Request ${lastTicket.id} saved on device`}
                </Text>
              </View>
              <Text className="text-[11px] text-green-900/80 mt-1 leading-4">
                {lastTicket.status === 'SAVED_ON_SERVER'
                  ? 'Status: Received by support and stored in the SaviMane backend.'
                  : 'Status: Saved locally (not sent to any server). Log in with the backend connected to send requests to support.'}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Previously saved requests */}
        {serverMode && ticketsQuery.isError ? (
          <View className="mt-4 bg-red-50 border border-red-200 rounded-2xl p-3.5">
            <Text className="text-xs font-bold text-red-700">
              Could not refresh your support requests:{' '}
              {ticketsQuery.error?.message || 'network error'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => ticketsQuery.refetch()}
              className="mt-2 self-start bg-brand-800 rounded-lg px-3 py-1.5"
            >
              <Text className="text-[11px] font-bold text-white">Try again</Text>
            </Pressable>
          </View>
        ) : null}

        {visibleTickets.length > 0 ? (
          <View className="mt-6">
            <SectionHeader
              title={
                serverMode
                  ? `Your support requests (${visibleTickets.length})`
                  : `Your saved requests (${visibleTickets.length})`
              }
              subtitle={
                serverMode
                  ? 'Saved to your SaviMane account'
                  : 'Stored in AsyncStorage under @savimane/user-state'
              }
            />
            <View style={{ gap: 10 }}>
              {visibleTickets.map((ticket) => {
                const isServerTicket = ticket.status === 'SAVED_ON_SERVER';
                return (
                  <View
                    key={ticket.id}
                    testID={`ticket-item-${ticket.id}`}
                    className="bg-white rounded-2xl border border-stone-200 p-3.5"
                  >
                    <View className="flex-row items-center justify-between">
                      <Text className="text-xs font-extrabold text-brand-800">
                        {ticket.id} · {ticket.category}
                      </Text>
                      <Text className="text-[10px] text-stone-500">
                        {formatTicketTime(ticket.createdAt)}
                      </Text>
                    </View>
                    <Text className="text-sm text-stone-700 mt-2 leading-5">
                      {ticket.message}
                    </Text>
                    <View
                      className={`mt-2.5 self-start rounded-full px-2.5 py-0.5 ${
                        isServerTicket ? 'bg-green-100' : 'bg-amber-100'
                      }`}
                    >
                      <Text
                        className={`text-[10px] font-bold ${
                          isServerTicket ? 'text-green-800' : 'text-amber-800'
                        }`}
                      >
                        {isServerTicket
                          ? `Saved to your account · ${ticket.supportStatus || 'OPEN'}`
                          : 'Saved on device · Not sent'}
                      </Text>
                    </View>
                    {ticket.adminResponse ? (
                      <View className="mt-3 bg-brand-50 rounded-xl p-3">
                        <Text className="text-[11px] font-bold text-brand-900">
                          Support reply
                          {ticket.respondedAt
                            ? ` · ${formatTicketTime(ticket.respondedAt)}`
                            : ''}
                        </Text>
                        <Text className="text-xs text-brand-900/90 mt-1 leading-4">
                          {ticket.adminResponse}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
