// GET/POST /api/v1/cup —— 🏆 V1.4 每周/周末主题规则杯赛（4大轮换主题 + 新手自动补租借卡 + 独立杯赛天梯 + 3胜送木箱）
import {
  buildClientProfile,
  jsonWithCookie,
  loadUserFromRequest,
  saveUserOptimistic,
} from "./_auth.js";
import { siteWeek } from "./_calendar.js";
import { getAllCards, getCard, hydrateCards, ownedIds, toRevealCardObj } from "./_catalog.js";
import { awardActivityDust, grantBonusCrates, recordLedger } from "./_economy.js";
import { evaluateSynergies, fightV3 } from "./_tactics.js";
import {
  CUP_DAILY_PLAY_LIMIT,
  CUP_MILESTONE_REWARD,
  CUP_WEEKLY_WIN_MILESTONE,
  buildCupProfile,
  getWeeklyCupTheme,
} from "./_cup_config.js";

function normalizeUserCup(user, week, today) {
  const raw = (user.entitlements && typeof user.entitlements.cup === "object" && user.entitlements.cup) || {};
  const sameWeek = String(raw.week || "") === week;
  const sameDay = String(raw.day || "") === today;
  user.entitlements.cup = {
    week,
    day: today,
    plays_today: sameDay ? Math.max(0, Number(raw.plays_today) || 0) : 0,
    wins_week: sameWeek ? Math.max(0, Number(raw.wins_week) || 0) : 0,
    milestone_claimed: sameWeek ? Boolean(raw.milestone_claimed) : false,
  };
  return user.entitlements.cup;
}

function pickRandomDistinct(pool, count, excludeSet) {
  const out = [];
  const src = pool.filter((c) => !excludeSet.has(c.iid));
  const arr = [...(src.length >= count ? src : pool)].sort(() => Math.random() - 0.5);
  for (const c of arr) {
    if (out.length >= count) break;
    if (!excludeSet.has(c.iid)) {
      excludeSet.add(c.iid);
      out.push(c);
    }
  }
  return out;
}

async function queryCupLeaderboard(env, week) {
  const { results } = await env.DB.prepare(
    `SELECT user_id, display_name, oopbuy_bound, wins, losses, points, best_streak
     FROM cup_entries
     WHERE cup_key = ?
     ORDER BY points DESC, wins DESC, updated_at ASC
     LIMIT 20`
  )
    .bind(week)
    .all();

  return (results || []).map((r, idx) => ({
    rank: idx + 1,
    user_id: r.user_id,
    display_name: r.display_name,
    oopbuy_bound: Boolean(r.oopbuy_bound),
    wins: Number(r.wins || 0),
    losses: Number(r.losses || 0),
    points: Number(r.points || 0),
    best_streak: Number(r.best_streak || 0),
  }));
}

export async function onRequestGet({ request, env }) {
  try {
    if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
    const user = await loadUserFromRequest(request, env);
    const today = user.crates_date;
    const week = siteWeek(today);
    const theme = getWeeklyCupTheme(week);

    let eligibleCount = 0;
    if (user) {
      const ids = ownedIds(user.bitmap);
      eligibleCount = ids.map((id) => getCard(id)).filter((c) => c && theme.test(c)).length;
    }

    const standings = await queryCupLeaderboard(env, week);
    return jsonWithCookie({
      ok: true,
      cup: {
        week,
        theme: {
          id: theme.id,
          icon: theme.icon,
          name_zh: theme.name_zh,
          name_en: theme.name_en,
          desc_zh: theme.desc_zh,
          desc_en: theme.desc_en,
        },
        eligible_owned_count: eligibleCount,
        fair_play_standardized: true,
        milestone_reward: CUP_MILESTONE_REWARD,
        standings,
      },
      my_cup: user ? buildCupProfile(user.entitlements, week, today) : null,
    });
  } catch (err) {
    return jsonWithCookie({ error: `Cup load failed: ${err?.message || err}` }, 500);
  }
}

export async function onRequestPost({ request, env }) {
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
    const week = siteWeek(today);
    const theme = getWeeklyCupTheme(week);
    const uCup = normalizeUserCup(user, week, today);

    // 1. 立即开打 1 局本周主题杯赛（从己方符合主题的馆藏中选 3 张，不足自动配发主题租借卡）
    if (action === "play") {
      if (uCup.plays_today >= CUP_DAILY_PLAY_LIMIT) {
        return jsonWithCookie({ error: "All 5 daily Theme Cup matches completed (resets 00:00 UTC+8)", code: "CUP_DAILY_LIMIT" }, 409);
      }

      const allMatching = getAllCards().filter((c) => theme.test(c));
      const ownedMatching = ownedIds(user.bitmap)
        .map((id) => getCard(id))
        .filter((c) => c && theme.test(c));

      const used = new Set();
      let playerCards = pickRandomDistinct(ownedMatching, Math.min(3, ownedMatching.length), used);
      const loanerCount = Math.max(0, 3 - playerCards.length);
      if (loanerCount > 0) {
        playerCards = [...playerCards, ...pickRandomDistinct(allMatching, loanerCount, used)];
      }
      const oppCards = pickRandomDistinct(allMatching, 3, used);

      const hydrated = await hydrateCards(
        [...playerCards.map((c) => c.iid), ...oppCards.map((c) => c.iid)],
        env,
        request.url
      );

      const pSyns = evaluateSynergies(playerCards);
      const oSyns = evaluateSynergies(oppCards);

      let pWins = 0;
      let oWins = 0;
      const bouts = [];
      for (let i = 0; i < 3; i++) {
        const sim = fightV3(playerCards[i], oppCards[i], null, {
          synergiesA: i >= 1 ? pSyns : [],
          synergiesB: i >= 1 ? oSyns : [],
        });
        if (sim.aWins) pWins++;
        else oWins++;
        bouts.push({
          slot: i + 1,
          player: toRevealCardObj(hydrated.get(playerCards[i].iid) || playerCards[i]),
          opp: toRevealCardObj(hydrated.get(oppCards[i].iid) || oppCards[i]),
          sim,
        });
      }

      const matchWin = pWins > oWins;
      const ptsGain = matchWin ? 3 : 1;
      const dustGain = matchWin ? 35 : 15;
      const dispName = user.oopbuy_name || user.short_tag;
      const nowSec = Math.floor(Date.now() / 1000);

      // 更新杯赛周榜（原子 upsert）
      const prev = await env.DB.prepare(`SELECT * FROM cup_entries WHERE cup_key = ? AND user_id = ?`)
        .bind(week, user.id)
        .first();
      if (prev) {
        const nextStreak = matchWin ? Number(prev.cur_streak || 0) + 1 : 0;
        const bestStreak = Math.max(Number(prev.best_streak || 0), nextStreak);
        await env.DB.prepare(
          `UPDATE cup_entries
           SET display_name = ?, oopbuy_bound = ?,
               wins = wins + ?, losses = losses + ?, points = points + ?,
               cur_streak = ?, best_streak = ?, updated_at = ?
           WHERE cup_key = ? AND user_id = ?`
        )
          .bind(dispName, user.oopbuy_uid ? 1 : 0, matchWin ? 1 : 0, matchWin ? 0 : 1, ptsGain, nextStreak, bestStreak, nowSec, week, user.id)
          .run();
      } else {
        await env.DB.prepare(
          `INSERT INTO cup_entries (cup_key, user_id, display_name, oopbuy_bound, wins, losses, points, best_streak, cur_streak, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(week, user.id, dispName, user.oopbuy_uid ? 1 : 0, matchWin ? 1 : 0, matchWin ? 0 : 1, ptsGain, matchWin ? 1 : 0, matchWin ? 1 : 0, nowSec)
          .run();
      }

      uCup.plays_today += 1;
      if (matchWin) uCup.wins_week += 1;
      const cupDustRes = awardActivityDust(user, dustGain, today);
      await saveUserOptimistic(env, user);
      if (cupDustRes.granted > 0) {
        await recordLedger(env, { user, resource: "dust", delta: cupDustRes.granted, source: "theme_cup", refId: week });
      }

      const standings = await queryCupLeaderboard(env, week);
      return jsonWithCookie({
        ok: true,
        fair_play_standardized: true,
        match_win: matchWin,
        player_wins: pWins,
        opp_wins: oWins,
        points_gained: ptsGain,
        dust_gained: cupDustRes.granted,
        loaner_used: loanerCount,
        bouts,
        standings,
        profile: await buildClientProfile(env, user),
      });
    }

    // 2. 领取每周 3 胜杯赛宝箱（+1 永久奖励木箱 + 80 金粉）
    if (action === "claim_reward") {
      if (uCup.milestone_claimed) {
        return jsonWithCookie({ error: "Weekly Cup milestone already claimed" }, 409);
      }
      if (uCup.wins_week < CUP_WEEKLY_WIN_MILESTONE) {
        return jsonWithCookie({ error: `Win ${CUP_WEEKLY_WIN_MILESTONE} Theme Cup matches this week first` }, 400);
      }
      const cupCratesAdded = grantBonusCrates(user, CUP_MILESTONE_REWARD.crates_free);
      user.dust = Math.max(0, Number(user.dust) || 0) + CUP_MILESTONE_REWARD.dust;
      uCup.milestone_claimed = true;
      await saveUserOptimistic(env, user);
      if (cupCratesAdded > 0) await recordLedger(env, { user, resource: "bonus_crates", delta: cupCratesAdded, source: "cup_milestone", refId: week });
      await recordLedger(env, { user, resource: "dust", delta: CUP_MILESTONE_REWARD.dust, source: "cup_milestone", refId: week });

      return jsonWithCookie({
        ok: true,
        reward: CUP_MILESTONE_REWARD,
        profile: await buildClientProfile(env, user),
      });
    }

    return jsonWithCookie({ error: "Unsupported cup action" }, 400);
  } catch (err) {
    const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
    return jsonWithCookie(
      { error: isConflict ? "Concurrent request detected, please retry" : `Cup error: ${err?.message || err}` },
      isConflict ? 409 : 500
    );
  }
}
