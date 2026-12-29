import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Linking,
} from 'react-native';
import { apiFetch } from '../api';
import { createStaffSocket } from '../socket';
import { useAuthStore } from '../useAuthStore';
import { getCurrentLocation } from '../location';
import {
  buildMapsUrl,
  buildStatusPayload,
  formatAssignmentAddress,
  nextStatuses,
  statusActionLabel,
  validateLocationFix,
} from '../utils/delivery';
import { colors, STATUS_COLORS } from '../theme';

function StatusPill({ status }) {
  const palette = STATUS_COLORS[status] || { bg: '#F3F4F6', text: '#4B5563' };
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      <Text style={[styles.pillText, { color: palette.text }]}>{String(status || '').replace(/_/g, ' ')}</Text>
    </View>
  );
}

function Row({ label, value }) {
  if (!value) return null;
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

export default function DetailScreen({ navigation, route }) {
  const assignmentId = route.params?.assignmentId;
  const logout = useAuthStore((s) => s.logout);
  const [assignment, setAssignment] = useState(null);
  const [tracking, setTracking] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [note, setNote] = useState('');
  const [busyStatus, setBusyStatus] = useState('');
  const [sharingLocation, setSharingLocation] = useState(false);
  const [locationNotice, setLocationNotice] = useState('');
  const [locationError, setLocationError] = useState('');
  const socketRef = useRef(null);

  const load = useCallback(async (mode = 'load') => {
    if (!assignmentId) return;
    if (mode === 'refresh') setRefreshing(true);
    try {
      const [detailRes, trackRes] = await Promise.all([
        apiFetch(`/delivery/assignments/${encodeURIComponent(assignmentId)}`),
        apiFetch(`/delivery/assignments/${encodeURIComponent(assignmentId)}/tracking`).catch(() => ({ tracking: [] })),
      ]);
      setAssignment(detailRes.assignment);
      setTracking(trackRes.tracking || []);
      setError('');
      if (socketRef.current && detailRes.assignment?.orderId) {
        socketRef.current.emit('join:order', detailRes.assignment.orderId);
      }
    } catch (e) {
      setError(e.message || 'Could not load this assignment.');
    } finally {
      if (mode === 'refresh') setRefreshing(false);
      else setLoading(false);
    }
  }, [assignmentId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const socket = createStaffSocket({
      onOrderStatus: (data) => {
        if (!data) return;
        setAssignment((prev) =>
          prev && prev.orderId === data.orderId ? { ...prev, status: data.status } : prev
        );
      },
      onTrackingUpdate: (data) => {
        if (!data) return;
        setAssignment((prev) => {
          if (!prev || prev.orderId !== data.orderId) return prev;
          setTracking((events) => {
            const exists = events.some(
              (e) => e.createdAt === data.createdAt && e.status === data.status && e.note === data.note
            );
            return exists ? events : [...events, data];
          });
          return prev;
        });
      },
    });
    socketRef.current = socket;
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  async function changeStatus(next) {
    if (!assignment || busyStatus) return;
    if (next === 'FAILED' || next === 'DELIVERED') {
      const ok = typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm(`Mark this delivery as ${next}?`)
        : true;
      if (!ok) return;
    }
    setBusyStatus(next);
    setActionError('');
    setNotice('');
    try {
      const res = await apiFetch(`/delivery/assignments/${encodeURIComponent(assignmentId)}/status`, {
        method: 'PATCH',
        body: buildStatusPayload(next, note),
      });
      setAssignment(res.assignment);
      setNote('');
      setNotice(`Status updated to ${next.replace(/_/g, ' ')}.`);
      const trackRes = await apiFetch(`/delivery/assignments/${encodeURIComponent(assignmentId)}/tracking`).catch(() => null);
      if (trackRes) setTracking(trackRes.tracking || []);
    } catch (e) {
      setActionError(e.message || 'Could not update delivery status.');
    } finally {
      setBusyStatus('');
    }
  }

  async function shareLocation() {
    setSharingLocation(true);
    setLocationError('');
    setLocationNotice('');
    try {
      const coords = await getCurrentLocation();
      const check = validateLocationFix(coords);
      if (!check.ok) throw new Error(check.error);
      await apiFetch(`/delivery/assignments/${encodeURIComponent(assignmentId)}/location`, {
        method: 'POST',
        body: { latitude: check.latitude, longitude: check.longitude },
      });
      setLocationNotice('GPS location shared with the customer tracking view.');
      const trackRes = await apiFetch(`/delivery/assignments/${encodeURIComponent(assignmentId)}/tracking`).catch(() => null);
      if (trackRes) setTracking(trackRes.tracking || []);
    } catch (e) {
      setLocationError(e.message || 'Could not share location.');
    } finally {
      setSharingLocation(false);
    }
  }

  async function openMaps() {
    const url = buildMapsUrl(assignment?.address);
    if (!url) {
      setActionError('This order has no delivery address to navigate to.');
      return;
    }
    try {
      await Linking.openURL(url);
    } catch (e) {
      setActionError('Could not open Google Maps on this device.');
    }
  }

  if (loading) {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.muted}>Loading delivery details…</Text>
      </View>
    );
  }

  const options = assignment ? nextStatuses(assignment.status) : [];
  const mapsUrl = assignment ? buildMapsUrl(assignment.address) : '';
  const addressText = formatAssignmentAddress(assignment);

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable testID="detail-back-button" onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Delivery details</Text>
        <Pressable onPress={logout} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Logout</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load('refresh')} tintColor={colors.primary} />}
      >
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => load()} style={styles.retryBtn}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        {assignment ? (
          <>
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cardTitle}>{assignment.mealType} · {assignment.orderDate}</Text>
                  <Text style={styles.cardSub}>
                    {assignment.diet} · {assignment.cuisine} · Priority {assignment.priorityLabel || assignment.priority}
                  </Text>
                </View>
                <StatusPill status={assignment.status} />
              </View>
              <View style={styles.divider} />
              <Row label="Customer" value={`${assignment.userName || 'Customer'}${assignment.userPhone ? ` · ${assignment.userPhone}` : ''}`} />
              <Row label="Address" value={addressText || 'Address unavailable'} />
              <View style={styles.mapsRow}>
                <Pressable
                  testID="open-google-maps-button"
                  onPress={openMaps}
                  disabled={!mapsUrl}
                  style={[styles.secondaryBtn, !mapsUrl && { opacity: 0.5 }]}
                >
                  <Text style={styles.secondaryBtnText}>🧭 Navigate in Google Maps</Text>
                </Pressable>
              </View>
              <Text style={styles.hint}>
                Opens Google Maps with the destination address (no API key needed). An embedded map would require a Google Maps API key.
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Items ({(assignment.items || []).length})</Text>
              {(assignment.items || []).length === 0 ? (
                <Text style={styles.muted}>No item snapshots available.</Text>
              ) : (
                (assignment.items || []).map((item, idx) => (
                  <View key={`${item.foodItemId || idx}`} style={styles.itemRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemName}>{item.name || 'Dish'}</Text>
                      <Text style={styles.itemMeta}>
                        {item.mealType || ''}{item.calories ? ` · ${Math.round(Number(item.calories))} kcal` : ''}
                      </Text>
                    </View>
                    <Text style={styles.qty}>×{item.quantity || 1}</Text>
                  </View>
                ))
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Update status</Text>
              {options.length === 0 ? (
                <Text style={styles.muted}>This delivery is finished ({assignment.status}). No further actions.</Text>
              ) : (
                <>
                  <TextInput
                    testID="status-note-input"
                    style={styles.input}
                    placeholder="Optional note for the customer (e.g. gate code, delay reason)"
                    placeholderTextColor="#A8A29E"
                    value={note}
                    onChangeText={setNote}
                    maxLength={300}
                  />
                  <View style={styles.actions}>
                    {options.map((status) => {
                      const danger = status === 'FAILED';
                      const busy = busyStatus === status;
                      return (
                        <Pressable
                          key={status}
                          testID={`status-action-${status}`}
                          disabled={Boolean(busyStatus)}
                          onPress={() => changeStatus(status)}
                          style={[
                            styles.actionBtn,
                            danger ? styles.dangerBtn : styles.primaryBtn,
                            Boolean(busyStatus) && { opacity: 0.6 },
                          ]}
                        >
                          {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
                          <Text style={styles.actionBtnText}>{busy ? 'Updating…' : statusActionLabel(status)}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              )}
              {actionError ? <Text testID="detail-action-error" style={styles.errorText}>{actionError}</Text> : null}
              {notice ? <Text testID="detail-action-notice" style={styles.successText}>{notice}</Text> : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Share GPS location</Text>
              <Text style={styles.hint}>
                Sends a one-time GPS fix for the customer tracking timeline. Available while the delivery is active
                (ASSIGNED, ACCEPTED, PICKED_UP or OUT_FOR_DELIVERY). Permission is requested from the device; nothing is faked.
              </Text>
              <Pressable
                testID="share-location-button"
                disabled={sharingLocation}
                onPress={shareLocation}
                style={[styles.secondaryBtn, { marginTop: 10 }, sharingLocation && { opacity: 0.6 }]}
              >
                {sharingLocation ? <ActivityIndicator size="small" color={colors.primary} /> : null}
                <Text style={styles.secondaryBtnText}>{sharingLocation ? 'Getting GPS fix…' : 'Share current location'}</Text>
              </Pressable>
              {locationError ? <Text testID="location-error" style={styles.errorText}>{locationError}</Text> : null}
              {locationNotice ? <Text testID="location-notice" style={styles.successText}>{locationNotice}</Text> : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Timeline ({tracking.length})</Text>
              {tracking.length === 0 ? (
                <Text style={styles.muted}>No tracking events yet.</Text>
              ) : (
                tracking.map((t, idx) => (
                  <View key={`${t.id || idx}`} style={styles.timelineRow}>
                    <View style={styles.timelineDot} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.timelineStatus}>{String(t.status || '').replace(/_/g, ' ')}</Text>
                      <Text style={styles.timelineTime}>
                        {t.createdAt ? new Date(t.createdAt).toLocaleString('en-IN') : ''}
                      </Text>
                      {t.note ? <Text style={styles.timelineNote}>{t.note}</Text> : null}
                      {t.latitude !== null && t.latitude !== undefined && t.longitude !== null && t.longitude !== undefined ? (
                        <Text style={styles.timelineCoords}>GPS: {Number(t.latitude).toFixed(5)}, {Number(t.longitude).toFixed(5)}</Text>
                      ) : null}
                    </View>
                  </View>
                ))
              )}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  muted: { fontSize: 12, color: colors.muted, marginTop: 6, lineHeight: 18 },
  header: {
    backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: colors.border,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12,
  },
  backBtn: { paddingVertical: 4, paddingRight: 8 },
  backText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  headerTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  logoutBtn: { paddingVertical: 4, paddingLeft: 8 },
  logoutText: { fontSize: 12, fontWeight: '700', color: colors.danger },
  content: { padding: 14, gap: 12, paddingBottom: 40 },
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  cardSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  divider: { height: 1, backgroundColor: '#F5F5F4', marginVertical: 10 },
  pill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  pillText: { fontSize: 10, fontWeight: '800' },
  row: { flexDirection: 'row', marginBottom: 6, gap: 8 },
  rowLabel: { width: 74, fontSize: 11, color: colors.muted, fontWeight: '700', paddingTop: 1 },
  rowValue: { flex: 1, fontSize: 13, color: colors.text, lineHeight: 18 },
  mapsRow: { flexDirection: 'row', marginTop: 6 },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: colors.text, marginBottom: 8 },
  itemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#F5F5F4' },
  itemName: { fontSize: 13, fontWeight: '700', color: colors.text },
  itemMeta: { fontSize: 11, color: colors.muted, marginTop: 1 },
  qty: { fontSize: 13, fontWeight: '800', color: colors.primary },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9,
    fontSize: 13, color: colors.text, backgroundColor: '#FAFAF9', marginBottom: 10,
  },
  actions: { gap: 8 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 12 },
  primaryBtn: { backgroundColor: colors.primary },
  dangerBtn: { backgroundColor: colors.danger },
  actionBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  secondaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1,
    borderColor: colors.primary, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: '#F0FDF4',
  },
  secondaryBtnText: { fontSize: 12, fontWeight: '800', color: colors.primaryDark },
  hint: { fontSize: 11, color: colors.muted, lineHeight: 16, marginTop: 6 },
  errorBox: { backgroundColor: colors.dangerBg, borderColor: '#FECACA', borderWidth: 1, borderRadius: 12, padding: 12 },
  errorText: { fontSize: 12, color: colors.danger, marginTop: 8, lineHeight: 17 },
  successText: { fontSize: 12, color: colors.primaryDark, marginTop: 8, lineHeight: 17, fontWeight: '600' },
  retryBtn: { alignSelf: 'flex-start', marginTop: 8, borderWidth: 1, borderColor: '#FCA5A5', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  retryText: { fontSize: 11, fontWeight: '700', color: colors.danger },
  timelineRow: { flexDirection: 'row', gap: 10, paddingVertical: 7 },
  timelineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary, marginTop: 5 },
  timelineStatus: { fontSize: 12, fontWeight: '800', color: colors.text },
  timelineTime: { fontSize: 10, color: colors.muted, marginTop: 1 },
  timelineNote: { fontSize: 12, color: colors.text, marginTop: 2 },
  timelineCoords: { fontSize: 10, color: colors.blue, marginTop: 2 },
});
