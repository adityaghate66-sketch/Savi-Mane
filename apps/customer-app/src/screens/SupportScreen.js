import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  supportCategories,
  sampleFaqs,
} from '../data/sampleProfile';
import { useUserStore } from '../store/useUserStore';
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

  const [faqFilter, setFaqFilter] = useState('All');
  const [openFaqId, setOpenFaqId] = useState('faq-1');

  const [ticketCategory, setTicketCategory] = useState('Delivery');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [lastTicket, setLastTicket] = useState(null);

  const visibleFaqs = sampleFaqs.filter(
    (faq) => faqFilter === 'All' || faq.category === faqFilter
  );

  const handleSubmitTicket = () => {
    const trimmed = message.trim();
    if (trimmed.length < 10) {
      setFormError('Please describe your issue in at least 10 characters.');
      setLastTicket(null);
      return;
    }

    setFormError('');
    const ticket = addSupportTicket({
      category: ticketCategory,
      message: trimmed,
    });
    setLastTicket(ticket);
    setMessage('');
  };

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title="Customer Support"
        subtitle="FAQs & on-device support requests"
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      >
        {/* Honest explanation banner */}
        <View className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex-row">
          <Ionicons
            name="information-circle-outline"
            size={20}
            color={colors.accent}
          />
          <View className="flex-1 ml-2.5">
            <Text className="text-xs font-extrabold text-amber-900">
              Stage 1 support preview
            </Text>
            <Text className="text-xs text-amber-900/80 mt-1 leading-4">
              Contact details and FAQs below are sample content. Requests you
              submit are saved on this device only — nothing is sent to a server
              until our backend is connected in Stage 3.
            </Text>
          </View>
        </View>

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
              Email (Stage 3)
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

        {/* Create a support request (saved locally, never faked as sent) */}
        <View className="bg-white rounded-3xl border border-stone-200 p-4 mt-6">
          <Text className="text-base font-extrabold text-stone-900">
            Create a support request
          </Text>
          <Text className="text-xs text-stone-500 mt-0.5 mb-3">
            Saved on this device · Not sent to a server yet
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

          <Pressable
            testID="submit-ticket-button"
            accessibilityRole="button"
            onPress={handleSubmitTicket}
            className="mt-4 bg-brand-800 rounded-2xl py-3.5 items-center"
          >
            <Text className="text-sm font-bold text-white">
              Save request on this device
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
                  Request {lastTicket.id} saved on device
                </Text>
              </View>
              <Text className="text-[11px] text-green-900/80 mt-1 leading-4">
                Status: Saved locally (not sent to any server). Live support
                tickets arrive with backend integration in Stage 3.
              </Text>
            </View>
          ) : null}
        </View>

        {/* Previously saved requests */}
        {supportTickets.length > 0 ? (
          <View className="mt-6">
            <SectionHeader
              title={`Your saved requests (${supportTickets.length})`}
              subtitle="Stored in AsyncStorage under @savimane/user-state"
            />
            <View style={{ gap: 10 }}>
              {supportTickets.map((ticket) => (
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
                  <View className="mt-2.5 self-start bg-amber-100 rounded-full px-2.5 py-0.5">
                    <Text className="text-[10px] font-bold text-amber-800">
                      Saved on device · Not sent
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
