// GET / POST /api/v1/peggle —— V2.1 《大都会弹珠台（Curio Peggle）》物理弹射模式服务端接口
// 提供：5 大博物馆几何关卡配置、从玩家金库+全库水合真实文物钉池、服务端开局令牌校验与通关发奖（金粉/每日木箱/每周红木箱）
import { buildClientProfile, jsonWithCookie, loadUserFromRequest, saveUserOptimistic } from "./_auth.js";
import { awardArcadeXp, buildArcadePassState, checkArcadeGameAccess } from "./_arcade_pass.js";
import { siteWeek } from "./_calendar.js";
import { awardActivityDust, grantBonusCrates, recordLedger, validateArcadeResultProof } from "./_economy.js";
import {
  FLAG_ANIMAL,
  FLAG_FELINE,
  FLAG_GOLD,
  FLAG_MUSIC,
  FLAG_WEAPON,
  getAllCards,
  getCard,
  hydrateCards,
  ownedIds,
  toRevealCardObj,
} from "./_catalog.js";

export const PEGGLE_DAILY_DUST_CAP = 120;
export const PEGGLE_MAX_PROP_BUYS_PER_STAGE = 3;
export const PEGGLE_PROP_PRICES = {
  extra_balls: 30,
  super_scope: 20,
  remote_green: 25,
};
export const PEGGLE_DUST_PER_CLEAR = 20;

export const PEGGLE_STAGES = [
  {
    stage: 1,
    id: "egypt_pyramid",
    icon: "🏺",
    name_zh: "第 1 关 · 古埃及金字塔",
    name_en: "Stage 1 · Pyramid of Giza",
    desc_zh: "经典金字塔斜坡，弹道丝滑极易连击！清光 12 颗橙色镇馆钉即通关",
    desc_en: "Classic pyramid layout — clear all 12 orange Relic Pegs!",
    orange_count: 12,
    balls: 10,
    moving: false,
    dept_hint: "Egyptian Art",
  },
  {
    stage: 2,
    id: "greco_amphitheater",
    icon: "🏛️",
    name_zh: "第 2 关 · 希腊罗马剧场",
    name_en: "Stage 2 · Marble Amphitheater",
    desc_zh: "三层同心弧形看台，适合从高角切入疯狂反弹！目标 14 颗橙钉",
    desc_en: "Concentric amphitheater arcs — clear 14 orange Relic Pegs!",
    orange_count: 14,
    balls: 10,
    moving: false,
    dept_hint: "Greek and Roman Art",
  },
  {
    stage: 3,
    id: "silk_road_towers",
    icon: "🐉",
    name_zh: "第 3 关 · 丝路双塔秘库",
    name_en: "Stage 3 · Silk Road Twin Towers",
    desc_zh: "左右双塔夹击中央漏斗！每日首次通关即送【+1 免费木箱】",
    desc_en: "Twin towers funnel — daily clear grants +1 Free Crate!",
    orange_count: 16,
    balls: 10,
    moving: false,
    dept_hint: "Asian Art",
    milestone_zh: "每日首通奖励：+1 免费木箱",
    milestone_en: "Daily Clear Bonus: +1 Free Crate",
  },
  {
    stage: 4,
    id: "euro_windmill",
    icon: "🖼️",
    name_zh: "第 4 关 · 欧洲画廊移动展架",
    name_en: "Stage 4 · Shifting Gallery",
    desc_zh: "🔄 中央展架实时左右移动挡球，抓空隙穿心！目标 17 颗橙钉",
    desc_en: "🔄 Shifting center barrier — time your shots to clear 17 orange Pegs!",
    orange_count: 17,
    balls: 10,
    moving: true,
    dept_hint: "European Paintings",
  },
  {
    stage: 5,
    id: "met_midnight_dome",
    icon: "👑",
    name_zh: "第 5 关 · 铁壁午夜穹顶",
    name_en: "Stage 5 · Ironclad Midnight Dome",
    desc_zh: "🧱 引入不可摧毁【铁壁挡板】+ 双层移动护盾！每周首通送【+1 高闪红木箱】",
    desc_en: "🧱 Indestructible bumpers + shifting shields — weekly clear grants +1 Mahogany Crate!",
    orange_count: 19,
    balls: 10,
    moving: true,
    bumpers: true,
    dept_hint: "Arms and Armor",
    milestone_zh: "每周首通大奖：+1 高闪红木箱",
    milestone_en: "Weekly Grand Prize: +1 Mahogany Crate",
  },
  {
    stage: 6,
    id: "portal_vault",
    icon: "🌀",
    name_zh: "第 6 关 · 时空双子传送门",
    name_en: "Stage 6 · Twin Wormhole Vault",
    desc_zh: "🌀 弹珠钻进蓝色传送门会从橙色传送门高速喷出，专打死角橙钉！目标 20 颗",
    desc_en: "🌀 Enter the Blue Portal, burst out the Orange Portal to hit hidden corners!",
    orange_count: 20,
    balls: 10,
    moving: true,
    portals: true,
    dept_hint: "Islamic Art",
  },
  {
    stage: 7,
    id: "gravity_vortex",
    icon: "🕳️",
    name_zh: "第 7 关 · 黑洞引力秘库",
    name_en: "Stage 7 · Gravity Vortex Hall",
    desc_zh: "🕳️ 中央黑洞旋涡会弯曲拉扯弹道，打出华丽香蕉弧线球！目标 21 颗橙钉",
    desc_en: "🕳️ Center gravity well bends ball trajectories into wild curve shots!",
    orange_count: 21,
    balls: 10,
    bumpers: true,
    vortex: true,
    dept_hint: "Medieval Art",
  },
  {
    stage: 8,
    id: "curator_gauntlet",
    icon: "🔥",
    name_zh: "第 8 关 终极试炼 · 馆长修罗场",
    name_en: "Stage 8 FINAL · Curator Crucible",
    desc_zh: "🔥 铁壁挡板 + 传送门 + 移动护盾全员上阵！仅 10 颗球清 23 橙钉，真正考验技术！",
    desc_en: "🔥 Bumpers + Portals + Moving Shields — clear 23 orange Pegs in 10 balls!",
    orange_count: 23,
    balls: 10,
    moving: true,
    bumpers: true,
    portals: true,
    dept_hint: "European Sculpture and Decorative Arts",
    milestone_zh: "硬核大师挑战 · 极高分冲榜关",
    milestone_en: "Master Challenge · High-Score Stage",
  },
];

export function getStageDef(stageNum) {
  const n = Math.max(1, Math.floor(Number(stageNum) || 1));
  if (n <= PEGGLE_STAGES.length) return PEGGLE_STAGES[n - 1];
  const extra = n - PEGGLE_STAGES.length;
  return {
    stage: n,
    id: extra % 2 === 1 ? "curator_gauntlet" : "gravity_vortex",
    icon: "🌌",
    name_zh: `无尽第 ${n} 关 · 传说大师台`,
    name_en: `Endless Stage ${n} · Master Table`,
    desc_zh: `🌌 无尽高难模式！移动护盾加速 + 铁壁传送门全开，清光 ${Math.min(30, 23 + extra)} 颗橙钉冲刺全服高分！`,
    desc_en: `🌌 Endless Master Mode! Clear ${Math.min(30, 23 + extra)} orange Pegs!`,
    orange_count: Math.min(30, 23 + extra),
    balls: 10,
    moving: true,
    bumpers: true,
    portals: true,
    vortex: extra % 2 === 0,
    dept_hint: "Egyptian Art",
  };
}

export const PEGGLE_POWERS = [
  {
    id: "multiball",
    icon: "🫧",
    name_zh: "Oopbuy 气泡膜分裂",
    name_en: "Oopbuy Bubble Split",
    desc_zh: "撞中 🟢 绿钉立刻喷出 3 颗分身（4 球同屏狂弹清场！）",
    desc_en: "Hit a 🟢 Green Peg to burst into 4 simultaneous golden balls!",
    tag_hint: "gold",
  },
  {
    id: "shockwave",
    icon: "🎻",
    name_zh: "午夜交响震荡波",
    name_en: "Symphony Shockwave",
    desc_zh: "撞中 🟢 绿钉引发震屏声波，直接炸碎周围 145px 内所有钉子！",
    desc_en: "Hit a 🟢 Green Peg to shatter all pegs within 145px with screen shake!",
    tag_hint: "music",
  },
  {
    id: "super_guide",
    icon: "🐈",
    name_zh: "埃及猫神磁吸瞄准",
    name_en: "Feline Magnet Guide",
    desc_zh: "全程超长反弹预测线 + 撞中 🟢 绿钉激活 2 发「橙钉自动磁吸拐弯」！",
    desc_en: "Extended bounce guide + Green Pegs grant 2 turns of Orange-Peg Magnetism!",
    tag_hint: "animal",
  },
  {
    id: "pierce_blade",
    icon: "⚔️",
    name_zh: "寒光利刃穿刺球",
    name_en: "Armory Piercer",
    desc_zh: "撞中 🟢 绿钉化身赤红光剑直接碾碎沿途钉子不反弹（下一发也继承全程穿刺！）",
    desc_en: "Green Peg activates Crimson Blade Pierce through all pegs (also lasts all of next shot!)",
    tag_hint: "weapon",
  },
];

function ensurePeggleState(user) {
  if (!user.entitlements.peggle || typeof user.entitlements.peggle !== "object") {
    user.entitlements.peggle = {
      day: "",
      daily_dust: 0,
      daily_crate3_day: "",
      weekly_mah5_week: "",
      best_score: 0,
      best_stage: 0,
      total_clears: 0,
      active_stage: null,
    };
  }
  return user.entitlements.peggle;
}

export function buildPeggleProfile(entitlements, todayStr, weekStr) {
  const pg = entitlements?.peggle || {};
  return {
    best_score: Math.max(0, Number(pg.best_score) || 0),
    best_stage: Math.max(0, Number(pg.best_stage) || 0),
    total_clears: Math.max(0, Number(pg.total_clears) || 0),
    daily_dust: pg.day === todayStr ? Math.max(0, Number(pg.daily_dust) || 0) : 0,
    daily_dust_cap: PEGGLE_DAILY_DUST_CAP,
    daily_crate3_claimed: pg.daily_crate3_day === todayStr,
    weekly_mah5_claimed: pg.weekly_mah5_week === weekStr,
  };
}

/**
 * 为弹珠台挑选 36 件高清真实文物（优先使用玩家已收集的镇馆/对应分馆藏品，不足从全库精选）
 */
async function pickBoardArtifacts(user, deptHint, env, requestUrl) {
  const owned = ownedIds(user.bitmap).map((id) => getCard(id)).filter(Boolean);
  const picked = [];
  const used = new Set();
  const add = (c) => {
    if (!c || used.has(c.iid) || picked.length >= 36) return;
    used.add(c.iid);
    picked.push(c.iid);
  };

  // 1. 先挑玩家拥有的高罕 / 对应分馆藏品
  const prefOwned = [...owned].sort(
    (a, b) =>
      ((b.department === deptHint ? 2 : 0) + b.tier_idx + (b.iconic ? 2 : 0)) -
      ((a.department === deptHint ? 2 : 0) + a.tier_idx + (a.iconic ? 2 : 0))
  );
  for (const c of prefOwned.slice(0, 22)) add(c);

  // 2. 补充该关卡主题分馆的代表藏品，让每关都像逛一座真实主题馆
  const all = getAllCards();
  const themed = all.filter((c) => c.department === deptHint && !used.has(c.iid));
  for (let i = 0; i < 40 && picked.length < 36 && themed.length; i++) {
    add(themed[Math.floor(Math.random() * themed.length)]);
  }
  while (picked.length < 36) {
    add(all[Math.floor(Math.random() * all.length)]);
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
      owned: owned.some((x) => x.iid === id),
    };
  }).filter(Boolean);
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const url = new URL(request.url);
  const stageNum = Math.min(99, Math.max(1, Number(url.searchParams.get("stage")) || 1));
  const stageDef = getStageDef(stageNum);
  const artifacts = await pickBoardArtifacts(user, stageDef.dept_hint, env, request.url);

  // 顺便检查玩家仓库是否拥有对应特技加成文物（有就展示微弱亲和提示）
  const owned = ownedIds(user.bitmap).map((id) => getCard(id)).filter(Boolean);
  const powerHints = {
    multiball: owned.filter((c) => (c.flags & FLAG_GOLD) !== 0).length,
    shockwave: owned.filter((c) => (c.flags & FLAG_MUSIC) !== 0).length,
    super_guide: owned.filter((c) => (c.flags & (FLAG_ANIMAL | FLAG_FELINE)) !== 0).length,
    pierce_blade: owned.filter((c) => (c.flags & FLAG_WEAPON) !== 0).length,
  };

  const profile = await buildClientProfile(env, user);
  return jsonWithCookie({
    ok: true,
    stages: PEGGLE_STAGES,
    powers: PEGGLE_POWERS,
    power_hints: powerHints,
    artifacts,
    stats: buildPeggleProfile(user.entitlements, user.crates_date, siteWeek(user.crates_date)),
    profile,
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");
  const pg = ensurePeggleState(user);
  const today = user.crates_date;
  const week = siteWeek(today);
  if (pg.day !== today) {
    pg.day = today;
    pg.daily_dust = 0;
  }

  if (action === "start_stage") {
    const access = checkArcadeGameAccess(user, "peggle", { challengeTrial: Boolean(body.challenge_trial) });
    if (!access.allowed) {
      return jsonWithCookie(
        {
          error: `Peggle locked — requires Lv.${access.req_lv} (${access.req_xp} XP) or ${access.early_unlock_cost} Dust`,
          code: "GAME_LOCKED",
          game: "peggle",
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
    const stageNum = Math.min(99, Math.max(1, Number(body.stage) || 1));
    const powerId = String(body.power_id || "multiball");
    if (!PEGGLE_POWERS.some((p) => p.id === powerId)) {
      return jsonWithCookie({ error: "Invalid power selected" }, 400);
    }
    const stageDef = getStageDef(stageNum);
    const token = `pg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    pg.active_stage = {
      token,
      stage: stageNum,
      power_id: powerId,
      started_at: Date.now(),
      cleared: false,
      prop_buys: 0,
      used_trial: access.usedTrial,
    };

    try {
      await saveUserOptimistic(env, user);
    } catch (err) {
      const isConflict = String(err?.message || "") === "OPTIMISTIC_LOCK_CONFLICT";
      return jsonWithCookie({ error: isConflict ? "Concurrent start, please retry" : "Save failed" }, isConflict ? 409 : 500);
    }

    const artifacts = await pickBoardArtifacts(user, stageDef.dept_hint, env, request.url);
    return jsonWithCookie({
      ok: true,
      action,
      stage_token: token,
      used_trial: access.usedTrial,
      stage: stageDef,
      power_id: powerId,
      prop_prices: PEGGLE_PROP_PRICES,
      prop_buy_cap: PEGGLE_MAX_PROP_BUYS_PER_STAGE,
      arcade_pass: buildArcadePassState(user.entitlements),
      artifacts,
    });
  }

  // 弹珠台局内消耗修复金粉补货道具（每局限补 3 次 + 乐观锁原子扣粉）
  if (action === "buy_prop") {
    const token = String(body.stage_token || "");
    const propId = String(body.prop_id || "").trim().toLowerCase();
    const cost = Number(PEGGLE_PROP_PRICES[propId] || 0);
    if (!cost) {
      return jsonWithCookie({ error: "Unknown peggle prop", code: "INVALID_PROP" }, 400);
    }
    const active = pg.active_stage;
    if (!active || active.token !== token || active.cleared) {
      return jsonWithCookie({ error: "Invalid or settled stage token", code: "INVALID_STAGE_TOKEN" }, 409);
    }
    const bought = Number(active.prop_buys) || 0;
    if (bought >= PEGGLE_MAX_PROP_BUYS_PER_STAGE) {
      return jsonWithCookie({ error: "Per-stage prop refill limit reached", code: "PROP_BUY_LIMIT" }, 409);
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
    await recordLedger(env, { user, resource: "dust", delta: -cost, source: "peggle_prop_buy", refId: propId });
    const profile = await buildClientProfile(env, user);
    return jsonWithCookie({
      ok: true,
      action,
      prop_id: propId,
      cost,
      buys_used: active.prop_buys,
      buys_left: Math.max(0, PEGGLE_MAX_PROP_BUYS_PER_STAGE - active.prop_buys),
      dust: user.dust,
      profile,
    });
  }

  if (action === "complete_stage") {
    const token = String(body.stage_token || "");
    const active = pg.active_stage;
    if (!active || active.token !== token || active.cleared) {
      return jsonWithCookie({ error: "Invalid or already settled stage token", code: "INVALID_STAGE_TOKEN" }, 409);
    }
    const won = Boolean(body.won);
    const rawScore = Math.max(0, Math.min(5000000, Math.floor(Number(body.score) || 0)));
    const orangeCleared = Math.max(0, Math.floor(Number(body.orange_cleared) || 0));
    const stageDef = getStageDef(active.stage);

    // V3.1 弹珠台反作弊校验：拦截分数与消除橙钉数明显背离或 0 秒瞬结伪造报文
    const proof = validateArcadeResultProof("peggle", {
      startedAt: active.started_at,
      score: rawScore,
      metric: orangeCleared,
      won,
      telemetry: body.telemetry || null,
      strictTiming: String(env.STRICT_ARCADE_TIMING || "") === "1",
    });
    if (!proof.ok) {
      return jsonWithCookie(
        { error: `Invalid peggle score proof (${proof.reason})`, code: "INVALID_GAME_PROOF", reason: proof.reason },
        422
      );
    }

    const verifiedWin = won && orangeCleared >= stageDef.orange_count;

    // 原子标记已结算，防止重复重放领奖
    active.cleared = true;
    pg.active_stage = null;

    const isNewBest = rawScore > (Number(pg.best_score) || 0) && rawScore > 0;
    if (rawScore > (Number(pg.best_score) || 0)) {
      pg.best_score = rawScore;
    }

    // 同步发放游乐场通行证经验值
    const xpAward = awardArcadeXp(user, "peggle", {
      score: rawScore,
      metric: orangeCleared,
      won: verifiedWin,
      isNewBest,
    });

    let dustAward = 0;
    let crateAward = 0;
    let mahoganyAward = 0;

    if (verifiedWin) {
      pg.total_clears = (Number(pg.total_clears) || 0) + 1;
      if (active.stage > (Number(pg.best_stage) || 0)) {
        pg.best_stage = active.stage;
      }
      const dustRemain = Math.max(0, PEGGLE_DAILY_DUST_CAP - (Number(pg.daily_dust) || 0));
      const dustRes = awardActivityDust(user, Math.min(dustRemain, PEGGLE_DUST_PER_CLEAR), today);
      dustAward = dustRes.granted;
      if (dustAward > 0) {
        pg.daily_dust = (Number(pg.daily_dust) || 0) + dustAward;
      }
      if (active.stage >= 3 && pg.daily_crate3_day !== today) {
        pg.daily_crate3_day = today;
        crateAward = grantBonusCrates(user, 1);
      }
      if (active.stage >= 5 && pg.weekly_mah5_week !== week) {
        pg.weekly_mah5_week = week;
        user.entitlements.mahogany_crates = (Number(user.entitlements.mahogany_crates) || 0) + 1;
        mahoganyAward = 1;
      }
    }

    try {
      await saveUserOptimistic(env, user);
    } catch (err) {
      const isConflict = String(err?.message || "") === "OPTIMISTIC_LOCK_CONFLICT";
      return jsonWithCookie({ error: isConflict ? "Concurrent settle, please retry" : "Save failed" }, isConflict ? 409 : 500);
    }
    if (dustAward > 0) await recordLedger(env, { user, resource: "dust", delta: dustAward, source: "peggle_clear", refId: `s${active.stage}` });
    if (crateAward > 0) await recordLedger(env, { user, resource: "bonus_crates", delta: crateAward, source: "peggle_daily", refId: today });
    if (mahoganyAward > 0) await recordLedger(env, { user, resource: "mahogany_crates", delta: mahoganyAward, source: "peggle_weekly", refId: week });

    const profile = await buildClientProfile(env, user);
    return jsonWithCookie({
      ok: true,
      action,
      won: verifiedWin,
      stage: active.stage,
      score: rawScore,
      rewards: {
        dust: dustAward,
        free_crates: crateAward,
        mahogany_crates: mahoganyAward,
        xp: xpAward.xp_gained,
      },
      xp_award: xpAward,
      arcade_pass: profile.arcade_pass,
      stats: buildPeggleProfile(user.entitlements, today, week),
      profile,
    });
  }

  return jsonWithCookie({ error: `Unsupported peggle action: ${action}` }, 400);
}
