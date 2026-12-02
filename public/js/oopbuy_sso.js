// Oopbuy OAuth 2.0 (Authorization Code + PKCE S256) + 浏览器静默免登 (prompt=none) + App WebView JS Bridge 前端 SDK
// 严格遵循《Oopbuy OAuth 2.0 / SSO 与 App 静默免登接入指南 v1.1》
import { apiPost } from "./api.js";

export const OAUTH_TX_KEY = "oopbuy_oauth_tx_v1";
export const SILENT_PROBE_KEY = "oopbuy_silent_sso_attempted_v1";
export const LOGGED_OUT_KEY = "oopbuy_logged_out_v1";
export const AUTH_FLASH_KEY = "oopbuy_auth_flash_v1";

let cachedConfig = null;

export function base64UrlEncode(bytes) {
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * 生成符合 RFC 7636 的 PKCE S256 verifier (43 字符) 与 challenge
 */
export async function createPkcePair() {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const verifier = base64UrlEncode(randomBytes);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = base64UrlEncode(new Uint8Array(digest));
  return { verifier, challenge };
}

export function createRandomState() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/**
 * 识别 Oopbuy App 内嵌 WebView OAuth JS Bridge（规范 §5.1）
 */
export function hasOopbuyAppOAuthBridge() {
  return Boolean(
    typeof window !== "undefined" &&
      window.flutter_inappwebview &&
      typeof window.flutter_inappwebview.callHandler === "function"
  );
}

/**
 * 带 4 秒超时保护的 App Bridge 调用（规范 §5.3）
 */
export async function callBridgeWithTimeout(handler, payload, timeoutMs = 4000) {
  const bridge = window.flutter_inappwebview;
  if (!bridge || typeof bridge.callHandler !== "function") {
    throw new Error("OOPBUY_BRIDGE_UNAVAILABLE");
  }
  return Promise.race([
    bridge.callHandler(handler, payload),
    new Promise((_, reject) => setTimeout(() => reject(new Error("OOPBUY_BRIDGE_TIMEOUT")), timeoutMs)),
  ]);
}

export function isMobileViewport() {
  const ua = navigator.userAgent || "";
  return /Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(ua) || window.innerWidth <= 768;
}

export async function getOopbuyConfig(forceRefresh = false) {
  if (cachedConfig && !forceRefresh) return cachedConfig;
  const res = await apiPost("/api/v1/oopbuy-auth", { action: "config" });
  if (res.ok) {
    cachedConfig = res.data;
    return cachedConfig;
  }
  return null;
}

/**
 * 发起 Web 顶层 OAuth 2.0 + PKCE 授权跳转（支持普通登录 / prompt=none 静默探测 / prompt=login 强制重登）
 */
export async function startWebOAuthRedirect(cfg, { prompt = "", lang = "zh", returnTo = "" } = {}) {
  const state = createRandomState();
  const { verifier, challenge } = await createPkcePair();
  const safeReturn = returnTo || (window.location.pathname + window.location.search) || "/";

  // 暂存一次性 state 与 PKCE verifier，回调页校验后立即销毁
  try {
    sessionStorage.setItem(
      OAUTH_TX_KEY,
      JSON.stringify({
        state,
        verifier,
        redirectUri: cfg.redirect_uri,
        returnTo: safeReturn,
        isSilent: prompt === "none",
        createdAt: Date.now(),
      })
    );
  } catch {}

  const authBase = isMobileViewport() ? cfg.auth_base_h5 : cfg.auth_base_pc;
  const authUrl = new URL("/oauth/authorize", authBase);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", cfg.client_id);
  authUrl.searchParams.set("redirect_uri", cfg.redirect_uri);
  authUrl.searchParams.set("scope", cfg.scope || "openid profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("lang", lang === "zh" ? "zh_CN" : "en_US");
  if (prompt) authUrl.searchParams.set("prompt", prompt);

  if (prompt === "none") {
    window.location.replace(authUrl.toString());
  } else {
    try { sessionStorage.removeItem(LOGGED_OUT_KEY); } catch {}
    window.location.assign(authUrl.toString());
  }
}

/**
 * 通过 Oopbuy App JS Bridge 获取一次性 code 并在服务端换票（规范 §5.2 & §5.3）
 * @param {object} cfg Oopbuy 公开配置
 * @param {'oauthGetCode'|'oauthLogin'} handler Bridge 方法名
 */
export async function authenticateViaAppBridge(cfg, handler = "oauthGetCode") {
  if (!hasOopbuyAppOAuthBridge()) {
    return { ok: false, error: "BRIDGE_UNAVAILABLE" };
  }
  const state = createRandomState();
  const { verifier, challenge } = await createPkcePair();

  try {
    const res = await callBridgeWithTimeout(
      handler,
      {
        clientId: cfg.client_id,
        state,
        scope: cfg.scope || "openid profile",
        codeChallenge: challenge,
        codeChallengeMethod: "S256",
      },
      handler === "oauthLogin" ? 120000 : 4000
    );

    if (!res || !res.ok) {
      return { ok: false, loggedIn: false, error: res?.error || "bridge_failed", detail: res?.errorDescription || "" };
    }
    if (!res.loggedIn || !res.code) {
      return { ok: true, loggedIn: false };
    }
    if (res.state !== state) {
      return { ok: false, error: "state_mismatch" };
    }

    const ex = await apiPost("/api/v1/oopbuy-auth", {
      action: "exchange",
      code: res.code,
      code_verifier: verifier,
      redirect_uri: res.redirectUri || "app://oopbuy-bridge",
    });
    if (!ex.ok) {
      return { ok: false, error: ex.data?.error || "exchange_failed", detail: ex.data?.message || "" };
    }
    return { ok: true, loggedIn: true, data: ex.data };
  } catch (err) {
    return { ok: false, error: err?.message || "bridge_error" };
  }
}

/**
 * 首页启动时自动执行的静默免登流程：
 * 1. 若在 Oopbuy App WebView 中：优先调 oauthGetCode 无跳转免登（同时自动检测 App 换号！）
 * 2. 若在普通 PC / H5 浏览器中且未登录 Oopbuy：单会话最多探测 1 次 prompt=none，防死循环
 */
export async function tryAutoSilentLogin(ctx, { hasInboundModal = false } = {}) {
  const cfg = await getOopbuyConfig();
  if (!cfg || cfg.mode !== "oauth" || !cfg.client_id) return false;

  // 路径 A：Oopbuy App WebView 静默免登（零跳转 + 支持 App 换号自动同步）
  if (hasOopbuyAppOAuthBridge()) {
    const res = await authenticateViaAppBridge(cfg, "oauthGetCode");
    if (res.ok && res.loggedIn && res.data?.profile) {
      const prevUid = ctx.profile?.oopbuy?.uid || "";
      ctx.setProfile(res.data.profile);
      if (res.data.bind_reward_granted) {
        ctx.toast(
          ctx.lang === "zh"
            ? `🎉 Oopbuy App 已静默登录「${res.data.profile.oopbuy.name}」！+2 免费木箱与 +100 金粉已到账！`
            : `🎉 Signed in via Oopbuy App (${res.data.profile.oopbuy.name})! +2 Crates & +100 Dust!`
        );
      } else if (res.data.switched_account || (prevUid && prevUid !== res.data.profile.oopbuy.uid)) {
        ctx.toast(
          ctx.lang === "zh"
            ? `🔄 已同步切换至 Oopbuy 账号「${res.data.profile.oopbuy.name}」`
            : `🔄 Switched to Oopbuy account (${res.data.profile.oopbuy.name})`
        );
      }
      ctx.render();
      return true;
    }
    return false;
  }

  // 路径 B：PC / H5 浏览器顶层静默探测 prompt=none（规范 §3.1 & §5.4）
  if (ctx.profile?.oopbuy?.bound) return false;
  if (!cfg.silent_sso_enabled || hasInboundModal) return false;
  try {
    if (sessionStorage.getItem(LOGGED_OUT_KEY) === "1") return false;
    if (sessionStorage.getItem(SILENT_PROBE_KEY) === "1") return false;
    sessionStorage.setItem(SILENT_PROBE_KEY, "1");
  } catch {
    return false;
  }

  await startWebOAuthRedirect(cfg, { prompt: "none", lang: ctx.lang });
  return true;
}
