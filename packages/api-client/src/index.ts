import type {
  ActivateResponse,
  ActivationKey,
  AuthResponse,
  BookmarkListResponse,
  CreateSessionBody,
  ExamFilterValues,
  ExamListResponse,
  ExamSession,
  LoginBody,
  MessageResponse,
  OfflinePack,
  OfflinePackBody,
  OfflineSyncBody,
  PaymentInit,
  PaymentStatus,
  PaymentVerify,
  RegisterBody,
  SessionListResponse,
  SessionResult,
  SessionWithQuestions,
  SubmitAnswerBody,
  SubmitAnswerResult,
  SubmitSessionBody,
  SubjectListResponse,
  TopicListResponse,
  TrackUsageResult,
  UsageStatus,
  User,
  UserSettings,
  UserStats,
} from '@exam-portal/types';

// ─── Errors ──────────────────────────────────────────────────────────────────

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

// ─── Config ──────────────────────────────────────────────────────────────────

export type ApiClientConfig = {
  /** Base URL including /api prefix, e.g. http://127.0.0.1:8080/api */
  baseUrl: string;
  /** Returns the current JWT access token, or null when logged out */
  getToken?: () => string | null | undefined;
  /** Called on HTTP 401 so the app can clear session and redirect */
  onUnauthorized?: () => void;
};

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Override token for this call (e.g. register before token is stored) */
  token?: string | null;
};

/** Safe unique key without depending on crypto.randomUUID (Hermes/RN). */
function idempotencyKey(): string {
  try {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  } catch {
    // fall through
  }
  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ─── Client ──────────────────────────────────────────────────────────────────

export class ApiClient {
  readonly baseUrl: string;
  private getToken?: () => string | null | undefined;
  private onUnauthorized?: () => void;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.getToken = config.getToken;
    this.onUnauthorized = config.onUnauthorized;
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { method = 'GET', body, token } = options;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    const activeToken = token !== undefined ? token : this.getToken?.();
    if (activeToken) {
      headers['Authorization'] = `Bearer ${activeToken}`;
    }

    if (method === 'POST' && path.includes('submit')) {
      headers['Idempotency-Key'] = idempotencyKey();
    }

    const controller = new AbortController();
    const timeoutMs = 15_000;
    const timer =
      typeof setTimeout === 'function' ? setTimeout(() => controller.abort(), timeoutMs) : null;

    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      if (timer) clearTimeout(timer);
      const aborted = (err as { name?: string })?.name === 'AbortError';
      throw new ApiError(
        0,
        aborted
          ? 'Request timed out. Please check your connection and try again.'
          : 'Network error. Please check your connection and try again.',
        { cause: err }
      );
    }
    if (timer) clearTimeout(timer);

    let data: unknown = null;
    const text = await res.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { error: text };
      }
    }

    if (!res.ok) {
      const record = (data ?? {}) as { error?: string; message?: string };
      if (res.status === 401) {
        this.onUnauthorized?.();
        throw new ApiError(401, record.error || 'Session expired. Please log in again.', data);
      }
      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get('Retry-After') || '5', 10);
        throw new ApiError(
          429,
          `Too many requests. Please wait ${retryAfter} seconds before trying again.`,
          { retry_after: retryAfter, ...(typeof data === 'object' && data ? data : {}) }
        );
      }
      if (res.status === 403) {
        throw new ApiError(
          403,
          record.message ||
            record.error ||
            'Your account has been deactivated. Please contact support.',
          data
        );
      }
      throw new ApiError(res.status, record.error || record.message || 'Something went wrong', data);
    }

    return data as T;
  }

  // ── Auth ──────────────────────────────────────────────────────────────────

  auth = {
    register: (body: RegisterBody) =>
      this.request<AuthResponse>('/auth/register', { method: 'POST', body, token: null }),

    login: (body: LoginBody) =>
      this.request<AuthResponse>('/auth/login', { method: 'POST', body, token: null }),

    me: () => this.request<User>('/auth/me'),

    forgotPassword: (email: string) =>
      this.request<MessageResponse>('/auth/forgot-password', {
        method: 'POST',
        body: { email },
        token: null,
      }),

    resetPassword: (token: string, password: string) =>
      this.request<MessageResponse>('/auth/reset-password', {
        method: 'POST',
        body: { token, password },
        token: null,
      }),

    sendVerification: (email: string) =>
      this.request<MessageResponse>('/auth/send-verification', {
        method: 'POST',
        body: { email },
      }),

    verifyEmail: (token: string) =>
      this.request<MessageResponse>('/auth/verify-email', {
        method: 'POST',
        body: { token },
        token: null,
      }),

    checkVerificationStatus: () => this.request<{ verified: boolean }>('/auth/verification-status'),

    trackUsage: (questionKey: string, examType: string) =>
      this.request<TrackUsageResult>('/auth/track-usage', {
        method: 'POST',
        body: { question_key: questionKey, exam_type: examType },
      }),

    usageStatus: () => this.request<UsageStatus>('/auth/usage-status'),

    updateProfile: (body: {
      name?: string;
      phone?: string;
      school?: string;
      target_exam?: string;
      target_score?: string;
    }) => this.request<User>('/auth/profile', { method: 'PUT', body }),

    updatePassword: (body: { current_password: string; new_password: string }) =>
      this.request<MessageResponse>('/auth/password', { method: 'PUT', body }),

    getSettings: () => this.request<UserSettings>('/auth/settings'),

    updateSettings: (body: Partial<UserSettings>) =>
      this.request<UserSettings>('/auth/settings', { method: 'PUT', body }),

    activate: (key: string) =>
      this.request<ActivateResponse>('/auth/activate', {
        method: 'POST',
        body: { key_code: key },
      }),
  };

  // ── Public exams ──────────────────────────────────────────────────────────

  exams = {
    list: () => this.request<ExamListResponse>('/exams'),

    subjects: (examId: string) =>
      this.request<SubjectListResponse>(`/exams/${encodeURIComponent(examId)}/subjects`),

    topics: (subjectId: string) =>
      this.request<TopicListResponse>(`/subjects/${encodeURIComponent(subjectId)}/topics`),

    filters: (examId: string) =>
      this.request<ExamFilterValues>(`/exams/${encodeURIComponent(examId)}/filters`),

    /** Authenticated catalog (same data, requires JWT) */
    listAuthed: () => this.request<ExamListResponse>('/auth/exams'),

    subjectsAuthed: (examId: string) =>
      this.request<SubjectListResponse>(`/auth/exams/${encodeURIComponent(examId)}/subjects`),
  };

  // ── Exam sessions (practice / CBT) ────────────────────────────────────────

  sessions = {
    create: (body: CreateSessionBody) =>
      this.request<ExamSession>('/auth/exam-sessions', { method: 'POST', body }),

    get: (sessionId: string) =>
      this.request<SessionWithQuestions>(
        `/auth/exam-sessions/${encodeURIComponent(sessionId)}`
      ),

    submitAnswer: (sessionId: string, body: SubmitAnswerBody) =>
      this.request<SubmitAnswerResult>(
        `/auth/exam-sessions/${encodeURIComponent(sessionId)}/answer`,
        { method: 'POST', body }
      ),

    submit: (sessionId: string, body: SubmitSessionBody) =>
      this.request<SessionResult>(
        `/auth/exam-sessions/${encodeURIComponent(sessionId)}/submit`,
        { method: 'POST', body }
      ),

    results: (sessionId: string) =>
      this.request<SessionResult>(
        `/auth/exam-sessions/${encodeURIComponent(sessionId)}/results`
      ),

    list: () => this.request<SessionListResponse>('/auth/exam-sessions'),

    abandon: (sessionId: string) =>
      this.request<MessageResponse>(
        `/auth/exam-sessions/${encodeURIComponent(sessionId)}/abandon`,
        { method: 'POST' }
      ),

    stats: () => this.request<UserStats>('/auth/stats'),
  };

  // ── Offline exams (desktop) ───────────────────────────────────────────────

  offline = {
    /** Downloads questions (with correct answers) for taking an exam offline. */
    downloadPack: (body: OfflinePackBody) =>
      this.request<OfflinePack>('/auth/offline-packs', { method: 'POST', body }),

    /** Syncs an exam that was started/completed locally back to the server. */
    syncSession: (body: OfflineSyncBody) =>
      this.request<SessionResult>('/auth/offline-sessions', { method: 'POST', body }),
  };

  // ── Bookmarks ─────────────────────────────────────────────────────────────

  bookmarks = {
    list: () => this.request<BookmarkListResponse>('/auth/bookmarks'),

    create: (questionId: string) =>
      this.request<{ id: string; message: string }>('/auth/bookmarks', {
        method: 'POST',
        body: { question_id: questionId },
      }),

    remove: (questionId: string) =>
      this.request<MessageResponse>(
        `/auth/bookmarks/${encodeURIComponent(questionId)}`,
        { method: 'DELETE' }
      ),
  };

  // ── Payments / activation ─────────────────────────────────────────────────

  payments = {
    init: (amount?: number) =>
      this.request<PaymentInit>('/auth/payments/init', {
        method: 'POST',
        body: { amount },
      }),

    verify: (reference: string) =>
      this.request<PaymentVerify>('/auth/payments/verify', {
        method: 'POST',
        body: { reference },
      }),

    status: (reference: string) =>
      this.request<PaymentStatus>(`/auth/payments/${encodeURIComponent(reference)}`),

    activationKey: () => this.request<ActivationKey>('/auth/activation-key'),
  };
}

export function createApiClient(config: ApiClientConfig): ApiClient {
  return new ApiClient(config);
}

/** Default base URL — production API. Override with EXPO_PUBLIC_API_URL /
 * VITE_API_URL / NEXT_PUBLIC_API_URL (include the /api prefix). For local
 * development set it to http://127.0.0.1:8080/api (web) or your LAN IP
 * (e.g. http://192.168.x.x:8080/api) for a physical device. */
export const DEFAULT_API_BASE =
  (typeof process !== 'undefined' &&
    (process.env.EXPO_PUBLIC_API_URL ||
      process.env.VITE_API_URL ||
      process.env.NEXT_PUBLIC_API_URL)) ||
  'https://api-examinery.vercel.app/api';

export type { ApiClientConfig as ApiClientOptions };
