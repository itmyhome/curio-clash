-- 0004：第 6 局小结页的查看 / 分享记录（记在第 6 局那一行 phase0_logs 上）。
-- ALTER TABLE 不能重复执行：只跑一次，重复跑会报 duplicate column，可以忽略。
-- 没跑这个迁移时 feedback.js 会跳过这两种记录，游戏不受影响。
ALTER TABLE phase0_logs ADD COLUMN summary_viewed INTEGER DEFAULT 0;
ALTER TABLE phase0_logs ADD COLUMN summary_shared INTEGER DEFAULT 0;
