import { HttpError } from '../../core/http.js';
import { isStaff } from '../users/service.js';

export function toQuiz(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    podId: row.pod_id,
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    questionCount: row.question_count ?? 0,
  };
}

export function getQuiz(db, id) {
  const row = db.prepare(`SELECT q.*, COUNT(qq.id) AS question_count
                          FROM quizzes q LEFT JOIN quiz_questions qq ON qq.quiz_id = q.id
                          WHERE q.id = ? GROUP BY q.id`).get(id);
  if (!row) throw new HttpError(404, 'quiz_not_found');
  return row;
}

export function canManageQuiz(db, user, quiz) {
  if (isStaff(user)) return true;
  if (!quiz.pod_id) return false;
  return db.prepare('SELECT 1 FROM pods WHERE id = ? AND lead_user_id = ?').get(quiz.pod_id, user.id) != null;
}

export function canViewQuiz(user, quiz) {
  if (isStaff(user)) return true;
  return quiz.pod_id === null || quiz.pod_id === user.team_id;
}

export function listQuizzes(db, user) {
  const rows = isStaff(user)
    ? db.prepare(`SELECT q.*, COUNT(qq.id) AS question_count FROM quizzes q
                  LEFT JOIN quiz_questions qq ON qq.quiz_id = q.id GROUP BY q.id
                  ORDER BY CASE q.status WHEN 'live' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, q.created_at DESC`).all()
    : db.prepare(`SELECT q.*, COUNT(qq.id) AS question_count FROM quizzes q
                  LEFT JOIN quiz_questions qq ON qq.quiz_id = q.id
                  WHERE (q.status != 'draft' AND (q.pod_id IS NULL OR q.pod_id = ?))
                     OR (q.status = 'draft' AND EXISTS (
                       SELECT 1 FROM pods p WHERE p.id = q.pod_id AND p.lead_user_id = ?
                     ))
                  GROUP BY q.id ORDER BY CASE q.status WHEN 'live' THEN 0 ELSE 1 END, q.created_at DESC`).all(user.team_id, user.id);
  return rows.map(toQuiz);
}

export function quizDetails(db, quiz, userId) {
  const questions = db.prepare(`SELECT qq.*, qa.id AS answer_id, qa.selected_option, qa.is_correct, qa.points_awarded
                                FROM quiz_questions qq
                                LEFT JOIN quiz_answers qa ON qa.question_id = qq.id AND qa.user_id = ?
                                WHERE qq.quiz_id = ? ORDER BY qq.ordinal`).all(userId, quiz.id);
  return {
    quiz: toQuiz(quiz),
    questions: questions.map((q) => {
      let choices;
      try { choices = JSON.parse(q.choices); } catch { choices = []; }
      return {
        id: q.id,
        ordinal: q.ordinal,
        prompt: q.prompt,
        choices,
        points: q.points,
        answered: q.answer_id != null,
        ...(q.answer_id == null ? {} : { selectedOption: q.selected_option }),
        ...(quiz.status === 'closed' && q.answer_id != null ? { correct: Boolean(q.is_correct), pointsAwarded: q.points_awarded } : {}),
      };
    }),
  };
}

export function createQuiz(db, userId, input) {
  return db.transaction(() => {
    const now = Date.now();
    const info = db.prepare(`INSERT INTO quizzes (title, description, pod_id, status, created_by, created_at, updated_at)
                             VALUES (?, ?, ?, 'draft', ?, ?, ?)`)
      .run(input.title, input.description, input.podId, userId, now, now);
    const insert = db.prepare(`INSERT INTO quiz_questions (quiz_id, ordinal, prompt, choices, correct_option, points)
                               VALUES (?, ?, ?, ?, ?, ?)`);
    input.questions.forEach((q, ordinal) => insert.run(info.lastInsertRowid, ordinal, q.prompt, JSON.stringify(q.choices), q.correctOption, q.points));
    return getQuiz(db, info.lastInsertRowid);
  })();
}

export function setQuizStatus(db, quizId, status) {
  const now = Date.now();
  db.prepare('UPDATE quizzes SET status = ?, updated_at = ? WHERE id = ?').run(status, now, quizId);
  return getQuiz(db, quizId);
}

export function answerQuestion(db, quiz, user, { questionId, option }) {
  if (quiz.status !== 'live') throw new HttpError(409, 'quiz_not_live');
  if (user.role !== 'student') throw new HttpError(403, 'students_only');
  if (quiz.pod_id !== null && quiz.pod_id !== user.team_id) throw new HttpError(403, 'wrong_team');
  const question = db.prepare('SELECT * FROM quiz_questions WHERE id = ? AND quiz_id = ?').get(questionId, quiz.id);
  if (!question) throw new HttpError(404, 'question_not_found');
  const choices = JSON.parse(question.choices);
  if (option >= choices.length) throw new HttpError(400, 'invalid_option');
  if (db.prepare('SELECT 1 FROM quiz_answers WHERE question_id = ? AND user_id = ?').get(questionId, user.id)) {
    throw new HttpError(409, 'already_answered');
  }
  const correct = option === question.correct_option;
  db.prepare(`INSERT INTO quiz_answers (quiz_id, question_id, user_id, selected_option, is_correct, points_awarded, answered_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(quiz.id, question.id, user.id, option, Number(correct), correct ? question.points : 0, Date.now());
  return { accepted: true };
}

export function leaderboard(db, quizId) {
  const quiz = getQuiz(db, quizId);
  if (quiz.status !== 'closed') throw new HttpError(409, 'quiz_not_closed');
  return db.prepare(`SELECT u.team_id AS teamId, COALESCE(p.name, 'No team') AS teamName,
                            SUM(a.points_awarded) AS score, COUNT(DISTINCT a.user_id) AS participants,
                            COUNT(a.id) AS answers
                     FROM quiz_answers a
                     JOIN users u ON u.id = a.user_id
                     LEFT JOIN pods p ON p.id = u.team_id
                     WHERE a.quiz_id = ?
                     GROUP BY u.team_id, p.name
                     ORDER BY score DESC, participants DESC, teamName ASC`).all(quizId);
}
