-- V1.0 Phase 1 种子验证 5 大核心漏斗埋点与客户端异常轻量记录表（按 UTC+8 site_day 归日）
CREATE TABLE IF NOT EXISTS funnel_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT DEFAULT '',
  anon_id TEXT NOT NULL DEFAULT '',
  site_day TEXT NOT NULL,
  event_name TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT '',
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_funnel_day_event ON funnel_events(site_day, event_name);
CREATE INDEX IF NOT EXISTS idx_funnel_actor_day ON funnel_events(anon_id, site_day, event_name);

CREATE TABLE IF NOT EXISTS client_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT DEFAULT '',
  anon_id TEXT NOT NULL DEFAULT '',
  site_day TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'error',
  mode TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  stack TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_client_errors_day ON client_errors(site_day DESC);
