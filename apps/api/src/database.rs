use libsql::{Builder, Connection, Database as LibSqlDb, Row};
use libsql::params::IntoParams;
use std::env;
use std::sync::Arc;

pub struct Database {
    conn: Arc<Connection>,
    _db: Arc<LibSqlDb>,
}

impl Clone for Database {
    fn clone(&self) -> Self {
        Self {
            conn: Arc::clone(&self.conn),
            _db: Arc::clone(&self._db),
        }
    }
}

pub trait FromRow: Sized {
    fn from_row(row: &Row) -> Result<Self, String>;
}

impl Database {
    pub async fn new() -> Self {
        let url = env::var("TURSO_DATABASE_URL").unwrap_or_default();
        let token = env::var("TURSO_AUTH_TOKEN").unwrap_or_default();

        // Local dev fallback: when no Turso auth token is configured, run
        // against a local SQLite file instead of the remote Turso database.
        let db = if token.trim().is_empty() {
            let path = env::var("LOCAL_DB_PATH").unwrap_or_else(|_| "./exam_scholars.db".into());
            log::warn!(
                "TURSO_AUTH_TOKEN not set — using local database file {}",
                path
            );
            Builder::new_local(&path)
                .build()
                .await
                .expect("Failed to open local database")
        } else {
            if url.trim().is_empty() {
                panic!("TURSO_AUTH_TOKEN is set but TURSO_DATABASE_URL is empty");
            }
            Builder::new_remote(url, token)
                .build()
                .await
                .expect("Failed to connect to Turso")
        };

        let conn = db.connect().expect("Failed to connect to database");

        Self { conn: Arc::new(conn), _db: Arc::new(db) }
    }

    pub async fn run_migrations(&self, migrations_dir: &str) {
        let mut entries: Vec<_> = std::fs::read_dir(migrations_dir)
            .expect("Failed to read migrations directory")
            .filter_map(|e| e.ok())
            .filter(|e| e.path().extension().map_or(false, |ext| ext == "sql"))
            .collect();

        entries.sort_by_key(|e| e.file_name());

        // Applied migrations are recorded so non-idempotent migrations (table
        // rebuilds, data backfills) run exactly once per database.
        let _ = self
            .conn
            .execute_batch(
                "CREATE TABLE IF NOT EXISTS _migrations (
                    name TEXT PRIMARY KEY NOT NULL,
                    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                )",
            )
            .await;

        for entry in entries {
            let file_name = entry.file_name().to_string_lossy().to_string();
            let raw = std::fs::read_to_string(entry.path())
                .expect(&format!("Failed to read migration: {:?}", entry.file_name()));
            // Strip sqlite3 CLI dot-commands (e.g. `.bail on`) — they are not
            // valid SQL for libsql's execute_batch.
            let sql: String = raw
                .lines()
                .filter(|l| !l.trim_start().starts_with('.'))
                .collect::<Vec<_>>()
                .join("\n");

            // Skip files that contain no executable statements (comment-only notes).
            if sql
                .lines()
                .all(|l| l.trim().is_empty() || l.trim().starts_with("--"))
            {
                continue;
            }

            let already_applied = match self
                .conn
                .query("SELECT 1 FROM _migrations WHERE name = ?", [file_name.clone()])
                .await
            {
                Ok(mut rows) => rows.next().await.ok().flatten().is_some(),
                Err(_) => false,
            };
            if already_applied {
                continue;
            }

            match self.conn.execute_batch(&sql).await {
                Ok(_) => {
                    let _ = self
                        .conn
                        .execute("INSERT OR IGNORE INTO _migrations (name) VALUES (?)", [file_name])
                        .await;
                }
                Err(e) => {
                    // A failed batch may have left an explicit transaction open
                    // (e.g. migration 021 wraps its table swap in BEGIN/COMMIT).
                    // Roll it back so later migrations don't run inside it.
                    let _ = self.conn.execute_batch("ROLLBACK").await;

                    let msg = e.to_string();
                    if msg.contains("duplicate column name")
                        || msg.contains("index already exists")
                        || msg.contains("already exists")
                    {
                        let _ = self
                            .conn
                            .execute(
                                "INSERT OR IGNORE INTO _migrations (name) VALUES (?)",
                                [file_name],
                            )
                            .await;
                        continue;
                    }
                    log::warn!("Migration {:?} warning: {}", entry.file_name(), e);
                }
            }
        }

        log::info!("Migrations completed");
    }

    pub async fn execute(&self, sql: &str, params: impl IntoParams) -> Result<u64, String> {
        let changes = self.conn.execute(sql, params).await.map_err(|e| e.to_string())?;
        Ok(changes as u64)
    }

    pub async fn fetch_one<T: FromRow>(&self, sql: &str, params: impl IntoParams) -> Result<T, String> {
        let mut rows = self.conn.query(sql, params).await.map_err(|e| e.to_string())?;
        let row = rows.next().await.map_err(|e| e.to_string())?.ok_or("No rows returned".to_string())?;
        T::from_row(&row)
    }

    pub async fn fetch_optional<T: FromRow>(&self, sql: &str, params: impl IntoParams) -> Result<Option<T>, String> {
        let mut rows = self.conn.query(sql, params).await.map_err(|e| e.to_string())?;
        match rows.next().await.map_err(|e| e.to_string())? {
            Some(row) => Ok(Some(T::from_row(&row)?)),
            None => Ok(None),
        }
    }

    pub async fn fetch_all<T: FromRow>(&self, sql: &str, params: impl IntoParams) -> Result<Vec<T>, String> {
        let mut rows = self.conn.query(sql, params).await.map_err(|e| e.to_string())?;
        let mut result = Vec::new();
        while let Some(row) = rows.next().await.map_err(|e| e.to_string())? {
            result.push(T::from_row(&row)?);
        }
        Ok(result)
    }

    pub async fn fetch_scalar<T: FromRowScalar>(&self, sql: &str, params: impl IntoParams) -> Result<T, String> {
        let mut rows = self.conn.query(sql, params).await.map_err(|e| e.to_string())?;
        let row = rows.next().await.map_err(|e| e.to_string())?.ok_or("No rows returned".to_string())?;
        T::from_row_scalar(&row)
    }
}

pub trait FromRowScalar: Sized {
    fn from_row_scalar(row: &Row) -> Result<Self, String>;
}

impl FromRowScalar for i64 {
    fn from_row_scalar(row: &Row) -> Result<Self, String> {
        row.get(0).map_err(|e| e.to_string())
    }
}

impl FromRowScalar for i32 {
    fn from_row_scalar(row: &Row) -> Result<Self, String> {
        let val: i64 = row.get(0).map_err(|e| e.to_string())?;
        Ok(val as i32)
    }
}

impl FromRowScalar for f64 {
    fn from_row_scalar(row: &Row) -> Result<Self, String> {
        row.get(0).map_err(|e| e.to_string())
    }
}

impl FromRowScalar for String {
    fn from_row_scalar(row: &Row) -> Result<Self, String> {
        row.get(0).map_err(|e| e.to_string())
    }
}

impl FromRowScalar for bool {
    fn from_row_scalar(row: &Row) -> Result<Self, String> {
        let val: i64 = row.get(0).map_err(|e| e.to_string())?;
        Ok(val != 0)
    }
}

pub fn opt_str(s: Option<String>) -> libsql::Value {
    match s {
        Some(s) => libsql::Value::Text(s),
        None => libsql::Value::Null,
    }
}

pub fn opt_bool(s: Option<bool>) -> libsql::Value {
    match s {
        Some(b) => libsql::Value::Integer(b as i64),
        None => libsql::Value::Null,
    }
}

pub fn opt_i32(s: Option<i32>) -> libsql::Value {
    match s {
        Some(i) => libsql::Value::Integer(i as i64),
        None => libsql::Value::Null,
    }
}

pub fn opt_str_ref(s: Option<&str>) -> libsql::Value {
    match s {
        Some(s) => libsql::Value::Text(s.to_string()),
        None => libsql::Value::Null,
    }
}

pub fn parse_naive_datetime(s: &str) -> Result<chrono::NaiveDateTime, String> {
    use chrono::NaiveDateTime;
    NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S")
        .or_else(|_| NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M:%S"))
        .or_else(|_| NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S%.f"))
        .or_else(|_| NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M:%S%.f"))
        .map_err(|e| format!("Failed to parse datetime '{}': {}", s, e))
}

pub fn get_datetime(row: &Row, idx: usize) -> Result<chrono::NaiveDateTime, String> {
    let idx_i32 = idx as i32;
    let val: Result<String, _> = row.get(idx_i32);
    match val {
        Ok(s) => parse_naive_datetime(&s),
        Err(_) => {
            let val: Result<i64, _> = row.get(idx_i32);
            match val {
                Ok(ts) => chrono::NaiveDateTime::from_timestamp_opt(ts, 0)
                    .ok_or_else(|| format!("Invalid timestamp: {}", ts)),
                Err(e) => Err(format!("Failed to get datetime at {}: {}", idx, e)),
            }
        }
    }
}

pub fn get_optional_datetime(row: &Row, idx: usize) -> Result<Option<chrono::NaiveDateTime>, String> {
    let idx_i32 = idx as i32;
    let val: Result<Option<String>, _> = row.get(idx_i32);
    match val {
        Ok(Some(s)) => Ok(Some(parse_naive_datetime(&s)?)),
        Ok(None) => Ok(None),
        Err(_) => {
            let val: Result<Option<i64>, _> = row.get(idx_i32);
            match val {
                Ok(Some(ts)) => Ok(chrono::NaiveDateTime::from_timestamp_opt(ts, 0)),
                Ok(None) => Ok(None),
                Err(e) => Err(format!("Failed to get optional datetime at {}: {}", idx, e)),
            }
        }
    }
}

impl FromRow for (String, String) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((
            row.get(0).map_err(|e| e.to_string())?,
            row.get(1).map_err(|e| e.to_string())?,
        ))
    }
}

impl FromRow for (String, i64, i64) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((
            row.get(0).map_err(|e| e.to_string())?,
            row.get(1).map_err(|e| e.to_string())?,
            row.get(2).map_err(|e| e.to_string())?,
        ))
    }
}

impl FromRow for (String, i64, f64) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((
            row.get(0).map_err(|e| e.to_string())?,
            row.get(1).map_err(|e| e.to_string())?,
            row.get(2).map_err(|e| e.to_string())?,
        ))
    }
}

impl FromRow for (i64, Option<i64>) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((
            row.get(0).map_err(|e| e.to_string())?,
            row.get(1).map_err(|e| e.to_string())?,
        ))
    }
}

impl FromRow for (i64, Option<String>) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((
            row.get(0).map_err(|e| e.to_string())?,
            row.get(1).map_err(|e| e.to_string())?,
        ))
    }
}

impl FromRow for (i32, Option<String>) {
    fn from_row(row: &Row) -> Result<Self, String> {
        let val: i64 = row.get(0).map_err(|e| e.to_string())?;
        Ok((
            val as i32,
            row.get(1).map_err(|e| e.to_string())?,
        ))
    }
}

impl FromRow for (Option<String>,) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((row.get(0).map_err(|e| e.to_string())?,))
    }
}

impl FromRow for (String, bool) {
    fn from_row(row: &Row) -> Result<Self, String> {
        let id: String = row.get(0).map_err(|e| e.to_string())?;
        let val: i64 = row.get(1).map_err(|e| e.to_string())?;
        Ok((id, val != 0))
    }
}

impl FromRow for (String, String, bool) {
    fn from_row(row: &Row) -> Result<Self, String> {
        let a: String = row.get(0).map_err(|e| e.to_string())?;
        let b: String = row.get(1).map_err(|e| e.to_string())?;
        let val: i64 = row.get(2).map_err(|e| e.to_string())?;
        Ok((a, b, val != 0))
    }
}

impl FromRow for (i32,) {
    fn from_row(row: &Row) -> Result<Self, String> {
        let val: i64 = row.get(0).map_err(|e| e.to_string())?;
        Ok((val as i32,))
    }
}

impl FromRow for (i64,) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((row.get(0).map_err(|e| e.to_string())?,))
    }
}

impl FromRow for (String,) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((row.get(0).map_err(|e| e.to_string())?,))
    }
}

impl FromRow for (bool,) {
    fn from_row(row: &Row) -> Result<Self, String> {
        let val: i64 = row.get(0).map_err(|e| e.to_string())?;
        Ok((val != 0,))
    }
}

impl FromRow for (Option<i64>,) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((row.get(0).map_err(|e| e.to_string())?,))
    }
}

impl FromRow for (Option<f64>,) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((row.get(0).map_err(|e| e.to_string())?,))
    }
}

impl FromRow for (String, String, String) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((
            row.get(0).map_err(|e| e.to_string())?,
            row.get(1).map_err(|e| e.to_string())?,
            row.get(2).map_err(|e| e.to_string())?,
        ))
    }
}

impl FromRow for (String, String, String, String) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((
            row.get(0).map_err(|e| e.to_string())?,
            row.get(1).map_err(|e| e.to_string())?,
            row.get(2).map_err(|e| e.to_string())?,
            row.get(3).map_err(|e| e.to_string())?,
        ))
    }
}

impl FromRow for (String, String, String, String, i64, String, String, String, String, String) {
    fn from_row(row: &Row) -> Result<Self, String> {
        Ok((
            row.get(0).map_err(|e| e.to_string())?,
            row.get(1).map_err(|e| e.to_string())?,
            row.get(2).map_err(|e| e.to_string())?,
            row.get(3).map_err(|e| e.to_string())?,
            row.get(4).map_err(|e| e.to_string())?,
            row.get(5).map_err(|e| e.to_string())?,
            row.get(6).map_err(|e| e.to_string())?,
            row.get(7).map_err(|e| e.to_string())?,
            row.get(8).map_err(|e| e.to_string())?,
            row.get(9).map_err(|e| e.to_string())?,
        ))
    }
}
