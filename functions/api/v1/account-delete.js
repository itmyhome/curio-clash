// POST /api/v1/account-delete —— 注销并删除当前玩家主档、活跃任务与未成交社交挂单，并清除会话 Cookie
// 说明：涉及财务/防刷审计的匿名流水或真券对账记录按合规口径留存，不随前端单次点击静默擦除。
import { jsonWithCookie, loadUserFromRequest, makeSessionCookie } from "./_auth.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured", code: "DB_UNAVAILABLE" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) {
    return jsonWithCookie(
      {
        ok: true,
        deleted: false,
        scope: { profile_deleted: false, open_social_links_cancelled: false, audit_records_retained: true },
      },
      200,
      makeSessionCookie("", request, true)
    );
  }

  try {
    const delUser = await env.DB.prepare(`DELETE FROM users WHERE id = ?`).bind(user.id).run();
    if ((delUser?.meta?.changes ?? 0) === 0) {
      return jsonWithCookie(
        { ok: false, deleted: false, error: "Account record not found or already deleted", code: "ACCOUNT_NOT_FOUND" },
        404
      );
    }
  } catch (err) {
    return jsonWithCookie(
      {
        ok: false,
        deleted: false,
        error: "Failed to delete vault — your save and recovery code were NOT cleared, please retry",
        code: "ACCOUNT_DELETE_FAILED",
      },
      500
    );
  }

  let linksCancelled = 0;
  try {
    const updLinks = await env.DB.prepare(
      `UPDATE social_links SET status = 'cancelled' WHERE creator_id = ? AND status = 'open'`
    )
      .bind(user.id)
      .run();
    linksCancelled = Number(updLinks?.meta?.changes ?? 0);
  } catch {}

  try {
    await env.DB.prepare(`DELETE FROM user_missions WHERE user_id = ?`).bind(user.id).run();
  } catch {}

  return jsonWithCookie(
    {
      ok: true,
      deleted: true,
      scope: {
        profile_deleted: true,
        open_social_links_cancelled: linksCancelled,
        audit_records_retained: true,
      },
    },
    200,
    makeSessionCookie("", request, true)
  );
}
