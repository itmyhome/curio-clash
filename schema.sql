CREATE TABLE IF NOT EXISTS phase0_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  duel_idx INTEGER NOT NULL,
  group_type TEXT NOT NULL,
  copy_variant TEXT NOT NULL,
  match_type TEXT NOT NULL,
  has_mutual_ko INTEGER NOT NULL DEFAULT 0,
  funny_score INTEGER DEFAULT 0,
  fairness TEXT DEFAULT '',
  share_clicked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  -- 0003：v2 规则的对局日志
  rules_ver TEXT DEFAULT '',
  lang TEXT DEFAULT '',
  mods TEXT DEFAULT '',
  player_hand TEXT DEFAULT '',
  bot_hand TEXT DEFAULT '',
  bot_ban_iid INTEGER,
  player_ban_iid INTEGER,
  player_wins INTEGER,
  bot_wins INTEGER,
  match_win INTEGER,
  mod_hits_player INTEGER,
  mod_hits_bot INTEGER,
  -- 0004：第 6 局小结页
  summary_viewed INTEGER DEFAULT 0,
  summary_shared INTEGER DEFAULT 0,
  -- 0005：Bot 档位
  bot_level TEXT DEFAULT '',
  -- 0006：战报双版式与毒舌红章卡点漏斗
  stamp_previewed INTEGER DEFAULT 0,
  receipt_viewed INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_logs_session ON phase0_logs(session_id);

-- 0002：一次性 token 记录（防重放）。可重复执行。
CREATE TABLE IF NOT EXISTS phase0_resolved (
  nonce TEXT PRIMARY KEY,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 0003：每个 Bout 一行（全新建库时用；已有库请跑 migrations/0003_phase0_v2_logs.sql）
CREATE TABLE IF NOT EXISTS phase0_bouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  log_id INTEGER NOT NULL,              -- phase0_logs.id
  session_id TEXT NOT NULL,
  duel_idx INTEGER NOT NULL,
  slot INTEGER NOT NULL,                -- 1 / 2 / 3
  mod_id TEXT DEFAULT '',               -- 本 Bout 的词条，新手局为空
  player_iid INTEGER NOT NULL,
  bot_iid INTEGER NOT NULL,
  player_tier TEXT, bot_tier TEXT,
  player_size_cls INTEGER, bot_size_cls INTEGER,   -- 0 掌心 / 1 中型 / 2 巨物
  mod_hit_player INTEGER DEFAULT 0,     -- 词条对玩家生效
  mod_hit_bot INTEGER DEFAULT 0,
  player_avail_hits INTEGER,            -- 自身型词条：玩家可出战的 4 张里有几张符合（布阵分析用；比较型词条为 NULL）
  player_win INTEGER NOT NULL,
  end_type TEXT NOT NULL,               -- ko / mutual_ko / coin_flip / timeout
  rounds INTEGER,
  ankle_breaker TEXT DEFAULT '',        -- 'player' / 'bot' / ''
  first_strike_kos INTEGER DEFAULT 0,
  hp_player REAL, hp_bot REAL,          -- 结束时剩余 HP（可为负）
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_bouts_log ON phase0_bouts(log_id);
CREATE INDEX IF NOT EXISTS idx_bouts_session ON phase0_bouts(session_id);
