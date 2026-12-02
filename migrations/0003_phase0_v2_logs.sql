-- 0003：v0.4（总案 v2 规则）的对局日志。ALTER TABLE 不能重复执行：只跑一次，重复跑会报 duplicate column，可以忽略。
-- 没跑这个迁移时 resolve.js 会自动退回只写旧字段，游戏不受影响。

-- 每局（3 个 Bout）一行：在原 phase0_logs 上加字段
ALTER TABLE phase0_logs ADD COLUMN rules_ver TEXT DEFAULT '';         -- 'v2'
ALTER TABLE phase0_logs ADD COLUMN lang TEXT DEFAULT '';              -- 'en' / 'zh'
ALTER TABLE phase0_logs ADD COLUMN mods TEXT DEFAULT '';              -- 'S1,A2,D4'（Bout 1/2/3），新手局为空
ALTER TABLE phase0_logs ADD COLUMN player_hand TEXT DEFAULT '';       -- 玩家 5 张 internal_id，逗号分隔
ALTER TABLE phase0_logs ADD COLUMN bot_hand TEXT DEFAULT '';          -- Bot 5 张
ALTER TABLE phase0_logs ADD COLUMN bot_ban_iid INTEGER;               -- Bot ban 掉的玩家卡
ALTER TABLE phase0_logs ADD COLUMN player_ban_iid INTEGER;            -- 玩家 ban 掉的 Bot 卡
ALTER TABLE phase0_logs ADD COLUMN player_wins INTEGER;
ALTER TABLE phase0_logs ADD COLUMN bot_wins INTEGER;
ALTER TABLE phase0_logs ADD COLUMN match_win INTEGER;                 -- 1 = 玩家赢下整局
ALTER TABLE phase0_logs ADD COLUMN mod_hits_player INTEGER;           -- 玩家命中的增益词条数（0–3）
ALTER TABLE phase0_logs ADD COLUMN mod_hits_bot INTEGER;

-- 每个 Bout 一行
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
