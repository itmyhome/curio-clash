import { MATCH_TTL_MS, MOD_MAP, fightV2, generateFlavorCopy, generateFlavorCopyZh, getCard, publicMod, secretOrNull, signPayload, verifyPayload } from "./_shared.js";

function revealCard(c) {
  return {
    iid: c.internal_id,
    object_id: c.object_id,
    short_title: c.short_title,
    year_display: c.year_display,
    department: c.department,
    max_dim_cm: c.max_dim_cm,
    credit_line: c.credit_line,
    hp: c.hp,
    atk: c.atk,
    crit: c.crit,
    tier: c.tier,
    iconic: c.iconic,
    fame: c.fame,
  };
}

export async function onRequestPost({ request, env }) {
  const secret = secretOrNull(env);
  if (!secret) return Response.json({ error: "Server is not configured" }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const payload = await verifyPayload(body.token, secret);
  if (!payload) return Response.json({ error: "Invalid match token" }, { status: 400 });
  // 旧版 token（v1 规则 / 没有 n、t），或已超时：让客户端重新发一局
  if (payload.v !== 2 || !payload.n || !payload.t || Date.now() - payload.t > MATCH_TTL_MS) {
    return Response.json({ error: "This duel expired — please deal a new one" }, { status: 400 });
  }

  const banOppIid = Number(body.ban_opp_iid);
  const order = Array.isArray(body.order) ? body.order.map(Number) : [];

  const validPlayer = payload.p.filter((id) => id !== payload.bb);
  if (!payload.b.includes(banOppIid)) {
    return Response.json({ error: "Invalid opponent ban" }, { status: 400 });
  }
  if (order.length !== 3 || new Set(order).size !== 3 || !order.every((id) => validPlayer.includes(id))) {
    return Response.json({ error: "Invalid card order" }, { status: 400 });
  }

  // 一次性：同一个 token 只能结算一次（防止重放换 ban/顺序找必胜组合，也防止日志被刷）
  // 只有“违反唯一约束”才判重放；表不存在等其它错误只记日志、放行，避免漏跑迁移时把游戏搞挂
  if (env.DB) {
    try {
      await env.DB.prepare(`INSERT INTO phase0_resolved (nonce) VALUES (?)`).bind(payload.n).run();
    } catch (e) {
      if (/UNIQUE|constraint/i.test(String(e && (e.message || e)))) {
        return Response.json({ error: "This duel was already played" }, { status: 409 });
      }
      console.error("phase0_resolved insert failed (migration missing?):", e);
    }
  }

  // Bot 阵容在发牌时已锁定：按玩家 ban 掉的是 Bot 第几张取对应的一套
  const botLineup = payload.bp[payload.b.indexOf(banOppIid)];
  const mods = (payload.m || []).map((id) => MOD_MAP.get(id));

  const rounds = [];
  let pWins = 0;
  let bWins = 0;
  let hasMutualKO = false;

  for (let i = 0; i < 3; i++) {
    const pCard = getCard(order[i]);
    const bCard = getCard(botLineup[i]);
    const mod = mods[i] || null;
    const sim = fightV2(pCard, bCard, mod);
    if (sim.aWins) pWins++;
    else bWins++;
    if (sim.isMutualKO) hasMutualKO = true;
    rounds.push({
      slot: i + 1,
      modifier: mod ? publicMod(mod) : null,
      player: revealCard(pCard),
      bot: revealCard(bCard),
      sim,
    });
  }

  // C 位选取：Fame 之和最高（10 倍体量差触发时额外加权）
  let bestIdx = 0;
  let bestScore = -1;
  rounds.forEach((rd, idx) => {
    const score = rd.player.fame + rd.bot.fame + (rd.sim.gap10 ? 1.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });

  const hi = rounds[bestIdx];
  const winner = hi.sim.aWins ? hi.player : hi.bot;
  const loser = hi.sim.aWins ? hi.bot : hi.player;
  const flavorCopy = generateFlavorCopy(winner, loser, hi.sim, payload.cv);
  const flavorCopyZh = generateFlavorCopyZh(winner, loser, hi.sim, payload.cv);

  // 自动判定对撞主分组：N-N / N-Iconic / Iconic-Iconic / Other
  let matchType = "Other";
  if (hi.player.iconic && hi.bot.iconic) matchType = "Iconic-Iconic";
  else if ((hi.player.iconic && hi.bot.tier === "N") || (hi.bot.iconic && hi.player.tier === "N")) matchType = "N-Iconic";
  else if (hi.player.tier === "N" && hi.bot.tier === "N") matchType = "N-N";

  // 日志：每局一行（phase0_logs）+ 每个 Bout 一行（phase0_bouts）。
  // 还没跑 migrations/0003 时新字段 / 新表不存在：退回只写旧字段，游戏照常进行。
  const lang = body.lang === "zh" ? "zh" : "en";
  const modHitsPlayer = rounds.filter((rd) => rd.modifier && !rd.modifier.penalty && rd.sim.modHitA).length;
  const modHitsBot = rounds.filter((rd) => rd.modifier && !rd.modifier.penalty && rd.sim.modHitB).length;
  let logId = null;
  if (env.DB) {
    const base = [payload.s, payload.d, payload.g, payload.cv, matchType, hasMutualKO ? 1 : 0];
    const v2 = ["v2", lang, (payload.m || []).join(","), payload.p.join(","), payload.b.join(","),
      payload.bb, banOppIid, pWins, bWins, pWins > bWins ? 1 : 0, modHitsPlayer, modHitsBot];
    const baseCols = "session_id, duel_idx, group_type, copy_variant, match_type, has_mutual_ko";
    const v2Cols = "rules_ver, lang, mods, player_hand, bot_hand, bot_ban_iid, player_ban_iid, player_wins, bot_wins, match_win, mod_hits_player, mod_hits_bot";
    // 从字段最全的写法往下试：迁移 0005（bot_level）→ 0003（v2 字段）→ 只有旧字段
    const attempts = [
      [`${baseCols}, ${v2Cols}, bot_level`, [...base, ...v2, payload.bl || ""]],
      [`${baseCols}, ${v2Cols}`, [...base, ...v2]],
      [baseCols, base],
    ];
    for (const [cols, vals] of attempts) {
      try {
        const ins = await env.DB.prepare(
          `INSERT INTO phase0_logs (${cols}) VALUES (${vals.map(() => "?").join(", ")})`
        ).bind(...vals).run();
        logId = ins.meta?.last_row_id || null;
        break;
      } catch (e) {
        console.error(`phase0_logs insert failed (${cols.split(",").length} cols), trying fewer (migration missing?):`, e);
      }
    }

    if (logId) {
      const available = validPlayer.map(getCard);
      try {
        await env.DB.batch(rounds.map((rd, i) => {
          const mod = mods[i];
          const availHits = mod && mod.kind === "self" ? available.filter((c) => mod.cond(c)).length : null;
          return env.DB.prepare(
            `INSERT INTO phase0_bouts (log_id, session_id, duel_idx, slot, mod_id, player_iid, bot_iid,
               player_tier, bot_tier, player_size_cls, bot_size_cls, mod_hit_player, mod_hit_bot, player_avail_hits,
               player_win, end_type, rounds, ankle_breaker, first_strike_kos, hp_player, hp_bot)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).bind(
            logId, payload.s, payload.d, rd.slot, mod ? mod.id : "", rd.player.iid, rd.bot.iid,
            rd.player.tier, rd.bot.tier, getCard(rd.player.iid).size_cls, getCard(rd.bot.iid).size_cls,
            rd.sim.modHitA ? 1 : 0, rd.sim.modHitB ? 1 : 0, availHits,
            rd.sim.aWins ? 1 : 0, rd.sim.endType, rd.sim.roundsPlayed,
            rd.sim.ankleBreaker === "A" ? "player" : rd.sim.ankleBreaker === "B" ? "bot" : "",
            rd.sim.firstStrikeKOs, rd.sim.hpA, rd.sim.hpB
          );
        }));
      } catch (e) {
        console.error("phase0_bouts insert failed (migration 0003 missing?):", e);
      }
    }
  }

  const logToken = await signPayload({ log_id: logId, s: payload.s }, secret);

  return Response.json({
    bot_level: payload.bl || "curator",
    player_wins: pWins,
    bot_wins: bWins,
    match_win: pWins > bWins,
    has_mutual_ko: hasMutualKO,
    highlight_slot: bestIdx + 1,
    flavor_copy: flavorCopy,
    flavor_copy_zh: flavorCopyZh,
    match_type: matchType,
    log_token: logToken,
    rounds,
  });
}