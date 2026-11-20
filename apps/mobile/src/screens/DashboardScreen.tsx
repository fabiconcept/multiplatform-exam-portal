import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../hooks/useAuth';
import { api } from '../lib/api';
import { colors, radius, shadow } from '../theme';
import type { RootStackParamList } from '../navigation/types';
import type { ExamListResponse, UsageStatus, UserStats } from '@exam-portal/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Dashboard'>;

export default function DashboardScreen({ navigation }: Props) {
  const { user, logout } = useAuth();
  const insets = useSafeAreaInsets();
  const [stats, setStats] = useState<UserStats | null>(null);
  const [usage, setUsage] = useState<UsageStatus | null>(null);
  const [exams, setExams] = useState<ExamListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, u, e] = await Promise.all([
        api.sessions.stats(),
        api.auth.usageStatus(),
        api.exams.list(),
      ]);
      setStats(s);
      setUsage(u);
      setExams(e);
    } catch {
      // keep whatever we had; dashboard still usable
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  function onRefresh() {
    setRefreshing(true);
    void load();
  }

  const avgScore = stats && stats.total_answered > 0
    ? Math.round((stats.total_correct / stats.total_answered) * 100)
    : null;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={[styles.header, { paddingTop: insets.top + 20 }]}>
        <Text style={styles.greeting}>Welcome back,</Text>
        <Text style={styles.name}>{user?.name || 'Student'}</Text>
        {usage && !usage.is_activated && (
          <View style={styles.usageBadge}>
            <Text style={styles.usageBadgeText}>
              {usage.remaining > 0
                ? `${usage.remaining} free question${usage.remaining === 1 ? '' : 's'} left`
                : 'Free limit reached — activate to continue'}
            </Text>
          </View>
        )}
        {usage?.is_activated && (
          <View style={[styles.usageBadge, styles.usageBadgeActive]}>
            <Text style={[styles.usageBadgeText, styles.usageBadgeTextActive]}>Activated account</Text>
          </View>
        )}
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{exams?.total ?? '—'}</Text>
          <Text style={styles.statLabel}>Exams</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{stats?.total_sessions ?? 0}</Text>
          <Text style={styles.statLabel}>Sessions</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{avgScore !== null ? `${avgScore}%` : '—'}</Text>
          <Text style={styles.statLabel}>Avg Score</Text>
        </View>
      </View>

      {loading && !exams ? (
        <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary[600]} />
      ) : (
        <View style={styles.menu}>
          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => navigation.navigate('Exams')}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIcon, { backgroundColor: colors.primary[100] }]}>
              <Text style={styles.menuIconText}>📚</Text>
            </View>
            <View style={styles.menuBody}>
              <Text style={styles.menuTitle}>Browse Exams</Text>
              <Text style={styles.menuSubtitle}>JAMB, WAEC, NECO, Post-UTME, NCEE</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => navigation.navigate('History')}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIcon, { backgroundColor: colors.bg[100] }]}>
              <Text style={styles.menuIconText}>🕒</Text>
            </View>
            <View style={styles.menuBody}>
              <Text style={styles.menuTitle}>History</Text>
              <Text style={styles.menuSubtitle}>
                {stats?.total_sessions
                  ? `${stats.total_sessions} session${stats.total_sessions === 1 ? '' : 's'} started`
                  : 'No sessions yet'}
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.menuItem, styles.logoutItem]}
            onPress={() => void logout()}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIcon, { backgroundColor: colors.error[50] }]}>
              <Text style={styles.menuIconText}>⎋</Text>
            </View>
            <View style={styles.menuBody}>
              <Text style={[styles.menuTitle, styles.logoutText]}>Sign Out</Text>
            </View>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg[50] },
  header: {
    backgroundColor: colors.primary[500],
    paddingHorizontal: 24,
    paddingBottom: 28,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
  },
  greeting: { fontSize: 15, color: colors.neutral[800], opacity: 0.85 },
  name: { fontSize: 28, fontWeight: '800', color: colors.neutral[900], marginTop: 2 },
  usageBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.white,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginTop: 14,
  },
  usageBadgeActive: { backgroundColor: colors.success[50] },
  usageBadgeText: { fontSize: 13, fontWeight: '600', color: colors.neutral[800] },
  usageBadgeTextActive: { color: colors.success[700] },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    marginTop: -18,
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    paddingVertical: 18,
    alignItems: 'center',
    ...shadow.card,
  },
  statValue: { fontSize: 24, fontWeight: '800', color: colors.neutral[900] },
  statLabel: { fontSize: 12, color: colors.neutral[600], marginTop: 4 },
  menu: { paddingHorizontal: 16, marginTop: 24, gap: 12 },
  menuItem: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    ...shadow.card,
  },
  menuIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuIconText: { fontSize: 20 },
  menuBody: { flex: 1, marginLeft: 14 },
  menuTitle: { fontSize: 16, fontWeight: '700', color: colors.neutral[900] },
  menuSubtitle: { fontSize: 13, color: colors.neutral[600], marginTop: 2 },
  chevron: { fontSize: 26, color: colors.neutral[400], fontWeight: '300' },
  logoutItem: { marginTop: 8 },
  logoutText: { color: colors.error[600] },
});
