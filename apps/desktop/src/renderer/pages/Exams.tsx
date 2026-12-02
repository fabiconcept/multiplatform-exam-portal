import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { cacheExams, getCatalog } from '../lib/offline';
import type { Exam } from '@exam-portal/types';

export default function Exams() {
  const navigate = useNavigate();
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cached, setCached] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    setCached(false);
    try {
      const res = await api.exams.list();
      setExams(res.exams.filter((e) => e.is_active));
      // Keep a local copy so this page keeps working offline.
      void cacheExams(res.exams);
    } catch (err) {
      const catalog = await getCatalog().catch(() => null);
      if (catalog && catalog.exams.length > 0) {
        setExams(catalog.exams.filter((e) => e.is_active));
        setCached(true);
      } else {
        setError(err instanceof Error ? err.message : 'Could not load exams');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-neutral-500">Loading exams…</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-8 py-8">
      <h2 className="text-2xl font-extrabold text-neutral-900">Exams</h2>
      <p className="mt-1 text-sm text-neutral-500">
        Pick an exam to configure and start a session.
      </p>

      {cached && (
        <div className="mt-4 rounded-xl border border-warning-100 bg-warning-50 px-4 py-3 text-[13px] font-semibold text-warning-700">
          You're offline — showing cached exams. Offline exam packs you saved earlier
          still work.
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

      {!error && exams.length === 0 && (
        <p className="mt-16 text-center text-neutral-500">No exams available yet</p>
      )}

      <div className="mt-6 space-y-4">
        {exams.map((exam) => (
          <button
            key={exam.id}
            onClick={() => navigate(`/exams/${exam.id}/setup`)}
            className="group w-full rounded-2xl bg-white p-6 text-left shadow-card transition-shadow hover:shadow-card-hover"
          >
            <span className="inline-block rounded-full bg-primary-100 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-primary-800">
              {exam.slug.split('-')[0].toUpperCase()}
            </span>
            <h3 className="mt-3 text-lg font-extrabold text-neutral-900">{exam.name}</h3>
            {exam.description && (
              <p className="mt-1.5 line-clamp-2 text-sm text-neutral-600">{exam.description}</p>
            )}
            <div className="mt-3 flex flex-wrap gap-5 text-[13px] font-medium text-neutral-700">
              <span>📝 {exam.total_questions} questions</span>
              <span>⏱ {exam.time_limit_minutes} min</span>
              {exam.subject_count ? <span>📖 {exam.subject_count} subjects</span> : null}
            </div>
            <span className="mt-4 inline-block text-sm font-bold text-accent-600 opacity-0 transition-opacity group-hover:opacity-100">
              Configure & start →
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
