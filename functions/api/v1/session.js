// POST /api/v1/session —— 读取或静默创建免登录存档，返回完整玩家快照（首次建档返回 12 位恢复码明文）
import {
  buildClientProfile,
  createNewUser,
  jsonWithCookie,
  loadUserFromRequest,
  makeSessionCookie,
  sha256Hex,
} from "./_auth.js";
import { recordReferralFunnelEntry } from "./_oopbuy.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const body = await request.json().catch(() => ({}));

  let user = await loadUserFromRequest(request, env);
  let cookieHeader = null;
  let recoveryCode = null;
  let isNew = false;

  if (!user) {
    const created = await createNewUser(env, body.ref_code || "");
    user = created.user;
    cookieHeader = makeSessionCookie(created.cookieToken, request);
    recoveryCode = created.recoveryCode;
    isNew = true;
    if (user.ref_by) {
      const ip = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "0.0.0.0";
      const ipHash = await sha256Hex(`ref:${ip.split(",")[0].trim()}`);
      await recordReferralFunnelEntry(env, user, ipHash);
    }
  }

  const profile = await buildClientProfile(env, user, {
    is_new: isNew,
    ...(recoveryCode ? { recovery_code: recoveryCode } : {}),
  });
  return jsonWithCookie(profile, 200, cookieHeader);
}
