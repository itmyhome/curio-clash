import allCards from "../_data/phase0_ready.json";
import { HAND_SIZE } from "./_battle.js";

export { fightV2, drawMods, publicMod, selfHighlight, arrangeByMods, banByMods, MOD_MAP, MODS_FROM_DUEL, HAND_SIZE } from "./_battle.js";

// 只有 playable（有尺寸且 ≤1900 年，见 docs/export_stats_v2.py）的卡会被发到手里
const rawCards = allCards.filter((c) => c.playable);

export const R2_BASE = "https://pub-e18ef64379f94ee092e74c06a86f19ad.r2.dev/webp";

const CARD_MAP = new Map(allCards.map((c) => [c.internal_id, c]));
const ICONIC_POOL = rawCards.filter((c) => c.iconic);
const NON_ICONIC_BY_TIER = {
  N: rawCards.filter((c) => !c.iconic && c.tier === "N"),
  R: rawCards.filter((c) => !c.iconic && c.tier === "R"),
  SR: rawCards.filter((c) => !c.iconic && c.tier === "SR"),
  SSR: rawCards.filter((c) => !c.iconic && c.tier === "SSR"),
  UR: rawCards.filter((c) => !c.iconic && c.tier === "UR"),
};
const ALL_BY_TIER = {
  N: rawCards.filter((c) => c.tier === "N"),
  R: rawCards.filter((c) => c.tier === "R"),
  SR: rawCards.filter((c) => c.tier === "SR"),
  SSR: rawCards.filter((c) => c.tier === "SSR"),
  UR: rawCards.filter((c) => c.tier === "UR"),
};

export function getCard(iid) {
  return CARD_MAP.get(iid);
}

export function toPublicCard(c) {
  return {
    iid: c.internal_id,
    object_id: c.object_id,
    short_title: c.short_title,
    year_display: c.year_display,
    department: c.department,
    max_dim_cm: c.max_dim_cm,
    credit_line: c.credit_line,
    img_url: `${R2_BASE}/${c.internal_id}.webp`,
  };
}

function pickWeightedTier(weights) {
  const r = Math.random();
  let acc = 0;
  for (const [tier, w] of weights) {
    acc += w;
    if (r <= acc) return tier;
  }
  return weights[weights.length - 1][0];
}

// 纯随机对照组严格还原真实全池比例 (2% Iconic, 98% 非Iconic按档位比例)
export function drawHand(isSkewed, excludeSet, size = HAND_SIZE) {
  const hand = [];
  const tierWeights = isSkewed
    ? [["N", 0.25], ["R", 0.25], ["SR", 0.25], ["SSR", 0.15], ["UR", 0.10]]
    : [["N", 0.45], ["R", 0.35], ["SR", 0.15], ["SSR", 0.04], ["UR", 0.01]];

  for (let slot = 0; slot < size; slot++) {
    let picked = null;
    for (let retry = 0; retry < 30; retry++) {
      let pool;
      // 倾斜组前两张发 Iconic，保证 Ban 掉 1 张后场内大概率仍有明星名作
      if (isSkewed && slot < 2 && ICONIC_POOL.length > 0) {
        pool = ICONIC_POOL;
      } else if (!isSkewed) {
        if (Math.random() < 0.02 && ICONIC_POOL.length > 0) {
          pool = ICONIC_POOL;
        } else {
          const t = pickWeightedTier(tierWeights);
          pool = NON_ICONIC_BY_TIER[t]?.length ? NON_ICONIC_BY_TIER[t] : rawCards;
        }
      } else {
        const t = pickWeightedTier(tierWeights);
        pool = ALL_BY_TIER[t]?.length ? ALL_BY_TIER[t] : rawCards;
      }
      const cand = pool[Math.floor(Math.random() * pool.length)];
      if (!excludeSet.has(cand.internal_id)) {
        picked = cand;
        break;
      }
    }
    if (!picked) picked = rawCards.find((c) => !excludeSet.has(c.internal_id)) || rawCards[0];
    excludeSet.add(picked.internal_id);
    hand.push(picked);
  }
  return hand;
}

// 确定性分出每名测试者前 6 局为 3 倾斜 vs 3 纯随机
export function getDuelConfig(sessionId, duelIdx) {
  let h = 2166136261;
  for (let i = 0; i < sessionId.length; i++) {
    h ^= sessionId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const arr = ["skewed", "skewed", "skewed", "random", "random", "random"];
  for (let i = arr.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 13), 1597334677);
    const j = Math.abs(h) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const idx = Math.max(0, (duelIdx | 0) - 1);
  const group_type = idx < 6 ? arr[idx] : (idx % 2 === 0 ? "skewed" : "random");
  const copy_variant = Math.random() < 0.7 ? "template" : "curated";
  return { group_type, copy_variant };
}

// 没有配置 MATCH_SECRET 时直接报错（不再回退到写在源码里的默认密钥）
export function secretOrNull(env) {
  const s = env && env.MATCH_SECRET;
  return typeof s === "string" && s.length >= 16 ? s : null;
}

export const MATCH_TTL_MS = 2 * 60 * 60 * 1000; // 一场对局的 token 2 小时内有效

async function getKey(secret) {
  if (!secret) throw new Error("MATCH_SECRET is not configured");
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function signPayload(obj, secret) {
  const b64 = btoa(JSON.stringify(obj));
  const key = await getKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(b64));
  const sigHex = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${b64}.${sigHex}`;
}

export async function verifyPayload(token, secret) {
  const parts = (token || "").split(".");
  if (parts.length !== 2) return null;
  const [b64, sigHex] = parts;
  const key = await getKey(secret);
  const sigBytes = new Uint8Array((sigHex.match(/.{1,2}/g) || []).map((x) => parseInt(x, 16)));
  const ok = await crypto.subtle.verify("HMAC", key, sigBytes, new TextEncoder().encode(b64));
  if (!ok) return null;
  try {
    return JSON.parse(atob(b64));
  } catch {
    return null;
  }
}

export function generateFlavorCopy(winner, loser, res, variant) {
  const dimW = winner.max_dim_cm ? `${Math.round(winner.max_dim_cm)} cm` : "unknown size";
  const dimL = loser.max_dim_cm ? `${Math.round(loser.max_dim_cm)} cm` : "unknown size";
  const ratio = (winner.max_dim_cm && loser.max_dim_cm) ? winner.max_dim_cm / loser.max_dim_cm : 1;

  if (res.endType === "coin_flip") {
    return `EXACT TIE! Settled by a Curator's coin flip after ${res.roundsPlayed} rounds.`;
  }
  if (res.isMutualKO) {
    if (ratio >= 3 && variant === "curated") {
      return `Mutual KO! ${winner.short_title} (${dimW}) and ${loser.short_title} (${dimL}) both went down — the bigger one just fell shallower.`;
    }
    if (ratio <= 0.35 && variant === "curated") {
      return `Double shatter! A ${dimW} ${winner.short_title} dragged a ${dimL} giant down with it.`;
    }
    return variant === "curated"
      ? `Both shattered on impact — ${winner.short_title} died slightly less dramatically.`
      : `Mutual KO! Both fell in ${res.roundsPlayed} rounds, but ${winner.short_title} fell a little shallower.`;
  }
  if (ratio >= 5 && res.crushTriggered) {
    return variant === "curated"
      ? `${winner.short_title} (${dimW}) used basic gravity on a ${dimL} ${loser.short_title}.`
      : `${winner.short_title} (${dimW}) towered over ${loser.short_title} (${dimL}) for the KO.`;
  }
  if (ratio <= 0.1 && res.ankleBreaker) {
    return variant === "curated"
      ? `A ${dimW} ${winner.short_title} ankles-broke a ${dimL} giant until it collapsed.`
      : `${loser.short_title} (${dimL}) whiffed against a tiny ${dimW} ${winner.short_title} and lost.`;
  }
  if (!winner.iconic && loser.iconic) {
    return variant === "curated"
      ? `Museum security escorted famous ${loser.short_title} out after losing to ${winner.short_title}.`
      : `A random ${winner.short_title} somehow soloed masterpiece ${loser.short_title}.`;
  }
  const wHpRem = res.aWins ? res.hpA : res.hpB;
  if (!res.isMutualKO && wHpRem <= 12) {
    return variant === "curated"
      ? `${winner.short_title} survived on just ${wHpRem} HP to steal the win from ${loser.short_title}!`
      : `Close call! ${winner.short_title} (${wHpRem} HP left) barely edged out ${loser.short_title}.`;
  }
  return variant === "curated"
    ? `${winner.short_title} knocked ${loser.short_title} clean off its pedestal.`
    : `${winner.short_title} (${winner.year_display}) defeated ${loser.short_title} in ${res.roundsPlayed} rounds.`;
}
// 中文版高光文案：分支与 generateFlavorCopy 一一对应
export function generateFlavorCopyZh(winner, loser, res, variant) {
  const W = winner.short_title;
  const L = loser.short_title;
  const dimW = winner.max_dim_cm ? `${Math.round(winner.max_dim_cm)} cm` : "尺寸不明";
  const dimL = loser.max_dim_cm ? `${Math.round(loser.max_dim_cm)} cm` : "尺寸不明";
  const ratio = (winner.max_dim_cm && loser.max_dim_cm) ? winner.max_dim_cm / loser.max_dim_cm : 1;
  const n = res.roundsPlayed;

  if (res.endType === "coin_flip") {
    return `完全打平！缠斗 ${n} 回合后，策展人掷硬币定了胜负。`;
  }
  if (res.isMutualKO) {
    if (ratio >= 3 && variant === "curated") {
      return `同归于尽！${W}（${dimW}）和 ${L}（${dimL}）一起倒下——大的那个只是碎得浅一点。`;
    }
    if (ratio <= 0.35 && variant === "curated") {
      return `双双碎裂！${dimW} 的 ${W} 把 ${dimL} 的大家伙一起拖下了水。`;
    }
    return variant === "curated"
      ? `两件同时碎了一地——${W} 碎得稍微体面一点。`
      : `同归于尽！双方都在第 ${n} 回合倒下，${W} 碎得浅一点。`;
  }
  if (ratio >= 5 && res.crushTriggered) {
    return variant === "curated"
      ? `${W}（${dimW}）只用了一点地心引力，就压垮了 ${dimL} 的 ${L}。`
      : `${W}（${dimW}）居高临下，击倒了 ${L}（${dimL}）。`;
  }
  if (ratio <= 0.1 && res.ankleBreaker) {
    return variant === "curated"
      ? `${dimW} 的 ${W} 专钻 ${dimL} 巨物的缝，硬是把它修脚修倒了。`
      : `${L}（${dimL}）对着 ${dimW} 的小不点 ${W} 一通挥空，输了。`;
  }
  if (!winner.iconic && loser.iconic) {
    return variant === "curated"
      ? `名作 ${L} 输给 ${W} 之后，被保安请出了展厅。`
      : `一件无名的 ${W}，单挑赢了名作 ${L}。`;
  }
  const wHpRem = res.aWins ? res.hpA : res.hpB;
  if (!res.isMutualKO && wHpRem <= 12) {
    return variant === "curated"
      ? `${W} 只剩 ${wHpRem} HP，硬是从 ${L} 手里抢下了胜利！`
      : `险胜！${W}（剩 ${wHpRem} HP）惊险击败 ${L}。`;
  }
  return variant === "curated"
    ? `${W} 把 ${L} 一把推下了展台。`
    : `${W}（${winner.year_display}）用 ${n} 回合击败了 ${L}。`;
}
