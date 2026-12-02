// GET / POST /api/v1/arcade —— V2.3 《奇珍游乐场》统一后端引擎
// 驱动三大 60fps 街机大作：🍉 大都会合成大西瓜 (suika) / ⚔️ 博物馆午夜割草 (survivors) / 📦 古董叠叠高 (tower)
// 提供：按物理尺寸梯度挑选的真实大都会高清文物素材、一次性防重放 run_token、最高分存档、每日金粉/免费木箱与每周红木箱发奖
import { buildClientProfile, jsonWithCookie, loadUserFromRequest, saveUserOptimistic } from "./_auth.js";
import {
  ALL_ARCADE_GAME_IDS,
  EARLY_UNLOCK_DUST_COST,
  awardArcadeXp,
  buildArcadePassState,
  checkArcadeGameAccess,
} from "./_arcade_pass.js";
import { siteWeek } from "./_calendar.js";
import { awardActivityDust, grantBonusCrates, recordLedger, validateArcadeResultProof } from "./_economy.js";
import {
  FLAG_ANIMAL,
  FLAG_FELINE,
  FLAG_GOLD,
  FLAG_MUSIC,
  FLAG_VESSEL,
  FLAG_WEAPON,
  getAllCards,
  getCard,
  hydrateCards,
  ownedIds,
  toRevealCardObj,
} from "./_catalog.js";

export const ARCADE_DAILY_DUST_CAP = 150;
export const ARCADE_MAX_PROP_BUYS_PER_RUN = 3;
const VALID_GAMES = new Set(["suika", "survivors", "tower", "breaker", "rush", "match"]);

// 各街机局内道具修复金粉补货价目表（服务端权威价格，严防前端篡改）
export const ARCADE_PROP_PRICES = {
  suika: {
    shake: 15,
    hammer: 20,
    vacuum: 25,
    swap: 25,
    rainbow: 30,
    magnet: 35,
  },
  tower: {
    slowmo: 20,
    auto_perfect: 25,
    stabilize: 30,
  },
  survivors: {
    flash_clear: 25,
    magnet_all: 20,
    pharaoh_shield: 30,
  },
  breaker: {
    clear_bottom: 25,
    freeze_turn: 20,
    double_volley: 30,
  },
  rush: {
    airstrike: 25,
    squad_boost: 20,
    overdrive: 30,
  },
  match: {
    undo: 15,
    extract: 25,
    shuffle: 20,
  },
};

function ensureArcadeState(user) {
  if (!user.entitlements.arcade || typeof user.entitlements.arcade !== "object") {
    user.entitlements.arcade = {
      day: "",
      daily_dust: 0,
      daily_crate_day: "",
      weekly_mah_week: "",
      best_suika: 0,
      best_suika_tier: 0,
      best_survivors: 0,
      survivors_boss_kills: 0,
      best_tower: 0,
      best_tower_score: 0,
      best_breaker: 0,
      best_breaker_wave: 0,
      best_rush: 0,
      best_rush_stage: 0,
      best_match: 0,
      best_match_stage: 0,
      active_run: null,
    };
  }
  return user.entitlements.arcade;
}

function buildArcadeStats(entitlements, today, week) {
  const a = entitlements?.arcade || {};
  return {
    daily_dust: a.day === today ? Math.max(0, Number(a.daily_dust) || 0) : 0,
    daily_dust_cap: ARCADE_DAILY_DUST_CAP,
    daily_crate_claimed: a.daily_crate_day === today,
    weekly_mah_claimed: a.weekly_mah_week === week,
    best_suika: Math.max(0, Number(a.best_suika) || 0),
    best_suika_tier: Math.max(0, Number(a.best_suika_tier) || 0),
    best_survivors: Math.max(0, Number(a.best_survivors) || 0),
    survivors_boss_kills: Math.max(0, Number(a.survivors_boss_kills) || 0),
    best_tower: Math.max(0, Number(a.best_tower) || 0),
    best_tower_score: Math.max(0, Number(a.best_tower_score) || 0),
    best_breaker: Math.max(0, Number(a.best_breaker) || 0),
    best_breaker_wave: Math.max(0, Number(a.best_breaker_wave) || 0),
    best_rush: Math.max(0, Number(a.best_rush) || 0),
    best_rush_stage: Math.max(0, Number(a.best_rush_stage) || 0),
    best_match: Math.max(0, Number(a.best_match) || 0),
    best_match_stage: Math.max(0, Number(a.best_match_stage) || 0),
  };
}

/**
 * 为三大街机挑选最具代表性的真实大都会高清文物（优先从玩家个人仓库中挑选，让藏品真正上场！）
 */
async function pickArcadeArtifacts(user, game, env, requestUrl) {
  const owned = ownedIds(user.bitmap).map((id) => getCard(id)).filter(Boolean);
  const all = getAllCards();
  const picked = [];
  const used = new Set();

  const pickOne = (filterFn) => {
    const ownedPool = owned.filter((c) => !used.has(c.iid) && filterFn(c));
    if (ownedPool.length) {
      const c = ownedPool[Math.floor(Math.random() * ownedPool.length)];
      used.add(c.iid);
      picked.push(c.iid);
      return;
    }
    const allPool = all.filter((c) => !used.has(c.iid) && filterFn(c));
    const arr = allPool.length ? allPool : all;
    for (let k = 0; k < 25; k++) {
      const c = arr[Math.floor(Math.random() * arr.length)];
      if (!used.has(c.iid)) {
        used.add(c.iid);
        picked.push(c.iid);
        return;
      }
    }
  };

  if (game === "suika") {
    // 11 阶从小到大的真实物理尺寸进化链（1cm 袖珍印章 → 200cm+ 镇馆巨兽 UR！）
    const bands = [
      (c) => c.max_dim_cm < 4,
      (c) => c.max_dim_cm >= 4 && c.max_dim_cm < 9,
      (c) => c.max_dim_cm >= 9 && c.max_dim_cm < 16,
      (c) => c.max_dim_cm >= 16 && c.max_dim_cm < 26,
      (c) => c.max_dim_cm >= 26 && c.max_dim_cm < 40,
      (c) => c.max_dim_cm >= 40 && c.max_dim_cm < 60,
      (c) => c.max_dim_cm >= 60 && c.max_dim_cm < 90,
      (c) => c.max_dim_cm >= 90 && c.max_dim_cm < 130,
      (c) => c.max_dim_cm >= 130 && c.max_dim_cm < 180,
      (c) => c.max_dim_cm >= 180 || c.tier === "SSR",
      (c) => c.tier === "UR" && c.iconic,
    ];
    for (const fn of bands) pickOne(fn);
  } else if (game === "survivors") {
    // 6 件武器代表文物（兵器/乐器/瓷器/金器/动物/镇馆UR）
    pickOne((c) => (c.flags & FLAG_WEAPON) !== 0);
    pickOne((c) => (c.flags & FLAG_MUSIC) !== 0);
    pickOne((c) => (c.flags & FLAG_VESSEL) !== 0);
    pickOne((c) => (c.flags & FLAG_GOLD) !== 0);
    pickOne((c) => (c.flags & (FLAG_ANIMAL | FLAG_FELINE)) !== 0);
    pickOne((c) => c.tier === "UR" || c.iconic);
  } else if (game === "breaker") {
    // 奇珍破壁：精选 16 件真实大都会藏品（优先玩家已拥有高阶藏品）作为文物砖块与 Boss 巨像皮肤
    const highOwned = [...owned].sort((a, b) => b.tier_idx - a.tier_idx);
    for (const c of highOwned.slice(0, 10)) {
      used.add(c.iid);
      picked.push(c.iid);
    }
    // 保证至少包含一件 UR/镇馆级文物用于 2×2 Boss 巨像砖
    pickOne((c) => c.tier === "UR" || c.iconic);
    while (picked.length < 16) {
      pickOne((c) => c.tier_idx >= 1);
    }
  } else if (game === "rush") {
    // 奇珍突围（向末日开炮）：精选 14 件真实藏品用于路障补给桶、武器掉落与各关关底巨像 Boss
    const highOwned = [...owned].sort((a, b) => b.tier_idx - a.tier_idx);
    for (const c of highOwned.slice(0, 8)) {
      used.add(c.iid);
      picked.push(c.iid);
    }
    pickOne((c) => (c.flags & FLAG_WEAPON) !== 0);
    pickOne((c) => c.tier === "UR" || c.iconic);
    while (picked.length < 14) {
      pickOne((c) => c.tier_idx >= 1);
    }
  } else if (game === "match") {
    // 奇珍大扫货（开心找不停三消）：精选 18 件视觉辨识度极高的真实馆藏（尽量覆盖不同部门与品类）
    const seenDept = new Set();
    const highOwned = [...owned].sort((a, b) => b.tier_idx - a.tier_idx);
    for (const c of highOwned) {
      if (picked.length >= 10) break;
      if (!seenDept.has(c.department) || picked.length < 6) {
        seenDept.add(c.department);
        used.add(c.iid);
        picked.push(c.iid);
      }
    }
    pickOne((c) => (c.flags & FLAG_WEAPON) !== 0);
    pickOne((c) => (c.flags & FLAG_VESSEL) !== 0);
    pickOne((c) => (c.flags & FLAG_GOLD) !== 0);
    pickOne((c) => (c.flags & (FLAG_ANIMAL | FLAG_FELINE)) !== 0);
    pickOne((c) => (c.flags & FLAG_MUSIC) !== 0);
    while (picked.length < 18) {
      pickOne((c) => c.tier_idx >= 1);
    }
  } else {
    // 叠叠高：精选 24 件色彩丰富的真实馆藏作为高塔每一层的展柜图
    const highOwned = [...owned].sort((a, b) => b.tier_idx - a.tier_idx);
    for (const c of highOwned.slice(0, 14)) {
      used.add(c.iid);
      picked.push(c.iid);
    }
    while (picked.length < 24) {
      pickOne((c) => c.tier_idx >= 1);
    }
  }

  const hydrated = await hydrateCards(picked, env, requestUrl);
  return picked.map((id) => {
    const c = hydrated.get(id);
    if (!c) return null;
    const pub = toRevealCardObj(c, user.slabs[String(id)], user.provenance[String(id)]);
    return {
      iid: pub.iid,
      short_title: pub.short_title,
      year_display: pub.year_display,
      department: pub.department,
      max_dim_cm: pub.max_dim_cm,
      tier: pub.tier,
      iconic: pub.iconic,
      img_url: pub.img_url,
    };
  }).filter(Boolean);
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const url = new URL(request.url);
  const game = VALID_GAMES.has(url.searchParams.get("game")) ? url.searchParams.get("game") : "suika";
  const artifacts = await pickArcadeArtifacts(user, game, env, request.url);
  const profile = await buildClientProfile(env, user);

  return jsonWithCookie({
    ok: true,
    game,
    artifacts,
    stats: buildArcadeStats(user.entitlements, user.crates_date, siteWeek(user.crates_date)),
    profile,
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");
  const game = String(body.game || "");

  const arc = ensureArcadeState(user);
  const today = user.crates_date;
  const week = siteWeek(today);
  if (arc.day !== today) {
    arc.day = today;
    arc.daily_dust = 0;
  }

  // 双轨快通道：消耗 120 修复金粉永久提前解锁任意未解锁游乐场游戏（含物理弹珠台）
  if (action === "unlock_game") {
    if (!ALL_ARCADE_GAME_IDS.has(game)) {
      return jsonWithCookie({ error: "Unknown arcade game", code: "INVALID_GAME" }, 400);
    }
    const passBefore = buildArcadePassState(user.entitlements);
    const target = passBefore.games.find((g) => g.id === game);
    if (target?.unlocked) {
      return jsonWithCookie({ error: "Game already unlocked", code: "ALREADY_UNLOCKED", arcade_pass: passBefore }, 409);
    }
    if ((Number(user.dust) || 0) < EARLY_UNLOCK_DUST_COST) {
      return jsonWithCookie(
        {
          error: "Insufficient Curator Dust",
          code: "INSUFFICIENT_DUST",
          needed: EARLY_UNLOCK_DUST_COST,
          dust: Number(user.dust) || 0,
        },
        400
      );
    }
    user.dust -= EARLY_UNLOCK_DUST_COST;
    if (!Array.isArray(arc.early_unlocks)) arc.early_unlocks = [];
    if (!arc.early_unlocks.includes(game)) arc.early_unlocks.push(game);
    try {
      await saveUserOptimistic(env, user);
    } catch (err) {
      const isConflict = String(err?.message || "") === "OPTIMISTIC_LOCK_CONFLICT";
      return jsonWithCookie({ error: isConflict ? "Concurrent unlock, retry" : "Save failed" }, isConflict ? 409 : 500);
    }
    await recordLedger(env, { user, resource: "dust", delta: -EARLY_UNLOCK_DUST_COST, source: "arcade_early_unlock", refId: game });
    const profile = await buildClientProfile(env, user);
    return jsonWithCookie({
      ok: true,
      action,
      game,
      cost: EARLY_UNLOCK_DUST_COST,
      dust: user.dust,
      arcade_pass: profile.arcade_pass,
      profile,
    });
  }

  if (!VALID_GAMES.has(game)) {
    return jsonWithCookie({ error: "Unknown arcade game", code: "INVALID_GAME" }, 400);
  }

  if (action === "start") {
    const access = checkArcadeGameAccess(user, game, { challengeTrial: Boolean(body.challenge_trial) });
    if (!access.allowed) {
      return jsonWithCookie(
        {
          error: `Game locked — requires Lv.${access.req_lv} (${access.req_xp} XP) or ${access.early_unlock_cost} Dust`,
          code: "GAME_LOCKED",
          game,
          req_lv: access.req_lv,
          req_xp: access.req_xp,
          xp: access.xp,
          xp_needed: access.xp_needed,
          early_unlock_cost: access.early_unlock_cost,
          trial_available: access.trial_available,
          arcade_pass: access.pass,
        },
        403
      );
    }
    const token = `arc_${game}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
    // 按游戏独立存储活跃令牌，支持玩家在多款游乐场游戏间自由切换断点续玩而不互相覆盖！
    if (!arc.active_runs || typeof arc.active_runs !== "object") arc.active_runs = {};
    arc.active_runs[game] = {
      token,
      game,
      started_at: Date.now(),
      settled: false,
      prop_buys: 0,
      used_trial: access.usedTrial,
    };
    try {
      await saveUserOptimistic(env, user);
    } catch (err) {
      const isConflict = String(err?.message || "") === "OPTIMISTIC_LOCK_CONFLICT";
      return jsonWithCookie({ error: isConflict ? "Concurrent start" : "Save failed" }, isConflict ? 409 : 500);
    }
    const artifacts = await pickArcadeArtifacts(user, game, env, request.url);
    return jsonWithCookie({
      ok: true,
      action,
      game,
      run_token: token,
      used_trial: access.usedTrial,
      artifacts,
      prop_prices: ARCADE_PROP_PRICES[game] || {},
      prop_buy_cap: ARCADE_MAX_PROP_BUYS_PER_RUN,
      stats: buildArcadeStats(user.entitlements, today, week),
      arcade_pass: buildArcadePassState(user.entitlements),
    });
  }

  // 局内消耗修复金粉紧急补货道具（单局限补 3 次防刷榜 + 乐观锁原子扣款）
  if (action === "buy_prop") {
    const token = String(body.run_token || "");
    const propId = String(body.prop_id || "").trim().toLowerCase();
    const priceTable = ARCADE_PROP_PRICES[game] || {};
    const cost = Number(priceTable[propId] || 0);
    if (!cost) {
      return jsonWithCookie({ error: "Unknown arcade prop", code: "INVALID_PROP" }, 400);
    }
    const active = (arc.active_runs && arc.active_runs[game]) || (arc.active_run && arc.active_run.game === game ? arc.active_run : null);
    if (!active || active.token !== token || active.game !== game || active.settled) {
      return jsonWithCookie({ error: "Invalid or expired run token", code: "INVALID_RUN_TOKEN" }, 409);
    }
    const bought = Number(active.prop_buys) || 0;
    if (bought >= ARCADE_MAX_PROP_BUYS_PER_RUN) {
      return jsonWithCookie({ error: "Per-run prop refill limit reached", code: "PROP_BUY_LIMIT" }, 409);
    }
    if ((Number(user.dust) || 0) < cost) {
      return jsonWithCookie({ error: "Insufficient Curator Dust", code: "INSUFFICIENT_DUST", needed: cost, dust: Number(user.dust) || 0 }, 400);
    }

    user.dust -= cost;
    active.prop_buys = bought + 1;
    try {
      await saveUserOptimistic(env, user);
    } catch (err) {
      const isConflict = String(err?.message || "") === "OPTIMISTIC_LOCK_CONFLICT";
      return jsonWithCookie({ error: isConflict ? "Concurrent refill, retry" : "Save failed" }, isConflict ? 409 : 500);
    }
    await recordLedger(env, { user, resource: "dust", delta: -cost, source: "arcade_prop_buy", refId: `${game}:${propId}` });
    const profile = await buildClientProfile(env, user);
    return jsonWithCookie({
      ok: true,
      action,
      game,
      prop_id: propId,
      cost,
      buys_used: active.prop_buys,
      buys_left: Math.max(0, ARCADE_MAX_PROP_BUYS_PER_RUN - active.prop_buys),
      dust: user.dust,
      profile,
    });
  }

  if (action === "finish") {
    const token = String(body.run_token || "");
    const active = (arc.active_runs && arc.active_runs[game]) || (arc.active_run && arc.active_run.game === game ? arc.active_run : null);
    if (!active || active.token !== token || active.game !== game || active.settled) {
      return jsonWithCookie({ error: "Invalid or already settled run token", code: "INVALID_RUN_TOKEN" }, 409);
    }
    const score = Math.max(0, Math.min(2000000, Math.floor(Number(body.score) || 0)));
    const metric = Math.max(0, Math.min(50000, Math.floor(Number(body.metric) || 0)));
    const won = Boolean(body.won);

    // V3.1 街机反作弊校验：拦截阶数/层数/时长与分数严重背离或 0 秒瞬结伪造报文
    const proof = validateArcadeResultProof(game, {
      startedAt: active.started_at,
      score,
      metric,
      won,
      telemetry: body.telemetry || null,
      strictTiming: String(env.STRICT_ARCADE_TIMING || "") === "1",
    });
    if (!proof.ok) {
      return jsonWithCookie(
        { error: `Invalid arcade score proof (${proof.reason})`, code: "INVALID_GAME_PROOF", reason: proof.reason },
        422
      );
    }

    active.settled = true;
    if (arc.active_runs && arc.active_runs[game]) delete arc.active_runs[game];
    if (arc.active_run && arc.active_run.game === game) arc.active_run = null;

    let dustBase = 0;
    let dailyChallengeHit = false;
    let weeklyMasteryHit = false;
    let isNewBest = false;

    if (game === "suika") {
      // metric = 最高合成阶数 (0..10)
      if (score > (Number(arc.best_suika) || 0)) {
        arc.best_suika = score;
        isNewBest = score > 0;
      }
      if (metric > (Number(arc.best_suika_tier) || 0)) arc.best_suika_tier = metric;
      dustBase = Math.min(45, Math.floor(score / 120));
      dailyChallengeHit = score >= 1500;
      weeklyMasteryHit = metric >= 8 || score >= 4500; // 合成第 9 阶以上或 4500+ 分
    } else if (game === "survivors") {
      // metric = 存活秒数, won = 击败法老王 Boss
      if (score > (Number(arc.best_survivors) || 0)) {
        arc.best_survivors = score;
        isNewBest = score > 0;
      }
      if (won) arc.survivors_boss_kills = (Number(arc.survivors_boss_kills) || 0) + 1;
      dustBase = Math.min(50, Math.floor(metric / 4) + (won ? 25 : 0));
      dailyChallengeHit = metric >= 60 || won;
      weeklyMasteryHit = won;
    } else if (game === "tower") {
      // metric = 叠高楼层数
      if (metric > (Number(arc.best_tower) || 0)) {
        arc.best_tower = metric;
        isNewBest = metric > 0;
      }
      if (score > (Number(arc.best_tower_score) || 0)) arc.best_tower_score = score;
      dustBase = Math.min(45, metric * 2);
      dailyChallengeHit = metric >= 12;
      weeklyMasteryHit = metric >= 22;
    } else if (game === "breaker") {
      // metric = 最高波次（每 5 波出现 2×2 镇馆巨像 Boss，第 10 波通关周大师奖）
      if (score > (Number(arc.best_breaker) || 0)) {
        arc.best_breaker = score;
        isNewBest = score > 0;
      }
      if (metric > (Number(arc.best_breaker_wave) || 0)) arc.best_breaker_wave = metric;
      dustBase = Math.min(50, metric * 3 + (won ? 15 : 0));
      dailyChallengeHit = metric >= 6 || score >= 3000;
      weeklyMasteryHit = metric >= 10;
    } else if (game === "rush") {
      // metric = 通关关数（击破第 1 关 Boss 达每日木箱，击破第 3 关 Boss 达每周大师红木箱）
      if (score > (Number(arc.best_rush) || 0)) {
        arc.best_rush = score;
        isNewBest = score > 0;
      }
      if (metric > (Number(arc.best_rush_stage) || 0)) arc.best_rush_stage = metric;
      dustBase = Math.min(50, metric * 10 + Math.floor(score / 600) + (won ? 15 : 0));
      dailyChallengeHit = metric >= 1 || score >= 3500;
      weeklyMasteryHit = metric >= 3;
    } else if (game === "match") {
      // metric = 扫清展柜关数（清空第 1 关或 2,500 分达每日木箱，清空第 3 关达每周大师红木箱）
      if (score > (Number(arc.best_match) || 0)) {
        arc.best_match = score;
        isNewBest = score > 0;
      }
      if (metric > (Number(arc.best_match_stage) || 0)) arc.best_match_stage = metric;
      dustBase = Math.min(50, metric * 10 + Math.floor(score / 500) + (won ? 15 : 0));
      dailyChallengeHit = metric >= 1 || score >= 2500;
      weeklyMasteryHit = metric >= 3;
    }

    // 结算游乐场通行证经验值（带最低有效游玩门槛，防 0 分秒退刷经验）
    const xpAward = awardArcadeXp(user, game, { score, metric, won, isNewBest });

    const dustRemain = Math.max(0, ARCADE_DAILY_DUST_CAP - (Number(arc.daily_dust) || 0));
    const modeAllowed = Math.min(dustRemain, Math.max(0, dustBase));
    const dustRes = awardActivityDust(user, modeAllowed, today);
    const dustAward = dustRes.granted;
    let crateAward = 0;
    let mahoganyAward = 0;

    if (dustAward > 0) {
      arc.daily_dust = (Number(arc.daily_dust) || 0) + dustAward;
    }
    if (dailyChallengeHit && arc.daily_crate_day !== today) {
      arc.daily_crate_day = today;
      crateAward = grantBonusCrates(user, 1);
    }
    if (weeklyMasteryHit && arc.weekly_mah_week !== week) {
      arc.weekly_mah_week = week;
      user.entitlements.mahogany_crates = (Number(user.entitlements.mahogany_crates) || 0) + 1;
      mahoganyAward = 1;
    }

    try {
      await saveUserOptimistic(env, user);
    } catch (err) {
      const isConflict = String(err?.message || "") === "OPTIMISTIC_LOCK_CONFLICT";
      return jsonWithCookie({ error: isConflict ? "Concurrent settle" : "Save failed" }, isConflict ? 409 : 500);
    }
    if (dustAward > 0) await recordLedger(env, { user, resource: "dust", delta: dustAward, source: `arcade_${game}`, refId: token });
    if (crateAward > 0) await recordLedger(env, { user, resource: "bonus_crates", delta: crateAward, source: `arcade_${game}_daily`, refId: today });
    if (mahoganyAward > 0) await recordLedger(env, { user, resource: "mahogany_crates", delta: mahoganyAward, source: `arcade_${game}_weekly`, refId: week });

    const profile = await buildClientProfile(env, user);
    return jsonWithCookie({
      ok: true,
      action,
      game,
      score,
      metric,
      won,
      rewards: {
        dust: dustAward,
        free_crates: crateAward,
        mahogany_crates: mahoganyAward,
        xp: xpAward.xp_gained,
      },
      xp_award: xpAward,
      arcade_pass: profile.arcade_pass,
      stats: buildArcadeStats(user.entitlements, today, week),
      profile,
    });
  }

  return jsonWithCookie({ error: `Unsupported arcade action: ${action}` }, 400);
}
