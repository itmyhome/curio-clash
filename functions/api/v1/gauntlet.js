// POST /api/v1/gauntlet —— 玩法 3：闭馆夜巡 · 7 层 Roguelike 轮抽爬塔（3选1全库轮抽 + 跨层血量继承 + 7大奇葩圣物 + 第7层通关大奖）
import {
  buildClientProfile,
  jsonWithCookie,
  loadUserFromRequest,
  saveUserOptimistic,
} from "./_auth.js";
import { siteWeek } from "./_calendar.js";
import { getAllCards, getCard, hydrateCards, toRevealCardObj } from "./_catalog.js";
import { awardActivityDust, recordLedger } from "./_economy.js";
import { fightV3 } from "./_tactics.js";
import {
  GAUNTLET_DAILY_DUST_CAP,
  GAUNTLET_DRAFT_ROUNDS,
  GAUNTLET_FLOORS,
  GAUNTLET_MAX_FLOORS,
  GAUNTLET_RELICS,
  GAUNTLET_WEEKLY_CLEAR_LIMIT,
  RELIC_MAP,
} from "./_gauntlet_config.js";

function normalizeGauntlet(user, week, today) {
  const raw = (user.entitlements && typeof user.entitlements.gauntlet === "object" && user.entitlements.gauntlet) || {};
  const sameWeek = String(raw.week || "") === week;
  const sameDay = String(raw.day || "") === today;
  user.entitlements.gauntlet = {
    week,
    day: today,
    best_floor: Math.max(0, Number(raw.best_floor) || 0),
    total_clears: Math.max(0, Number(raw.total_clears) || 0),
    weekly_clears: sameWeek ? Math.max(0, Number(raw.weekly_clears) || 0) : 0,
    daily_dust: sameDay ? Math.max(0, Number(raw.daily_dust) || 0) : 0,
    active_run: raw.active_run && typeof raw.active_run === "object" ? raw.active_run : null,
  };
  return user.entitlements.gauntlet;
}

/**
 * 为轮抽生成 3 张风格迥异的候选卡（保证 0 氪新手也能抽到全库 UR/SSR 与极端反差小件！）
 */
function rollDraftChoices(roundIdx, excludeSet) {
  const all = getAllCards();
  const byTier = {
    UR: all.filter((c) => c.tier === "UR" && !excludeSet.has(c.iid)),
    SSR: all.filter((c) => c.tier === "SSR" && !excludeSet.has(c.iid)),
    SR: all.filter((c) => c.tier === "SR" && !excludeSet.has(c.iid)),
    PALM: all.filter((c) => c.max_dim_cm < 12 && c.tier_idx >= 1 && !excludeSet.has(c.iid)),
    GIANT: all.filter((c) => c.max_dim_cm >= 100 && c.tier_idx >= 1 && !excludeSet.has(c.iid)),
  };
  const pickOne = (pool) => {
    const arr = pool.length ? pool : all;
    for (let i = 0; i < 30; i++) {
      const c = arr[Math.floor(Math.random() * arr.length)];
      if (c && !excludeSet.has(c.iid)) {
        excludeSet.add(c.iid);
        return c.iid;
      }
    }
    return arr[0].iid;
  };

  // 第 1 轮必出 1 张 UR 镇馆领袖；第 3 轮必出 SSR+；每轮至少 1 张微型掌心刺客 + 1 张巨物重装，保证策略丰富！
  const c1 = roundIdx === 0
    ? pickOne(byTier.UR)
    : roundIdx === 2
      ? pickOne(Math.random() < 0.4 ? byTier.UR : byTier.SSR)
      : pickOne(Math.random() < 0.35 ? byTier.SSR : byTier.SR);
  const c2 = pickOne(byTier.PALM);
  const c3 = pickOne(byTier.GIANT);
  return [c1, c2, c3];
}

/**
 * 为指定楼层生成 3 名博物馆守卫（第 7 层含 1 张巨型 Iconic UR Boss！）
 */
function generateFloorEnemies(floorNum, excludeSet) {
  const cfg = GAUNTLET_FLOORS[floorNum - 1] || GAUNTLET_FLOORS[0];
  const all = getAllCards();
  const pickPool = (filterFn) => {
    const arr = all.filter((c) => filterFn(c) && !excludeSet.has(c.iid));
    const pool = arr.length ? arr : all;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    excludeSet.add(picked.iid);
    return picked;
  };

  const enemies = [];
  for (let i = 0; i < 3; i++) {
    let base;
    if (cfg.boss && i === 2) {
      base = pickPool((c) => c.tier === "UR" && c.max_dim_cm >= 120);
    } else if (floorNum >= 5) {
      base = pickPool((c) => c.tier_idx >= 2);
    } else if (floorNum >= 3) {
      base = pickPool((c) => c.tier_idx >= 1 && c.tier_idx <= 3);
    } else {
      base = pickPool((c) => c.tier_idx <= 2);
    }
    const maxHp = Math.max(70, Math.round(base.hp * cfg.hpScale));
    const atk = Math.max(18, Math.round(base.atk * cfg.atkScale));
    enemies.push({
      iid: base.iid,
      max_hp: maxHp,
      hp: maxHp,
      atk,
      crit: base.crit,
      shrunk: false,
    });
  }
  return enemies;
}

function rollRelicOptions(ownedRelics) {
  // 允许 superglue 和 reinforce_ur / fake_ruler 重复出现；被动唯一圣物尽量不重复
  const ownedSet = new Set(ownedRelics || []);
  const pool = GAUNTLET_RELICS.filter((r) => r.instant || r.consumable || !ownedSet.has(r.id));
  const shuffled = [...(pool.length >= 3 ? pool : GAUNTLET_RELICS)].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, 3).map((r) => r.id);
}

/**
 * 将压缩的 active_run 水合为前端可直接渲染的完整视图对象（含真实文物元数据）
 */
async function hydrateRunForClient(run, env, requestUrl) {
  if (!run) return null;
  const iids = [];
  for (const m of run.squad || []) iids.push(m.iid);
  for (const id of run.draft_options || []) iids.push(id);
  for (const e of run.enemies || []) iids.push(e.iid);
  for (const b of run.last_bouts || []) {
    iids.push(b.player_iid, b.enemy_iid);
  }
  const map = await hydrateCards(iids, env, requestUrl);
  const full = (iid) => {
    const c = map.get(Number(iid)) || getCard(iid);
    return c ? toRevealCardObj(c) : null;
  };

  const floorCfg = GAUNTLET_FLOORS[(run.floor || 1) - 1] || GAUNTLET_FLOORS[0];
  return {
    phase: run.phase, // "draft" | "floor" | "relic" | "victory" | "defeat"
    floor: run.floor || 1,
    max_floors: GAUNTLET_MAX_FLOORS,
    floor_info: floorCfg,
    draft_step: run.draft_step || 0,
    draft_total: GAUNTLET_DRAFT_ROUNDS,
    draft_options: (run.draft_options || []).map(full).filter(Boolean),
    squad: (run.squad || []).map((m) => ({
      ...full(m.iid),
      cur_hp: m.cur_hp,
      max_hp: m.max_hp,
      alive: m.cur_hp > 0,
    })),
    enemies: (run.enemies || []).map((e) => {
      const base = full(e.iid);
      return {
        ...base,
        hp: e.max_hp,
        max_hp: e.max_hp,
        atk: e.atk,
        shrunk: Boolean(e.shrunk),
        max_dim_cm: e.shrunk ? 1.5 : base.max_dim_cm,
        size_cls: e.shrunk ? 0 : base.size_cls,
      };
    }),
    relics: (run.relics || []).map((id) => RELIC_MAP.get(id)).filter(Boolean),
    relic_options: (run.relic_options || []).map((id) => RELIC_MAP.get(id)).filter(Boolean),
    last_bouts: (run.last_bouts || []).map((b) => ({
      ...b,
      player: full(b.player_iid),
      enemy: full(b.enemy_iid),
    })),
    last_reward: run.last_reward || null,
  };
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await loadUserFromRequest(request, env);
    if (!user) return jsonWithCookie({ error: "No active session" }, 401);

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonWithCookie({ error: "Invalid JSON body" }, 400);
    }

    const action = String(body.action || "state").trim();
    const today = user.crates_date;
    const week = siteWeek(today);
    const gState = normalizeGauntlet(user, week, today);

    // 1. 拉取当前爬塔进度
    if (action === "state") {
      return jsonWithCookie({
        ok: true,
        run: await hydrateRunForClient(gState.active_run, env, request.url),
        profile: await buildClientProfile(env, user),
      });
    }

    // 2. 开启新一局 7 层夜巡轮抽
    if (action === "start") {
      const exclude = new Set();
      const firstChoices = rollDraftChoices(0, exclude);
      gState.active_run = {
        phase: "draft",
        floor: 1,
        draft_step: 0,
        draft_options: firstChoices,
        squad: [],
        relics: [],
        relic_options: [],
        enemies: [],
        last_bouts: [],
        last_reward: null,
      };
      await saveUserOptimistic(env, user);
      return jsonWithCookie({
        ok: true,
        run: await hydrateRunForClient(gState.active_run, env, request.url),
        profile: await buildClientProfile(env, user),
      });
    }

    // 3. 放弃当前爬塔
    if (action === "abandon") {
      gState.active_run = null;
      await saveUserOptimistic(env, user);
      return jsonWithCookie({
        ok: true,
        run: null,
        profile: await buildClientProfile(env, user),
      });
    }

    const run = gState.active_run;
    if (!run) return jsonWithCookie({ error: "No active gauntlet run" }, 400);

    // 4. 轮抽 3 选 1（共 5 轮，组成 5 卡夜巡小队）
    if (action === "draft") {
      if (run.phase !== "draft") return jsonWithCookie({ error: "Not in draft phase" }, 400);
      const pickIid = Number(body.iid);
      if (!run.draft_options.includes(pickIid)) {
        return jsonWithCookie({ error: "Selected card is not in current draft options" }, 400);
      }
      const card = getCard(pickIid);
      if (!card) return jsonWithCookie({ error: "Card not found" }, 404);

      run.squad.push({ iid: card.iid, cur_hp: card.hp, max_hp: card.hp });
      run.draft_step += 1;

      if (run.draft_step >= GAUNTLET_DRAFT_ROUNDS) {
        run.phase = "floor";
        run.floor = 1;
        run.draft_options = [];
        const ex = new Set(run.squad.map((m) => m.iid));
        run.enemies = generateFloorEnemies(1, ex);
      } else {
        const ex = new Set(run.squad.map((m) => m.iid));
        run.draft_options = rollDraftChoices(run.draft_step, ex);
      }

      await saveUserOptimistic(env, user);
      return jsonWithCookie({
        ok: true,
        run: await hydrateRunForClient(run, env, request.url),
        profile: await buildClientProfile(env, user),
      });
    }

    // 5. 派 3 名存活队员攻打当前楼层（血量跨层继承！）
    if (action === "fight") {
      if (run.phase !== "floor") return jsonWithCookie({ error: "Not in floor battle phase" }, 400);
      const orderIids = Array.isArray(body.order_iids) ? body.order_iids.map(Number) : [];
      const aliveMembers = run.squad.filter((m) => m.cur_hp > 0);
      const needCount = Math.min(3, aliveMembers.length);
      if (orderIids.length !== needCount || new Set(orderIids).size !== needCount) {
        return jsonWithCookie({ error: `Select ${needCount} unique surviving cards` }, 400);
      }

      const selected = orderIids.map((id) => aliveMembers.find((m) => m.iid === id));
      if (selected.some((m) => !m)) {
        return jsonWithCookie({ error: "All chosen cards must be alive in your squad" }, 400);
      }

      const relics = new Set(run.relics || []);
      const hasFlashlight = relics.has("flashlight");
      const hasBreaker = relics.has("glass_shatter");
      const hasWhistle = relics.has("whistle");

      // 如果玩家持有一次性「劣质皮尺」，开战前把敌方最高血量卡腰斩！
      const usedFakeRuler = relics.has("fake_ruler");
      if (usedFakeRuler && run.enemies.length) {
        let maxIdx = 0;
        for (let i = 1; i < run.enemies.length; i++) {
          if (run.enemies[i].max_hp > run.enemies[maxIdx].max_hp) maxIdx = i;
        }
        run.enemies[maxIdx].max_hp = Math.max(40, Math.round(run.enemies[maxIdx].max_hp * 0.55));
        run.enemies[maxIdx].hp = run.enemies[maxIdx].max_hp;
        run.enemies[maxIdx].shrunk = true;
        run.relics = (run.relics || []).filter((id) => id !== "fake_ruler");
      }

      let playerWins = 0;
      let enemyWins = 0;
      const bouts = [];

      for (let i = 0; i < 3; i++) {
        const enemySpec = run.enemies[i];
        const enemyBase = getCard(enemySpec.iid);
        const member = selected[i];

        if (!member) {
          // 己方存活不足 3 人，该路自动判负
          enemyWins++;
          bouts.push({
            slot: i + 1,
            player_iid: run.squad[0].iid,
            enemy_iid: enemySpec.iid,
            forfeit: true,
            aWins: false,
            hpAfter: 0,
            enemyHpAfter: enemySpec.max_hp,
            roundsPlayed: 0,
          });
          continue;
        }

        const baseCard = getCard(member.iid);
        // 构造注入当前残血 + 圣物加成的实时战斗卡
        const pCard = {
          ...baseCard,
          hp: Math.max(1, Math.round(member.cur_hp)),
          atk: baseCard.atk + (hasBreaker ? 5 : 0) + (hasFlashlight && baseCard.max_dim_cm < 15 ? 4 : 0),
          crit: baseCard.crit + (hasWhistle ? 12 : 0) + (hasFlashlight && baseCard.max_dim_cm < 15 ? 18 : 0),
        };
        const eCard = {
          ...enemyBase,
          hp: enemySpec.max_hp,
          atk: enemySpec.atk,
          max_dim_cm: enemySpec.shrunk ? 1.5 : enemyBase.max_dim_cm,
          size_cls: enemySpec.shrunk ? 0 : enemyBase.size_cls,
        };

        const sim = fightV3(pCard, eCard, null, { tacticA: hasWhistle ? "flash" : null });
        const hpRemain = sim.aWins ? Math.max(1, Math.round(sim.hpA)) : 0;
        // 血量真实跨层继承：赢了保留剩余血量（附赠 12% 喘息恢复），输了该卡阵亡碎裂！
        member.cur_hp = sim.aWins
          ? Math.min(member.max_hp, hpRemain + Math.round(member.max_hp * 0.12))
          : 0;

        if (sim.aWins) playerWins++;
        else enemyWins++;

        bouts.push({
          slot: i + 1,
          player_iid: member.iid,
          enemy_iid: enemySpec.iid,
          aWins: sim.aWins,
          hpBefore: Math.round(pCard.hp),
          hpAfter: member.cur_hp,
          enemyMaxHp: enemySpec.max_hp,
          enemyHpAfter: Math.max(0, Math.round(sim.hpB)),
          roundsPlayed: sim.roundsPlayed,
          ankleBreaker: sim.ankleBreaker,
          sameSizeAttackA: sim.sameSizeAttackA,
          sameSizeAttackB: sim.sameSizeAttackB,
        });
      }

      run.last_bouts = bouts;
      const floorCleared = playerWins >= 2;
      const anyAlive = run.squad.some((m) => m.cur_hp > 0);

      if (floorCleared) {
        if (run.floor > gState.best_floor) gState.best_floor = run.floor;

        if (run.floor >= GAUNTLET_MAX_FLOORS) {
          // 通关第 7 层！发放终极大奖（每周前 2 次送红木箱 + 150 金粉，超出后送每日保底金粉）
          gState.total_clears += 1;
          let mahogany = 0;
          let dust = 0;
          if (gState.weekly_clears < GAUNTLET_WEEKLY_CLEAR_LIMIT) {
            gState.weekly_clears += 1;
            mahogany = 1;
            dust = 150;
            user.entitlements.mahogany_crates = (Number(user.entitlements.mahogany_crates) || 0) + 1;
            user.dust = Math.max(0, Number(user.dust) || 0) + dust;
          } else {
            const room = Math.max(0, GAUNTLET_DAILY_DUST_CAP - gState.daily_dust);
            const dustRes = awardActivityDust(user, Math.min(room, 60), today);
            dust = dustRes.granted;
            gState.daily_dust += dust;
          }
          run.phase = "victory";
          run.last_reward = { mahogany_crates: mahogany, dust, grand_clear: mahogany > 0 };
        } else if (!anyAlive) {
          // 极限惨胜但全员阵亡 → 给一次 502 强力胶急救机会或进入圣物选择（保底含 502 胶水复活！）
          run.phase = "relic";
          run.relic_options = ["superglue", "reinforce_ur", "velvet_rope"];
        } else {
          run.phase = "relic";
          run.relic_options = rollRelicOptions(run.relics);
        }
      } else {
        // 本层落败，结束本次爬塔并按推进层数发放每日保底金粉（计入每日共享活动金粉总预算）
        const clearedFloors = Math.max(0, run.floor - 1);
        const room = Math.max(0, GAUNTLET_DAILY_DUST_CAP - gState.daily_dust);
        const dustRes = awardActivityDust(user, Math.min(room, Math.max(10, clearedFloors * 15)), today);
        const dust = dustRes.granted;
        gState.daily_dust += dust;
        run.phase = "defeat";
        run.last_reward = { mahogany_crates: 0, dust, cleared_floors: clearedFloors };
      }

      await saveUserOptimistic(env, user);
      if (run.last_reward?.dust > 0) {
        await recordLedger(env, { user, resource: "dust", delta: run.last_reward.dust, source: "gauntlet", refId: `f${run.floor}` });
      }
      if (run.last_reward?.mahogany_crates > 0) {
        await recordLedger(env, { user, resource: "mahogany_crates", delta: run.last_reward.mahogany_crates, source: "gauntlet_clear", refId: week });
      }
      return jsonWithCookie({
        ok: true,
        floor_cleared: floorCleared,
        used_fake_ruler: usedFakeRuler,
        run: await hydrateRunForClient(run, env, request.url),
        profile: await buildClientProfile(env, user),
      });
    }

    // 6. 战后 3 选 1 奇葩夜班圣物 Buff 并进入下一层
    if (action === "relic") {
      if (run.phase !== "relic") return jsonWithCookie({ error: "Not in relic selection phase" }, 400);
      const relicId = String(body.relic_id || "").trim();
      if (!run.relic_options.includes(relicId) || !RELIC_MAP.has(relicId)) {
        return jsonWithCookie({ error: "Invalid relic selection" }, 400);
      }

      const relic = RELIC_MAP.get(relicId);
      if (relicId === "superglue") {
        // 全队回血 50% + 复活 1 名阵亡卡至 50% HP
        let revived = false;
        for (const m of run.squad) {
          if (m.cur_hp <= 0 && !revived) {
            m.cur_hp = Math.max(1, Math.round(m.max_hp * 0.5));
            revived = true;
          } else if (m.cur_hp > 0) {
            m.cur_hp = Math.min(m.max_hp, m.cur_hp + Math.round(m.max_hp * 0.5));
          }
        }
      } else if (relicId === "velvet_rope") {
        for (const m of run.squad) {
          const add = Math.round(m.max_hp * 0.2);
          m.max_hp += add;
          if (m.cur_hp > 0) m.cur_hp += add;
        }
        run.relics.push(relicId);
      } else if (relicId === "reinforce_ur") {
        const all = getAllCards();
        const used = new Set(run.squad.map((m) => m.iid));
        const pool = all.filter((c) => (c.tier === "UR" || c.tier === "SSR") && !used.has(c.iid));
        const recruit = pool[Math.floor(Math.random() * pool.length)] || all[0];
        if (recruit) {
          run.squad.push({ iid: recruit.iid, cur_hp: recruit.hp, max_hp: recruit.hp });
        }
      } else if (!relic.instant) {
        if (!run.relics.includes(relicId)) run.relics.push(relicId);
      }

      run.floor = Math.min(GAUNTLET_MAX_FLOORS, (run.floor || 1) + 1);
      run.phase = "floor";
      run.relic_options = [];
      const ex = new Set(run.squad.map((m) => m.iid));
      run.enemies = generateFloorEnemies(run.floor, ex);

      await saveUserOptimistic(env, user);
      return jsonWithCookie({
        ok: true,
        picked_relic: relic,
        run: await hydrateRunForClient(run, env, request.url),
        profile: await buildClientProfile(env, user),
      });
    }

    return jsonWithCookie({ error: "Unsupported gauntlet action" }, 400);
  } catch (err) {
    const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
    return jsonWithCookie(
      { error: isConflict ? "Concurrent request detected, please retry" : `Gauntlet error: ${err?.message || err}` },
      isConflict ? 409 : 500
    );
  }
}
