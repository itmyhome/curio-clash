// Oopbuy Web OAuth 2.0 授权回调处理器 (/auth/oopbuy/callback)
// 强校验 state 防 CSRF -> 携带 PKCE code_verifier 交后端 Back-channel 换票 -> 安全回到来源页
import { AUTH_FLASH_KEY, OAUTH_TX_KEY } from "./oopbuy_sso.js";

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showError(title, desc, returnTo = "/") {
  const box = document.getElementById("cbBox");
  box.innerHTML = `
    <div style="font-size:32px;margin-bottom:8px">⚠️</div>
    <h3 style="margin:0 0 8px;color:#fca5a5">${esc(title)}</h3>
    <p style="font-size:12px;color:var(--muted);margin:0 0 16px;line-height:1.6">${esc(desc)}</p>
    <a class="btn" href="${esc(returnTo)}" style="display:inline-block;text-decoration:none">← 返回 Curio Clash</a>
  `;
}

async function runCallback() {
  const params = new URLSearchParams(window.location.search);
  const code = (params.get("code") || "").trim();
  const state = (params.get("state") || "").trim();
  const error = (params.get("error") || "").trim();
  const errorDesc = (params.get("error_description") || "").trim();

  // 立即读取并销毁暂存的一次性 OAuth 事务上下文（防重放）
  let tx = null;
  try {
    const raw = sessionStorage.getItem(OAUTH_TX_KEY);
    sessionStorage.removeItem(OAUTH_TX_KEY);
    if (raw) tx = JSON.parse(raw);
  } catch {}

  const returnTo = tx?.returnTo && tx.returnTo.startsWith("/") ? tx.returnTo : "/";

  // 1. 强校验 CSRF state（规范 §1 & §7 #7④）
  if (!tx || !tx.state || !state || state !== tx.state) {
    return showError(
      "安全校验未通过（State 不匹配）",
      "本次授权状态已失效或存在跨站篡改风险，请返回游戏重新发起 Oopbuy 登录。",
      "/"
    );
  }

  // 2. 处理 Oopbuy 错误回调（规范 §6.1）
  if (error) {
    // 静默探测未登录 / 需用户确认：安静保持游客态跳回来源页，绝不循环重试！
    if (error === "login_required" || error === "consent_required") {
      window.location.replace(returnTo);
      return;
    }
    if (error === "access_denied" || error === "user_cancelled") {
      try {
        sessionStorage.setItem(AUTH_FLASH_KEY, JSON.stringify({ type: "info", msg_zh: "已取消 Oopbuy 授权，你可以继续以游客游玩。", msg_en: "Oopbuy sign-in cancelled. Continuing as guest." }));
      } catch {}
      window.location.replace(returnTo);
      return;
    }
    return showError(
      `Oopbuy 授权失败 (${error})`,
      errorDesc || "Oopbuy 认证服务暂时不可用，请稍后重试。",
      returnTo
    );
  }

  if (!code || !tx.verifier) {
    return showError("缺少授权凭据", "未收到有效的授权码或 PKCE 验证串，请重新尝试登录。", returnTo);
  }

  // 3. 将一次性 code + PKCE code_verifier 提交我方后端完成 Back-channel 换票建会话
  try {
    const resp = await fetch("/api/v1/oopbuy-auth", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "exchange",
        code,
        code_verifier: tx.verifier,
        redirect_uri: tx.redirectUri,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok) {
      return showError(
        `登录换票失败 (${data.error || resp.status})`,
        data.message || data.detail || "授权码可能已过期（有效期 60 秒）或校验未通过，请返回重试。",
        returnTo
      );
    }

    const name = data.profile?.oopbuy?.name || "Oopbuy";
    let flash = {
      msg_zh: `✅ 已登录 Oopbuy「${name}」！`,
      msg_en: `✅ Signed in as Oopbuy (${name})!`,
    };
    if (data.merged_from_guest) {
      flash = {
        msg_zh: `☁️ 已切回 Oopbuy 云存档「${name}」，游客藏品已无损合并！`,
        msg_en: `☁️ Synced Oopbuy vault (${name}) & merged guest artifacts!`,
      };
    } else if (data.bind_reward_granted) {
      flash = {
        msg_zh: `🎉 已关联 Oopbuy「${name}」！+2 免费木箱与 +100 金粉已到账！`,
        msg_en: `🎉 Linked Oopbuy (${name})! +2 Free Crates & +100 Dust delivered!`,
      };
    }
    try { sessionStorage.setItem(AUTH_FLASH_KEY, JSON.stringify(flash)); } catch {}
    window.location.replace(returnTo);
  } catch (err) {
    showError("网络通信异常", `无法连接服务端完成换票：${err.message}`, returnTo);
  }
}

runCallback();
