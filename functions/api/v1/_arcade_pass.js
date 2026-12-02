// 🕹️ 《奇珍游乐场》通行证经验值（XP）与渐进式解锁权威引擎
// 规则：
// 1. 初始免费体验 2 款入门神作：🍉 合成大西瓜 (suika) + 🧺 奇珍大扫货 (match)
// 2. 其余 5 款按累计经验值阶梯免费解锁：Lv.2(60) 奇珍突围 -> Lv.3(150) 奇珍破壁 -> Lv.4(280) 叠叠高 -> Lv.5(440) 午夜割草 -> Lv.6(640) 物理弹珠台
// 3. 兼容双轨快通道：允许消耗 120 修复金粉永久提前解锁任意未解锁游戏；好友踢馆短链首次进入未解锁游戏自动赠送 1 局免锁试玩
// 4. 老存档自动无损兼容：已有历史最高分纪录的游戏自动视为已解锁

export const EARLY_UNLOCK_DUST_COST = 120;
export const MAX_XP_PER_RUN = 120;

export const ARCADE_UNLOCK_LADDER = [
  { id: "suika", lv: 1, req_xp: 0, free: true, icon: "🍉", zh: "合成大西瓜", en: "Curio Suika" },
  { id: "match", lv: 1, req_xp: 0, free: true, icon: "🧺", zh: "奇珍大扫货", en: "Curio Match" },
  { id: "rush", lv: 2, req_xp: 60, free: false, icon: "🔫", zh: "奇珍突围", en: "Curio Rush" },
  { id: "breaker", lv: 3, req_xp: 150, free: false, icon: "🧱", zh: "奇珍破壁", en: "Curio Breaker" },
  { id: "tower", lv: 4, req_xp: 280, free: false, icon: "📦", zh: "古董叠叠高", en: "Curio Tower" },
  { id: "survivors", lv: 5, req_xp: 440, free: false, icon: "⚔️", zh: "午夜割草", en: "Museum Survivors" },
  { id: "peggle", lv: 6, req_xp: 640, free: false, icon: "🎱", zh: "物理弹珠台", en: "Curio Peggle" },
];

export const ALL_ARCADE_GAME_IDS = new Set(ARCADE_UNLOCK_LADDER.map((g) => g.id));

const LADDER_BY_ID = new Map(ARCADE_UNLOCK_LADDER.map((g) => [g.id, g]));

const LEVEL_THRESHOLDS = [
  { lv: 1, req_xp: 0 },
  { lv: 2, req_xp: 60 },
  { lv: 3, req_xp: 150 },
  { lv: 4, req_xp: 280 },
  { lv: 5, req_xp: 440 },
  { lv: 6, req_xp: 640 },
];

/**
 * 检查老存档是否已有该游戏的历史成绩（确保老玩家无缝保留已玩过的游戏权限）
 */
function hasLegacyRecord(entitlements, gameId) {
  const a = entitlements?.arcade || {};
  const pg = entitlements?.peggle || {};
  if (gameId === "suika" || gameId === "match") return true;
  // 若该游戏曾使用过「好友踢馆免锁试玩」，说明是新制度下的试玩记录，不视作老存档永久免锁
  if (a.trial_used && a.trial_used[gameId]) return false;
  if (gameId === "rush") return (Number(a.best_rush) || 0) > 0 || (Number(a.best_rush_stage) || 0) > 0;
  if (gameId === "breaker") return (Number(a.best_breaker) || 0) > 0 || (Number(a.best_breaker_wave) || 0) > 0;
  if (gameId === "tower") return (Number(a.best_tower) || 0) > 0 || (Number(a.best_tower_score) || 0) > 0;
  if (gameId === "survivors") return (Number(a.best_survivors) || 0) > 0 || (Number(a.survivors_boss_kills) || 0) > 0;
  if (gameId === "peggle") return (Number(pg.best_score) || 0) > 0 || (Number(pg.total_clears) || 0) > 0;
  return false;
}

/**
 * 构建完整的游乐场通行证状态对象（透出给前端 profile.arcade_pass 及接口响应）
 */
export function buildArcadePassState(entitlements) {
  const a = entitlements?.arcade || {};
  const xp = Math.max(0, Math.floor(Number(a.xp) || 0));
  const earlySet = new Set(Array.isArray(a.early_unlocks) ? a.early_unlocks : []);
  const trialUsed = a.trial_used && typeof a.trial_used === "object" ? a.trial_used : {};

  let level = 1;
  for (const row of LEVEL_THRESHOLDS) {
    if (xp >= row.req_xp) level = row.lv;
  }

  const games = ARCADE_UNLOCK_LADDER.map((item) => {
    const unlockedByXp = item.free || xp >= item.req_xp;
    const unlockedByDust = earlySet.has(item.id);
    const unlockedByLegacy = !item.free && hasLegacyRecord(entitlements, item.id);
    const unlocked = unlockedByXp || unlockedByDust || unlockedByLegacy;
    return {
      id: item.id,
      lv: item.lv,
      req_xp: item.req_xp,
      icon: item.icon,
      zh: item.zh,
      en: item.en,
      unlocked,
      unlock_source: item.free ? "free" : unlockedByXp ? "xp" : unlockedByDust ? "dust" : unlockedByLegacy ? "legacy" : "locked",
      xp_needed: Math.max(0, item.req_xp - xp),
      early_unlock_cost: EARLY_UNLOCK_DUST_COST,
      trial_available: !unlocked && !trialUsed[item.id],
    };
  });

  const nextUnlock = games.find((g) => !g.unlocked) || null;
  const curThreshold = LEVEL_THRESHOLDS.find((r) => r.lv === level)?.req_xp || 0;
  const nextThreshold = nextUnlock ? nextUnlock.req_xp : LEVEL_THRESHOLDS[LEVEL_THRESHOLDS.length - 1].req_xp;
  const progressPct = nextUnlock
    ? Math.max(0, Math.min(100, Math.round(((xp - curThreshold) / Math.max(1, nextThreshold - curThreshold)) * 100)))
    : 100;

  return {
    xp,
    level,
    max_level: LEVEL_THRESHOLDS[LEVEL_THRESHOLDS.length - 1].lv,
    early_unlock_cost: EARLY_UNLOCK_DUST_COST,
    unlocked_count: games.filter((g) => g.unlocked).length,
    total_count: games.length,
    all_unlocked: !nextUnlock,
    next_unlock: nextUnlock
      ? {
          id: nextUnlock.id,
          lv: nextUnlock.lv,
          req_xp: nextUnlock.req_xp,
          xp_needed: nextUnlock.xp_needed,
          icon: nextUnlock.icon,
          zh: nextUnlock.zh,
          en: nextUnlock.en,
        }
      : null,
    progress_pct: progressPct,
    unlocked_games: games.filter((g) => g.unlocked).map((g) => g.id),
    games,
  };
}

/**
 * 校验玩家是否有权限启动指定街机游戏（支持好友踢馆短链首次免锁试玩 1 局）
 */
export function checkArcadeGameAccess(user, gameId, { challengeTrial = false } = {}) {
  const def = LADDER_BY_ID.get(gameId);
  if (!def) return { allowed: false, code: "INVALID_GAME" };

  const pass = buildArcadePassState(user.entitlements);
  const entry = pass.games.find((g) => g.id === gameId);
  if (entry?.unlocked) {
    return { allowed: true, usedTrial: false, pass };
  }

  // 好友踢馆短链首次体验特权：每款未解锁游戏可免费免锁试玩 1 局，打完照常攒 XP！
  if (challengeTrial && entry?.trial_available) {
    if (!user.entitlements.arcade || typeof user.entitlements.arcade !== "object") {
      user.entitlements.arcade = {};
    }
    if (!user.entitlements.arcade.trial_used || typeof user.entitlements.arcade.trial_used !== "object") {
      user.entitlements.arcade.trial_used = {};
    }
    user.entitlements.arcade.trial_used[gameId] = Date.now();
    return { allowed: true, usedTrial: true, pass: buildArcadePassState(user.entitlements) };
  }

  return {
    allowed: false,
    code: "GAME_LOCKED",
    game: gameId,
    req_lv: def.lv,
    req_xp: def.req_xp,
    xp: pass.xp,
    xp_needed: Math.max(0, def.req_xp - pass.xp),
    early_unlock_cost: EARLY_UNLOCK_DUST_COST,
    trial_available: Boolean(entry?.trial_available),
    pass,
  };
}

/**
 * 校验该局是否达到最低有效游玩门槛（严防 0 分 1 秒秒退刷经验）
 */
export function isValidXpRun(game, { score = 0, metric = 0, won = false } = {}) {
  const sc = Math.max(0, Number(score) || 0);
  const mt = Math.max(0, Number(metric) || 0);
  if (won) return true;
  if (game === "suika") return sc >= 150 || mt >= 2;
  if (game === "match") return sc >= 150 || mt >= 1;
  if (game === "rush") return sc >= 200 || mt >= 1;
  if (game === "breaker") return sc >= 200 || mt >= 2;
  if (game === "tower") return mt >= 3 || sc >= 250;
  if (game === "survivors") return mt >= 15 || sc >= 300;
  if (game === "peggle") return sc >= 500 || mt >= 3;
  return false;
}

/**
 * 结算并发放游乐场通行证经验值，返回本局增量经验、升级信息与刚刚解锁的新游戏列表
 */
export function awardArcadeXp(user, game, { score = 0, metric = 0, won = false, isNewBest = false } = {}) {
  if (!user.entitlements.arcade || typeof user.entitlements.arcade !== "object") {
    user.entitlements.arcade = {};
  }
  const beforePass = buildArcadePassState(user.entitlements);
  const beforeUnlocked = new Set(beforePass.unlocked_games);

  const valid = isValidXpRun(game, { score, metric, won });
  if (!valid) {
    return {
      xp_gained: 0,
      valid_run: false,
      prev_level: beforePass.level,
      new_level: beforePass.level,
      leveled_up: false,
      newly_unlocked: [],
      pass: beforePass,
    };
  }

  const sc = Math.max(0, Number(score) || 0);
  const mt = Math.max(0, Number(metric) || 0);
  const baseXp = 30;
  let perfXp = 0;

  if (game === "suika") perfXp = Math.min(50, Math.floor(sc / 80));
  else if (game === "match") perfXp = Math.min(50, mt * 15 + Math.floor(sc / 120));
  else if (game === "rush") perfXp = Math.min(50, mt * 15 + Math.floor(sc / 150));
  else if (game === "breaker") perfXp = Math.min(50, mt * 5 + Math.floor(sc / 180));
  else if (game === "tower") perfXp = Math.min(50, mt * 3);
  else if (game === "survivors") perfXp = Math.min(50, Math.floor(mt / 2));
  else if (game === "peggle") perfXp = Math.min(50, Math.floor(sc / 1000) + mt * 2);

  const bonusXp = (won ? 35 : 0) + (isNewBest ? 15 : 0);
  const xpGained = Math.min(MAX_XP_PER_RUN, baseXp + perfXp + bonusXp);

  user.entitlements.arcade.xp = Math.max(0, Math.floor(Number(user.entitlements.arcade.xp) || 0)) + xpGained;

  const afterPass = buildArcadePassState(user.entitlements);
  const newlyUnlocked = afterPass.games.filter((g) => g.unlocked && !beforeUnlocked.has(g.id));

  return {
    xp_gained: xpGained,
    valid_run: true,
    prev_level: beforePass.level,
    new_level: afterPass.level,
    leveled_up: afterPass.level > beforePass.level,
    newly_unlocked: newlyUnlocked.map((g) => ({ id: g.id, icon: g.icon, zh: g.zh, en: g.en, lv: g.lv })),
    pass: afterPass,
  };
}
