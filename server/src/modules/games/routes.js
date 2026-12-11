import { Chess } from 'chess.js';
import { z } from 'zod';
import { HttpError, parse } from '../../core/http.js';
import { requireUser } from '../../core/guards.js';

const idParam = z.strictObject({ id: z.coerce.number().int().positive() });
const moveSchema = z.strictObject({
  from: z.string().regex(/^[a-h][1-8]$/),
  to: z.string().regex(/^[a-h][1-8]$/),
  promotion: z.enum(['q', 'r', 'b', 'n']).default('q'),
  revision: z.number().int().min(0),
});

function gameView(row) {
  const chess = new Chess();
  if (row.pgn) chess.loadPgn(row.pgn);
  return {
    id: row.id, whiteId: row.white_id, whiteName: row.white_name,
    blackId: row.black_id, blackName: row.black_name, fen: row.fen, pgn: row.pgn,
    status: row.status, result: row.result, reason: row.reason, revision: row.revision,
    createdAt: row.created_at, updatedAt: row.updated_at,
    board: chess.board(), turn: chess.turn(),
    legalMoves: row.status === 'active' ? chess.moves({ verbose: true }).map(({ from, to }) => ({ from, to })) : [],
  };
}

export default async function gamesRoutes(app) {
  const { db, hub } = app;
  const query = `SELECT g.*, white.display_name AS white_name, black.display_name AS black_name
    FROM chess_games g JOIN users white ON white.id = g.white_id LEFT JOIN users black ON black.id = g.black_id`;
  const getGame = (id) => {
    const row = db.prepare(`${query} WHERE g.id = ?`).get(id);
    if (!row) throw new HttpError(404, 'game_not_found');
    return row;
  };
  const notify = (game) => hub.broadcast({ type: 'games.changed', gameId: game.id, revision: game.revision });
  const limited = { preHandler: requireUser, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } };

  app.get('/api/games/chess', { preHandler: requireUser }, async () => ({
    games: db.prepare(`${query} ORDER BY CASE g.status WHEN 'waiting' THEN 0 WHEN 'active' THEN 1 ELSE 2 END, g.updated_at DESC LIMIT 50`).all().map(gameView),
  }));

  app.get('/api/games/chess/:id', { preHandler: requireUser }, async (req) => {
    const { id } = parse(idParam, req.params);
    return { game: gameView(getGame(id)) };
  });

  app.post('/api/games/chess', limited, async (req) => {
    if (db.prepare("SELECT 1 FROM chess_games WHERE white_id = ? AND status = 'waiting'").get(req.user.id)) throw new HttpError(409, 'game_already_waiting');
    const now = Date.now();
    const info = db.prepare("INSERT INTO chess_games (white_id, fen, status, created_at, updated_at) VALUES (?, ?, 'waiting', ?, ?)")
      .run(req.user.id, new Chess().fen(), now, now);
    const game = gameView(getGame(info.lastInsertRowid));
    notify(game);
    return { game };
  });

  app.post('/api/games/chess/:id/join', limited, async (req) => {
    const { id } = parse(idParam, req.params);
    const join = db.transaction(() => {
      const current = getGame(id);
      if (current.status !== 'waiting') throw new HttpError(409, 'game_not_waiting');
      if (current.white_id === req.user.id) throw new HttpError(400, 'cannot_join_own_game');
      db.prepare("UPDATE chess_games SET black_id = ?, status = 'active', revision = revision + 1, updated_at = ? WHERE id = ?")
        .run(req.user.id, Date.now(), id);
      return gameView(getGame(id));
    });
    const game = join();
    notify(game);
    return { game };
  });

  app.post('/api/games/chess/:id/move', limited, async (req) => {
    const { id } = parse(idParam, req.params);
    const input = parse(moveSchema, req.body);
    const play = db.transaction(() => {
      const current = getGame(id);
      if (current.status !== 'active') throw new HttpError(409, 'game_not_active');
      if (current.revision !== input.revision) throw new HttpError(409, 'game_outdated');
      const chess = new Chess();
      if (current.pgn) chess.loadPgn(current.pgn);
      const expected = chess.turn() === 'w' ? current.white_id : current.black_id;
      if (req.user.id !== expected) throw new HttpError(403, 'not_your_turn');
      try { chess.move({ from: input.from, to: input.to, promotion: input.promotion }); }
      catch { throw new HttpError(400, 'illegal_move'); }
      const finished = chess.isGameOver();
      const result = chess.isCheckmate() ? (chess.turn() === 'w' ? 'black' : 'white') : (finished ? 'draw' : null);
      const reason = chess.isCheckmate() ? 'checkmate' : (finished ? 'draw' : null);
      db.prepare('UPDATE chess_games SET pgn = ?, fen = ?, status = ?, result = ?, reason = ?, revision = revision + 1, updated_at = ? WHERE id = ?')
        .run(chess.pgn(), chess.fen(), finished ? 'finished' : 'active', result, reason, Date.now(), id);
      return gameView(getGame(id));
    });
    const game = play();
    notify(game);
    return { game };
  });

  app.post('/api/games/chess/:id/end', limited, async (req) => {
    const { id } = parse(idParam, req.params);
    const end = db.transaction(() => {
      const current = getGame(id);
      if (current.status === 'waiting' && current.white_id === req.user.id) {
        db.prepare("UPDATE chess_games SET status = 'cancelled', revision = revision + 1, updated_at = ? WHERE id = ?").run(Date.now(), id);
      } else if (current.status === 'active' && [current.white_id, current.black_id].includes(req.user.id)) {
        db.prepare("UPDATE chess_games SET status = 'finished', result = ?, reason = 'resignation', revision = revision + 1, updated_at = ? WHERE id = ?")
          .run(current.white_id === req.user.id ? 'black' : 'white', Date.now(), id);
      } else throw new HttpError(403, 'cannot_end_game');
      return gameView(getGame(id));
    });
    const game = end();
    notify(game);
    return { game };
  });
}