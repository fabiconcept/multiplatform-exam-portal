const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8080/api';

interface ApiOptions {
  method?: string;
  body?: unknown;
  token?: string;
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export async function api<T = unknown>(endpoint: string, options: ApiOptions = {}): Promise<T> {
  const { method = 'GET', body, token } = options;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json();

  if (!res.ok) {
    if (res.status === 401) {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('exam-scholars-auth');
        document.cookie = 'token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
        window.location.href = '/login';
      }
      throw new ApiError(401, data.error || 'Session expired. Please log in again.', data);
    }
    if (res.status === 429) {
      const retryAfter = parseInt(res.headers.get('Retry-After') || '5', 10);
      throw new ApiError(429, `Too many requests. Please wait ${retryAfter} seconds before trying again.`, { retry_after: retryAfter });
    }
    if (res.status === 403) {
      const message = data.message || data.error || 'Your account has been deactivated. Please contact support.';
      throw new ApiError(403, message, data);
    }
    throw new ApiError(res.status, data.error || 'Something went wrong', data);
  }

  return data as T;
}

export const authApi = {
  register: (body: { name: string; email: string; password: string; phone?: string; school?: string; target_exam?: string }) =>
    api<{ token: string; user: User }>('/auth/register', { method: 'POST', body }),

  login: (body: { email: string; password: string; device_info?: string }) =>
    api<{ token: string; user: User }>('/auth/login', { method: 'POST', body }),

  me: (token: string) =>
    api<User>('/auth/me', { token }),

  forgotPassword: (email: string) =>
    api<{ message: string; token?: string }>('/auth/forgot-password', { method: 'POST', body: { email } }),

  resetPassword: (token: string, password: string) =>
    api<{ message: string }>('/auth/reset-password', { method: 'POST', body: { token, password } }),

  sendVerification: (email: string) =>
    api<{ message: string }>('/auth/send-verification', { method: 'POST', body: { email } }),

  verifyEmail: (token: string) =>
    api<{ message: string }>('/auth/verify-email', { method: 'POST', body: { token } }),

  checkVerificationStatus: (token: string) =>
    api<{ verified: boolean }>('/auth/verification-status', { token }),

  trackUsage: (token: string, questionKey: string, examType: string) =>
    api<{ allowed: boolean; is_activated: boolean; total_used?: number; limit?: number; remaining?: number; error?: string }>('/auth/track-usage', { method: 'POST', body: { question_key: questionKey, exam_type: examType }, token }),

  usageStatus: (token: string) =>
    api<{ total_used: number; limit: number; remaining: number; is_activated: boolean }>('/auth/usage-status', { token }),

  updateProfile: (token: string, body: { name?: string; phone?: string; school?: string; target_exam?: string; target_score?: string }) =>
    api<User>('/auth/profile', { method: 'PUT', body, token }),

  updatePassword: (token: string, body: { current_password: string; new_password: string }) =>
    api<{ message: string }>('/auth/password', { method: 'PUT', body, token }),

  getSettings: (token: string) =>
    api<UserSettings>('/auth/settings', { token }),

  updateSettings: (token: string, body: Partial<UserSettings>) =>
    api<UserSettings>('/auth/settings', { method: 'PUT', body, token }),

  activate: (token: string, key: string) =>
    api<{ message: string; user: User }>('/auth/activate', { method: 'POST', body: { key_code: key }, token }),
};

// ─── Payments ────────────────────────────────────────────────────────────────
export const paymentApi = {
  initPayment: (token: string, amount?: number) =>
    api<{ id: string; reference: string; amount: number; currency: string; status: string; payment_url: string }>(
      '/auth/payments/init', { method: 'POST', body: { amount }, token }
    ),

  verifyPayment: (token: string, reference: string) =>
    api<{ id: string; reference: string; status: string; amount: number; currency: string; activated: boolean; message: string; key_code?: string }>(
      '/auth/payments/verify', { method: 'POST', body: { reference }, token }
    ),

  getPaymentStatus: (token: string, reference: string) =>
    api<{ id: string; reference: string; status: string; amount: number; currency: string }>(
      `/auth/payments/${reference}`, { token }
    ),

  getActivationKey: (token: string) =>
    api<{ key_code: string | null; exam_type?: string; is_used?: boolean; created_at?: string; message?: string }>(
      '/auth/activation-key', { token }
    ),
};

export type User = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  school?: string;
  target_exam?: string;
  target_score?: string;
  is_active: boolean;
  is_banned: boolean;
  ban_reason?: string;
  role?: string;
  email_verified: boolean;
};

export type UserSettings = {
  user_id: string;
  notifications: boolean;
  email_updates: boolean;
  sound_effects: boolean;
  dark_mode: boolean;
  auto_save: boolean;
  show_explanations: boolean;
  timer_warning: boolean;
};

export type Exam = {
  id: string;
  name: string;
  slug: string;
  description?: string;
  total_questions: number;
  time_limit_minutes: number;
  min_subjects: number;
  max_subjects: number;
  is_active: boolean;
  icon_url?: string;
  filters?: string;
  created_at: string;
  subject_count?: number;
  question_count?: number;
};

export type Subject = {
  id: string;
  exam_id: string;
  name: string;
  slug: string;
  description?: string;
  is_active: boolean;
  created_at: string;
};

export type Topic = {
  id: string;
  subject_id: string;
  name: string;
  slug: string;
  is_active: boolean;
  created_at: string;
};

export type ExamFilterValues = {
  configured_filters: string[];
  year?: string[];
  year_of_study?: string[];
  topic?: { id: string; name: string }[];
  difficulty?: string[];
};

export const examApi = {
  listExams: (token: string) =>
    api<{ exams: Exam[]; total: number }>('/auth/exams', { token }),

  listExamSubjects: (token: string, examId: string) =>
    api<{ subjects: Subject[]; total: number }>(`/auth/exams/${examId}/subjects`, { token }),

  listSubjectTopics: (token: string, subjectId: string) =>
    api<{ topics: Topic[]; total: number }>(`/auth/subjects/${subjectId}/topics`, { token }),

  getExamFilterValues: (token: string, examId: string) =>
    api<ExamFilterValues>(`/auth/exams/${examId}/filters`, { token }),
};

export const publicExamApi = {
  listExams: () =>
    api<{ exams: Exam[]; total: number }>('/exams'),

  listExamSubjects: (examId: string) =>
    api<{ subjects: Subject[]; total: number }>(`/exams/${examId}/subjects`),

  listSubjectTopics: (subjectId: string) =>
    api<{ topics: Topic[]; total: number }>(`/subjects/${subjectId}/topics`),

  getExamFilterValues: (examId: string) =>
    api<ExamFilterValues>(`/exams/${examId}/filters`),
};

// ---------------------------------------------------------------------------
// Exam Sessions
// ---------------------------------------------------------------------------

export type ExamSession = {
  id: string;
  user_id: string;
  exam_type: string;
  mode: string;
  subjects: string;
  question_count: number;
  duration_minutes: number;
  status: string;
  started_at: number;
  completed_at: number | null;
  expires_at: number | null;
  score: number | null;
  total_correct: number | null;
  total_answered: number | null;
  time_spent_seconds: number | null;
  filter_values?: string | null;
};

export type SessionQuestion = {
  id: string;
  question_text: string;
  options: string[];
  subject_name: string | null;
  topic_name: string | null;
  difficulty: string;
  user_answer: string | null;
  is_correct: boolean | null;
};

export type ResultQuestion = {
  id: string;
  question_text: string;
  options: string[];
  subject_name: string | null;
  topic_name: string | null;
  difficulty: string;
  correct_answer: string;
  explanation: string | null;
  user_answer: string | null;
  is_correct: boolean | null;
};

export type SessionResult = {
  session: ExamSession;
  total_correct: number;
  total_answered: number;
  score: number;
  by_subject: { subject_name: string; correct: number; total: number; percentage: number }[];
  by_difficulty: { difficulty: string; correct: number; total: number; percentage: number }[];
  questions?: ResultQuestion[];
};

export type UserStats = {
  total_answered: number;
  total_correct: number;
  avg_score: number;
  study_streak: number;
  study_time_hours: number;
  total_sessions: number;
  bookmark_count: number;
};

export type BookmarkedQuestion = {
  id: string;
  question_id: string;
  question_text: string;
  exam_type: string;
  subject_name: string | null;
  difficulty: string;
  created_at: string;
};

export const sessionApi = {
  createSession: (token: string, body: { exam_type: string; mode?: string; subjects?: string[]; question_count?: number; duration_minutes?: number; filter_values?: Record<string, unknown> }) =>
    api<ExamSession>('/auth/exam-sessions', { method: 'POST', body, token }),

  getSession: (token: string, sessionId: string) =>
    api<{ session: ExamSession; questions: SessionQuestion[] }>(`/auth/exam-sessions/${sessionId}`, { token }),

  submitAnswer: (token: string, sessionId: string, body: { question_id: string; selected_answer: string; time_spent_seconds?: number }) =>
    api<{ correct: boolean; correct_answer: string }>(`/auth/exam-sessions/${sessionId}/answer`, { method: 'POST', body, token }),

  submitSession: (token: string, sessionId: string, body: { answers: { question_id: string; selected_answer: string; time_spent_seconds?: number }[]; time_spent_seconds?: number }) =>
    api<SessionResult>(`/auth/exam-sessions/${sessionId}/submit`, { method: 'POST', body, token }),

  getResults: (token: string, sessionId: string) =>
    api<SessionResult>(`/auth/exam-sessions/${sessionId}/results`, { token }),

  listSessions: (token: string) =>
    api<{ sessions: ExamSession[]; total: number }>('/auth/exam-sessions', { token }),

  abandonSession: (token: string, sessionId: string) =>
    api<{ message: string }>(`/auth/exam-sessions/${sessionId}/abandon`, { method: 'POST', token }),

  getUserStats: (token: string) =>
    api<UserStats>('/auth/stats', { token }),
};

// ---------------------------------------------------------------------------
// Bookmarks
// ---------------------------------------------------------------------------

export const bookmarkApi = {
  listBookmarks: (token: string) =>
    api<{ bookmarks: BookmarkedQuestion[]; total: number }>('/auth/bookmarks', { token }),

  createBookmark: (token: string, questionId: string) =>
    api<{ id: string; message: string }>('/auth/bookmarks', { method: 'POST', body: { question_id: questionId }, token }),

  deleteBookmark: (token: string, questionId: string) =>
    api<{ message: string }>(`/auth/bookmarks/${questionId}`, { method: 'DELETE', token }),
};
