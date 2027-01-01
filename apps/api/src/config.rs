use std::env;

#[derive(Clone)]
pub struct Config {
    pub jwt_secret: String,
    pub jwt_expires_in: i64,
    pub resend_api_key: String,
    pub email_from: String,
    pub frontend_url: String,
    pub cors_origins: Vec<String>,
    pub paystack_secret_key: String,
}

impl Config {
    pub fn from_env() -> Self {
        let cors_origins = env::var("CORS_ORIGINS")
            .unwrap_or_else(|_| {
                if cfg!(debug_assertions) {
                    "http://localhost:3000,http://localhost:3001,http://localhost:3080".to_string()
                } else {
                    "https://examinery.vercel.app,https://admin-examinery.vercel.app".to_string()
                }
            })
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        Self {
            jwt_secret: env::var("JWT_SECRET").expect("JWT_SECRET environment variable must be set"),
            jwt_expires_in: env::var("JWT_EXPIRES_IN")
                .unwrap_or_else(|_| "86400".to_string())
                .parse()
                .unwrap_or(86400),
            resend_api_key: env::var("RESEND_API_KEY").unwrap_or_default(),
            email_from: env::var("EMAIL_FROM").unwrap_or_else(|_| "Examinery <onboarding@resend.dev>".to_string()),
            frontend_url: env::var("FRONTEND_URL").unwrap_or_else(|_| "http://localhost:3001".to_string()),
            cors_origins,
            paystack_secret_key: env::var("PAYSTACK_SECRET_KEY").unwrap_or_default(),
        }
    }
}
