-- 0002：一次性 token 记录（防重放）。可重复执行。
CREATE TABLE IF NOT EXISTS phase0_resolved (
  nonce TEXT PRIMARY KEY,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
