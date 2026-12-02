-- 0008：Oopbuy 账号关联登录 + 统一可扩展任务中心 + 双条件拉新漏斗（新注册 Oopbuy + 完赛 1 局）

-- 1. 扩展 users 表支持 Oopbuy 账号云端绑定（游客可免登录试玩，随时无损转正/跨端合并）
ALTER TABLE users ADD COLUMN oopbuy_uid TEXT;
ALTER TABLE users ADD COLUMN oopbuy_name TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN oopbuy_email TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN oopbuy_is_new INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN oopbuy_bound_at INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_oopbuy_uid ON users(oopbuy_uid) WHERE oopbuy_uid IS NOT NULL;

-- 2. 按 oopbuy_uid 维度记录首次绑定大礼，防止清 Cookie 反复绑定同一 Oopbuy 账号刷奖励
CREATE TABLE IF NOT EXISTS oopbuy_bind_rewards (
  oopbuy_uid TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  claimed_at INTEGER NOT NULL
);

-- 3. 统一可扩展任务中心表（period_key = 'ONCE' | 'YYYY-MM-DD'，联合主键天然幂等与每日自动重置）
CREATE TABLE IF NOT EXISTS user_missions (
  user_id TEXT NOT NULL,
  mission_id TEXT NOT NULL,
  period_key TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  target INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS', -- IN_PROGRESS | CLAIMABLE | CLAIMED
  updated_at INTEGER NOT NULL,
  claimed_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, mission_id, period_key)
);
CREATE INDEX IF NOT EXISTS idx_user_missions_user ON user_missions(user_id, period_key);

-- 4. Oopbuy 主站 Webhook 事件幂等防重放表（首单支付回调 / 商城浏览回调等）
CREATE TABLE IF NOT EXISTS oopbuy_webhook_events (
  event_id TEXT PRIMARY KEY,
  oopbuy_uid TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- 5. 双条件拉新漏斗追踪表（邀请人可实时查看好友：已进场试玩 / 已完赛 / 已注册 Oopbuy / 已达标发奖）
CREATE TABLE IF NOT EXISTS referral_funnel (
  invitee_id TEXT PRIMARY KEY,
  inviter_id TEXT NOT NULL,
  invitee_tag TEXT NOT NULL DEFAULT '',
  invitee_ip_hash TEXT NOT NULL DEFAULT '',
  duel_done INTEGER NOT NULL DEFAULT 0,
  oopbuy_new_registered INTEGER NOT NULL DEFAULT 0,
  qualified INTEGER NOT NULL DEFAULT 0,
  rewarded_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ref_funnel_inviter ON referral_funnel(inviter_id, created_at DESC);
