// 🔍 午夜鉴宝狂飙（Midnight Appraisal Blitz）共享配置与状态快照构造函数

export const BLITZ_DAILY_RUNS = 3;
export const BLITZ_QUESTION_SEC = 10;       // 前端每题 10 秒高压直觉倒计时（防搜索/查图鉴作弊）
export const BLITZ_SERVER_GRACE_MS = 2500;  // 服务端额外 2.5 秒网络传输宽限，超 12.5 秒强判超时翻车

/**
 * 见好就收阶梯奖池（累计金粉）：V1.5.1 经济调优版（压平前中段无脑刷粉斜率，保留 10 连胜大奖刺激感）
 */
export const BLITZ_DUST_LADDER = [10, 20, 32, 48, 68, 95, 135, 185, 250, 350];

export function blitzDustForStreak(streak) {
  const s = Math.max(0, Math.floor(Number(streak) || 0));
  if (s <= 0) return 0;
  if (s <= BLITZ_DUST_LADDER.length) return BLITZ_DUST_LADDER[s - 1];
  return BLITZ_DUST_LADDER[BLITZ_DUST_LADDER.length - 1] + (s - BLITZ_DUST_LADDER.length) * 110;
}

/**
 * 构造下发给前端的午夜鉴宝狂飙状态快照
 */
export function buildBlitzProfile(entitlements, today) {
  const raw = (entitlements && typeof entitlements.blitz === "object" && entitlements.blitz) || {};
  const sameDay = String(raw.day || "") === today;
  const runsUsed = sameDay ? Math.max(0, Number(raw.runs_used) || 0) : 0;
  const crate5Claimed = sameDay ? Boolean(raw.crate5_claimed) : false;
  const mah10Claimed = sameDay ? Boolean(raw.mah10_claimed) : false;

  return {
    today,
    runs_used_today: runsUsed,
    runs_limit_daily: BLITZ_DAILY_RUNS,
    runs_left_today: Math.max(0, BLITZ_DAILY_RUNS - runsUsed),
    ranked_runs_left_today: Math.max(0, BLITZ_DAILY_RUNS - runsUsed),
    unlimited_play: true,
    best_streak: Math.max(0, Number(raw.best_streak) || 0),
    free_best_streak: Math.max(0, Number(raw.free_best_streak) || 0),
    total_correct: Math.max(0, Number(raw.total_correct) || 0),
    total_dust_won: Math.max(0, Number(raw.total_dust_won) || 0),
    crate5_claimed_today: crate5Claimed,
    mah10_claimed_today: mah10Claimed,
    ladder: BLITZ_DUST_LADDER,
  };
}
