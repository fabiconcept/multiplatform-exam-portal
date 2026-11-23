use chrono::NaiveDateTime;
use serde::{Deserialize, Serialize};
use libsql::Row;

use crate::database::{FromRow, get_datetime};
use super::{parse_options, resolve_options, validate_correct_answer};

#[derive(Debug, Deserialize)]
pub struct AdminLoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Serialize)]
pub struct AdminResponse {
    pub id: String,
    pub name: String,
    pub email: String,
    pub role: String,
    pub is_active: bool,
}

impl From<super::user::User> for AdminResponse {
    fn from(user: super::user::User) -> Self {
        Self {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            is_active: user.is_active,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct PaginationParams {
    pub page: Option<u32>,
    pub limit: Option<u32>,
    pub search: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ListUsersParams {
    pub page: Option<u32>,
    pub limit: Option<u32>,
    pub search: Option<String>,
    pub role: Option<String>,
    pub is_active: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct UpdateUserRequest {
    pub name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub school: Option<String>,
    pub target_exam: Option<String>,
    pub target_score: Option<String>,
    pub role: Option<String>,
    pub is_active: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct UserListResponse {
    pub users: Vec<super::user::UserResponse>,
    pub total: i64,
    pub page: u32,
    pub limit: u32,
}

#[derive(Debug, Deserialize)]
pub struct GenerateKeysRequest {
    pub exam_type: String,
    pub count: Option<u32>,
    pub expires_at: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ActivationKey {
    pub id: String,
    pub key_code: String,
    pub exam_type: String,
    pub max_uses: i32,
    pub used_count: i32,
    pub created_by: String,
    pub created_at: NaiveDateTime,
    pub expires_at: Option<NaiveDateTime>,
    pub is_active: bool,
}

impl FromRow for ActivationKey {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            key_code: row.get(1).map_err(|e| e.to_string())?,
            exam_type: row.get(2).map_err(|e| e.to_string())?,
            max_uses: { let v: i64 = row.get(3).map_err(|e| e.to_string())?; v as i32 },
            used_count: { let v: i64 = row.get(4).map_err(|e| e.to_string())?; v as i32 },
            created_by: row.get(5).map_err(|e| e.to_string())?,
            created_at: get_datetime(row, 6)?,
            expires_at: {
                let val: Result<Option<String>, _> = row.get(7);
                match val {
                    Ok(Some(s)) => Some(crate::database::parse_naive_datetime(&s)?),
                    _ => None,
                }
            },
            is_active: {
                let val: i64 = row.get(8).map_err(|e| e.to_string())?;
                val != 0
            },
        })
    }
}

#[derive(Debug, Serialize)]
pub struct KeyListResponse {
    pub keys: Vec<ActivationKey>,
    pub total: i64,
    pub page: u32,
    pub limit: u32,
}

#[derive(Debug, Serialize)]
pub struct KeyStatsResponse {
    pub total: i64,
    pub used: i64,
    pub unused: i64,
    pub expired: i64,
}

#[derive(Debug, Deserialize)]
pub struct CreateExamRequest {
    pub name: String,
    pub description: Option<String>,
    pub total_questions: Option<i32>,
    pub time_limit_minutes: Option<i32>,
    pub min_subjects: Option<i32>,
    pub max_subjects: Option<i32>,
    pub icon_url: Option<String>,
    pub filters: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateExamRequest {
    pub name: Option<String>,
    pub description: Option<String>,
    pub total_questions: Option<i32>,
    pub time_limit_minutes: Option<i32>,
    pub min_subjects: Option<i32>,
    pub max_subjects: Option<i32>,
    pub is_active: Option<bool>,
    pub icon_url: Option<String>,
    pub filters: Option<Vec<String>>,
}

#[derive(Debug, Serialize)]
pub struct Exam {
    pub id: String,
    pub name: String,
    pub slug: String,
    pub description: Option<String>,
    pub total_questions: i32,
    pub time_limit_minutes: i32,
    pub min_subjects: i32,
    pub max_subjects: i32,
    pub is_active: bool,
    pub icon_url: Option<String>,
    pub filters: Option<String>,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

impl FromRow for Exam {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            name: row.get(1).map_err(|e| e.to_string())?,
            slug: row.get(2).map_err(|e| e.to_string())?,
            description: row.get(3).map_err(|e| e.to_string())?,
            total_questions: { let v: i64 = row.get(4).map_err(|e| e.to_string())?; v as i32 },
            time_limit_minutes: { let v: i64 = row.get(5).map_err(|e| e.to_string())?; v as i32 },
            min_subjects: { let v: i64 = row.get(6).map_err(|e| e.to_string())?; v as i32 },
            max_subjects: { let v: i64 = row.get(7).map_err(|e| e.to_string())?; v as i32 },
            is_active: { let v: i64 = row.get(8).map_err(|e| e.to_string())?; v != 0 },
            icon_url: row.get(9).map_err(|e| e.to_string())?,
            filters: row.get(10).map_err(|e| e.to_string())?,
            created_at: get_datetime(row, 11)?,
            updated_at: get_datetime(row, 12)?,
        })
    }
}

#[derive(Debug, Serialize)]
pub struct ExamWithCounts {
    pub id: String,
    pub name: String,
    pub slug: String,
    pub description: Option<String>,
    pub total_questions: i32,
    pub time_limit_minutes: i32,
    pub min_subjects: i32,
    pub max_subjects: i32,
    pub is_active: bool,
    pub icon_url: Option<String>,
    pub filters: Option<String>,
    pub created_at: NaiveDateTime,
    pub subject_count: i64,
    pub question_count: i64,
}

impl FromRow for ExamWithCounts {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            name: row.get(1).map_err(|e| e.to_string())?,
            slug: row.get(2).map_err(|e| e.to_string())?,
            description: row.get(3).map_err(|e| e.to_string())?,
            total_questions: { let v: i64 = row.get(4).map_err(|e| e.to_string())?; v as i32 },
            time_limit_minutes: { let v: i64 = row.get(5).map_err(|e| e.to_string())?; v as i32 },
            min_subjects: { let v: i64 = row.get(6).map_err(|e| e.to_string())?; v as i32 },
            max_subjects: { let v: i64 = row.get(7).map_err(|e| e.to_string())?; v as i32 },
            is_active: { let v: i64 = row.get(8).map_err(|e| e.to_string())?; v != 0 },
            icon_url: row.get(9).map_err(|e| e.to_string())?,
            filters: row.get(10).map_err(|e| e.to_string())?,
            created_at: get_datetime(row, 11)?,
            subject_count: row.get(12).map_err(|e| e.to_string())?,
            question_count: row.get(13).map_err(|e| e.to_string())?,
        })
    }
}

#[derive(Debug, Deserialize)]
pub struct CreateSubjectRequest {
    pub name: String,
    pub description: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct Subject {
    pub id: String,
    pub exam_id: String,
    pub name: String,
    pub slug: String,
    pub description: Option<String>,
    pub is_active: bool,
    pub created_at: NaiveDateTime,
}

impl FromRow for Subject {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            exam_id: row.get(1).map_err(|e| e.to_string())?,
            name: row.get(2).map_err(|e| e.to_string())?,
            slug: row.get(3).map_err(|e| e.to_string())?,
            description: row.get(4).map_err(|e| e.to_string())?,
            is_active: { let v: i64 = row.get(5).map_err(|e| e.to_string())?; v != 0 },
            created_at: get_datetime(row, 6)?,
        })
    }
}

/// Public subject row with its live active-question count, so clients can
/// show real per-subject availability during exam setup.
#[derive(Debug, Serialize)]
pub struct SubjectWithCount {
    pub id: String,
    pub exam_id: String,
    pub name: String,
    pub slug: String,
    pub description: Option<String>,
    pub is_active: bool,
    pub created_at: NaiveDateTime,
    pub question_count: i64,
}

impl FromRow for SubjectWithCount {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            exam_id: row.get(1).map_err(|e| e.to_string())?,
            name: row.get(2).map_err(|e| e.to_string())?,
            slug: row.get(3).map_err(|e| e.to_string())?,
            description: row.get(4).map_err(|e| e.to_string())?,
            is_active: { let v: i64 = row.get(5).map_err(|e| e.to_string())?; v != 0 },
            created_at: get_datetime(row, 6)?,
            question_count: row.get(7).map_err(|e| e.to_string())?,
        })
    }
}

#[derive(Debug, Deserialize)]
pub struct CreateTopicRequest {
    pub name: String,
}

#[derive(Debug, Serialize)]
pub struct Topic {
    pub id: String,
    pub subject_id: String,
    pub name: String,
    pub slug: String,
    pub is_active: bool,
    pub created_at: NaiveDateTime,
}

impl FromRow for Topic {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            subject_id: row.get(1).map_err(|e| e.to_string())?,
            name: row.get(2).map_err(|e| e.to_string())?,
            slug: row.get(3).map_err(|e| e.to_string())?,
            is_active: { let v: i64 = row.get(4).map_err(|e| e.to_string())?; v != 0 },
            created_at: get_datetime(row, 5)?,
        })
    }
}

#[derive(Debug, Deserialize)]
pub struct CreateQuestionRequest {
    pub subject_id: String,
    pub topic_id: Option<String>,
    pub exam_type: String,
    pub question_text: String,
    /// Ordered options, e.g. `["...","...","...","...","..."]` (2..=MAX_OPTIONS).
    #[serde(default)]
    pub options: Option<Vec<String>>,
    #[serde(default)]
    pub option_a: Option<String>,
    #[serde(default)]
    pub option_b: Option<String>,
    #[serde(default)]
    pub option_c: Option<String>,
    #[serde(default)]
    pub option_d: Option<String>,
    #[serde(default)]
    pub option_e: Option<String>,
    #[serde(default)]
    pub option_f: Option<String>,
    pub correct_answer: String,
    pub explanation: Option<String>,
    pub difficulty: Option<String>,
    pub year: Option<String>,
    pub year_of_study: Option<String>,
}

impl CreateQuestionRequest {
    pub fn resolved_options(&self) -> Result<Vec<String>, String> {
        resolve_options(
            self.options.clone(),
            [
                self.option_a.as_deref(),
                self.option_b.as_deref(),
                self.option_c.as_deref(),
                self.option_d.as_deref(),
                self.option_e.as_deref(),
                self.option_f.as_deref(),
            ],
        )
    }
}

#[derive(Debug, Deserialize)]
pub struct UpdateQuestionRequest {
    pub subject_id: Option<String>,
    pub topic_id: Option<String>,
    pub exam_type: Option<String>,
    pub question_text: Option<String>,
    #[serde(default)]
    pub options: Option<Vec<String>>,
    #[serde(default)]
    pub option_a: Option<String>,
    #[serde(default)]
    pub option_b: Option<String>,
    #[serde(default)]
    pub option_c: Option<String>,
    #[serde(default)]
    pub option_d: Option<String>,
    #[serde(default)]
    pub option_e: Option<String>,
    #[serde(default)]
    pub option_f: Option<String>,
    pub correct_answer: Option<String>,
    pub explanation: Option<String>,
    pub difficulty: Option<String>,
    pub is_active: Option<bool>,
    pub year: Option<String>,
    pub year_of_study: Option<String>,
}

impl UpdateQuestionRequest {
    /// Resolves the options list to write, if the request supplies new options.
    pub fn resolved_options(&self) -> Result<Option<Vec<String>>, String> {
        let has_options = self.options.is_some()
            || self.option_a.is_some()
            || self.option_b.is_some()
            || self.option_c.is_some()
            || self.option_d.is_some()
            || self.option_e.is_some()
            || self.option_f.is_some();
        if !has_options {
            return Ok(None);
        }
        let opts = resolve_options(
            self.options.clone(),
            [
                self.option_a.as_deref(),
                self.option_b.as_deref(),
                self.option_c.as_deref(),
                self.option_d.as_deref(),
                self.option_e.as_deref(),
                self.option_f.as_deref(),
            ],
        )?;
        Ok(Some(opts))
    }
}

#[derive(Debug, Serialize)]
pub struct Question {
    pub id: String,
    pub subject_id: String,
    pub topic_id: Option<String>,
    pub exam_type: String,
    pub question_text: String,
    pub options: Vec<String>,
    pub correct_answer: String,
    pub explanation: Option<String>,
    pub difficulty: String,
    pub is_active: bool,
    pub year: Option<String>,
    pub year_of_study: Option<String>,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

/// Canonical column order used by every `Question` SELECT.
pub const QUESTION_SELECT_COLUMNS: &str = "id, subject_id, topic_id, exam_type, question_text, options, correct_answer, explanation, difficulty, is_active, year, year_of_study, created_at, updated_at";

impl FromRow for Question {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            subject_id: row.get(1).map_err(|e| e.to_string())?,
            topic_id: row.get(2).map_err(|e| e.to_string())?,
            exam_type: row.get(3).map_err(|e| e.to_string())?,
            question_text: row.get(4).map_err(|e| e.to_string())?,
            options: {
                let raw: String = row.get(5).map_err(|e| e.to_string())?;
                parse_options(&raw)
            },
            correct_answer: row.get(6).map_err(|e| e.to_string())?,
            explanation: row.get(7).map_err(|e| e.to_string())?,
            difficulty: row.get(8).map_err(|e| e.to_string())?,
            is_active: { let v: i64 = row.get(9).map_err(|e| e.to_string())?; v != 0 },
            year: row.get(10).map_err(|e| e.to_string())?,
            year_of_study: row.get(11).map_err(|e| e.to_string())?,
            created_at: get_datetime(row, 12)?,
            updated_at: get_datetime(row, 13)?,
        })
    }
}

#[derive(Debug, Serialize)]
pub struct QuestionListResponse {
    pub questions: Vec<Question>,
    pub total: i64,
    pub page: u32,
    pub limit: u32,
}

#[derive(Debug, Serialize)]
pub struct ImportResult {
    pub total: u32,
    pub success: u32,
    pub failed: u32,
    pub errors: Vec<ImportError>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ImportError {
    pub row: u32,
    pub reason: String,
}

#[derive(Debug, Deserialize)]
pub struct ImportQuestionsRequest {
    pub questions: Vec<ImportQuestionItem>,
}

#[derive(Debug, Deserialize)]
pub struct ImportQuestionItem {
    pub exam_type: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub topic: Option<String>,
    pub question_text: String,
    /// Ordered options (preferred import shape).
    #[serde(default)]
    pub options: Option<Vec<String>>,
    #[serde(default)]
    pub option_a: Option<String>,
    #[serde(default)]
    pub option_b: Option<String>,
    #[serde(default)]
    pub option_c: Option<String>,
    #[serde(default)]
    pub option_d: Option<String>,
    #[serde(default)]
    pub option_e: Option<String>,
    #[serde(default)]
    pub option_f: Option<String>,
    pub correct_answer: String,
    #[serde(default)]
    pub explanation: Option<String>,
    #[serde(default = "default_difficulty")]
    pub difficulty: String,
    #[serde(default)]
    pub year: Option<String>,
    #[serde(default)]
    pub year_of_study: Option<String>,
}

fn default_difficulty() -> String {
    "medium".to_string()
}

impl ImportQuestionItem {
    pub fn resolved_options(&self) -> Result<Vec<String>, String> {
        resolve_options(
            self.options.clone(),
            [
                self.option_a.as_deref(),
                self.option_b.as_deref(),
                self.option_c.as_deref(),
                self.option_d.as_deref(),
                self.option_e.as_deref(),
                self.option_f.as_deref(),
            ],
        )
    }

    pub fn validate(&self, row: usize) -> Result<Vec<String>, String> {
        if self.exam_type.trim().is_empty() {
            return Err(format!("Row {}: exam_type is required", row));
        }
        if self.question_text.trim().is_empty() {
            return Err(format!("Row {}: question_text is required", row));
        }
        let options = self.resolved_options().map_err(|e| format!("Row {}: {}", row, e))?;
        validate_correct_answer(&self.correct_answer, &options)
            .map_err(|e| format!("Row {}: {}", row, e))?;
        let diff = self.difficulty.trim().to_lowercase();
        if diff != "easy" && diff != "medium" && diff != "hard" {
            return Err(format!("Row {}: difficulty must be easy, medium, or hard (got '{}')", row, self.difficulty));
        }
        Ok(options)
    }
}

#[derive(Debug, Deserialize)]
pub struct ImportCsvRequest {
    pub csv: String,
}

#[derive(Debug, Serialize)]
pub struct DashboardStats {
    pub total_users: i64,
    pub new_users_today: i64,
    pub new_users_week: i64,
    pub total_questions: i64,
    pub total_exams: i64,
    pub total_keys: i64,
    pub used_keys: i64,
    pub active_users: i64,
    pub total_revenue: i64,
    pub successful_payments: i64,
    pub pending_payments: i64,
    pub revenue_today: i64,
}

#[derive(Debug, Serialize)]
pub struct AuditLogEntry {
    pub id: String,
    pub admin_id: String,
    pub admin_email: String,
    pub action: String,
    pub target_type: String,
    pub target_id: Option<String>,
    pub details: Option<String>,
    pub ip_address: Option<String>,
    pub created_at: NaiveDateTime,
}

impl FromRow for AuditLogEntry {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            admin_id: row.get(1).map_err(|e| e.to_string())?,
            admin_email: row.get(2).map_err(|e| e.to_string())?,
            action: row.get(3).map_err(|e| e.to_string())?,
            target_type: row.get(4).map_err(|e| e.to_string())?,
            target_id: row.get(5).map_err(|e| e.to_string())?,
            details: row.get(6).map_err(|e| e.to_string())?,
            ip_address: row.get(7).map_err(|e| e.to_string())?,
            created_at: get_datetime(row, 8)?,
        })
    }
}

#[derive(Debug, Serialize)]
pub struct AuditLogResponse {
    pub entries: Vec<AuditLogEntry>,
    pub total: i64,
    pub page: u32,
    pub limit: u32,
}

#[derive(Debug, Deserialize)]
pub struct AuditLogParams {
    pub page: Option<u32>,
    pub limit: Option<u32>,
    pub admin_id: Option<String>,
    pub action: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct QuestionParams {
    pub page: Option<u32>,
    pub limit: Option<u32>,
    pub exam_type: Option<String>,
    pub subject_id: Option<String>,
    pub difficulty: Option<String>,
    pub year: Option<String>,
    pub year_of_study: Option<String>,
    pub search: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct QuestionStats {
    pub total: i64,
    pub by_exam: Vec<ExamQuestionCount>,
    pub by_difficulty: Vec<DifficultyCount>,
}

#[derive(Debug, Serialize)]
pub struct ExamQuestionCount {
    pub exam_type: String,
    pub count: i64,
}

impl FromRow for ExamQuestionCount {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            exam_type: row.get(0).map_err(|e| e.to_string())?,
            count: row.get(1).map_err(|e| e.to_string())?,
        })
    }
}

#[derive(Debug, Serialize)]
pub struct DifficultyCount {
    pub difficulty: String,
    pub count: i64,
}

impl FromRow for DifficultyCount {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok(Self {
            difficulty: row.get(0).map_err(|e| e.to_string())?,
            count: row.get(1).map_err(|e| e.to_string())?,
        })
    }
}
