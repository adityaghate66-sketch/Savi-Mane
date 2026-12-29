import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUserStore } from '../store/useUserStore';
import { useAuthStore } from '../store/useAuthStore';
import { isBackendEnabled } from '../config/apiConfig';
import { useAddressMutations } from '../hooks/useAccountQueries';
import {
  validateAddressForm,
  cleanAddressInput,
} from '../utils/addressValidation';
import ScreenHeader from '../components/ScreenHeader';
import { colors } from '../theme/colors';

const EMPTY_FORM = {
  label: '',
  line1: '',
  line2: '',
  city: '',
  pincode: '',
  landmark: '',
  isDefault: false,
};

function Field({ label, error, children }) {
  return (
    <View className="mb-3">
      <Text className="text-xs font-bold text-stone-600 mb-1.5">{label}</Text>
      {children}
      {error ? (
        <Text className="text-[11px] text-red-600 mt-1">{error}</Text>
      ) : null}
    </View>
  );
}

export default function AddressesScreen() {
  const isAuthenticated = useAuthStore(
    (state) => state.status === 'authenticated'
  );
  const backendEnabled = isBackendEnabled();
  const live = isAuthenticated && backendEnabled;

  const addresses = useUserStore((state) => state.addresses);
  const selectedAddressId = useUserStore((state) => state.selectedAddressId);
  const setAddresses = useUserStore((state) => state.setAddresses);
  const selectAddressLocal = useUserStore((state) => state.selectAddress);

  const { createAddress, updateAddress, deleteAddress, selectAddress } =
    useAddressMutations();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [listError, setListError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (formError) setFormError('');
  };

  const openAddForm = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      isDefault: addresses.length === 0,
    });
    setFieldErrors({});
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (address) => {
    setEditingId(address.id);
    setForm({
      label: address.label || '',
      line1: address.line1 || '',
      line2: address.line2 || '',
      city: address.city || '',
      pincode: address.pincode || '',
      landmark: address.landmark || '',
      isDefault: Boolean(address.isDefault),
    });
    setFieldErrors({});
    setFormError('');
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormError('');
  };

  const applyLocalAdd = (cleaned) => {
    const newAddress = {
      id: `local-${Date.now()}`,
      ...cleaned,
    };
    const makeDefault = addresses.length === 0 || cleaned.isDefault;
    const next = addresses.map((addr) =>
      makeDefault ? { ...addr, isDefault: false } : addr
    );
    next.push({ ...newAddress, isDefault: makeDefault });
    const nextSelected = makeDefault ? newAddress.id : selectedAddressId;
    setAddresses(next, nextSelected);
  };

  const applyLocalUpdate = (id, cleaned) => {
    const next = addresses.map((addr) => {
      if (addr.id === id) return { ...addr, ...cleaned };
      if (cleaned.isDefault) return { ...addr, isDefault: false };
      return addr;
    });
    const nextSelected = cleaned.isDefault ? id : selectedAddressId;
    setAddresses(next, nextSelected);
  };

  const handleSave = async () => {
    if (busyId) return;
    const errors = validateAddressForm(form);
    setFieldErrors(errors);
    setFormError('');
    if (Object.keys(errors).length > 0) return;

    const cleaned = cleanAddressInput(form);
    setBusyId(editingId || 'new');
    try {
      if (live) {
        if (editingId) {
          await updateAddress.mutateAsync({
            addressId: editingId,
            patch: cleaned,
          });
        } else {
          await createAddress.mutateAsync(cleaned);
        }
      } else if (editingId) {
        applyLocalUpdate(editingId, cleaned);
      } else {
        applyLocalAdd(cleaned);
      }
      closeForm();
    } catch (err) {
      setFormError(
        err?.message ||
          `Could not ${editingId ? 'update' : 'save'} this address. Please try again.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (address) => {
    if (busyId) return;
    setListError('');
    setBusyId(address.id);
    try {
      if (live) {
        await deleteAddress.mutateAsync(address.id);
      } else {
        const next = addresses.filter((addr) => addr.id !== address.id);
        const nextSelected =
          selectedAddressId === address.id
            ? next[0]?.id || null
            : selectedAddressId;
        setAddresses(next, nextSelected);
      }
    } catch (err) {
      setListError(
        err?.message || 'Could not delete this address. Please try again.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSelect = async (addressId) => {
    if (busyId) return;
    setListError('');
    if (!live) {
      selectAddressLocal(addressId);
      return;
    }
    setBusyId(addressId);
    try {
      await selectAddress.mutateAsync(addressId);
    } catch (err) {
      setListError(
        err?.message || 'Could not select this delivery address.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View className="flex-1 bg-cream">
      <ScreenHeader
        title="Delivery Addresses"
        subtitle={
          live
            ? 'Synced to your SaviMane account'
            : isAuthenticated
              ? 'Backend not connected — saved on this device'
              : 'Guest addresses are stored on this device'
        }
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      >
        {!live ? (
          <View className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex-row">
            <Ionicons
              name="information-circle-outline"
              size={20}
              color={colors.accent}
            />
            <Text className="flex-1 ml-2 text-xs text-amber-900 leading-4">
              {isAuthenticated
                ? 'EXPO_PUBLIC_API_BASE_URL is not set, so addresses are saved only on this device in this build.'
                : 'You are browsing as a guest. Log in with the backend connected to sync addresses to your account; local edits stay on this device.'}
            </Text>
          </View>
        ) : null}

        {listError ? (
          <View className="mt-3 bg-red-50 border border-red-200 rounded-2xl p-3">
            <Text testID="addresses-error" className="text-xs text-red-700">
              {listError}
            </Text>
          </View>
        ) : null}

        {!formOpen ? (
          <Pressable
            testID="address-add-button"
            accessibilityRole="button"
            onPress={openAddForm}
            className="mt-4 bg-brand-800 rounded-2xl py-3.5 items-center flex-row justify-center"
          >
            <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
            <Text className="ml-1.5 text-sm font-bold text-white">
              Add delivery address
            </Text>
          </Pressable>
        ) : null}

        {formOpen ? (
          <View className="mt-4 bg-white rounded-3xl border border-stone-200 p-4">
            <Text className="text-base font-extrabold text-stone-900 mb-3">
              {editingId ? 'Edit address' : 'New delivery address'}
            </Text>

            <Field label="Label (e.g. Home, Work)" error={fieldErrors.label}>
              <TextInput
                testID="address-label-input"
                value={form.label}
                onChangeText={(value) => updateField('label', value)}
                placeholder="Home"
                placeholderTextColor="#A8A29E"
                maxLength={40}
                className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-sm text-stone-900"
              />
            </Field>

            <Field label="Address line 1" error={fieldErrors.line1}>
              <TextInput
                testID="address-line1-input"
                value={form.line1}
                onChangeText={(value) => updateField('line1', value)}
                placeholder="Flat / house number, street"
                placeholderTextColor="#A8A29E"
                maxLength={160}
                className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-sm text-stone-900"
              />
            </Field>

            <Field label="Address line 2 (optional)" error={fieldErrors.line2}>
              <TextInput
                testID="address-line2-input"
                value={form.line2}
                onChangeText={(value) => updateField('line2', value)}
                placeholder="Area, locality"
                placeholderTextColor="#A8A29E"
                maxLength={160}
                className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-sm text-stone-900"
              />
            </Field>

            <View className="flex-row" style={{ gap: 10 }}>
              <View className="flex-1">
                <Field label="City" error={fieldErrors.city}>
                  <TextInput
                    testID="address-city-input"
                    value={form.city}
                    onChangeText={(value) => updateField('city', value)}
                    placeholder="Bengaluru"
                    placeholderTextColor="#A8A29E"
                    maxLength={80}
                    className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-sm text-stone-900"
                  />
                </Field>
              </View>
              <View className="flex-1">
                <Field label="Pincode (6 digits)" error={fieldErrors.pincode}>
                  <TextInput
                    testID="address-pincode-input"
                    value={form.pincode}
                    onChangeText={(value) =>
                      updateField('pincode', value.replace(/[^0-9]/g, ''))
                    }
                    placeholder="560038"
                    placeholderTextColor="#A8A29E"
                    keyboardType="number-pad"
                    maxLength={6}
                    className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-sm text-stone-900"
                  />
                </Field>
              </View>
            </View>

            <Field label="Landmark (optional)" error={fieldErrors.landmark}>
              <TextInput
                testID="address-landmark-input"
                value={form.landmark}
                onChangeText={(value) => updateField('landmark', value)}
                placeholder="Near metro station"
                placeholderTextColor="#A8A29E"
                maxLength={120}
                className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-sm text-stone-900"
              />
            </Field>

            <Pressable
              testID="address-default-toggle"
              accessibilityRole="button"
              accessibilityState={{ checked: form.isDefault }}
              onPress={() => updateField('isDefault', !form.isDefault)}
              className="flex-row items-center mt-1 mb-3"
            >
              <Ionicons
                name={form.isDefault ? 'checkbox' : 'square-outline'}
                size={20}
                color={form.isDefault ? colors.primary : '#A8A29E'}
              />
              <Text className="ml-2 text-xs font-semibold text-stone-700">
                Use as my default delivery address
              </Text>
            </Pressable>

            {formError ? (
              <View
                testID="address-form-error"
                className="bg-red-50 border border-red-200 rounded-xl p-2.5 mb-3"
              >
                <Text className="text-xs text-red-700">{formError}</Text>
              </View>
            ) : null}

            <View className="flex-row" style={{ gap: 10 }}>
              <Pressable
                testID="address-cancel-button"
                accessibilityRole="button"
                onPress={closeForm}
                className="flex-1 bg-stone-100 rounded-xl py-3 items-center"
              >
                <Text className="text-sm font-bold text-stone-700">Cancel</Text>
              </Pressable>
              <Pressable
                testID="address-save-button"
                accessibilityRole="button"
                disabled={Boolean(busyId)}
                onPress={handleSave}
                className="flex-1 bg-brand-800 rounded-xl py-3 items-center flex-row justify-center"
              >
                {busyId ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : null}
                <Text className="text-sm font-bold text-white ml-1">
                  {busyId
                    ? 'Saving…'
                    : editingId
                      ? 'Save changes'
                      : 'Save address'}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View className="mt-4" style={{ gap: 12 }}>
          {addresses.length === 0 && !formOpen ? (
            <View className="bg-white rounded-3xl border border-dashed border-stone-300 p-6 items-center">
              <Ionicons name="location-outline" size={32} color={colors.primary} />
              <Text className="mt-2 text-base font-bold text-stone-900">
                No delivery addresses yet
              </Text>
              <Text className="mt-1 text-xs text-stone-500 text-center">
                Add your home or office address to receive meals and subscribe.
              </Text>
            </View>
          ) : null}

          {addresses.map((address) => {
            const selected = address.id === selectedAddressId;
            const busy = busyId === address.id;
            return (
              <View
                key={address.id}
                testID={`address-card-${address.id}`}
                className={`bg-white rounded-3xl border p-4 ${
                  selected ? 'border-green-600' : 'border-stone-200'
                }`}
              >
                <View className="flex-row items-start justify-between">
                  <Pressable
                    testID={`address-select-${address.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => handleSelect(address.id)}
                    className="flex-row items-start flex-1 pr-2"
                  >
                    <Ionicons
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={21}
                      color={selected ? colors.primary : '#A8A29E'}
                    />
                    <View className="ml-2.5 flex-1">
                      <View className="flex-row items-center flex-wrap">
                        <Text className="text-sm font-extrabold text-stone-900">
                          {address.label}
                        </Text>
                        {selected ? (
                          <View className="ml-2 bg-green-100 rounded-full px-2 py-0.5">
                            <Text className="text-[10px] font-bold text-green-800">
                              Delivering here
                            </Text>
                          </View>
                        ) : null}
                        {address.isDefault ? (
                          <View className="ml-2 bg-brand-50 rounded-full px-2 py-0.5">
                            <Text className="text-[10px] font-bold text-brand-800">
                              Default
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text className="text-xs text-stone-700 mt-1">
                        {address.line1}
                        {address.line2 ? `, ${address.line2}` : ''}
                      </Text>
                      <Text className="text-xs font-semibold text-stone-800 mt-0.5">
                        {address.city} – {address.pincode}
                      </Text>
                      {address.landmark ? (
                        <Text className="text-[11px] text-stone-500 mt-1">
                          Landmark: {address.landmark}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                  {busy ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : null}
                </View>

                <View className="flex-row mt-3 pt-3 border-t border-stone-100" style={{ gap: 8 }}>
                  <Pressable
                    testID={`address-edit-${address.id}`}
                    accessibilityRole="button"
                    onPress={() => openEditForm(address)}
                    className="flex-1 bg-brand-50 rounded-xl py-2.5 items-center"
                  >
                    <Text className="text-xs font-bold text-brand-800">Edit</Text>
                  </Pressable>
                  <Pressable
                    testID={`address-delete-${address.id}`}
                    accessibilityRole="button"
                    onPress={() => handleDelete(address)}
                    className="flex-1 bg-red-50 border border-red-200 rounded-xl py-2.5 items-center"
                  >
                    <Text className="text-xs font-bold text-red-700">Delete</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}
