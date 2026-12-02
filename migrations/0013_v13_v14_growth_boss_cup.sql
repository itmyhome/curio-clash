-- V1.3 & V1.4 数据库迁移：真实 Oopbuy 优惠券码池 + 每日世界 Boss 全服共斗 + 主题规则杯赛榜

-- 1. 真实 Oopbuy 多梯度优惠券码池（运营后台批量粘贴导入，兑换时原子领取）
CREATE TABLE IF NOT EXISTS coupon_pool (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL,                 -- oopbuy_coupon_1 ($1 质检/小额券) | oopbuy_coupon_5 ($5 运费券)
  code TEXT NOT NULL UNIQUE,         -- Oopbuy 真实可用优惠码
  claimed_by TEXT NOT NULL DEFAULT '',
  claimed_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_coupon_pool_sku_avail ON coupon_pool(sku, claimed_by, id);

-- 2. 每日镇馆世界 Boss 突袭记录表（按攻击记录追加写入，避免高并发单行锁冲突）
CREATE TABLE IF NOT EXISTS boss_raids (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  boss_day TEXT NOT NULL,            -- UTC YYYY-MM-DD
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  oopbuy_bound INTEGER NOT NULL DEFAULT 0,
  damage INTEGER NOT NULL,
  top_card_iid INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_boss_raids_day_dmg ON boss_raids(boss_day, damage DESC);
CREATE INDEX IF NOT EXISTS idx_boss_raids_day_user ON boss_raids(boss_day, user_id);

-- 3. 每周/周末主题规则杯赛榜单（草根地摊杯 / 掌心暗器杯 / 上古神仙杯 / 巨兽碰撞杯）
CREATE TABLE IF NOT EXISTS cup_entries (
  cup_key TEXT NOT NULL,             -- ISO 周键 YYYY-Wnn
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  oopbuy_bound INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0, -- 胜 +3 分，负 +1 分
  best_streak INTEGER NOT NULL DEFAULT 0,
  cur_streak INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (cup_key, user_id)
);

CREATE INDEX IF NOT EXISTS idx_cup_entries_rank ON cup_entries(cup_key, points DESC, wins DESC);
