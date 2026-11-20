import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { formatDateTs } from '../lib/utils';
import type { Exam, ExamSession } from '@exam-portal/types';

function statusClasses(status: string): string {
  switch (status) {
    case 'completed':
      return 'bg-success-50 text-success-700';
    case 'in_progress':
      return 'bg-warning-50 text-warning-600';
    default:
      return 'bg-neutral-100 text-neutral-600';
  }
}

export default function History() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load history');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const examName = useCallback(
    (slug: string) => exams.find((e) => e.slug === slug || e.id === slug)?.name || slug,
    [exams]
  );

  function openSession(item: ExamSession) {
    if (item.status === 'in_progress') {
      navigate(`/practice/${item.id}`);
    } else {
      navigate(`/results/${item.id}`);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-neutral-500">Loading history…</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-8 py-8">
      <h2 className="text-2xl font-extrabold text-neutral-900">History</h2>
      <p className="mt-1 text-sm text-neutral-500">
        Resume in-progress exams or review past results.
      </p>

      {error && (
        <div className="mt-6 rounded-xl bg-error-50 px-5 py-4 text-sm font-medium text-error-700">
          <p>{error}</p>
          <button onClick={() => void load()} className="mt-2 font-bold text-error-600 underline">
            Retry
          </button>
        </div>
      )}

      {!error && sessions.length === 0 && (
        <div className="mt-20 text-center">
          <p className="text-lg font-extrabold text-neutral-900">No sessions yet</p>
          <p className="mt-2 text-sm text-neutral-500">Start an exam and it will show up here.</p>
          <button
            onClick={() => navigate('/exams')}
            className="mt-6 rounded-xl bg-primary-500 px-6 py-3.5 text-sm font-extrabold text-neutral-900 transition-colors hover:bg-primary-400"
          >
            Browse Exams
          </button>
        </div>
      )}

      <div className="mt-6 space-y-3">
        {sessions.map((item) => {
          const pct =
            item.score != null && item.total_answered ? Math.round(item.score) : null;
          const canOpen =
            item.status === 'completed' ||
            item.status === 'expired' ||
            item.status === 'in_progress';
          return (
            <button
              key={item.id}
              onClick={() => canOpen && openSession(item)}
              disabled={!canOpen}
              className="w-full rounded-2xl bg-white p-5 text-left shadow-card transition-shadow hover:shadow-card-hover disabled:cursor-default disabled:opacity-70"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="truncate text-base font-extrabold text-neutral-900">
                  {examName(item.exam_type)}
                </p>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold capitalize ${statusClasses(
                    item.status
                  )}`}
                >
                  {item.status.replace('_', ' ')}
                </span>
              </div>

              <p className="mt-1.5 text-xs text-neutral-500">{formatDateTs(item.started_at)}</p>

              <div className="mt-2.5 flex flex-wrap gap-4 text-[13px] font-medium text-neutral-700">
                <span>📝 {item.question_count} questions</span>
                <span>⏱ {item.duration_minutes} min</span>
                {item.mode ? <span>🎯 {item.mode}</span> : null}
              </div>

              {item.status === 'completed' && pct !== null && (
                <div className="mt-3 flex items-center gap-3 border-t border-neutral-100 pt-3">
                  <span
                    className={`text-2xl font-black ${
                      pct >= 50 ? 'text-success-600' : 'text-error-600'
                    }`}
                  >
                    {pct}%
                  </span>
                  <span className="flex-1 text-[13px] text-neutral-600">
                    {item.total_correct ?? 0}/{item.total_answered ?? 0} correct
                  </span>
                  <span className="text-sm font-bold text-accent-600">View ›</span>
                </div>
              )}

              {item.status === 'in_progress' && (
                <div className="mt-3 border-t border-neutral-100 pt-3">
                  <span className="text-[13px] font-semibold text-warning-600">
                    Continue from where you left off — answers saved
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
