export function toNotice(row) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    authorId: row.author_id,
    authorName: row.author_name ?? null,
    pinned: Boolean(row.pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listNotices(db, limit = 50) {
  return db.prepare(`SELECT n.*, u.display_name AS author_name FROM notices n
                     LEFT JOIN users u ON u.id = n.author_id
                     ORDER BY n.pinned DESC, n.created_at DESC LIMIT ?`).all(limit).map(toNotice);
}

export function getNotice(db, id) {
  return db.prepare('SELECT * FROM notices WHERE id = ?').get(id);
}

export function createNotice(db, { kind, title, body, authorId = null, pinned = false }) {
  const now = Date.now();
  const info = db.prepare('INSERT INTO notices (kind, title, body, author_id, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(kind, title, body, authorId, Number(pinned), now, now);
  return info.lastInsertRowid;
}
