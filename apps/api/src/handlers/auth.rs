use actix_web::{web, HttpResponse, HttpRequest};
use bcrypt::{hash, verify, DEFAULT_COST};
use jsonwebtoken::{encode, decode, Header, EncodingKey, DecodingKey};
use uuid::Uuid;
use chrono::Utc;

use crate::AppState;
use crate::database::{FromRow, opt_str, opt_bool};
use crate::models::{RegisterRequest, LoginRequest, AuthResponse, UserResponse, User, Claims, ForgotPasswordRequest, ResetPasswordRequest, PasswordReset, EmailVerification, VerifyEmailRequest, SendVerificationRequest, TrackUsageRequest, UsageStatusResponse, UpdateProfileRequest, UpdatePasswordRequest, UpdateSettingsRequest, UserSettings, ExamWithCounts, SubjectWithCount, Topic, ExamSession, CreateSessionRequest, SessionResponse, SessionQuestion, SubmitAnswerRequest, SubmitAllRequest, SessionResult, ResultQuestion, SubjectResult, DifficultyResult, ExamAnswer, CreateBookmarkRequest, BookmarkedQuestion, UserStats, ActivateRequest, ActivationKey, OfflinePackRequest, OfflinePack, OfflinePackQuestion, OfflineSyncRequest};
use crate::middleware::auth::require_active_user;

fn validate_password(password: &str) -> Result<(), &'static str> {
    if password.len() < 8 {
        return Err("Password must be at least 8 characters long");
    }
    if !password.chars().any(|c| c.is_uppercase()) {
        return Err("Password must contain at least one uppercase letter");
    }
    if !password.chars().any(|c| c.is_ascii_digit()) {
        return Err("Password must contain at least one number");
    }
    if !password.chars().any(|c| !c.is_alphanumeric()) {
        return Err("Password must contain at least one special character");
    }
    Ok(())
}

fn naive_dt_str(dt: chrono::NaiveDateTime) -> String {
    dt.format("%Y-%m-%d %H:%M:%S").to_string()
}

pub async fn register(
    data: web::Data<AppState>,
    body: web::Json<RegisterRequest>,
) -> HttpResponse {
    let email = body.email.trim().to_lowercase();
    if !email.contains('@') || !email.contains('.') || email.len() < 5 || email.len() > 254 {
        return HttpResponse::BadRequest().json(serde_json::json!({
            "error": "Invalid email format"
        }));
    }

    if let Err(msg) = validate_password(&body.password) {
        return HttpResponse::BadRequest().json(serde_json::json!({ "error": msg }));
    }

    let existing = data.db.fetch_optional::<User>("SELECT * FROM users WHERE email = ?", libsql::params![email.clone()])
        .await;

    if let Ok(Some(_)) = existing {
        return HttpResponse::Conflict().json(serde_json::json!({
            "error": "Email already registered"
        }));
    }

    let password_hash = match hash(&body.password, DEFAULT_COST) {
        Ok(h) => h,
        Err(_) => return HttpResponse::InternalServerError().json(serde_json::json!({
            "error": "Failed to hash password"
        })),
    };

    let id = Uuid::new_v4().to_string();
    let now = naive_dt_str(Utc::now().naive_utc());

    let result = data.db.execute(
        "INSERT INTO users (id, name, email, password_hash, phone, school, target_exam, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)",
        libsql::params![id.clone(), body.name.clone(), email.clone(), password_hash.clone(), opt_str(body.phone.clone()), opt_str(body.school.clone()), opt_str(body.target_exam.clone()), now.clone(), now.clone()],
    ).await;

    match result {
        Ok(_) => {
            let user = data.db.fetch_one::<User>("SELECT * FROM users WHERE id = ?", libsql::params![id.clone()])
                .await
                .unwrap();

            let token = create_token(&id, &data.config.jwt_secret, data.config.jwt_expires_in);

            let verification_token = Uuid::new_v4().to_string();
            let verification_id = Uuid::new_v4().to_string();
            let expires_at = naive_dt_str(Utc::now().naive_utc() + chrono::Duration::hours(24));

            let _ = data.db.execute(
                "INSERT INTO email_verifications (id, user_id, email, token, expires_at, verified, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
                libsql::params![verification_id.clone(), id.clone(), body.email.clone(), verification_token.clone(), expires_at.clone(), now.clone()],
            ).await;

            if let Err(e) = send_verification_email(&data.config, &body.email, &verification_token, &body.name).await {
                log::error!(
                    "Failed to send verification email during registration: {} (user: {}, token: {})",
                    e,
                    body.email,
                    verification_token
                );
            }

            HttpResponse::Created().json(AuthResponse {
                token,
                user: UserResponse::from_user_with_verification(user, &data.db).await,
            })
        }
        Err(e) => {
            log::error!("Registration error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to create user"
            }))
        }
    }
}

pub async fn login(
    data: web::Data<AppState>,
    body: web::Json<LoginRequest>,
) -> HttpResponse {
    let user = data.db.fetch_optional::<User>("SELECT * FROM users WHERE email = ?", libsql::params![body.email.clone()])
        .await;

    match user {
        Ok(Some(user)) => {
            // Check if user is banned
            if user.is_banned {
                let reason = user.ban_reason.unwrap_or_else(|| "Your account has been banned. Please contact support.".to_string());
                return HttpResponse::Forbidden().json(serde_json::json!({
                    "error": "Account banned",
                    "message": reason
                }));
            }

            if verify(&body.password, &user.password_hash).unwrap_or(false) {
                let token = create_token(&user.id, &data.config.jwt_secret, data.config.jwt_expires_in);
                if let Some(ref device_info) = body.device_info {
                    log::info!("Login from user {} - Device: {}", user.email, device_info);
                }
                HttpResponse::Ok().json(AuthResponse {
                    token,
                    user: UserResponse::from_user_with_verification(user, &data.db).await,
                })
            } else {
                HttpResponse::Unauthorized().json(serde_json::json!({
                    "error": "Invalid email or password"
                }))
            }
        }
        Ok(None) => HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "Invalid email or password"
        })),
        Err(e) => {
            log::error!("Login error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn me(
    req: HttpRequest,
    data: web::Data<AppState>,
) -> HttpResponse {
    let user_id = match extract_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "Unauthorized"
        })),
    };

    let user = data.db.fetch_optional::<User>("SELECT * FROM users WHERE id = ?", libsql::params![user_id.clone()])
        .await;

    match user {
        Ok(Some(user)) => {
            let resp = UserResponse::from_user_with_verification(user, &data.db).await;
            HttpResponse::Ok().json(resp)
        }
        Ok(None) => HttpResponse::NotFound().json(serde_json::json!({
            "error": "User not found"
        })),
        Err(e) => {
            log::error!("Fetch user error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

fn create_token(user_id: &str, secret: &str, expires_in: i64) -> String {
    let claims = Claims {
        sub: user_id.to_string(),
        exp: (Utc::now().timestamp() + expires_in) as usize,
    };
    encode(&Header::default(), &claims, &EncodingKey::from_secret(secret.as_bytes()))
        .unwrap()
}

fn extract_user_id(req: &HttpRequest, secret: &str) -> Option<String> {
    let auth_header = req.headers().get("Authorization")?;
    let token = auth_header.to_str().ok()?.strip_prefix("Bearer ")?;
    
    let token_data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &crate::middleware::auth::hs256_validation(),
    ).ok()?;

    Some(token_data.claims.sub)
}

pub async fn forgot_password(
    data: web::Data<AppState>,
    body: web::Json<ForgotPasswordRequest>,
) -> HttpResponse {
    let user = data.db.fetch_optional::<User>("SELECT * FROM users WHERE email = ?", libsql::params![body.email.clone()])
        .await;

    match user {
        Ok(Some(_user)) => {
            let token = Uuid::new_v4().to_string();
            let id = Uuid::new_v4().to_string();
            let now = naive_dt_str(Utc::now().naive_utc());
            let expires_at = naive_dt_str(Utc::now().naive_utc() + chrono::Duration::hours(1));

            let _ = data.db.execute(
                "INSERT INTO password_resets (id, user_id, token, expires_at, used, created_at) VALUES (?, ?, ?, ?, 0, ?)",
                libsql::params![id.clone(), _user.id.clone(), token.clone(), expires_at.clone(), now.clone()],
            ).await;

            if let Err(e) = send_password_reset_email(&data.config, &body.email, &token, &_user.name).await {
                log::error!("Failed to send password reset email: {}", e);
            }

            HttpResponse::Ok().json(serde_json::json!({
                "message": "If an account exists with this email, you will receive a password reset link."
            }))
        }
        Ok(None) => HttpResponse::Ok().json(serde_json::json!({
            "message": "If an account exists with this email, you will receive a password reset link."
        })),
        Err(e) => {
            log::error!("Forgot password error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn reset_password(
    data: web::Data<AppState>,
    body: web::Json<ResetPasswordRequest>,
) -> HttpResponse {
    let reset = data.db.fetch_optional::<PasswordReset>(
        "SELECT * FROM password_resets WHERE token = ? AND used = 0 AND expires_at > datetime('now')",
        libsql::params![body.token.clone()],
    ).await;

    match reset {
        Ok(Some(reset_record)) => {
            if let Err(msg) = validate_password(&body.password) {
                return HttpResponse::BadRequest().json(serde_json::json!({ "error": msg }));
            }
            let password_hash = match hash(&body.password, DEFAULT_COST) {
                Ok(h) => h,
                Err(_) => return HttpResponse::InternalServerError().json(serde_json::json!({
                    "error": "Failed to hash password"
                })),
            };

            let now = naive_dt_str(Utc::now().naive_utc());

            let _ = data.db.execute(
                "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                libsql::params![password_hash.clone(), now.clone(), reset_record.user_id.clone()],
            ).await;

            let _ = data.db.execute(
                "UPDATE password_resets SET used = 1 WHERE id = ?",
                libsql::params![reset_record.id.clone()],
            ).await;

            HttpResponse::Ok().json(serde_json::json!({
                "message": "Password has been reset successfully"
            }))
        }
        Ok(None) => HttpResponse::BadRequest().json(serde_json::json!({
            "error": "Invalid or expired reset token"
        })),
        Err(e) => {
            log::error!("Reset password error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn send_verification_email(
    config: &crate::config::Config,
    to_email: &str,
    token: &str,
    user_name: &str,
) -> Result<(), String> {
    use resend_rs::{Resend, types::CreateEmailBaseOptions};

    if config.resend_api_key.trim().is_empty() {
        let verify_url = format!("{}/verify-email?token={}", config.frontend_url, token);
        log::error!(
            "RESEND_API_KEY is not set — cannot send verification email to {}. Verification link: {}",
            to_email,
            verify_url
        );
        return Err("RESEND_API_KEY is not configured".into());
    }

    let resend = Resend::new(&config.resend_api_key);
    
    let verify_url = format!("{}/verify-email?token={}", config.frontend_url, token);
    
    let html = format!(
        r#"<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px; background-color: #f8fafc;">
    <div style="background: white; border-radius: 16px; padding: 40px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">
        <div style="text-align: center; margin-bottom: 32px;">
            <div style="display: inline-block; background: #F5C518; width: 56px; height: 56px; border-radius: 12px; line-height: 56px; font-size: 28px; font-weight: bold; color: #2A241E;">E</div>
        </div>
        <h1 style="color: #2A241E; font-size: 24px; font-weight: 700; text-align: center; margin-bottom: 8px;">Verify your email address</h1>
        <p style="color: #645646; text-align: center; margin-bottom: 32px;">Hi {}, welcome to Examinery! Please verify your email address to get started.</p>
        <div style="text-align: center; margin-bottom: 32px;">
            <a href="{}" style="display: inline-block; background: #2A241E; color: white; padding: 14px 32px; border-radius: 9999px; text-decoration: none; font-weight: 600;">Verify Email Address</a>
        </div>
        <p style="color: #645646; font-size: 14px; text-align: center;">Or copy this link: <a href="{}" style="color: #F5C518;">{}</a></p>
        <hr style="border: none; border-top: 1px solid #E1D9D0; margin: 32px 0;">
        <p style="color: #9CA3AF; font-size: 12px; text-align: center;">This link expires in 24 hours. If you didn't create an account, you can ignore this email.</p>
    </div>
</body>
</html>"#,
        user_name, verify_url, verify_url, verify_url
    );

    let email = CreateEmailBaseOptions::new(&config.email_from, [to_email], "Verify your Examinery email")
        .with_html(&html);

    match resend.emails.send(email).await {
        Ok(_) => {
            log::info!("Verification email sent to {}", to_email);
            Ok(())
        }
        Err(e) => {
            log::error!("Failed to send verification email: {}", e);
            Err(e.to_string())
        }
    }
}

async fn send_password_reset_email(
    config: &crate::config::Config,
    to_email: &str,
    token: &str,
    user_name: &str,
) -> Result<(), String> {
    use resend_rs::{Resend, types::CreateEmailBaseOptions};

    let resend = Resend::new(&config.resend_api_key);

    let reset_url = format!("{}/reset-password?token={}", config.frontend_url, token);

    let html = format!(
        r#"<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px; background-color: #f8fafc;">
    <div style="background: white; border-radius: 16px; padding: 40px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">
        <div style="text-align: center; margin-bottom: 32px;">
            <div style="display: inline-block; background: #F5C518; width: 56px; height: 56px; border-radius: 12px; line-height: 56px; font-size: 28px; font-weight: bold; color: #2A241E;">E</div>
        </div>
        <h1 style="color: #2A241E; font-size: 24px; font-weight: 700; text-align: center; margin-bottom: 8px;">Reset your password</h1>
        <p style="color: #645646; text-align: center; margin-bottom: 32px;">Hi {}, we received a request to reset your password. Click the button below to create a new password.</p>
        <div style="text-align: center; margin-bottom: 32px;">
            <a href="{}" style="display: inline-block; background: #2A241E; color: white; padding: 14px 32px; border-radius: 9999px; text-decoration: none; font-weight: 600;">Reset Password</a>
        </div>
        <p style="color: #645646; font-size: 14px; text-align: center;">Or copy this link: <a href="{}" style="color: #F5C518;">{}</a></p>
        <hr style="border: none; border-top: 1px solid #E1D9D0; margin: 32px 0;">
        <p style="color: #9CA3AF; font-size: 12px; text-align: center;">This link expires in 1 hour. If you didn't request a password reset, you can ignore this email.</p>
    </div>
</body>
</html>"#,
        user_name, reset_url, reset_url, reset_url
    );

    let email = CreateEmailBaseOptions::new(&config.email_from, [to_email], "Reset your Examinery password")
        .with_html(&html);

    match resend.emails.send(email).await {
        Ok(_) => {
            log::info!("Password reset email sent to {}", to_email);
            Ok(())
        }
        Err(e) => {
            log::error!("Failed to send password reset email: {}", e);
            Err(e.to_string())
        }
    }
}

pub async fn send_verification(
    data: web::Data<AppState>,
    body: web::Json<SendVerificationRequest>,
) -> HttpResponse {
    let user = data.db.fetch_optional::<User>("SELECT * FROM users WHERE email = ?", libsql::params![body.email.clone()])
        .await;

    match user {
        Ok(Some(user)) => {
            let token = Uuid::new_v4().to_string();
            let id = Uuid::new_v4().to_string();
            let now = naive_dt_str(Utc::now().naive_utc());
            let expires_at = naive_dt_str(Utc::now().naive_utc() + chrono::Duration::hours(24));

            let _ = data.db.execute(
                "INSERT INTO email_verifications (id, user_id, email, token, expires_at, verified, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
                libsql::params![id.clone(), user.id.clone(), user.email.clone(), token.clone(), expires_at.clone(), now.clone()],
            ).await;

            if let Err(e) = send_verification_email(&data.config, &user.email, &token, &user.name).await {
                log::error!(
                    "Send verification email error: {} (user: {}, token: {})",
                    e,
                    user.email,
                    token
                );
            }

            HttpResponse::Ok().json(serde_json::json!({
                "message": "If an account exists with this email, a verification link has been sent."
            }))
        }
        Ok(None) => HttpResponse::Ok().json(serde_json::json!({
            "message": "If an account exists with this email, a verification link has been sent."
        })),
        Err(e) => {
            log::error!("Send verification error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn verify_email(
    data: web::Data<AppState>,
    body: web::Json<VerifyEmailRequest>,
) -> HttpResponse {
    let verification = data.db.fetch_optional::<EmailVerification>(
        "SELECT * FROM email_verifications WHERE token = ? AND verified = 0 AND expires_at > datetime('now')",
        libsql::params![body.token.clone()],
    ).await;

    match verification {
        Ok(Some(verification_record)) => {
            let _ = data.db.execute(
                "UPDATE email_verifications SET verified = 1 WHERE id = ?",
                libsql::params![verification_record.id.clone()],
            ).await;

            HttpResponse::Ok().json(serde_json::json!({
                "message": "Email verified successfully"
            }))
        }
        Ok(None) => HttpResponse::BadRequest().json(serde_json::json!({
            "error": "Invalid or expired verification token"
        })),
        Err(e) => {
            log::error!("Verify email error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn check_verification_status(
    req: HttpRequest,
    data: web::Data<AppState>,
) -> HttpResponse {
    let user_id = match extract_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "Unauthorized"
        })),
    };

    let verification = data.db.fetch_optional::<EmailVerification>(
        "SELECT * FROM email_verifications WHERE user_id = ? AND verified = 1 ORDER BY created_at DESC LIMIT 1",
        libsql::params![user_id.clone()],
    ).await;

    match verification {
        Ok(Some(_)) => HttpResponse::Ok().json(serde_json::json!({
            "verified": true
        })),
        Ok(None) => HttpResponse::Ok().json(serde_json::json!({
            "verified": false
        })),
        Err(e) => {
            log::error!("Check verification status error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

const FREE_QUESTION_LIMIT: i64 = 5;

pub async fn track_usage(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<TrackUsageRequest>,
) -> HttpResponse {
    let user_id = match extract_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "Unauthorized"
        })),
    };

    let user = data.db.fetch_optional::<User>("SELECT * FROM users WHERE id = ?", libsql::params![user_id.clone()])
        .await;

    match user {
        Ok(Some(u)) if u.is_active => {
            let id = Uuid::new_v4().to_string();
            let now = naive_dt_str(Utc::now().naive_utc());
            let _ = data.db.execute(
                "INSERT OR IGNORE INTO question_usage (id, user_id, question_key, exam_type, accessed_at) VALUES (?, ?, ?, ?, ?)",
                libsql::params![id.clone(), user_id.clone(), body.question_key.clone(), body.exam_type.clone(), now.clone()],
            ).await;

            HttpResponse::Ok().json(serde_json::json!({
                "allowed": true,
                "is_activated": true,
            }))
        }
        Ok(Some(_)) => {
            // Idempotent per (user, question): a reload must not burn a second
            // free credit for the same question.
            let already_used: i64 = data.db.fetch_scalar::<i64>(
                "SELECT COUNT(*) FROM question_usage WHERE user_id = ? AND question_key = ?",
                libsql::params![user_id.clone(), body.question_key.clone()],
            )
            .await
            .unwrap_or(0);

            let count = data.db.fetch_scalar::<i64>(
                "SELECT COUNT(*) FROM question_usage WHERE user_id = ?",
                libsql::params![user_id.clone()],
            )
            .await
            .unwrap_or(0);

            if already_used > 0 {
                // Already credited this question — allow without consuming more.
                return HttpResponse::Ok().json(serde_json::json!({
                    "allowed": true,
                    "is_activated": false,
                    "total_used": count,
                    "limit": FREE_QUESTION_LIMIT,
                    "remaining": (FREE_QUESTION_LIMIT - count).max(0),
                }));
            }

            if count >= FREE_QUESTION_LIMIT {
                return HttpResponse::Forbidden().json(serde_json::json!({
                    "allowed": false,
                    "error": "Question limit reached",
                    "total_used": count,
                    "limit": FREE_QUESTION_LIMIT,
                    "is_activated": false,
                }));
            }

            let id = Uuid::new_v4().to_string();
            let now = naive_dt_str(Utc::now().naive_utc());
            let _ = data.db.execute(
                "INSERT OR IGNORE INTO question_usage (id, user_id, question_key, exam_type, accessed_at) VALUES (?, ?, ?, ?, ?)",
                libsql::params![id.clone(), user_id.clone(), body.question_key.clone(), body.exam_type.clone(), now.clone()],
            ).await;

            let new_count = count + 1;
            HttpResponse::Ok().json(serde_json::json!({
                "allowed": true,
                "is_activated": false,
                "total_used": new_count,
                "limit": FREE_QUESTION_LIMIT,
                "remaining": (FREE_QUESTION_LIMIT - new_count).max(0),
            }))
        }
        Ok(None) => HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "User not found"
        })),
        Err(e) => {
            log::error!("Track usage error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn usage_status(
    req: HttpRequest,
    data: web::Data<AppState>,
) -> HttpResponse {
    let user_id = match extract_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "Unauthorized"
        })),
    };

    let user = data.db.fetch_optional::<User>("SELECT * FROM users WHERE id = ?", libsql::params![user_id.clone()])
        .await;

    match user {
        Ok(Some(u)) if u.is_active => {
            HttpResponse::Ok().json(UsageStatusResponse {
                total_used: 0,
                limit: 0,
                remaining: 0,
                is_activated: true,
            })
        }
        Ok(Some(_)) => {
            let count = data.db.fetch_scalar::<i64>(
                "SELECT COUNT(*) FROM question_usage WHERE user_id = ?",
                libsql::params![user_id.clone()],
            )
            .await
            .unwrap_or(0);

            HttpResponse::Ok().json(UsageStatusResponse {
                total_used: count,
                limit: FREE_QUESTION_LIMIT,
                remaining: (FREE_QUESTION_LIMIT - count).max(0),
                is_activated: false,
            })
        }
        Ok(None) => HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "User not found"
        })),
        Err(e) => {
            log::error!("Usage status error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn update_profile(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<UpdateProfileRequest>,
) -> HttpResponse {
    let user_id = match extract_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "Unauthorized"
        })),
    };

    let now = naive_dt_str(Utc::now().naive_utc());

    let result = data.db.execute(
        "UPDATE users SET name = COALESCE(?, name), phone = COALESCE(?, phone), school = COALESCE(?, school), target_exam = COALESCE(?, target_exam), target_score = COALESCE(?, target_score), updated_at = ? WHERE id = ?",
        libsql::params![opt_str(body.name.clone()), opt_str(body.phone.clone()), opt_str(body.school.clone()), opt_str(body.target_exam.clone()), opt_str(body.target_score.clone()), now.clone(), user_id.clone()],
    ).await;

    match result {
        Ok(_) => {
            let user = data.db.fetch_one::<User>(
                "SELECT * FROM users WHERE id = ?",
                libsql::params![user_id.clone()],
            )
            .await
            .unwrap();

            HttpResponse::Ok().json(UserResponse::from_user_with_verification(user, &data.db).await)
        }
        Err(e) => {
            log::error!("Update profile error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to update profile"
            }))
        }
    }
}

pub async fn update_password(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<UpdatePasswordRequest>,
) -> HttpResponse {
    let user_id = match extract_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "Unauthorized"
        })),
    };

    let user = data.db.fetch_optional::<User>("SELECT * FROM users WHERE id = ?", libsql::params![user_id.clone()])
        .await;

    match user {
        Ok(Some(u)) => {
            if !verify(&body.current_password, &u.password_hash).unwrap_or(false) {
                return HttpResponse::BadRequest().json(serde_json::json!({
                    "error": "Current password is incorrect"
                }));
            }

            if let Err(msg) = validate_password(&body.new_password) {
                return HttpResponse::BadRequest().json(serde_json::json!({ "error": msg }));
            }

            let password_hash = match hash(&body.new_password, DEFAULT_COST) {
                Ok(h) => h,
                Err(_) => return HttpResponse::InternalServerError().json(serde_json::json!({
                    "error": "Failed to hash password"
                })),
            };

            let now = naive_dt_str(Utc::now().naive_utc());
            let _ = data.db.execute(
                "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                libsql::params![password_hash.clone(), now.clone(), user_id.clone()],
            ).await;

            HttpResponse::Ok().json(serde_json::json!({
                "message": "Password updated successfully"
            }))
        }
        Ok(None) => HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "User not found"
        })),
        Err(e) => {
            log::error!("Update password error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn get_settings(
    req: HttpRequest,
    data: web::Data<AppState>,
) -> HttpResponse {
    let user_id = match extract_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "Unauthorized"
        })),
    };

    if let Err(e) = require_active_user(&data.db, &user_id).await {
        return HttpResponse::Forbidden().json(serde_json::json!({
            "error": "Account deactivated",
            "message": "Your account has been deactivated."
        }));
    }

    let settings = data.db.fetch_optional::<UserSettings>(
        "SELECT * FROM user_settings WHERE user_id = ?",
        libsql::params![user_id.clone()],
    ).await;

    match settings {
        Ok(Some(s)) => HttpResponse::Ok().json(s),
        Ok(None) => {
            let _ = data.db.execute(
                "INSERT INTO user_settings (user_id, notifications, email_updates, sound_effects, dark_mode, auto_save, show_explanations, timer_warning) VALUES (?, 1, 0, 1, 0, 1, 1, 1)",
                libsql::params![user_id.clone()],
            ).await;

            let settings = data.db.fetch_one::<UserSettings>(
                "SELECT * FROM user_settings WHERE user_id = ?",
                libsql::params![user_id.clone()],
            )
            .await
            .unwrap();

            HttpResponse::Ok().json(settings)
        }
        Err(e) => {
            log::error!("Get settings error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn update_settings(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<UpdateSettingsRequest>,
) -> HttpResponse {
    let user_id = match extract_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({
            "error": "Unauthorized"
        })),
    };

    if let Err(e) = require_active_user(&data.db, &user_id).await {
        return HttpResponse::Forbidden().json(serde_json::json!({
            "error": "Account deactivated",
            "message": "Your account has been deactivated."
        }));
    }

    let _ = data.db.execute(
        "INSERT INTO user_settings (user_id, notifications, email_updates, sound_effects, dark_mode, auto_save, show_explanations, timer_warning) VALUES (?, 1, 0, 1, 0, 1, 1, 1) ON CONFLICT(user_id) DO NOTHING",
        libsql::params![user_id.clone()],
    ).await;

    let result = data.db.execute(
        "UPDATE user_settings SET notifications = COALESCE(?, notifications), email_updates = COALESCE(?, email_updates), sound_effects = COALESCE(?, sound_effects), dark_mode = COALESCE(?, dark_mode), auto_save = COALESCE(?, auto_save), show_explanations = COALESCE(?, show_explanations), timer_warning = COALESCE(?, timer_warning) WHERE user_id = ?",
        libsql::params![opt_bool(body.notifications), opt_bool(body.email_updates), opt_bool(body.sound_effects), opt_bool(body.dark_mode), opt_bool(body.auto_save), opt_bool(body.show_explanations), opt_bool(body.timer_warning), user_id.clone()],
    ).await;

    match result {
        Ok(_) => {
            let settings = data.db.fetch_one::<UserSettings>(
                "SELECT * FROM user_settings WHERE user_id = ?",
                libsql::params![user_id.clone()],
            )
            .await
            .unwrap();

            HttpResponse::Ok().json(settings)
        }
        Err(e) => {
            log::error!("Update settings error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to update settings"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// Public exam endpoints (for students)
// ---------------------------------------------------------------------------

pub async fn list_public_exams(data: web::Data<AppState>) -> HttpResponse {
    let exams = data.db.fetch_all::<ExamWithCounts>(
        "SELECT e.id, e.name, e.slug, e.description, e.total_questions, e.time_limit_minutes, e.min_subjects, e.max_subjects, e.is_active, e.icon_url, e.filters, e.created_at, (SELECT COUNT(*) FROM subjects WHERE exam_id = e.id AND is_active = 1) AS subject_count, (SELECT COUNT(*) FROM questions WHERE exam_type = e.slug AND is_active = 1) AS question_count FROM exams e WHERE e.is_active = 1 ORDER BY e.created_at DESC",
        libsql::params![],
    ).await;

    match exams {
        Ok(exams) => HttpResponse::Ok().json(serde_json::json!({
            "exams": exams,
            "total": exams.len(),
        })),
        Err(e) => {
            log::error!("List public exams error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn list_public_exam_subjects(
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let exam_id = path.into_inner();

    let subjects = data.db.fetch_all::<SubjectWithCount>(
        "SELECT s.id, s.exam_id, s.name, s.slug, s.description, s.is_active, s.created_at,
                (SELECT COUNT(*) FROM questions q WHERE q.subject_id = s.id AND q.is_active = 1) AS question_count
         FROM subjects s WHERE s.exam_id = ? AND s.is_active = 1 ORDER BY s.name",
        libsql::params![exam_id.clone()],
    ).await;

    match subjects {
        Ok(subjects) => HttpResponse::Ok().json(serde_json::json!({
            "subjects": subjects,
            "total": subjects.len(),
        })),
        Err(e) => {
            log::error!("List public exam subjects error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn list_public_subject_topics(
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let subject_id = path.into_inner();

    let topics = data.db.fetch_all::<Topic>(
        "SELECT * FROM topics WHERE subject_id = ? AND is_active = 1 ORDER BY name",
        libsql::params![subject_id.clone()],
    ).await;

    match topics {
        Ok(topics) => HttpResponse::Ok().json(serde_json::json!({
            "topics": topics,
            "total": topics.len(),
        })),
        Err(e) => {
            log::error!("List public subject topics error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// Helper: extract user ID from JWT
// ---------------------------------------------------------------------------

fn get_user_id(req: &HttpRequest, secret: &str) -> Option<String> {
    let auth = req.headers().get("Authorization")?;
    let val = auth.to_str().ok()?;
    let token = val.strip_prefix("Bearer ")?;
    let token_data = jsonwebtoken::decode::<Claims>(
        token,
        &jsonwebtoken::DecodingKey::from_secret(secret.as_bytes()),
        &jsonwebtoken::Validation::default(),
    )
    .ok()?;
    Some(token_data.claims.sub)
}

// ---------------------------------------------------------------------------
// Activation
// ---------------------------------------------------------------------------

pub async fn activate_account(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<ActivateRequest>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    let key_code = body.key_code.trim().to_uppercase();

    // Find the activation key
    let key = data.db.fetch_optional::<ActivationKey>(
        "SELECT * FROM activation_keys WHERE key_code = ? AND is_active = 1",
        libsql::params![key_code.clone()],
    ).await;

    match key {
        Ok(Some(key)) => {
            // Check if key is expired
            if let Some(expires_at) = key.expires_at {
                if expires_at < Utc::now().naive_utc() {
                    return HttpResponse::BadRequest().json(serde_json::json!({
                        "error": "Activation key has expired"
                    }));
                }
            }

            // Atomic check and increment to prevent race condition
            let increment_result = data.db.execute(
                "UPDATE activation_keys SET used_count = used_count + 1 WHERE id = ? AND used_count < max_uses AND is_active = 1",
                libsql::params![key.id.clone()],
            ).await;

            match increment_result {
                Ok(rows_affected) if rows_affected == 0 => {
                    return HttpResponse::BadRequest().json(serde_json::json!({
                        "error": "Activation key has no remaining uses"
                    }));
                }
                Ok(_) => {}
                Err(e) => {
                    log::error!("Activation key increment error: {}", e);
                    return HttpResponse::InternalServerError().json(serde_json::json!({
                        "error": "Internal server error"
                    }));
                }
            }

            // Activate user
            let now = naive_dt_str(Utc::now().naive_utc());
            let result = data.db.execute(
                "UPDATE users SET is_active = 1, updated_at = ? WHERE id = ?",
                libsql::params![now.clone(), user_id.clone()],
            ).await;

            match result {
                Ok(_) => {
                    // Fetch updated user
                    if let Ok(updated_user) = data.db.fetch_one::<User>(
                        "SELECT * FROM users WHERE id = ?",
                        libsql::params![user_id.clone()],
                    ).await
                    {
                        let resp = UserResponse::from_user_with_verification(updated_user, &data.db).await;
                        HttpResponse::Ok().json(serde_json::json!({
                            "message": "Account activated successfully",
                            "user": resp,
                            "exam_type": key.exam_type,
                            "activated_at": now,
                        }))
                    } else {
                        HttpResponse::Ok().json(serde_json::json!({
                            "message": "Account activated successfully",
                            "exam_type": key.exam_type,
                            "activated_at": now,
                        }))
                    }
                }
                Err(e) => {
                    log::error!("Activate account error: {}", e);
                    HttpResponse::InternalServerError().json(serde_json::json!({
                        "error": "Failed to activate account"
                    }))
                }
            }
        }
        Ok(None) => HttpResponse::BadRequest().json(serde_json::json!({
            "error": "Invalid activation key"
        })),
        Err(e) => {
            log::error!("Activate account lookup error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

pub async fn check_activation_status(
    req: HttpRequest,
    data: web::Data<AppState>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    let user = data.db.fetch_one::<User>(
        "SELECT * FROM users WHERE id = ?",
        libsql::params![user_id.clone()],
    ).await;

    match user {
        Ok(user) => HttpResponse::Ok().json(serde_json::json!({
            "is_active": user.is_active,
        })),
        Err(e) => {
            log::error!("Check activation status error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// Get user's activation key
// ---------------------------------------------------------------------------

pub async fn get_activation_key(
    req: HttpRequest,
    data: web::Data<AppState>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    let key = data.db.fetch_optional::<ActivationKey>(
        "SELECT * FROM activation_keys WHERE created_by = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1",
        libsql::params![user_id.clone()],
    ).await;

    match key {
        Ok(Some(k)) => HttpResponse::Ok().json(serde_json::json!({
            "key_code": k.key_code,
            "exam_type": k.exam_type,
            "is_used": k.used_count >= k.max_uses,
            "created_at": k.created_at,
        })),
        Ok(None) => HttpResponse::Ok().json(serde_json::json!({
            "key_code": Option::<String>::None,
            "message": "No activation key found",
        })),
        Err(e) => {
            log::error!("Get activation key error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Internal server error"
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// Exam Sessions
// ---------------------------------------------------------------------------

pub async fn create_exam_session(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<CreateSessionRequest>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    if let Err(e) = require_active_user(&data.db, &user_id).await {
        return HttpResponse::Forbidden().json(serde_json::json!({
            "error": "Account deactivated",
            "message": "Your account has been deactivated. Please contact support or activate your account."
        }));
    }

    let id = Uuid::new_v4().to_string();
    let now_str = naive_dt_str(Utc::now().naive_utc());
    let mode = body.mode.as_deref().unwrap_or("study");
    let mut question_count = body.question_count.unwrap_or(30);
    let duration = body.duration_minutes.unwrap_or(60);
    let expires_at_str = naive_dt_str(Utc::now().naive_utc() + chrono::Duration::minutes(duration as i64));
    let subjects_json = serde_json::to_string(&body.subjects.as_ref().unwrap_or(&vec![])).unwrap_or_else(|_| "[]".into());
    let filter_values_json = body.filter_values.as_ref().map(|v| v.to_string());

    // Cap questions for non-activated users
    let is_active: (i32,) = data.db.fetch_one::<(i32,)>(
        "SELECT is_active FROM users WHERE id = ?",
        libsql::params![user_id.clone()],
    )
    .await
    .unwrap_or((0,));
    if is_active.0 == 0 {
        // Lifetime free-question usage (same all-time count as track_usage)
        let used: i64 = data.db.fetch_scalar::<i64>(
            "SELECT COUNT(*) FROM question_usage WHERE user_id = ?",
            libsql::params![user_id.clone()],
        )
        .await
        .unwrap_or(0);
        let remaining = (FREE_QUESTION_LIMIT - used).max(0);
        if remaining < question_count as i64 {
            question_count = remaining as i32;
        }
    }

    let result = data.db.execute(
        "INSERT INTO exam_sessions (id, user_id, exam_type, mode, subjects, question_count, duration_minutes, status, started_at, expires_at, filter_values) VALUES (?, ?, ?, ?, ?, ?, ?, 'in_progress', ?, ?, ?)",
        libsql::params![id.clone(), user_id.clone(), body.exam_type.clone(), mode.clone(), subjects_json.clone(), question_count.clone(), duration.clone(), now_str.clone(), expires_at_str.clone(), opt_str(filter_values_json.clone())],
    ).await;

    match result {
        Ok(_) => {
            let session = data.db.fetch_one::<ExamSession>(
                "SELECT * FROM exam_sessions WHERE id = ?",
                libsql::params![id.clone()],
            )
            .await
            .unwrap();

            // Register auto-submit job (fires at expires_at + 5min grace)
            if let Some(ref expires_at) = session.expires_at {
                data.jobs.register_auto_submit(id.clone(), *expires_at, data.db.clone()).await;
            }

            HttpResponse::Created().json(session)
        }
        Err(e) => {
            log::error!("Create exam session error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Failed to create session"}))
        }
    }
}

pub async fn get_exam_session(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    if let Err(e) = require_active_user(&data.db, &user_id).await {
        return HttpResponse::Forbidden().json(serde_json::json!({
            "error": "Account deactivated",
            "message": "Your account has been deactivated."
        }));
    }

    let session_id = path.into_inner();

    let session = data.db.fetch_optional::<ExamSession>(
        "SELECT * FROM exam_sessions WHERE id = ? AND user_id = ?",
        libsql::params![session_id.clone(), user_id.clone()],
    ).await;

    match session {
        Ok(Some(mut session)) => {
            // Check if session has expired
            if let Some(expires_at) = &session.expires_at {
                if *expires_at < Utc::now().naive_utc() {
                    // Auto-mark as expired
                    let _ = data.db.execute(
                        "UPDATE exam_sessions SET status = 'expired' WHERE id = ? AND status = 'in_progress'",
                        libsql::params![session_id.clone()],
                    ).await;
                    return HttpResponse::BadRequest().json(serde_json::json!({
                        "error": "Session has expired",
                        "message": "Your exam session has timed out. Please start a new session."
                    }));
                }
            }
            let subject_ids: Vec<String> = serde_json::from_str(&session.subjects).unwrap_or_default();
            let stored_order: Vec<String> = serde_json::from_str(session.question_order.as_deref().unwrap_or("[]")).unwrap_or_default();

            let questions = select_session_questions(
                &data,
                &session.exam_type,
                &subject_ids,
                session.question_count,
                session.filter_values.as_deref(),
            )
            .await;

            // Keep the stored question_count in sync with what was actually
            // delivered so results/history/share agree with the in-exam header.
            let delivered_count = questions.len() as i32;
            if delivered_count != session.question_count {
                let _ = data.db.execute(
                    "UPDATE exam_sessions SET question_count = ? WHERE id = ?",
                    libsql::params![delivered_count, session_id.clone()],
                ).await;
                session.question_count = delivered_count;
            }

            // If no stored order, save the current random order
            if stored_order.is_empty() && !questions.is_empty() {
                let order_ids: Vec<&str> = questions.iter().map(|q| q.id.as_str()).collect();
                let order_json = serde_json::to_string(&order_ids).unwrap_or_else(|_| "[]".into());
                let _ = data.db.execute(
                    "UPDATE exam_sessions SET question_order = ? WHERE id = ?",
                    libsql::params![order_json.clone(), session_id.clone()],
                ).await;
            }

            // Sort questions by stored order if available
            let mut sorted_questions = questions;
            if !stored_order.is_empty() {
                sorted_questions.sort_by(|a, b| {
                    let pos_a = stored_order.iter().position(|id| id == &a.id).unwrap_or(usize::MAX);
                    let pos_b = stored_order.iter().position(|id| id == &b.id).unwrap_or(usize::MAX);
                    pos_a.cmp(&pos_b)
                });
            }

            // Fetch existing answers
            let existing_answers = data.db.fetch_all::<ExamAnswer>(
                "SELECT * FROM exam_answers WHERE session_id = ?",
                libsql::params![session_id.clone()],
            )
            .await
            .unwrap_or_default();

            let answers_map: std::collections::HashMap<String, ExamAnswer> = existing_answers
                .into_iter()
                .map(|a| (a.question_id.clone(), a))
                .collect();

            let session_questions: Vec<SessionQuestion> = sorted_questions
                .into_iter()
                .map(|q| {
                    let answer = answers_map.get(&q.id);
                    SessionQuestion {
                        id: q.id,
                        question_text: q.question_text,
                        options: q.options,
                        subject_name: q.subject_name,
                        topic_name: q.topic_name,
                        difficulty: q.difficulty,
                        user_answer: answer.and_then(|a| a.selected_answer.clone()),
                        is_correct: answer.and_then(|a| a.is_correct),
                    }
                })
                .collect();

            HttpResponse::Ok().json(SessionResponse {
                session,
                questions: session_questions,
            })
        }
        Ok(None) => HttpResponse::NotFound().json(serde_json::json!({"error": "Session not found"})),
        Err(e) => {
            log::error!("Get exam session error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Internal server error"}))
        }
    }
}

struct ExamSessionQuestion {
    id: String,
    question_text: String,
    options: Vec<String>,
    explanation: Option<String>,
    correct_answer: String,
    subject_name: Option<String>,
    topic_name: Option<String>,
    difficulty: String,
}

impl FromRow for ExamSessionQuestion {
    fn from_row(row: &libsql::Row) -> Result<Self, String> {
        Ok(Self {
            id: row.get(0).map_err(|e| e.to_string())?,
            question_text: row.get(1).map_err(|e| e.to_string())?,
            options: {
                let raw: String = row.get(2).map_err(|e| e.to_string())?;
                crate::models::parse_options(&raw)
            },
            explanation: row.get(3).map_err(|e| e.to_string())?,
            correct_answer: row.get(4).map_err(|e| e.to_string())?,
            subject_name: row.get(5).map_err(|e| e.to_string())?,
            topic_name: row.get(6).map_err(|e| e.to_string())?,
            difficulty: row.get(7).map_err(|e| e.to_string())?,
        })
    }
}

/// Picks a random set of questions for a session or offline pack, honouring
/// subject selection and the session's stored `filter_values`. Shared by
/// `get_exam_session` and `create_offline_pack`.
async fn select_session_questions(
    data: &web::Data<AppState>,
    exam_type: &str,
    subject_ids: &[String],
    question_count: i32,
    filter_values_json: Option<&str>,
) -> Vec<ExamSessionQuestion> {
    if question_count <= 0 {
        return Vec::new();
    }

    let filter_vals: serde_json::Value =
        serde_json::from_str(filter_values_json.unwrap_or("{}")).unwrap_or(serde_json::json!({}));

    // Build dynamic WHERE clauses from filter_values
    let mut extra_where = String::new();
    let mut filter_binds: Vec<String> = Vec::new();

    // year filter
    if let Some(year) = filter_vals.get("year").and_then(|v| v.as_str()) {
        if !year.is_empty() {
            extra_where.push_str(" AND q.year = ?");
            filter_binds.push(year.to_string());
        }
    }

    // year_of_study filter
    if let Some(yos) = filter_vals.get("year_of_study").and_then(|v| v.as_str()) {
        if !yos.is_empty() {
            extra_where.push_str(" AND q.year_of_study = ?");
            filter_binds.push(yos.to_string());
        }
    }

    // topic filter (array of topic IDs)
    if let Some(topics) = filter_vals.get("topic").and_then(|v| v.as_array()) {
        let topic_ids: Vec<String> = topics.iter().filter_map(|v| v.as_str().map(String::from)).collect();
        if !topic_ids.is_empty() {
            let placeholders: Vec<String> = topic_ids.iter().map(|_| "?".to_string()).collect();
            extra_where.push_str(&format!(" AND q.topic_id IN ({})", placeholders.join(",")));
            filter_binds.extend(topic_ids);
        }
    }

    // difficulty filter
    if let Some(diff) = filter_vals.get("difficulty").and_then(|v| v.as_str()) {
        if !diff.is_empty() {
            extra_where.push_str(" AND q.difficulty = ?");
            filter_binds.push(diff.to_string());
        }
    }

    if subject_ids.is_empty() {
        let query_str = format!(
            "SELECT q.id, q.question_text, q.options, q.explanation, q.correct_answer, s.name as subject_name, t.name as topic_name, q.difficulty
             FROM questions q
             LEFT JOIN subjects s ON q.subject_id = s.id
             LEFT JOIN topics t ON q.topic_id = t.id
             WHERE q.exam_type = ? AND q.is_active = 1{} ORDER BY RANDOM() LIMIT ?",
            extra_where
        );
        let mut params: Vec<libsql::Value> = Vec::new();
        params.push(libsql::Value::from(exam_type.to_string()));
        for b in &filter_binds {
            params.push(libsql::Value::from(b.clone()));
        }
        params.push(libsql::Value::from(question_count));

        return match data.db.fetch_all::<ExamSessionQuestion>(&query_str, params).await {
            Ok(qs) => qs,
            Err(e) => {
                log::error!("select_session_questions (no subjects) failed: {}", e);
                Vec::new()
            }
        };
    }

    let mut all_questions = Vec::new();
    let n = subject_ids.len() as i32;
    let base = question_count / n;
    let mut remainder = question_count % n;

    // Even split with remainder distributed across the first subjects,
    // each capped at what the query returns (available questions).
    let mut fetched: Vec<(String, Vec<ExamSessionQuestion>)> = Vec::new();
    for sid in subject_ids {
        let mut allocation = base;
        if remainder > 0 {
            allocation += 1;
            remainder -= 1;
        }
        if allocation <= 0 {
            fetched.push((sid.clone(), Vec::new()));
            continue;
        }
        let query_str = format!(
            "SELECT q.id, q.question_text, q.options, q.explanation, q.correct_answer, s.name as subject_name, t.name as topic_name, q.difficulty
             FROM questions q
             LEFT JOIN subjects s ON q.subject_id = s.id
             LEFT JOIN topics t ON q.topic_id = t.id
             WHERE q.subject_id = ? AND q.is_active = 1{} ORDER BY RANDOM() LIMIT ?",
            extra_where
        );
        let mut params: Vec<libsql::Value> = Vec::new();
        params.push(libsql::Value::from(sid.clone()));
        for b in &filter_binds {
            params.push(libsql::Value::from(b.clone()));
        }
        params.push(libsql::Value::from(allocation));

        let qs = match data.db.fetch_all::<ExamSessionQuestion>(&query_str, params).await {
            Ok(qs) => qs,
            Err(e) => {
                log::error!("select_session_questions (subject {}) failed: {}", sid, e);
                Vec::new()
            }
        };
        fetched.push((sid.clone(), qs));
    }

    // Top up from subjects with spare capacity until the requested
    // total is met (or every subject is exhausted).
    let mut delivered: usize = fetched.iter().map(|(_, qs)| qs.len()).sum();
    if delivered < question_count as usize {
        for (sid, qs) in fetched.iter_mut() {
            if delivered >= question_count as usize {
                break;
            }
            let count_query = format!(
                "SELECT COUNT(*) FROM questions q WHERE q.subject_id = ? AND q.is_active = 1{}",
                extra_where
            );
            let mut cparams: Vec<libsql::Value> = Vec::new();
            cparams.push(libsql::Value::from(sid.clone()));
            for b in &filter_binds {
                cparams.push(libsql::Value::from(b.clone()));
            }
            let available: i64 = data.db.fetch_scalar::<i64>(&count_query, cparams).await.unwrap_or(0);
            let capacity = (available as usize).saturating_sub(qs.len());
            if capacity == 0 {
                continue;
            }
            let top_up = capacity.min(question_count as usize - delivered);
            if top_up == 0 {
                continue;
            }
            // Exclude questions already fetched for this subject
            let exclude_ids: Vec<String> = qs.iter().map(|q| format!("'{}'", q.id.replace('\'', "''"))).collect();
            let exclude_clause = if exclude_ids.is_empty() {
                String::new()
            } else {
                format!(" AND q.id NOT IN ({})", exclude_ids.join(","))
            };
            let query_str = format!(
                "SELECT q.id, q.question_text, q.options, q.explanation, q.correct_answer, s.name as subject_name, t.name as topic_name, q.difficulty
                 FROM questions q
                 LEFT JOIN subjects s ON q.subject_id = s.id
                 LEFT JOIN topics t ON q.topic_id = t.id
                 WHERE q.subject_id = ? AND q.is_active = 1{}{} ORDER BY RANDOM() LIMIT ?",
                extra_where, exclude_clause
            );
            let mut params: Vec<libsql::Value> = Vec::new();
            params.push(libsql::Value::from(sid.clone()));
            for b in &filter_binds {
                params.push(libsql::Value::from(b.clone()));
            }
            params.push(libsql::Value::from(top_up as i32));
            let extra_qs = match data.db.fetch_all::<ExamSessionQuestion>(&query_str, params).await {
                Ok(qs) => qs,
                Err(e) => {
                    log::error!("select_session_questions (top-up {}) failed: {}", sid, e);
                    Vec::new()
                }
            };
            delivered += extra_qs.len();
            qs.extend(extra_qs);
        }
    }

    for (_, qs) in fetched {
        all_questions.extend(qs);
    }
    all_questions
}

pub async fn submit_answer(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
    body: web::Json<SubmitAnswerRequest>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };
    let session_id = path.into_inner();

    // Verify session belongs to user and is in progress
    let session = data.db.fetch_optional::<ExamSession>(
        "SELECT * FROM exam_sessions WHERE id = ? AND user_id = ? AND status = 'in_progress'",
        libsql::params![session_id.clone(), user_id.clone()],
    ).await;

    match session {
        Ok(Some(s)) => {
            // Check if session has expired
            if let Some(expires_at) = &s.expires_at {
                if *expires_at < Utc::now().naive_utc() {
                    let _ = data.db.execute(
                        "UPDATE exam_sessions SET status = 'expired' WHERE id = ?",
                        libsql::params![session_id.clone()],
                    ).await;
                    return HttpResponse::BadRequest().json(serde_json::json!({
                        "error": "Session has expired"
                    }));
                }
            }
        }
        Ok(None) => return HttpResponse::NotFound().json(serde_json::json!({"error": "Session not found or already completed"})),
        Err(_) => return HttpResponse::InternalServerError().json(serde_json::json!({"error": "Internal server error"})),
    }

    // Get correct answer
    let question = data.db.fetch_optional::<(String,)>(
        "SELECT correct_answer FROM questions WHERE id = ?",
        libsql::params![body.question_id.clone()],
    ).await;

    let correct_answer = match question {
        Ok(Some(ca)) => ca.0,
        _ => return HttpResponse::NotFound().json(serde_json::json!({"error": "Question not found"})),
    };

    let is_correct = body.selected_answer.to_uppercase() == correct_answer;
    let answer_id = Uuid::new_v4().to_string();
    let now = naive_dt_str(Utc::now().naive_utc());

    let result = data.db.execute(
        "INSERT INTO exam_answers (id, session_id, question_id, selected_answer, is_correct, time_spent_seconds, answered_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(session_id, question_id) DO UPDATE SET selected_answer = excluded.selected_answer, is_correct = excluded.is_correct, time_spent_seconds = excluded.time_spent_seconds, answered_at = excluded.answered_at",
        libsql::params![answer_id.clone(), session_id.clone(), body.question_id.clone(), body.selected_answer.clone().to_uppercase(), is_correct.clone(), body.time_spent_seconds.clone().unwrap_or(0), now.clone()],
    ).await;

    match result {
        Ok(_) => HttpResponse::Ok().json(serde_json::json!({
            "correct": is_correct,
            "correct_answer": correct_answer,
        })),
        Err(e) => {
            log::error!("Submit answer error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Failed to save answer"}))
        }
    }
}

/// Loads the per-question review data (question, options, correct answer,
/// user answer and correctness) for a session, in the order the questions
/// were presented. Falls back to answered-only rows for sessions without a
/// stored question order.
async fn fetch_result_questions(
    data: &web::Data<AppState>,
    session_id: &str,
    question_order: Option<&str>,
) -> Vec<ResultQuestion> {
    const COLS: &str = "q.id, q.question_text, q.options, q.correct_answer, q.explanation, q.difficulty, s.name, t.name, ea.selected_answer, ea.is_correct";

    let order: Vec<String> = question_order
        .and_then(|o| serde_json::from_str::<Vec<String>>(o).ok())
        .unwrap_or_default();

    let mut questions: Vec<ResultQuestion> = Vec::new();

    if !order.is_empty() {
        let placeholders = vec!["?"; order.len()].join(",");
        let sql = format!(
            "SELECT {} FROM questions q
             LEFT JOIN subjects s ON q.subject_id = s.id
             LEFT JOIN topics t ON q.topic_id = t.id
             LEFT JOIN exam_answers ea ON ea.question_id = q.id AND ea.session_id = ?
             WHERE q.id IN ({})",
            COLS, placeholders
        );

        let mut params: Vec<libsql::Value> = vec![libsql::Value::from(session_id.to_string())];
        for id in &order {
            params.push(libsql::Value::from(id.clone()));
        }

        if let Ok(rows) = data.db.fetch_all::<ResultQuestion>(&sql, params).await {
            questions = rows;
        }
        questions.sort_by_key(|q| order.iter().position(|id| id == &q.id).unwrap_or(usize::MAX));
    }

    if questions.is_empty() {
        let sql = format!(
            "SELECT {} FROM exam_answers ea
             JOIN questions q ON ea.question_id = q.id
             LEFT JOIN subjects s ON q.subject_id = s.id
             LEFT JOIN topics t ON q.topic_id = t.id
             WHERE ea.session_id = ?
             ORDER BY ea.answered_at ASC",
            COLS
        );

        if let Ok(rows) = data
            .db
            .fetch_all::<ResultQuestion>(&sql, libsql::params![session_id.to_string()])
            .await
        {
            questions = rows;
        }
    }

    questions
}

pub async fn submit_exam_session(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
    body: web::Json<SubmitAllRequest>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };
    let session_id = path.into_inner();

    // Verify session belongs to user
    let session = data.db.fetch_optional::<ExamSession>(
        "SELECT * FROM exam_sessions WHERE id = ? AND user_id = ?",
        libsql::params![session_id.clone(), user_id.clone()],
    ).await;

    let session = match session {
        Ok(Some(s)) => s,
        Ok(None) => return HttpResponse::NotFound().json(serde_json::json!({"error": "Session not found"})),
        Err(_) => return HttpResponse::InternalServerError().json(serde_json::json!({"error": "Internal server error"})),
    };

    // Save all answers
    for answer in &body.answers {
        let question = data.db.fetch_optional::<(String,)>(
            "SELECT correct_answer FROM questions WHERE id = ?",
            libsql::params![answer.question_id.clone()],
        ).await;

        if let Ok(Some(correct)) = question {
            let is_correct = answer.selected_answer.to_uppercase() == correct.0;
            let answer_id = Uuid::new_v4().to_string();
            let now = naive_dt_str(Utc::now().naive_utc());

            let _ = data.db.execute(
                "INSERT INTO exam_answers (id, session_id, question_id, selected_answer, is_correct, time_spent_seconds, answered_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(session_id, question_id) DO UPDATE SET selected_answer = excluded.selected_answer, is_correct = excluded.is_correct, time_spent_seconds = excluded.time_spent_seconds, answered_at = excluded.answered_at",
                libsql::params![answer_id.clone(), session_id.clone(), answer.question_id.clone(), answer.selected_answer.to_uppercase().clone(), is_correct.clone(), answer.time_spent_seconds.unwrap_or(0).clone(), now.clone()],
            ).await;
        }
    }

    // Calculate results
    let stats = data.db.fetch_one::<(i64, Option<i64>)>(
        "SELECT COUNT(*) as total, SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct FROM exam_answers WHERE session_id = ?",
        libsql::params![session_id.clone()],
    )
    .await
    .unwrap_or((0, Some(0)));

    let total_answered = stats.0 as i32;
    let total_correct = stats.1.unwrap_or(0) as i32;
    let score = if total_answered > 0 { ((total_correct as f64 / total_answered as f64) * 100.0).round() } else { 0.0 };
    let now = naive_dt_str(Utc::now().naive_utc());

    // Update session
    let _ = data.db.execute(
        "UPDATE exam_sessions SET status = 'completed', completed_at = ?, score = ?, total_correct = ?, total_answered = ?, time_spent_seconds = ? WHERE id = ?",
        libsql::params![now.clone(), score.clone(), total_correct.clone(), total_answered.clone(), body.time_spent_seconds.clone().unwrap_or(0), session_id.clone()],
    ).await;

    // Cancel auto-submit job since user submitted manually
    data.jobs.cancel_auto_submit(&session_id).await;

    // Fetch updated session
    let updated_session = data.db.fetch_one::<ExamSession>(
        "SELECT * FROM exam_sessions WHERE id = ?",
        libsql::params![session_id.clone()],
    )
    .await
    .unwrap();

    // Get results by subject
    let by_subject = data.db.fetch_all::<(String, i64, i64)>(
        "SELECT COALESCE(s.name, 'Unknown') as subject_name,
                COUNT(*) as total,
                SUM(CASE WHEN ea.is_correct = 1 THEN 1 ELSE 0 END) as correct
         FROM exam_answers ea
         JOIN questions q ON ea.question_id = q.id
         LEFT JOIN subjects s ON q.subject_id = s.id
         WHERE ea.session_id = ?
         GROUP BY s.name",
        libsql::params![session_id.clone()],
    )
    .await
    .unwrap_or_default()
    .into_iter()
    .map(|(name, total, correct)| SubjectResult {
        subject_name: name,
        correct,
        total,
        percentage: if total > 0 { ((correct as f64 / total as f64) * 100.0).round() } else { 0.0 },
    })
    .collect();

    let by_difficulty = data.db.fetch_all::<(String, i64, i64)>(
        "SELECT COALESCE(q.difficulty, 'medium') as difficulty,
                COUNT(*) as total,
                SUM(CASE WHEN ea.is_correct = 1 THEN 1 ELSE 0 END) as correct
         FROM exam_answers ea
         JOIN questions q ON ea.question_id = q.id
         WHERE ea.session_id = ?
         GROUP BY q.difficulty",
        libsql::params![session_id.clone()],
    )
    .await
    .unwrap_or_default()
    .into_iter()
    .map(|(diff, total, correct)| DifficultyResult {
        difficulty: diff,
        correct,
        total,
        percentage: if total > 0 { ((correct as f64 / total as f64) * 100.0).round() } else { 0.0 },
    })
    .collect();

    let review_questions = fetch_result_questions(&data, &session_id, session.question_order.as_deref()).await;

    HttpResponse::Ok().json(SessionResult {
        session: updated_session,
        total_correct,
        total_answered,
        score,
        by_subject,
        by_difficulty,
        questions: review_questions,
    })
}

pub async fn list_exam_sessions(
    req: HttpRequest,
    data: web::Data<AppState>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    if let Err(e) = require_active_user(&data.db, &user_id).await {
        return HttpResponse::Forbidden().json(serde_json::json!({
            "error": "Account deactivated",
            "message": "Your account has been deactivated."
        }));
    }

    let sessions = data.db.fetch_all::<ExamSession>(
        "SELECT * FROM exam_sessions WHERE user_id = ? ORDER BY started_at DESC LIMIT 50",
        libsql::params![user_id.clone()],
    ).await;

    match sessions {
        Ok(sessions) => HttpResponse::Ok().json(serde_json::json!({
            "sessions": sessions,
            "total": sessions.len(),
        })),
        Err(e) => {
            log::error!("List exam sessions error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Internal server error"}))
        }
    }
}

pub async fn get_session_results(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };
    let session_id = path.into_inner();

    let session = data.db.fetch_optional::<ExamSession>(
        "SELECT * FROM exam_sessions WHERE id = ? AND user_id = ?",
        libsql::params![session_id.clone(), user_id.clone()],
    ).await;

    match session {
        Ok(Some(session)) => {
            let by_subject = data.db.fetch_all::<(String, i64, i64)>(
                "SELECT COALESCE(s.name, 'Unknown') as subject_name,
                        COUNT(*) as total,
                        SUM(CASE WHEN ea.is_correct = 1 THEN 1 ELSE 0 END) as correct
                 FROM exam_answers ea
                 JOIN questions q ON ea.question_id = q.id
                 LEFT JOIN subjects s ON q.subject_id = s.id
                 WHERE ea.session_id = ?
                 GROUP BY s.name",
                libsql::params![session_id.clone()],
            )
            .await
            .unwrap_or_default()
            .into_iter()
            .map(|(name, total, correct)| SubjectResult {
                subject_name: name,
                correct,
                total,
                percentage: if total > 0 { ((correct as f64 / total as f64) * 100.0).round() } else { 0.0 },
            })
            .collect();

            let by_difficulty = data.db.fetch_all::<(String, i64, i64)>(
                "SELECT COALESCE(q.difficulty, 'medium') as difficulty,
                        COUNT(*) as total,
                        SUM(CASE WHEN ea.is_correct = 1 THEN 1 ELSE 0 END) as correct
                 FROM exam_answers ea
                 JOIN questions q ON ea.question_id = q.id
                 WHERE ea.session_id = ?
                 GROUP BY q.difficulty",
                libsql::params![session_id.clone()],
            )
            .await
            .unwrap_or_default()
            .into_iter()
            .map(|(diff, total, correct)| DifficultyResult {
                difficulty: diff,
                correct,
                total,
                percentage: if total > 0 { ((correct as f64 / total as f64) * 100.0).round() } else { 0.0 },
            })
            .collect();

            let total_correct = session.total_correct.unwrap_or(0);
            let total_answered = session.total_answered.unwrap_or(0);
            let score = session.score.unwrap_or(0.0);

            let review_questions =
                fetch_result_questions(&data, &session_id, session.question_order.as_deref()).await;

            HttpResponse::Ok().json(SessionResult {
                session,
                total_correct,
                total_answered,
                score,
                by_subject,
                by_difficulty,
                questions: review_questions,
            })
        }
        Ok(None) => HttpResponse::NotFound().json(serde_json::json!({"error": "Session not found"})),
        Err(e) => {
            log::error!("Get session results error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Internal server error"}))
        }
    }
}

pub async fn abandon_session(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };
    let session_id = path.into_inner();

    let now = naive_dt_str(Utc::now().naive_utc());
    let result = data.db.execute(
        "UPDATE exam_sessions SET status = 'abandoned', completed_at = ? WHERE id = ? AND user_id = ? AND status = 'in_progress'",
        libsql::params![now.clone(), session_id.clone(), user_id.clone()],
    ).await;

    match result {
        Ok(_) => {
            data.jobs.cancel_auto_submit(&session_id).await;
            HttpResponse::Ok().json(serde_json::json!({"message": "Session abandoned"}))
        }
        Err(e) => {
            log::error!("Abandon session error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Internal server error"}))
        }
    }
}

// ---------------------------------------------------------------------------
// Offline packs & offline session sync (desktop offline exams)
// ---------------------------------------------------------------------------

/// Builds a full `SessionResult` (subject/difficulty breakdown + ordered
/// review questions) from a stored session row.
async fn build_session_result(data: &web::Data<AppState>, session: ExamSession) -> SessionResult {
    let by_subject = data.db.fetch_all::<(String, i64, i64)>(
        "SELECT COALESCE(s.name, 'Unknown') as subject_name,
                COUNT(*) as total,
                SUM(CASE WHEN ea.is_correct = 1 THEN 1 ELSE 0 END) as correct
         FROM exam_answers ea
         JOIN questions q ON ea.question_id = q.id
         LEFT JOIN subjects s ON q.subject_id = s.id
         WHERE ea.session_id = ?
         GROUP BY s.name",
        libsql::params![session.id.clone()],
    )
    .await
    .unwrap_or_default()
    .into_iter()
    .map(|(name, total, correct)| SubjectResult {
        subject_name: name,
        correct,
        total,
        percentage: if total > 0 { ((correct as f64 / total as f64) * 100.0).round() } else { 0.0 },
    })
    .collect();

    let by_difficulty = data.db.fetch_all::<(String, i64, i64)>(
        "SELECT COALESCE(q.difficulty, 'medium') as difficulty,
                COUNT(*) as total,
                SUM(CASE WHEN ea.is_correct = 1 THEN 1 ELSE 0 END) as correct
         FROM exam_answers ea
         JOIN questions q ON ea.question_id = q.id
         WHERE ea.session_id = ?
         GROUP BY q.difficulty",
        libsql::params![session.id.clone()],
    )
    .await
    .unwrap_or_default()
    .into_iter()
    .map(|(diff, total, correct)| DifficultyResult {
        difficulty: diff,
        correct,
        total,
        percentage: if total > 0 { ((correct as f64 / total as f64) * 100.0).round() } else { 0.0 },
    })
    .collect();

    let review_questions =
        fetch_result_questions(data, &session.id, session.question_order.as_deref()).await;

    SessionResult {
        total_correct: session.total_correct.unwrap_or(0),
        total_answered: session.total_answered.unwrap_or(0),
        score: session.score.unwrap_or(0.0),
        by_subject,
        by_difficulty,
        questions: review_questions,
        session,
    }
}

fn offline_ts_to_naive(ts: i64) -> Option<chrono::NaiveDateTime> {
    chrono::DateTime::from_timestamp(ts, 0).map(|dt| dt.naive_utc())
}

/// `POST /auth/offline-packs` — downloads a random set of questions (with
/// correct answers + explanations) so a client can take the exam later
/// without a network connection. Free users are capped by (and burn) the
/// same lifetime quota as `track_usage`.
pub async fn create_offline_pack(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<OfflinePackRequest>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    if require_active_user(&data.db, &user_id).await.is_err() {
        return HttpResponse::Forbidden().json(serde_json::json!({
            "error": "Account deactivated",
            "message": "Your account has been deactivated."
        }));
    }

    let mode = body.mode.as_deref().unwrap_or("exam").to_string();
    let subjects: Vec<String> = body.subjects.clone().unwrap_or_default();
    let mut question_count = body.question_count.unwrap_or(30).max(1).min(200);
    let duration_minutes = body.duration_minutes.unwrap_or(60).max(1).min(480);
    let filter_values_json = body.filter_values.as_ref().map(|v| v.to_string());

    // Free users: cap to the remaining lifetime quota (same rule as
    // create_exam_session).
    let is_active: (i32,) = data.db.fetch_one::<(i32,)>(
        "SELECT is_active FROM users WHERE id = ?",
        libsql::params![user_id.clone()],
    )
    .await
    .unwrap_or((0,));

    if is_active.0 == 0 {
        let used: i64 = data.db.fetch_scalar::<i64>(
            "SELECT COUNT(*) FROM question_usage WHERE user_id = ?",
            libsql::params![user_id.clone()],
        )
        .await
        .unwrap_or(0);
        let remaining = (FREE_QUESTION_LIMIT - used).max(0);
        if remaining <= 0 {
            return HttpResponse::Forbidden().json(serde_json::json!({
                "error": "Question limit reached",
                "message": "You have used all your free questions. Activate your account to download offline packs."
            }));
        }
        if remaining < question_count as i64 {
            question_count = remaining as i32;
        }
    }

    let questions = select_session_questions(
        &data,
        &body.exam_type,
        &subjects,
        question_count,
        filter_values_json.as_deref(),
    )
    .await;

    if questions.is_empty() {
        return HttpResponse::BadRequest().json(serde_json::json!({
            "error": "No questions available",
            "message": "No questions match this configuration."
        }));
    }

    // Free users: burn quota when questions leave the server (idempotent per
    // question — same semantics as track_usage).
    if is_active.0 == 0 {
        let now = naive_dt_str(Utc::now().naive_utc());
        for q in &questions {
            let usage_id = Uuid::new_v4().to_string();
            let _ = data.db.execute(
                "INSERT OR IGNORE INTO question_usage (id, user_id, question_key, exam_type, accessed_at) VALUES (?, ?, ?, ?, ?)",
                libsql::params![usage_id, user_id.clone(), q.id.clone(), body.exam_type.clone(), now.clone()],
            ).await;
        }
    }

    let pack = OfflinePack {
        pack_id: Uuid::new_v4().to_string(),
        exam_type: body.exam_type.clone(),
        mode,
        subjects,
        question_count: questions.len() as i32,
        duration_minutes,
        filter_values: body.filter_values.clone(),
        created_at: Utc::now().timestamp(),
        questions: questions
            .into_iter()
            .map(|q| OfflinePackQuestion {
                id: q.id,
                question_text: q.question_text,
                options: q.options,
                subject_name: q.subject_name,
                topic_name: q.topic_name,
                difficulty: q.difficulty,
                correct_answer: q.correct_answer,
                explanation: q.explanation,
            })
            .collect(),
    };

    HttpResponse::Ok().json(pack)
}

/// `POST /auth/offline-sessions` — syncs an exam that was started and
/// completed on the client without a network connection. The server
/// re-grades every answer against the question bank and returns a normal
/// `SessionResult`, so offline exams land in history/stats like any other
/// session. Re-submitting an already-completed `session_id` returns the
/// stored result unchanged (idempotent retry).
pub async fn sync_offline_session(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<OfflineSyncRequest>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    if require_active_user(&data.db, &user_id).await.is_err() {
        return HttpResponse::Forbidden().json(serde_json::json!({
            "error": "Account deactivated",
            "message": "Your account has been deactivated."
        }));
    }

    // Validate the client-generated session id (it becomes the primary key).
    let session_id = body.session_id.trim().to_string();
    if session_id.is_empty()
        || session_id.len() > 64
        || !session_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return HttpResponse::BadRequest().json(serde_json::json!({"error": "Invalid session id"}));
    }

    if body.answers.len() > 300 || body.question_order.as_ref().map(|o| o.len()).unwrap_or(0) > 300 {
        return HttpResponse::BadRequest().json(serde_json::json!({"error": "Too many questions"}));
    }

    // Idempotency: a fully-synced session returns its stored result as-is.
    let existing = data
        .db
        .fetch_optional::<ExamSession>(
            "SELECT * FROM exam_sessions WHERE id = ?",
            libsql::params![session_id.clone()],
        )
        .await;

    let existing = match existing {
        Ok(s) => s,
        Err(e) => {
            log::error!("Offline sync lookup error: {}", e);
            return HttpResponse::InternalServerError()
                .json(serde_json::json!({"error": "Internal server error"}));
        }
    };

    if let Some(s) = existing {
        if s.user_id != user_id {
            return HttpResponse::Conflict()
                .json(serde_json::json!({"error": "Session id already in use"}));
        }
        if s.status == "completed" {
            return HttpResponse::Ok().json(build_session_result(&data, s).await);
        }
        // Same user, not yet fully synced — fall through and grade it.
    }

    // Validate every referenced question: exists, active, belongs to exam.
    let mut validate_ids: Vec<String> = body.answers.iter().map(|a| a.question_id.clone()).collect();
    validate_ids.extend(body.question_order.iter().flatten().cloned());
    validate_ids.sort();
    validate_ids.dedup();

    if validate_ids.is_empty() {
        return HttpResponse::BadRequest().json(serde_json::json!({"error": "No questions to sync"}));
    }

    let placeholders = vec!["?"; validate_ids.len()].join(",");
    let sql = format!(
        "SELECT id, exam_type, correct_answer FROM questions WHERE id IN ({}) AND is_active = 1",
        placeholders
    );
    let mut params: Vec<libsql::Value> = Vec::new();
    for id in &validate_ids {
        params.push(libsql::Value::from(id.clone()));
    }

    let rows = match data.db.fetch_all::<(String, String, String)>(&sql, params).await {
        Ok(r) => r,
        Err(e) => {
            log::error!("Offline sync question lookup error: {}", e);
            return HttpResponse::InternalServerError()
                .json(serde_json::json!({"error": "Internal server error"}));
        }
    };

    let mut correct_by_id: std::collections::HashMap<String, String> =
        std::collections::HashMap::new();
    for (id, exam_type, correct) in rows {
        if exam_type != body.exam_type {
            return HttpResponse::BadRequest().json(serde_json::json!({
                "error": "Invalid question in submission",
                "message": format!("Question {} does not belong to {}", id, body.exam_type)
            }));
        }
        correct_by_id.insert(id, correct);
    }

    for a in &body.answers {
        if !correct_by_id.contains_key(&a.question_id) {
            return HttpResponse::BadRequest().json(serde_json::json!({
                "error": "Invalid question in submission",
                "message": format!("Unknown question {}", a.question_id)
            }));
        }
    }

    // Presentation order: keep valid ordered ids, then append any answered
    // questions that were missing from the order.
    let mut order: Vec<String> = body
        .question_order
        .iter()
        .flatten()
        .filter(|id| correct_by_id.contains_key(*id))
        .cloned()
        .collect();
    for a in &body.answers {
        if !order.contains(&a.question_id) {
            order.push(a.question_id.clone());
        }
    }
    if order.is_empty() {
        return HttpResponse::BadRequest().json(serde_json::json!({"error": "No questions to sync"}));
    }

    let now_naive = Utc::now().naive_utc();
    let started_at = offline_ts_to_naive(body.started_at).unwrap_or(now_naive);
    let completed_at = body
        .completed_at
        .as_ref()
        .and_then(|ts| offline_ts_to_naive(*ts))
        .unwrap_or(now_naive);
    let now_str = naive_dt_str(now_naive);
    let time_spent = body.time_spent_seconds.unwrap_or(0).max(0);
    let duration = body.duration_minutes.unwrap_or(60).max(1).min(480);
    let subjects_json =
        serde_json::to_string(&body.subjects.clone().unwrap_or_default()).unwrap_or_else(|_| "[]".into());
    let filter_values_json = body.filter_values.as_ref().map(|v| v.to_string());
    let order_json = serde_json::to_string(&order).unwrap_or_else(|_| "[]".into());

    // 1. Ensure the session row exists; it stays non-completed until the
    //    final update so a crashed retry re-runs grading instead of
    //    short-circuiting on the idempotency check.
    let upsert = data
        .db
        .execute(
            "INSERT INTO exam_sessions (id, user_id, exam_type, mode, subjects, question_count, duration_minutes, status, started_at, filter_values, question_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'in_progress', ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET question_count = excluded.question_count, question_order = excluded.question_order, filter_values = excluded.filter_values",
            libsql::params![
                session_id.clone(),
                user_id.clone(),
                body.exam_type.clone(),
                body.mode.clone().unwrap_or_else(|| "exam".to_string()),
                subjects_json.clone(),
                order.len() as i32,
                duration,
                naive_dt_str(started_at),
                opt_str(filter_values_json.clone()),
                order_json.clone()
            ],
        )
        .await;

    if let Err(e) = upsert {
        log::error!("Offline sync session upsert error: {}", e);
        return HttpResponse::InternalServerError().json(serde_json::json!({"error": "Failed to save session"}));
    }

    // 2. Grade every answer server-side and upsert it.
    for answer in &body.answers {
        let correct = correct_by_id
            .get(&answer.question_id)
            .cloned()
            .unwrap_or_default();
        let is_correct = answer.selected_answer.to_uppercase() == correct;
        let answer_id = Uuid::new_v4().to_string();
        let _ = data
            .db
            .execute(
                "INSERT INTO exam_answers (id, session_id, question_id, selected_answer, is_correct, time_spent_seconds, answered_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(session_id, question_id) DO UPDATE SET selected_answer = excluded.selected_answer, is_correct = excluded.is_correct, time_spent_seconds = excluded.time_spent_seconds, answered_at = excluded.answered_at",
                libsql::params![
                    answer_id,
                    session_id.clone(),
                    answer.question_id.clone(),
                    answer.selected_answer.to_uppercase(),
                    is_correct,
                    answer.time_spent_seconds.unwrap_or(0),
                    now_str.clone()
                ],
            )
            .await;
    }

    // 3. Recompute totals from the stored answers.
    let stats = data
        .db
        .fetch_one::<(i64, Option<i64>)>(
            "SELECT COUNT(*) as total, SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct FROM exam_answers WHERE session_id = ?",
            libsql::params![session_id.clone()],
        )
        .await
        .unwrap_or((0, Some(0)));

    let total_answered = stats.0 as i32;
    let total_correct = stats.1.unwrap_or(0) as i32;
    let score = if total_answered > 0 {
        ((total_correct as f64 / total_answered as f64) * 100.0).round()
    } else {
        0.0
    };

    // 4. Complete the session — only now does the idempotency check above
    //    start returning this result.
    let complete = data
        .db
        .execute(
            "UPDATE exam_sessions SET status = 'completed', completed_at = ?, score = ?, total_correct = ?, total_answered = ?, time_spent_seconds = ? WHERE id = ? AND user_id = ?",
            libsql::params![
                naive_dt_str(completed_at),
                score,
                total_correct,
                total_answered,
                time_spent,
                session_id.clone(),
                user_id.clone()
            ],
        )
        .await;

    if let Err(e) = complete {
        log::error!("Offline sync complete error: {}", e);
        return HttpResponse::InternalServerError().json(serde_json::json!({"error": "Failed to save session"}));
    }

    // 5. Return the same SessionResult shape as the online submit endpoint.
    let updated = data
        .db
        .fetch_one::<ExamSession>(
            "SELECT * FROM exam_sessions WHERE id = ?",
            libsql::params![session_id.clone()],
        )
        .await;

    match updated {
        Ok(s) => HttpResponse::Ok().json(build_session_result(&data, s).await),
        Err(e) => {
            log::error!("Offline sync re-fetch error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Internal server error"}))
        }
    }
}

// ---------------------------------------------------------------------------
// Bookmarks
// ---------------------------------------------------------------------------

pub async fn list_bookmarks(
    req: HttpRequest,
    data: web::Data<AppState>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    if let Err(e) = require_active_user(&data.db, &user_id).await {
        return HttpResponse::Forbidden().json(serde_json::json!({
            "error": "Account deactivated",
            "message": "Your account has been deactivated."
        }));
    }

    let bookmarks = data.db.fetch_all::<BookmarkedQuestion>(
        "SELECT b.id, b.question_id, q.question_text, q.exam_type, s.name as subject_name, q.difficulty, b.created_at
         FROM bookmarks b
         JOIN questions q ON b.question_id = q.id
         LEFT JOIN subjects s ON q.subject_id = s.id
         WHERE b.user_id = ?
         ORDER BY b.created_at DESC",
        libsql::params![user_id.clone()],
    ).await;

    match bookmarks {
        Ok(bookmarks) => HttpResponse::Ok().json(serde_json::json!({
            "bookmarks": bookmarks,
            "total": bookmarks.len(),
        })),
        Err(e) => {
            log::error!("List bookmarks error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Internal server error"}))
        }
    }
}

pub async fn create_bookmark(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<CreateBookmarkRequest>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    if let Err(e) = require_active_user(&data.db, &user_id).await {
        return HttpResponse::Forbidden().json(serde_json::json!({
            "error": "Account deactivated",
            "message": "Your account has been deactivated."
        }));
    }

    let question_exists = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM questions WHERE id = ?",
        libsql::params![body.question_id.clone()],
    ).await.unwrap_or(0);

    if question_exists == 0 {
        return HttpResponse::NotFound().json(serde_json::json!({"error": "Question not found"}));
    }

    let id = Uuid::new_v4().to_string();
    let now = naive_dt_str(Utc::now().naive_utc());

    let result = data.db.execute(
        "INSERT OR IGNORE INTO bookmarks (id, user_id, question_id, created_at) VALUES (?, ?, ?, ?)",
        libsql::params![id.clone(), user_id.clone(), body.question_id.clone(), now.clone()],
    ).await;

    match result {
        Ok(_) => HttpResponse::Created().json(serde_json::json!({"id": id, "message": "Bookmarked"})),
        Err(e) => {
            log::error!("Create bookmark error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Failed to bookmark"}))
        }
    }
}

pub async fn delete_bookmark(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };
    let question_id = path.into_inner();

    let result = data.db.execute(
        "DELETE FROM bookmarks WHERE user_id = ? AND question_id = ?",
        libsql::params![user_id.clone(), question_id.clone()],
    ).await;

    match result {
        Ok(_) => HttpResponse::Ok().json(serde_json::json!({"message": "Bookmark removed"})),
        Err(e) => {
            log::error!("Delete bookmark error: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Internal server error"}))
        }
    }
}

// ---------------------------------------------------------------------------
// User Stats
// ---------------------------------------------------------------------------

pub async fn get_user_stats(
    req: HttpRequest,
    data: web::Data<AppState>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    if let Err(e) = require_active_user(&data.db, &user_id).await {
        return HttpResponse::Forbidden().json(serde_json::json!({
            "error": "Account deactivated",
            "message": "Your account has been deactivated."
        }));
    }

    let total_answered = data.db.fetch_scalar::<i64>(
        "SELECT COALESCE(SUM(total_answered), 0) FROM exam_sessions WHERE user_id = ? AND status IN ('completed', 'expired')",
        libsql::params![user_id.clone()],
    )
    .await
    .unwrap_or(0);

    let total_correct = data.db.fetch_scalar::<i64>(
        "SELECT COALESCE(SUM(total_correct), 0) FROM exam_sessions WHERE user_id = ? AND status IN ('completed', 'expired')",
        libsql::params![user_id.clone()],
    )
    .await
    .unwrap_or(0);

    let avg_score = data.db.fetch_optional::<(Option<f64>,)>(
        "SELECT AVG(score) FROM exam_sessions WHERE user_id = ? AND status IN ('completed', 'expired')",
        libsql::params![user_id.clone()],
    )
    .await
    .ok()
    .flatten()
    .and_then(|(v,)| v)
    .unwrap_or(0.0);

    let total_sessions = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM exam_sessions WHERE user_id = ? AND status IN ('completed', 'expired')",
        libsql::params![user_id.clone()],
    )
    .await
    .unwrap_or(0);

    let study_time = data.db.fetch_optional::<(Option<i64>,)>(
        "SELECT SUM(time_spent_seconds) FROM exam_sessions WHERE user_id = ? AND status IN ('completed', 'expired')",
        libsql::params![user_id.clone()],
    )
    .await
    .ok()
    .flatten()
    .and_then(|(v,)| v)
    .unwrap_or(0);

    let bookmark_count = data.db.fetch_scalar::<i64>(
        "SELECT COUNT(*) FROM bookmarks WHERE user_id = ?",
        libsql::params![user_id.clone()],
    )
    .await
    .unwrap_or(0);

    // Calculate streak (consecutive days with at least one answer submitted)
    let study_days = data.db.fetch_all::<(String,)>(
        "SELECT DISTINCT date(ea.answered_at) as day
         FROM exam_answers ea
         JOIN exam_sessions es ON ea.session_id = es.id
         WHERE es.user_id = ?
         ORDER BY day DESC",
        libsql::params![user_id.clone()],
    )
    .await
    .unwrap_or_default()
    .into_iter()
    .map(|(day,)| day)
    .collect::<Vec<String>>();

    let mut streak = 0i64;
    let today = Utc::now().format("%Y-%m-%d").to_string();
    let mut expected_date = today;

    for day in &study_days {
        if *day == expected_date {
            streak += 1;
            if let Ok(date) = chrono::NaiveDate::parse_from_str(&expected_date, "%Y-%m-%d") {
                expected_date = (date - chrono::Duration::days(1)).format("%Y-%m-%d").to_string();
            }
        } else {
            break;
        }
    }

    HttpResponse::Ok().json(UserStats {
        total_answered,
        total_correct,
        avg_score,
        study_streak: streak,
        study_time_hours: study_time as f64 / 3600.0,
        total_sessions,
        bookmark_count,
    })
}
