// POST /api/v1/duel-deal —— 深度博弈 2.0（第 1 幕发牌）：从 10 卡展柜抽 5 张 + 全开 3 展台词条 + 3 卡羁绊 + 4 暗招 + 锁死 Bot Act 1 先锋计划
import { BOT_LEVELS } from "../_bots.js";
import { MOD_MAP, drawMods, publicMod, selfHighlight } from "../_battle.js";
import { secretOrNull } from "../_shared.js";
import { jsonWithCookie, loadUserFromRequest, signJsonToken } from "./_auth.js";
import { drawBotHandV1, getCard, hydrateCards, toPublicCardObj, toRevealCardObj, validateShowcase } from "./_catalog.js";
import { SYNERGIES, TACTICS, planBotAct1 } from "./_tactics.js";

function sample5(iids) {
  const arr = [...iids];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, 5);
}

export async function onRequestPost({ request, env }) {
  const secret = secretOrNull(env);
  if (!secret) return jsonWithCookie({ error: "Server is not configured" }, 500);
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);

  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const challengeCode = String(body.challenge_code || "").trim().toUpperCase().slice(0, 12);

  const activeIdx = user.showcase.active || 0;
  const deck = user.showcase.slots[activeIdx] || [];
  const deckCheck = validateShowcase(deck, user.bitmap);

  let botHand = null;
  let challengeMeta = null;
  if (challengeCode) {
    const row = await env.DB.prepare(
      `SELECT code, owner_id, owner_tag, payload_json, challengers, defended_wins, dethroned, dethroned_by
       FROM shared_matches WHERE code = ?`
    )
      .bind(challengeCode)
      .first();
    if (row) {
      try {
        const p = JSON.parse(row.payload_json);
        const ghostDeck = Array.isArray(p.ghost_deck) ? p.ghost_deck.map(Number).filter((id) => getCard(id)) : [];
        if (ghostDeck.length >= 5) {
          botHand = sample5(ghostDeck).map((id) => getCard(id));
          challengeMeta = {
            code: row.code,
            owner_tag: row.owner_tag,
            defended_wins: row.defended_wins,
            dethroned: Boolean(row.dethroned),
            dethroned_by: row.dethroned_by,
          };
        }
      } catch {}
    }
  }

  // 常规盲斗要求先配齐 10 张出战展柜；若是通过好友 /r/:code 攻守擂台卡片踢馆进入，0 卡新朋友自动借用 5 张博物馆公开展柜 3 秒直接开打！
  let loanerUsed = false;
  let playerHand;
  let used;
  if (deckCheck.ok) {
    const playerIds = sample5(deck);
    playerHand = playerIds.map((id) => getCard(id));
    used = new Set(playerIds);
  } else if (challengeMeta) {
    loanerUsed = true;
    const excludeBot = new Set((botHand || []).map((c) => c.iid));
    playerHand = drawBotHandV1(excludeBot);
    used = new Set(playerHand.map((c) => c.iid));
  } else {
    return jsonWithCookie({ error: deckCheck.error, code: "SHOWCASE_NOT_READY" }, 400);
  }

  if (!botHand) {
    botHand = drawBotHandV1(used);
  }

  const duelIdx = user.total_duels + 1;
  // 从第 1 局起直接全开 3 展台词条 + 羁绊 + 暗招 + 两段变阵，第一把就拉满深度！
  const mods = drawMods();

  let level = "curator";
  if (!challengeMeta) {
    if (duelIdx === 1 || user.loss_streak >= 2) level = "intern";
    else if (user.win_streak >= 2) level = "archivist";
  }

  const act1 = planBotAct1(level, playerHand, botHand, mods);
  const botBannedIid = playerHand[act1.banIdx].internal_id;
  const matchNonce = crypto.randomUUID();

  // CC-06：将未揭晓的 Bot 第 1 幕出牌与暗招预案留在服务端数据库，客户端 stage1_token 仅携带当前阶段允许公开的信息与对局编号
  await env.DB.prepare(`INSERT OR REPLACE INTO phase0_resolved (nonce, created_at) VALUES (?, ?)`)
    .bind(`st1:${matchNonce}`, JSON.stringify({ a1: act1.act1Plans }))
    .run();

  const stage1Token = await signJsonToken(
    {
      v: 4,
      stage: 1,
      same_size_attack: true,
      u: user.id,
      d: duelIdx,
      p: playerHand.map((c) => c.iid),
      b: botHand.map((c) => c.iid),
      bb: botBannedIid,
      bl: level,
      m: mods,
      ch: challengeMeta ? challengeMeta.code : "",
      n: matchNonce,
      t: Date.now(),
    },
    secret
  );

  const hydrated = await hydrateCards(
    [...playerHand.map((c) => c.iid), ...botHand.map((c) => c.iid)],
    env,
    request.url
  );

  const decorate = (c, onOpponent) => {
    const full = hydrated.get(c.iid);
    const modHl = mods.map((id) => selfHighlight(MOD_MAP.get(id), c, onOpponent));
    if (!onOpponent) {
      // 我方自己的展柜藏品直接亮出真实三围（HP / ATK / CRIT）与稀有度，做到“知己再推理对手”
      return {
        ...toRevealCardObj(full, user.slabs[String(c.iid)] || null, user.provenance[String(c.iid)] || null),
        mod_hl: modHl,
      };
    }
    return toPublicCardObj(full, { mod_hl: modHl, slab: null });
  };

  return jsonWithCookie({
    duel_idx: duelIdx,
    stage1_token: stage1Token,
    loaner_used: loanerUsed,
    same_size_attack: true,
    modifiers: mods.map((id, i) => ({ bout: i + 1, ...publicMod(MOD_MAP.get(id)) })),
    tactics: TACTICS,
    synergies: SYNERGIES,
    bot: challengeMeta
      ? {
          level,
          name: `Ghost Showcase ${challengeMeta.owner_tag}`,
          name_zh: `幽灵擂主 ${challengeMeta.owner_tag}`,
          blurb: `Defended ${challengeMeta.defended_wins} wins — adapt after Bout 1 to dethrone!`,
          blurb_zh: `已守擂 ${challengeMeta.defended_wins} 场——第 1 场亮牌后临场变阵撞翻它！`,
        }
      : {
          level,
          name: BOT_LEVELS[level].en,
          name_zh: BOT_LEVELS[level].zh,
          blurb: BOT_LEVELS[level].blurbEn,
          blurb_zh: BOT_LEVELS[level].blurbZh,
        },
    challenge: challengeMeta,
    bot_banned_iid: botBannedIid,
    player_hand: playerHand.map((c) => decorate(c, false)),
    bot_hand: botHand.map((c) => decorate(c, true)),
  });
}
