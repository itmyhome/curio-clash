-- 玩法 4：6 位房间码 · DC 好友双人心理约战房（支持 24 小时同步/异步双向 Bo3 心理博弈）
CREATE TABLE IF NOT EXISTS duel_rooms (
  code TEXT PRIMARY KEY,
  host_id TEXT NOT NULL,
  host_name TEXT NOT NULL,
  guest_id TEXT DEFAULT '',
  guest_name TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'WAITING', -- WAITING | PLANNING | RESOLVED
  mod_ids_json TEXT NOT NULL DEFAULT '[]',
  host_hand_json TEXT NOT NULL DEFAULT '[]',
  guest_hand_json TEXT NOT NULL DEFAULT '[]',
  host_submit_json TEXT DEFAULT '',
  guest_submit_json TEXT DEFAULT '',
  result_json TEXT DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_duel_rooms_created ON duel_rooms(created_at DESC);
