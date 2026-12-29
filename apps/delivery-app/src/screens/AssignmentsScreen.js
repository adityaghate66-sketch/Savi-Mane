import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { apiFetch } from '../api';
import { createStaffSocket } from '../socket';
import { useAuthStore } from '../useAuthStore';
import { formatAssignmentAddress } from '../utils/delivery';
import { colors, STATUS_COLORS } from '../theme';

function StatusPill({ status }) {
  const palette = STATUS_COLORS[status] || { bg: '#F3F4F6', text: '#4B5563' };
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      <Text style={[styles.pillText, { color: palette.text }]}>{String(status || '').replace(/_/g, ' ')}</Text>
    </View>
  );
}

export default function AssignmentsScreen({ navigation, route }) {
  const initialScope = route?.name === 'History' ? 'history' : 'active';
  const [scope, setScope] = useState(initialScope);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const staff = useAuthStore((s) => s.staff);
  const logout = useAuthStore((s) => s.logout);
  const staffRef = useRef(staff);

  useEffect(() => {
    staffRef.current = staff;
  }, [staff]);

  const load = useCallback(async (mode = 'load') => {
    if (mode === 'refresh') setRefreshing(true);
    try {
      const data = await apiFetch(`/delivery/assignments?scope=${scope}`);
      setAssignments(data.assignments || []);
      setError('');
      // Refresh staff profile too (e.g. deactivated account returns 403 on next call).
    } catch (e) {
      if (e.status === 401 || e.status === 403) {
        setError(e.message || 'Your delivery account is no longer active.');
      } else {
        setError(e.message || 'Could not load assignments.');
      }
    } finally {
      if (mode === 'refresh') setRefreshing(false);
      else setLoading(false);
    }
  }, [scope]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Realtime: refresh the list whenever the server emits an order/tracking event.
  useEffect(() => {
    const socket = createStaffSocket({
      onOrderStatus: () => load(),
      onTrackingUpdate: () => load(),
    });
    socket.on('connect_error', () => {});
    return () => socket.disconnect();
  }, [load]);

  function changeScope(next) {
    setScope(next);
    setLoading(true);
    setError('');
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.logo}>
            <Text style={{ fontSize: 18 }}>🛵</Text>
          </View>
          <View style={{ flexShrink: 1 }}>
            <Text style={styles.title}>Assignments</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {staff?.name || 'Delivery partner'}{staff?.vehicleType ? ` · ${staff.vehicleType}` : ''}
            </Text>
          </View>
        </View>
        <View style={styles.headerActions}>
          {route?.name !== 'History' ? (
            <Pressable testID="open-history-button" onPress={() => navigation.navigate('History')} style={styles.headerBtn}>
              <Text style={styles.headerBtnText}>History</Text>
            </Pressable>
          ) : null}
          <Pressable testID="delivery-logout-button" onPress={logout} style={[styles.headerBtn, styles.logoutBtn]}>
            <Text style={[styles.headerBtnText, { color: colors.danger }]}>Logout</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.tabs}>
        {[
          ['active', 'Active'],
          ['history', 'History'],
        ].map(([key, label]) => (
          <Pressable
            key={key}
            testID={`scope-tab-${key}`}
            onPress={() => changeScope(key)}
            style={[styles.tab, scope === key && styles.tabActive]}
          >
            <Text style={[styles.tabText, scope === key && styles.tabTextActive]}>{label}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => load()} style={styles.refreshBtn}>
          <Text style={styles.refreshText}>Refresh</Text>
        </Pressable>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.mutedText}>Loading assignments…</Text>
        </View>
      ) : (
        <FlatList
          data={assignments}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load('refresh')}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>
                {scope === 'active' ? 'No active deliveries' : 'No delivery history yet'}
              </Text>
              <Text style={styles.emptyText}>
                {scope === 'active'
                  ? 'New assignments appear here automatically when an admin dispatches orders.'
                  : 'Completed and failed deliveries will be listed here.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              testID={`assignment-card-${item.id}`}
              style={styles.card}
              onPress={() => navigation.navigate('Detail', { assignmentId: item.id })}
            >
              <View style={styles.cardTop}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cardTitle}>
                    {item.mealType} · {item.orderDate}
                  </Text>
                  <Text style={styles.cardSub}>
                    {item.userName}{item.userPhone ? ` · ${item.userPhone}` : ''}
                  </Text>
                </View>
                <StatusPill status={item.status} />
              </View>
              <Text style={styles.address} numberOfLines={2}>
                📍 {formatAssignmentAddress(item) || 'Address unavailable'}
              </Text>
              <View style={styles.cardBottom}>
                <Text style={styles.meta}>
                  {item.priorityLabel ? `${item.priorityLabel} priority` : `Priority ${item.priority || ''}`}
                  {' · '}{item.diet} · {item.cuisine}
                </Text>
                <Text style={styles.meta}>
                  {(item.items || []).length} item(s) · Tap for details →
                </Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: {
    backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between', gap: 8,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  logo: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#D1FAE5', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  title: { fontSize: 19, fontWeight: '800', color: colors.primaryDark },
  subtitle: { fontSize: 12, color: colors.muted, marginTop: 1 },
  headerActions: { flexDirection: 'row', gap: 6 },
  headerBtn: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: '#FFFFFF' },
  logoutBtn: { borderColor: '#FECACA' },
  headerBtnText: { fontSize: 11, fontWeight: '700', color: colors.text },
  tabs: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FFFFFF' },
  tabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontSize: 12, fontWeight: '700', color: colors.text },
  tabTextActive: { color: '#FFFFFF' },
  refreshBtn: { marginLeft: 'auto', paddingHorizontal: 8, paddingVertical: 6 },
  refreshText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  errorBox: { marginHorizontal: 16, marginTop: 8, backgroundColor: colors.dangerBg, borderColor: '#FECACA', borderWidth: 1, borderRadius: 10, padding: 10 },
  errorText: { color: colors.danger, fontSize: 12, lineHeight: 17 },
  center: { alignItems: 'center', paddingVertical: 48 },
  mutedText: { color: colors.muted, fontSize: 13, marginTop: 10 },
  listContent: { padding: 16, gap: 12, paddingBottom: 36 },
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  cardTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  cardSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  pill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  pillText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  address: { fontSize: 12, color: colors.text, marginTop: 10, lineHeight: 17 },
  cardBottom: { marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F5F5F4', gap: 2 },
  meta: { fontSize: 11, color: colors.muted },
  empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 6, lineHeight: 19 },
});
