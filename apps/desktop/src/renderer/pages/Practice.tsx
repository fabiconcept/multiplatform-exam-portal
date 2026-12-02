import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { formatTime, optionLetter } from '../lib/utils';
import {
  getRecord,
  gradeOfflineRecord,
  recordToSession,
  removeRecord,
  saveRecord,
} from '../lib/offline';
import { syncPendingOffline } from '../lib/sync';
import { useOnline } from '../lib/useOnline';
import type {
  ExamSession,
  OfflineExamQuestion,
  OfflineRecord,
  SessionQuestion,
} from '@exam-portal/types';

function toSessionQuestions(rec: OfflineRecord): SessionQuestion[] {
  const byId = new Map(rec.questions.map((q) => [q.id, q]));
  const order =
    rec.question_order.length > 0 ? rec.question_order : rec.questions.map((q) => q.id);
  const out: SessionQuestion[] = [];
  for (const id of order) {
    const q = byId.get(id);
    if (!q) continue;
    out.push({
      id: q.id,
      question_text: q.question_text,
      options: q.options,
      subject_name: q.subject_name,
      topic_name: q.topic_name,
      difficulty: q.difficulty,
      user_answer: rec.answers[q.id]?.selected ?? null,
      is_correct: null,
    });
  }
  return out;
}

function parseSubjects(raw: string): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // not JSON — treat as comma-separated
  }
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function safeParseFilter(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export default function Practice() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const isOnline = useOnline();

  const [session, setSession] = useState<ExamSession | null>(null);
  const [questions, setQuestions] = useState<SessionQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [timeLeft, setTimeLeft] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'server' | 'local' | null>(null);

  const answersRef = useRef<Record<string, string>>({});
  answersRef.current = answers;
  const timeLeftRef = useRef(0);
  timeLeftRef.current = timeLeft;
  const submittedRef = useRef(false);
  const localRecRef = useRef<OfflineRecord | null>(null);

  const goToResult = useCallback(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    navigate(`/results/${sessionId}`, { replace: true });
  }, [navigate, sessionId]);

  /** Persists the current in-memory exam state as a local record. */
  function persistLocal() {
    const base = localRecRef.current;
    if (!base || submittedRef.current) return;
    const rec: OfflineRecord = {
      ...base,
      status: 'in_progress',
      answers: Object.fromEntries(
        Object.entries(answersRef.current).map(([question_id, selected]) => [
          question_id,
          { selected, time_spent_seconds: 0 },
        ])
      ),
      time_left_seconds: timeLeftRef.current,
      question_order: questions.map((q) => q.id),
    };
    localRecRef.current = rec;
    void saveRecord(rec);
  }

  function hydrateLocal(rec: OfflineRecord) {
    const qs = toSessionQuestions(rec);
    if (qs.length === 0) {
      setError('This offline exam has no questions.');
      return;
    }
    setSession(recordToSession(rec));
    setQuestions(qs);
    const seeded: Record<string, string> = {};
    for (const [qid, a] of Object.entries(rec.answers)) seeded[qid] = a.selected;
    setAnswers(seeded);
    setTimeLeft(rec.time_left_seconds ?? rec.duration_minutes * 60);
    setMode('local');
    localRecRef.current = rec;
  }

  // Load session + questions (server-first online, local fallback offline)
  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    (async () => {
      try {
        const local = await getRecord(sessionId).catch(() => null);

        // Offline: only the local copy can serve this exam.
        if (!navigator.onLine) {
          if (local && local.status === 'completed') {
            goToResult();
            return;
          }
          if (local) {
            hydrateLocal(local);
            return;
          }
          setError('This exam is not available offline.');
          return;
        }

        try {
          const res = await api.sessions.get(sessionId);
          if (cancelled) return;
          if (res.session.status === 'completed') {
            if (local) void removeRecord(sessionId);
            goToResult();
            return;
          }

          // Seed answers already saved server-side (resume support)
          const seeded: Record<string, string> = {};
          for (const q of res.questions) {
            if (q.user_answer) seeded[q.id] = q.user_answer;
          }

          const expiresMs = res.session.expires_at
            ? res.session.expires_at * 1000
            : Date.now() + (res.session.duration_minutes || 10) * 60 * 1000;
          let remaining = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));

          // Local answers recorded while offline are fresher than the server's.
          if (local) {
            for (const [qid, a] of Object.entries(local.answers)) seeded[qid] = a.selected;
            if (local.time_left_seconds != null) {
              remaining = Math.max(0, local.time_left_seconds);
            }
          }

          if (remaining <= 0 || res.session.status === 'expired') {
            goToResult();
            return;
          }

          setSession(res.session);
          setQuestions(res.questions);
          setAnswers(seeded);
          setTimeLeft(remaining);
          setMode('server');

          // Keep a local copy so the exam survives losing connectivity.
          localRecRef.current = {
            id: sessionId,
            source: 'server',
            status: 'in_progress',
            exam_type: res.session.exam_type,
            mode: res.session.mode,
            subjects: parseSubjects(res.session.subjects),
            question_count: res.session.question_count,
            duration_minutes: res.session.duration_minutes,
            filter_values: res.session.filter_values
              ? safeParseFilter(res.session.filter_values)
              : null,
            started_at: res.session.started_at,
            time_left_seconds: remaining,
            question_order: res.questions.map((q) => q.id),
            answers: Object.fromEntries(
              Object.entries(seeded).map(([question_id, selected]) => [
                question_id,
                { selected, time_spent_seconds: 0 },
              ])
            ),
            questions: res.questions.map(
              (q): OfflineExamQuestion => ({
                id: q.id,
                question_text: q.question_text,
                options: q.options,
                subject_name: q.subject_name,
                topic_name: q.topic_name,
                difficulty: q.difficulty,
              })
            ),
          };
          void saveRecord(localRecRef.current);
        } catch (err) {
          if (cancelled) return;
          if (err instanceof ApiError && err.status === 400) {
            // expired server-side — results are still available
            goToResult();
            return;
          }
          if (local) {
            if (local.status === 'completed') {
              goToResult();
              return;
            }
            hydrateLocal(local);
            return;
          }
          setError(err instanceof Error ? err.message : 'Could not load exam');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, goToResult]);

  // Countdown timer
  useEffect(() => {
    if (loading) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [loading]);

  // Persist time/answers periodically while the exam is open
  useEffect(() => {
    if (loading || !mode) return;
    const interval = setInterval(() => {
      if (!submittedRef.current) persistLocal();
    }, 10000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, mode]);

  // Auto-submit when time runs out
  useEffect(() => {
    if (loading || timeLeft > 0 || !session || submittedRef.current) return;
    if (session.status !== 'in_progress') return;
    void submitSession(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, timeLeft, session?.status]);

  /** Completes the exam on-device and queues it for sync. */
  async function finishLocal() {
    const base = localRecRef.current;
    if (!base || !sessionId) return;
    const rec: OfflineRecord = {
      ...base,
      status: 'completed',
      completed_at: Math.floor(Date.now() / 1000),
      time_spent_seconds: Math.max(0, base.duration_minutes * 60 - timeLeftRef.current),
      time_left_seconds: 0,
      answers: Object.fromEntries(
        Object.entries(answersRef.current).map(([question_id, selected]) => [
          question_id,
          { selected, time_spent_seconds: 0 },
        ])
      ),
      question_order: questions.map((q) => q.id),
    };
    const graded = gradeOfflineRecord(rec);
    if (graded) rec.local_result = graded;
    localRecRef.current = rec;
    await saveRecord(rec);
    if (navigator.onLine) void syncPendingOffline();
    navigate(`/results/${sessionId}`, { replace: true });
  }

  async function submitSession(auto = false) {
    if (submittedRef.current || !sessionId) return;
    submittedRef.current = true;
    setSubmitting(true);

    const preferServer = mode === 'server' && navigator.onLine;

    if (preferServer) {
      const payload = Object.entries(answersRef.current).map(
        ([question_id, selected_answer]) => ({
          question_id,
          selected_answer,
          time_spent_seconds: 0,
        })
      );
      const totalSeconds = (session?.duration_minutes || 10) * 60;
      try {
        await api.sessions.submit(sessionId, {
          answers: payload,
          time_spent_seconds: Math.max(0, totalSeconds - timeLeftRef.current),
        });
        await removeRecord(sessionId);
        navigate(`/results/${sessionId}`, { replace: true });
        return;
      } catch (err) {
        if (err instanceof ApiError && err.status === 400) {
          // expired — saved answers still produce results server-side
          void removeRecord(sessionId);
          navigate(`/results/${sessionId}`, { replace: true });
          return;
        }
        // Network/server failure — fall through to on-device completion.
      }
    }

    if (!localRecRef.current) {
      submittedRef.current = false;
      setSubmitting(false);
      setError(
        `${auto ? "Time's up — " : 'Submit failed — '}no local copy of this exam was found and the server is unreachable. Check your connection and try again.`
      );
      return;
    }

    await finishLocal();
  }

  function confirmSubmit() {
    const answered = Object.keys(answers).length;
    const unanswered = questions.length - answered;
    const message =
      unanswered > 0
        ? `${answered} of ${questions.length} answered. ${unanswered} unanswered will be marked wrong.`
        : `All ${questions.length} questions answered. Submit now?`;
    if (window.confirm(message)) void submitSession();
  }

  function confirmLeave() {
    if (window.confirm('Leave exam? Your answers are saved — you can continue later from History.')) {
      persistLocal();
      navigate('/history');
    }
  }

  const current = questions[index];
  const selected = current ? answers[current.id] : undefined;
  const answeredCount = Object.keys(answers).length;
  const lowTime = timeLeft <= 60;
  const headerTitle = useMemo(() => session?.exam_type || 'Exam', [session]);
  const offlineMode = mode === 'local' || !isOnline;

  function selectAnswer(letter: string) {
    if (!current || submitting || !sessionId) return;
    const next = { ...answersRef.current, [current.id]: letter };
    answersRef.current = next;
    setAnswers(next);

    if (mode === 'server') {
      // Persist server-side; failures are non-fatal (final submit re-sends all)
      api.sessions
        .submitAnswer(sessionId, {
          question_id: current.id,
          selected_answer: letter,
          time_spent_seconds: 0,
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 400) goToResult();
        });
    }
    persistLocal();
  }

  if (error && !session) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-background-50 px-6">
        <p className="max-w-md text-center text-sm text-error-700">{error}</p>
        <button
          onClick={() => navigate('/history')}
          className="rounded-lg bg-primary-500 px-5 py-2.5 text-sm font-bold text-neutral-900"
        >
          Back to History
        </button>
      </div>
    );
  }

  if (loading || !current || !sessionId) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-background-50">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-primary-500 border-t-transparent" />
        <p className="text-sm text-neutral-500">Loading exam…</p>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-background-50">
      {/* Header */}
      <header className="flex items-center gap-4 border-b border-neutral-100 bg-white px-5 py-3">
        <button
          onClick={confirmLeave}
          aria-label="Leave exam"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-100 text-base font-semibold text-neutral-700 transition-colors hover:bg-neutral-200"
        >
          ✕
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-[15px] font-extrabold text-neutral-900">{headerTitle}</p>
          <p className="mt-0.5 text-xs text-neutral-500">
            {index + 1} of {questions.length} · {answeredCount} answered
          </p>
        </div>
        <div
          className={`min-w-[76px] rounded-full px-3 py-2 text-center ${
            lowTime ? 'bg-error-50' : 'bg-primary-100'
          }`}
        >
          <span
            className={`text-[15px] font-extrabold tabular-nums ${
              lowTime ? 'text-error-600' : 'text-primary-800'
            }`}
          >
            {formatTime(timeLeft)}
          </span>
        </div>
      </header>

      {/* Offline notice */}
      {offlineMode && (
        <div className="border-b border-warning-100 bg-warning-50 px-5 py-2 text-center text-[12px] font-bold text-warning-700">
          Offline — answers are saved on this device and will sync automatically.
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-auto px-6 py-6">
        <div className="mx-auto max-w-3xl">
          {error && (
            <div className="mb-4 rounded-xl bg-error-50 px-4 py-3 text-sm font-medium text-error-700">
              {error}
            </div>
          )}

          <div className="mb-4 flex flex-wrap gap-2">
            {current.subject_name && (
              <span className="rounded-full bg-background-100 px-3 py-1.5 text-xs font-bold capitalize text-neutral-700">
                {current.subject_name}
              </span>
            )}
            <span className="rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-bold capitalize text-neutral-700">
              {current.difficulty}
            </span>
          </div>

          <h2 className="mb-6 text-lg font-semibold leading-relaxed text-neutral-900">
            {current.question_text}
          </h2>

          <div className="space-y-3">
            {current.options.map((text, i) => {
              const letter = optionLetter(i);
              const isSelected = selected === letter;
              return (
                <button
                  key={letter}
                  onClick={() => selectAnswer(letter)}
                  className={`flex w-full items-center gap-3 rounded-2xl border-2 p-4 text-left transition-all ${
                    isSelected
                      ? 'border-primary-500 bg-primary-50 shadow-card'
                      : 'border-neutral-200 bg-white hover:border-neutral-300 hover:shadow-card'
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                      isSelected
                        ? 'bg-primary-500 text-neutral-900'
                        : 'bg-neutral-100 text-neutral-700'
                    }`}
                  >
                    {letter}
                  </span>
                  <span
                    className={`flex-1 text-[15px] leading-snug ${
                      isSelected ? 'font-semibold text-neutral-900' : 'text-neutral-800'
                    }`}
                  >
                    {text}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Question strip */}
      <div className="border-t border-neutral-100 bg-white px-5 py-2.5">
        <div className="flex flex-wrap gap-2">
          {questions.map((q, i) => {
            const isAnswered = !!answers[q.id];
            const isCurrent = i === index;
            return (
              <button
                key={q.id}
                onClick={() => setIndex(i)}
                className={`flex h-9 w-9 items-center justify-center rounded-lg border-2 text-[13px] font-bold transition-colors ${
                  isAnswered
                    ? 'border-success-500 bg-success-50 text-success-700'
                    : 'border-neutral-200 bg-white text-neutral-600'
                } ${isCurrent ? 'border-primary-500 !text-neutral-900 ring-1 ring-primary-500' : ''}`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>

      {/* Footer nav */}
      <footer className="flex gap-3 border-t border-neutral-100 bg-white px-5 py-3">
        <button
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          disabled={index === 0}
          className="flex-1 rounded-xl bg-neutral-100 py-3.5 text-[15px] font-bold text-neutral-700 transition-colors hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Previous
        </button>
        {index < questions.length - 1 ? (
          <button
            onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
            className="flex-1 rounded-xl bg-neutral-900 py-3.5 text-[15px] font-extrabold text-white transition-colors hover:bg-neutral-800"
          >
            Next
          </button>
        ) : (
          <button
            onClick={confirmSubmit}
            disabled={submitting}
            className="flex-1 rounded-xl bg-primary-500 py-3.5 text-[15px] font-extrabold text-neutral-900 transition-colors hover:bg-primary-400 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {submitting ? 'Submitting…' : 'Submit Exam'}
          </button>
        )}
      </footer>
    </div>
  );
}
