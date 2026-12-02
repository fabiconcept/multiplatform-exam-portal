use chrono::NaiveDateTime;
use serde::{Deserialize, Serialize, Serializer};
use libsql::Row;

use crate::database::{FromRow, get_datetime, get_optional_datetime};

fn serialize_naive_datetime<S: Serializer>(dt: &NaiveDateTime, serializer: S) -> Result<S::Ok, S::Error> {
    use chrono::TimeZone;
    let utc = chrono::Utc.from_utc_datetime(dt);
    serializer.serialize_i64(utc.timestamp())
}

fn serialize_optional_naive_datetime<S: Serializer>(dt: &Option<NaiveDateTime>, serializer: S) -> Result<S::Ok, S::Error> {
    match dt {
        Some(dt) => {
            use chrono::TimeZone;
            let utc = chrono::Utc.from_utc_datetime(dt);
            serializer.serialize_i64(utc.timestamp())
        }
        None => serializer.serialize_none(),
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct User {
    pub id: String,
    pub name: String,
    pub email: String,
    #[serde(skip_serializing)]
    pub password_hash: String,
    pub phone: Option<String>,
    pub school: Option<String>,
    pub target_exam: Option<String>,
    pub target_score: Option<String>,
    pub is_active: bool,
    pub is_banned: bool,
    pub ban_reason: Option<String>,
    pub role: String,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

impl FromRow for User {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            name: row.get(1).map_err(|e| e.to_string())?,
            email: row.get(2).map_err(|e| e.to_string())?,
            password_hash: row.get(3).map_err(|e| e.to_string())?,
            phone: row.get(4).map_err(|e| e.to_string())?,
            school: row.get(5).map_err(|e| e.to_string())?,
            target_exam: row.get(6).map_err(|e| e.to_string())?,
            target_score: row.get(7).map_err(|e| e.to_string())?,
            is_active: {
                let val: i64 = row.get(8).map_err(|e| e.to_string())?;
                val != 0
            },
            is_banned: {
                let val: i64 = row.get(9).map_err(|e| e.to_string())?;
                val != 0
            },
            ban_reason: row.get(10).map_err(|e| e.to_string())?,
            role: row.get(11).map_err(|e| e.to_string())?,
            created_at: get_datetime(row, 12)?,
            updated_at: get_datetime(row, 13)?,
        })
    }
}

#[derive(Debug, Deserialize)]
pub struct RegisterRequest {
    pub name: String,
    pub email: String,
    pub password: String,
    pub phone: Option<String>,
    pub school: Option<String>,
    pub target_exam: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
    pub device_info: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AuthResponse {
    pub token: String,
    pub user: UserResponse,
}

#[derive(Debug, Serialize)]
pub struct UserResponse {
    pub id: String,
    pub name: String,
    pub email: String,
    pub phone: Option<String>,
    pub school: Option<String>,
    pub target_exam: Option<String>,
    pub target_score: Option<String>,
    pub is_active: bool,
    pub is_banned: bool,
    pub ban_reason: Option<String>,
    pub role: String,
    pub email_verified: bool,
}

impl From<User> for UserResponse {
    fn from(user: User) -> Self {
        Self {
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            school: user.school,
            target_exam: user.target_exam,
            target_score: user.target_score,
            is_active: user.is_active,
            is_banned: user.is_banned,
            ban_reason: user.ban_reason,
            role: user.role,
            email_verified: false,
        }
    }
}

impl UserResponse {
    pub async fn from_user_with_verification(user: User, db: &crate::database::Database) -> Self {
        let verified = db.fetch_scalar::<bool>(
            "SELECT EXISTS(SELECT 1 FROM email_verifications WHERE user_id = ? AND verified = 1)",
            libsql::params![user.id.clone()],
        )
        .await
        .unwrap_or(false);

        let mut resp = Self::from(user);
        resp.email_verified = verified;
        resp
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    pub sub: String,
    pub exp: usize,
}

#[derive(Debug, Deserialize)]
pub struct ForgotPasswordRequest {
    pub email: String,
}

#[derive(Debug, Deserialize)]
pub struct ResetPasswordRequest {
    pub token: String,
    pub password: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PasswordReset {
    pub id: String,
    pub user_id: String,
    pub token: String,
    pub expires_at: NaiveDateTime,
    pub used: bool,
    pub created_at: NaiveDateTime,
}

impl FromRow for PasswordReset {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            user_id: row.get(1).map_err(|e| e.to_string())?,
            token: row.get(2).map_err(|e| e.to_string())?,
            expires_at: get_datetime(row, 3)?,
            used: {
                let val: i64 = row.get(4).map_err(|e| e.to_string())?;
                val != 0
            },
            created_at: get_datetime(row, 5)?,
        })
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct EmailVerification {
    pub id: String,
    pub user_id: String,
    pub email: String,
    pub token: String,
    pub expires_at: NaiveDateTime,
    pub verified: bool,
    pub created_at: NaiveDateTime,
}

impl FromRow for EmailVerification {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            user_id: row.get(1).map_err(|e| e.to_string())?,
            email: row.get(2).map_err(|e| e.to_string())?,
            token: row.get(3).map_err(|e| e.to_string())?,
            expires_at: get_datetime(row, 4)?,
            verified: {
                let val: i64 = row.get(5).map_err(|e| e.to_string())?;
                val != 0
            },
            created_at: get_datetime(row, 6)?,
        })
    }
}

#[derive(Debug, Deserialize)]
pub struct VerifyEmailRequest {
    pub token: String,
}

#[derive(Debug, Deserialize)]
pub struct SendVerificationRequest {
    pub email: String,
}

#[derive(Debug, Deserialize)]
pub struct TrackUsageRequest {
    pub question_key: String,
    pub exam_type: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProfileRequest {
    pub name: Option<String>,
    pub phone: Option<String>,
    pub school: Option<String>,
    pub target_exam: Option<String>,
    pub target_score: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePasswordRequest {
    pub current_password: String,
    pub new_password: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateSettingsRequest {
    pub notifications: Option<bool>,
    pub email_updates: Option<bool>,
    pub sound_effects: Option<bool>,
    pub dark_mode: Option<bool>,
    pub auto_save: Option<bool>,
    pub show_explanations: Option<bool>,
    pub timer_warning: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct UserSettings {
    pub user_id: String,
    pub notifications: bool,
    pub email_updates: bool,
    pub sound_effects: bool,
    pub dark_mode: bool,
    pub auto_save: bool,
    pub show_explanations: bool,
    pub timer_warning: bool,
}

impl FromRow for UserSettings {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            user_id: row.get(0).map_err(|e| e.to_string())?,
            notifications: { let v: i64 = row.get(1).map_err(|e| e.to_string())?; v != 0 },
            email_updates: { let v: i64 = row.get(2).map_err(|e| e.to_string())?; v != 0 },
            sound_effects: { let v: i64 = row.get(3).map_err(|e| e.to_string())?; v != 0 },
            dark_mode: { let v: i64 = row.get(4).map_err(|e| e.to_string())?; v != 0 },
            auto_save: { let v: i64 = row.get(5).map_err(|e| e.to_string())?; v != 0 },
            show_explanations: { let v: i64 = row.get(6).map_err(|e| e.to_string())?; v != 0 },
            timer_warning: { let v: i64 = row.get(7).map_err(|e| e.to_string())?; v != 0 },
        })
    }
}

#[derive(Debug, Serialize)]
pub struct QuestionUsage {
    pub id: String,
    pub user_id: String,
    pub question_key: String,
    pub exam_type: String,
    pub accessed_at: NaiveDateTime,
}

impl FromRow for QuestionUsage {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            user_id: row.get(1).map_err(|e| e.to_string())?,
            question_key: row.get(2).map_err(|e| e.to_string())?,
            exam_type: row.get(3).map_err(|e| e.to_string())?,
            accessed_at: get_datetime(row, 4)?,
        })
    }
}

#[derive(Debug, Serialize)]
pub struct UsageStatusResponse {
    pub total_used: i64,
    pub limit: i64,
    pub remaining: i64,
    pub is_activated: bool,
}

#[derive(Debug, Serialize)]
pub struct ExamSession {
    pub id: String,
    pub user_id: String,
    pub exam_type: String,
    pub mode: String,
    pub subjects: String,
    pub question_count: i32,
    pub duration_minutes: i32,
    pub status: String,
    #[serde(serialize_with = "serialize_naive_datetime")]
    pub started_at: NaiveDateTime,
    #[serde(serialize_with = "serialize_optional_naive_datetime", skip_serializing_if = "Option::is_none")]
    pub completed_at: Option<NaiveDateTime>,
    #[serde(serialize_with = "serialize_optional_naive_datetime", skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<NaiveDateTime>,
    pub score: Option<f64>,
    pub total_correct: Option<i32>,
    pub total_answered: Option<i32>,
    pub time_spent_seconds: Option<i32>,
    pub question_order: Option<String>,
    pub filter_values: Option<String>,
}

impl FromRow for ExamSession {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            user_id: row.get(1).map_err(|e| e.to_string())?,
            exam_type: row.get(2).map_err(|e| e.to_string())?,
            mode: row.get(3).map_err(|e| e.to_string())?,
            subjects: row.get(4).map_err(|e| e.to_string())?,
            question_count: { let v: i64 = row.get(5).map_err(|e| e.to_string())?; v as i32 },
            duration_minutes: { let v: i64 = row.get(6).map_err(|e| e.to_string())?; v as i32 },
            status: row.get(7).map_err(|e| e.to_string())?,
            started_at: get_datetime(row, 8)?,
            completed_at: get_optional_datetime(row, 9)?,
            expires_at: get_optional_datetime(row, 10)?,
            score: row.get(11).map_err(|e| e.to_string())?,
            total_correct: row.get::<Option<i64>>(12).map_err(|e| e.to_string())?.map(|v| v as i32),
            total_answered: row.get::<Option<i64>>(13).map_err(|e| e.to_string())?.map(|v| v as i32),
            time_spent_seconds: row.get::<Option<i64>>(14).map_err(|e| e.to_string())?.map(|v| v as i32),
            question_order: row.get(15).map_err(|e| e.to_string())?,
            filter_values: row.get(16).map_err(|e| e.to_string())?,
        })
    }
}

#[derive(Debug, Deserialize)]
pub struct CreateSessionRequest {
    pub exam_type: String,
    pub mode: Option<String>,
    pub subjects: Option<Vec<String>>,
    pub question_count: Option<i32>,
    pub duration_minutes: Option<i32>,
    pub filter_values: Option<serde_json::Value>,
}

#[derive(Debug, Serialize)]
pub struct SessionResponse {
    pub session: ExamSession,
    pub questions: Vec<SessionQuestion>,
}

#[derive(Debug, Serialize)]
pub struct SessionQuestion {
    pub id: String,
    pub question_text: String,
    pub options: Vec<String>,
    pub subject_name: Option<String>,
    pub topic_name: Option<String>,
    pub difficulty: String,
    pub user_answer: Option<String>,
    pub is_correct: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct SubmitAnswerRequest {
    pub question_id: String,
    pub selected_answer: String,
    pub time_spent_seconds: Option<i32>,
}

#[derive(Debug, Deserialize)]
pub struct SubmitAllRequest {
    pub answers: Vec<SubmitAnswerRequest>,
    pub time_spent_seconds: Option<i32>,
}

#[derive(Debug, Serialize)]
pub struct SessionResult {
    pub session: ExamSession,
    pub total_correct: i32,
    pub total_answered: i32,
    pub score: f64,
    pub by_subject: Vec<SubjectResult>,
    pub by_difficulty: Vec<DifficultyResult>,
    pub questions: Vec<ResultQuestion>,
}

#[derive(Debug, Serialize)]
pub struct ResultQuestion {
    pub id: String,
    pub question_text: String,
    pub options: Vec<String>,
    pub subject_name: Option<String>,
    pub topic_name: Option<String>,
    pub difficulty: String,
    pub correct_answer: String,
    pub explanation: Option<String>,
    pub user_answer: Option<String>,
    pub is_correct: Option<bool>,
}

impl FromRow for ResultQuestion {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            question_text: row.get(1).map_err(|e| e.to_string())?,
            options: {
                let raw: String = row.get(2).map_err(|e| e.to_string())?;
                super::parse_options(&raw)
            },
            correct_answer: row.get(3).map_err(|e| e.to_string())?,
            explanation: row.get(4).map_err(|e| e.to_string())?,
            difficulty: row.get(5).map_err(|e| e.to_string())?,
            subject_name: row.get(6).map_err(|e| e.to_string())?,
            topic_name: row.get(7).map_err(|e| e.to_string())?,
            user_answer: row.get(8).map_err(|e| e.to_string())?,
            is_correct: row.get::<Option<i64>>(9).map_err(|e| e.to_string())?.map(|v| v != 0),
        })
    }
}

#[derive(Debug, Serialize)]
pub struct SubjectResult {
    pub subject_name: String,
    pub correct: i64,
    pub total: i64,
    pub percentage: f64,
}

#[derive(Debug, Serialize)]
pub struct DifficultyResult {
    pub difficulty: String,
    pub correct: i64,
    pub total: i64,
    pub percentage: f64,
}

#[derive(Debug, Serialize)]
pub struct ExamAnswer {
    pub id: String,
    pub session_id: String,
    pub question_id: String,
    pub selected_answer: Option<String>,
    pub is_correct: Option<bool>,
    pub time_spent_seconds: Option<i32>,
    pub answered_at: NaiveDateTime,
}

impl FromRow for ExamAnswer {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            session_id: row.get(1).map_err(|e| e.to_string())?,
            question_id: row.get(2).map_err(|e| e.to_string())?,
            selected_answer: row.get(3).map_err(|e| e.to_string())?,
            is_correct: row.get::<Option<i64>>(4).map_err(|e| e.to_string())?.map(|v| v != 0),
            time_spent_seconds: row.get::<Option<i64>>(5).map_err(|e| e.to_string())?.map(|v| v as i32),
            answered_at: get_datetime(row, 6)?,
        })
    }
}

#[derive(Debug, Serialize)]
pub struct Bookmark {
    pub id: String,
    pub user_id: String,
    pub question_id: String,
    pub created_at: NaiveDateTime,
}

impl FromRow for Bookmark {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            user_id: row.get(1).map_err(|e| e.to_string())?,
            question_id: row.get(2).map_err(|e| e.to_string())?,
            created_at: get_datetime(row, 3)?,
        })
    }
}

#[derive(Debug, Deserialize)]
pub struct CreateBookmarkRequest {
    pub question_id: String,
}

#[derive(Debug, Serialize)]
pub struct BookmarkedQuestion {
    pub id: String,
    pub question_id: String,
    pub question_text: String,
    pub exam_type: String,
    pub subject_name: Option<String>,
    pub difficulty: String,
    pub created_at: NaiveDateTime,
}

impl FromRow for BookmarkedQuestion {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            question_id: row.get(1).map_err(|e| e.to_string())?,
            question_text: row.get(2).map_err(|e| e.to_string())?,
            exam_type: row.get(3).map_err(|e| e.to_string())?,
            subject_name: row.get(4).map_err(|e| e.to_string())?,
            difficulty: row.get(5).map_err(|e| e.to_string())?,
            created_at: get_datetime(row, 6)?,
        })
    }
}

#[derive(Debug, Serialize)]
pub struct UserStats {
    pub total_answered: i64,
    pub total_correct: i64,
    pub avg_score: f64,
    pub study_streak: i64,
    pub study_time_hours: f64,
    pub total_sessions: i64,
    pub bookmark_count: i64,
}

#[derive(Debug, Deserialize)]
pub struct ActivateRequest {
    pub key_code: String,
}

#[derive(Debug, Serialize)]
pub struct ActivationResponse {
    pub message: String,
    pub exam_type: Option<String>,
    pub activated_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Payment {
    pub id: String,
    pub user_id: String,
    pub amount: i64,
    pub currency: String,
    pub status: String,
    pub reference: String,
    pub payment_url: Option<String>,
    pub metadata: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

impl FromRow for Payment {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            user_id: row.get(1).map_err(|e| e.to_string())?,
            amount: row.get(2).map_err(|e| e.to_string())?,
            currency: row.get(3).map_err(|e| e.to_string())?,
            status: row.get(4).map_err(|e| e.to_string())?,
            reference: row.get(5).map_err(|e| e.to_string())?,
            payment_url: row.get(6).map_err(|e| e.to_string())?,
            metadata: row.get(7).map_err(|e| e.to_string())?,
            created_at: row.get(8).map_err(|e| e.to_string())?,
            updated_at: row.get(9).map_err(|e| e.to_string())?,
        })
    }
}

#[derive(Debug, Deserialize)]
pub struct InitPaymentRequest {
    pub amount: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct InitPaymentResponse {
    pub id: String,
    pub reference: String,
    pub amount: i64,
    pub currency: String,
    pub status: String,
    pub payment_url: String,
}

#[derive(Debug, Deserialize)]
pub struct VerifyPaymentRequest {
    pub reference: String,
}

#[derive(Debug, Serialize)]
pub struct VerifyPaymentResponse {
    pub id: String,
    pub reference: String,
    pub status: String,
    pub amount: i64,
    pub currency: String,
    pub activated: bool,
    pub message: String,
    pub key_code: Option<String>,
}

// ─── Offline packs / offline session sync (desktop offline exams) ────────────

/// Request body for `POST /auth/offline-packs`: downloads a random set of
/// questions (including correct answers) so a client can take the exam later
/// without a network connection.
#[derive(Debug, Deserialize)]
pub struct OfflinePackRequest {
    pub exam_type: String,
    pub mode: Option<String>,
    pub subjects: Option<Vec<String>>,
    pub question_count: Option<i32>,
    pub duration_minutes: Option<i32>,
    pub filter_values: Option<serde_json::Value>,
}

/// A question inside an offline pack — unlike `SessionQuestion` it carries
/// `correct_answer` + `explanation` so the client can grade locally.
#[derive(Debug, Serialize)]
pub struct OfflinePackQuestion {
    pub id: String,
    pub question_text: String,
    pub options: Vec<String>,
    pub subject_name: Option<String>,
    pub topic_name: Option<String>,
    pub difficulty: String,
    pub correct_answer: String,
    pub explanation: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct OfflinePack {
    pub pack_id: String,
    pub exam_type: String,
    pub mode: String,
    pub subjects: Vec<String>,
    pub question_count: i32,
    pub duration_minutes: i32,
    pub filter_values: Option<serde_json::Value>,
    /// Unix seconds (UTC) when the pack was generated.
    pub created_at: i64,
    pub questions: Vec<OfflinePackQuestion>,
}

#[derive(Debug, Deserialize)]
pub struct OfflineSyncAnswer {
    pub question_id: String,
    pub selected_answer: String,
    pub time_spent_seconds: Option<i32>,
}

/// Request body for `POST /auth/offline-sessions`: syncs an exam that was
/// started and completed on the client without a network connection. The
/// server re-grades every answer and returns a normal `SessionResult`, so
/// offline exams appear in history/stats like any other session.
#[derive(Debug, Deserialize)]
pub struct OfflineSyncRequest {
    /// Client-generated session id (uuid v4). Re-submitting the same id is
    /// idempotent — an already-completed session returns its stored result.
    pub session_id: String,
    pub exam_type: String,
    pub mode: Option<String>,
    pub subjects: Option<Vec<String>>,
    pub question_count: Option<i32>,
    pub duration_minutes: Option<i32>,
    pub filter_values: Option<serde_json::Value>,
    /// Question ids in the order they were presented (for review ordering).
    pub question_order: Option<Vec<String>>,
    pub answers: Vec<OfflineSyncAnswer>,
    /// Unix seconds (UTC) when the exam started / completed locally.
    pub started_at: i64,
    pub completed_at: Option<i64>,
    pub time_spent_seconds: Option<i32>,
}
