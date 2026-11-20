import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { api, ApiError } from '../lib/api';
import { colors, formatTime, optionLetter, radius, shadow } from '../theme';
import type { RootStackParamList } from '../navigation/types';
import type { ExamSession, SessionQuestion } from '@exam-portal/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Practice'>;

export default function PracticeScreen({ route, navigation }: Props) {
  const { sessionId } = route.params;
  const insets = useSafeAreaInsets();

  const [session, setSession] = useState<ExamSession | null>(null);
  const [questions, setQuestions] = useState<SessionQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [timeLeft, setTimeLeft] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const answersRef = useRef<Record<string, string>>({});
  answersRef.current = answers;
  const timeLeftRef = useRef(0);
  timeLeftRef.current = timeLeft;
  const submittedRef = useRef(false);

  const goToResult = useCallback(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    navigation.replace('SessionResult', { sessionId });
  }, [navigation, sessionId]);

  // Load session + questions
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.sessions.get(sessionId);
        if (cancelled) return;
        if (res.session.status === 'completed') {
          goToResult();
          return;
        }
        setSession(res.session);
        setQuestions(res.questions);

        // Seed answers already saved server-side (resume support)
        const seeded: Record<string, string> = {};
        for (const q of res.questions) {
          if (q.user_answer) seeded[q.id] = q.user_answer;
        }
        setAnswers(seeded);

        const expiresMs = res.session.expires_at
          ? res.session.expires_at * 1000
          : Date.now() + (res.session.duration_minutes || 10) * 60 * 1000;
        const remaining = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
        if (remaining <= 0 || res.session.status === 'expired') {
          goToResult();
          return;
        }
        setTimeLeft(remaining);
      } catch (e: any) {
        if (e instanceof ApiError && e.status === 400) {
          // expired — results are still available from saved answers
          goToResult();
          return;
        }
        if (!cancelled) {
          Alert.alert('Error', e?.message || 'Could not load exam', [
            { text: 'OK', onPress: () => navigation.goBack() },
          ]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, navigation, goToResult]);

  // Countdown timer
  useEffect(() => {
    if (loading) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [loading]);

  // Auto-submit when time runs out
  useEffect(() => {
    if (loading || timeLeft > 0 || !session || submittedRef.current) return;
    if (session.status !== 'in_progress') return;
    void submitSession(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, timeLeft, session?.status]);

  async function submitSession(auto = false) {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    const payload = Object.entries(answersRef.current).map(([question_id, selected_answer]) => ({
      question_id,
      selected_answer,
      time_spent_seconds: 0,
    }));
    const totalSeconds = (session?.duration_minutes || 10) * 60;
    try {
      await api.sessions.submit(sessionId, {
        answers: payload,
        time_spent_seconds: Math.max(0, totalSeconds - timeLeftRef.current),
      });
      navigation.replace('SessionResult', { sessionId });
    } catch (e: any) {
      if (e instanceof ApiError && e.status === 400) {
        // expired — saved answers still produce results
        navigation.replace('SessionResult', { sessionId });
      } else {
        submittedRef.current = false;
        setSubmitting(false);
        Alert.alert(
          auto ? "Time's up" : 'Submit failed',
          e?.message || 'Something went wrong. Your answers are saved — try again.'
        );
      }
    }
  }

  function confirmSubmit() {
    const answered = Object.keys(answers).length;
    const unanswered = questions.length - answered;
    Alert.alert(
      'Submit exam?',
      unanswered > 0
        ? `${answered} of ${questions.length} answered. ${unanswered} unanswered will be marked wrong.`
        : `All ${questions.length} questions answered. Submit now?`,
      [
        { text: 'Keep working', style: 'cancel' },
        { text: 'Submit', style: 'destructive', onPress: () => void submitSession() },
      ]
    );
  }

  function confirmLeave() {
    Alert.alert(
      'Leave exam?',
      'Your answers are saved. You can continue later from History.',
      [
        { text: 'Stay', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: () => navigation.goBack() },
      ]
    );
  }

  const current = questions[index];
  const selected = current ? answers[current.id] : undefined;
  const answeredCount = Object.keys(answers).length;
  const lowTime = timeLeft <= 60;

  const headerTitle = useMemo(() => session?.exam_type || 'Exam', [session]);

  if (loading || !current) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary[600]} />
        <Text style={styles.loadingText}>Loading exam…</Text>
      </View>
    );
  }

  function selectAnswer(letter: string) {
    if (!current || submitting) return;
    setAnswers((prev) => ({ ...prev, [current.id]: letter }));
    // Persist server-side; failures are non-fatal (final submit re-sends all)
    api.sessions
      .submitAnswer(sessionId, {
        question_id: current.id,
        selected_answer: letter,
        time_spent_seconds: 0,
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 400) goToResult();
      });
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={confirmLeave} style={styles.headerBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.headerBtnText}>✕</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {headerTitle}
          </Text>
          <Text style={styles.headerProgress}>
            {index + 1} of {questions.length} · {answeredCount} answered
          </Text>
        </View>
        <View style={[styles.timer, lowTime && styles.timerLow]}>
          <Text style={[styles.timerText, lowTime && styles.timerTextLow]}>
            {formatTime(timeLeft)}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.metaRow}>
          {current.subject_name ? (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{current.subject_name}</Text>
            </View>
          ) : null}
          <View style={[styles.tag, styles.tagDifficulty]}>
            <Text style={styles.tagText}>{current.difficulty}</Text>
          </View>
        </View>

        <Text style={styles.question}>{current.question_text}</Text>

        <View style={styles.options}>
          {current.options.map((text, i) => {
            const letter = optionLetter(i);
            const isSelected = selected === letter;
            return (
              <TouchableOpacity
                key={letter}
                style={[styles.option, isSelected && styles.optionSelected]}
                onPress={() => selectAnswer(letter)}
                activeOpacity={0.75}
              >
                <View style={[styles.letter, isSelected && styles.letterSelected]}>
                  <Text style={[styles.letterText, isSelected && styles.letterTextSelected]}>
                    {letter}
                  </Text>
                </View>
                <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>
                  {text}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Question strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
      >
        {questions.map((q, i) => {
          const isAnswered = !!answers[q.id];
          const isCurrent = i === index;
          return (
            <TouchableOpacity
              key={q.id}
              style={[
                styles.stripCell,
                isAnswered && styles.stripCellAnswered,
                isCurrent && styles.stripCellCurrent,
              ]}
              onPress={() => setIndex(i)}
            >
              <Text
                style={[
                  styles.stripText,
                  isAnswered && styles.stripTextAnswered,
                  isCurrent && styles.stripTextCurrent,
                ]}
              >
                {i + 1}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Footer nav */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <TouchableOpacity
          style={[styles.navBtn, index === 0 && styles.navBtnDisabled]}
          onPress={() => setIndex((i) => Math.max(0, i - 1))}
          disabled={index === 0}
        >
          <Text style={styles.navBtnText}>Previous</Text>
        </TouchableOpacity>

        {index < questions.length - 1 ? (
          <TouchableOpacity
            style={[styles.navBtn, styles.navBtnPrimary]}
            onPress={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
          >
            <Text style={styles.navBtnTextPrimary}>Next</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.navBtn, styles.navBtnSubmit, submitting && styles.navBtnDisabled]}
            onPress={confirmSubmit}
            disabled={submitting}
          >
            <Text style={styles.navBtnTextPrimary}>
              {submitting ? 'Submitting…' : 'Submit Exam'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg[50] },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg[50],
    gap: 12,
  },
  loadingText: { color: colors.neutral[600], fontSize: 15 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.neutral[100],
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBtnText: { fontSize: 16, color: colors.neutral[700], fontWeight: '600' },
  headerCenter: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  headerTitle: { fontSize: 15, fontWeight: '800', color: colors.neutral[900] },
  headerProgress: { fontSize: 12, color: colors.neutral[500], marginTop: 2 },
  timer: {
    backgroundColor: colors.primary[100],
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minWidth: 68,
    alignItems: 'center',
  },
  timerLow: { backgroundColor: colors.error[50] },
  timerText: { fontSize: 15, fontWeight: '800', color: colors.primary[800], fontVariant: ['tabular-nums'] },
  timerTextLow: { color: colors.error[600] },
  body: { padding: 20, paddingBottom: 8 },
  metaRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  tag: {
    backgroundColor: colors.bg[100],
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  tagDifficulty: { backgroundColor: colors.neutral[100] },
  tagText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.neutral[700],
    textTransform: 'capitalize',
  },
  question: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.neutral[900],
    lineHeight: 27,
    marginBottom: 22,
  },
  options: { gap: 12 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.neutral[200],
    borderRadius: radius.lg,
    padding: 14,
    ...shadow.card,
  },
  optionSelected: {
    borderColor: colors.primary[500],
    backgroundColor: colors.primary[50],
  },
  letter: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  letterSelected: { backgroundColor: colors.primary[500] },
  letterText: { fontSize: 14, fontWeight: '800', color: colors.neutral[700] },
  letterTextSelected: { color: colors.neutral[900] },
  optionText: { flex: 1, fontSize: 15, color: colors.neutral[800], lineHeight: 21 },
  optionTextSelected: { color: colors.neutral[900], fontWeight: '600' },
  strip: { paddingHorizontal: 16, gap: 8, paddingVertical: 10 },
  stripCell: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.neutral[200],
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripCellAnswered: { backgroundColor: colors.success[50], borderColor: colors.success[500] },
  stripCellCurrent: { borderColor: colors.primary[500], borderWidth: 2 },
  stripText: { fontSize: 13, fontWeight: '700', color: colors.neutral[600] },
  stripTextAnswered: { color: colors.success[700] },
  stripTextCurrent: { color: colors.neutral[900] },
  footer: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.neutral[100],
  },
  navBtn: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: radius.md,
    alignItems: 'center',
    backgroundColor: colors.neutral[100],
  },
  navBtnPrimary: { backgroundColor: colors.neutral[900] },
  navBtnSubmit: { backgroundColor: colors.primary[500] },
  navBtnDisabled: { opacity: 0.55 },
  navBtnText: { fontSize: 15, fontWeight: '700', color: colors.neutral[700] },
  navBtnTextPrimary: { fontSize: 15, fontWeight: '800', color: colors.neutral[900] },
});
