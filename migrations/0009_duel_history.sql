-- 0009：持久化的玩家盲斗战斗历史表（支持随时回看最近 20 场完整 3 局对阵、暗招、羁绊与逐回合战报）

CREATE TABLE IF NOT EXISTS duel_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  match_win INTEGER NOT NULL DEFAULT 0,
  player_pts INTEGER NOT NULL DEFAULT 0,
  bot_pts INTEGER NOT NULL DEFAULT 0,
  bouts_won INTEGER NOT NULL DEFAULT 0,
  bouts_lost INTEGER NOT NULL DEFAULT 0,
  bot_level TEXT NOT NULL DEFAULT 'curator',
  challenge_code TEXT NOT NULL DEFAULT '',
  summary_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_duel_history_user ON duel_history(user_id, created_at DESC);
