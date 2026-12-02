-- V3.1 经济风控与财务对账迁移：全站统一经济流水台账 + 真券原子兑换单
-- 用于追踪金粉/木箱/红木箱/真券每一笔变动来源、幂等键与对账核销状态

CREATE TABLE IF NOT EXISTS economy_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  oopbuy_uid TEXT NOT NULL DEFAULT '',
  resource TEXT NOT NULL,             -- 'dust' | 'crates_free' | 'bonus_crates' | 'mahogany_crates' | 'coupon'
  delta INTEGER NOT NULL,
  source TEXT NOT NULL,               -- 'crate_open' | 'salvage' | 'duel' | 'arcade' | 'peggle' | 'blitz' | 'exhibit' | 'hall' | 'coupon_redeem' | 'guest_merge' | 'daily_refresh'
  ref_id TEXT NOT NULL DEFAULT '',    -- 业务单号或幂等键
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ledger_user_time ON economy_ledger(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_source_time ON economy_ledger(source, created_at DESC);

CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id TEXT PRIMARY KEY,                -- 兑换单唯一 ID（order_id）
  user_id TEXT NOT NULL,
  oopbuy_uid TEXT NOT NULL DEFAULT '',
  sku TEXT NOT NULL,                  -- 'oopbuy_coupon_1' | 'oopbuy_coupon_5'
  pool_id INTEGER NOT NULL DEFAULT 0,
  code TEXT NOT NULL DEFAULT '',
  dust_cost INTEGER NOT NULL,
  status TEXT NOT NULL,               -- 'PENDING' | 'ISSUED' | 'ROLLED_BACK' | 'REFUNDED'
  period_key TEXT NOT NULL,           -- ISO 周键 YYYY-Wnn
  idempotency_key TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_redemptions_user_sku ON coupon_redemptions(user_id, sku, period_key);
CREATE INDEX IF NOT EXISTS idx_redemptions_user_idem ON coupon_redemptions(user_id, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_redemptions_status ON coupon_redemptions(status, created_at DESC);
