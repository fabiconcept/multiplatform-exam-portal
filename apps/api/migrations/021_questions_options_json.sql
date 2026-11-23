-- Migration 021: variable option counts per question (e.g. NECO SSCE A–E).
--
-- Applied automatically by the API on boot (tracked in `_migrations`); do NOT
-- re-run this file by hand against an already-migrated database.
--
-- Replaces the fixed option_a..option_d columns with a JSON array column
-- `options` (["Option 1", "Option 2", ...]) so a question can have any
-- number of options (2..N). The old CHECK that forced correct_answer into
-- 'A'..'D' is dropped — the letter is validated in the API against the
-- length of `options`. Existing rows are backfilled from option_a..option_d.
--
-- Steps: build the new table, copy rows by name (order independent), swap
-- it in under the `questions` name, drop the old table, recreate indexes.
-- `legacy_alter_table` keeps the FK clauses in exam_answers/bookmarks
-- pointing at `questions` through the rename.
--
-- Safety: the copy step (which references the legacy option_* columns) runs
-- before any destructive statement, so a re-run aborts at the copy and
-- leaves the live table untouched. `.bail on` makes the sqlite3 CLI stop at
-- that error too.

.bail on
BEGIN;
PRAGMA legacy_alter_table = ON;

CREATE TABLE IF NOT EXISTS questions_v2 (
    id TEXT PRIMARY KEY NOT NULL,
    subject_id TEXT NOT NULL,
    topic_id TEXT,
    exam_type TEXT NOT NULL,
    question_text TEXT NOT NULL,
    options TEXT NOT NULL DEFAULT '[]',
    correct_answer TEXT NOT NULL,
    explanation TEXT,
    difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    year TEXT,
    year_of_study TEXT,
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
    FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE SET NULL
);

INSERT INTO questions_v2 (id, subject_id, topic_id, exam_type, question_text, options, correct_answer, explanation, difficulty, is_active, created_at, updated_at, year, year_of_study)
SELECT id, subject_id, topic_id, exam_type, question_text,
       json_array(option_a, option_b, option_c, option_d),
       correct_answer, explanation, difficulty, is_active, created_at, updated_at, year, year_of_study
FROM questions
WHERE id NOT IN (SELECT id FROM questions_v2);

ALTER TABLE questions RENAME TO questions_legacy_backup;
ALTER TABLE questions_v2 RENAME TO questions;

DROP TABLE questions_legacy_backup;

COMMIT;

PRAGMA legacy_alter_table = OFF;

CREATE INDEX IF NOT EXISTS idx_questions_subject_id ON questions(subject_id);
CREATE INDEX IF NOT EXISTS idx_questions_exam_type ON questions(exam_type);
CREATE INDEX IF NOT EXISTS idx_questions_difficulty ON questions(difficulty);
CREATE INDEX IF NOT EXISTS idx_questions_active ON questions(is_active);
CREATE INDEX IF NOT EXISTS idx_questions_year ON questions(year);
CREATE INDEX IF NOT EXISTS idx_questions_year_of_study ON questions(year_of_study);
