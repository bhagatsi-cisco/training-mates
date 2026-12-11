CREATE TABLE quizzes (
  id          INTEGER PRIMARY KEY,
  title       TEXT    NOT NULL,
  description TEXT    NOT NULL DEFAULT '',
  pod_id      INTEGER REFERENCES pods(id) ON DELETE CASCADE,
  status      TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'live', 'closed')),
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX idx_quizzes_status ON quizzes(status, pod_id);

CREATE TABLE quiz_questions (
  id             INTEGER PRIMARY KEY,
  quiz_id        INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  ordinal        INTEGER NOT NULL,
  prompt         TEXT    NOT NULL,
  choices        TEXT    NOT NULL,
  correct_option INTEGER NOT NULL CHECK (correct_option >= 0),
  points         INTEGER NOT NULL DEFAULT 10 CHECK (points BETWEEN 1 AND 100),
  UNIQUE (quiz_id, ordinal)
);

CREATE TABLE quiz_answers (
  id              INTEGER PRIMARY KEY,
  quiz_id         INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  question_id     INTEGER NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  selected_option INTEGER NOT NULL CHECK (selected_option >= 0),
  is_correct      INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
  points_awarded  INTEGER NOT NULL DEFAULT 0 CHECK (points_awarded >= 0),
  answered_at     INTEGER NOT NULL,
  UNIQUE (question_id, user_id)
);
CREATE INDEX idx_quiz_answers_quiz ON quiz_answers(quiz_id, user_id);