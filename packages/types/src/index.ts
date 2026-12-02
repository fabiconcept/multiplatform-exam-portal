// Types matching the live Rust API (apps/api) — same shapes as apps/web/src/lib/api.ts

// ─── Shared utility types ────────────────────────────────────────────────────

export type Role = 'STUDENT' | 'ADMIN';

export type RateLimitConfig = {
  tier: 'critical' | 'strict' | 'medium' | 'lenient' | 'public';
  maxRequests: number;
  windowMs: number;
};

// ─── Auth / User ─────────────────────────────────────────────────────────────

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

export type AuthResponse = {
  token: string;
  user: User;
};

export type RegisterBody = {
  name: string;
  email: string;
  password: string;
  phone?: string;
  school?: string;
  target_exam?: string;
};

export type LoginBody = {
  email: string;
  password: string;
  device_info?: string;
};

export type UsageStatus = {
  total_used: number;
  limit: number;
  remaining: number;
  is_activated: boolean;
};

export type TrackUsageResult = {
  allowed: boolean;
  is_activated: boolean;
  total_used?: number;
  limit?: number;
  remaining?: number;
  error?: string;
};

// ─── Catalog ─────────────────────────────────────────────────────────────────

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

export type ExamListResponse = {
  exams: Exam[];
  total: number;
};

export type SubjectListResponse = {
  subjects: Subject[];
  total: number;
};

export type TopicListResponse = {
  topics: Topic[];
  total: number;
};

// ─── Exam sessions ───────────────────────────────────────────────────────────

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

export type SessionWithQuestions = {
  session: ExamSession;
  questions: SessionQuestion[];
};

export type SessionListResponse = {
  sessions: ExamSession[];
  total: number;
};

export type CreateSessionBody = {
  exam_type: string;
  mode?: string;
  subjects?: string[];
  question_count?: number;
  duration_minutes?: number;
  filter_values?: Record<string, unknown>;
};

export type SubmitAnswerBody = {
  question_id: string;
  selected_answer: string;
  time_spent_seconds?: number;
};

export type SubmitSessionBody = {
  answers: SubmitAnswerBody[];
  time_spent_seconds?: number;
};

export type SubmitAnswerResult = {
  correct: boolean;
  correct_answer: string;
};

// ─── Offline packs / offline session sync (desktop offline exams) ────────────

export type OfflinePackQuestion = {
  id: string;
  question_text: string;
  options: string[];
  subject_name: string | null;
  topic_name: string | null;
  difficulty: string;
  correct_answer: string;
  explanation: string | null;
};

export type OfflinePack = {
  pack_id: string;
  exam_type: string;
  mode: string;
  subjects: string[];
  question_count: number;
  duration_minutes: number;
  filter_values?: Record<string, unknown> | null;
  /** Unix seconds (UTC) when the pack was generated. */
  created_at: number;
  questions: OfflinePackQuestion[];
};

export type OfflinePackBody = {
  exam_type: string;
  mode?: string;
  subjects?: string[];
  question_count?: number;
  duration_minutes?: number;
  filter_values?: Record<string, unknown>;
};

export type OfflineSyncAnswer = {
  question_id: string;
  selected_answer: string;
  time_spent_seconds?: number;
};

export type OfflineSyncBody = {
  /** Client-generated session id (≤64 chars, `[A-Za-z0-9_-]`). */
  session_id: string;
  exam_type: string;
  mode?: string;
  subjects?: string[];
  question_count?: number;
  duration_minutes?: number;
  filter_values?: Record<string, unknown>;
  question_order?: string[];
  answers: OfflineSyncAnswer[];
  /** Unix seconds (UTC) when the exam started / completed locally. */
  started_at: number;
  completed_at?: number;
  time_spent_seconds?: number;
};

/** A question as cached on the client. Correct answers are only present for
 *  packs downloaded from `POST /auth/offline-packs`. */
export type OfflineExamQuestion = {
  id: string;
  question_text: string;
  options: string[];
  subject_name: string | null;
  topic_name: string | null;
  difficulty: string;
  correct_answer?: string | null;
  explanation?: string | null;
};

/** Locally graded result shown before (or without) syncing to the server. */
export type OfflineLocalResult = {
  total_correct: number;
  total_answered: number;
  score: number;
  by_subject: { subject_name: string; correct: number; total: number; percentage: number }[];
  by_difficulty: { difficulty: string; correct: number; total: number; percentage: number }[];
  questions: ResultQuestion[];
};

/** A local exam record: in-progress or completed offline, not yet (or never)
 *  synced to the server. `id` doubles as the server session id on sync. */
export type OfflineRecord = {
  id: string;
  /** 'pack' = started from an offline pack (correct answers known locally);
   *  'server' = loaded from the API and continued offline. */
  source: 'pack' | 'server';
  status: 'in_progress' | 'completed';
  exam_type: string;
  mode: string;
  subjects: string[];
  question_count: number;
  duration_minutes: number;
  filter_values?: Record<string, unknown> | null;
  pack_id?: string;
  /** Unix seconds (UTC). */
  started_at: number;
  completed_at?: number;
  time_spent_seconds?: number;
  /** Remaining seconds at the last save (resume support). */
  time_left_seconds?: number;
  question_order: string[];
  answers: Record<string, { selected: string; time_spent_seconds?: number }>;
  questions: OfflineExamQuestion[];
  local_result?: OfflineLocalResult;
};

/** Cached exam catalog so Exams/ExamSetup keep working offline. */
export type OfflineCatalog = {
  exams: Exam[];
  subjects: Record<string, Subject[]>;
  updated_at: number;
};

export type OfflineStoreState = {
  packs: OfflinePack[];
  records: OfflineRecord[];
  catalog: OfflineCatalog | null;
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

// ─── Bookmarks ───────────────────────────────────────────────────────────────

export type BookmarkedQuestion = {
  id: string;
  question_id: string;
  question_text: string;
  exam_type: string;
  subject_name: string | null;
  difficulty: string;
  created_at: string;
};

export type BookmarkListResponse = {
  bookmarks: BookmarkedQuestion[];
  total: number;
};

// ─── Payments / activation ───────────────────────────────────────────────────

export type PaymentInit = {
  id: string;
  reference: string;
  amount: number;
  currency: string;
  status: string;
  payment_url: string;
};

export type PaymentVerify = {
  id: string;
  reference: string;
  status: string;
  amount: number;
  currency: string;
  activated: boolean;
  message: string;
  key_code?: string;
};

export type PaymentStatus = {
  id: string;
  reference: string;
  status: string;
  amount: number;
  currency: string;
};

export type ActivationKey = {
  key_code: string | null;
  exam_type?: string;
  is_used?: boolean;
  created_at?: string;
  message?: string;
};

// ─── Messages ────────────────────────────────────────────────────────────────

export type MessageResponse = {
  message: string;
  token?: string;
};

export type ActivateResponse = {
  message: string;
  user: User;
};
