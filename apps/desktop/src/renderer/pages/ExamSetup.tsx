import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { api, ApiError } from '../lib/api';
import {
  cacheExams,
  cacheSubjects,
  findLatestPack,
  getCatalog,
  listPacks,
  newLocalSessionId,
  removePack,
  savePack,
  saveRecord,
} from '../lib/offline';
import { useOnline } from '../lib/useOnline';
import type { Exam, OfflinePack, OfflineRecord, Subject, UsageStatus } from '@exam-portal/types';

const QUESTION_COUNTS = [5, 10, 20, 30];
const DURATIONS = [5, 10, 20, 30];

export default function ExamSetup() {
  const { examId } = useParams<{ examId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const isOnline = useOnline();
  const [exam, setExam] = useState<Exam | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [usage, setUsage] = useState<UsageStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [questionCount, setQuestionCount] = useState(10);
  const [duration, setDuration] = useState(10);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pack, setPack] = useState<OfflinePack | null>(null);
  const [savingPack, setSavingPack] = useState(false);
  const [cached, setCached] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [examsRes, usageRes] = await Promise.all([
          api.exams.list(),
          api.auth.usageStatus().catch(() => null),
        ]);
        if (cancelled) return;
        const found = examsRes.exams.find((e) => e.id === examId) || null;
        setExam(found);
        setUsage(usageRes);
        if (found) {
          const subj = await api.exams.subjects(found.id);
          if (cancelled) return;
          setSubjects(subj.subjects);
          // Cache for offline browsing.
          void cacheExams(examsRes.exams);
          void cacheSubjects(found.id, subj.subjects);
        }
      } catch (err) {
        if (cancelled) return;
        // Offline or server unreachable — fall back to the cached catalog.
        const catalog = await getCatalog().catch(() => null);
        const found = catalog?.exams.find((e) => e.id === examId) || null;
        if (found) {
          setExam(found);
          setSubjects(catalog?.subjects?.[found.id] ?? []);
          setCached(true);
        } else {
          setError(err instanceof Error ? err.message : 'Could not load exam');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [examId]);

  useEffect(() => {
    if (!exam) return;
    let cancelled = false;
    void findLatestPack(exam.slug).then((p) => {
      if (!cancelled) setPack(p);
    });
    return () => {
      cancelled = true;
    };
  }, [exam]);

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
      setError(
        'You have used all your free questions. Activate your account to keep practising.'
      );
      return;
    }
    const count = Math.min(questionCount, Math.max(1, maxQuestions));
    setStarting(true);
    setError(null);
    try {
      const session = await api.sessions.create({
        exam_type: exam.slug,
        mode: 'exam',
        subjects: selectedSubjects.length > 0 ? selectedSubjects : undefined,
        question_count: count,
        duration_minutes: duration,
      });
      navigate(`/practice/${session.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Something went wrong');
      }
    } finally {
      setStarting(false);
    }
  }

  async function saveOfflinePack() {
    if (!exam) return;
    setSavingPack(true);
    setError(null);
    try {
      const downloaded = await api.offline.downloadPack({
        exam_type: exam.slug,
        mode: 'exam',
        subjects: selectedSubjects.length > 0 ? selectedSubjects : undefined,
        question_count: effectiveCount,
        duration_minutes: duration,
      });
      // Keep only the newest pack per exam.
      const existing = await listPacks();
      for (const p of existing) {
        if (p.exam_type === downloaded.exam_type && p.pack_id !== downloaded.pack_id) {
          await removePack(p.pack_id);
        }
      }
      await savePack(downloaded);
      setPack(downloaded);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 400)) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not prepare offline pack');
      }
    } finally {
      setSavingPack(false);
    }
  }

  async function startOffline() {
    if (!exam || !pack) return;
    setStarting(true);
    setError(null);
    try {
      const id = newLocalSessionId();
      const record: OfflineRecord = {
        id,
        source: 'pack',
        status: 'in_progress',
        exam_type: pack.exam_type,
        mode: pack.mode,
        subjects: pack.subjects,
        question_count: pack.questions.length,
        duration_minutes: pack.duration_minutes,
        filter_values: pack.filter_values ?? null,
        pack_id: pack.pack_id,
        started_at: Math.floor(Date.now() / 1000),
        time_left_seconds: pack.duration_minutes * 60,
        question_order: pack.questions.map((q) => q.id),
        answers: {},
        questions: pack.questions,
      };
      await saveRecord(record);
      navigate(`/practice/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start offline exam');
    } finally {
      setStarting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-neutral-500">Loading…</p>
      </div>
    );
  }

  if (!exam) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <p className="text-neutral-600">
          {error || 'Exam not found'}
        </p>
        <button
          onClick={() => navigate('/exams')}
          className="rounded-lg bg-primary-500 px-4 py-2 text-sm font-bold text-neutral-900"
        >
          Back to Exams
        </button>
      </div>
    );
  }

  const effectiveCount = Math.min(questionCount, Math.max(1, maxQuestions));

  const chipClass = (active: boolean) =>
    `rounded-full border-[1.5px] px-4 py-2.5 text-sm font-semibold transition-colors ${
      active
        ? 'border-primary-600 bg-primary-500 text-neutral-900'
        : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
    }`;

  const optionClass = (active: boolean, disabled: boolean) =>
    `min-w-[76px] rounded-xl border-[1.5px] px-5 py-3 text-center text-sm font-bold transition-colors ${
      active
        ? 'border-primary-600 bg-primary-500 text-neutral-900'
        : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
    } ${disabled ? 'cursor-not-allowed opacity-40' : ''}`;

  return (
    <div className="pb-16">
      <div className="rounded-b-3xl bg-primary-500 px-8 pb-7 pt-8">
        <h2 className="text-2xl font-black text-neutral-900">{exam.name}</h2>
        {exam.description && (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-800 opacity-90">
            {exam.description}
          </p>
        )}
        <div className="mt-3 flex items-center gap-2 text-[13px] font-semibold text-neutral-800">
          <span>{exam.total_questions} questions</span>
          <span className="opacity-60">•</span>
          <span>{exam.time_limit_minutes} min limit</span>
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-8">
        {!isOnline && cached && (
          <div className="mt-5 rounded-xl border border-warning-100 bg-warning-50 px-4 py-3.5 text-[13px] leading-relaxed text-neutral-800">
            You're offline — showing cached exam details. Saved offline packs still work.
          </div>
        )}

        {isOnline && !isActivated && (
          <div className="mt-5 rounded-xl border border-warning-100 bg-warning-50 px-4 py-3.5 text-[13px] leading-relaxed text-neutral-800">
            Free plan: {Math.max(0, freeRemaining)} of 5 questions remaining — your session will
            be capped automatically.
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-xl bg-error-50 px-4 py-3.5 text-[13px] font-medium text-error-700">
            {error}
          </div>
        )}

        <section className="mt-8">
          <h3 className="text-base font-extrabold text-neutral-900">Subjects</h3>
          <p className="mt-1 text-[13px] text-neutral-500">
            Leave all unselected to mix every subject
          </p>
          <div className="mt-3 flex flex-wrap gap-2.5">
            {subjects.map((s) => (
              <button
                key={s.id}
                onClick={() => toggleSubject(s.id)}
                className={chipClass(selectedSubjects.includes(s.id))}
              >
                {s.name}
              </button>
            ))}
            {subjects.length === 0 && (
              <p className="text-[13px] text-neutral-500">No subjects listed</p>
            )}
          </div>
        </section>

        <section className="mt-8">
          <h3 className="text-base font-extrabold text-neutral-900">Questions</h3>
          <div className="mt-3 flex flex-wrap gap-2.5">
            {QUESTION_COUNTS.map((n) => {
              const disabled = n > maxQuestions;
              return (
                <button
                  key={n}
                  onClick={() => !disabled && setQuestionCount(n)}
                  disabled={disabled}
                  className={optionClass(effectiveCount === n, disabled)}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </section>

        <section className="mt-8">
          <h3 className="text-base font-extrabold text-neutral-900">Time limit</h3>
          <div className="mt-3 flex flex-wrap gap-2.5">
            {DURATIONS.map((m) => (
              <button
                key={m}
                onClick={() => setDuration(m)}
                className={optionClass(duration === m, false)}
              >
                {m} min
              </button>
            ))}
          </div>
        </section>

        {pack && (
          <div className="mt-6 rounded-xl border border-success-100 bg-success-50 px-4 py-3.5 text-[13px] leading-relaxed text-success-700">
            <span className="font-extrabold">Offline pack ready</span> — {pack.question_count}{' '}
            questions · {pack.duration_minutes} min
            {!isOnline && ' · works without internet'}
          </div>
        )}

        {!isOnline && !pack && (
          <div className="mt-6 rounded-xl border border-warning-100 bg-warning-50 px-4 py-3.5 text-[13px] leading-relaxed text-neutral-800">
            You're offline and no offline pack has been saved for this exam yet. Connect to the
            internet once and tap <strong>Prepare Offline Pack</strong> to take exams without a
            connection.
          </div>
        )}

        <div className="mt-10 space-y-3">
          {isOnline ? (
            <>
              <button
                onClick={() => void startSession()}
                disabled={starting}
                className="w-full rounded-2xl bg-primary-500 py-4 text-base font-extrabold text-neutral-900 shadow-card transition-all hover:bg-primary-400 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {starting
                  ? 'Starting…'
                  : `Start Exam · ${effectiveCount} Qs · ${duration} min`}
              </button>

              {pack ? (
                <button
                  onClick={() => void startOffline()}
                  disabled={starting}
                  className="w-full rounded-2xl border-[1.5px] border-neutral-900 bg-white py-4 text-base font-extrabold text-neutral-900 transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {starting
                    ? 'Starting…'
                    : `Start Offline · Pack ${pack.question_count} Qs · ${pack.duration_minutes} min`}
                </button>
              ) : (
                <button
                  onClick={() => void saveOfflinePack()}
                  disabled={savingPack}
                  className="w-full rounded-2xl border-[1.5px] border-neutral-200 bg-white py-4 text-base font-bold text-neutral-800 transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {savingPack ? 'Preparing pack…' : 'Prepare Offline Pack'}
                </button>
              )}

              {pack && (
                <button
                  onClick={() => void saveOfflinePack()}
                  disabled={savingPack}
                  className="w-full py-1 text-center text-[13px] font-bold text-neutral-500 underline transition-colors hover:text-neutral-700 disabled:opacity-60"
                >
                  {savingPack ? 'Refreshing pack…' : 'Re-download offline pack'}
                </button>
              )}
            </>
          ) : (
            <button
              onClick={() => void startOffline()}
              disabled={starting || !pack}
              className="w-full rounded-2xl bg-primary-500 py-4 text-base font-extrabold text-neutral-900 shadow-card transition-all hover:bg-primary-400 disabled:cursor-not-allowed disabled:opacity-55"
            >
              {starting
                ? 'Starting…'
                : pack
                  ? `Start Offline Exam · ${pack.question_count} Qs · ${pack.duration_minutes} min`
                  : 'Offline pack required'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
