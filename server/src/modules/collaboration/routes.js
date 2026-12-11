import { z } from 'zod';
import { HttpError, cleanText, parse } from '../../core/http.js';
import { requireUser } from '../../core/guards.js';
import { audit } from '../../core/audit.js';
import { isStaff } from '../users/service.js';

const idParam = z.strictObject({ id: z.coerce.number().int().positive() });
const sentence = z.string().max(800).transform((value) => cleanText(value).trim());
const pollSchema = z.strictObject({
  question: z.string().max(800).transform((value) => cleanText(value).trim()).pipe(z.string().min(1).max(200)),
  options: z.array(z.string().max(240).transform((value) => cleanText(value).trim()).pipe(z.string().min(1).max(80))).min(2).max(6),
  podId: z.number().int().positive().nullable().default(null),
  closesAt: z.number().int().positive().nullable().default(null),
});
const voteSchema = z.strictObject({ optionIndex: z.number().int().min(0).max(5) });
const standupSchema = z.strictObject({ yesterday: sentence, today: sentence, blockers: sentence });

function canManagePoll(db, user, poll) {
  if (isStaff(user)) return true;
  return Boolean(poll.pod_id && db.prepare('SELECT 1 FROM pods WHERE id = ? AND lead_user_id = ?').get(poll.pod_id, user.id));
}

function canSeePod(db, user, podId) {
  if (isStaff(user) || podId === null || podId === user.team_id) return true;
  return Boolean(db.prepare('SELECT 1 FROM pods WHERE id = ? AND lead_user_id = ?').get(podId, user.id));
}

function canSeePoll(db, user, poll) {
  return canSeePod(db, user, poll.pod_id);
}

function audience(db, podId) {
  if (podId === null) return db.prepare("SELECT id FROM users WHERE is_active = 1 AND role IN ('student','instructor','admin')").pluck().all();
  return db.prepare(`SELECT id FROM users WHERE is_active = 1 AND (role IN ('admin','instructor') OR team_id = ?)
    UNION SELECT lead_user_id AS id FROM pods WHERE id = ? AND lead_user_id IS NOT NULL`).pluck().all(podId, podId);
}

function pollView(db, row, user) {
  let options = [];
  try { options = JSON.parse(row.options); } catch { /* Invalid stored options are omitted. */ }
  const votes = db.prepare('SELECT option_index, COUNT(*) AS count FROM poll_votes WHERE poll_id = ? GROUP BY option_index').all(row.id);
  return {
    id: row.id, question: row.question, options, podId: row.pod_id,
    status: row.status === 'open' && row.closes_at && row.closes_at <= Date.now() ? 'closed' : row.status,
    canManage: canManagePoll(db, user, row),
    closesAt: row.closes_at, createdAt: row.created_at, createdBy: row.created_by,
    counts: options.map((_, index) => votes.find((vote) => vote.option_index === index)?.count ?? 0),
    myVote: db.prepare('SELECT option_index FROM poll_votes WHERE poll_id = ? AND user_id = ?').pluck().get(row.id, user.id) ?? null,
  };
}

export default async function collaborationRoutes(app) {
  const { db, hub } = app;
  const notifyPoll = (row) => hub.sendToUsers(audience(db, row.pod_id), { type: 'polls.changed', pollId: row.id });
  const notifyStandup = (podId) => hub.sendToUsers(audience(db, podId), { type: 'standups.changed', podId });

  app.get('/api/polls', { preHandler: requireUser }, async (req) => {
    const rows = db.prepare(`SELECT * FROM polls WHERE status = 'open' OR updated_at >= ? ORDER BY created_at DESC LIMIT 100`).all(Date.now() - 7 * 86400000);
    return { polls: rows.filter((row) => canSeePoll(db, req.user, row)).map((row) => pollView(db, row, req.user)) };
  });

  app.post('/api/polls', { preHandler: requireUser }, async (req) => {
    const input = parse(pollSchema, req.body);
    if (input.podId && !db.prepare('SELECT 1 FROM pods WHERE id = ?').get(input.podId)) throw new HttpError(404, 'team_not_found');
    if (!isStaff(req.user) && (!input.podId || !db.prepare('SELECT 1 FROM pods WHERE id = ? AND lead_user_id = ?').get(input.podId, req.user.id))) throw new HttpError(403, 'forbidden');
    if (input.closesAt && input.closesAt < Date.now() + 60000) throw new HttpError(400, 'poll_close_too_soon');
    const now = Date.now();
    const id = db.prepare("INSERT INTO polls (question, options, pod_id, created_by, closes_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(input.question, JSON.stringify(input.options), input.podId, req.user.id, input.closesAt, now, now).lastInsertRowid;
    const row = db.prepare('SELECT * FROM polls WHERE id = ?').get(id);
    notifyPoll(row);
    audit(db, { actorId: req.user.id, action: 'poll.create', target: String(id), ip: req.ip });
    return { poll: pollView(db, row, req.user) };
  });

  app.post('/api/polls/:id/vote', { preHandler: requireUser }, async (req) => {
    const { id } = parse(idParam, req.params);
    const { optionIndex } = parse(voteSchema, req.body);
    const row = db.prepare('SELECT * FROM polls WHERE id = ?').get(id);
    if (!row) throw new HttpError(404, 'poll_not_found');
    if (!canSeePoll(db, req.user, row)) throw new HttpError(403, 'forbidden');
    if (row.status !== 'open' || (row.closes_at && row.closes_at <= Date.now())) {
      db.prepare("UPDATE polls SET status='closed', updated_at=? WHERE id=?").run(Date.now(), id);
      return { poll: pollView(db, db.prepare('SELECT * FROM polls WHERE id=?').get(id), req.user) };
    }
    const options = JSON.parse(row.options);
    if (optionIndex >= options.length) throw new HttpError(400, 'invalid_option');
    const now = Date.now();
    db.prepare(`INSERT INTO poll_votes (poll_id, user_id, option_index, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(poll_id, user_id) DO UPDATE SET option_index = excluded.option_index, updated_at = excluded.updated_at`)
      .run(id, req.user.id, optionIndex, now, now);
    notifyPoll(row);
    audit(db, { actorId: req.user.id, action: 'poll.vote', target: String(id), ip: req.ip });
    return { poll: pollView(db, row, req.user) };
  });

  app.post('/api/polls/:id/close', { preHandler: requireUser }, async (req) => {
    const { id } = parse(idParam, req.params);
    const row = db.prepare('SELECT * FROM polls WHERE id = ?').get(id);
    if (!row) throw new HttpError(404, 'poll_not_found');
    if (!canManagePoll(db, req.user, row)) throw new HttpError(403, 'forbidden');
    db.prepare("UPDATE polls SET status = 'closed', updated_at = ? WHERE id = ?").run(Date.now(), id);
    const updated = db.prepare('SELECT * FROM polls WHERE id = ?').get(id);
    notifyPoll(updated);
    audit(db, { actorId: req.user.id, action: 'poll.close', target: String(id), ip: req.ip });
    return { poll: pollView(db, updated, req.user) };
  });

  app.get('/api/standups', { preHandler: requireUser }, async (req) => {
    const date = new Date().toISOString().slice(0, 10);
    const rows = db.prepare(`SELECT s.*, u.display_name FROM standups s JOIN users u ON u.id = s.user_id
      WHERE s.standup_date = ? AND (? = 1 OR s.user_id = ? OR s.pod_id = ? OR s.pod_id IN (SELECT id FROM pods WHERE lead_user_id = ?))
      ORDER BY u.display_name`).all(date, isStaff(req.user) ? 1 : 0, req.user.id, req.user.team_id, req.user.id);
    return { standups: rows.map((row) => ({ id: row.id, userId: row.user_id, displayName: row.display_name, podId: row.pod_id,
      date: row.standup_date, yesterday: row.yesterday, today: row.today, blockers: row.blockers, updatedAt: row.updated_at })) };
  });

  app.put('/api/standups/me', { preHandler: requireUser }, async (req) => {
    const input = parse(standupSchema, req.body);
    if (req.user.role === 'student' && !req.user.team_id) throw new HttpError(403, 'team_required');
    const date = new Date().toISOString().slice(0, 10);
    const now = Date.now();
    db.prepare('DELETE FROM standups WHERE standup_date < ?').run(new Date(now - 30 * 86400000).toISOString().slice(0, 10));
    const save = db.prepare(`INSERT INTO standups (user_id, pod_id, standup_date, yesterday, today, blockers, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, standup_date) DO UPDATE SET yesterday=excluded.yesterday, today=excluded.today, blockers=excluded.blockers, updated_at=excluded.updated_at`);
    const id = save.run(req.user.id, req.user.team_id, date, input.yesterday, input.today, input.blockers, now, now).lastInsertRowid;
    notifyStandup(req.user.team_id);
    audit(db, { actorId: req.user.id, action: 'standup.submit', target: date, ip: req.ip });
    return { id, date, ...input, updatedAt: now };
  });
}