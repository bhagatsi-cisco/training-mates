CREATE TABLE chess_games (
  id INTEGER PRIMARY KEY,
  white_id INTEGER NOT NULL REFERENCES users(id),
  black_id INTEGER REFERENCES users(id),
  pgn TEXT NOT NULL DEFAULT '',
  fen TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'active', 'finished', 'cancelled')),
  result TEXT CHECK (result IN ('white', 'black', 'draw')),
  reason TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX chess_games_status ON chess_games(status, updated_at);