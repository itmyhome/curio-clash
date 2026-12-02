// POST /api/v1/recover —— 通过 12 位 Crockford Base32 恢复码跨设备找回存档并重新签发 HttpOnly Cookie
import {
  applyDailyRefresh,
  buildClientProfile,
  hydrateUserRow,
  jsonWithCookie,
  makeSessionCookie,
  normalizeRecoveryCode,
  randomTokenHex,
  saveUserOptimistic,
  sha256Hex,
} from "./_auth.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const body = await request.json().catch(() => ({}));
  const norm = normalizeRecoveryCode(body.recovery_code);
  if (!norm) {
    return jsonWithCookie({ error: "Invalid recovery code format (expected 12 Crockford characters)" }, 400);
  }

  const hash = await sha256Hex(norm);
  const row = await env.DB.prepare(`SELECT * FROM users WHERE recovery_hash = ?`).bind(hash).first();
  if (!row) {
    return jsonWithCookie({ error: "No vault found for that recovery code" }, 404);
  }

  // 旋转新的 HttpOnly Cookie 令牌（旧设备失效，保护存档安全）
  const newToken = randomTokenHex(24);
  const newCookieHash = await sha256Hex(newToken);
  await env.DB.prepare(`UPDATE users SET cookie_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
    .bind(newCookieHash, row.id)
    .run();

  const user = hydrateUserRow(row);
  if (applyDailyRefresh(user)) {
    await saveUserOptimistic(env, user);
  }
  const profile = await buildClientProfile(env, user, { recovered: true });
  return jsonWithCookie(profile, 200, makeSessionCookie(newToken, request));
}
