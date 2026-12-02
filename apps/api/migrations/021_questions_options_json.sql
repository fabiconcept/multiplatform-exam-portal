-- Migration 021: variable option counts per question (e.g. NECO SSCE A–E).
--
-- Applied automatically by the API on boot (tracked in `_migrations`); do NOT
-- re-run this file by hand against an already-migrated database.
--
-- Adds a JSON array column `options` (["Option 1", "Option 2", ...]) so a
-- question can have any number of options (2..N), and backfills it from the
-- legacy option_a..option_d columns.
--
-- Notes:
-- * Uses ADD COLUMN + UPDATE only — no table rebuild, no PRAGMA. Earlier
--   versions of this migration used ALTER TABLE … RENAME with
--   PRAGMA legacy_alter_table, which Turso/libsql rejects with
--   "unsupported statement", leaving the API unable to read questions.
-- * The legacy option_a..option_d columns are left in place (harmless);
--   dropping them is optional cleanup and unsafe while other FKs exist.
-- * The old CHECK (correct_answer IN ('A'..'D')) stays on the table for
--   existing rows; new multi-option letters are validated in the API.

ALTER TABLE questions ADD COLUMN options TEXT NOT NULL DEFAULT '[]';

UPDATE questions
SET options = json_array(option_a, option_b, option_c, option_d)
WHERE options = '[]'
  AND option_a IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_questions_subject_id ON questions(subject_id);
CREATE INDEX IF NOT EXISTS idx_questions_exam_type ON questions(exam_type);
CREATE INDEX IF NOT EXISTS idx_questions_difficulty ON questions(difficulty);
CREATE INDEX IF NOT EXISTS idx_questions_active ON questions(is_active);
CREATE INDEX IF NOT EXISTS idx_questions_year ON questions(year);
CREATE INDEX IF NOT EXISTS idx_questions_year_of_study ON questions(year_of_study);
