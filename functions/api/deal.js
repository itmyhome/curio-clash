import { BOT_LEVELS, chooseLevel, planBot } from "./_bots.js";
import {
  MODS_FROM_DUEL,
  MOD_MAP,
  drawHand,
  drawMods,
  getDuelConfig,
  publicMod,
  secretOrNull,
  selfHighlight,
  signPayload,
  toPublicCard,
} from "./_shared.js";

// 对局流程（总案 v2）：双方各抽 5 张 → 第 3 局起公布 3 个展台词条 → 各 ban 对手 1 张 → 剩 4 张选 3 张排到 Bout 1/2/3。
// Bot 的 ban、4 选 3 和站位在发牌时就全部算好、锁进签名 token（绝不后手读牌）：
// 玩家可能 ban 掉 Bot 5 张里的任意一张，所以 5 种情况各存一套出战阵容。
// Bot 分 3 档（见 _bots.js），按这名测试者最近 2 局的胜负选：连输兜底、连赢上 Boss。

async function lastTwoWins(env, sessionId) {
  if (!env.DB) return [];
  try {
    const { results } = await env.DB.prepare(
      `SELECT match_win FROM phase0_logs WHERE session_id = ? AND rules_ver = 'v2' ORDER BY id DESC LIMIT 2`
    ).bind(sessionId).all();
    return (results || []).map((r) => (r.match_win ? 1 : 0));
  } catch (e) {
    console.error("lastTwoWins query failed:", e);
    return [];
  }
}
export async function onRequestPost({ request, env }) {
  const secret = secretOrNull(env);
  if (!secret) return Response.json({ error: "Server is not configured" }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const sessionId = String(body.session_id || "").slice(0, 64) || crypto.randomUUID();
  const duelIdx = Math.max(1, parseInt(body.duel_idx || "1", 10));

  const { group_type, copy_variant } = getDuelConfig(sessionId, duelIdx);
  const used = new Set();
  const playerHand = drawHand(group_type === "skewed", used);
  const botHand = drawHand(group_type === "skewed", used);
  const mods = duelIdx >= MODS_FROM_DUEL ? drawMods() : [];

  const level = chooseLevel(duelIdx, await lastTwoWins(env, sessionId));
  const plan = planBot(level, playerHand, botHand, mods);
  const botBannedIid = playerHand[plan.banIdx].internal_id;
  // bp[i] = 玩家 ban 掉 Bot 第 i 张时，Bot 在 Bout 1/2/3 派出的卡
  const botPlans = plan.plans.map((cards) => cards.map((c) => c.internal_id));

  const token = await signPayload(
    {
      v: 2,
      s: sessionId,
      d: duelIdx,
      g: group_type,
      cv: copy_variant,
      p: playerHand.map((c) => c.internal_id),
      b: botHand.map((c) => c.internal_id),
      bb: botBannedIid,
      bp: botPlans,
      bl: level,
      m: mods,
      n: crypto.randomUUID(), // 一次性标记：resolve 时写入 phase0_resolved，重复提交会被拒绝
      t: Date.now(), // 签发时间：超过 MATCH_TTL_MS 视为过期
    },
    secret
  );

  // 手牌高亮：每张卡在 Bout 1/2/3 的词条下是 "buff" / "penalty" / null（只算自身型词条；对手牌不算用到稀有度的词条）
  const withHighlights = (c, onOpponent) => ({
    ...toPublicCard(c),
    mod_hl: mods.map((id) => selfHighlight(MOD_MAP.get(id), c, onOpponent)),
  });

  return Response.json({
    session_id: sessionId,
    duel_idx: duelIdx,
    group_type,
    copy_variant,
    token,
    modifiers: mods.map((id, i) => ({ bout: i + 1, ...publicMod(MOD_MAP.get(id)) })),
    bot: { level, name: BOT_LEVELS[level].en, name_zh: BOT_LEVELS[level].zh, blurb: BOT_LEVELS[level].blurbEn, blurb_zh: BOT_LEVELS[level].blurbZh },
    bot_banned_iid: botBannedIid,
    player_hand: playerHand.map((c) => withHighlights(c, false)),
    bot_hand: botHand.map((c) => withHighlights(c, true)),
  });
}
