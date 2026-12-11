-- v0.1.0 "Company OS": profiles & presence, flexible chairs, org hierarchy, notices, tasks, kudos, announcements channel.

-- ---------- org hierarchy ----------
CREATE TABLE org_units (
  id           INTEGER PRIMARY KEY,
  name         TEXT    NOT NULL,
  kind         TEXT    NOT NULL CHECK (kind IN ('company', 'division', 'department', 'group')),
  parent_id    INTEGER REFERENCES org_units(id) ON DELETE CASCADE,
  lead_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  color        TEXT    NOT NULL DEFAULT '#818cf8',
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL
);
CREATE INDEX idx_org_units_parent ON org_units(parent_id);

ALTER TABLE pods ADD COLUMN unit_id INTEGER REFERENCES org_units(id) ON DELETE SET NULL;
ALTER TABLE pods ADD COLUMN lead_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

-- ---------- user profile & presence ----------
ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN skills TEXT NOT NULL DEFAULT '[]';
ALTER TABLE users ADD COLUMN github TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'available';
ALTER TABLE users ADD COLUMN status_text TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN status_updated_at INTEGER;
ALTER TABLE users ADD COLUMN onboarded INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN team_id INTEGER REFERENCES pods(id) ON DELETE SET NULL;

-- ---------- flexible chairs (replace fixed seats) ----------
-- A pod has `capacity` slots around its table; chairs occupy slots and can be carried between pods.
CREATE TABLE chairs (
  id          INTEGER PRIMARY KEY,
  pod_id      INTEGER NOT NULL REFERENCES pods(id) ON DELETE CASCADE,
  slot        INTEGER NOT NULL CHECK (slot >= 0),
  occupant_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  updated_at  INTEGER NOT NULL,
  UNIQUE (pod_id, slot)
);

WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 11)
INSERT INTO chairs (pod_id, slot, occupant_id, updated_at)
SELECT p.id, n.i,
       (SELECT s.user_id FROM seats s WHERE s.pod_id = p.id AND s.seat_index = n.i),
       CAST(strftime('%s', 'now') AS INTEGER) * 1000
FROM pods p JOIN n ON n.i < p.capacity;

UPDATE users SET team_id = (SELECT pod_id FROM seats WHERE seats.user_id = users.id);
DROP TABLE seats;
UPDATE pods SET capacity = 10 WHERE capacity < 10;

-- ---------- messages: add announcements channel + pin flag ----------
CREATE TABLE messages_v2 (
  id           INTEGER PRIMARY KEY,
  sender_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel      TEXT    NOT NULL CHECK (channel IN ('global', 'pod', 'dm', 'announcements')),
  pod_id       INTEGER REFERENCES pods(id) ON DELETE CASCADE,
  recipient_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  body         TEXT    NOT NULL,
  created_at   INTEGER NOT NULL,
  deleted_at   INTEGER,
  CHECK ((channel = 'pod') = (pod_id IS NOT NULL)),
  CHECK ((channel = 'dm') = (recipient_id IS NOT NULL))
);
INSERT INTO messages_v2 (id, sender_id, channel, pod_id, recipient_id, body, created_at, deleted_at)
  SELECT id, sender_id, channel, pod_id, recipient_id, body, created_at, deleted_at FROM messages;
DROP TABLE messages;
ALTER TABLE messages_v2 RENAME TO messages;
CREATE INDEX idx_messages_channel ON messages(channel, pod_id, id);
CREATE INDEX idx_messages_dm ON messages(sender_id, recipient_id, id);

-- ---------- notice board ----------
CREATE TABLE notices (
  id         INTEGER PRIMARY KEY,
  kind       TEXT    NOT NULL CHECK (kind IN ('system', 'announcement', 'event')),
  title      TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  author_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  pinned     INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- ---------- tasks ----------
CREATE TABLE tasks (
  id          INTEGER PRIMARY KEY,
  title       TEXT    NOT NULL,
  description TEXT    NOT NULL DEFAULT '',
  status      TEXT    NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'blocked', 'done')),
  priority    TEXT    NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  pod_id      INTEGER REFERENCES pods(id) ON DELETE SET NULL,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  due_at      INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX idx_tasks_assignee ON tasks(assignee_id, status);
CREATE INDEX idx_tasks_pod ON tasks(pod_id, status);

-- ---------- kudos ----------
CREATE TABLE kudos (
  id         INTEGER PRIMARY KEY,
  from_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message    TEXT    NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK (from_id != to_id)
);
CREATE INDEX idx_kudos_to ON kudos(to_id, id);
