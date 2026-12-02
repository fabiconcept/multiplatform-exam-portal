import type {
  Exam,
  ExamSession,
  OfflineCatalog,
  OfflineLocalResult,
  OfflinePack,
  OfflineRecord,
  OfflineStoreState,
  ResultQuestion,
  Subject,
} from '@exam-portal/types';

type Bridge = {
  getState: () => Promise<OfflineStoreState>;
  setState: (state: OfflineStoreState) => Promise<OfflineStoreState>;
};

const LS_KEY = 'examinery_offline_v1';
const listeners = new Set<() => void>();

function getBridge(): Bridge | null {
  const w = window as unknown as { examineryOffline?: Bridge };
  return w.examineryOffline ?? null;
}

function emptyState(): OfflineStoreState {
  return { packs: [], records: [], catalog: null };
}

let memory: OfflineStoreState | null = null;

function emit(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // listener errors must not break the store
    }
  }
}

/** Subscribe to offline-store changes (pending counts, etc.). */
export function onOfflineChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

async function readState(): Promise<OfflineStoreState> {
  if (memory) return memory;
  const bridge = getBridge();
  if (bridge) {
    try {
      memory = await bridge.getState();
      return memory;
    } catch {
      // fall through to localStorage
    }
  }
  try {
    const raw = localStorage.getItem(LS_KEY);
    memory = raw ? (JSON.parse(raw) as OfflineStoreState) : emptyState();
  } catch {
    memory = emptyState();
  }
  return memory;
}

async function writeState(next: OfflineStoreState): Promise<void> {
  memory = next;
  const bridge = getBridge();
  if (bridge) {
    try {
      memory = await bridge.setState(next);
    } catch {
      // keep the in-memory copy; the next write retries persistence
    }
  } else {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(next));
    } catch {
      // storage unavailable — in-memory copy still works for this session
    }
  }
  emit();
}

// ─── Packs ────────────────────────────────────────────────────────────────────

export async function listPacks(): Promise<OfflinePack[]> {
  return (await readState()).packs;
}

/** Most recently downloaded pack for an exam slug, if any. */
export async function findLatestPack(examType: string): Promise<OfflinePack | null> {
  const packs = (await readState()).packs.filter((p) => p.exam_type === examType);
  if (packs.length === 0) return null;
  return packs.reduce((a, b) => (b.created_at > a.created_at ? b : a));
}

/** Stores a pack, replacing any previous pack with the same id. */
export async function savePack(pack: OfflinePack): Promise<void> {
  const state = await readState();
  const packs = state.packs.filter((p) => p.pack_id !== pack.pack_id);
  packs.push(pack);
  await writeState({ ...state, packs });
}

export async function removePack(packId: string): Promise<void> {
  const state = await readState();
  await writeState({ ...state, packs: state.packs.filter((p) => p.pack_id !== packId) });
}

// ─── Records ──────────────────────────────────────────────────────────────────

export async function listRecords(): Promise<OfflineRecord[]> {
  return (await readState()).records;
}

export async function getRecord(id: string): Promise<OfflineRecord | null> {
  return (await readState()).records.find((r) => r.id === id) ?? null;
}

/** Stores a record, replacing any previous record with the same id. */
export async function saveRecord(record: OfflineRecord): Promise<void> {
  const state = await readState();
  const records = state.records.filter((r) => r.id !== record.id);
  records.push(record);
  await writeState({ ...state, records });
}

export async function removeRecord(id: string): Promise<void> {
  const state = await readState();
  if (!state.records.some((r) => r.id === id)) return;
  await writeState({ ...state, records: state.records.filter((r) => r.id !== id) });
}

/** Completed local records that the server has not acknowledged yet. */
export async function pendingSyncCount(): Promise<number> {
  return (await readState()).records.filter((r) => r.status === 'completed').length;
}

// ─── Catalog (offline exam browsing) ─────────────────────────────────────────

export async function getCatalog(): Promise<OfflineCatalog | null> {
  return (await readState()).catalog;
}

function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}

/** Stores the exam list for offline browsing. */
export async function cacheExams(exams: Exam[]): Promise<void> {
  const state = await readState();
  await writeState({
    ...state,
    catalog: { exams, subjects: state.catalog?.subjects ?? {}, updated_at: nowSec() },
  });
}

/** Merges one exam's subject list into the cached catalog. */
export async function cacheSubjects(examId: string, subjects: Subject[]): Promise<void> {
  const state = await readState();
  const byId = { ...(state.catalog?.subjects ?? {}), [examId]: subjects };
  await writeState({
    ...state,
    catalog: {
      exams: state.catalog?.exams ?? [],
      subjects: byId,
      updated_at: nowSec(),
    },
  });
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Client-generated session id: valid for `POST /auth/offline-sessions`
 *  (≤64 chars, `[A-Za-z0-9_-]`) and distinct from server UUIDs. */
export function newLocalSessionId(): string {
  try {
    const c = globalThis.crypto;
    if (c && typeof c.randomUUID === 'function') return `off_${c.randomUUID()}`;
  } catch {
    // fall through
  }
  return `off_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

/** Grades a local record against its stored correct answers.
 *  Returns null when the questions were not downloaded with answers
 *  (server-sourced records) — those must be graded by the server. */
export function gradeOfflineRecord(rec: OfflineRecord): OfflineLocalResult | null {
  const byId = new Map(rec.questions.map((q) => [q.id, q]));
  const order =
    rec.question_order.length > 0 ? rec.question_order : rec.questions.map((q) => q.id);
  if (order.length === 0) return null;

  const questions: ResultQuestion[] = [];
  const subjectAgg = new Map<string, { correct: number; total: number }>();
  const difficultyAgg = new Map<string, { correct: number; total: number }>();
  let correct = 0;
  let answered = 0;

  for (const id of order) {
    const q = byId.get(id);
    if (!q) continue;
    const correctAnswer = q.correct_answer;
    if (correctAnswer == null) return null;

    const entry = rec.answers[id];
    const userAnswer = entry?.selected ?? null;
    const isCorrect =
      userAnswer != null && userAnswer.toUpperCase() === correctAnswer.toUpperCase();

    if (userAnswer != null) {
      answered += 1;
      if (isCorrect) correct += 1;

      const subjectName = q.subject_name || 'Unknown';
      const s = subjectAgg.get(subjectName) ?? { correct: 0, total: 0 };
      s.total += 1;
      if (isCorrect) s.correct += 1;
      subjectAgg.set(subjectName, s);

      const diffKey = q.difficulty || 'medium';
      const d = difficultyAgg.get(diffKey) ?? { correct: 0, total: 0 };
      d.total += 1;
      if (isCorrect) d.correct += 1;
      difficultyAgg.set(diffKey, d);
    }

    questions.push({
      id: q.id,
      question_text: q.question_text,
      options: q.options,
      subject_name: q.subject_name,
      topic_name: q.topic_name,
      difficulty: q.difficulty,
      correct_answer: correctAnswer,
      explanation: q.explanation ?? null,
      user_answer: userAnswer,
      is_correct: userAnswer == null ? null : isCorrect,
    });
  }

  const pct = (c: number, t: number) => (t > 0 ? Math.round((c / t) * 100) : 0);

  return {
    total_correct: correct,
    total_answered: answered,
    score: answered > 0 ? pct(correct, answered) : 0,
    by_subject: [...subjectAgg.entries()].map(([subject_name, v]) => ({
      subject_name,
      correct: v.correct,
      total: v.total,
      percentage: pct(v.correct, v.total),
    })),
    by_difficulty: [...difficultyAgg.entries()].map(([difficulty, v]) => ({
      difficulty,
      correct: v.correct,
      total: v.total,
      percentage: pct(v.correct, v.total),
    })),
    questions,
  };
}

/** Projects a local record into the `ExamSession` shape the UI renders. */
export function recordToSession(rec: OfflineRecord): ExamSession {
  const lr = rec.local_result;
  return {
    id: rec.id,
    user_id: '',
    exam_type: rec.exam_type,
    mode: rec.mode,
    subjects: rec.subjects.join(', '),
    question_count: rec.question_count,
    duration_minutes: rec.duration_minutes,
    status: rec.status === 'completed' ? 'completed' : 'in_progress',
    started_at: rec.started_at,
    completed_at: rec.completed_at ?? null,
    expires_at: null,
    score: lr?.score ?? null,
    total_correct: lr?.total_correct ?? null,
    total_answered: lr?.total_answered ?? null,
    time_spent_seconds: rec.time_spent_seconds ?? null,
    filter_values: null,
  };
}
