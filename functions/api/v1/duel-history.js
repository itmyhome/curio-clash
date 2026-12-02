// GET /api/v1/duel-history —— 查询当前玩家最近 20 场完整盲斗历史与生涯胜率统计
import { jsonWithCookie, loadUserFromRequest } from "./_auth.js";

export async function onRequestGet({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const { results } = await env.DB.prepare(
    `SELECT id, match_win, player_pts, bot_pts, bouts_won, bouts_lost,
            bot_level, challenge_code, summary_json, created_at
     FROM duel_history
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT 20`
  )
    .bind(user.id)
    .all();

  const history = (results || []).map((row) => {
    let summary = {};
    try {
      summary = JSON.parse(row.summary_json || "{}");
    } catch {}
    return {
      id: row.id,
      match_win: Boolean(row.match_win),
      player_pts: Number(row.player_pts) || 0,
      bot_pts: Number(row.bot_pts) || 0,
      bouts_won: Number(row.bouts_won) || 0,
      bouts_lost: Number(row.bouts_lost) || 0,
      bot_level: row.bot_level || "curator",
      challenge_code: row.challenge_code || "",
      created_at: Number(row.created_at) || 0,
      ...summary,
    };
  });

  const totalDuels = Number(user.total_duels) || 0;
  const totalWins = Number(user.total_wins) || 0;
  const winRate = totalDuels > 0 ? Math.round((totalWins / totalDuels) * 100) : 0;

  return jsonWithCookie({
    ok: true,
    stats: {
      total_duels: totalDuels,
      total_wins: totalWins,
      win_rate: winRate,
      win_streak: Number(user.win_streak) || 0,
    },
    history,
  });
}
