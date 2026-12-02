import type { OfflineRecord, OfflineSyncBody } from '@exam-portal/types';
import { api, ApiError } from './api';
import { listRecords, removeRecord } from './offline';

export type SyncOutcome = {
  synced: number;
  failed: number;
  error: string | null;
  alreadyRunning?: boolean;
};

let running = false;

function buildSyncBody(rec: OfflineRecord): OfflineSyncBody {
  return {
    session_id: rec.id,
    exam_type: rec.exam_type,
    mode: rec.mode,
    subjects: rec.subjects,
    question_count: rec.question_count,
    duration_minutes: rec.duration_minutes,
    filter_values: rec.filter_values ?? undefined,
    question_order: rec.question_order,
    answers: Object.entries(rec.answers).map(([question_id, a]) => ({
      question_id,
      selected_answer: a.selected,
      time_spent_seconds: a.time_spent_seconds ?? 0,
    })),
    started_at: rec.started_at,
    completed_at: rec.completed_at,
    time_spent_seconds: rec.time_spent_seconds,
  };
}

/**
 * Uploads every completed local record to `POST /auth/offline-sessions`
 * (server re-grades and stores it) and removes each record on success.
 * Safe to call often: runs are serialized and the endpoint is idempotent.
 */
export async function syncPendingOffline(): Promise<SyncOutcome> {
  if (running) return { synced: 0, failed: 0, error: null, alreadyRunning: true };
  running = true;
  try {
    const records = await listRecords();
    const pending = records.filter((r) => r.status === 'completed');
    let synced = 0;
    let failed = 0;
    let error: string | null = null;

    for (const rec of pending) {
      try {
        await api.offline.syncSession(buildSyncBody(rec));
        await removeRecord(rec.id);
        synced += 1;
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          error = 'Sign in again to sync your saved exams.';
          break;
        }
        failed += 1;
        error = err instanceof Error ? err.message : 'Sync failed';
        // Likely a network/server problem — stop; the rest retry next time.
        break;
      }
    }

    return { synced, failed, error };
  } finally {
    running = false;
  }
}
