-- 0007：CURIO CLASH V1.0 核心表（单行用户 4KB 位图 + 群聊擂台 + 换卡/赠礼 + 防刷拉新 + 全局装壳序列号）

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  short_tag TEXT NOT NULL,                    -- 展示用短馆长编号（如 #8K2M）
  cookie_hash TEXT NOT NULL UNIQUE,           -- HttpOnly Cookie 令牌的 SHA-256
  recovery_hash TEXT NOT NULL UNIQUE,         -- 12 位 Crockford Base32 恢复码的 SHA-256
  bitmap BLOB NOT NULL,                       -- 固定 4096 字节 = 32,768-bit 图鉴位图
  owned_count INTEGER NOT NULL DEFAULT 0,     -- 冗余计数，避免频繁扫位图
  dust INTEGER NOT NULL DEFAULT 0,            -- Curator Dust 修复金粉（免费软货币）
  crates_free INTEGER NOT NULL DEFAULT 4,     -- 当前可撬免费木箱数（首日开馆送 4 箱）
  crates_date TEXT NOT NULL DEFAULT '',       -- 上次每日刷新 UTC 日期 YYYY-MM-DD
  pity_ur INTEGER NOT NULL DEFAULT 0,         -- 40 箱 UR 硬保底计数（0..39）
  duels_today INTEGER NOT NULL DEFAULT 0,     -- 今日已打局数（满 3 局送 +2 箱）
  duel_crate_claimed INTEGER NOT NULL DEFAULT 0,
  total_duels INTEGER NOT NULL DEFAULT 0,
  total_wins INTEGER NOT NULL DEFAULT 0,
  win_streak INTEGER NOT NULL DEFAULT 0,
  loss_streak INTEGER NOT NULL DEFAULT 0,
  exhibits_mask INTEGER NOT NULL DEFAULT 0,   -- 32-bit 位掩码：已领奖的 5 卡微型策展册
  showcase_json TEXT NOT NULL DEFAULT '{"active":0,"slots":[[]]}',
  slabs_json TEXT NOT NULL DEFAULT '{}',      -- { [iid]: { serial, foil, title, kills, iconic_kills } }
  dup_tray_json TEXT NOT NULL DEFAULT '[]',   -- 最近 20 张多余副本 [{ iid, tier }]（用于换卡/赠礼/V1.1升级炉）
  provenance_json TEXT NOT NULL DEFAULT '{}', -- { [iid]: { fromTag, kind, at } } 换卡/赠礼溯源签
  entitlements_json TEXT NOT NULL DEFAULT '{}', -- 月卡、红章、小票皮肤、展柜槽位数、每周明牌3选1、连胜护盾、借调令
  ref_code TEXT NOT NULL UNIQUE,              -- 7 位拉新邀请短码
  ref_by TEXT DEFAULT '',                     -- 邀请人 user.id
  ref_rewarded INTEGER NOT NULL DEFAULT 0,    -- 自己是否已为邀请人触发完赛拉新奖
  ref_count INTEGER NOT NULL DEFAULT 0,       -- 累计有效拉新人数
  ref_daily_json TEXT NOT NULL DEFAULT '{}',  -- { day, crate_rewards, trades_used }
  email_hash TEXT DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,         -- 乐观锁版本号（防并发双开刷箱/刷金粉）
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_users_ref_code ON users(ref_code);

CREATE TABLE IF NOT EXISTS shared_matches (
  code TEXT PRIMARY KEY,                      -- 7 位短码 /r/{code}
  owner_id TEXT NOT NULL,
  owner_tag TEXT NOT NULL,
  payload_json TEXT NOT NULL,                 -- 对局高光结构化数据 + 分享者 10 卡幽灵阵容 ghost_deck
  challengers INTEGER NOT NULL DEFAULT 0,     -- 累计踢馆人次
  defended_wins INTEGER NOT NULL DEFAULT 0,   -- 守擂成功次数
  dethroned INTEGER NOT NULL DEFAULT 0,       -- 是否已被攻破
  dethroned_by TEXT NOT NULL DEFAULT '',      -- 攻破者短编号
  recent_log_json TEXT NOT NULL DEFAULT '[]', -- 最近 5 位挑战者战报摘要
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_shared_owner ON shared_matches(owner_id);

CREATE TABLE IF NOT EXISTS social_links (
  code TEXT PRIMARY KEY,                      -- 7 位短码 /t/{code} 或 /g/{code}
  kind TEXT NOT NULL,                         -- 'trade' | 'gift'
  creator_id TEXT NOT NULL,
  creator_tag TEXT NOT NULL,
  offer_iid INTEGER NOT NULL,
  offer_tier TEXT NOT NULL,
  want_tag TEXT NOT NULL DEFAULT 'any',       -- 'any' | 'palm' | 'giant' | 'bce' | 'exhibit_XX'
  is_blind INTEGER NOT NULL DEFAULT 0,        -- 1 = 盲盒互换（成交前隐藏 offer_iid）
  note TEXT NOT NULL DEFAULT '',              -- 吐槽便签（最多 120 字）
  status TEXT NOT NULL DEFAULT 'open',        -- 'open' | 'claimed' | 'cancelled'
  claimed_by TEXT DEFAULT '',
  claimed_tag TEXT DEFAULT '',
  counter_iid INTEGER,                        -- 换卡对方回赠的卡 iid
  creator_notified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  claimed_at TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_social_creator ON social_links(creator_id, status);

CREATE TABLE IF NOT EXISTS referral_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inviter_id TEXT NOT NULL,
  invitee_id TEXT NOT NULL UNIQUE,
  ip_hash TEXT NOT NULL,
  day TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ref_ip_day ON referral_claims(ip_hash, day);

CREATE TABLE IF NOT EXISTS slab_counter (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  seq INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO slab_counter (id, seq) VALUES (1, 0);
