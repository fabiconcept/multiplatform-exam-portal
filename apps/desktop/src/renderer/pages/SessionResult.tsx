import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { optionLetter, scoreBgClass, scoreBorderClass, scoreTextClass } from '../lib/utils';
import { getRecord, recordToSession } from '../lib/offline';
import { syncPendingOffline } from '../lib/sync';
import type { SessionResult as SessionResultType } from '@exam-portal/types';

export default function SessionResult() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const [result, setResult] = useState<SessionResultType | null>(null);
  const [loading, setLoading] = useState(true);
  const [showReview, setShowReview] = useState(false);
  const [pendingSync, setPendingSync] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [localOnly, setLocalOnly] = useState(false);

  const load = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    setPendingSync(false);
    setLocalOnly(false);

    // 1. Server result (authoritative once synced).
    try {
      const res = await api.sessions.results(sessionId);
      setResult(res);
      setLoading(false);
      return;
    } catch {
      // offline / not synced yet — try the local copy below
    }

    // 2. Local record: graded on-device, or completed but awaiting sync.
    try {
      const rec = await getRecord(sessionId);
      if (rec && rec.status === 'completed') {
        if (rec.local_result) {
          setResult({
            session: recordToSession(rec),
            total_correct: rec.local_result.total_correct,
            total_answered: rec.local_result.total_answered,
            score: rec.local_result.score,
            by_subject: rec.local_result.by_subject,
            by_difficulty: rec.local_result.by_difficulty,
            questions: rec.local_result.questions,
          });
          setLocalOnly(true);
        } else {
          // Completed on-device without local grading (server-sourced exam):
          // answers are safe, but only the server can produce the score.
          setPendingSync(true);
        }
        return;
      }
      setResult(null);
    } catch {
      setResult(null);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function retrySync() {
    if (!sessionId) return;
    setSyncing(true);
    try {
      const out = await syncPendingOffline();
      if (out.synced > 0) {
        await load();
      } else if (out.error) {
        // still offline or failed — keep the pending view with the message
        setPendingSync(true);
      }
    } finally {
      setSyncing(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-neutral-500">Loading results…</p>
      </div>
    );
  }

  if (pendingSync) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-warning-50 text-3xl">
          ⏳
        </div>
        <p className="text-base font-extrabold text-neutral-900">Waiting to sync</p>
        <p className="max-w-sm text-sm text-neutral-500">
          Your exam is saved on this device. The score will appear once Examinery
          reconnects and uploads your answers.
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => void retrySync()}
            disabled={syncing}
            className="rounded-lg bg-primary-500 px-5 py-2.5 text-sm font-bold text-neutral-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {syncing ? 'Syncing…' : 'Retry Sync'}
          </button>
          <button
            onClick={() => navigate('/history')}
            className="rounded-lg border-[1.5px] border-neutral-200 bg-white px-5 py-2.5 text-sm font-bold text-neutral-700"
          >
            View History
          </button>
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6">
        <p className="text-sm text-neutral-600">Results are not available for this session.</p>
        <button
          onClick={() => navigate('/')}
          className="rounded-lg bg-primary-500 px-5 py-2.5 text-sm font-bold text-neutral-900"
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  const pct =
    result.session.question_count > 0
      ? Math.round((result.total_correct / Math.max(1, result.total_answered)) * 100)
      : 0;
  const questions = result.questions || [];

  return (
    <div className="pb-16">
      {/* Hero */}
      <div className="rounded-b-3xl bg-white px-8 py-10 text-center shadow-card">
        <div
          className={`mx-auto flex h-36 w-36 flex-col items-center justify-center rounded-full border-8 bg-white ${scoreBorderClass(
            pct
          )}`}
        >
          <span className={`text-4xl font-black ${scoreTextClass(pct)}`}>{pct}%</span>
          <span className="mt-0.5 text-[13px] font-semibold text-neutral-500">Score</span>
        </div>
        <p className="mt-4 text-[15px] font-semibold text-neutral-700">
          {result.total_correct} correct · {result.total_answered} answered
        </p>
        <span className="mt-3 inline-block rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-bold capitalize text-neutral-700">
          {result.session.status.replace('_', ' ')}
        </span>
        {localOnly && (
          <p className="mt-2 text-[12px] font-bold text-warning-600">
            Saved on this device · will sync automatically
          </p>
        )}
      </div>

      <div className="mx-auto max-w-3xl px-8">
        {result.by_subject.length > 0 && (
          <section className="mt-8">
            <h3 className="mb-3 text-base font-extrabold text-neutral-900">By Subject</h3>
            <div className="space-y-3.5">
              {result.by_subject.map((s) => (
                <div key={s.subject_name}>
                  <div className="mb-1.5 flex justify-between">
                    <span className="text-sm font-bold text-neutral-900">{s.subject_name}</span>
                    <span className="text-sm font-extrabold text-neutral-700">{s.percentage}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
                    <div
                      className={`h-2 rounded-full ${scoreBgClass(s.percentage)}`}
                      style={{ width: `${Math.min(100, Math.max(0, s.percentage))}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-neutral-500">
                    {s.correct}/{s.total}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {result.by_difficulty.length > 0 && (
          <section className="mt-8">
            <h3 className="mb-3 text-base font-extrabold text-neutral-900">By Difficulty</h3>
            <div className="grid grid-cols-3 gap-3">
              {result.by_difficulty.map((d) => (
                <div
                  key={d.difficulty}
                  className="rounded-xl bg-white p-4 text-center shadow-card"
                >
                  <p className="text-lg font-extrabold text-neutral-900">{d.percentage}%</p>
                  <p className="mt-1 text-xs font-semibold capitalize text-neutral-600">
                    {d.difficulty}
                  </p>
                  <p className="mt-0.5 text-[11px] text-neutral-400">
                    {d.correct}/{d.total}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {questions.length > 0 && (
          <section className="mt-8">
            <button
              onClick={() => setShowReview((v) => !v)}
              className="flex w-full items-center justify-between rounded-xl bg-white px-5 py-3.5 text-[15px] font-bold text-neutral-900 shadow-card"
            >
              {showReview ? 'Hide review' : `Review ${questions.length} questions`}
              <span className="text-neutral-500">{showReview ? '▴' : '▾'}</span>
            </button>

            {showReview &&
              questions.map((q, i) => {
                const correct = q.is_correct === true;
                const answered = q.user_answer != null;
                return (
                  <div
                    key={q.id}
                    className={`mt-3 rounded-2xl bg-white p-5 shadow-card ${
                      correct ? 'border-l-4 border-success-500' : 'border-l-4 border-error-500'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-extrabold text-neutral-500">
                        Q{i + 1}
                      </span>
                      <span
                        className={`text-[13px] font-extrabold ${
                          correct ? 'text-success-700' : 'text-error-700'
                        }`}
                      >
                        {correct ? 'Correct' : answered ? 'Wrong' : 'Skipped'}
                      </span>
                    </div>
                    {q.subject_name && (
                      <p className="mt-1 text-xs text-neutral-500">
                        {q.subject_name}
                        {q.topic_name ? ` · ${q.topic_name}` : ''} · {q.difficulty}
                      </p>
                    )}
                    <p className="mt-2.5 text-[15px] font-semibold leading-relaxed text-neutral-900">
                      {q.question_text}
                    </p>
                    <div className="mt-2 space-y-2">
                      {q.options.map((text, idx) => {
                        const letter = optionLetter(idx);
                        const isUser = q.user_answer === letter;
                        const isCorrect = q.correct_answer === letter;
                        return (
                          <div
                            key={letter}
                            className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2.5 ${
                              isCorrect
                                ? 'border-success-500 bg-success-50'
                                : isUser && !isCorrect
                                  ? 'border-error-500 bg-error-50'
                                  : 'border-neutral-200 bg-white'
                            }`}
                          >
                            <span
                              className={`w-6 text-[13px] font-extrabold ${
                                isCorrect
                                  ? 'text-success-700'
                                  : isUser && !isCorrect
                                    ? 'text-error-700'
                                    : 'text-neutral-600'
                              }`}
                            >
                              {letter}
                            </span>
                            <span className="flex-1 truncate text-sm text-neutral-800">{text}</span>
                            {isCorrect && (
                              <span className="text-sm font-extrabold text-success-600">✓</span>
                            )}
                            {isUser && !isCorrect && (
                              <span className="text-sm font-extrabold text-error-600">✗</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {q.explanation && (
                      <div className="mt-3 rounded-xl bg-background-100 p-3 text-[13px] leading-relaxed text-neutral-700">
                        {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })}
          </section>
        )}

        <div className="mt-8 space-y-3">
          <button
            onClick={() => navigate('/')}
            className="w-full rounded-2xl bg-primary-500 py-4 text-base font-extrabold text-neutral-900 transition-colors hover:bg-primary-400"
          >
            Back to Dashboard
          </button>
          <button
            onClick={() => navigate('/history')}
            className="w-full rounded-2xl border-[1.5px] border-neutral-200 bg-white py-4 text-base font-bold text-neutral-800 transition-colors hover:bg-neutral-50"
          >
            View History
          </button>
        </div>
      </div>
    </div>
  );
}
