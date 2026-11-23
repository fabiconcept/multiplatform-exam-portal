pub mod user;
pub mod admin;

pub use user::*;
pub use admin::*;

// ─── Question options (variable count, e.g. A–D or A–E) ─────────────────────

/// Minimum number of options a question must have.
pub const MIN_OPTIONS: usize = 2;
/// Maximum number of options a question may have (A..H).
pub const MAX_OPTIONS: usize = 8;

/// Letter for a 0-based option index: 0 -> "A", 4 -> "E", …
pub fn option_letter(index: usize) -> char {
    (b'A' + index as u8) as char
}

/// Letter of the last option for a question with `count` options.
pub fn last_option_letter(count: usize) -> char {
    option_letter(count.saturating_sub(1).min(MAX_OPTIONS - 1))
}

/// Parses the `options` JSON column (e.g. `["a","b","c","d","e"]`).
/// Returns an empty vector for malformed or legacy values.
pub fn parse_options(raw: &str) -> Vec<String> {
    serde_json::from_str::<Vec<String>>(raw).unwrap_or_default()
}

/// Serializes an options list for the `options` JSON column.
pub fn options_to_json(options: &[String]) -> String {
    serde_json::to_string(options).unwrap_or_else(|_| "[]".to_string())
}

/// Trims options, drops empty entries and enforces MIN_OPTIONS..=MAX_OPTIONS.
pub fn normalize_options(options: Vec<String>) -> Result<Vec<String>, String> {
    let opts: Vec<String> = options
        .into_iter()
        .map(|o| o.trim().to_string())
        .filter(|o| !o.is_empty())
        .collect();

    if opts.len() < MIN_OPTIONS {
        return Err(format!("at least {} options are required", MIN_OPTIONS));
    }
    if opts.len() > MAX_OPTIONS {
        return Err(format!("at most {} options are allowed", MAX_OPTIONS));
    }
    Ok(opts)
}

/// Resolves the effective options list from the new `options` array or the
/// legacy `option_a`..`option_f` fields (used by imports and old clients).
pub fn resolve_options(
    options: Option<Vec<String>>,
    legacy: [Option<&str>; 6],
) -> Result<Vec<String>, String> {
    let collected: Vec<String> = match options {
        Some(o) if !o.is_empty() => o,
        _ => legacy
            .iter()
            .filter_map(|o| o.map(|s| s.to_string()))
            .collect(),
    };
    normalize_options(collected)
}

/// Validates a correct-answer letter ("A".."H") against a resolved options list.
/// Returns the uppercase letter on success.
pub fn validate_correct_answer(correct: &str, options: &[String]) -> Result<String, String> {
    let ca = correct.trim().to_uppercase();
    let valid = ca.len() == 1
        && ca.as_bytes()[0] >= b'A'
        && ((ca.as_bytes()[0] - b'A') as usize) < options.len();
    if valid {
        Ok(ca)
    } else {
        Err(format!(
            "correct_answer must be A..{} for this question (got '{}')",
            last_option_letter(options.len()),
            correct
        ))
    }
}
