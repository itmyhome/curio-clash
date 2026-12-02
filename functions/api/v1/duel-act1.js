// POST /api/v1/duel-act1 —— 两段式动态变阵第 1 幕：结算 Bout 1 先锋战，揭示对手底牌与暗招状态，签发 stage2_token
import { MOD_MAP, publicMod } from "../_battle.js";
import { MATCH_TTL_MS, secretOrNull } from "../_shared.js";
import { jsonWithCookie, loadUserFromRequest, signJsonToken, verifyJsonToken } from "./_auth.js";
import { getCard, hydrateCards, toRevealCardObj } from "./_catalog.js";
import { TACTIC_MAP, buildBotSlabForLevel, fightV3, planBotAct2 } from "./_tactics.js";

export async function onRequestPost({ request, env }) {
  const secret = secretOrNull(env);
  if (!secret) return jsonWithCookie({ error: "Server is not configured" }, 500);
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);

  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const payload = await verifyJsonToken(body.stage1_token, secret);
  if (!payload || payload.v !== 4 || payload.stage !== 1 || payload.u !== user.id) {
    return jsonWithCookie({ error: "Invalid or expired stage 1 token" }, 400);
  }
  if (!payload.n || !payload.t || Date.now() - payload.t > MATCH_TTL_MS) {
    return jsonWithCookie({ error: "Duel expired — deal a new one" }, 400);
  }

  const banOppIid = Number(body.ban_opp_iid);
  const bout1Iid = Number(body.bout1_iid);
  const validPlayer = payload.p.filter((id) => id !== payload.bb);
  const oppBanPos = payload.b.indexOf(banOppIid);
  if (oppBanPos < 0) return jsonWithCookie({ error: "Invalid opponent ban" }, 400);
  if (!validPlayer.includes(bout1Iid)) return jsonWithCookie({ error: "Invalid Bout 1 vanguard card" }, 400);

  // 防止重复结算 Act 1 刷看对手底牌（写入 phase0_resolved 一次性锁死）
  try {
    await env.DB.prepare(`INSERT INTO phase0_resolved (nonce) VALUES (?)`).bind(`a1:${payload.n}`).run();
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e && (e.message || e)))) {
      return jsonWithCookie({ error: "Bout 1 already resolved" }, 409);
    }
  }

  const pTactic = body.tactic_id && TACTIC_MAP.has(body.tactic_id) ? body.tactic_id : null;
  const st1Row = await env.DB.prepare(`SELECT created_at FROM phase0_resolved WHERE nonce = ?`)
    .bind(`st1:${payload.n}`)
    .first();
  let a1Plans = payload.a1 || null;
  if (st1Row && st1Row.created_at) {
    try {
      a1Plans = JSON.parse(st1Row.created_at).a1;
    } catch {}
  }
  if (!Array.isArray(a1Plans) || !a1Plans[oppBanPos]) {
    return jsonWithCookie({ error: "Server duel state missing or expired — please deal a new duel" }, 400);
  }
  const botAct1 = a1Plans[oppBanPos];
  const botBout1Iid = botAct1.bout1_iid;
  const bTactic = botAct1.tactic || null;

  const mods = Array.isArray(payload.m) ? payload.m : [];
  const mod1 = mods[0] ? MOD_MAP.get(mods[0]) : null;
  const hydrated = await hydrateCards([bout1Iid, botBout1Iid], env, request.url);
  const pCard1 = hydrated.get(bout1Iid);
  const bCard1 = hydrated.get(botBout1Iid);

  const pSlab1 = user.slabs[String(pCard1.iid)] || null;
  const sameSizeAttack = payload.same_size_attack === true;
  const sim1 = fightV3(pCard1, bCard1, mod1, {
    sameSizeAttack,
    tacticA: pTactic,
    tacticB: bTactic,
    slabA: pSlab1,
    slabB: buildBotSlabForLevel(payload.bl, user.win_streak, pSlab1, bCard1.iid),
  });

  // Bot 根据 Bout 1 公开结果，立即预锁定自己的 Bout 2 & Bout 3 变阵与剩余暗招（绝不偷看玩家后手！）
  const botRemain3Ids = payload.b.filter((id) => id !== banOppIid && id !== botBout1Iid);
  const botAct2 = planBotAct2(
    payload.bl,
    botRemain3Ids.map((id) => getCard(id)),
    getCard(botBout1Iid),
    mods,
    Boolean(bTactic),
    sim1.pointsB,
    sim1.pointsA
  );

  const act2Nonce = crypto.randomUUID();
  // CC-06：Bot 在第 2、3 场的变阵顺序与后手暗招仅保存在服务端，绝不下发至客户端 stage2_token
  await env.DB.prepare(`INSERT OR REPLACE INTO phase0_resolved (nonce, created_at) VALUES (?, ?)`)
    .bind(
      `st2:${act2Nonce}`,
      JSON.stringify({
        b_b2: botAct2.bout2_iid,
        b_b3: botAct2.bout3_iid,
        b_tac2: botAct2.tactic,
      })
    )
    .run();

  const stage2Token = await signJsonToken(
    {
      v: 4,
      stage: 2,
      same_size_attack: sameSizeAttack,
      u: user.id,
      d: payload.d,
      m: mods,
      bl: payload.bl,
      ch: payload.ch,
      // 玩家状态
      p_b1: bout1Iid,
      p_rem: validPlayer.filter((id) => id !== bout1Iid),
      p_tac_used: Boolean(pTactic),
      // Bot 已公开的第 1 场先锋卡与已定格摘要
      b_b1: botBout1Iid,
      b1_sim: sim1,
      n: act2Nonce,
      t: Date.now(),
    },
    secret
  );

  const slabKey = String(pCard1.iid);
  return jsonWithCookie({
    ok: true,
    stage2_token: stage2Token,
    bout1: {
      slot: 1,
      modifier: mod1 ? publicMod(mod1) : null,
      player: toRevealCardObj(pCard1, user.slabs[slabKey], user.provenance[slabKey]),
      bot: toRevealCardObj(bCard1),
      sim: sim1,
    },
    player_tactic_used: Boolean(pTactic),
    bot_tactic_used: Boolean(bTactic),
    bot_bout1_iid: botBout1Iid,
    score: { player: sim1.pointsA, bot: sim1.pointsB },
  });
}
