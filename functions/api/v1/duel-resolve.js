// POST /api/v1/duel-resolve —— 两段式动态变阵第 2 幕终局结算：激活 3 卡出战羁绊 + 暗招碰撞 + 总分制翻盘 + 奖励与擂台更新
import { MOD_MAP, publicMod } from "../_battle.js";
import { MATCH_TTL_MS, generateFlavorCopy, generateFlavorCopyZh, secretOrNull } from "../_shared.js";
import {
  buildClientProfile,
  jsonWithCookie,
  loadUserFromRequest,
  saveUserOptimistic,
  signJsonToken,
  verifyJsonToken,
} from "./_auth.js";
import { hydrateCards, toRevealCardObj } from "./_catalog.js";
import { tryQualifyReferral, upsertMissionProgress } from "./_oopbuy.js";
import { notifyDiscordHighlight } from "./_discord.js";
import { awardActivityDust, grantBonusCrates, recordLedger } from "./_economy.js";
import { TACTIC_MAP, buildBotSlabForLevel, evaluateSynergies, fightV3 } from "./_tactics.js";

export const DUEL_DAILY_DUST_CAP = 150;

export async function onRequestPost({ request, env, waitUntil }) {
  const secret = secretOrNull(env);
  if (!secret) return jsonWithCookie({ error: "Server is not configured" }, 500);
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);

  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const payload = await verifyJsonToken(body.stage2_token, secret);
  if (!payload || payload.v !== 4 || payload.stage !== 2 || payload.u !== user.id) {
    return jsonWithCookie({ error: "Invalid or expired stage 2 token" }, 400);
  }
  if (!payload.n || !payload.t || Date.now() - payload.t > MATCH_TTL_MS) {
    return jsonWithCookie({ error: "This duel expired — please deal a new one" }, 400);
  }

  const order23 = Array.isArray(body.order23) ? body.order23.map(Number) : [];
  if (
    order23.length !== 2 ||
    order23[0] === order23[1] ||
    !order23.every((id) => payload.p_rem.includes(id))
  ) {
    return jsonWithCookie({ error: "Pick 2 distinct cards for Bout 2 and Bout 3" }, 400);
  }

  // 防重放
  try {
    await env.DB.prepare(`INSERT INTO phase0_resolved (nonce) VALUES (?)`).bind(`a2:${payload.n}`).run();
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e && (e.message || e)))) {
      return jsonWithCookie({ error: "This duel was already resolved" }, 409);
    }
  }

  // 校验玩家第 2 幕暗招（若第 1 幕未交过暗招，可把 1 枚暗招压在 Bout 2 或 Bout 3）
  let pTac2 = null;
  let pTac3 = null;
  if (!payload.p_tac_used && body.tactic && TACTIC_MAP.has(body.tactic.id)) {
    const slot = Number(body.tactic.slot);
    if (slot === 2) pTac2 = body.tactic.id;
    else if (slot === 3) pTac3 = body.tactic.id;
  }

  const st2Row = await env.DB.prepare(`SELECT created_at FROM phase0_resolved WHERE nonce = ?`)
    .bind(`st2:${payload.n}`)
    .first();
  let st2Secret = null;
  if (st2Row && st2Row.created_at) {
    try {
      st2Secret = JSON.parse(st2Row.created_at);
    } catch {}
  }
  const botB2 = Number(st2Secret?.b_b2 ?? payload.b_b2);
  const botB3 = Number(st2Secret?.b_b3 ?? payload.b_b3);
  const botTac2 = st2Secret ? st2Secret.b_tac2 : payload.b_tac2;
  if (!botB2 || !botB3) {
    return jsonWithCookie({ error: "Server Stage 2 state missing or expired — please deal a new duel" }, 400);
  }

  const bTac2 = botTac2 && botTac2.slot === 2 ? botTac2.id : null;
  const bTac3 = botTac2 && botTac2.slot === 3 ? botTac2.id : null;

  const pIds = [payload.p_b1, order23[0], order23[1]];
  const bIds = [payload.b_b1, botB2, botB3];
  const hydrated = await hydrateCards([...pIds, ...bIds], env, request.url);

  const pCards = pIds.map((id) => hydrated.get(id));
  const bCards = bIds.map((id) => hydrated.get(id));

  // 计算双方最终 3 卡出战羁绊（作用于 Bout 2 & Bout 3！）
  const playerSynergies = evaluateSynergies(pCards);
  const botSynergies = evaluateSynergies(bCards);

  const mods = Array.isArray(payload.m) ? payload.m : [];
  const mod1 = mods[0] ? MOD_MAP.get(mods[0]) : null;
  const mod2 = mods[1] ? MOD_MAP.get(mods[1]) : null;
  const mod3 = mods[2] ? MOD_MAP.get(mods[2]) : null;

  const sim1 = payload.b1_sim;
  const pSlab2 = user.slabs[String(pCards[1].iid)] || null;
  const pSlab3 = user.slabs[String(pCards[2].iid)] || null;
  const sameSizeAttack = payload.same_size_attack === true;
  const sim2 = fightV3(pCards[1], bCards[1], mod2, {
    sameSizeAttack,
    tacticA: pTac2,
    tacticB: bTac2,
    synergiesA: playerSynergies,
    synergiesB: botSynergies,
    slabA: pSlab2,
    slabB: buildBotSlabForLevel(payload.bl, user.win_streak, pSlab2, bCards[1].iid),
  });
  const sim3 = fightV3(pCards[2], bCards[2], mod3, {
    sameSizeAttack,
    tacticA: pTac3,
    tacticB: bTac3,
    synergiesA: playerSynergies,
    synergiesB: botSynergies,
    slabA: pSlab3,
    slabB: buildBotSlabForLevel(payload.bl, user.win_streak, pSlab3, bCards[2].iid),
  });

  const sims = [sim1, sim2, sim3];
  const modObjs = [mod1, mod2, mod3];
  const rounds = [];
  let pPts = 0;
  let bPts = 0;
  let pWins = 0;
  let bWins = 0;
  let hasMutualKO = false;

  for (let i = 0; i < 3; i++) {
    const sim = sims[i];
    const pCard = pCards[i];
    const bCard = bCards[i];
    pPts += sim.pointsA;
    bPts += sim.pointsB;
    if (sim.aWins) pWins++;
    else bWins++;
    if (sim.isMutualKO) hasMutualKO = true;

    const slabKey = String(pCard.iid);
    if (sim.aWins && user.slabs[slabKey]) {
      user.slabs[slabKey].kills = (user.slabs[slabKey].kills || 0) + 1;
      if (bCard.iconic) user.slabs[slabKey].iconic_kills = (user.slabs[slabKey].iconic_kills || 0) + 1;
      user.slabs[slabKey].max_slain_cm = Math.max(
        Number(user.slabs[slabKey].max_slain_cm) || 0,
        Number(bCard.max_dim_cm) || 0
      );
    }

    rounds.push({
      slot: i + 1,
      modifier: modObjs[i] ? publicMod(modObjs[i]) : null,
      player: toRevealCardObj(pCard, user.slabs[slabKey], user.provenance[slabKey]),
      bot: toRevealCardObj(bCard),
      sim,
    });
  }

  // 总分制判定胜负（支持「孤注一掷」2 分翻盘；若同分则比 3 场净剩血量差）
  let matchWin;
  if (pPts !== bPts) {
    matchWin = pPts > bPts;
  } else {
    const netHpA = sims.reduce((s, x) => s + x.hpA, 0);
    const netHpB = sims.reduce((s, x) => s + x.hpB, 0);
    matchWin = netHpA !== netHpB ? netHpA > netHpB : pWins >= bWins;
  }

  // 高光选取（孤注一掷翻盘局加权最高！）
  let bestIdx = 0;
  let bestScore = -1;
  rounds.forEach((rd, idx) => {
    const sc =
      rd.player.fame +
      rd.bot.fame +
      (rd.sim.gap10 ? 1.5 : 0) +
      (rd.sim.ankleBreaker ? 1.2 : 0) +
      (rd.sim.boutValue >= 2 ? 2.0 : 0);
    if (sc > bestScore) {
      bestScore = sc;
      bestIdx = idx;
    }
  });
  const hi = rounds[bestIdx];
  const winner = hi.sim.aWins ? hi.player : hi.bot;
  const loser = hi.sim.aWins ? hi.bot : hi.player;
  let flavorCopy = generateFlavorCopy(winner, loser, hi.sim, "curated");
  let flavorCopyZh = generateFlavorCopyZh(winner, loser, hi.sim, "curated");
  if (hi.sim.boutValue >= 2) {
    flavorCopy = `🔥 DOUBLE STAKES (${hi.sim.boutValue} PTS)! ${flavorCopy}`;
    flavorCopyZh = `🔥 孤注一掷（${hi.sim.boutValue} 分翻盘局）！${flavorCopyZh}`;
  }

  user.total_duels += 1;
  user.duels_today += 1;
  let shieldSaved = false;
  if (matchWin) {
    user.total_wins += 1;
    user.win_streak += 1;
    user.loss_streak = 0;
  } else {
    user.loss_streak += 1;
    if (user.win_streak >= 2 && body.use_shield && (user.entitlements.streak_shields || 0) > 0) {
      user.entitlements.streak_shields -= 1;
      shieldSaved = true;
    } else {
      user.win_streak = 0;
    }
  }
  const rawDuelDust = matchWin ? 25 : 10;
  const usedDuelDust = Number(user.ref_daily.duel_dust_today) || 0;
  const modeAllowedDust = Math.max(0, Math.min(rawDuelDust, DUEL_DAILY_DUST_CAP - usedDuelDust));
  const dustRes = awardActivityDust(user, modeAllowedDust, user.crates_date);
  const awardedDuelDust = dustRes.granted;
  user.ref_daily.duel_dust_today = usedDuelDust + awardedDuelDust;

  let dailyCratesAwarded = 0;
  if (user.duels_today >= 3 && !user.duel_crate_claimed) {
    user.duel_crate_claimed = 1;
    dailyCratesAwarded = grantBonusCrates(user, 2);
  }

  // 双条件防刷拉新判定：须同时满足「新注册 Oopbuy + 完赛 1 局」才会给邀请人发奖
  const rawIp = (request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "0.0.0.0")
    .split(",")[0]
    .trim();
  const refRes = await tryQualifyReferral(env, user, rawIp);
  const referralTriggered = Boolean(refRes && refRes.rewarded);

  await saveUserOptimistic(env, user);
  if (awardedDuelDust > 0) {
    await recordLedger(env, { user, resource: "dust", delta: awardedDuelDust, source: "duel_resolve", refId: String(payload.n || "") });
  }
  if (dailyCratesAwarded > 0) {
    await recordLedger(env, { user, resource: "bonus_crates", delta: dailyCratesAwarded, source: "daily_duel_3", refId: user.crates_date });
  }

  // 同步推进任务中心「每日打满 3 局盲斗」进度（与自动发箱 100% 对齐不双发）
  await upsertMissionProgress(
    env,
    user.id,
    "daily_duel_3",
    user.duels_today,
    user.duel_crate_claimed ? "CLAIMED" : null,
    user.crates_date
  );

  // 持久化精简战斗历史（供「📜 战斗历史」随时回看最近 20 场完整 3 局对阵）
  try {
    const pickHistCard = (c) => ({
      iid: c.iid,
      short_title: c.short_title,
      tier: c.tier,
      iconic: Boolean(c.iconic),
      img_url: c.img_url,
      max_dim_cm: c.max_dim_cm,
      year_display: c.year_display,
      hp: c.hp,
      atk: c.atk,
      crit: c.crit,
    });
    const histSummary = {
      highlight_slot: bestIdx + 1,
      flavor_copy: flavorCopy,
      flavor_copy_zh: flavorCopyZh,
      player_synergies: playerSynergies,
      bot_synergies: botSynergies,
      rounds: rounds.map((rd) => ({
        slot: rd.slot,
        modifier: rd.modifier ? { id: rd.modifier.id, name: rd.modifier.name, name_zh: rd.modifier.name_zh } : null,
        player: pickHistCard(rd.player),
        bot: pickHistCard(rd.bot),
        sim: {
          aWins: rd.sim.aWins,
          isMutualKO: rd.sim.isMutualKO,
          endType: rd.sim.endType,
          roundsPlayed: rd.sim.roundsPlayed,
          hpA: rd.sim.hpA,
          maxA: rd.sim.maxA,
          hpB: rd.sim.hpB,
          maxB: rd.sim.maxB,
          atkA: rd.sim.atkA,
          atkB: rd.sim.atkB,
          sameSizeAttackA: rd.sim.sameSizeAttackA,
          sameSizeAttackB: rd.sim.sameSizeAttackB,
          boutValue: rd.sim.boutValue,
          tacticA: rd.sim.tacticA,
          tacticB: rd.sim.tacticB,
          modNullified: rd.sim.modNullified,
          ankleBreaker: rd.sim.ankleBreaker,
          log: rd.sim.log,
        },
      })),
    };
    await env.DB.prepare(
      `INSERT INTO duel_history (
        id, user_id, match_win, player_pts, bot_pts, bouts_won, bouts_lost,
        bot_level, challenge_code, summary_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        crypto.randomUUID(),
        user.id,
        matchWin ? 1 : 0,
        pPts,
        bPts,
        pWins,
        bWins,
        payload.bl || "curator",
        payload.ch || "",
        JSON.stringify(histSummary),
        Math.floor(Date.now() / 1000)
      )
      .run();
  } catch {}

  // 更新群聊攻守擂台 /r/{code}
  let challengeOutcome = null;
  if (payload.ch) {
    const row = await env.DB.prepare(
      `SELECT code, owner_tag, challengers, defended_wins, dethroned, dethroned_by, recent_log_json
       FROM shared_matches WHERE code = ?`
    )
      .bind(payload.ch)
      .first();
    if (row) {
      let recent = [];
      try { recent = JSON.parse(row.recent_log_json || "[]"); } catch {}
      recent.unshift({ tag: user.short_tag, win: matchWin, score: `${pPts}-${bPts}`, at: user.crates_date });
      recent = recent.slice(0, 5);
      const nextCh = (row.challengers || 0) + 1;
      const nextDef = matchWin ? row.defended_wins : (row.defended_wins || 0) + 1;
      const nextDeth = matchWin ? 1 : row.dethroned;
      const nextBy = matchWin ? user.short_tag : row.dethroned_by;
      await env.DB.prepare(
        `UPDATE shared_matches SET challengers = ?, defended_wins = ?, dethroned = ?, dethroned_by = ?, recent_log_json = ? WHERE code = ?`
      )
        .bind(nextCh, nextDef, nextDeth, nextBy, JSON.stringify(recent), row.code)
        .run();
      challengeOutcome = {
        code: row.code,
        owner_tag: row.owner_tag,
        dethroned_now: matchWin,
        defended_wins: nextDef,
        challengers: nextCh,
      };
      if (matchWin) {
        const who = user.oopbuy_name || user.short_tag;
        notifyDiscordHighlight(env, waitUntil, {
          type: "dethroned",
          title: `👑 ARENA CHAMPION DETHRONED! (/r/${row.code})`,
          description: `**${who}** just shattered **${row.owner_tag}**'s showcase (**${pPts}-${bPts}**) — ${flavorCopy}`,
          thumbnailUrl: hi.player.img_url,
        });
      }
    }
  }

  // 检测战后 3 秒神仙反杀装壳高光
  let slabSpotlight = null;
  const heroRound = rounds.find(
    (rd) =>
      rd.sim.aWins &&
      !user.slabs[String(rd.player.iid)] &&
      ((rd.player.tier === "N" && rd.bot.iconic) ||
        rd.sim.ankleBreaker === "A" ||
        rd.sim.boutValue >= 2 ||
        (matchWin && payload.bl === "archivist"))
  );
  if (heroRound) {
    const seqRow = await env.DB.prepare(`SELECT seq FROM slab_counter WHERE id = 1`).first();
    const nextSerial = ((seqRow && seqRow.seq) || 0) + 1;
    slabSpotlight = {
      iid: heroRound.player.iid,
      short_title: heroRound.player.short_title,
      img_url: heroRound.player.img_url,
      reason: heroRound.sim.boutValue >= 2
        ? "DOUBLE STAKES CLUTCH WINNER"
        : heroRound.player.tier === "N" && heroRound.bot.iconic
          ? "SOLOED AN ICONIC MASTERPIECE"
          : heroRound.sim.ankleBreaker === "A"
            ? "10× GIANT ANKLE-BREAKER"
            : "DEFEATED CHIEF ARCHIVIST",
      next_serial: `#${String(nextSerial).padStart(5, "0")}`,
      first_discount: !user.entitlements.first_slab_used,
    };
  }

  const activeDeck = user.showcase.slots[user.showcase.active || 0] || [];
  const shareToken = await signJsonToken(
    {
      u: user.id,
      tag: user.short_tag,
      pw: pPts,
      bw: bPts,
      mw: matchWin,
      hi: {
        p: hi.player.iid,
        b: hi.bot.iid,
        aWins: hi.sim.aWins,
        mko: hi.sim.isMutualKO,
        hpA: hi.sim.hpA,
        hpB: hi.sim.hpB,
        mod: hi.modifier ? hi.modifier.id : "",
      },
      fl: flavorCopy,
      flz: flavorCopyZh,
      gd: activeDeck,
      deth: challengeOutcome && challengeOutcome.dethroned_now ? challengeOutcome.owner_tag : "",
      t: Date.now(),
    },
    secret
  );

  return jsonWithCookie({
    player_wins: pPts,
    bot_wins: bPts,
    bouts_won: pWins,
    bouts_lost: bWins,
    match_win: matchWin,
    has_mutual_ko: hasMutualKO,
    highlight_slot: bestIdx + 1,
    flavor_copy: flavorCopy,
    flavor_copy_zh: flavorCopyZh,
    bot_level: payload.bl,
    player_synergies: playerSynergies,
    bot_synergies: botSynergies,
    daily_crates_awarded: dailyCratesAwarded,
    dust_reward: awardedDuelDust,
    duel_dust_today: user.ref_daily.duel_dust_today,
    duel_dust_cap: DUEL_DAILY_DUST_CAP,
    duel_dust_capped: awardedDuelDust < rawDuelDust,
    shield_saved: shieldSaved,
    referral_triggered: referralTriggered,
    prompt_oopbuy_bind: !user.oopbuy_uid && user.total_duels === 1,
    challenge_outcome: challengeOutcome,
    slab_spotlight: slabSpotlight,
    share_token: shareToken,
    rounds,
    profile: await buildClientProfile(env, user),
  });
}
