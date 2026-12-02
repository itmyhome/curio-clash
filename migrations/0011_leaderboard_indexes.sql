-- 0011：全服排行榜高性能索引（盲斗战神榜 / 万珍图鉴榜 / 连胜榜 / 拉新榜毫秒级排序）

CREATE INDEX IF NOT EXISTS idx_users_lb_wins ON users(total_wins DESC, win_streak DESC, total_duels DESC);
CREATE INDEX IF NOT EXISTS idx_users_lb_owned ON users(owned_count DESC, total_wins DESC);
CREATE INDEX IF NOT EXISTS idx_users_lb_streak ON users(win_streak DESC, total_wins DESC);
CREATE INDEX IF NOT EXISTS idx_users_lb_refs ON users(ref_count DESC, total_wins DESC);
