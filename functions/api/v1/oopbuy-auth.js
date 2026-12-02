// POST /api/v1/oopbuy-auth —— Oopbuy OAuth 2.0 (PKCE S256) + 浏览器静默免登 + App Bridge 换票 + 跨端无损合并 + 本地 Mock 兜底
// 严格遵循《Oopbuy OAuth 2.0 / SSO 与 App 静默免登接入指南 v1.1》契约
import { secretOrNull } from "../_shared.js";
import {
  buildClientProfile,
  createNewUser,
  isTestMockEnabled,
  issueFreshCookieForUser,
  jsonWithCookie,
  loadUserByOopbuyUid,
  loadUserFromRequest,
  makeSessionCookie,
  saveUserOptimistic,
  sha256Hex,
  signJsonToken,
  verifyJsonToken,
} from "./_auth.js";
import {
  BIND_REWARD_CRATES,
  BIND_REWARD_DUST,
  mergeGuestIntoCloudUser,
  tryQualifyReferral,
  upsertMissionProgress,
} from "./_oopbuy.js";
import { grantBonusCrates, recordLedger } from "./_economy.js";

const STATE_TTL_MS = 5 * 60 * 1000;
const APP_BRIDGE_REDIRECT_URI = "app://oopbuy-bridge";
const PKCE_VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;

function isRealOAuthEnabled(env) {
  return Boolean(String(env.OOPBUY_CLIENT_ID || "").trim() && String(env.OOPBUY_CLIENT_SECRET || "").trim());
}

function getOAuthPublicConfig(env, request) {
  const origin = new URL(request.url).origin;
  const authBasePc = String(env.OOPBUY_AUTH_BASE_PC || env.OOPBUY_OAUTH_URL || "https://www.oopbuy.com")
    .trim()
    .replace(/\/oauth\/authorize\/?$/i, "")
    .replace(/\/+$/, "");
  const authBaseH5 = String(env.OOPBUY_AUTH_BASE_H5 || "https://m.oopbuy.com")
    .trim()
    .replace(/\/oauth\/authorize\/?$/i, "")
    .replace(/\/+$/, "");
  const redirectUri = String(env.OOPBUY_REDIRECT_URI || `${origin}/auth/oopbuy/callback`).trim();
  const scope = String(env.OOPBUY_SCOPES || "openid profile internal_uid").trim();
  const mallUrl = String(env.OOPBUY_MALL_URL || "https://www.oopbuy.com/").trim();
  return {
    client_id: String(env.OOPBUY_CLIENT_ID || "").trim(),
    auth_base_pc: authBasePc,
    auth_base_h5: authBaseH5,
    redirect_uri: redirectUri,
    scope,
    silent_sso_enabled: String(env.OOPBUY_SILENT_SSO ?? "1") !== "0",
    mall_url: mallUrl,
  };
}

/**
 * 将已通过 Oopbuy 验证的身份（openId / internalUid / nickname / avatar）绑定、合并或切换至游戏存档
 */
async function finalizeOopbuyIdentity({
  request,
  env,
  currentUser,
  openId,
  internalUid = "",
  displayName = "",
  email = "",
  avatar = "",
  isNewOopbuyUser = false,
  refCode = "",
  mode = "oauth",
}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const existingCloud = await loadUserByOopbuyUid(env, openId, internalUid);

  let activeUser = currentUser;
  let cookieHeader = null;
  let mergedFromGuest = false;
  let switchedAccount = false;
  let needIssueCloudCookie = false;

  if (existingCloud) {
    if (!currentUser) {
      // 无本地游客 Cookie，待保存成功后签发该云存档会话
      activeUser = existingCloud;
      needIssueCloudCookie = true;
    } else if (existingCloud.id === currentUser.id) {
      // 同一账号静默重验（如 App 启动检测），同步最新资料
      activeUser = existingCloud;
    } else {
      // 当前浏览器是另一个存档：
      // - 若当前是未绑定游客，则按位 OR 无损合并图鉴、金粉、战斗历史（带 merged_guests 幂等防重记录）！
      // - 若当前已绑定了别的 Oopbuy 账号（如 App 切换账号），绝不混并两人数据，直接切换会话！
      if (!currentUser.oopbuy_uid) {
        const mergedList = Array.isArray(existingCloud.entitlements.merged_guests)
          ? existingCloud.entitlements.merged_guests
          : [];
        if (!mergedList.includes(currentUser.id)) {
          mergeGuestIntoCloudUser(existingCloud, currentUser);
          existingCloud.entitlements.merged_guests = [...mergedList, currentUser.id].slice(-30);
        }
        mergedFromGuest = true;
      } else {
        switchedAccount = true;
      }
      activeUser = existingCloud;
      needIssueCloudCookie = true;
    }

    // 更新最新公开资料（openId 保持主关联键，补齐可能新开通的 internal_uid 与头像）
    activeUser.oopbuy_uid = openId;
    if (internalUid) activeUser.oopbuy_internal_uid = internalUid;
    if (displayName) activeUser.oopbuy_name = displayName;
    if (email) activeUser.oopbuy_email = email;
    if (avatar) activeUser.oopbuy_avatar = avatar;
  } else {
    // 该 Oopbuy openId 首次进入本游戏：
    // 若当前 Cookie 不存在，或者已绑定了别的 Oopbuy 账号（如 App 切到一个新号），先建新档再绑定，防止覆盖旧号数据！
    if (!currentUser || (currentUser.oopbuy_uid && currentUser.oopbuy_uid !== openId)) {
      if (currentUser && currentUser.oopbuy_uid) switchedAccount = true;
      const created = await createNewUser(env, refCode);
      activeUser = created.user;
      cookieHeader = makeSessionCookie(created.cookieToken, request);
    } else {
      activeUser = currentUser;
    }

    activeUser.oopbuy_uid = openId;
    activeUser.oopbuy_internal_uid = internalUid;
    activeUser.oopbuy_name = displayName || activeUser.short_tag;
    activeUser.oopbuy_email = email;
    activeUser.oopbuy_avatar = avatar;
    activeUser.oopbuy_is_new = isNewOopbuyUser ? 1 : 0;
    activeUser.oopbuy_bound_at = nowSec;
  }

  // 按 openId 维度幂等发放首次关联 Oopbuy 大礼（+2 免费木箱 + 100 金粉）
  let bindRewardGranted = false;
  let bindCratesAdded = 0;
  const rewardIns = await env.DB.prepare(
    `INSERT OR IGNORE INTO oopbuy_bind_rewards (oopbuy_uid, user_id, claimed_at) VALUES (?, ?, ?)`
  )
    .bind(openId, activeUser.id, nowSec)
    .run();

  if ((rewardIns?.meta?.changes ?? 0) === 1) {
    bindCratesAdded = grantBonusCrates(activeUser, BIND_REWARD_CRATES);
    activeUser.dust += BIND_REWARD_DUST;
    bindRewardGranted = true;
  }

  // CC-02：先持久化云存档 activeUser；若乐观锁冲突或写库失败，回滚本轮新插入的绑号奖励记录，绝不提前删除游客档 currentUser！
  try {
    await saveUserOptimistic(env, activeUser);
  } catch (err) {
    if (bindRewardGranted) {
      await env.DB.prepare(`DELETE FROM oopbuy_bind_rewards WHERE oopbuy_uid = ? AND user_id = ?`)
        .bind(openId, activeUser.id)
        .run()
        .catch(() => {});
    }
    const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
    return jsonWithCookie(
      {
        error: "Cloud profile update failed — your guest progress is preserved, please retry",
        code: "MERGE_CONFLICT_RETRYABLE",
      },
      isConflict ? 409 : 500
    );
  }

  // 确认云存档写入成功后，补记绑号奖励经济台账、迁移游客战斗历史、注销旧游客档并切换会话 Cookie
  if (bindRewardGranted) {
    if (bindCratesAdded > 0) await recordLedger(env, { user: activeUser, resource: "bonus_crates", delta: bindCratesAdded, source: "oopbuy_bind_bonus", refId: openId });
    await recordLedger(env, { user: activeUser, resource: "dust", delta: BIND_REWARD_DUST, source: "oopbuy_bind_bonus", refId: openId });
  }
  if (mergedFromGuest && currentUser && currentUser.id !== activeUser.id) {
    try {
      await env.DB.prepare(`UPDATE duel_history SET user_id = ? WHERE user_id = ?`)
        .bind(activeUser.id, currentUser.id)
        .run();
      await env.DB.prepare(`DELETE FROM users WHERE id = ?`).bind(currentUser.id).run();
    } catch {}
  }

  if (needIssueCloudCookie) {
    const freshToken = await issueFreshCookieForUser(env, activeUser);
    cookieHeader = makeSessionCookie(freshToken, request);
  }

  // 双条件拉新原子结算：若受邀好友「新注册 Oopbuy + 已完赛 1 局」双达标，立刻给邀请人发奖
  const rawIp = (request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "0.0.0.0")
    .split(",")[0]
    .trim();
  const refRes = await tryQualifyReferral(env, activeUser, rawIp);
  if (refRes && refRes.rewarded) {
    await env.DB.prepare(`UPDATE users SET ref_rewarded = 1 WHERE id = ?`).bind(activeUser.id).run().catch(() => {});
  }
  await upsertMissionProgress(env, activeUser.id, "bind_oopbuy", 1, "CLAIMED");

  return jsonWithCookie(
    {
      ok: true,
      mode,
      open_id: openId,
      merged_from_guest: mergedFromGuest,
      switched_account: switchedAccount,
      bind_reward_granted: bindRewardGranted,
      bind_reward: bindRewardGranted ? { crates_free: BIND_REWARD_CRATES, dust: BIND_REWARD_DUST } : null,
      referral_triggered: Boolean(refRes && refRes.rewarded),
      profile: await buildClientProfile(env, activeUser),
    },
    200,
    cookieHeader
  );
}

export async function onRequestPost({ request, env }) {
  const secret = secretOrNull(env);
  if (!secret) return jsonWithCookie({ error: "Server is not configured" }, 500);
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "").trim();

  // 1. 退出登录：清除合作方自有会话 Cookie（云端存档永久保留）
  if (action === "logout") {
    const clearCookie = makeSessionCookie("", request, true);
    return jsonWithCookie({ ok: true, logged_out: true }, 200, clearCookie);
  }

  const realOAuth = isRealOAuthEnabled(env);
  const currentUser = await loadUserFromRequest(request, env);

  // 2. 读取 Oopbuy 授权公开配置（供前端初始化 OAuth2 + PKCE 跳转、浏览器静默探测与 App Bridge）
  if (action === "config" || action === "authorize_url") {
    if (realOAuth) {
      return jsonWithCookie({
        ok: true,
        mode: "oauth",
        ...getOAuthPublicConfig(env, request),
      });
    }
    if (!currentUser) return jsonWithCookie({ error: "Session required" }, 401);
    const state = await signJsonToken(
      { u: currentUser.id, n: crypto.randomUUID().slice(0, 8), t: Date.now() },
      secret
    );
    return jsonWithCookie({
      ok: true,
      mode: "mock",
      state,
      mall_url: env.OOPBUY_MALL_URL || "https://www.oopbuy.com/",
    });
  }

  // 3. 真实 Oopbuy OAuth 2.0 服务端 Back-channel 换票（Web 回调 & App WebView Bridge 共用）
  if (action === "exchange") {
    if (!realOAuth) {
      return jsonWithCookie({ error: "Oopbuy OAuth credentials are not configured on server" }, 503);
    }

    const code = String(body.code || "").trim();
    const codeVerifier = String(body.code_verifier || body.codeVerifier || "").trim();
    const redirectUri = String(body.redirect_uri || body.redirectUri || "").trim();
    const refCode = String(body.ref_code || "").trim();

    if (!code || code.length > 256) {
      return jsonWithCookie({ error: "invalid_request: missing or invalid authorization code" }, 400);
    }
    if (!PKCE_VERIFIER_RE.test(codeVerifier)) {
      return jsonWithCookie({ error: "invalid_request: invalid PKCE code_verifier format (43-128 chars)" }, 400);
    }

    // 严格校验 redirect_uri 仅允许本站点白名单回调地址或 App Bridge 固定值
    const cfg = getOAuthPublicConfig(env, request);
    const allowedRedirects = new Set([cfg.redirect_uri, APP_BRIDGE_REDIRECT_URI]);
    if (!allowedRedirects.has(redirectUri)) {
      return jsonWithCookie({ error: "invalid_request: redirect_uri not allowed" }, 400);
    }

    const apiBase = String(env.OOPBUY_API_BASE || "https://webapi.oopbuy.com").trim().replace(/\/+$/, "");
    const tokenUrl = `${apiBase}/oauth/token`;
    const fetchImpl = typeof env.FETCH_IMPL === "function" ? env.FETCH_IMPL : fetch;

    let tokenResp;
    let tokenJson = {};
    try {
      tokenResp = await fetchImpl(tokenUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          grant_type: "authorization_code",
          client_id: cfg.client_id,
          client_secret: String(env.OOPBUY_CLIENT_SECRET).trim(),
          code,
          redirect_uri: redirectUri,
          code_verifier: codeVerifier,
        }),
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined,
      });
      tokenJson = await tokenResp.json().catch(() => ({}));
    } catch (err) {
      return jsonWithCookie(
        { error: "temporarily_unavailable", detail: `Failed to reach Oopbuy token endpoint: ${err.message}` },
        502
      );
    }

    // 兼容文档 §4.2 标准包装 { success, code, message, result } 与 §6.2 标准错误体 { error, error_description }
    const result = tokenJson?.result || (tokenJson?.openId ? tokenJson : null);
    if (!tokenResp.ok || tokenJson?.success === false || !result?.openId) {
      const errCode = tokenJson?.error || (tokenResp.status === 401 ? "invalid_client" : "invalid_grant");
      const errDesc = tokenJson?.error_description || tokenJson?.message || "Oopbuy token exchange failed";
      const outStatus = [400, 401, 403, 429].includes(tokenResp.status) ? tokenResp.status : 400;
      return jsonWithCookie({ error: errCode, message: errDesc }, outStatus);
    }

    const openId = String(result.openId || result.user?.openId || "").trim();
    const internalUid = String(result.userId || result.user?.userId || "").trim();
    const userObj = result.user || {};
    const displayName = String(userObj.nickname || openId.slice(0, 12))
      .trim()
      .replace(/[<>"'`]/g, "")
      .slice(0, 48);
    const avatar = String(userObj.avatar || "").trim().slice(0, 300);
    const maskedEmail = String(userObj.maskedEmail || "").trim().slice(0, 120);

    // CC-08：以 Oopbuy 明确确认的新注册身份为准（缺少 isNewUser 字段或为 false 时均判为老用户，严防拉新奖励与统计失真）
    const rawIsNew = result.isNewUser ?? userObj.isNewUser ?? result.is_new_user ?? userObj.is_new_user;
    const isNewOopbuyUser = rawIsNew === true || rawIsNew === 1 || rawIsNew === "true" || rawIsNew === "1";

    return finalizeOopbuyIdentity({
      request,
      env,
      currentUser,
      openId,
      internalUid,
      displayName,
      email: maskedEmail,
      avatar,
      isNewOopbuyUser,
      refCode,
      mode: redirectUri === APP_BRIDGE_REDIRECT_URI ? "app_bridge" : "oauth",
    });
  }

  // 4. 隔离测试环境下的 Mock 授权（生产环境或配置真实凭据后严禁调用）
  if (action === "mock_login") {
    if (realOAuth || !isTestMockEnabled(env)) {
      return jsonWithCookie(
        { error: "Mock Oopbuy login is disabled on this environment", code: "MOCK_AUTH_DISABLED" },
        403
      );
    }
    if (!currentUser) return jsonWithCookie({ error: "Session required" }, 401);

    const st = await verifyJsonToken(body.state, secret);
    if (!st || st.u !== currentUser.id || Date.now() - Number(st.t || 0) > STATE_TTL_MS) {
      return jsonWithCookie({ error: "Authorization state expired, please try again" }, 400);
    }

    const mode = body.mode === "register" ? "register" : "login";
    const rawAccount = String(body.account || "").trim().toLowerCase().slice(0, 100);
    if (rawAccount.length < 3) {
      return jsonWithCookie({ error: "Please enter an Oopbuy email or username (min 3 chars)" }, 400);
    }
    const displayName = String(body.display_name || rawAccount.split("@")[0] || rawAccount)
      .trim()
      .replace(/[<>"'`]/g, "")
      .slice(0, 32);

    const uidHash = await sha256Hex(`oopbuy:${rawAccount}`);
    const openId = `opb_${uidHash.slice(0, 12)}`;
    const existingCloud = await loadUserByOopbuyUid(env, openId);

    if (mode === "register" && existingCloud) {
      return jsonWithCookie(
        { error: "This Oopbuy account is already registered — please switch to Sign In", code: "ACCOUNT_EXISTS" },
        409
      );
    }
    if (!existingCloud && currentUser.oopbuy_uid && currentUser.oopbuy_uid !== openId) {
      return jsonWithCookie(
        { error: "Current session is already linked to another Oopbuy account. Log out first to switch." },
        409
      );
    }

    return finalizeOopbuyIdentity({
      request,
      env,
      currentUser,
      openId,
      internalUid: `mock_uid_${uidHash.slice(0, 8)}`,
      displayName,
      email: rawAccount.includes("@") ? rawAccount : `${rawAccount}@oopbuy.user`,
      avatar: "",
      isNewOopbuyUser: mode === "register",
      mode,
    });
  }

  return jsonWithCookie({ error: "Unsupported action" }, 400);
}
