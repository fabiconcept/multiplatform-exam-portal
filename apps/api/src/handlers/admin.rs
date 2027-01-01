use actix_web::{web, HttpRequest, HttpResponse};
use bcrypt::{hash, verify, DEFAULT_COST};
use chrono::Utc;
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header};
use rand::Rng;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::models::admin::*;
use crate::models::{User, UserResponse, normalize_options, options_to_json, validate_correct_answer};
use crate::AppState;
use crate::database::{opt_str, opt_bool, opt_i32};

fn naive_dt_str(dt: chrono::NaiveDateTime) -> String {
    dt.format("%Y-%m-%d %H:%M:%S").to_string()
}

// ---------------------------------------------------------------------------
// Helper functions
// ---------------------------------------------------------------------------

fn extract_admin_id(req: &HttpRequest, secret: &str) -> Option<String> {
    let auth_header = req.headers().get("Authorization")?;
    let token = auth_header.to_str().ok()?.strip_prefix("Bearer ")?;
    let token_data = decode::<crate::models::Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &crate::middleware::auth::hs256_validation(),
    )
    .ok()?;
    Some(token_data.claims.sub)
}

async fn require_admin(req: &HttpRequest, data: &web::Data<AppState>) -> Result<String, HttpResponse> {
    let user_id = extract_admin_id(req, &data.config.jwt_secret)
        .ok_or_else(|| HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})))?;

    let user = data.db.fetch_optional::<User>(
        "SELECT * FROM users WHERE id = ? AND is_active = 1",
        libsql::params![user_id.clone()],
    )
    .await
    .map_err(|_| HttpResponse::InternalServerError().json(serde_json::json!({"error": "Internal server error"})))?;

    match user {
        Some(u) if u.role == "admin" || u.role == "super_admin" => Ok(user_id),
        Some(_) => Err(HttpResponse::Forbidden().json(serde_json::json!({"error": "Admin access required"}))),
        None => Err(HttpResponse::Unauthorized().json(serde_json::json!({"error": "Invalid token"}))),
    }
}

fn create_token(user_id: &str, secret: &str, expires_in: i64) -> String {
    let claims = crate::models::Claims {
        sub: user_id.to_string(),
        exp: (Utc::now().timestamp() + expires_in) as usize,
    };
    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .unwrap()
}

async fn log_audit(
    db: &crate::database::Database,
    admin_id: &str,
    admin_email: &str,
    action: &str,
    target_type: &str,
    target_id: Option<&str>,
    details: Option<&str>,
    ip_address: Option<&str>,
) {
    let id = Uuid::new_v4().to_string();
    let now = naive_dt_str(Utc::now().naive_utc());
    let _ = db.execute(
        "INSERT INTO admin_audit_log (id, admin_id, admin_email, action, target_type, target_id, details, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        libsql::params![id, admin_id, admin_email, action, target_type, opt_str(target_id.map(|s| s.to_string())), opt_str(details.map(|s| s.to_string())), opt_str(ip_address.map(|s| s.to_string())), now],
    )
    .await;
}

fn generate_key_code() -> String {
    let mut rng = rand::thread_rng();
    (0..16)
        .map(|_| {
            let idx = rng.gen_range(0..36);
            if idx < 10 {
                (b'0' + idx) as char
            } else {
                (b'A' + idx - 10) as char
            }
        })
        .collect()
}

fn slugify(text: &str) -> String {
    let lower = text.to_lowercase();
    let slug: String = lower
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == ' ' || c == '-' {
                c
            } else {
                ' '
            }
        })
        .collect();
    slug.split_whitespace()
        .collect::<Vec<&str>>()
        .join("-")
}

fn get_ip(req: &HttpRequest) -> Option<String> {
    req.headers()
        .get("X-Forwarded-For")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(',').next())
        .map(|v| v.trim().to_string())
        .or_else(|| {
            req.peer_addr()
                .map(|addr| addr.to_string())
        })
}

// ---------------------------------------------------------------------------
// 1. Admin login
// ---------------------------------------------------------------------------

pub async fn admin_login(
    data: web::Data<AppState>,
    body: web::Json<AdminLoginRequest>,
) -> HttpResponse {
    let user = data.db.fetch_optional::<User>(
        "SELECT * FROM users WHERE email = ?",
        libsql::params![body.email.clone()],
    )
    .await;

    match user {
        Ok(Some(user)) => {
            if !verify(&body.password, &user.password_hash).unwrap_or(false) {
                return HttpResponse::Unauthorized().json(serde_json::json!({
                    "error": "Invalid email or password"
                }));
            }
            if user.role != "admin" && user.role != "super_admin" {
                return HttpResponse::Forbidden().json(serde_json::json!({
                    "error": "Access denied. Admin privileges required."
                }));
            }
            let token = create_token(&user.id, &data.config.jwt_secret, 7200);
            HttpResponse::Ok().json(serde_json::json!({
                "token": token,
                "admin": AdminResponse::from(user),
            }))
        }
        Ok(None) => HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "Invalid email or password"
        })),
        Err(e) => {
            log::error!("Admin login error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 2. Admin logout
// ---------------------------------------------------------------------------

pub async fn admin_logout(
    req: HttpRequest,
    data: web::Data<AppState>,
) -> HttpResponse {
    let admin_id = extract_admin_id(&req, &data.config.jwt_secret);
    if let Some(id) = &admin_id {
        log_audit(&data.db, id, "", "logout", "session", None, None, get_ip(&req).as_deref()).await;
    }
    HttpResponse::Ok().json(serde_json::json!({
        "message": "Logged out successfully"
    }))
}

// ---------------------------------------------------------------------------
// 3. Admin me
// ---------------------------------------------------------------------------

pub async fn admin_me(req: HttpRequest, data: web::Data<AppState>) -> HttpResponse {
    let admin_id = match extract_admin_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => {
            return HttpResponse::Unauthorized().json(serde_json::json!({
                "error": "Unauthorized"
            }))
        }
    };

    let user = data.db.fetch_optional::<User>(
        "SELECT * FROM users WHERE id = ?",
        libsql::params![admin_id],
    )
    .await;

    match user {
        Ok(Some(u)) => {
            if u.role != "admin" && u.role != "super_admin" {
                return HttpResponse::Forbidden().json(serde_json::json!({
                    "error": "Access denied"
                }));
            }
            HttpResponse::Ok().json(AdminResponse::from(u))
        }
        Ok(None) => HttpResponse::NotFound().json(serde_json::json!({
            "error": "Admin not found"
        })),
        Err(e) => {
            log::error!("Admin me error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 4. List users
// ---------------------------------------------------------------------------

pub async fn list_users(
    req: HttpRequest,
    data: web::Data<AppState>,
    query: web::Query<ListUsersParams>,
) -> HttpResponse {
    let page = query.page.unwrap_or(1).max(1);
    let limit = query.limit.unwrap_or(20).min(100);
    let offset = (page - 1) * limit;
    let search = query.search.as_deref().unwrap_or("");
    let role_filter = query.role.as_deref().unwrap_or("");
    let status_filter = query.is_active.as_deref().unwrap_or("");

    let admin_id = match extract_admin_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => {
            return HttpResponse::Unauthorized().json(serde_json::json!({
                "error": "Unauthorized"
            }))
        }
    };

    let admin_user = data.db.fetch_optional::<User>(
        "SELECT * FROM users WHERE id = ?",
        libsql::params![admin_id],
    )
    .await;

    let admin_role = match admin_user {
        Ok(Some(u)) => u.role,
        _ => {
            return HttpResponse::Unauthorized().json(serde_json::json!({
                "error": "Unauthorized"
            }))
        }
    };

    let mut where_clauses = vec!["1=1".to_string()];
    let mut bind_values: Vec<String> = vec![];

    if !search.is_empty() {
        where_clauses.push("(name LIKE '%' || ? || '%' OR email LIKE '%' || ? || '%')".to_string());
        bind_values.push(search.to_string());
        bind_values.push(search.to_string());
    }

    if admin_role == "admin" {
        where_clauses.push("role = 'admin'".to_string());
    }

    if !role_filter.is_empty() {
        where_clauses.push("role = ?".to_string());
        bind_values.push(role_filter.to_string());
    }

    if !status_filter.is_empty() {
        where_clauses.push("is_active = ?".to_string());
        bind_values.push(status_filter.to_string());
    }

    let where_sql = where_clauses.join(" AND ");

    let count_query = format!("SELECT COUNT(*) FROM users WHERE {}", where_sql);
    let mut params_vec: Vec<libsql::Value> = bind_values.iter().map(|v| libsql::Value::from(v.as_str())).collect();
    let total: i64 = data.db.fetch_scalar(
        &count_query,
        params_vec.clone(),
    )
    .await
    .unwrap_or(0);

    let data_query = format!(
        "SELECT * FROM users WHERE {} ORDER BY created_at DESC LIMIT ? OFFSET ?",
        where_sql
    );
    params_vec.push(libsql::Value::from(limit as i64));
    params_vec.push(libsql::Value::from(offset as i64));

    let users = data.db.fetch_all::<User>(
        &data_query,
        params_vec,
    )
    .await;

    match users {
        Ok(users) => {
            let mut user_responses = Vec::new();
            for u in users {
                user_responses.push(UserResponse::from_user_with_verification(u, &data.db).await);
            }
            HttpResponse::Ok().json(UserListResponse {
                users: user_responses,
                total,
                page,
                limit,
            })
        }
        Err(e) => {
            log::error!("List users error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 5. Get user
// ---------------------------------------------------------------------------

pub async fn get_user(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let user_id = path.into_inner();
    let user = data.db.fetch_optional::<User>(
        "SELECT * FROM users WHERE id = ?",
        libsql::params![user_id],
    )
    .await;

    match user {
        Ok(Some(u)) => {
            let resp = UserResponse::from_user_with_verification(u, &data.db).await;
            HttpResponse::Ok().json(resp)
        }
        Ok(None) => HttpResponse::NotFound().json(serde_json::json!({
            "error": "User not found"
        })),
        Err(e) => {
            log::error!("Get user error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 6. Update user
// ---------------------------------------------------------------------------

pub async fn update_user(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
    body: web::Json<UpdateUserRequest>,
) -> HttpResponse {
    let user_id = path.into_inner();
    let now = naive_dt_str(Utc::now().naive_utc());

    if let Some(admin_id) = extract_admin_id(&req, &data.config.jwt_secret) {
        if admin_id == user_id && body.is_active == Some(false) {
            return HttpResponse::BadRequest().json(serde_json::json!({
                "error": "You cannot deactivate your own account"
            }));
        }
    }

    let result = data.db.execute(
        "UPDATE users SET name = COALESCE(?, name), email = COALESCE(?, email), phone = COALESCE(?, phone), school = COALESCE(?, school), target_exam = COALESCE(?, target_exam), target_score = COALESCE(?, target_score), role = COALESCE(?, role), is_active = COALESCE(?, is_active), updated_at = ? WHERE id = ?",
        libsql::params![opt_str(body.name.clone()), opt_str(body.email.clone()), opt_str(body.phone.clone()), opt_str(body.school.clone()), opt_str(body.target_exam.clone()), opt_str(body.target_score.clone()), opt_str(body.role.clone()), opt_bool(body.is_active), now, user_id.clone()],
    )
    .await;

    match result {
        Ok(_) => {
            if let Ok(Some(admin)) = data.db.fetch_optional::<User>(
                "SELECT * FROM users WHERE role = 'admin' OR role = 'super_admin' LIMIT 1",
                libsql::params![],
            )
            .await
            {
                log_audit(
                    &data.db,
                    &admin.id,
                    &admin.email,
                    "update_user",
                    "user",
                    Some(&user_id),
                    Some(&serde_json::to_string(&*body).unwrap_or_default()),
                    get_ip(&req).as_deref(),
                )
                .await;
            }
            let user = data.db.fetch_one::<User>(
                "SELECT * FROM users WHERE id = ?",
                libsql::params![user_id],
            )
            .await
            .unwrap();
            let resp = UserResponse::from_user_with_verification(user, &data.db).await;
            HttpResponse::Ok().json(resp)
        }
        Err(e) => {
            log::error!("Update user error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to update user"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 7. Delete user (soft)
// ---------------------------------------------------------------------------

pub async fn delete_user(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let user_id = path.into_inner();
    let now = naive_dt_str(Utc::now().naive_utc());

    let result = data.db.execute(
        "UPDATE users SET is_active = 0, updated_at = ? WHERE id = ?",
        libsql::params![now, user_id.clone()],
    )
    .await;

    match result {
        Ok(_) => {
            if let Ok(Some(admin)) = data.db.fetch_optional::<User>(
                "SELECT * FROM users WHERE role = 'admin' OR role = 'super_admin' LIMIT 1",
                libsql::params![],
            )
            .await
            {
                log_audit(
                    &data.db,
                    &admin.id,
                    &admin.email,
                    "delete_user",
                    "user",
                    Some(&user_id),
                    None,
                    get_ip(&req).as_deref(),
                )
                .await;
            }
            HttpResponse::Ok().json(serde_json::json!({
                "message": "User deactivated successfully"
            }))
        }
        Err(e) => {
            log::error!("Delete user error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to deactivate user"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 7b. Ban user
// ---------------------------------------------------------------------------

pub async fn ban_user(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
    body: web::Json<serde_json::Value>,
) -> HttpResponse {
    let user_id = path.into_inner();
    let ban_reason = body.get("reason").and_then(|v| v.as_str()).unwrap_or("No reason provided");
    let now = naive_dt_str(Utc::now().naive_utc());

    if let Some(admin_id) = extract_admin_id(&req, &data.config.jwt_secret) {
        if admin_id == user_id {
            return HttpResponse::BadRequest().json(serde_json::json!({
                "error": "You cannot ban yourself"
            }));
        }
    }

    let result = data.db.execute(
        "UPDATE users SET is_banned = 1, ban_reason = ?, is_active = 0, updated_at = ? WHERE id = ?",
        libsql::params![ban_reason, now, user_id.clone()],
    )
    .await;

    match result {
        Ok(_) => {
            if let Ok(Some(admin)) = data.db.fetch_optional::<User>(
                "SELECT * FROM users WHERE role = 'admin' OR role = 'super_admin' LIMIT 1",
                libsql::params![],
            )
            .await
            {
                log_audit(
                    &data.db,
                    &admin.id,
                    &admin.email,
                    "ban_user",
                    "user",
                    Some(&user_id),
                    Some(ban_reason),
                    get_ip(&req).as_deref(),
                )
                .await;
            }
            HttpResponse::Ok().json(serde_json::json!({
                "message": "User banned successfully"
            }))
        }
        Err(e) => {
            log::error!("Ban user error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to ban user"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 7c. Unban user
// ---------------------------------------------------------------------------

pub async fn unban_user(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let user_id = path.into_inner();
    let now = naive_dt_str(Utc::now().naive_utc());

    let result = data.db.execute(
        "UPDATE users SET is_banned = 0, ban_reason = NULL, updated_at = ? WHERE id = ?",
        libsql::params![now, user_id.clone()],
    )
    .await;

    match result {
        Ok(_) => {
            if let Ok(Some(admin)) = data.db.fetch_optional::<User>(
                "SELECT * FROM users WHERE role = 'admin' OR role = 'super_admin' LIMIT 1",
                libsql::params![],
            )
            .await
            {
                log_audit(
                    &data.db,
                    &admin.id,
                    &admin.email,
                    "unban_user",
                    "user",
                    Some(&user_id),
                    None,
                    get_ip(&req).as_deref(),
                )
                .await;
            }
            HttpResponse::Ok().json(serde_json::json!({
                "message": "User unbanned successfully"
            }))
        }
        Err(e) => {
            log::error!("Unban user error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to unban user"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 8. Resend verification
// ---------------------------------------------------------------------------

pub async fn resend_verification(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let user_id = path.into_inner();

    let user = data.db.fetch_optional::<User>(
        "SELECT * FROM users WHERE id = ?",
        libsql::params![user_id.clone()],
    )
    .await;

    match user {
        Ok(Some(u)) => {
            log::info!(
                "Resend verification email requested for user {} ({})",
                u.id,
                u.email
            );

            // Mint a fresh verification token (old ones may be expired).
            let token = Uuid::new_v4().to_string();
            let verification_id = Uuid::new_v4().to_string();
            let now = Utc::now().naive_utc();
            let expires_at = naive_dt_str(now + chrono::Duration::hours(24));
            let now_str = naive_dt_str(now);

            if let Err(e) = data.db.execute(
                "INSERT INTO email_verifications (id, user_id, email, token, expires_at, verified, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
                libsql::params![verification_id, u.id.clone(), u.email.clone(), token.clone(), expires_at, now_str],
            ).await {
                log::error!("Failed to store verification token for {}: {}", u.email, e);
                return HttpResponse::InternalServerError().json(serde_json::json!({
                    "error": "Failed to prepare verification email"
                }));
            }

            // Actually send the email (logs the link if RESEND_API_KEY is missing).
            if let Err(e) = crate::handlers::auth::send_verification_email(
                &data.config,
                &u.email,
                &token,
                &u.name,
            )
            .await
            {
                log::error!("Admin resend verification failed for {}: {}", u.email, e);
                return HttpResponse::InternalServerError().json(serde_json::json!({
                    "error": "Failed to send verification email. Check RESEND_API_KEY configuration."
                }));
            }

            if let Ok(Some(admin)) = data.db.fetch_optional::<User>(
                "SELECT * FROM users WHERE role = 'admin' OR role = 'super_admin' LIMIT 1",
                libsql::params![],
            )
            .await
            {
                log_audit(
                    &data.db,
                    &admin.id,
                    &admin.email,
                    "resend_verification",
                    "user",
                    Some(&user_id),
                    None,
                    get_ip(&req).as_deref(),
                )
                .await;
            }
            HttpResponse::Ok().json(serde_json::json!({
                "message": "Verification email sent"
            }))
        }
        Ok(None) => HttpResponse::NotFound().json(serde_json::json!({
            "error": "User not found"
        })),
        Err(e) => {
            log::error!("Resend verification error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 9. Admin reset password
// ---------------------------------------------------------------------------

pub async fn admin_reset_password(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let user_id = path.into_inner();

    let user = data.db.fetch_optional::<User>(
        "SELECT * FROM users WHERE id = ?",
        libsql::params![user_id.clone()],
    )
    .await;

    match user {
        Ok(Some(u)) => {
            let temp_password: String = (0..12)
                .map(|_| {
                    let mut rng = rand::thread_rng();
                    let idx = rng.gen_range(0..62u8);
                    match idx {
                        0..=9 => (b'0' + idx) as char,
                        10..=35 => (b'a' + idx - 10) as char,
                        _ => (b'A' + idx - 36) as char,
                    }
                })
                .collect();

            let password_hash = match hash(&temp_password, DEFAULT_COST) {
                Ok(h) => h,
                Err(_) => {
                    return HttpResponse::InternalServerError().json(serde_json::json!({
                        "error": "Failed to hash password"
                    }))
                }
            };

            let now = naive_dt_str(Utc::now().naive_utc());
            let result = data.db.execute(
                "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                libsql::params![password_hash, now, user_id.clone()],
            )
            .await;

            match result {
                Ok(_) => {
                    if let Ok(Some(admin)) = data.db.fetch_optional::<User>(
                        "SELECT * FROM users WHERE role = 'admin' OR role = 'super_admin' LIMIT 1",
                        libsql::params![],
                    )
                    .await
                    {
                        log_audit(
                            &data.db,
                            &admin.id,
                            &admin.email,
                            "reset_password",
                            "user",
                            Some(&user_id),
                            Some(&format!("Password reset for {}", u.email)),
                            get_ip(&req).as_deref(),
                        )
                        .await;
                    }
                    HttpResponse::Ok().json(serde_json::json!({
                        "message": "Password reset successfully",
                        "temp_password": temp_password,
                    }))
                }
                Err(e) => {
                    log::error!("Admin reset password error: {}", e);
                    HttpResponse::InternalServerError().json(serde_json::json!({
                        "error": "Failed to reset password"
                    }))
                }
            }
        }
        Ok(None) => HttpResponse::NotFound().json(serde_json::json!({
            "error": "User not found"
        })),
        Err(e) => {
            log::error!("Admin reset password lookup error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 10. Generate keys
// ---------------------------------------------------------------------------

pub async fn generate_keys(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<GenerateKeysRequest>,
) -> HttpResponse {
    let admin_id = match extract_admin_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => {
            return HttpResponse::Unauthorized().json(serde_json::json!({
                "error": "Unauthorized"
            }))
        }
    };

    let admin = data.db.fetch_one::<User>(
        "SELECT * FROM users WHERE id = ?",
        libsql::params![admin_id.clone()],
    )
    .await;

    let admin = match admin {
        Ok(a) => a,
        Err(e) => {
            log::error!("Generate keys admin lookup error: {}", e);
            return HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }));
        }
    };

    let count = body.count.unwrap_or(1).min(1000);
    let mut keys = Vec::with_capacity(count as usize);
    let now = naive_dt_str(Utc::now().naive_utc());
    let expires_at_str = body
        .expires_at
        .as_deref()
        .and_then(|s| chrono::NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M:%S").ok())
        .map(|dt| naive_dt_str(dt));

    for _ in 0..count {
        let id = Uuid::new_v4().to_string();
        let key_code = generate_key_code();

        let result = data.db.execute(
            "INSERT INTO activation_keys (id, key_code, exam_type, max_uses, used_count, created_by, created_at, expires_at, is_active) VALUES (?, ?, ?, 1, 0, ?, ?, ?, 1)",
            libsql::params![id.clone(), key_code.clone(), body.exam_type.clone(), admin_id.clone(), now.clone(), opt_str(expires_at_str.clone())],
        )
        .await;

        if let Ok(_) = result {
            keys.push(ActivationKey {
                id,
                key_code,
                exam_type: body.exam_type.clone(),
                max_uses: 1,
                used_count: 0,
                created_by: admin_id.clone(),
                created_at: Utc::now().naive_utc(),
                expires_at: body.expires_at.as_deref().and_then(|s| chrono::NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M:%S").ok()),
                is_active: true,
            });
        }
    }

    log_audit(
        &data.db,
        &admin_id,
        &admin.email,
        "generate_keys",
        "key",
        None,
        Some(&format!("Generated {} keys for {}", count, body.exam_type)),
        get_ip(&req).as_deref(),
    )
    .await;

    HttpResponse::Created().json(serde_json::json!({
        "message": format!("Generated {} activation keys", keys.len()),
        "keys": keys,
    }))
}

// ---------------------------------------------------------------------------
// 11. List keys
// ---------------------------------------------------------------------------

pub async fn list_keys(
    req: HttpRequest,
    data: web::Data<AppState>,
    query: web::Query<PaginationParams>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let page = query.page.unwrap_or(1).max(1);
    let limit = query.limit.unwrap_or(20).min(100);
    let offset = (page - 1) * limit;
    let search = query.search.as_deref().unwrap_or("");

    let total = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM activation_keys WHERE (? = '' OR key_code LIKE '%' || ? || '%' OR exam_type LIKE '%' || ? || '%')",
        libsql::params![search, search, search],
    )
    .await
    .unwrap_or(0);

    let keys = data.db.fetch_all::<ActivationKey>(
        "SELECT * FROM activation_keys WHERE (? = '' OR key_code LIKE '%' || ? || '%' OR exam_type LIKE '%' || ? || '%') ORDER BY created_at DESC LIMIT ? OFFSET ?",
        libsql::params![search, search, search, limit as i64, offset as i64],
    )
    .await;

    match keys {
        Ok(keys) => HttpResponse::Ok().json(KeyListResponse {
            keys,
            total,
            page,
            limit,
        }),
        Err(e) => {
            log::error!("List keys error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 12. Delete key (deactivate)
// ---------------------------------------------------------------------------

pub async fn delete_key(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let key_id = path.into_inner();

    let result = data.db.execute(
        "UPDATE activation_keys SET is_active = 0 WHERE id = ?",
        libsql::params![key_id.clone()],
    )
    .await;

    match result {
        Ok(_) => {
            if let Ok(Some(admin)) = data.db.fetch_optional::<User>(
                "SELECT * FROM users WHERE role = 'admin' OR role = 'super_admin' LIMIT 1",
                libsql::params![],
            )
            .await
            {
                log_audit(
                    &data.db,
                    &admin.id,
                    &admin.email,
                    "delete_key",
                    "key",
                    Some(&key_id),
                    None,
                    get_ip(&req).as_deref(),
                )
                .await;
            }
            HttpResponse::Ok().json(serde_json::json!({
                "message": "Key deactivated successfully"
            }))
        }
        Err(e) => {
            log::error!("Delete key error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to deactivate key"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 13. Key stats
// ---------------------------------------------------------------------------

pub async fn key_stats(req: HttpRequest, data: web::Data<AppState>) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let total = data.db.fetch_scalar::<i64>("SELECT COUNT(*) FROM activation_keys", libsql::params![])
        .await
        .unwrap_or(0);

    let used = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM activation_keys WHERE used_count >= max_uses",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let unused = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM activation_keys WHERE used_count < max_uses AND is_active = 1",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let expired = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM activation_keys WHERE expires_at IS NOT NULL AND expires_at < datetime('now')",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    HttpResponse::Ok().json(KeyStatsResponse {
        total,
        used,
        unused,
        expired,
    })
}

// ---------------------------------------------------------------------------
// 14. List exams
// ---------------------------------------------------------------------------

pub async fn list_exams(req: HttpRequest, data: web::Data<AppState>) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let exams = data.db.fetch_all::<ExamWithCounts>(
        "SELECT e.id, e.name, e.slug, e.description, e.total_questions, e.time_limit_minutes, e.min_subjects, e.max_subjects, e.is_active, e.icon_url, e.filters, e.created_at, (SELECT COUNT(*) FROM subjects WHERE exam_id = e.id AND is_active = 1) AS subject_count, (SELECT COUNT(*) FROM questions WHERE exam_type = e.slug AND is_active = 1) AS question_count FROM exams e ORDER BY e.created_at DESC",
        libsql::params![],
    )
    .await;

    match exams {
        Ok(exams) => HttpResponse::Ok().json(serde_json::json!({
            "exams": exams,
            "total": exams.len(),
        })),
        Err(e) => {
            log::error!("List exams error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 15. Create exam
// ---------------------------------------------------------------------------

pub async fn create_exam(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<CreateExamRequest>,
) -> HttpResponse {
    let id = Uuid::new_v4().to_string();
    let now = naive_dt_str(Utc::now().naive_utc());
    let slug = slugify(&body.name);

    let filters_json = serde_json::to_string(&body.filters.as_ref().unwrap_or(&vec![])).unwrap_or_else(|_| "[]".into());

    let result = data.db.execute(
        "INSERT INTO exams (id, name, slug, description, total_questions, time_limit_minutes, min_subjects, max_subjects, is_active, icon_url, filters, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)",
        libsql::params![id.clone(), body.name.clone(), slug, opt_str(body.description.clone()), opt_i32(body.total_questions), opt_i32(body.time_limit_minutes), opt_i32(body.min_subjects), opt_i32(body.max_subjects), opt_str(body.icon_url.clone()), filters_json, now.clone(), now],
    )
    .await;

    match result {
        Ok(_) => {
            let exam = data.db.fetch_one::<Exam>(
                "SELECT * FROM exams WHERE id = ?",
                libsql::params![id],
            )
            .await
            .unwrap();

            if let Ok(Some(admin)) = data.db.fetch_optional::<User>(
                "SELECT * FROM users WHERE role = 'admin' OR role = 'super_admin' LIMIT 1",
                libsql::params![],
            )
            .await
            {
                log_audit(
                    &data.db,
                    &admin.id,
                    &admin.email,
                    "create_exam",
                    "exam",
                    Some(&exam.id),
                    Some(&body.name),
                    get_ip(&req).as_deref(),
                )
                .await;
            }

            HttpResponse::Created().json(exam)
        }
        Err(e) => {
            log::error!("Create exam error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to create exam"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 16. Update exam
// ---------------------------------------------------------------------------

pub async fn update_exam(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
    body: web::Json<UpdateExamRequest>,
) -> HttpResponse {
    let exam_id = path.into_inner();
    let now = naive_dt_str(Utc::now().naive_utc());

    let slug = body.name.as_ref().map(|n| slugify(n));
    let filters_json = body.filters.as_ref().map(|f| serde_json::to_string(f).unwrap_or_else(|_| "[]".into()));

    let result = data.db.execute(
        "UPDATE exams SET name = COALESCE(?, name), slug = COALESCE(?, slug), description = COALESCE(?, description), total_questions = COALESCE(?, total_questions), time_limit_minutes = COALESCE(?, time_limit_minutes), min_subjects = COALESCE(?, min_subjects), max_subjects = COALESCE(?, max_subjects), is_active = COALESCE(?, is_active), icon_url = COALESCE(?, icon_url), filters = COALESCE(?, filters), updated_at = ? WHERE id = ?",
        libsql::params![opt_str(body.name.clone()), slug, opt_str(body.description.clone()), opt_i32(body.total_questions), opt_i32(body.time_limit_minutes), opt_i32(body.min_subjects), opt_i32(body.max_subjects), opt_bool(body.is_active), opt_str(body.icon_url.clone()), filters_json, now, exam_id.clone()],
    )
    .await;

    match result {
        Ok(_) => {
            let exam = data.db.fetch_one::<Exam>(
                "SELECT * FROM exams WHERE id = ?",
                libsql::params![exam_id.clone()],
            )
            .await
            .unwrap();

            if let Ok(Some(admin)) = data.db.fetch_optional::<User>(
                "SELECT * FROM users WHERE role = 'admin' OR role = 'super_admin' LIMIT 1",
                libsql::params![],
            )
            .await
            {
                log_audit(
                    &data.db,
                    &admin.id,
                    &admin.email,
                    "update_exam",
                    "exam",
                    Some(&exam_id),
                    None,
                    get_ip(&req).as_deref(),
                )
                .await;
            }

            HttpResponse::Ok().json(exam)
        }
        Err(e) => {
            log::error!("Update exam error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to update exam"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 17. Delete exam (soft)
// ---------------------------------------------------------------------------

pub async fn delete_exam(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let exam_id = path.into_inner();
    let now = naive_dt_str(Utc::now().naive_utc());

    let result = data.db.execute(
        "UPDATE exams SET is_active = 0, updated_at = ? WHERE id = ?",
        libsql::params![now, exam_id.clone()],
    )
    .await;

    match result {
        Ok(_) => {
            if let Ok(Some(admin)) = data.db.fetch_optional::<User>(
                "SELECT * FROM users WHERE role = 'admin' OR role = 'super_admin' LIMIT 1",
                libsql::params![],
            )
            .await
            {
                log_audit(
                    &data.db,
                    &admin.id,
                    &admin.email,
                    "delete_exam",
                    "exam",
                    Some(&exam_id),
                    None,
                    get_ip(&req).as_deref(),
                )
                .await;
            }
            HttpResponse::Ok().json(serde_json::json!({
                "message": "Exam deleted successfully"
            }))
        }
        Err(e) => {
            log::error!("Delete exam error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to delete exam"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 17b. Get available filter values for an exam
// ---------------------------------------------------------------------------

pub async fn get_exam_filter_values(
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let exam_id = path.into_inner();

    let exam = data.db.fetch_optional::<Exam>(
        "SELECT * FROM exams WHERE id = ? AND is_active = 1",
        libsql::params![exam_id.clone()],
    )
    .await;

    let exam = match exam {
        Ok(Some(e)) => e,
        _ => return HttpResponse::NotFound().json(serde_json::json!({"error": "Exam not found"})),
    };

    let configured_filters: Vec<String> = serde_json::from_str(exam.filters.as_deref().unwrap_or("[]")).unwrap_or_default();

    let mut result = serde_json::Map::new();

    for filter_type in &configured_filters {
        match filter_type.as_str() {
            "year" => {
                let rows: Vec<(Option<String>,)> = data.db.fetch_all(
                    "SELECT DISTINCT year FROM questions q JOIN subjects s ON q.subject_id = s.id WHERE s.exam_id = ? AND q.is_active = 1 AND q.year IS NOT NULL AND q.year != '' ORDER BY year DESC",
                    libsql::params![exam_id.clone()],
                )
                .await
                .unwrap_or_default();
                let values: Vec<String> = rows.into_iter().filter_map(|r| r.0).collect();
                result.insert("year".into(), serde_json::to_value(values).unwrap());
            }
            "year_of_study" => {
                let rows: Vec<(Option<String>,)> = data.db.fetch_all(
                    "SELECT DISTINCT year_of_study FROM questions q JOIN subjects s ON q.subject_id = s.id WHERE s.exam_id = ? AND q.is_active = 1 AND q.year_of_study IS NOT NULL AND q.year_of_study != '' ORDER BY year_of_study",
                    libsql::params![exam_id.clone()],
                )
                .await
                .unwrap_or_default();
                let values: Vec<String> = rows.into_iter().filter_map(|r| r.0).collect();
                result.insert("year_of_study".into(), serde_json::to_value(values).unwrap());
            }
            "topic" => {
                let rows: Vec<(String, String)> = data.db.fetch_all(
                    "SELECT DISTINCT t.id, t.name FROM topics t JOIN subjects s ON t.subject_id = s.id JOIN questions q ON q.topic_id = t.id WHERE s.exam_id = ? AND t.is_active = 1 AND q.is_active = 1 ORDER BY t.name",
                    libsql::params![exam_id.clone()],
                )
                .await
                .unwrap_or_default();
                let values: Vec<serde_json::Value> = rows.into_iter().map(|(id, name)| serde_json::json!({"id": id, "name": name})).collect();
                result.insert("topic".into(), serde_json::to_value(values).unwrap());
            }
            "difficulty" => {
                let rows: Vec<(String,)> = data.db.fetch_all(
                    "SELECT DISTINCT difficulty FROM questions q JOIN subjects s ON q.subject_id = s.id WHERE s.exam_id = ? AND q.is_active = 1 ORDER BY difficulty",
                    libsql::params![exam_id.clone()],
                )
                .await
                .unwrap_or_default();
                let values: Vec<String> = rows.into_iter().map(|r| r.0).collect();
                result.insert("difficulty".into(), serde_json::to_value(values).unwrap());
            }
            _ => {}
        }
    }

    result.insert("configured_filters".into(), serde_json::to_value(&configured_filters).unwrap());

    HttpResponse::Ok().json(serde_json::Value::Object(result))
}

// ---------------------------------------------------------------------------
// 18. List subjects
// ---------------------------------------------------------------------------

pub async fn list_subjects(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let exam_id = path.into_inner();

    let subjects = data.db.fetch_all::<Subject>(
        "SELECT * FROM subjects WHERE exam_id = ? AND is_active = 1 ORDER BY created_at DESC",
        libsql::params![exam_id],
    )
    .await;

    match subjects {
        Ok(subjects) => HttpResponse::Ok().json(serde_json::json!({
            "subjects": subjects,
            "total": subjects.len(),
        })),
        Err(e) => {
            log::error!("List subjects error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 19. Create subject
// ---------------------------------------------------------------------------

pub async fn create_subject(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
    body: web::Json<CreateSubjectRequest>,
) -> HttpResponse {
    let exam_id = path.into_inner();
    let id = Uuid::new_v4().to_string();
    let now = naive_dt_str(Utc::now().naive_utc());
    let slug = slugify(&body.name);

    let result = data.db.execute(
        "INSERT INTO subjects (id, exam_id, name, slug, description, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)",
        libsql::params![id.clone(), exam_id, body.name.clone(), slug, body.description.as_deref().unwrap_or(""), now],
    )
    .await;

    match result {
        Ok(_) => {
            let subject = data.db.fetch_one::<Subject>(
                "SELECT * FROM subjects WHERE id = ?",
                libsql::params![id],
            )
            .await
            .unwrap();
            HttpResponse::Created().json(subject)
        }
        Err(e) => {
            log::error!("Create subject error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to create subject"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 19b. List topics
// ---------------------------------------------------------------------------

pub async fn list_topics(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let subject_id = path.into_inner();

    let topics = data.db.fetch_all::<Topic>(
        "SELECT * FROM topics WHERE subject_id = ? AND is_active = 1 ORDER BY created_at DESC",
        libsql::params![subject_id],
    )
    .await;

    match topics {
        Ok(topics) => HttpResponse::Ok().json(serde_json::json!({
            "topics": topics,
            "total": topics.len(),
        })),
        Err(e) => {
            log::error!("List topics error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 20. Create topic
// ---------------------------------------------------------------------------

pub async fn create_topic(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
    body: web::Json<CreateTopicRequest>,
) -> HttpResponse {
    let subject_id = path.into_inner();
    let id = Uuid::new_v4().to_string();
    let now = naive_dt_str(Utc::now().naive_utc());
    let slug = slugify(&body.name);

    let result = data.db.execute(
        "INSERT INTO topics (id, subject_id, name, slug, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)",
        libsql::params![id.clone(), subject_id, body.name.clone(), slug, now],
    )
    .await;

    match result {
        Ok(_) => {
            let topic = data.db.fetch_one::<Topic>(
                "SELECT * FROM topics WHERE id = ?",
                libsql::params![id],
            )
            .await
            .unwrap();
            HttpResponse::Created().json(topic)
        }
        Err(e) => {
            log::error!("Create topic error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to create topic"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 19c. Update subject
// ---------------------------------------------------------------------------

pub async fn update_subject(
    data: web::Data<AppState>,
    path: web::Path<String>,
    body: web::Json<serde_json::Value>,
) -> HttpResponse {
    let id = path.into_inner();
    let name = body.get("name").and_then(|v| v.as_str()).unwrap_or("");
    let description = body.get("description").and_then(|v| v.as_str());

    if name.is_empty() {
        return HttpResponse::BadRequest().json(serde_json::json!({"error": "Name is required"}));
    }

    let result = data.db.execute(
        "UPDATE subjects SET name = ?, slug = ?, description = ? WHERE id = ?",
        libsql::params![name, slugify(name), opt_str(description.map(|s| s.to_string())), id.clone()],
    )
    .await;

    match result {
        Ok(_) => {
            let subject = data.db.fetch_one::<Subject>(
                "SELECT * FROM subjects WHERE id = ?",
                libsql::params![id],
            )
            .await;
            match subject {
                Ok(s) => HttpResponse::Ok().json(s),
                Err(_) => HttpResponse::Ok().json(serde_json::json!({"message": "Updated"})),
            }
        }
        Err(e) => {
            log::error!("Update subject error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Failed to update subject"}))
        }
    }
}

// ---------------------------------------------------------------------------
// 19d. Delete subject
// ---------------------------------------------------------------------------

pub async fn delete_subject(
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let id = path.into_inner();

    let result = data.db.execute(
        "DELETE FROM subjects WHERE id = ?",
        libsql::params![id],
    )
    .await;

    match result {
        Ok(_) => HttpResponse::Ok().json(serde_json::json!({"message": "Subject deleted"})),
        Err(e) => {
            log::error!("Delete subject error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Failed to delete subject"}))
        }
    }
}

// ---------------------------------------------------------------------------
// 20b. Update topic
// ---------------------------------------------------------------------------

pub async fn update_topic(
    data: web::Data<AppState>,
    path: web::Path<String>,
    body: web::Json<serde_json::Value>,
) -> HttpResponse {
    let id = path.into_inner();
    let name = body.get("name").and_then(|v| v.as_str()).unwrap_or("");

    if name.is_empty() {
        return HttpResponse::BadRequest().json(serde_json::json!({"error": "Name is required"}));
    }

    let result = data.db.execute(
        "UPDATE topics SET name = ?, slug = ? WHERE id = ?",
        libsql::params![name, slugify(name), id.clone()],
    )
    .await;

    match result {
        Ok(_) => {
            let topic = data.db.fetch_one::<Topic>(
                "SELECT * FROM topics WHERE id = ?",
                libsql::params![id],
            )
            .await;
            match topic {
                Ok(t) => HttpResponse::Ok().json(t),
                Err(_) => HttpResponse::Ok().json(serde_json::json!({"message": "Updated"})),
            }
        }
        Err(e) => {
            log::error!("Update topic error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Failed to update topic"}))
        }
    }
}

// ---------------------------------------------------------------------------
// 20c. Delete topic
// ---------------------------------------------------------------------------

pub async fn delete_topic(
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let id = path.into_inner();

    let result = data.db.execute(
        "DELETE FROM topics WHERE id = ?",
        libsql::params![id],
    )
    .await;

    match result {
        Ok(_) => HttpResponse::Ok().json(serde_json::json!({"message": "Topic deleted"})),
        Err(e) => {
            log::error!("Delete topic error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Failed to delete topic"}))
        }
    }
}

// ---------------------------------------------------------------------------
// 21. List questions
// ---------------------------------------------------------------------------

pub async fn list_questions(
    req: HttpRequest,
    data: web::Data<AppState>,
    query: web::Query<QuestionParams>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let page = query.page.unwrap_or(1).max(1);
    let limit = query.limit.unwrap_or(20).min(100);
    let offset = (page - 1) * limit;

    let exam_type = query.exam_type.as_deref().unwrap_or("");
    let subject_id = query.subject_id.as_deref().unwrap_or("");
    let difficulty = query.difficulty.as_deref().unwrap_or("");
    let year = query.year.as_deref().unwrap_or("");
    let year_of_study = query.year_of_study.as_deref().unwrap_or("");
    let search = query.search.as_deref().unwrap_or("");

    let total = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM questions WHERE (exam_type LIKE '%' || ? || '%') AND (? = '' OR subject_id = ?) AND (? = '' OR difficulty = ?) AND (? = '' OR year = ?) AND (? = '' OR year_of_study = ?) AND (? = '' OR question_text LIKE '%' || ? || '%')",
        libsql::params![exam_type, subject_id, subject_id, difficulty, difficulty, year, year, year_of_study, year_of_study, search, search],
    )
    .await
    .unwrap_or(0);

    let questions = data.db.fetch_all::<Question>(
        &format!(
            "SELECT {} FROM questions WHERE (exam_type LIKE '%' || ? || '%') AND (? = '' OR subject_id = ?) AND (? = '' OR difficulty = ?) AND (? = '' OR year = ?) AND (? = '' OR year_of_study = ?) AND (? = '' OR question_text LIKE '%' || ? || '%') ORDER BY created_at DESC LIMIT ? OFFSET ?",
            QUESTION_SELECT_COLUMNS
        ),
        libsql::params![exam_type, subject_id, subject_id, difficulty, difficulty, year, year, year_of_study, year_of_study, search, search, limit as i64, offset as i64],
    )
    .await;

    match questions {
        Ok(questions) => HttpResponse::Ok().json(QuestionListResponse {
            questions,
            total,
            page,
            limit,
        }),
        Err(e) => {
            log::error!("List questions error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 22. Create question
// ---------------------------------------------------------------------------

pub async fn create_question(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<CreateQuestionRequest>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let options = match body.resolved_options() {
        Ok(o) => o,
        Err(e) => return HttpResponse::BadRequest().json(serde_json::json!({ "error": e })),
    };
    let correct_answer = match validate_correct_answer(&body.correct_answer, &options) {
        Ok(ca) => ca,
        Err(e) => return HttpResponse::BadRequest().json(serde_json::json!({ "error": e })),
    };

    let id = Uuid::new_v4().to_string();
    let now = naive_dt_str(Utc::now().naive_utc());
    let options_json = options_to_json(&options);

    let result = data.db.execute(
        "INSERT INTO questions (id, subject_id, topic_id, exam_type, question_text, options, correct_answer, explanation, difficulty, is_active, year, year_of_study, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)",
        libsql::params![id.clone(), body.subject_id.clone(), opt_str(body.topic_id.clone()), body.exam_type.clone(), body.question_text.clone(), options_json, correct_answer, opt_str(body.explanation.clone()), opt_str(body.difficulty.clone()), opt_str(body.year.clone()), opt_str(body.year_of_study.clone()), now.clone(), now],
    )
    .await;

    match result {
        Ok(_) => {
            let question = data.db.fetch_one::<Question>(
                &format!("SELECT {} FROM questions WHERE id = ?", QUESTION_SELECT_COLUMNS),
                libsql::params![id],
            )
            .await
            .unwrap();
            HttpResponse::Created().json(question)
        }
        Err(e) => {
            log::error!("Create question error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to create question"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 23. Update question
// ---------------------------------------------------------------------------

pub async fn update_question(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
    body: web::Json<UpdateQuestionRequest>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let question_id = path.into_inner();
    let now = naive_dt_str(Utc::now().naive_utc());

    let new_options = match body.resolved_options() {
        Ok(o) => o,
        Err(e) => return HttpResponse::BadRequest().json(serde_json::json!({ "error": e })),
    };

    // Validate the *effective* correct answer (payload's, or the stored one when
    // the payload omits it) against the *effective* options (new or stored), so
    // shrinking the option count can't strand an out-of-range letter.
    let (options_for_validation, stored_correct) = match &new_options {
        Some(o) => (Some(o.clone()), None),
        None => {
            let existing = data.db.fetch_one::<Question>(
                &format!("SELECT {} FROM questions WHERE id = ?", QUESTION_SELECT_COLUMNS),
                libsql::params![question_id.clone()],
            ).await.ok();
            match existing {
                Some(q) => (Some(q.options), Some(q.correct_answer)),
                None => (None, None),
            }
        }
    };
    if let Some(ref opts) = options_for_validation {
        let effective_ca = body
            .correct_answer
            .as_deref()
            .or(stored_correct.as_deref());
        if let Some(ca) = effective_ca {
            if let Err(e) = validate_correct_answer(ca, opts) {
                return HttpResponse::BadRequest().json(serde_json::json!({ "error": e }));
            }
        }
    }

    let options_json = new_options.as_ref().map(|o| options_to_json(o));

    let result = data.db.execute(
        "UPDATE questions SET subject_id = COALESCE(?, subject_id), topic_id = COALESCE(?, topic_id), exam_type = COALESCE(?, exam_type), question_text = COALESCE(?, question_text), options = COALESCE(?, options), correct_answer = COALESCE(?, correct_answer), explanation = COALESCE(?, explanation), difficulty = COALESCE(?, difficulty), is_active = COALESCE(?, is_active), year = COALESCE(?, year), year_of_study = COALESCE(?, year_of_study), updated_at = ? WHERE id = ?",
        libsql::params![opt_str(body.subject_id.clone()), opt_str(body.topic_id.clone()), opt_str(body.exam_type.clone()), opt_str(body.question_text.clone()), opt_str(options_json), opt_str(body.correct_answer.clone().map(|ca| ca.trim().to_uppercase())), opt_str(body.explanation.clone()), opt_str(body.difficulty.clone()), opt_bool(body.is_active), opt_str(body.year.clone()), opt_str(body.year_of_study.clone()), now, question_id.clone()],
    )
    .await;

    match result {
        Ok(changes) => {
            if changes == 0 {
                return HttpResponse::NotFound().json(serde_json::json!({
                    "error": "Question not found"
                }));
            }
            let question = data.db.fetch_one::<Question>(
                &format!("SELECT {} FROM questions WHERE id = ?", QUESTION_SELECT_COLUMNS),
                libsql::params![question_id],
            )
            .await
            .map_err(|e| {
                log::error!("Fetch updated question error: {}", e);
                HttpResponse::InternalServerError().json(serde_json::json!({
                    "error": "Failed to load updated question"
                }))
            });
            match question {
                Ok(q) => HttpResponse::Ok().json(q),
                Err(resp) => resp,
            }
        }
        Err(e) => {
            log::error!("Update question error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to update question"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 24. Delete question
// ---------------------------------------------------------------------------

pub async fn delete_question(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let question_id = path.into_inner();

    let result = data.db.execute(
        "DELETE FROM questions WHERE id = ?",
        libsql::params![question_id],
    )
    .await;

    match result {
        Ok(_) => HttpResponse::Ok().json(serde_json::json!({
            "message": "Question deleted successfully"
        })),
        Err(e) => {
            log::error!("Delete question error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to delete question"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 25. Import questions CSV
// ---------------------------------------------------------------------------

pub async fn import_questions_csv(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<ImportCsvRequest>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let csv_data = body.csv.trim();
    let lines: Vec<&str> = csv_data.lines().collect();
    if lines.len() < 2 {
        return HttpResponse::BadRequest().json(serde_json::json!({
            "error": "CSV must have a header row and at least one data row"
        }));
    }

    let header: Vec<String> = lines[0].split(',').map(|f| f.trim().trim_matches('"').to_lowercase()).collect();
    let has_exam_type = header.iter().any(|h| h == "exam_type");
    let has_question_text = header.iter().any(|h| h == "question_text");

    if !has_question_text || !has_exam_type {
        return HttpResponse::BadRequest().json(serde_json::json!({
            "error": "CSV header must include 'exam_type' and 'question_text' columns"
        }));
    }

    let col = |name: &str| header.iter().position(|h| h == name);
    // Option columns: option_a, option_b, ... in header order.
    let option_cols: Vec<usize> = header
        .iter()
        .enumerate()
        .filter(|(_, h)| h.starts_with("option_") && h.len() == 8)
        .map(|(i, _)| i)
        .collect();

    if option_cols.len() < 2 {
        return HttpResponse::BadRequest().json(serde_json::json!({
            "error": "CSV header must include at least two option_a..option_z columns"
        }));
    }

    let mut success: u32 = 0;
    let mut failed: u32 = 0;
    let mut errors: Vec<ImportError> = Vec::new();

    for (idx, line) in lines.iter().enumerate().skip(1) {
        let row = (idx + 1) as u32;
        let fields: Vec<&str> = line.split(',').map(|f| f.trim().trim_matches('"')).collect();
        let get = |name: &str| col(name).and_then(|i| fields.get(i)).copied().unwrap_or("");

        let exam_type = get("exam_type");
        let subject_name = get("subject");
        let topic_name = get("topic");
        let question_text = get("question_text");
        let correct_answer = get("correct_answer").to_uppercase();
        let explanation = get("explanation");
        let difficulty_raw = get("difficulty");
        let difficulty = if difficulty_raw.is_empty() { "medium".to_string() } else { difficulty_raw.to_lowercase() };
        let year = get("year");
        let year_of_study = get("year_of_study");

        let options: Vec<String> = option_cols
            .iter()
            .filter_map(|i| fields.get(*i).map(|v| v.trim().to_string()))
            .filter(|v| !v.is_empty())
            .collect();

        let options = match normalize_options(options) {
            Ok(o) => o,
            Err(e) => {
                failed += 1;
                errors.push(ImportError { row, reason: e });
                continue;
            }
        };
        let correct_answer = match validate_correct_answer(&correct_answer, &options) {
            Ok(ca) => ca,
            Err(e) => {
                failed += 1;
                errors.push(ImportError { row, reason: e });
                continue;
            }
        };

        if exam_type.trim().is_empty() {
            failed += 1;
            errors.push(ImportError { row, reason: "exam_type is required".into() });
            continue;
        }
        if question_text.is_empty() {
            failed += 1;
            errors.push(ImportError { row, reason: "question_text is required".into() });
            continue;
        }
        if difficulty != "easy" && difficulty != "medium" && difficulty != "hard" {
            failed += 1;
            errors.push(ImportError { row, reason: format!("difficulty must be easy, medium, or hard (got '{}')", difficulty_raw) });
            continue;
        }

        let subject_label = if subject_name.is_empty() { "General" } else { subject_name };

        let subject_id = {
            let existing = data.db.fetch_optional::<(String,)>(
                "SELECT id FROM subjects WHERE name = ? AND exam_id = (SELECT id FROM exams WHERE slug = ? LIMIT 1)",
                libsql::params![subject_label, exam_type],
            )
            .await;

            match existing {
                Ok(Some((id,))) => id,
                _ => {
                    let new_id = Uuid::new_v4().to_string();
                    let exam_id = data.db.fetch_optional::<(String,)>(
                        "SELECT id FROM exams WHERE slug = ? LIMIT 1",
                        libsql::params![exam_type],
                    )
                    .await
                    .ok()
                    .flatten()
                    .map(|(id,)| id);

                    let exam_id_str = exam_id.unwrap_or_default();
                    let now = naive_dt_str(Utc::now().naive_utc());
                    let _ = data.db.execute(
                        "INSERT OR IGNORE INTO subjects (id, exam_id, name, slug, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)",
                        libsql::params![new_id.clone(), exam_id_str, subject_label, slugify(subject_label), now],
                    )
                    .await;
                    new_id
                }
            }
        };

        let topic_id = if topic_name.trim().is_empty() {
            None
        } else {
            let existing = data.db.fetch_optional::<(String,)>(
                "SELECT id FROM topics WHERE name = ? AND subject_id = ?",
                libsql::params![topic_name, subject_id.clone()],
            ).await;
            match existing {
                Ok(Some((id,))) => Some(id),
                _ => {
                    let new_id = Uuid::new_v4().to_string();
                    let now = naive_dt_str(Utc::now().naive_utc());
                    let _ = data.db.execute(
                        "INSERT OR IGNORE INTO topics (id, subject_id, name, slug, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)",
                        libsql::params![new_id.clone(), subject_id.clone(), topic_name, slugify(topic_name), now],
                    ).await;
                    Some(new_id)
                }
            }
        };

        let id = Uuid::new_v4().to_string();
        let now = naive_dt_str(Utc::now().naive_utc());
        let options_json = options_to_json(&options);

        let result = data.db.execute(
            "INSERT INTO questions (id, subject_id, topic_id, exam_type, question_text, options, correct_answer, explanation, difficulty, is_active, year, year_of_study, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)",
            libsql::params![id, subject_id, topic_id, exam_type, question_text, options_json, correct_answer, explanation, difficulty, opt_str(if year.is_empty() { None } else { Some(year.to_string()) }), opt_str(if year_of_study.is_empty() { None } else { Some(year_of_study.to_string()) }), now.clone(), now],
        )
        .await;

        match result {
            Ok(_) => success += 1,
            Err(e) => {
                failed += 1;
                errors.push(ImportError { row, reason: e });
            }
        }
    }

    log::info!("CSV import by admin: {} succeeded, {} failed", success, failed);

    HttpResponse::Ok().json(ImportResult {
        total: (lines.len() - 1) as u32,
        success,
        failed,
        errors,
    })
}

// ---------------------------------------------------------------------------
// 25b. Import topics CSV
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
pub struct ImportTopicsCsvRequest {
    pub csv: String,
    pub subject_id: String,
}

#[derive(Debug, Deserialize)]
pub struct ImportTopicsJsonRequest {
    pub topics: Vec<serde_json::Value>,
    pub subject_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ImportTopicsResult {
    pub total: u32,
    pub success: u32,
    pub failed: u32,
    pub errors: Vec<ImportError>,
}

pub async fn import_topics_csv(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<ImportTopicsCsvRequest>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let csv_data = body.csv.trim();
    let lines: Vec<&str> = csv_data.lines().collect();
    if lines.len() < 2 {
        return HttpResponse::BadRequest().json(serde_json::json!({
            "error": "CSV must have a header row and at least one data row"
        }));
    }

    let mut success: u32 = 0;
    let mut failed: u32 = 0;
    let mut errors: Vec<ImportError> = Vec::new();

    for (idx, line) in lines.iter().enumerate().skip(1) {
        let row = (idx + 1) as u32;
        let fields: Vec<&str> = line.split(',').map(|f| f.trim().trim_matches('"')).collect();
        if fields.is_empty() {
            failed += 1;
            errors.push(ImportError { row, reason: "Empty row".into() });
            continue;
        }

        let name = fields[0].trim();
        if name.is_empty() {
            failed += 1;
            errors.push(ImportError { row, reason: "Topic name is required".into() });
            continue;
        }

        let id = Uuid::new_v4().to_string();
        let now = naive_dt_str(Utc::now().naive_utc());
        let slug = slugify(name);

        let result = data.db.execute(
            "INSERT OR IGNORE INTO topics (id, subject_id, name, slug, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)",
            libsql::params![id, body.subject_id.clone(), name, slug, now],
        )
        .await;

        match result {
            Ok(_) => success += 1,
            Err(e) => {
                failed += 1;
                errors.push(ImportError { row, reason: e });
            }
        }
    }

    HttpResponse::Ok().json(ImportTopicsResult {
        total: (lines.len() - 1) as u32,
        success,
        failed,
        errors,
    })
}

pub async fn import_topics_json(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<ImportTopicsJsonRequest>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let mut success: u32 = 0;
    let mut failed: u32 = 0;
    let mut errors: Vec<ImportError> = Vec::new();

    for (idx, item) in body.topics.iter().enumerate() {
        let row = (idx + 1) as u32;

        let name = item.get("name").and_then(|v| v.as_str()).unwrap_or("").trim();
        if name.is_empty() {
            failed += 1;
            errors.push(ImportError { row, reason: "Topic name is required".into() });
            continue;
        }

        let id = Uuid::new_v4().to_string();
        let now = naive_dt_str(Utc::now().naive_utc());
        let slug = slugify(name);

        let result = data.db.execute(
            "INSERT OR IGNORE INTO topics (id, subject_id, name, slug, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)",
            libsql::params![id, body.subject_id.clone(), name, slug, now],
        )
        .await;

        match result {
            Ok(_) => success += 1,
            Err(e) => {
                failed += 1;
                errors.push(ImportError { row, reason: e });
            }
        }
    }

    log::info!("Topic import: {} succeeded, {} failed", success, failed);

    HttpResponse::Ok().json(ImportTopicsResult {
        total: body.topics.len() as u32,
        success,
        failed,
        errors,
    })
}

// ---------------------------------------------------------------------------
// 26. Import questions JSON
// ---------------------------------------------------------------------------

pub async fn import_questions_json(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<ImportQuestionsRequest>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let mut success: u32 = 0;
    let mut failed: u32 = 0;
    let mut errors: Vec<ImportError> = Vec::new();

    for (idx, item) in body.questions.iter().enumerate() {
        let row = (idx + 1) as u32;

        let options = match item.validate(idx + 1) {
            Ok(o) => o,
            Err(e) => {
                failed += 1;
                errors.push(ImportError { row, reason: e });
                continue;
            }
        };

        let exam_type = item.exam_type.trim();
        let subject_name = if item.subject.trim().is_empty() { "General" } else { item.subject.trim() };
        let question_text = item.question_text.trim();
        let correct_answer = item.correct_answer.trim().to_uppercase();
        let explanation = item.explanation.as_deref().unwrap_or("").trim();
        let difficulty = item.difficulty.trim().to_lowercase();

        let subject_id = {
            let existing = data.db.fetch_optional::<(String,)>(
                "SELECT id FROM subjects WHERE name = ? AND exam_id = (SELECT id FROM exams WHERE slug = ? LIMIT 1)",
                libsql::params![subject_name, exam_type],
            )
            .await;

            match existing {
                Ok(Some((id,))) => id,
                _ => {
                    let new_id = Uuid::new_v4().to_string();
                    let exam_id = data.db.fetch_optional::<(String,)>(
                        "SELECT id FROM exams WHERE slug = ? LIMIT 1",
                        libsql::params![exam_type],
                    )
                    .await
                    .ok()
                    .flatten()
                    .map(|(id,)| id);

                    let exam_id_str = exam_id.unwrap_or_default();
                    let now = naive_dt_str(Utc::now().naive_utc());
                    let _ = data.db.execute(
                        "INSERT OR IGNORE INTO subjects (id, exam_id, name, slug, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)",
                        libsql::params![new_id.clone(), exam_id_str, subject_name, slugify(subject_name), now],
                    )
                    .await;
                    new_id
                }
            }
        };

        let topic_id = if let Some(ref t_name) = item.topic {
            let t_name = t_name.trim();
            if t_name.is_empty() {
                None
            } else {
                let existing = data.db.fetch_optional::<(String,)>(
                    "SELECT id FROM topics WHERE name = ? AND subject_id = ?",
                    libsql::params![t_name, subject_id.clone()],
                )
                .await;

                match existing {
                    Ok(Some((id,))) => Some(id),
                    _ => {
                        let new_id = Uuid::new_v4().to_string();
                        let now = naive_dt_str(Utc::now().naive_utc());
                        let _ = data.db.execute(
                            "INSERT OR IGNORE INTO topics (id, subject_id, name, slug, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)",
                            libsql::params![new_id.clone(), subject_id.clone(), t_name, slugify(t_name), now],
                        )
                        .await;
                        Some(new_id)
                    }
                }
            }
        } else {
            None
        };

        let id = Uuid::new_v4().to_string();
        let now = naive_dt_str(Utc::now().naive_utc());
        let options_json = options_to_json(&options);

        let result = data.db.execute(
            "INSERT INTO questions (id, subject_id, topic_id, exam_type, question_text, options, correct_answer, explanation, difficulty, is_active, year, year_of_study, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)",
            libsql::params![id, subject_id.clone(), topic_id, exam_type, question_text, options_json, correct_answer, explanation, difficulty, opt_str(item.year.clone()), opt_str(item.year_of_study.clone()), now.clone(), now],
        )
        .await;

        match result {
            Ok(_) => success += 1,
            Err(e) => {
                failed += 1;
                errors.push(ImportError { row, reason: e });
            }
        }
    }

    log::info!("JSON import by admin: {} succeeded, {} failed", success, failed);

    HttpResponse::Ok().json(ImportResult {
        total: body.questions.len() as u32,
        success,
        failed,
        errors,
    })
}

// ---------------------------------------------------------------------------
// 27. Export questions
// ---------------------------------------------------------------------------

pub async fn export_questions(
    req: HttpRequest,
    data: web::Data<AppState>,
    query: web::Query<QuestionParams>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let exam_type = query.exam_type.as_deref().unwrap_or("");
    let subject_id = query.subject_id.as_deref().unwrap_or("");
    let difficulty = query.difficulty.as_deref().unwrap_or("");

    let questions = data.db.fetch_all::<Question>(
        &format!(
            "SELECT {} FROM questions WHERE (exam_type LIKE '%' || ? || '%') AND (? = '' OR subject_id = ?) AND (? = '' OR difficulty = ?) AND is_active = 1",
            QUESTION_SELECT_COLUMNS
        ),
        libsql::params![exam_type, subject_id, subject_id, difficulty, difficulty],
    )
    .await;

    // Resolve subject/topic names so the CSV export round-trips through the
    // import endpoint (which matches subjects by name, not id).
    let subject_names: std::collections::HashMap<String, String> = data
        .db
        .fetch_all::<(String, String)>("SELECT id, name FROM subjects", libsql::params![])
        .await
        .unwrap_or_default()
        .into_iter()
        .collect();
    let topic_names: std::collections::HashMap<String, String> = data
        .db
        .fetch_all::<(String, String)>("SELECT id, name FROM topics", libsql::params![])
        .await
        .unwrap_or_default()
        .into_iter()
        .collect();

    match questions {
        Ok(questions) => {
            let format = query.search.as_deref().unwrap_or("json");

            if format == "csv" {
                let max_options = questions.iter().map(|q| q.options.len()).max().unwrap_or(0).max(2);
                let mut header = String::from("exam_type,subject,topic,question_text");
                for i in 0..max_options {
                    header.push_str(&format!(",option_{}", (b'a' + i as u8) as char));
                }
                header.push_str(",correct_answer,explanation,difficulty,year,year_of_study\n");
                let mut csv = header;
                for q in &questions {
                    let subject_name = subject_names.get(&q.subject_id).map(|s| s.as_str()).unwrap_or("");
                    let topic_name = q.topic_id.as_deref().and_then(|t| topic_names.get(t)).map(|s| s.as_str()).unwrap_or("");
                    let mut row = String::from(&format!(
                        "{},{},{},{}",
                        q.exam_type.replace(',', ";"),
                        subject_name.replace(',', ";"),
                        topic_name.replace(',', ";"),
                        q.question_text.replace(',', ";"),
                    ));
                    for i in 0..max_options {
                        let opt = q.options.get(i).map(|s| s.as_str()).unwrap_or("");
                        row.push_str(&format!(",{}", opt.replace(',', ";")));
                    }
                    row.push_str(&format!(
                        ",{},{},{},{},{}\n",
                        q.correct_answer,
                        q.explanation.as_deref().unwrap_or("").replace(',', ";"),
                        q.difficulty,
                        q.year.as_deref().unwrap_or(""),
                        q.year_of_study.as_deref().unwrap_or(""),
                    ));
                    csv.push_str(&row);
                }
                HttpResponse::Ok()
                    .content_type("text/csv")
                    .insert_header(("Content-Disposition", "attachment; filename=\"questions.csv\""))
                    .body(csv)
            } else {
                HttpResponse::Ok().json(serde_json::json!({
                    "questions": questions,
                    "total": questions.len(),
                }))
            }
        }
        Err(e) => {
            log::error!("Export questions error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 28. Question stats
// ---------------------------------------------------------------------------

pub async fn question_stats(req: HttpRequest, data: web::Data<AppState>) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let total = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM questions WHERE is_active = 1",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let by_exam = data.db.fetch_all::<ExamQuestionCount>(
        "SELECT exam_type, COUNT(*) AS count FROM questions WHERE is_active = 1 GROUP BY exam_type ORDER BY count DESC",
        libsql::params![],
    )
    .await
    .unwrap_or_default();

    let by_difficulty = data.db.fetch_all::<DifficultyCount>(
        "SELECT difficulty, COUNT(*) AS count FROM questions WHERE is_active = 1 GROUP BY difficulty ORDER BY count DESC",
        libsql::params![],
    )
    .await
    .unwrap_or_default();

    HttpResponse::Ok().json(QuestionStats {
        total,
        by_exam,
        by_difficulty,
    })
}

// ---------------------------------------------------------------------------
// 29. Dashboard stats
// ---------------------------------------------------------------------------

pub async fn dashboard_stats(req: HttpRequest, data: web::Data<AppState>) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let total_users = data.db.fetch_scalar::<i64>("SELECT COUNT(*) FROM users", libsql::params![])
        .await
        .unwrap_or(0);

    let new_users_today = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM users WHERE date(created_at) = date('now')",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let new_users_week = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM users WHERE created_at >= datetime('now', '-7 days')",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let total_questions = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM questions WHERE is_active = 1",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let total_exams = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM exams WHERE is_active = 1",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let total_keys = data.db.fetch_scalar::<i64>("SELECT COUNT(*) FROM activation_keys", libsql::params![])
        .await
        .unwrap_or(0);

    let used_keys = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM activation_keys WHERE used_count >= max_uses",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let active_users = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM users WHERE is_active = 1",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let total_revenue = data.db.fetch_scalar::<i64>(
        "SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'success'",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let successful_payments = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM payments WHERE status = 'success'",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let pending_payments = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM payments WHERE status = 'pending'",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    let revenue_today = data.db.fetch_scalar::<i64>(
        "SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'success' AND date(created_at) = date('now')",
        libsql::params![],
    )
    .await
    .unwrap_or(0);

    HttpResponse::Ok().json(DashboardStats {
        total_users,
        new_users_today,
        new_users_week,
        total_questions,
        total_exams,
        total_keys,
        used_keys,
        active_users,
        total_revenue,
        successful_payments,
        pending_payments,
        revenue_today,
    })
}

// ---------------------------------------------------------------------------
// 30. List audit log
// ---------------------------------------------------------------------------

pub async fn list_audit_log(
    req: HttpRequest,
    data: web::Data<AppState>,
    query: web::Query<AuditLogParams>,
) -> HttpResponse {
    if let Err(e) = require_admin(&req, &data).await {
        return e;
    }
    let page = query.page.unwrap_or(1).max(1);
    let limit = query.limit.unwrap_or(20).min(100);
    let offset = (page - 1) * limit;

    let admin_filter = query.admin_id.as_deref().unwrap_or("");
    let action_filter = query.action.as_deref().unwrap_or("");

    let total = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM admin_audit_log WHERE (? = '' OR admin_id = ?) AND (? = '' OR action = ?)",
        libsql::params![admin_filter, admin_filter, action_filter, action_filter],
    )
    .await
    .unwrap_or(0);

    let entries = data.db.fetch_all::<AuditLogEntry>(
        "SELECT * FROM admin_audit_log WHERE (? = '' OR admin_id = ?) AND (? = '' OR action = ?) ORDER BY created_at DESC LIMIT ? OFFSET ?",
        libsql::params![admin_filter, admin_filter, action_filter, action_filter, limit as i64, offset as i64],
    )
    .await;

    match entries {
        Ok(entries) => HttpResponse::Ok().json(AuditLogResponse {
            entries,
            total,
            page,
            limit,
        }),
        Err(e) => {
            log::error!("List audit log error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// 20. Finance — list payments with user info
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize)]
pub struct FinancePayment {
    pub id: String,
    pub user_id: String,
    pub user_name: String,
    pub user_email: String,
    pub amount: i64,
    pub currency: String,
    pub status: String,
    pub reference: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Serialize)]
pub struct FinanceResponse {
    pub payments: Vec<FinancePayment>,
    pub total: i64,
    pub page: u32,
    pub limit: u32,
    pub total_revenue: i64,
    pub successful_count: i64,
    pub pending_count: i64,
    pub failed_count: i64,
}

#[derive(Debug, Deserialize)]
pub struct FinanceParams {
    pub page: Option<u32>,
    pub limit: Option<u32>,
    pub status: Option<String>,
    pub search: Option<String>,
}

pub async fn list_payments(
    req: HttpRequest,
    data: web::Data<AppState>,
    query: web::Query<FinanceParams>,
) -> HttpResponse {
    let _admin_id = match require_admin(&req, &data).await {
        Ok(id) => id,
        Err(e) => return e,
    };

    let page = query.page.unwrap_or(1).max(1);
    let limit = query.limit.unwrap_or(20).min(100);
    let offset = ((page - 1) * limit) as i64;
    let status_filter = query.status.as_deref().unwrap_or("");
    let search_filter = query.search.as_deref().unwrap_or("");

    let total = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM payments p LEFT JOIN users u ON p.user_id = u.id WHERE (? = '' OR p.status = ?) AND (? = '' OR u.name LIKE '%' || ? || '%' OR u.email LIKE '%' || ? || '%' OR p.reference LIKE '%' || ? || '%')",
        libsql::params![status_filter, status_filter, search_filter, search_filter, search_filter, search_filter],
    )
    .await
    .unwrap_or(0);

    let rows: Result<Vec<(String, String, String, String, i64, String, String, String, String, String)>, _> = data.db.fetch_all(
        "SELECT p.id, p.user_id, COALESCE(u.name, '') as user_name, COALESCE(u.email, '') as user_email, p.amount, p.currency, p.status, p.reference, p.created_at, p.updated_at FROM payments p LEFT JOIN users u ON p.user_id = u.id WHERE (? = '' OR p.status = ?) AND (? = '' OR u.name LIKE '%' || ? || '%' OR u.email LIKE '%' || ? || '%' OR p.reference LIKE '%' || ? || '%') ORDER BY p.created_at DESC LIMIT ? OFFSET ?",
        libsql::params![status_filter, status_filter, search_filter, search_filter, search_filter, search_filter, limit as i64, offset],
    )
    .await;

    let total_revenue: i64 = data.db.fetch_scalar("SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'success'", libsql::params![])
        .await
        .unwrap_or(0);
    let successful_count: i64 = data.db.fetch_scalar("SELECT COUNT(*) FROM payments WHERE status = 'success'", libsql::params![])
        .await
        .unwrap_or(0);
    let pending_count: i64 = data.db.fetch_scalar("SELECT COUNT(*) FROM payments WHERE status = 'pending'", libsql::params![])
        .await
        .unwrap_or(0);
    let failed_count: i64 = data.db.fetch_scalar("SELECT COUNT(*) FROM payments WHERE status = 'failed'", libsql::params![])
        .await
        .unwrap_or(0);

    match rows {
        Ok(rows) => {
            let payments = rows.into_iter().map(|(id, user_id, user_name, user_email, amount, currency, status, reference, created_at, updated_at)| {
                FinancePayment {
                    id,
                    user_id,
                    user_name,
                    user_email,
                    amount,
                    currency,
                    status,
                    reference,
                    created_at,
                    updated_at,
                }
            }).collect();

            HttpResponse::Ok().json(FinanceResponse {
                payments,
                total,
                page,
                limit,
                total_revenue,
                successful_count,
                pending_count,
                failed_count,
            })
        }
        Err(e) => {
            log::error!("List payments error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Internal server error"}))
        }
    }
}
