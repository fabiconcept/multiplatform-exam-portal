import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { api } from '../lib/api';
import type { ExamListResponse, UsageStatus, UserStats } from '@exam-portal/types';

export default function Dashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState<UserStats | null>(null);
  const [usage, setUsage] = useState<UsageStatus | null>(null);
  const [exams, setExams] = useState<ExamListResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [s, u, e] = await Promise.all([
        api.sessions.stats(),
        api.auth.usageStatus(),
        api.exams.list(),
      ]);
      setStats(s);
      setUsage(u);
      setExams(e);
    } catch {
      // keep whatever we had; dashboard still usable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const avgScore =
    stats && stats.total_answered > 0
      ? Math.round((stats.total_correct / stats.total_answered) * 100)
      : null;

  return (
    <div className="pb-10">
      <div className="rounded-b-3xl bg-primary-500 px-8 pb-8 pt-8">
        <p className="text-sm text-neutral-800 opacity-85">Welcome back,</p>
        <h2 className="mt-0.5 text-3xl font-black text-neutral-900">
          {user?.name || 'Student'}
        </h2>
        {usage && !usage.is_activated && (
          <span className="mt-4 inline-block rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 shadow-sm">
            {usage.remaining > 0
              ? `${usage.remaining} free question${usage.remaining === 1 ? '' : 's'} left`
              : 'Free limit reached — activate to continue'}
          </span>
        )}
        {usage?.is_activated && (
          <span className="mt-4 inline-block rounded-full bg-success-50 px-3 py-1.5 text-xs font-semibold text-success-700 shadow-sm">
            Activated account
          </span>
        )}
      </div>

      <div className="-mt-5 grid grid-cols-3 gap-4 px-8">
        <div className="rounded-2xl bg-white py-5 text-center shadow-card">
          <p className="text-3xl font-black text-neutral-900">{exams?.total ?? '—'}</p>
          <p className="mt-1 text-xs font-medium text-neutral-500">Exams</p>
        </div>
        <div className="rounded-2xl bg-white py-5 text-center shadow-card">
          <p className="text-3xl font-black text-neutral-900">{stats?.total_sessions ?? 0}</p>
          <p className="mt-1 text-xs font-medium text-neutral-500">Sessions</p>
        </div>
        <div className="rounded-2xl bg-white py-5 text-center shadow-card">
          <p className="text-3xl font-black text-neutral-900">
            {avgScore !== null ? `${avgScore}%` : '—'}
          </p>
          <p className="mt-1 text-xs font-medium text-neutral-500">Avg Score</p>
        </div>
      </div>

      {loading && !exams ? (
        <div className="mt-12 flex justify-center">
          <p className="text-sm text-neutral-500">Loading…</p>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-4 px-8">
          <Link
            to="/exams"
            className="group flex items-center gap-4 rounded-2xl bg-white p-5 shadow-card transition-shadow hover:shadow-card-hover"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-100 text-xl">
              📚
            </div>
            <div className="flex-1">
              <p className="text-base font-bold text-neutral-900">Browse Exams</p>
              <p className="mt-0.5 text-xs text-neutral-500">
                JAMB, WAEC, NECO, Post-UTME, NCEE
              </p>
            </div>
            <span className="text-2xl font-light text-neutral-300 transition-colors group-hover:text-neutral-500">
              ›
            </span>
          </Link>

          <Link
            to="/history"
            className="group flex items-center gap-4 rounded-2xl bg-white p-5 shadow-card transition-shadow hover:shadow-card-hover"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-background-100 text-xl">
              🕒
            </div>
            <div className="flex-1">
              <p className="text-base font-bold text-neutral-900">History</p>
              <p className="mt-0.5 text-xs text-neutral-500">
                {stats?.total_sessions
                  ? `${stats.total_sessions} session${stats.total_sessions === 1 ? '' : 's'} started`
                  : 'No sessions yet'}
              </p>
            </div>
            <span className="text-2xl font-light text-neutral-300 transition-colors group-hover:text-neutral-500">
              ›
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}
