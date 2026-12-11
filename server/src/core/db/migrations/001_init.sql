CREATE TABLE users (
  id                   INTEGER PRIMARY KEY,
  username             TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  display_name         TEXT    NOT NULL,
  title                TEXT    NOT NULL DEFAULT '',
  role                 TEXT    NOT NULL CHECK (role IN ('admin', 'instructor', 'student')),
  password_hash        TEXT    NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  is_active            INTEGER NOT NULL DEFAULT 1,
  avatar               TEXT    NOT NULL DEFAULT '{}',
  created_at           INTEGER NOT NULL,
  last_login_at        INTEGER
);

CREATE TABLE sessions (
  id           INTEGER PRIMARY KEY,
  token_hash   TEXT    NOT NULL UNIQUE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token   TEXT    NOT NULL,
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  ip           TEXT,
  user_agent   TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE pods (
  id         INTEGER PRIMARY KEY,
  slug       TEXT    NOT NULL UNIQUE,
  name       TEXT    NOT NULL,
  topic      TEXT    NOT NULL DEFAULT '',
  color      TEXT    NOT NULL,
  pos_x      REAL    NOT NULL,
  pos_z      REAL    NOT NULL,
  capacity   INTEGER NOT NULL CHECK (capacity BETWEEN 2 AND 12),
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE seats (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pod_id     INTEGER NOT NULL REFERENCES pods(id) ON DELETE CASCADE,
  seat_index INTEGER NOT NULL CHECK (seat_index >= 0),
  updated_at INTEGER NOT NULL,
  UNIQUE (pod_id, seat_index)
);

CREATE TABLE messages (
  id           INTEGER PRIMARY KEY,
  sender_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel      TEXT    NOT NULL CHECK (channel IN ('global', 'pod', 'dm')),
  pod_id       INTEGER REFERENCES pods(id) ON DELETE CASCADE,
  recipient_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  body         TEXT    NOT NULL,
  created_at   INTEGER NOT NULL,
  deleted_at   INTEGER,
  CHECK ((channel = 'pod') = (pod_id IS NOT NULL)),
  CHECK ((channel = 'dm') = (recipient_id IS NOT NULL))
);
CREATE INDEX idx_messages_channel ON messages(channel, pod_id, id);
CREATE INDEX idx_messages_dm ON messages(sender_id, recipient_id, id);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY,
  actor_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action     TEXT    NOT NULL,
  target     TEXT,
  details    TEXT,
  ip         TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_created ON audit_log(created_at);
