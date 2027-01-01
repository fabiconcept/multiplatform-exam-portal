use actix_web::{web, HttpRequest, HttpResponse};
use uuid::Uuid;
use chrono::Utc;
use rand::Rng;
use serde::Deserialize;

use crate::AppState;
use crate::models::*;

// ─── Paystack helpers ────────────────────────────────────────────────────────

const PAYSTACK_API: &str = "https://api.paystack.co";

#[derive(Debug, Deserialize)]
struct PaystackInitResponse {
    status: bool,
    message: Option<String>,
    data: Option<PaystackInitData>,
}

#[derive(Debug, Deserialize)]
struct PaystackInitData {
    authorization_url: String,
    #[allow(dead_code)]
    access_code: String,
    #[allow(dead_code)]
    reference: String,
}

#[derive(Debug, Deserialize)]
struct PaystackVerifyResponse {
    status: bool,
    message: Option<String>,
    data: Option<PaystackVerifyData>,
}

#[derive(Debug, Deserialize)]
struct PaystackVerifyData {
    status: String,
    amount: i64,
    currency: String,
    #[allow(dead_code)]
    reference: String,
}

fn paystack_client(secret: &str) -> reqwest::Client {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .unwrap_or_default()
}

/// Initializes a Paystack transaction and returns the hosted checkout URL.
async fn paystack_initialize(
    secret: &str,
    email: &str,
    amount: i64,
    reference: &str,
    callback_url: &str,
) -> Result<String, String> {
    if secret.trim().is_empty() {
        return Err("PAYSTACK_SECRET_KEY is not configured".into());
    }

    let client = paystack_client(secret);
    let body = serde_json::json!({
        "email": email,
        "amount": amount,
        "currency": "NGN",
        "reference": reference,
        "callback_url": callback_url,
    });

    let res = client
        .post(format!("{}/transaction/initialize", PAYSTACK_API))
        .bearer_auth(secret)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Paystack request failed: {}", e))?;

    let status = res.status();
    let payload: PaystackInitResponse = res
        .json()
        .await
        .map_err(|e| format!("Paystack response parse failed: {}", e))?;

    if !status.is_success() || !payload.status {
        return Err(format!(
            "Paystack initialize error: {}",
            payload.message.unwrap_or_else(|| status.to_string())
        ));
    }

    payload
        .data
        .map(|d| d.authorization_url)
        .ok_or_else(|| "Paystack initialize returned no authorization URL".into())
}

/// Verifies a transaction with Paystack. Returns (is_success, amount_kobo, status).
async fn paystack_verify(
    secret: &str,
    reference: &str,
) -> Result<(bool, i64, String, String), String> {
    if secret.trim().is_empty() {
        return Err("PAYSTACK_SECRET_KEY is not configured".into());
    }

    let client = paystack_client(secret);
    let res = client
        .get(format!(
            "{}/transaction/verify/{}",
            PAYSTACK_API,
            reference
        ))
        .bearer_auth(secret)
        .send()
        .await
        .map_err(|e| format!("Paystack request failed: {}", e))?;

    let http_status = res.status();
    let payload: PaystackVerifyResponse = res
        .json()
        .await
        .map_err(|e| format!("Paystack response parse failed: {}", e))?;

    if !http_status.is_success() || !payload.status {
        return Err(format!(
            "Paystack verify error: {}",
            payload
                .message
                .unwrap_or_else(|| http_status.to_string())
        ));
    }

    let d = payload
        .data
        .ok_or_else(|| "Paystack verify returned no data".to_string())?;

    let ok = d.status.eq_ignore_ascii_case("success");
    Ok((ok, d.amount, d.currency, d.status))
}

// ─── Existing helpers ────────────────────────────────────────────────────────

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

async fn send_activation_key_email(
    config: &crate::config::Config,
    to_email: &str,
    user_name: &str,
    key_code: &str,
) {
    use resend_rs::{Resend, types::CreateEmailBaseOptions};

    let resend = Resend::new(&config.resend_api_key);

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
        <h1 style="color: #2A241E; font-size: 24px; font-weight: 700; text-align: center; margin-bottom: 8px;">Your Activation Key</h1>
        <p style="color: #645646; text-align: center; margin-bottom: 32px;">Hi {}, thank you for your payment! Here is your activation key:</p>
        <div style="text-align: center; margin-bottom: 32px;">
            <div style="display: inline-block; background: #f8fafc; border: 2px dashed #d1d5db; border-radius: 12px; padding: 16px 32px; font-family: 'Courier New', monospace; font-size: 24px; font-weight: bold; letter-spacing: 4px; color: #2A241E;">{}</div>
        </div>
        <div style="text-align: center; margin-bottom: 32px;">
            <a href="{}/dashboard/activate" style="display: inline-block; background: #2A241E; color: white; padding: 14px 32px; border-radius: 9999px; text-decoration: none; font-weight: 600;">Activate Now</a>
        </div>
        <p style="color: #645646; font-size: 14px; text-align: center;">Go to your dashboard, click <strong>Activate</strong>, and enter this key.</p>
        <hr style="border: none; border-top: 1px solid #E1D9D0; margin: 32px 0;">
        <p style="color: #9CA3AF; font-size: 12px; text-align: center;">This key is single-use. If you didn't make this payment, please contact support.</p>
    </div>
</body>
</html>"#,
        user_name, key_code, config.frontend_url
    );

    let email = CreateEmailBaseOptions::new(&config.email_from, [to_email], "Your Examinery Activation Key")
        .with_html(&html);

    match resend.emails.send(email).await {
        Ok(_) => log::info!("Activation key email sent to {}", to_email),
        Err(e) => log::error!("Failed to send activation key email: {}", e),
    }
}

fn get_user_id(req: &HttpRequest, secret: &str) -> Option<String> {
    let auth = req.headers().get("Authorization")?;
    let val = auth.to_str().ok()?;
    let token = val.strip_prefix("Bearer ")?;
    let token_data = jsonwebtoken::decode::<Claims>(
        token,
        &jsonwebtoken::DecodingKey::from_secret(secret.as_bytes()),
        &crate::middleware::auth::hs256_validation(),
    )
    .ok()?;
    Some(token_data.claims.sub)
}

// ---------------------------------------------------------------------------
// POST /api/payments/init — Initialize a Paystack payment
// ---------------------------------------------------------------------------

pub async fn init_payment(
    req: HttpRequest,
    data: web::Data<AppState>,
    _body: web::Json<InitPaymentRequest>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    // Check if user is already activated
    let user: Option<User> = data.db
        .fetch_optional("SELECT * FROM users WHERE id = ?", libsql::params![user_id.clone()])
        .await
        .ok()
        .flatten();

    let user_email = match user {
        Some(u) if u.is_active => {
            return HttpResponse::BadRequest().json(serde_json::json!({
                "error": "Account is already activated"
            }));
        }
        Some(u) => u.email,
        None => {
            return HttpResponse::Unauthorized().json(serde_json::json!({"error": "User not found"}));
        }
    };

    // Price is fixed server-side: N3,000 (300,000 kobo). Any client-supplied
    // amount is ignored so it cannot be tampered with.
    let amount: i64 = 300_000;
    let reference = format!("ES-{}", Uuid::new_v4().to_string().replace('-', "").chars().take(16).collect::<String>());
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().naive_utc().to_string();
    let base_url = std::env::var("FRONTEND_URL").unwrap_or_else(|_| "http://localhost:3001".into());
    let callback_url = format!("{}/dashboard/payment/callback", base_url);

    // Create the Paystack hosted checkout session.
    let authorization_url = match paystack_initialize(
        &data.config.paystack_secret_key,
        &user_email,
        amount,
        &reference,
        &callback_url,
    )
    .await
    {
        Ok(url) => url,
        Err(e) => {
            log::error!("Paystack init failed for user {}: {}", user_id, e);
            if e.contains("PAYSTACK_SECRET_KEY") {
                return HttpResponse::ServiceUnavailable().json(serde_json::json!({
                    "error": "Online payment is not configured yet. Please contact support."
                }));
            }
            return HttpResponse::BadGateway().json(serde_json::json!({
                "error": "Could not start payment. Please try again."
            }));
        }
    };

    // Create payment record with the Paystack checkout URL
    let result = data.db
        .execute(
            "INSERT INTO payments (id, user_id, amount, currency, status, reference, payment_url, metadata, created_at, updated_at) VALUES (?, ?, ?, 'NGN', 'pending', ?, ?, NULL, ?, ?)",
            libsql::params![id.clone(), user_id.clone(), amount, reference.clone(), authorization_url.clone(), now.clone(), now],
        )
        .await;

    match result {
        Ok(_) => HttpResponse::Ok().json(InitPaymentResponse {
            id,
            reference,
            amount,
            currency: "NGN".to_string(),
            status: "pending".to_string(),
            payment_url: authorization_url,
        }),
        Err(e) => {
            log::error!("Failed to init payment: {}", e);
            HttpResponse::InternalServerError().json(serde_json::json!({"error": "Failed to initialize payment"}))
        }
    }
}

// ---------------------------------------------------------------------------
// POST /api/payments/verify — Verify with Paystack & activate user (idempotent)
// ---------------------------------------------------------------------------

pub async fn verify_payment(
    req: HttpRequest,
    data: web::Data<AppState>,
    body: web::Json<VerifyPaymentRequest>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    let reference = body.reference.trim().to_string();

    // Fetch payment record
    let payment: Option<Payment> = data.db
        .fetch_optional(
            "SELECT id, user_id, amount, currency, status, reference, payment_url, metadata, created_at, updated_at FROM payments WHERE reference = ? AND user_id = ?",
            libsql::params![reference.clone(), user_id.clone()],
        )
        .await
        .ok()
        .flatten();

    let payment = match payment {
        Some(p) => p,
        None => return HttpResponse::NotFound().json(serde_json::json!({"error": "Payment not found"})),
    };

    // Already verified — idempotent return
    if payment.status == "success" {
        let user: Option<(bool,)> = data.db
            .fetch_optional("SELECT is_active FROM users WHERE id = ?", libsql::params![user_id.clone()])
            .await
            .ok()
            .flatten();

        let activated = user.map(|(active,)| active).unwrap_or(false);

        // Fetch existing key if any
        let existing_key: Option<(String,)> = data.db
            .fetch_optional("SELECT key_code FROM activation_keys WHERE created_by = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1", libsql::params![user_id.clone()])
            .await
            .ok()
            .flatten();

        return HttpResponse::Ok().json(VerifyPaymentResponse {
            id: payment.id,
            reference: payment.reference,
            status: "success".to_string(),
            amount: payment.amount,
            currency: payment.currency,
            activated,
            message: "Payment already verified".to_string(),
            key_code: existing_key.map(|(k,)| k),
        });
    }

    // Ask Paystack whether this reference was actually paid.
    let (gateway_ok, gateway_amount, gateway_currency, gateway_status) =
        match paystack_verify(&data.config.paystack_secret_key, &reference).await {
            Ok(v) => v,
            Err(e) => {
                log::error!("Paystack verify failed for {}: {}", reference, e);
                return HttpResponse::BadGateway().json(serde_json::json!({
                    "error": "Could not verify payment with the payment provider. Please try again."
                }));
            }
        };

    // Guard: amount and currency must match what we charged.
    if gateway_amount != payment.amount || !gateway_currency.eq_ignore_ascii_case(&payment.currency) {
        log::error!(
            "Payment {} amount/currency mismatch: expected {} {}, got {} {}",
            reference,
            payment.amount,
            payment.currency,
            gateway_amount,
            gateway_currency
        );
        return HttpResponse::BadRequest().json(serde_json::json!({
            "error": "Payment amount does not match the expected charge."
        }));
    }

    // Not (yet) successful at the gateway — do NOT activate.
    if !gateway_ok {
        let message = if gateway_status.eq_ignore_ascii_case("pending") || gateway_status.eq_ignore_ascii_case("abandoned") {
            "Payment has not been completed yet. Please finish checkout or try again."
        } else {
            "Payment was not successful. Please try again."
        };
        return HttpResponse::Ok().json(VerifyPaymentResponse {
            id: payment.id,
            reference: payment.reference,
            status: gateway_status,
            amount: payment.amount,
            currency: payment.currency,
            activated: false,
            message: message.to_string(),
            key_code: None,
        });
    }

    // Mark payment as success
    let now = Utc::now().naive_utc().to_string();
    let update_result = data.db
        .execute("UPDATE payments SET status = 'success', updated_at = ? WHERE id = ? AND status != 'success'", libsql::params![now.clone(), payment.id.clone()])
        .await;

    if let Err(e) = update_result {
        log::error!("Failed to update payment status: {}", e);
        return HttpResponse::InternalServerError().json(serde_json::json!({"error": "Failed to verify payment"}));
    }

    // Activate user
    let activate_result = data.db
        .execute("UPDATE users SET is_active = 1, updated_at = ? WHERE id = ?", libsql::params![now.clone(), user_id.clone()])
        .await;

    if let Err(e) = activate_result {
        log::error!("Failed to activate user: {}", e);
        return HttpResponse::InternalServerError().json(serde_json::json!({"error": "Payment verified but failed to activate account"}));
    }

    // Generate activation key for the user
    let key_code = generate_key_code();
    let key_id = Uuid::new_v4().to_string();
    let key_result = data.db
        .execute(
            "INSERT INTO activation_keys (id, key_code, exam_type, max_uses, used_count, created_by, created_at, expires_at, is_active) VALUES (?, ?, 'JAMB/UTME', 1, 0, ?, ?, NULL, 1)",
            libsql::params![key_id.clone(), key_code.clone(), user_id.clone(), now],
        )
        .await;

    if let Err(e) = key_result {
        log::error!("Failed to generate activation key: {}", e);
    }

    // Mark key as used (since user is already activated via payment)
    let _ = data.db
        .execute("UPDATE activation_keys SET used_count = 1 WHERE id = ?", libsql::params![key_id])
        .await;

    // Fetch user info for email
    let user_info: Option<(String, String)> = data.db
        .fetch_optional("SELECT name, email FROM users WHERE id = ?", libsql::params![user_id])
        .await
        .ok()
        .flatten();

    // Send activation key email (non-blocking)
    if let Some((name, email)) = user_info {
        let config = data.config.clone();
        let key_clone = key_code.clone();
        tokio::spawn(async move {
            send_activation_key_email(&config, &email, &name, &key_clone).await;
        });
    }

    HttpResponse::Ok().json(VerifyPaymentResponse {
        id: payment.id,
        reference: payment.reference,
        status: "success".to_string(),
        amount: payment.amount,
        currency: payment.currency,
        activated: true,
        message: "Payment verified and account activated".to_string(),
        key_code: Some(key_code),
    })
}

// ---------------------------------------------------------------------------
// GET /api/payments/:reference — Check payment status (idempotent, read-only)
// ---------------------------------------------------------------------------

pub async fn get_payment_status(
    req: HttpRequest,
    data: web::Data<AppState>,
    path: web::Path<String>,
) -> HttpResponse {
    let user_id = match get_user_id(&req, &data.config.jwt_secret) {
        Some(id) => id,
        None => return HttpResponse::Unauthorized().json(serde_json::json!({"error": "Unauthorized"})),
    };

    let reference = path.into_inner();

    let payment: Option<Payment> = data.db
        .fetch_optional(
            "SELECT id, user_id, amount, currency, status, reference, payment_url, metadata, created_at, updated_at FROM payments WHERE reference = ? AND user_id = ?",
            libsql::params![reference, user_id],
        )
        .await
        .ok()
        .flatten();

    match payment {
        Some(p) => HttpResponse::Ok().json(serde_json::json!({
            "id": p.id,
            "reference": p.reference,
            "status": p.status,
            "amount": p.amount,
            "currency": p.currency,
        })),
        None => HttpResponse::NotFound().json(serde_json::json!({"error": "Payment not found"})),
    }
}
