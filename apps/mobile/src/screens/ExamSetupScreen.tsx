import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { colors, radius, shadow } from '../theme';
import type { RootStackParamList } from '../navigation/types';
import type { Exam, Subject, UsageStatus } from '@exam-portal/types';

type Props = NativeStackScreenProps<RootStackParamList, 'ExamSetup'>;

const QUESTION_COUNTS = [5, 10, 20, 30];
const DURATIONS = [5, 10, 20, 30];

export default function ExamSetupScreen({ route, navigation }: Props) {
  const { examId } = route.params;
  const { user } = useAuth();
  const [exam, setExam] = useState<Exam | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [usage, setUsage] = useState<UsageStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [questionCount, setQuestionCount] = useState(10);
  const [duration, setDuration] = useState(10);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [examsRes, usageRes] = await Promise.all([
          api.exams.list(),
          api.auth.usageStatus().catch(() => null),
        ]);
        const found = examsRes.exams.find((e) => e.id === examId) || null;
        setExam(found);
        setUsage(usageRes);
        if (found) {
          const subj = await api.exams.subjects(found.id);
          setSubjects(subj.subjects);
        }
      } catch (e: any) {
        Alert.alert('Error', e?.message || 'Could not load exam');
      } finally {
        setLoading(false);
      }
    })();
  }, [examId]);

  const isActivated = user?.is_active || usage?.is_activated || false;
  const freeRemaining = usage?.remaining ?? 5;
  const maxQuestions = isActivated ? 50 : Math.max(0, Math.min(30, freeRemaining));

  const toggleSubject = useCallback((id: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  }, []);

  async function startSession() {
    if (!exam) return;
    if (!isActivated && freeRemaining <= 0) {
      Alert.alert(
        'Free limit reached',
        'You have used all your free questions. Activate your account to keep practising.'
      );
      return;
    }
    const count = Math.min(questionCount, Math.max(1, maxQuestions));
    setStarting(true);
    try {
      const session = await api.sessions.create({
        exam_type: exam.slug,
        mode: 'exam',
        subjects: selectedSubjects.length > 0 ? selectedSubjects : undefined,
        question_count: count,
        duration_minutes: duration,
      });
      navigation.navigate('Practice', { sessionId: session.id });
    } catch (e: any) {
      if (e instanceof ApiError && e.status === 403) {
        Alert.alert('Account deactivated', e.message);
      } else {
        Alert.alert('Could not start', e?.message || 'Something went wrong');
      }
    } finally {
      setStarting(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary[600]} />
      </View>
    );
  }

  if (!exam) {
    return (
      <View style={styles.center}>
        <Text style={styles.missing}>Exam not found</Text>
      </View>
    );
  }

  const effectiveCount = Math.min(questionCount, Math.max(1, maxQuestions));

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>{exam.name}</Text>
        {exam.description ? <Text style={styles.heroDesc}>{exam.description}</Text> : null}
        <View style={styles.heroMeta}>
          <Text style={styles.heroMetaText}>{exam.total_questions} questions</Text>
          <Text style={styles.heroMetaDot}>•</Text>
          <Text style={styles.heroMetaText}>{exam.time_limit_minutes} min limit</Text>
        </View>
      </View>

      {!isActivated && (
        <View style={styles.freeBanner}>
          <Text style={styles.freeBannerText}>
            Free plan: {Math.max(0, freeRemaining)} of 5 questions remaining this session will be
            capped automatically.
          </Text>
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Subjects</Text>
        <Text style={styles.sectionHint}>Leave all unselected to mix every subject</Text>
        <View style={styles.chips}>
          {subjects.map((s) => {
            const active = selectedSubjects.includes(s.id);
            return (
              <TouchableOpacity
                key={s.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => toggleSubject(s.id)}
                activeOpacity={0.75}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{s.name}</Text>
              </TouchableOpacity>
            );
          })}
          {subjects.length === 0 && <Text style={styles.sectionHint}>No subjects listed</Text>}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Questions</Text>
        <View style={styles.optionsRow}>
          {QUESTION_COUNTS.map((n) => {
            const disabled = n > maxQuestions;
            const active = effectiveCount === n;
            return (
              <TouchableOpacity
                key={n}
                style={[styles.option, active && styles.optionActive, disabled && styles.optionDisabled]}
                onPress={() => !disabled && setQuestionCount(n)}
                disabled={disabled}
                activeOpacity={0.75}
              >
                <Text style={[styles.optionText, active && styles.optionTextActive]}>
                  {n}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Time limit</Text>
        <View style={styles.optionsRow}>
          {DURATIONS.map((m) => {
            const active = duration === m;
            return (
              <TouchableOpacity
                key={m}
                style={[styles.option, active && styles.optionActive]}
                onPress={() => setDuration(m)}
                activeOpacity={0.75}
              >
                <Text style={[styles.optionText, active && styles.optionTextActive]}>{m} min</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <TouchableOpacity
        style={[styles.startButton, starting && styles.startButtonDisabled]}
        onPress={() => void startSession()}
        disabled={starting}
        activeOpacity={0.85}
      >
        {starting ? (
          <ActivityIndicator color={colors.neutral[900]} />
        ) : (
          <Text style={styles.startButtonText}>
            Start Exam · {effectiveCount} Qs · {duration} min
          </Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg[50] },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg[50] },
  missing: { fontSize: 16, color: colors.neutral[600] },
  hero: {
    backgroundColor: colors.primary[500],
    padding: 24,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
  },
  heroTitle: { fontSize: 26, fontWeight: '800', color: colors.neutral[900] },
  heroDesc: { fontSize: 14, color: colors.neutral[800], marginTop: 8, lineHeight: 20, opacity: 0.9 },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  heroMetaText: { fontSize: 13, fontWeight: '600', color: colors.neutral[800] },
  heroMetaDot: { color: colors.neutral[700] },
  freeBanner: {
    margin: 16,
    marginBottom: 0,
    backgroundColor: colors.warning[50],
    borderRadius: radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.warning[100],
  },
  freeBannerText: { fontSize: 13, color: colors.neutral[800], lineHeight: 19 },
  section: { paddingHorizontal: 16, marginTop: 24 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.neutral[900], marginBottom: 4 },
  sectionHint: { fontSize: 13, color: colors.neutral[500], marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: {
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.neutral[200],
    borderRadius: radius.full,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  chipActive: { backgroundColor: colors.primary[500], borderColor: colors.primary[600] },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.neutral[700] },
  chipTextActive: { color: colors.neutral[900] },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: {
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.neutral[200],
    borderRadius: radius.md,
    paddingHorizontal: 20,
    paddingVertical: 12,
    minWidth: 76,
    alignItems: 'center',
  },
  optionActive: { backgroundColor: colors.primary[500], borderColor: colors.primary[600] },
  optionDisabled: { opacity: 0.4 },
  optionText: { fontSize: 15, fontWeight: '700', color: colors.neutral[700] },
  optionTextActive: { color: colors.neutral[900] },
  startButton: {
    margin: 16,
    marginTop: 32,
    backgroundColor: colors.primary[500],
    borderRadius: radius.lg,
    paddingVertical: 18,
    alignItems: 'center',
    ...shadow.card,
  },
  startButtonDisabled: { opacity: 0.7 },
  startButtonText: { fontSize: 16, fontWeight: '800', color: colors.neutral[900] },
});
