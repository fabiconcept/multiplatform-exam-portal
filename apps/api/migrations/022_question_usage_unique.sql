-- One free-trial credit per question per user: a page reload must not burn a
-- second credit for the same question. Dedupe existing rows first (keep the
-- earliest access), then enforce uniqueness.

DELETE FROM question_usage
WHERE id NOT IN (
    SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (
            PARTITION BY user_id, question_key ORDER BY accessed_at ASC, id ASC
        ) AS rn
        FROM question_usage
    ) WHERE rn = 1
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_question_usage_user_question
    ON question_usage(user_id, question_key);
