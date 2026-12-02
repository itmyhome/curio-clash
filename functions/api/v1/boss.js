// GET/POST /api/v1/boss —— 👹 每日镇馆世界 Boss 全服共斗突袭战（全服共享血条 + 7天轮换弱点 + 个人里程碑 + 全服击破宝箱）
import {
  buildClientProfile,
  jsonWithCookie,
  loadUserFromRequest,
  saveUserOptimistic,
} from "./_auth.js";
import { getAllCards, getCard, hasBit, hydrateCards, toRevealCardObj } from "./_catalog.js";
import {
  BOSS_DAILY_ATTEMPTS,
  BOSS_KILL_REWARD,
  BOSS_MAX_HP_DEFAULT,
  BOSS_PERSONAL_MILESTONES,
  buildBossProfile,
  getDailyWeakness,
  hashDaySeed,
} from "./_boss_config.js";
import { notifyDiscordHighlight } from "./_discord.js";
import { awardActivityDust, grantBonusCrates, recordLedger } from "./_economy.js";

function pickDailyBossCard(dayStr) {
  const all = getAllCards();
  const giants = all.filter((c) => c.tier === "UR" && c.max_dim_cm >= 150);
  const pool = giants.length ? giants : all.filter((c) => c.tier === "UR");
  const idx = hashDaySeed(`boss:${dayStr}`) % pool.length;
  return pool[idx];
}

function normalizeUserBoss(user, today) {
  const raw = (user.entitlements && typeof user.entitlements.boss === "object" && user.entitlements.boss) || {};
  const sameDay = String(raw.day || "") === today;
  user.entitlements.boss = {
    day: today,
    attacks: sameDay ? Math.max(0, Number(raw.attacks) || 0) : 0,
    damage_today: sameDay ? Math.max(0, Number(raw.damage_today) || 0) : 0,
    total_damage: Math.max(0, Number(raw.total_damage) || 0),
    boss_kills_claimed: Math.max(0, Number(raw.boss_kills_claimed) || 0),
    claimed_ms: sameDay && Array.isArray(raw.claimed_ms) ? raw.claimed_ms : [],
    kill_claimed: sameDay ? Boolean(raw.kill_claimed) : false,
  };
  return user.entitlements.boss;
}

async function queryGlobalBossState(env, today, requestUrl) {
  const maxHp = Math.max(500, Number(env.BOSS_MAX_HP) || BOSS_MAX_HP_DEFAULT);
  const bossBase = pickDailyBossCard(today);
  const weakness = getDailyWeakness(today);

  const sumRow = await env.DB.prepare(
    `SELECT COALESCE(SUM(damage), 0) AS total_dmg, COUNT(DISTINCT user_id) AS raiders, COUNT(*) AS hits
     FROM boss_raids WHERE boss_day = ?`
  )
    .bind(today)
    .first();

  const totalDamage = Number(sumRow?.total_dmg || 0);
  const curHp = Math.max(0, maxHp - totalDamage);
  const defeated = curHp <= 0;

  const { results: topRows } = await env.DB.prepare(
    `SELECT user_id, display_name, MAX(oopbuy_bound) AS oopbuy_bound, SUM(damage) AS total_dmg, COUNT(*) AS hits
     FROM boss_raids
     WHERE boss_day = ?
     GROUP BY user_id
     ORDER BY total_dmg DESC
     LIMIT 20`
  )
    .bind(today)
    .all();

  const hydrated = await hydrateCards([bossBase.iid], env, requestUrl);
  const bossCard = toRevealCardObj(hydrated.get(bossBase.iid) || bossBase);

  return {
    day: today,
    max_hp: maxHp,
    cur_hp: curHp,
    total_damage: totalDamage,
    hp_pct: Math.round((curHp / maxHp) * 100),
    defeated,
    raiders_count: Number(sumRow?.raiders || 0),
    total_hits: Number(sumRow?.hits || 0),
    boss_card: bossCard,
    weakness: {
      id: weakness.id,
      icon: weakness.icon,
      mult: weakness.mult,
      name_zh: weakness.name_zh,
      name_en: weakness.name_en,
      desc_zh: weakness.desc_zh,
      desc_en: weakness.desc_en,
    },
    milestones: BOSS_PERSONAL_MILESTONES,
    kill_reward: BOSS_KILL_REWARD,
    top_slayers: (topRows || []).map((r, i) => ({
      rank: i + 1,
      user_id: r.user_id,
      display_name: r.display_name,
      oopbuy_bound: Boolean(r.oopbuy_bound),
      damage: Number(r.total_dmg || 0),
      hits: Number(r.hits || 0),
    })),
  };
}

export async function onRequestGet({ request, env }) {
  try {
    if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
    const user = await loadUserFromRequest(request, env);
    const today = user.crates_date;
    const state = await queryGlobalBossState(env, today, request.url);
    return jsonWithCookie({
      ok: true,
      boss: state,
      my_boss: user ? buildBossProfile(user.entitlements, today) : null,
    });
  } catch (err) {
    return jsonWithCookie({ error: `Boss load failed: ${err?.message || err}` }, 500);
  }
}

export async function onRequestPost({ request, env, waitUntil }) {
  try {
    if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
    const user = await loadUserFromRequest(request, env);
    if (!user) return jsonWithCookie({ error: "No active session" }, 401);

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonWithCookie({ error: "Invalid JSON body" }, 400);
    }

    const action = String(body.action || "").trim();
    const today = user.crates_date;
    const uBoss = normalizeUserBoss(user, today);

    // 1. 发动一次世界 Boss 突袭（带 3 张己方藏品，新手不足 3 张自动配发 3 张公开展柜租借卡）
    if (action === "attack") {
      if (uBoss.attacks >= BOSS_DAILY_ATTEMPTS) {
        return jsonWithCookie({ error: "All 3 daily World Boss raid attempts used (resets 00:00 UTC+8)", code: "NO_BOSS_ATTEMPTS" }, 409);
      }

      const rawIids = Array.isArray(body.iids) ? body.iids.map(Number).filter((x) => Number.isFinite(x)) : [];
      const uniqueOwned = [...new Set(rawIids)].filter((id) => hasBit(user.bitmap, id) && getCard(id)).slice(0, 3);

      // 若玩家未选满 3 张（或新手刚建档），自动补足弱点/常规卡
      const squadCards = uniqueOwned.map((id) => getCard(id));
      if (squadCards.length < 3) {
        const all = getAllCards();
        const used = new Set(squadCards.map((c) => c.iid));
        while (squadCards.length < 3) {
          const cand = all[Math.floor(Math.random() * all.length)];
          if (!used.has(cand.iid)) {
            used.add(cand.iid);
            squadCards.push(cand);
          }
        }
      }

      const weakness = getDailyWeakness(today);
      const bossCardBase = pickDailyBossCard(today);
      const hydrated = await hydrateCards([bossCardBase.iid, ...squadCards.map((c) => c.iid)], env, request.url);

      // 计算 3 张卡各自对世界 Boss 的 5 回合爆发输出（受今日弱点倍率 + 暴击 + 钻缝加成！）
      let totalRunDmg = 0;
      let topCard = squadCards[0];
      let topCardDmg = -1;
      const breakdown = [];

      for (const c of squadCards) {
        const hitsWeakness = weakness.test(c);
        const mult = hitsWeakness ? weakness.mult : 1.0;
        const sizeRatio = bossCardBase.max_dim_cm / Math.max(0.1, c.max_dim_cm);
        const ankleBonus = c.max_dim_cm < 15 && sizeRatio >= 10 ? 1.25 : 1.0;
        const slab = user.slabs[String(c.iid)];
        const star = Number(slab?.star) || 1;
        const enhBonus = (star >= 3 ? 1.20 : star === 2 ? 1.10 : 1.0) * (slab?.gear ? 1.08 : 1.0);

        let cardDmg = 0;
        let crits = 0;
        for (let r = 0; r < 5; r++) {
          const isCrit = Math.random() < (c.crit / 100) + (hitsWeakness ? 0.15 : 0);
          if (isCrit) crits++;
          const swing = c.atk * (isCrit ? 1.55 : 1.0) * mult * ankleBonus * enhBonus * (0.94 + Math.random() * 0.12);
          cardDmg += swing;
        }
        const finalDmg = Math.max(30, Math.round(cardDmg));
        totalRunDmg += finalDmg;
        if (finalDmg > topCardDmg) {
          topCardDmg = finalDmg;
          topCard = c;
        }
        breakdown.push({
          card: toRevealCardObj(hydrated.get(c.iid) || c),
          damage: finalDmg,
          crits,
          hits_weakness: hitsWeakness,
          weakness_mult: mult,
          ankle_bonus: ankleBonus > 1,
        });
      }

      // 记录突袭前 Boss 剩余血量以判定是否由本击打出「全服终结一击」
      const beforeState = await queryGlobalBossState(env, today, request.url);
      const nowSec = Math.floor(Date.now() / 1000);
      const dispName = user.oopbuy_name || user.short_tag;

      await env.DB.prepare(
        `INSERT INTO boss_raids (boss_day, user_id, display_name, oopbuy_bound, damage, top_card_iid, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(today, user.id, dispName, user.oopbuy_uid ? 1 : 0, totalRunDmg, topCard.iid, nowSec)
        .run();

      uBoss.attacks += 1;
      uBoss.damage_today += totalRunDmg;
      uBoss.total_damage += totalRunDmg;
      // 每次突袭基础保底 +15 金粉（计入每日共享活动金粉总预算）
      const raidDustRes = awardActivityDust(user, 15, today);
      await saveUserOptimistic(env, user);
      if (raidDustRes.granted > 0) {
        await recordLedger(env, { user, resource: "dust", delta: raidDustRes.granted, source: "boss_raid", refId: today });
      }

      const afterState = await queryGlobalBossState(env, today, request.url);
      const dealtKillingBlow = !beforeState.defeated && afterState.defeated;
      if (dealtKillingBlow) {
        notifyDiscordHighlight(env, waitUntil, {
          type: "boss_slain",
          title: `👹 WORLD BOSS SLAIN! ${afterState.boss_card.short_title} Defeated!`,
          description: `**${dispName}** just dealt the finishing blow (**${totalRunDmg} DMG**)! All participating curators can now claim the Global Kill Chest (**+1 Free Crate + 80 Dust**)!`,
          thumbnailUrl: afterState.boss_card.img_url,
          fields: [
            { name: "Total Raiders", value: String(afterState.raiders_count), inline: true },
            { name: "Finishing Blow", value: `${totalRunDmg} DMG`, inline: true },
          ],
        });
      }

      return jsonWithCookie({
        ok: true,
        damage_dealt: totalRunDmg,
        base_dust: raidDustRes.granted,
        dealt_killing_blow: dealtKillingBlow,
        breakdown,
        boss: afterState,
        profile: await buildClientProfile(env, user),
      });
    }

    // 2. 领取个人今日伤害里程碑奖励
    if (action === "claim_milestone") {
      const msId = String(body.milestone_id || "").trim();
      const ms = BOSS_PERSONAL_MILESTONES.find((m) => m.id === msId);
      if (!ms) return jsonWithCookie({ error: "Unknown milestone" }, 400);
      if (uBoss.claimed_ms.includes(msId)) {
        return jsonWithCookie({ error: "Milestone already claimed today" }, 409);
      }
      if (uBoss.damage_today < ms.target) {
        return jsonWithCookie({ error: `Deal at least ${ms.target} damage today first` }, 400);
      }

      const msDustGranted = ms.reward.dust ? awardActivityDust(user, ms.reward.dust, today).granted : 0;
      const msCratesAdded = ms.reward.crates_free ? grantBonusCrates(user, ms.reward.crates_free) : 0;
      uBoss.claimed_ms.push(msId);
      await saveUserOptimistic(env, user);
      if (msDustGranted > 0) await recordLedger(env, { user, resource: "dust", delta: msDustGranted, source: "boss_milestone", refId: `${today}:${msId}` });
      if (msCratesAdded > 0) await recordLedger(env, { user, resource: "bonus_crates", delta: msCratesAdded, source: "boss_milestone", refId: `${today}:${msId}` });

      return jsonWithCookie({
        ok: true,
        claimed_milestone: ms,
        dust_granted: msDustGranted,
        boss: await queryGlobalBossState(env, today, request.url),
        profile: await buildClientProfile(env, user),
      });
    }

    // 3. 全服击破世界 Boss 后领取全服击破宝箱（需今日至少参与 1 次突袭）
    if (action === "claim_kill") {
      if (uBoss.kill_claimed) return jsonWithCookie({ error: "Global kill chest already claimed today" }, 409);
      if (uBoss.attacks <= 0) return jsonWithCookie({ error: "Attack today's World Boss at least once to qualify" }, 400);

      const state = await queryGlobalBossState(env, today, request.url);
      if (!state.defeated) return jsonWithCookie({ error: "Today's World Boss is still standing!" }, 400);

      const killCratesAdded = grantBonusCrates(user, BOSS_KILL_REWARD.crates_free);
      const killDustRes = awardActivityDust(user, BOSS_KILL_REWARD.dust, today);
      uBoss.kill_claimed = true;
      uBoss.boss_kills_claimed += 1;
      await saveUserOptimistic(env, user);
      if (killCratesAdded > 0) await recordLedger(env, { user, resource: "bonus_crates", delta: killCratesAdded, source: "boss_kill", refId: today });
      if (killDustRes.granted > 0) await recordLedger(env, { user, resource: "dust", delta: killDustRes.granted, source: "boss_kill", refId: today });

      return jsonWithCookie({
        ok: true,
        reward: { ...BOSS_KILL_REWARD, dust_granted: killDustRes.granted },
        boss: state,
        profile: await buildClientProfile(env, user),
      });
    }

    return jsonWithCookie({ error: "Unsupported boss action" }, 400);
  } catch (err) {
    const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
    return jsonWithCookie(
      { error: isConflict ? "Concurrent request detected, please retry" : `Boss error: ${err?.message || err}` },
      isConflict ? 409 : 500
    );
  }
}
