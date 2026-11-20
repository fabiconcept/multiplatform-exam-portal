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
import type { Exam } from '@exam-portal/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Exams'>;

export default function ExamsScreen({ navigation }: Props) {
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api.exams.list();
      setExams(res.exams.filter((e) => e.is_active));
    } catch (e: any) {
      setError(e?.message || 'Could not load exams');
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
      data={exams}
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
          <Text style={styles.empty}>No exams available yet</Text>
        ) : null
      }
      renderItem={({ item }) => (
        <TouchableOpacity
          style={styles.card}
          onPress={() => navigation.navigate('ExamSetup', { examId: item.id })}
          activeOpacity={0.7}
        >
          <View style={styles.cardTop}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{item.slug.split('-')[0].toUpperCase()}</Text>
            </View>
          </View>
          <Text style={styles.title}>{item.name}</Text>
          {item.description ? (
            <Text style={styles.description} numberOfLines={2}>
              {item.description}
            </Text>
          ) : null}
          <View style={styles.metaRow}>
            <Text style={styles.meta}>📝 {item.total_questions} questions</Text>
            <Text style={styles.meta}>⏱ {item.time_limit_minutes} min</Text>
            {item.subject_count ? <Text style={styles.meta}>📖 {item.subject_count} subjects</Text> : null}
          </View>
        </TouchableOpacity>
      )}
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
    padding: 18,
    marginBottom: 14,
    ...shadow.card,
  },
  cardTop: { flexDirection: 'row', marginBottom: 10 },
  badge: {
    backgroundColor: colors.primary[100],
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 11, fontWeight: '800', color: colors.primary[800], letterSpacing: 0.5 },
  title: { fontSize: 19, fontWeight: '800', color: colors.neutral[900] },
  description: { fontSize: 14, color: colors.neutral[600], marginTop: 6, lineHeight: 20 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 12 },
  meta: { fontSize: 13, color: colors.neutral[700], fontWeight: '500' },
  empty: { textAlign: 'center', color: colors.neutral[500], marginTop: 48, fontSize: 15 },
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
