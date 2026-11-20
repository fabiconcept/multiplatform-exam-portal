import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { api } from '../lib/api';
import { colors, radius, shadow } from '../theme';
import type { RootStackParamList } from '../navigation/types';
import type { Exam, ExamSession } from '@exam-portal/types';

type Props = NativeStackScreenProps<RootStackParamList, 'History'>;

function formatDate(ts: number | null): string {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusStyle(status: string) {
  switch (status) {
    case 'completed':
      return { bg: colors.success[50], fg: colors.success[700] };
    case 'in_progress':
      return { bg: colors.warning[50], fg: colors.warning[600] };
    default:
      return { bg: colors.neutral[100], fg: colors.neutral[600] };
  }
}

export default function HistoryScreen({ navigation }: Props) {
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [list, examsRes] = await Promise.all([
        api.sessions.list(),
        api.exams.list().catch(() => ({ exams: [] as Exam[], total: 0 })),
      ]);
      setSessions(list.sessions);
      setExams(examsRes.exams);
    } catch (e: any) {
      setError(e?.message || 'Could not load history');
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

  const examName = useCallback(
    (slug: string) => exams.find((e) => e.slug === slug || e.id === slug)?.name || slug,
    [exams]
  );

  if (loading && !refreshing) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary[600]} />
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      data={sessions}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.list}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load();
          }}
        />
      }
      ListHeaderComponent={
        error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity onPress={() => void load()}>
              <Text style={styles.retry}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null
      }
      ListEmptyComponent={
        !loading && !error ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>No sessions yet</Text>
            <Text style={styles.emptyText}>Start an exam and it will show up here.</Text>
            <TouchableOpacity style={styles.browseBtn} onPress={() => navigation.navigate('Exams')}>
              <Text style={styles.browseBtnText}>Browse Exams</Text>
            </TouchableOpacity>
          </View>
        ) : null
      }
      renderItem={({ item }) => {
        const st = statusStyle(item.status);
        const pct =
          item.score != null && item.total_answered
            ? Math.round(item.score)
            : null;
        const canOpen =
          item.status === 'completed' || item.status === 'expired' || item.status === 'in_progress';
        return (
          <TouchableOpacity
            style={styles.card}
            disabled={!canOpen}
            onPress={() => {
              if (item.status === 'in_progress') {
                navigation.navigate('Practice', { sessionId: item.id });
              } else {
                navigation.navigate('SessionResult', { sessionId: item.id });
              }
            }}
            activeOpacity={0.7}
          >
            <View style={styles.cardTop}>
              <Text style={styles.examName} numberOfLines={1}>
                {examName(item.exam_type)}
              </Text>
              <View style={[styles.statusPill, { backgroundColor: st.bg }]}>
                <Text style={[styles.statusText, { color: st.fg }]}>
                  {item.status.replace('_', ' ')}
                </Text>
              </View>
            </View>

            <Text style={styles.date}>{formatDate(item.started_at)}</Text>

            <View style={styles.metaRow}>
              <Text style={styles.meta}>📝 {item.question_count} questions</Text>
              <Text style={styles.meta}>⏱ {item.duration_minutes} min</Text>
              {item.mode ? <Text style={styles.meta}>🎯 {item.mode}</Text> : null}
            </View>

            {item.status === 'completed' && pct !== null && (
              <View style={styles.scoreRow}>
                <Text style={[styles.score, { color: pct >= 50 ? colors.success[600] : colors.error[600] }]}>
                  {pct}%
                </Text>
                <Text style={styles.scoreDetail}>
                  {item.total_correct ?? 0}/{item.total_answered ?? 0} correct
                </Text>
                <Text style={styles.openHint}>View ›</Text>
              </View>
            )}

            {item.status === 'in_progress' && (
              <View style={styles.scoreRow}>
                <Text style={styles.continueHint}>Continue from where you left off — answers saved</Text>
              </View>
            )}
          </TouchableOpacity>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg[50] },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg[50] },
  list: { padding: 16, paddingBottom: 32 },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 16,
    marginBottom: 12,
    ...shadow.card,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  examName: { fontSize: 16, fontWeight: '800', color: colors.neutral[900], flex: 1, marginRight: 10 },
  statusPill: { borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  statusText: { fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  date: { fontSize: 12, color: colors.neutral[500], marginTop: 6 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  meta: { fontSize: 13, color: colors.neutral[700], fontWeight: '500' },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.neutral[100],
    gap: 10,
  },
  score: { fontSize: 22, fontWeight: '900' },
  scoreDetail: { fontSize: 13, color: colors.neutral[600], flex: 1 },
  openHint: { fontSize: 14, fontWeight: '700', color: colors.accent[600] },
  continueHint: { fontSize: 13, color: colors.warning[600], fontWeight: '600', flex: 1 },
  emptyWrap: { alignItems: 'center', marginTop: 64, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.neutral[900] },
  emptyText: { fontSize: 14, color: colors.neutral[500], marginTop: 8, textAlign: 'center' },
  browseBtn: {
    marginTop: 20,
    backgroundColor: colors.primary[500],
    borderRadius: radius.md,
    paddingHorizontal: 24,
    paddingVertical: 14,
  },
  browseBtnText: { fontSize: 15, fontWeight: '800', color: colors.neutral[900] },
  errorBox: {
    backgroundColor: colors.error[50],
    borderRadius: radius.md,
    padding: 16,
    marginBottom: 14,
    alignItems: 'center',
  },
  errorText: { color: colors.error[700], fontSize: 14, textAlign: 'center' },
  retry: { color: colors.error[600], fontWeight: '700', marginTop: 8, fontSize: 14 },
});
