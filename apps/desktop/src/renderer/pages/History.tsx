import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { formatDateTs } from '../lib/utils';
import { listRecords, recordToSession } from '../lib/offline';
import type { Exam, ExamSession, OfflineRecord } from '@exam-portal/types';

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

type HistoryItem = {
  session: ExamSession;
  /** True when the row comes from the on-device store (not yet on the server). */
  local: boolean;
  record?: OfflineRecord;
};

export default function History() {
  const navigate = useNavigate();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    setOffline(false);
    let serverSessions: ExamSession[] | null = null;
    try {
      const list = await api.sessions.list();
      serverSessions = list.sessions;
    } catch {
      // offline or server unreachable — fall back to local records
      setOffline(true);
    }

    try {
      const records = await listRecords();
      const serverIds = new Set(serverSessions?.map((s) => s.id) ?? []);
      const localItems: HistoryItem[] = records
        .filter((r) => !serverIds.has(r.id))
        .map((r) => ({ session: recordToSession(r), local: true, record: r }));
      const serverItems: HistoryItem[] = (serverSessions ?? []).map((s) => ({
        session: s,
        local: false,
      }));
      const merged = [...serverItems, ...localItems].sort(
        (a, b) => b.session.started_at - a.session.started_at
      );
      setItems(merged);

      if (serverSessions === null && records.length === 0) {
        setError('Could not load history. Check your connection and retry.');
      }
    } catch {
      if (serverSessions === null) {
        setError('Could not load history. Check your connection and retry.');
      } else {
        setItems(serverSessions.map((s) => ({ session: s, local: false })));
      }
    } finally {
      const examsRes = await api.exams
        .list()
        .then((r) => r.exams)
        .catch(() => [] as Exam[]);
      setExams(examsRes);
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

  function openSession(item: HistoryItem) {
    if (item.session.status === 'in_progress') {
      navigate(`/practice/${item.session.id}`);
    } else {
      navigate(`/results/${item.session.id}`);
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

      {offline && items.length > 0 && (
        <div className="mt-4 rounded-xl border border-warning-100 bg-warning-50 px-4 py-3 text-[13px] font-semibold text-warning-700">
          You're offline — showing exams saved on this device. They'll appear in your
          server history once synced.
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-xl bg-error-50 px-5 py-4 text-sm font-medium text-error-700">
          <p>{error}</p>
          <button onClick={() => void load()} className="mt-2 font-bold text-error-600 underline">
            Retry
          </button>
        </div>
      )}

      {!error && items.length === 0 && (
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
        {items.map((item) => {
          const { session, local } = item;
          const pct =
            session.score != null && session.total_answered ? Math.round(session.score) : null;
          const canOpen =
            session.status === 'completed' ||
            session.status === 'expired' ||
            session.status === 'in_progress';
          const pendingSync = local && session.status === 'completed';
          return (
            <button
              key={session.id}
              onClick={() => canOpen && openSession(item)}
              disabled={!canOpen}
              className="w-full rounded-2xl bg-white p-5 text-left shadow-card transition-shadow hover:shadow-card-hover disabled:cursor-default disabled:opacity-70"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="truncate text-base font-extrabold text-neutral-900">
                  {examName(session.exam_type)}
                </p>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold capitalize ${
                    pendingSync
                      ? 'bg-warning-50 text-warning-600'
                      : local
                        ? 'bg-background-100 text-neutral-600'
                        : statusClasses(session.status)
                  }`}
                >
                  {pendingSync ? 'Pending sync' : local ? 'Local draft' : session.status.replace('_', ' ')}
                </span>
              </div>

              <p className="mt-1.5 text-xs text-neutral-500">{formatDateTs(session.started_at)}</p>

              <div className="mt-2.5 flex flex-wrap gap-4 text-[13px] font-medium text-neutral-700">
                <span>📝 {session.question_count} questions</span>
                <span>⏱ {session.duration_minutes} min</span>
                {session.mode ? <span>🎯 {session.mode}</span> : null}
              </div>

              {session.status === 'completed' && pct !== null && (
                <div className="mt-3 flex items-center gap-3 border-t border-neutral-100 pt-3">
                  <span
                    className={`text-2xl font-black ${
                      pct >= 50 ? 'text-success-600' : 'text-error-600'
                    }`}
                  >
                    {pct}%
                  </span>
                  <span className="flex-1 text-[13px] text-neutral-600">
                    {session.total_correct ?? 0}/{session.total_answered ?? 0} correct
                  </span>
                  <span className="text-sm font-bold text-accent-600">View ›</span>
                </div>
              )}

              {session.status === 'completed' && pct === null && pendingSync && (
                <div className="mt-3 border-t border-neutral-100 pt-3">
                  <span className="text-[13px] font-semibold text-warning-600">
                    Saved on this device — waiting to sync
                  </span>
                </div>
              )}

              {session.status === 'in_progress' && (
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
