'use client';

import { sessionApi, SessionResult, ExamSession, examApi, Exam } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, useEffect, Suspense, useMemo } from 'react';
import toast from 'react-hot-toast';
import { optionLetter } from '@/lib/utils';

function ResultsContent() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session');
  const token = useAuthStore((s) => s.token);

  const [results, setResults] = useState<SessionResult | null>(null);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [examFilter, setExamFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [reviewFilter, setReviewFilter] = useState<'all' | 'incorrect' | 'correct'>('all');

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    if (sessionId) {
      sessionApi.getResults(token, sessionId)
        .then(data => setResults(data))
        .catch(err => {
          setError(err instanceof Error ? err.message : 'Failed to load results');
          toast.error('Could not load results');
        })
        .finally(() => setLoading(false));
    } else {
      sessionApi.listSessions(token)
        .then(res => setSessions((res.sessions || []).filter(s => s.status === 'completed' || s.status === 'expired')))
        .catch(() => {})
        .finally(() => setLoading(false));
      examApi.listExams(token)
        .then(res => setExams(res.exams || []))
        .catch(() => {});
    }
  }, [sessionId, token]);

  const formatDate = (d: number | string) => {
    const date = typeof d === 'number' ? new Date(d * 1000) : new Date(d);
    return date.toLocaleDateString('en-NG', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const uniqueExamTypes = useMemo(() => {
    const types = new Set(sessions.map(s => s.exam_type));
    return Array.from(types);
  }, [sessions]);

  const uniqueClasses = useMemo(() => {
    const classes = new Set<string>();
    sessions.forEach(s => {
      if (s.filter_values) {
        try {
          const fv = JSON.parse(typeof s.filter_values === 'string' ? s.filter_values : '{}');
          if (fv.year_of_study) classes.add(fv.year_of_study);
        } catch {}
      }
    });
    return Array.from(classes).sort();
  }, [sessions]);

  // ─── Results List View ──────────────────────────────────────────────
  if (!sessionId) {
    const filteredSessions = sessions.filter(s => {
      if (examFilter !== 'all' && s.exam_type !== examFilter) return false;
      if (classFilter !== 'all') {
        if (!s.filter_values) return false;
        try {
          const fv = JSON.parse(typeof s.filter_values === 'string' ? s.filter_values : '{}');
          if (fv.year_of_study !== classFilter) return false;
        } catch {
          return false;
        }
      }
      return true;
    });

    const getExamName = (slug: string) => {
      const exam = exams.find(e => e.slug === slug || e.id === slug);
      return exam?.name || slug;
    };

    return (
      <div className="p-4 lg:p-8 pt-14 lg:pt-8">
        <div className="mx-auto">
          <div className="mb-8">
            <h1 className="text-2xl lg:text-3xl font-bold text-neutral-900 mb-2">Results</h1>
            <p className="text-neutral-600">Your exam and practice session results</p>
          </div>

          {/* Filters */}
          {(uniqueExamTypes.length > 1 || uniqueClasses.length > 0) && (
            <div className="flex flex-wrap gap-3 mb-6">
              {uniqueExamTypes.length > 1 && (
                <select
                  value={examFilter}
                  onChange={(e) => setExamFilter(e.target.value)}
                  className="px-4 py-2 bg-white border border-neutral-200 rounded-full text-sm font-medium text-neutral-700 focus:outline-none focus:ring-2 focus:ring-neutral-900"
                >
                  <option value="all">All Exams</option>
                  {uniqueExamTypes.map(t => (
                    <option key={t} value={t}>{getExamName(t)}</option>
                  ))}
                </select>
              )}
              {uniqueClasses.length > 0 && (
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="px-4 py-2 bg-white border border-neutral-200 rounded-full text-sm font-medium text-neutral-700 focus:outline-none focus:ring-2 focus:ring-neutral-900"
                >
                  <option value="all">All Classes</option>
                  {uniqueClasses.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              )}
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => (
                <div key={i} className="h-24 bg-neutral-100 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="text-center py-20">
              <div className="w-16 h-16 bg-neutral-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-neutral-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
              </div>
              <h2 className="text-xl font-semibold text-neutral-900 mb-2">No Results Yet</h2>
              <p className="text-neutral-500 mb-8">Complete a practice session to see your results here.</p>
              <Link
                href="/dashboard/practice"
                className="px-6 py-3 bg-neutral-900 text-white rounded-full font-medium hover:bg-neutral-800 transition-all inline-block"
              >
                Start Practice
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSessions.map(s => {
                const score = Math.round(s.score ?? 0);
                let className = '';
                if (s.filter_values) {
                  try {
                    const fv = JSON.parse(typeof s.filter_values === 'string' ? s.filter_values : '{}');
                    className = fv.year_of_study || '';
                  } catch {}
                }
                const isExpired = s.status === 'expired';
                return (
                  <Link
                    key={s.id}
                    href={`/dashboard/results?session=${s.id}`}
                    className="block bg-white rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-4 min-w-0">
                        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-bold shrink-0 ${
                          score >= 70 ? 'bg-green-100 text-green-700'
                            : score >= 50 ? 'bg-yellow-100 text-yellow-700'
                              : 'bg-red-100 text-red-700'
                        }`}>
                          {score}%
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span className="font-semibold text-neutral-900 break-words">{getExamName(s.exam_type)}</span>
                            {className && (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700">
                                {className}
                              </span>
                            )}
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                              isExpired ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
                            }`}>
                              {isExpired ? 'Timed Out' : 'Completed'}
                            </span>
                          </div>
                          <p className="text-sm text-neutral-500 break-words">{s.mode} mode &middot; {s.question_count} questions &middot; {s.duration_minutes} min</p>
                          <p className="text-xs text-neutral-400 mt-0.5">{formatDate(s.started_at)}</p>
                        </div>
                      </div>
                      <svg className="w-5 h-5 text-neutral-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ─── Loading State ──────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="p-8 pt-14 lg:pt-8">
        <div className="mx-auto space-y-8">
          <div className="h-10 w-48 bg-neutral-200 rounded-lg animate-pulse mb-2" />
          <div className="h-5 w-72 bg-neutral-100 rounded animate-pulse" />
          <div className="bg-gradient-to-br from-neutral-900 to-neutral-800 rounded-3xl p-8">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 items-center">
              <div className="flex justify-center">
                <div className="w-32 h-32 rounded-full border-8 border-white/10 animate-pulse" />
              </div>
              <div className="space-y-4">
                <div className="h-8 w-32 bg-white/10 rounded-lg animate-pulse" />
                <div className="h-4 w-24 bg-white/10 rounded animate-pulse" />
                <div className="h-8 w-40 bg-white/10 rounded-lg animate-pulse" />
              </div>
              <div className="space-y-4">
                <div className="h-16 bg-white/10 rounded-xl animate-pulse" />
                <div className="h-16 bg-white/10 rounded-xl animate-pulse" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ─── Error State ────────────────────────────────────────────────────
  if (error || !results) {
    return (
      <div className="p-8 pt-14 lg:pt-8">
        <div className="mx-auto text-center py-20">
          <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-error-50 flex items-center justify-center">
            <svg className="w-8 h-8 text-error-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 mb-4">Session Not Found</h1>
          <p className="text-neutral-600 mb-8">{error || 'The session you are looking for does not exist or has expired.'}</p>
          <div className="flex items-center justify-center gap-4">
            <Link href="/dashboard/results" className="px-6 py-3 border-2 border-neutral-200 rounded-full font-medium text-neutral-700 hover:bg-neutral-50 transition-all">
              View All Results
            </Link>
            <Link href="/dashboard/practice" className="px-6 py-3 bg-neutral-900 text-white rounded-full font-medium hover:bg-neutral-800 transition-all">
              Start Practice
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ─── Detailed Result View ───────────────────────────────────────────
  const percentage = Math.round(results.session.score ?? results.score);
  const totalCorrect = results.total_correct;
  const totalAnswered = results.total_answered;
  const timeSpent = results.session.time_spent_seconds ?? 0;
  const minutes = Math.floor(timeSpent / 60);
  const seconds = timeSpent % 60;
  const isExpired = results.session.status === 'expired';

  const scoreColor =
    percentage >= 70 ? 'text-success-500'
      : percentage >= 50 ? 'text-warning-500'
        : 'text-error-500';

  const scoreRingColor =
    percentage >= 70 ? '#22c55e'
      : percentage >= 50 ? '#eab308'
        : '#ef4444';

  const circumference = 2 * Math.PI * 45;
  const strokeDashoffset = circumference - (percentage / 100) * circumference;

  const reviewQuestions = results.questions ?? [];
  const incorrectCount = reviewQuestions.filter((q) => q.is_correct !== true).length;
  const correctCount = reviewQuestions.length - incorrectCount;
  const reviewFilters = [
    { key: 'all' as const, label: 'All', count: reviewQuestions.length },
    { key: 'incorrect' as const, label: 'Incorrect', count: incorrectCount },
    { key: 'correct' as const, label: 'Correct', count: correctCount },
  ];
  const visibleQuestions = reviewQuestions
    .filter((q) =>
      reviewFilter === 'all'
        ? true
        : reviewFilter === 'correct'
          ? q.is_correct === true
          : q.is_correct !== true
    )
    .sort((a, b) => (a.is_correct === true ? 1 : 0) - (b.is_correct === true ? 1 : 0));

  return (
    <div className="p-4 lg:p-8 pt-14 lg:pt-8">
      <div className="mx-auto space-y-8">
        {/* Header */}
        <div className="flex items-center gap-3 mb-2">
          <Link href="/dashboard/results" className="p-2 hover:bg-neutral-100 rounded-lg transition-colors">
            <svg className="w-5 h-5 text-neutral-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </Link>
          <div className="min-w-0">
            <h1 className="text-2xl lg:text-3xl font-bold text-neutral-900 break-words">Exam Results</h1>
            <p className="text-neutral-600 break-words">
              {results.session.exam_type} &middot; {results.session.question_count} questions &middot;{' '}
              {results.session.duration_minutes} min
            </p>
          </div>
        </div>

        {/* Timed Out Banner */}
        {isExpired && (
          <div className="bg-red-50 border-2 border-red-200 rounded-2xl p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center shrink-0">
              <svg className="w-5 h-5 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <p className="font-semibold text-red-800">Session Timed Out</p>
              <p className="text-sm text-red-600">This exam was auto-submitted when the timer expired. Unanswered questions were marked incorrect.</p>
            </div>
          </div>
        )}

        {/* Score Card */}
        <div className="bg-gradient-to-br from-neutral-900 to-neutral-800 rounded-3xl p-6 lg:p-8 text-white">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 lg:gap-8 items-center">
            {/* Score Ring */}
            <div className="flex justify-center">
              <div className="relative w-32 h-32 lg:w-36 lg:h-36">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="45" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="8" />
                  <circle cx="50" cy="50" r="45" fill="none" stroke={scoreRingColor} strokeWidth="8"
                    strokeDasharray={circumference} strokeDashoffset={strokeDashoffset}
                    strokeLinecap="round" className="transition-all duration-1000 ease-out" />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className={`text-4xl lg:text-5xl font-bold ${scoreColor}`}>{percentage}%</span>
                </div>
              </div>
            </div>

            {/* Stats */}
            <div className="space-y-4">
              <div>
                <p className="text-white/60 text-sm">Correct / Answered</p>
                <p className="text-2xl lg:text-3xl font-bold">
                  {totalCorrect} <span className="text-white/40">/</span> {totalAnswered}
                </p>
              </div>
              <div>
                <p className="text-white/60 text-sm">Time Taken</p>
                <p className="text-xl lg:text-2xl font-bold">{minutes}m {seconds}s</p>
              </div>
            </div>

            {/* Correct / Incorrect bars */}
            <div className="space-y-3">
              <div className="bg-white/10 rounded-xl p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm text-white/70">Correct</span>
                  <span className="font-semibold text-success-400">{totalCorrect}</span>
                </div>
                <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                  <div className="h-full bg-success-400 rounded-full transition-all duration-700" style={{ width: `${percentage}%` }} />
                </div>
              </div>
              <div className="bg-white/10 rounded-xl p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm text-white/70">Incorrect</span>
                  <span className="font-semibold text-error-400">{totalAnswered - totalCorrect}</span>
                </div>
                <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                  <div className="h-full bg-error-400 rounded-full transition-all duration-700" style={{ width: `${100 - percentage}%` }} />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8">
          {/* Subject Breakdown */}
          <div className="lg:col-span-2">
            <h2 className="text-xl font-bold text-neutral-900 mb-4">Subject Breakdown</h2>
            <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px]">
                  <thead>
                    <tr className="border-b border-neutral-100">
                      <th className="text-left py-4 px-4 sm:px-6 text-sm font-medium text-neutral-500 whitespace-nowrap">Subject</th>
                      <th className="text-left py-4 px-4 sm:px-6 text-sm font-medium text-neutral-500 whitespace-nowrap">Score</th>
                      <th className="text-left py-4 px-4 sm:px-6 text-sm font-medium text-neutral-500 whitespace-nowrap">Performance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.by_subject.map((sub) => (
                      <tr key={sub.subject_name} className="border-b border-neutral-50 last:border-0">
                        <td className="py-4 px-4 sm:px-6 font-medium text-neutral-900 min-w-[120px]">{sub.subject_name}</td>
                        <td className="py-4 px-4 sm:px-6 text-neutral-700 whitespace-nowrap">{sub.correct}/{sub.total}</td>
                        <td className="py-4 px-4 sm:px-6">
                          <div className="flex items-center gap-3 min-w-[160px]">
                            <div className="flex-1 h-2 bg-neutral-100 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full ${
                                sub.percentage >= 80 ? 'bg-success-500'
                                  : sub.percentage >= 60 ? 'bg-warning-500'
                                    : 'bg-error-500'
                              }`} style={{ width: `${sub.percentage}%` }} />
                            </div>
                            <span className={`font-semibold whitespace-nowrap ${
                              sub.percentage >= 80 ? 'text-success-600'
                                : sub.percentage >= 60 ? 'text-warning-600'
                                  : 'text-error-600'
                            }`}>{Math.round(sub.percentage)}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Difficulty Breakdown */}
          <div>
            <h2 className="text-xl font-bold text-neutral-900 mb-4">Difficulty Breakdown</h2>
            <div className="space-y-4">
              {results.by_difficulty.map((diff) => {
                const icon = diff.difficulty === 'easy' ? '🟢' : diff.difficulty === 'medium' ? '🟡' : '🔴';
                const borderColor = diff.difficulty === 'easy' ? 'border-success-200' : diff.difficulty === 'medium' ? 'border-warning-200' : 'border-error-200';
                const bgColor = diff.difficulty === 'easy' ? 'bg-success-50' : diff.difficulty === 'medium' ? 'bg-warning-50' : 'bg-error-50';
                const textColor = diff.difficulty === 'easy' ? 'text-success-700' : diff.difficulty === 'medium' ? 'text-warning-700' : 'text-error-700';

                return (
                  <div key={diff.difficulty} className={`${bgColor} border ${borderColor} rounded-2xl p-5`}>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-lg">{icon}</span>
                        <span className="font-semibold capitalize text-neutral-900">{diff.difficulty}</span>
                      </div>
                      <span className={`text-2xl font-bold ${textColor}`}>{Math.round(diff.percentage)}%</span>
                    </div>
                    <p className="text-sm text-neutral-600 mb-3">{diff.correct} of {diff.total} correct</p>
                    <div className="h-2 bg-white/60 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${
                        diff.difficulty === 'easy' ? 'bg-success-500'
                          : diff.difficulty === 'medium' ? 'bg-warning-500'
                            : 'bg-error-500'
                      }`} style={{ width: `${diff.percentage}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Question Review */}
        {reviewQuestions.length > 0 && (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-4">
              <div className="min-w-0">
                <h2 className="text-xl font-bold text-neutral-900">Question Review</h2>
                <p className="text-sm text-neutral-500 mt-1">
                  {incorrectCount > 0
                    ? `You missed ${incorrectCount} question${incorrectCount === 1 ? '' : 's'} — the correct answer is highlighted for each one.`
                    : 'You answered every question correctly.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                {reviewFilters.map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setReviewFilter(f.key)}
                    className={`px-4 py-2 rounded-full text-sm font-medium border-2 transition-all ${
                      reviewFilter === f.key
                        ? 'border-neutral-900 bg-neutral-900 text-white'
                        : 'border-neutral-200 text-neutral-600 hover:border-neutral-300'
                    }`}
                  >
                    {f.label} <span className={reviewFilter === f.key ? 'text-white/60' : 'text-neutral-400'}>{f.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {visibleQuestions.length === 0 ? (
                <div className="bg-white rounded-2xl shadow-sm p-8 text-center text-neutral-500">
                  {reviewFilter === 'correct' ? 'No correct answers to show.' : 'No questions to show here.'}
                </div>
              ) : (
                visibleQuestions.map((q) => {
                  const answered = Boolean(q.user_answer);
                  const isCorrect = q.is_correct === true;
                  const borderColor = isCorrect ? 'border-success-200' : answered ? 'border-error-200' : 'border-warning-200';
                  const badgeClass = isCorrect
                    ? 'bg-success-100 text-success-700'
                    : answered
                      ? 'bg-error-100 text-error-700'
                      : 'bg-warning-100 text-warning-700';
                  const badgeLabel = isCorrect ? 'Correct' : answered ? 'Incorrect' : 'Not answered';
                  const options = (q.options || [])
                    .map((text, idx) => ({ key: optionLetter(idx), text }))
                    .filter((o) => Boolean(o.text));

                  return (
                    <div key={q.id} className={`bg-white rounded-2xl shadow-sm border-2 ${borderColor} p-4 lg:p-6`}>
                      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
                          <span className="px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-600 font-medium truncate max-w-[160px]">
                            {q.subject_name || 'General'}
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-500 font-medium capitalize">
                            {q.difficulty}
                          </span>
                        </div>
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 ${badgeClass}`}>
                          {badgeLabel}
                        </span>
                      </div>

                      <p className="text-neutral-900 font-medium mb-4 break-words whitespace-pre-wrap">{q.question_text}</p>

                      <div className="space-y-2 mb-4">
                        {options.map((o) => {
                          const isAnswer = q.correct_answer?.toUpperCase() === o.key.toUpperCase();
                          const isPicked = (q.user_answer || '').toUpperCase() === o.key.toUpperCase();
                          return (
                            <div
                              key={o.key}
                              className={`flex items-start gap-3 rounded-xl border px-3 py-2.5 text-sm ${
                                isAnswer
                                  ? 'border-success-300 bg-success-50'
                                  : isPicked
                                    ? 'border-error-300 bg-error-50'
                                    : 'border-neutral-200 bg-white'
                              }`}
                            >
                              <span className={`font-semibold shrink-0 ${isAnswer ? 'text-success-700' : isPicked ? 'text-error-700' : 'text-neutral-500'}`}>
                                {o.key.toUpperCase()}.
                              </span>
                              <span className={`min-w-0 break-words ${isAnswer ? 'text-success-800' : isPicked ? 'text-error-800' : 'text-neutral-600'}`}>
                                {o.text}
                              </span>
                              {(isAnswer || isPicked) && (
                                <span className={`ml-auto shrink-0 text-[11px] font-semibold uppercase tracking-wide ${
                                  isAnswer ? 'text-success-600' : 'text-error-600'
                                }`}>
                                  {isAnswer ? 'Correct' : 'Your answer'}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {!answered && (
                        <p className="text-sm text-warning-700 bg-warning-50 border border-warning-200 rounded-xl px-3 py-2 mb-3">
                          You did not answer this question. The correct answer is{' '}
                          <span className="font-semibold">{q.correct_answer.toUpperCase()}</span>.
                        </p>
                      )}

                      {q.explanation && (
                        <div className="rounded-xl bg-neutral-50 border border-neutral-100 px-3 py-2.5 text-sm text-neutral-600 break-words">
                          <span className="font-semibold text-neutral-800">Explanation: </span>
                          {q.explanation}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4">
          <Link href="/dashboard/results" className="w-full sm:w-auto px-6 py-3 border-2 border-neutral-200 rounded-full font-medium text-neutral-700 hover:bg-neutral-50 transition-all text-center">
            All Results
          </Link>
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              onClick={() => {
                const text = `Examinery Results\n${results.session.exam_type} — ${results.session.question_count} questions\nScore: ${Math.round(percentage)}% (${totalCorrect}/${totalAnswered} correct)\nTime: ${minutes}m ${seconds}s`;
                if (navigator.share) {
                  navigator.share({ title: 'Exam Results', text });
                } else {
                  navigator.clipboard.writeText(text);
                  toast.success('Results copied to clipboard!');
                }
              }}
              className="flex-1 sm:flex-none px-4 py-3 border-2 border-neutral-200 rounded-full font-medium text-neutral-700 hover:bg-neutral-50 transition-all inline-flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
              </svg>
              Share
            </button>
            <Link href="/dashboard/practice" className="flex-1 sm:flex-none px-6 py-3 bg-neutral-900 text-white rounded-full font-medium hover:bg-neutral-800 transition-all text-center">
              Practice Again
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ResultsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 pt-14 lg:pt-8">
          <div className="mx-auto space-y-8">
            <div className="h-10 w-48 bg-neutral-200 rounded-lg animate-pulse" />
            <div className="h-5 w-72 bg-neutral-100 rounded animate-pulse" />
            <div className="bg-gradient-to-br from-neutral-900 to-neutral-800 rounded-3xl p-8">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 items-center">
                <div className="flex justify-center">
                  <div className="w-36 h-36 rounded-full border-8 border-white/10 animate-pulse" />
                </div>
                <div className="space-y-4">
                  <div className="h-8 w-32 bg-white/10 rounded-lg animate-pulse" />
                  <div className="h-4 w-24 bg-white/10 rounded animate-pulse" />
                  <div className="h-8 w-40 bg-white/10 rounded-lg animate-pulse" />
                </div>
                <div className="space-y-3">
                  <div className="h-16 bg-white/10 rounded-xl animate-pulse" />
                  <div className="h-16 bg-white/10 rounded-xl animate-pulse" />
                </div>
              </div>
            </div>
          </div>
        </div>
      }
    >
      <ResultsContent />
    </Suspense>
  );
}
