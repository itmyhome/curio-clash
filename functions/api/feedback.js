import { secretOrNull, verifyPayload } from "./_shared.js";

export async function onRequestPost({ request, env }) {
  const secret = secretOrNull(env);
  if (!secret) return Response.json({ error: "Server is not configured" }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const verified = await verifyPayload(body.log_token, secret);
  if (!verified || !verified.log_id) {
    return Response.json({ ok: true, skipped: true });
  }

  // 第 6 局小结页 & 战报双版式 / 毒舌红章卡点埋点（对应迁移未跑时安全跳过，不影响主流程）
  const FLAG_ACTIONS = {
    summary_view: "summary_viewed",
    summary_share: "summary_shared",
    stamp_preview: "stamp_previewed",
    receipt_view: "receipt_viewed",
  };
  if (FLAG_ACTIONS[body.action]) {
    const col = FLAG_ACTIONS[body.action];
    try {
      await env.DB.prepare(`UPDATE phase0_logs SET ${col} = 1 WHERE id = ? AND session_id = ?`)
        .bind(verified.log_id, verified.s)
        .run();
    } catch (e) {
      console.error(`${col} update failed (migration missing?):`, e);
    }
    return Response.json({ ok: true });
  }

  if (body.action === "share") {
    await env.DB.prepare(`UPDATE phase0_logs SET share_clicked = 1 WHERE id = ? AND session_id = ?`)
      .bind(verified.log_id, verified.s)
      .run();
    return Response.json({ ok: true });
  }

  const funny = Math.min(5, Math.max(1, parseInt(body.funny_score || "0", 10)));
  const fairness = ["fair", "neutral", "unfair"].includes(body.fairness) ? body.fairness : "";
  await env.DB.prepare(`UPDATE phase0_logs SET funny_score = ?, fairness = ? WHERE id = ? AND session_id = ?`)
    .bind(funny, fairness, verified.log_id, verified.s)
    .run();

  return Response.json({ ok: true });
}
