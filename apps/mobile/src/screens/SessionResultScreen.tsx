import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { api } from '../lib/api';
import { colors, optionLetter, radius, shadow } from '../theme';
import type { RootStackParamList } from '../navigation/types';
import type { SessionResult } from '@exam-portal/types';

type Props = NativeStackScreenProps<RootStackParamList, 'SessionResult'>;

function scoreColor(pct: number): string {
  if (pct >= 70) return colors.success[600];
  if (pct >= 50) return colors.warning[600];
  return colors.error[600];
}

export default function SessionResultScreen({ route, navigation }: Props) {
  const { sessionId } = route.params;
  const insets = useSafeAreaInsets();
  const [result, setResult] = useState<SessionResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [showReview, setShowReview] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.sessions.results(sessionId);
      setResult(res);
    } catch {
      // leave result null; UI shows fallback
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary[600]} />
      </View>
    );
  }

  if (!result) {
    return (
      <View style={styles.center}>
        <Text style={styles.missing}>Results are not available for this session.</Text>
        <TouchableOpacity style={styles.doneBtn} onPress={() => navigation.popToTop()}>
          <Text style={styles.doneBtnText}>Back to Dashboard</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const pct =
    result.session.question_count > 0
      ? Math.round((result.total_correct / Math.max(1, result.total_answered)) * 100)
      : 0;
  const questions = result.questions || [];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
    >
      <View style={styles.hero}>
        <View style={[styles.scoreCircle, { borderColor: scoreColor(pct) }]}>
          <Text style={[styles.scoreValue, { color: scoreColor(pct) }]}>{pct}%</Text>
          <Text style={styles.scoreLabel}>Score</Text>
        </View>
        <Text style={styles.scoreDetail}>
          {result.total_correct} correct · {result.total_answered} answered
        </Text>
        <View style={styles.statusPill}>
          <Text style={styles.statusPillText}>{result.session.status}</Text>
        </View>
      </View>

      {result.by_subject.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>By Subject</Text>
          {result.by_subject.map((s) => (
            <View key={s.subject_name} style={styles.breakdownRow}>
              <View style={styles.breakdownHeader}>
                <Text style={styles.breakdownName}>{s.subject_name}</Text>
                <Text style={styles.breakdownPct}>{s.percentage}%</Text>
              </View>
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    {
                      width: `${Math.min(100, Math.max(0, s.percentage))}%`,
                      backgroundColor: scoreColor(s.percentage),
                    },
                  ]}
                />
              </View>
              <Text style={styles.breakdownCount}>
                {s.correct}/{s.total}
              </Text>
            </View>
          ))}
        </View>
      )}

      {result.by_difficulty.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>By Difficulty</Text>
          <View style={styles.diffRow}>
            {result.by_difficulty.map((d) => (
              <View key={d.difficulty} style={styles.diffCard}>
                <Text style={styles.diffPct}>{d.percentage}%</Text>
                <Text style={styles.diffLabel}>{d.difficulty}</Text>
                <Text style={styles.diffCount}>
                  {d.correct}/{d.total}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {questions.length > 0 && (
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.reviewToggle}
            onPress={() => setShowReview((v) => !v)}
            activeOpacity={0.7}
          >
            <Text style={styles.reviewToggleText}>
              {showReview ? 'Hide review' : `Review ${questions.length} questions`}
            </Text>
            <Text style={styles.reviewToggleChevron}>{showReview ? '▴' : '▾'}</Text>
          </TouchableOpacity>

          {showReview &&
            questions.map((q, i) => {
              const correct = q.is_correct === true;
              const answered = q.user_answer != null;
              return (
                <View
                  key={q.id}
                  style={[styles.reviewCard, correct ? styles.reviewOk : styles.reviewBad]}
                >
                  <View style={styles.reviewHeader}>
                    <Text style={styles.reviewNum}>Q{i + 1}</Text>
                    <Text
                      style={[
                        styles.reviewResult,
                        { color: correct ? colors.success[700] : colors.error[700] },
                      ]}
                    >
                      {correct ? 'Correct' : answered ? 'Wrong' : 'Skipped'}
                    </Text>
                  </View>
                  {q.subject_name ? (
                    <Text style={styles.reviewMeta}>
                      {q.subject_name}
                      {q.topic_name ? ` · ${q.topic_name}` : ''} · {q.difficulty}
                    </Text>
                  ) : null}
                  <Text style={styles.reviewQ}>{q.question_text}</Text>
                  {q.options.map((text, idx) => {
                    const letter = optionLetter(idx);
                    const isUser = q.user_answer === letter;
                    const isCorrect = q.correct_answer === letter;
                    return (
                      <View
                        key={letter}
                        style={[
                          styles.reviewOpt,
                          isCorrect && styles.reviewOptCorrect,
                          isUser && !isCorrect && styles.reviewOptWrong,
                        ]}
                      >
                        <Text
                          style={[
                            styles.reviewOptLetter,
                            isCorrect && styles.reviewOptLetterStrong,
                            isUser && !isCorrect && styles.reviewOptLetterWrong,
                          ]}
                        >
                          {letter}
                        </Text>
                        <Text style={styles.reviewOptText} numberOfLines={3}>
                          {text}
                        </Text>
                        {isCorrect && <Text style={styles.reviewCheck}>✓</Text>}
                        {isUser && !isCorrect && <Text style={styles.reviewCross}>✗</Text>}
                      </View>
                    );
                  })}
                  {q.explanation ? (
                    <View style={styles.explanation}>
                      <Text style={styles.explanationText}>{q.explanation}</Text>
                    </View>
                  ) : null}
                </View>
              );
            })}
        </View>
      )}

      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.doneBtn}
          onPress={() => navigation.popToTop()}
          activeOpacity={0.85}
        >
          <Text style={styles.doneBtnText}>Back to Dashboard</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.historyBtn}
          onPress={() => navigation.navigate('History')}
          activeOpacity={0.85}
        >
          <Text style={styles.historyBtnText}>View History</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg[50] },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg[50],
    padding: 24,
    gap: 16,
  },
  missing: { fontSize: 15, color: colors.neutral[600], textAlign: 'center' },
  hero: {
    alignItems: 'center',
    backgroundColor: colors.white,
    paddingVertical: 32,
    paddingHorizontal: 24,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
    ...shadow.card,
  },
  scoreCircle: {
    width: 140,
    height: 140,
    borderRadius: radius.full,
    borderWidth: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  scoreValue: { fontSize: 40, fontWeight: '900' },
  scoreLabel: { fontSize: 13, color: colors.neutral[500], fontWeight: '600', marginTop: 2 },
  scoreDetail: { fontSize: 15, color: colors.neutral[700], marginTop: 16, fontWeight: '600' },
  statusPill: {
    marginTop: 12,
    backgroundColor: colors.neutral[100],
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.neutral[700],
    textTransform: 'capitalize',
  },
  section: { paddingHorizontal: 16, marginTop: 24 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.neutral[900], marginBottom: 12 },
  breakdownRow: { marginBottom: 14 },
  breakdownHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  breakdownName: { fontSize: 14, fontWeight: '700', color: colors.neutral[900] },
  breakdownPct: { fontSize: 14, fontWeight: '800', color: colors.neutral[700] },
  barTrack: {
    height: 8,
    backgroundColor: colors.neutral[100],
    borderRadius: radius.full,
    overflow: 'hidden',
  },
  barFill: { height: 8, borderRadius: radius.full },
  breakdownCount: { fontSize: 12, color: colors.neutral[500], marginTop: 4 },
  diffRow: { flexDirection: 'row', gap: 10 },
  diffCard: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    padding: 14,
    alignItems: 'center',
    ...shadow.card,
  },
  diffPct: { fontSize: 18, fontWeight: '800', color: colors.neutral[900] },
  diffLabel: {
    fontSize: 12,
    color: colors.neutral[600],
    marginTop: 4,
    textTransform: 'capitalize',
    fontWeight: '600',
  },
  diffCount: { fontSize: 11, color: colors.neutral[400], marginTop: 2 },
  reviewToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
    ...shadow.card,
  },
  reviewToggleText: { fontSize: 15, fontWeight: '700', color: colors.neutral[900] },
  reviewToggleChevron: { fontSize: 16, color: colors.neutral[500] },
  reviewCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 16,
    marginTop: 12,
    borderLeftWidth: 4,
    ...shadow.card,
  },
  reviewOk: { borderLeftColor: colors.success[500] },
  reviewBad: { borderLeftColor: colors.error[500] },
  reviewHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewNum: { fontSize: 13, fontWeight: '800', color: colors.neutral[500] },
  reviewResult: { fontSize: 13, fontWeight: '800' },
  reviewMeta: { fontSize: 12, color: colors.neutral[500], marginTop: 4 },
  reviewQ: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.neutral[900],
    marginTop: 10,
    lineHeight: 22,
  },
  reviewOpt: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.neutral[200],
    borderRadius: radius.md,
    padding: 10,
    marginTop: 8,
    backgroundColor: colors.white,
  },
  reviewOptCorrect: { borderColor: colors.success[500], backgroundColor: colors.success[50] },
  reviewOptWrong: { borderColor: colors.error[500], backgroundColor: colors.error[50] },
  reviewOptLetter: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.neutral[600],
    width: 22,
  },
  reviewOptLetterStrong: { color: colors.success[700] },
  reviewOptLetterWrong: { color: colors.error[700] },
  reviewOptText: { flex: 1, fontSize: 14, color: colors.neutral[800], marginLeft: 6 },
  reviewCheck: { fontSize: 15, color: colors.success[600], fontWeight: '800' },
  reviewCross: { fontSize: 15, color: colors.error[600], fontWeight: '800' },
  explanation: {
    backgroundColor: colors.bg[100],
    borderRadius: radius.md,
    padding: 12,
    marginTop: 10,
  },
  explanationText: { fontSize: 13, color: colors.neutral[700], lineHeight: 19 },
  actions: { paddingHorizontal: 16, marginTop: 28, gap: 12 },
  doneBtn: {
    backgroundColor: colors.primary[500],
    borderRadius: radius.lg,
    paddingVertical: 16,
    alignItems: 'center',
  },
  doneBtnText: { fontSize: 16, fontWeight: '800', color: colors.neutral[900] },
  historyBtn: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    paddingVertical: 16,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.neutral[200],
  },
  historyBtnText: { fontSize: 16, fontWeight: '700', color: colors.neutral[800] },
});
