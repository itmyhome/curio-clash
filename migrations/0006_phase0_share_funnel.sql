-- 0006：战报双版式与毒舌处刑红章卡点转化埋点（可安全忽略 duplicate column）
ALTER TABLE phase0_logs ADD COLUMN stamp_previewed INTEGER DEFAULT 0;
ALTER TABLE phase0_logs ADD COLUMN receipt_viewed INTEGER DEFAULT 0;
