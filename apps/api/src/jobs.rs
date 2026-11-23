use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::Mutex;
use tokio::task::JoinHandle;
use chrono::{Utc, NaiveDateTime};
use serde_json;

use crate::database::Database;

pub struct JobManager {
    jobs: Arc<Mutex<HashMap<String, JoinHandle<()>>>>,
}

impl Clone for JobManager {
    fn clone(&self) -> Self {
        Self {
            jobs: Arc::clone(&self.jobs),
        }
    }
}

impl JobManager {
    pub fn new() -> Self {
        Self {
            jobs: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn register_auto_submit(
        &self,
        session_id: String,
        expires_at: NaiveDateTime,
        db: Database,
    ) {
        let now = Utc::now().naive_utc();
        let grace_period_secs = 300u64;
        let expires_at_with_grace = expires_at + chrono::Duration::seconds(grace_period_secs as i64);

        let delay = if expires_at_with_grace > now {
            let dur = expires_at_with_grace.signed_duration_since(now);
            dur.num_seconds().max(1) as u64
        } else {
            1
        };

        let sid = session_id.clone();
        let handle = tokio::spawn(async move {
            log::info!("[JobManager] Auto-submit job for session {} scheduled in {}s", sid, delay);
            tokio::time::sleep(tokio::time::Duration::from_secs(delay)).await;
            log::info!("[JobManager] Executing auto-submit for session {}", sid);
            auto_submit_session(&sid, &db).await;
        });

        let mut jobs = self.jobs.lock().await;
        if let Some(old) = jobs.insert(session_id.clone(), handle) {
            old.abort();
        }
    }

    pub async fn cancel_auto_submit(&self, session_id: &str) {
        let mut jobs = self.jobs.lock().await;
        if let Some(handle) = jobs.remove(session_id) {
            handle.abort();
            log::info!("[JobManager] Cancelled auto-submit for session {}", session_id);
        }
    }
}

async fn auto_submit_session(session_id: &str, db: &Database) {
    let session: Option<(String, String)> = db.fetch_optional(
        "SELECT id, status FROM exam_sessions WHERE id = ? AND status = 'in_progress'",
        libsql::params![session_id],
    )
    .await
    .ok()
    .flatten();

    if session.is_none() {
        log::info!("[JobManager] Session {} already completed or not found, skipping", session_id);
        return;
    }

    let session_data: Option<(Option<String>,)> = db.fetch_optional(
        "SELECT question_order FROM exam_sessions WHERE id = ?",
        libsql::params![session_id],
    )
    .await
    .ok()
    .flatten();

    let unanswered: Vec<(String, String)> = if let Some((Some(order_json),)) = session_data {
        let question_ids: Vec<String> = serde_json::from_str(&order_json).unwrap_or_default();
        if question_ids.is_empty() {
            vec![]
        } else {
            let placeholders: Vec<String> = question_ids.iter().map(|_| "?".to_string()).collect();
            let query_str = format!(
                "SELECT q.id, q.correct_answer
                 FROM questions q
                 WHERE q.id IN ({}) AND q.is_active = 1
                   AND q.id NOT IN (
                       SELECT question_id FROM exam_answers WHERE session_id = ?
                   )",
                placeholders.join(",")
            );
            let all_questions: Vec<(String, String)> = db.fetch_all(&query_str, libsql::params![])
                .await
                .unwrap_or_default();
            all_questions
        }
    } else {
        vec![]
    };

    let now = Utc::now().naive_utc();
    for (question_id, _correct_answer) in &unanswered {
        let answer_id = uuid::Uuid::new_v4().to_string();
        let _ = db.execute(
            "INSERT INTO exam_answers (id, session_id, question_id, selected_answer, is_correct, time_spent_seconds, answered_at)
             VALUES (?, ?, ?, '', 0, 0, ?)
             ON CONFLICT(session_id, question_id) DO NOTHING",
            libsql::params![answer_id, session_id, question_id.clone(), now.format("%Y-%m-%d %H:%M:%S").to_string()],
        )
        .await;
    }

    let stats: Option<(i64, Option<i64>)> = db.fetch_optional(
        "SELECT COUNT(*) as total, SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct FROM exam_answers WHERE session_id = ?",
        libsql::params![session_id],
    )
    .await
    .ok()
    .flatten();

    let (total_answered, total_correct, score) = match stats {
        Some((total, correct)) => {
            let c = correct.unwrap_or(0);
            let s = if total > 0 { ((c as f64 / total as f64) * 100.0).round() } else { 0.0 };
            (total as i32, c as i32, s)
        }
        None => (0, 0, 0.0),
    };

    let _ = db.execute(
        "UPDATE exam_sessions SET status = 'expired', completed_at = ?, score = ?, total_correct = ?, total_answered = ?, time_spent_seconds = 0 WHERE id = ? AND status = 'in_progress'",
        libsql::params![
            now.format("%Y-%m-%d %H:%M:%S").to_string(),
            score,
            total_correct as i64,
            total_answered as i64,
            session_id
        ],
    )
    .await;

    log::info!(
        "[JobManager] Session {} auto-submitted (expired). Score: {}%, {}/{} correct",
        session_id, score, total_correct, total_answered
    );
}
