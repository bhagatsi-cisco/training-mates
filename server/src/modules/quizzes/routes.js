import { z } from 'zod';
import { parse, HttpError, cleanText } from '../../core/http.js';
import { requireUser } from '../../core/guards.js';
import { audit } from '../../core/audit.js';
import { isStaff } from '../users/service.js';
import { getSettings } from '../settings/service.js';
import { canManageQuiz, canViewQuiz, createQuiz, getQuiz, leaderboard, listQuizzes, quizDetails, setQuizStatus, answerQuestion } from './service.js';

const text = (max) => z.string().max(max * 4).transform((s) => cleanText(s).trim()).pipe(z.string().max(max));
const idParam = z.strictObject({ id: z.coerce.number().int().positive() });
const questionSchema = z.strictObject({
  prompt: text(280).pipe(z.string().min(1)),
  choices: z.array(text(160).pipe(z.string().min(1))).min(2).max(6),
  correctOption: z.number().int().min(0).max(5),
  points: z.number().int().min(1).max(100).default(10),
}).superRefine((q, ctx) => {
  if (q.correctOption >= q.choices.length) ctx.addIssue({ code: 'custom', path: ['correctOption'], message: 'Correct option must match a choice' });
});
const createSchema = z.strictObject({
  title: text(120).pipe(z.string().min(1)),
  description: text(500).default(''),
  podId: z.number().int().positive().nullable().default(null),
  questions: z.array(questionSchema).min(1).max(20),
});
const answerSchema = z.strictObject({
  questionId: z.number().int().positive(),
  option: z.number().int().min(0).max(5),
});

export default async function quizzesRoutes(app) {
  const { db, hub } = app;
  const ensureEnabled = () => {
    if (!getSettings(db).quizzesEnabled) throw new HttpError(403, 'quizzes_disabled');
  };
  const announceChange = (quizId) => {
    const quiz = getQuiz(db, quizId);
    const users = db.prepare('SELECT id, role, team_id FROM users WHERE is_active = 1').all();
    const recipients = users.filter((user) => canViewQuiz(user, quiz) && (quiz.status !== 'draft' || canManageQuiz(db, user, quiz)));
    hub.sendToUsers(recipients.map((user) => user.id), { type: 'quizzes.changed', quizId });
  };

  app.get('/api/quizzes', { preHandler: requireUser }, async (req) => {
    ensureEnabled();
    return { quizzes: listQuizzes(db, req.user) };
  });

  app.get('/api/quizzes/:id', { preHandler: requireUser }, async (req) => {
    ensureEnabled();
    const { id } = parse(idParam, req.params);
    const quiz = getQuiz(db, id);
    if (!canViewQuiz(req.user, quiz) || (quiz.status === 'draft' && !canManageQuiz(db, req.user, quiz))) {
      throw new HttpError(403, 'forbidden');
    }
    return quizDetails(db, quiz, req.user.id);
  });

  app.post('/api/quizzes', { preHandler: requireUser }, async (req) => {
    ensureEnabled();
    const input = parse(createSchema, req.body);
    if (input.podId && !db.prepare('SELECT 1 FROM pods WHERE id = ?').get(input.podId)) throw new HttpError(404, 'pod_not_found');
    if (!isStaff(req.user)) {
      const leadsPod = input.podId && db.prepare('SELECT 1 FROM pods WHERE id = ? AND lead_user_id = ?').get(input.podId, req.user.id);
      if (!leadsPod) throw new HttpError(403, 'forbidden');
    }
    const quiz = createQuiz(db, req.user.id, input);
    audit(db, { actorId: req.user.id, action: 'quiz.create', target: String(quiz.id), ip: req.ip });
    announceChange(quiz.id);
    return { quiz: quizDetails(db, quiz, req.user.id).quiz };
  });

  app.post('/api/quizzes/:id/publish', { preHandler: requireUser }, async (req) => {
    ensureEnabled();
    const { id } = parse(idParam, req.params);
    const quiz = getQuiz(db, id);
    if (!canManageQuiz(db, req.user, quiz)) throw new HttpError(403, 'forbidden');
    if (quiz.status !== 'draft') throw new HttpError(409, 'quiz_not_draft');
    if (!quiz.question_count) throw new HttpError(400, 'quiz_has_no_questions');
    const updated = setQuizStatus(db, id, 'live');
    audit(db, { actorId: req.user.id, action: 'quiz.publish', target: String(id), ip: req.ip });
    announceChange(id);
    return { quiz: quizDetails(db, updated, req.user.id).quiz };
  });

  app.post('/api/quizzes/:id/close', { preHandler: requireUser }, async (req) => {
    ensureEnabled();
    const { id } = parse(idParam, req.params);
    const quiz = getQuiz(db, id);
    if (!canManageQuiz(db, req.user, quiz)) throw new HttpError(403, 'forbidden');
    if (quiz.status !== 'live') throw new HttpError(409, 'quiz_not_live');
    const updated = setQuizStatus(db, id, 'closed');
    audit(db, { actorId: req.user.id, action: 'quiz.close', target: String(id), ip: req.ip });
    announceChange(id);
    return { quiz: quizDetails(db, updated, req.user.id).quiz };
  });

  app.post('/api/quizzes/:id/answers', { preHandler: requireUser }, async (req) => {
    ensureEnabled();
    const { id } = parse(idParam, req.params);
    const answer = parse(answerSchema, req.body);
    const quiz = getQuiz(db, id);
    if (!canViewQuiz(req.user, quiz)) throw new HttpError(403, 'wrong_team');
    const result = answerQuestion(db, quiz, req.user, answer);
    announceChange(id);
    return result;
  });

  app.get('/api/quizzes/:id/leaderboard', { preHandler: requireUser }, async (req) => {
    ensureEnabled();
    const { id } = parse(idParam, req.params);
    const quiz = getQuiz(db, id);
    if (!canViewQuiz(req.user, quiz)) throw new HttpError(403, 'wrong_team');
    if (quiz.status !== 'closed' && !canManageQuiz(db, req.user, quiz)) throw new HttpError(409, 'quiz_not_closed');
    return { leaderboard: leaderboard(db, id) };
  });
}
