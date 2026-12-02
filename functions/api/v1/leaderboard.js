// GET /api/v1/leaderboard —— 全服排行榜（V1.0 双核心榜：世界巡展单手最高分 & 午夜鉴宝最高连胜；支持冷启动 Top 20 反鬼服隐藏分母）
import { jsonWithCookie, loadUserFromRequest } from "./_auth.js";
import { DAY_MS, nextSiteMonthStartMs, siteDay } from "./_calendar.js";
import { resolveEditionFeatures } from "./_features.js";

/**
 * 按累计胜场计算玩家赛季段位（纯荣誉无战力加成）
 */
export function computeSeasonRank(totalWins) {
  const w = Number(totalWins) || 0;
  if (w >= 45) return { id: "king", icon: "👑", zh: "大都会夜王", en: "Night King", next: null };
  if (w >= 20) return { id: "appraiser", icon: "⚱️", zh: "首席鉴定师", en: "Chief Appraiser", next: 45 };
  if (w >= 8) return { id: "curator", icon: "🏛️", zh: "展厅策展人", en: "Hall Curator", next: 20 };
  if (w >= 3) return { id: "guard", icon: "🗝️", zh: "库房守夜人", en: "Vault Keeper", next: 8 };
  return { id: "intern", icon: "🔦", zh: "夜班实习生", en: "Night Intern", next: 3 };
}

function countBits32(n) {
  let x = n | 0;
  let c = 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

/**
 * 计算玩家 6 枚赛季成就徽章点亮状态
 */
export function computeSeasonBadges(u) {
  const exhibitsDone = countBits32(Number(u.exhibits_mask) || 0);
  const owned = Number(u.owned_count) || 0;
  const streak = Number(u.win_streak) || 0;
  const refs = Number(u.ref_count) || 0;
  const bound = Boolean(u.oopbuy_uid);

  return [
    {
      id: "oopbuy_verified",
      icon: "☁️",
      zh: "Oopbuy 认证馆长",
      en: "Oopbuy Verified",
      req_zh: "关联 Oopbuy 云存档",
      req_en: "Link Oopbuy account",
      unlocked: bound,
      progress: bound ? 1 : 0,
      target: 1,
    },
    {
      id: "streak_5",
      icon: "🔥",
      zh: "五连胜狂魔",
      en: "5-Win Streak",
      req_zh: "盲斗达成 5 连胜",
      req_en: "Reach a 5-win streak",
      unlocked: streak >= 5,
      progress: Math.min(5, streak),
      target: 5,
    },
    {
      id: "collector_100",
      icon: "📚",
      zh: "百珍收藏家",
      en: "100+ Collector",
      req_zh: "图鉴解锁 ≥ 100 件藏品",
      req_en: "Unlock 100+ artifacts",
      unlocked: owned >= 100,
      progress: Math.min(100, owned),
      target: 100,
    },
    {
      id: "collector_500",
      icon: "🌟",
      zh: "半千镇馆大师",
      en: "500+ Archivist",
      req_zh: "图鉴解锁 ≥ 500 件藏品",
      req_en: "Unlock 500+ artifacts",
      unlocked: owned >= 500,
      progress: Math.min(500, owned),
      target: 500,
    },
    {
      id: "exhibit_3",
      icon: "🏆",
      zh: "策展火漆大师",
      en: "Master Exhibitor",
      req_zh: "集齐 ≥ 3 本 5 卡策展册",
      req_en: "Complete 3+ Mini-Exhibits",
      unlocked: exhibitsDone >= 3,
      progress: Math.min(3, exhibitsDone),
      target: 3,
    },
    {
      id: "ambassador_2",
      icon: "🤝",
      zh: "馆际拉新大使",
      en: "Vault Ambassador",
      req_zh: "成功拉新 ≥ 2 位 Oopbuy 新友",
      req_en: "Invite 2+ qualified friends",
      unlocked: refs >= 2,
      progress: Math.min(2, refs),
      target: 2,
    },
  ];
}

const BOARDS = {
  balatro_hand: {
    orderSql: "COALESCE(CAST(json_extract(entitlements_json, '$.balatro.best_hand_score') AS INTEGER), 0) DESC, COALESCE(CAST(json_extract(entitlements_json, '$.balatro.best_score') AS INTEGER), 0) DESC, owned_count DESC",
    whereSql: "COALESCE(CAST(json_extract(entitlements_json, '$.balatro.best_hand_score') AS INTEGER), 0) > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE COALESCE(CAST(json_extract(entitlements_json, '$.balatro.best_hand_score') AS INTEGER), 0) > ? OR (COALESCE(CAST(json_extract(entitlements_json, '$.balatro.best_hand_score') AS INTEGER), 0) = ? AND COALESCE(CAST(json_extract(entitlements_json, '$.balatro.best_score') AS INTEGER), 0) > ?)",
    rankArgs: (u) => {
      const hs = Number(u.entitlements?.balatro?.best_hand_score || 0);
      const rs = Number(u.entitlements?.balatro?.best_score || 0);
      return [hs, hs, rs];
    },
    metricKey: "balatro_hand_best",
  },
  wins: {
    orderSql: "total_wins DESC, win_streak DESC, total_duels DESC",
    whereSql: "total_duels > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE total_wins > ? OR (total_wins = ? AND win_streak > ?)",
    rankArgs: (u) => [u.total_wins, u.total_wins, u.win_streak],
    metricKey: "total_wins",
  },
  collection: {
    orderSql: "owned_count DESC, total_wins DESC",
    whereSql: "owned_count > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE owned_count > ? OR (owned_count = ? AND total_wins > ?)",
    rankArgs: (u) => [u.owned_count, u.owned_count, u.total_wins],
    metricKey: "owned_count",
  },
  streak: {
    orderSql: "win_streak DESC, total_wins DESC",
    whereSql: "win_streak > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE win_streak > ? OR (win_streak = ? AND total_wins > ?)",
    rankArgs: (u) => [u.win_streak, u.win_streak, u.total_wins],
    metricKey: "win_streak",
  },
  referrals: {
    orderSql: "ref_count DESC, total_wins DESC",
    whereSql: "ref_count > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE ref_count > ? OR (ref_count = ? AND total_wins > ?)",
    rankArgs: (u) => [u.ref_count, u.ref_count, u.total_wins],
    metricKey: "ref_count",
  },
  blitz: {
    orderSql: "COALESCE(CAST(json_extract(entitlements_json, '$.blitz.best_streak') AS INTEGER), 0) DESC, total_wins DESC",
    whereSql: "COALESCE(CAST(json_extract(entitlements_json, '$.blitz.best_streak') AS INTEGER), 0) > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE COALESCE(CAST(json_extract(entitlements_json, '$.blitz.best_streak') AS INTEGER), 0) > ? OR (COALESCE(CAST(json_extract(entitlements_json, '$.blitz.best_streak') AS INTEGER), 0) = ? AND total_wins > ?)",
    rankArgs: (u) => {
      const bs = Number(u.entitlements?.blitz?.best_streak || 0);
      return [bs, bs, u.total_wins];
    },
    metricKey: "blitz_best",
  },
  suika: {
    orderSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_suika') AS INTEGER), 0) DESC, COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_suika_tier') AS INTEGER), 0) DESC, total_wins DESC",
    whereSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_suika') AS INTEGER), 0) > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_suika') AS INTEGER), 0) > ? OR (COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_suika') AS INTEGER), 0) = ? AND COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_suika_tier') AS INTEGER), 0) > ?)",
    rankArgs: (u) => {
      const s = Number(u.entitlements?.arcade?.best_suika || 0);
      const t = Number(u.entitlements?.arcade?.best_suika_tier || 0);
      return [s, s, t];
    },
    metricKey: "suika_best",
  },
  survivors: {
    orderSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_survivors') AS INTEGER), 0) DESC, COALESCE(CAST(json_extract(entitlements_json, '$.arcade.survivors_boss_kills') AS INTEGER), 0) DESC, total_wins DESC",
    whereSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_survivors') AS INTEGER), 0) > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_survivors') AS INTEGER), 0) > ? OR (COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_survivors') AS INTEGER), 0) = ? AND COALESCE(CAST(json_extract(entitlements_json, '$.arcade.survivors_boss_kills') AS INTEGER), 0) > ?)",
    rankArgs: (u) => {
      const s = Number(u.entitlements?.arcade?.best_survivors || 0);
      const k = Number(u.entitlements?.arcade?.survivors_boss_kills || 0);
      return [s, s, k];
    },
    metricKey: "survivors_best",
  },
  tower: {
    orderSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_tower') AS INTEGER), 0) DESC, COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_tower_score') AS INTEGER), 0) DESC, total_wins DESC",
    whereSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_tower') AS INTEGER), 0) > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_tower') AS INTEGER), 0) > ? OR (COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_tower') AS INTEGER), 0) = ? AND COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_tower_score') AS INTEGER), 0) > ?)",
    rankArgs: (u) => {
      const f = Number(u.entitlements?.arcade?.best_tower || 0);
      const sc = Number(u.entitlements?.arcade?.best_tower_score || 0);
      return [f, f, sc];
    },
    metricKey: "tower_best",
  },
  peggle: {
    orderSql: "COALESCE(CAST(json_extract(entitlements_json, '$.peggle.best_score') AS INTEGER), 0) DESC, COALESCE(CAST(json_extract(entitlements_json, '$.peggle.best_stage') AS INTEGER), 0) DESC, total_wins DESC",
    whereSql: "COALESCE(CAST(json_extract(entitlements_json, '$.peggle.best_score') AS INTEGER), 0) > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE COALESCE(CAST(json_extract(entitlements_json, '$.peggle.best_score') AS INTEGER), 0) > ? OR (COALESCE(CAST(json_extract(entitlements_json, '$.peggle.best_score') AS INTEGER), 0) = ? AND COALESCE(CAST(json_extract(entitlements_json, '$.peggle.best_stage') AS INTEGER), 0) > ?)",
    rankArgs: (u) => {
      const sc = Number(u.entitlements?.peggle?.best_score || 0);
      const st = Number(u.entitlements?.peggle?.best_stage || 0);
      return [sc, sc, st];
    },
    metricKey: "peggle_best",
  },
  breaker: {
    orderSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_breaker') AS INTEGER), 0) DESC, COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_breaker_wave') AS INTEGER), 0) DESC, total_wins DESC",
    whereSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_breaker') AS INTEGER), 0) > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_breaker') AS INTEGER), 0) > ? OR (COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_breaker') AS INTEGER), 0) = ? AND COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_breaker_wave') AS INTEGER), 0) > ?)",
    rankArgs: (u) => {
      const sc = Number(u.entitlements?.arcade?.best_breaker || 0);
      const wv = Number(u.entitlements?.arcade?.best_breaker_wave || 0);
      return [sc, sc, wv];
    },
    metricKey: "breaker_best",
  },
  rush: {
    orderSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_rush') AS INTEGER), 0) DESC, COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_rush_stage') AS INTEGER), 0) DESC, total_wins DESC",
    whereSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_rush') AS INTEGER), 0) > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_rush') AS INTEGER), 0) > ? OR (COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_rush') AS INTEGER), 0) = ? AND COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_rush_stage') AS INTEGER), 0) > ?)",
    rankArgs: (u) => {
      const sc = Number(u.entitlements?.arcade?.best_rush || 0);
      const stg = Number(u.entitlements?.arcade?.best_rush_stage || 0);
      return [sc, sc, stg];
    },
    metricKey: "rush_best",
  },
  match: {
    orderSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_match') AS INTEGER), 0) DESC, COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_match_stage') AS INTEGER), 0) DESC, total_wins DESC",
    whereSql: "COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_match') AS INTEGER), 0) > 0",
    rankSql: "SELECT COUNT(*) + 1 AS r FROM users WHERE COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_match') AS INTEGER), 0) > ? OR (COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_match') AS INTEGER), 0) = ? AND COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_match_stage') AS INTEGER), 0) > ?)",
    rankArgs: (u) => {
      const sc = Number(u.entitlements?.arcade?.best_match || 0);
      const stg = Number(u.entitlements?.arcade?.best_match_stage || 0);
      return [sc, sc, stg];
    },
    metricKey: "match_best",
  },
};

export async function onRequestGet({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const features = resolveEditionFeatures(env);
  const allowedBoards = new Set(features.boards || Object.keys(BOARDS));
  const url = new URL(request.url);
  const requested = url.searchParams.get("board");
  const defaultBoard = features.is_indie_v1 ? "balatro_hand" : "wins";
  const boardKey = requested && BOARDS[requested] && allowedBoards.has(requested) ? requested : defaultBoard;
  const cfg = BOARDS[boardKey];
  const currentUser = await loadUserFromRequest(request, env);

  // 当前赛季信息按 UTC+8 自然月滚动，例：S2026.11
  const now = new Date();
  const today = siteDay(now);
  const seasonCode = `S${today.slice(0, 7).replace("-", ".")}`;
  const seasonDaysLeft = Math.ceil((nextSiteMonthStartMs(today) - now.getTime()) / DAY_MS);

  const totalPlayersRow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM users`).first();
  const totalPlayers = Number(totalPlayersRow?.cnt || 0);
  const hidePopulation = features.hide_total_players_under > 0 && totalPlayers < features.hide_total_players_under;
  const rowLimit = hidePopulation ? 20 : 50;

  const { results } = await env.DB.prepare(
    `SELECT id, short_tag, oopbuy_uid, oopbuy_name, oopbuy_avatar,
            owned_count, total_duels, total_wins, win_streak, ref_count, exhibits_mask,
            COALESCE(CAST(json_extract(entitlements_json, '$.balatro.best_hand_score') AS INTEGER), 0) AS balatro_hand_best,
            COALESCE(CAST(json_extract(entitlements_json, '$.balatro.best_score') AS INTEGER), 0) AS balatro_run_best,
            COALESCE(CAST(json_extract(entitlements_json, '$.balatro.best_ante') AS INTEGER), 0) AS balatro_ante_best,
            COALESCE(CAST(json_extract(entitlements_json, '$.blitz.best_streak') AS INTEGER), 0) AS blitz_best,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_suika') AS INTEGER), 0) AS suika_best,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_suika_tier') AS INTEGER), 0) AS suika_tier,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_survivors') AS INTEGER), 0) AS survivors_best,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.survivors_boss_kills') AS INTEGER), 0) AS survivors_kills,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_tower') AS INTEGER), 0) AS tower_best,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_tower_score') AS INTEGER), 0) AS tower_score,
            COALESCE(CAST(json_extract(entitlements_json, '$.peggle.best_score') AS INTEGER), 0) AS peggle_best,
            COALESCE(CAST(json_extract(entitlements_json, '$.peggle.best_stage') AS INTEGER), 0) AS peggle_stage,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_breaker') AS INTEGER), 0) AS breaker_best,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_breaker_wave') AS INTEGER), 0) AS breaker_wave,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_rush') AS INTEGER), 0) AS rush_best,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_rush_stage') AS INTEGER), 0) AS rush_stage,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_match') AS INTEGER), 0) AS match_best,
            COALESCE(CAST(json_extract(entitlements_json, '$.arcade.best_match_stage') AS INTEGER), 0) AS match_stage
     FROM users
     WHERE ${cfg.whereSql}
     ORDER BY ${cfg.orderSql}
     LIMIT ${rowLimit}`
  ).all();

  const filterBadges = (badges) =>
    features.oopbuy_enabled
      ? badges
      : badges.filter((b) => b.id !== "oopbuy_verified" && b.id !== "ambassador_2");

  const entries = (results || []).map((row, idx) => {
    const duels = Number(row.total_duels) || 0;
    const wins = Number(row.total_wins) || 0;
    const rankObj = computeSeasonRank(wins);
    const unlockedBadges = filterBadges(computeSeasonBadges(row)).filter((b) => b.unlocked).map((b) => b.icon);
    return {
      rank: idx + 1,
      is_me: Boolean(currentUser && row.id === currentUser.id),
      display_name: features.oopbuy_enabled ? (row.oopbuy_name || row.short_tag) : row.short_tag,
      short_tag: row.short_tag,
      oopbuy_bound: features.oopbuy_enabled && Boolean(row.oopbuy_uid),
      avatar: features.oopbuy_enabled ? (row.oopbuy_avatar || "") : "",
      owned_count: Number(row.owned_count) || 0,
      total_duels: duels,
      total_wins: wins,
      win_rate: duels > 0 ? Math.round((wins / duels) * 100) : 0,
      win_streak: Number(row.win_streak) || 0,
      ref_count: Number(row.ref_count) || 0,
      balatro_hand_best: Number(row.balatro_hand_best) || 0,
      balatro_run_best: Number(row.balatro_run_best) || 0,
      balatro_ante_best: Number(row.balatro_ante_best) || 0,
      blitz_best: Number(row.blitz_best) || 0,
      suika_best: Number(row.suika_best) || 0,
      suika_tier: Number(row.suika_tier) || 0,
      survivors_best: Number(row.survivors_best) || 0,
      survivors_kills: Number(row.survivors_kills) || 0,
      tower_best: Number(row.tower_best) || 0,
      tower_score: Number(row.tower_score) || 0,
      peggle_best: Number(row.peggle_best) || 0,
      peggle_stage: Number(row.peggle_stage) || 0,
      breaker_best: Number(row.breaker_best) || 0,
      breaker_wave: Number(row.breaker_wave) || 0,
      rush_best: Number(row.rush_best) || 0,
      rush_stage: Number(row.rush_stage) || 0,
      match_best: Number(row.match_best) || 0,
      match_stage: Number(row.match_stage) || 0,
      season_rank: rankObj,
      badge_icons: unlockedBadges,
    };
  });

  let me = null;
  if (currentUser) {
    const rRow = await env.DB.prepare(cfg.rankSql)
      .bind(...cfg.rankArgs(currentUser))
      .first();
    const myRankNum = Number(rRow?.r || 1);
    const duels = Number(currentUser.total_duels) || 0;
    const wins = Number(currentUser.total_wins) || 0;
    const arc = currentUser.entitlements?.arcade || {};
    const pg = currentUser.entitlements?.peggle || {};
    const bal = currentUser.entitlements?.balatro || {};
    me = {
      rank: myRankNum,
      total_players: hidePopulation ? null : Math.max(1, totalPlayers),
      display_name: features.oopbuy_enabled ? (currentUser.oopbuy_name || currentUser.short_tag) : currentUser.short_tag,
      short_tag: currentUser.short_tag,
      oopbuy_bound: features.oopbuy_enabled && Boolean(currentUser.oopbuy_uid),
      avatar: features.oopbuy_enabled ? (currentUser.oopbuy_avatar || "") : "",
      owned_count: Number(currentUser.owned_count) || 0,
      total_duels: duels,
      total_wins: wins,
      win_rate: duels > 0 ? Math.round((wins / duels) * 100) : 0,
      win_streak: Number(currentUser.win_streak) || 0,
      ref_count: Number(currentUser.ref_count) || 0,
      balatro_hand_best: Number(bal.best_hand_score || 0),
      balatro_run_best: Number(bal.best_score || 0),
      balatro_ante_best: Number(bal.best_ante || 0),
      blitz_best: Number(currentUser.entitlements?.blitz?.best_streak || 0),
      suika_best: Number(arc.best_suika || 0),
      suika_tier: Number(arc.best_suika_tier || 0),
      survivors_best: Number(arc.best_survivors || 0),
      survivors_kills: Number(arc.survivors_boss_kills || 0),
      tower_best: Number(arc.best_tower || 0),
      tower_score: Number(arc.best_tower_score || 0),
      peggle_best: Number(pg.best_score || 0),
      peggle_stage: Number(pg.best_stage || 0),
      breaker_best: Number(arc.best_breaker || 0),
      breaker_wave: Number(arc.best_breaker_wave || 0),
      rush_best: Number(arc.best_rush || 0),
      rush_stage: Number(arc.best_rush_stage || 0),
      match_best: Number(arc.best_match || 0),
      match_stage: Number(arc.best_match_stage || 0),
      season_rank: computeSeasonRank(wins),
      badges: filterBadges(computeSeasonBadges(currentUser)),
    };
  }

  return jsonWithCookie({
    ok: true,
    board: boardKey,
    available_boards: [...allowedBoards],
    hide_population: hidePopulation,
    max_rows: rowLimit,
    season: {
      code: seasonCode,
      days_left: seasonDaysLeft,
    },
    me,
    entries,
  });
}
