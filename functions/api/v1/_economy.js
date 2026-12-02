// V3.1 全站统一经济内核：共享日活动金粉预算 + 永久奖励箱/日配额双账本 + 街机可信度校验 + 统一经济流水台账

// 跨模式共享每日活动金粉总预算（覆盖盲斗/好友房/杯赛/Boss/鉴宝/夜巡/小丑牌/街机/弹珠，防 1,330/日多模式叠刷通胀）
export const SHARED_ACTIVITY_DUST_CAP = 260;
export const BLITZ_DAILY_DUST_CAP = 200;
export const MAX_BONUS_CRATES = 60;

/**
 * 读取玩家永久奖励/购入普通箱库存（跨 UTC+8 00:00 绝不被每日上限截断！）
 */
export function getBonusCrates(user) {
  return Math.max(0, Number(user?.entitlements?.bonus_crates) || 0);
}

/**
 * 计算玩家当前可撬开的总普通木箱数 = 每日刷新配额 + 永久奖励/购入库存
 */
export function getTotalOrdinaryCrates(user) {
  return Math.max(0, Number(user?.crates_free) || 0) + getBonusCrates(user);
}

/**
 * 发放永久奖励/购买普通箱（签到、任务、拉新、金粉购箱、小游戏里程碑、分馆与策展统一走此入口）
 */
export function grantBonusCrates(user, count = 1) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (!n) return 0;
  if (!user.entitlements || typeof user.entitlements !== "object") user.entitlements = {};
  const cur = getBonusCrates(user);
  const next = Math.min(MAX_BONUS_CRATES, cur + n);
  user.entitlements.bonus_crates = next;
  return next - cur;
}

/**
 * 撬开 1 个普通木箱：优先消耗受每日上限约束的 crates_free，用完后再消耗永久 bonus_crates
 */
export function consumeOrdinaryCrate(user) {
  if ((Number(user?.crates_free) || 0) > 0) {
    user.crates_free -= 1;
    return { ok: true, fromBonus: false };
  }
  const bonus = getBonusCrates(user);
  if (bonus > 0) {
    user.entitlements.bonus_crates = bonus - 1;
    return { ok: true, fromBonus: true };
  }
  return { ok: false, fromBonus: false };
}

/**
 * 共享活动日金粉池结算器：
 * - 单模式仍保留自身节奏上限，同时所有日常玩法共享每日 260 金粉总预算
 * - 只玩自己喜欢的 1~2 种玩法即可拿满每日核心收益，多模式脚本叠刷则被统一封顶
 */
export function awardActivityDust(user, rawAmount, today = user.crates_date) {
  const req = Math.max(0, Math.floor(Number(rawAmount) || 0));
  if (!req) return { granted: 0, remaining: SHARED_ACTIVITY_DUST_CAP, capped: false };

  if (!user.ref_daily || typeof user.ref_daily !== "object" || user.ref_daily.day !== today) {
    user.ref_daily = {
      day: today,
      crate_rewards: 0,
      trades_used: 0,
      duel_dust_today: 0,
      activity_dust_today: 0,
      dust_exchanges: {},
    };
  }
  const used = Math.max(0, Number(user.ref_daily.activity_dust_today) || 0);
  const remain = Math.max(0, SHARED_ACTIVITY_DUST_CAP - used);
  const granted = Math.min(req, remain);
  if (granted > 0) {
    user.dust = Math.max(0, Number(user.dust) || 0) + granted;
    user.ref_daily.activity_dust_today = used + granted;
  }
  return {
    granted,
    used: used + granted,
    remaining: Math.max(0, SHARED_ACTIVITY_DUST_CAP - (used + granted)),
    capped: granted < req,
  };
}

/**
 * 校验街机 / 弹珠结算数据合理性（防直接 curl 伪造离谱高分或 0 秒瞬结刷粉屠榜）
 */
export function validateArcadeResultProof(game, { startedAt = 0, score = 0, metric = 0, won = false, telemetry = null, strictTiming = false }) {
  const sc = Math.max(0, Math.floor(Number(score) || 0));
  const mt = Math.max(0, Math.floor(Number(metric) || 0));
  const elapsedMs = startedAt > 0 ? Math.max(0, Date.now() - Number(startedAt)) : 0;

  if (game === "suika") {
    // 11 阶大西瓜单局合理分数边界（含双 11 阶核爆）
    const maxScore = mt >= 10 ? 350000 : mt >= 8 ? 60000 : mt >= 6 ? 20000 : 8000;
    if (mt > 10) return { ok: false, reason: "INVALID_TIER_METRIC" };
    if (sc > maxScore) return { ok: false, reason: "IMPLAUSIBLE_SCORE_FOR_TIER" };
    if (won && mt < 10) return { ok: false, reason: "WON_REQUIRES_T11" };
  } else if (game === "tower") {
    if (mt > 300) return { ok: false, reason: "INVALID_FLOOR_METRIC" };
    const maxScore = mt === 0 ? 0 : mt * 900 + 2500;
    if (sc > maxScore) return { ok: false, reason: "IMPLAUSIBLE_TOWER_SCORE" };
    if (won && mt < 22) return { ok: false, reason: "WON_REQUIRES_22F" };
  } else if (game === "survivors") {
    if (mt > 3600) return { ok: false, reason: "INVALID_DURATION_METRIC" };
    // 兼容 3 大主题展厅 + 无尽噩梦多 Boss 连破合法高分（仍严格拦截低时长伪造高分与 45 秒前伪造斩杀）
    const maxScore = mt * 480 + (won ? 45000 : 8000);
    if (sc > maxScore) return { ok: false, reason: "IMPLAUSIBLE_SURVIVORS_SCORE" };
    if (won && mt < 45) return { ok: false, reason: "BOSS_KILL_TOO_EARLY" };
  } else if (game === "breaker") {
    if (mt > 200) return { ok: false, reason: "INVALID_WAVE_METRIC" };
    const maxScore = mt === 0 ? 0 : mt * 6500 + 15000;
    if (sc > maxScore) return { ok: false, reason: "IMPLAUSIBLE_BREAKER_SCORE" };
    if (won && mt < 10) return { ok: false, reason: "WON_REQUIRES_WAVE_10" };
  } else if (game === "rush") {
    if (mt > 50) return { ok: false, reason: "INVALID_STAGE_METRIC" };
    const maxScore = mt === 0 ? 15000 : mt * 12000 + 25000;
    if (sc > maxScore) return { ok: false, reason: "IMPLAUSIBLE_RUSH_SCORE" };
    if (won && mt < 3) return { ok: false, reason: "WON_REQUIRES_STAGE_3" };
  } else if (game === "match") {
    if (mt > 50) return { ok: false, reason: "INVALID_STAGE_METRIC" };
    const maxScore = mt === 0 ? 12000 : mt * 18000 + 20000;
    if (sc > maxScore) return { ok: false, reason: "IMPLAUSIBLE_MATCH_SCORE" };
    if (won && mt < 3) return { ok: false, reason: "WON_REQUIRES_STAGE_3" };
  } else if (game === "peggle") {
    if (mt > 60) return { ok: false, reason: "INVALID_ORANGE_COUNT" };
    const maxScore = mt * 15000 + 350000;
    if (sc > maxScore) return { ok: false, reason: "IMPLAUSIBLE_PEGGLE_SCORE" };
  }

  // 若开启生产严格计时或上报了遥测数据，拦截 2 秒内伪造高分脚本
  if (strictTiming && sc >= 1000 && elapsedMs < 2500) {
    return { ok: false, reason: "RUN_TOO_FAST" };
  }
  if (telemetry && typeof telemetry === "object") {
    const reportedMs = Number(telemetry.elapsed_ms);
    if (Number.isFinite(reportedMs) && reportedMs >= 0 && reportedMs < 1500 && sc >= 1500) {
      return { ok: false, reason: "TELEMETRY_TOO_FAST" };
    }
  }

  return { ok: true, elapsedMs };
}

/**
 * 写入统一经济流水台账（容错设计：若旧库尚未建表则静默降级不阻断主流程）
 */
export async function recordLedger(env, { user, resource, delta, source, refId = "", meta = {} }) {
  if (!env?.DB || !user?.id || !delta) return;
  try {
    await env.DB.prepare(
      `INSERT INTO economy_ledger (user_id, oopbuy_uid, resource, delta, source, ref_id, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        user.id,
        user.oopbuy_uid || "",
        String(resource),
        Math.trunc(Number(delta) || 0),
        String(source),
        String(refId || "").slice(0, 80),
        JSON.stringify(meta || {}),
        Math.floor(Date.now() / 1000)
      )
      .run();
  } catch {
    // 忽略未迁移表异常，保证向后兼容
  }
}
