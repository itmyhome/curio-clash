// Oopbuy 账号关联 / 注册 / 跨端登录 / 首局后资产锚定软弹窗（支持真实 OAuth 2.0 PKCE + App Bridge + 本地 Mock 兜底）
import { apiPost, hydrateClientCards } from "./api.js";
import { esc } from "./i18n.js";
import {
  LOGGED_OUT_KEY,
  authenticateViaAppBridge,
  hasOopbuyAppOAuthBridge,
  startWebOAuthRedirect,
} from "./oopbuy_sso.js";

/**
 * 第 1 局盲斗结束后的黄金引导弹窗：
 * 展示玩家刚刚亲手开出的 3 张最高稀有度珍品，强化“临时浏览器易丢失 → 关联 Oopbuy 云同步 + 秒领 +2 木箱 + 100 金粉”
 */
export async function openFirstDuelOopbuyPrompt(ctx) {
  const p = ctx.profile;
  if (!p || p.oopbuy?.bound) return;
  if (sessionStorage.getItem("cc_oopbuy_prompted") === "1") return;
  sessionStorage.setItem("cc_oopbuy_prompted", "1");

  const zh = ctx.lang === "zh";
  const ownedMap = await hydrateClientCards((p.owned_iids || []).slice(0, 40));
  const top3 = (p.owned_iids || [])
    .map((id) => ownedMap.get(id))
    .filter(Boolean)
    .sort((a, b) => b.tier_idx - a.tier_idx || (b.iconic ? 1 : 0) - (a.iconic ? 1 : 0))
    .slice(0, 3);

  ctx.openModal(`
    <div style="text-align:center;margin-bottom:10px">
      <span class="badge tier-UR" style="font-size:12px;padding:4px 10px">🏛️ ${zh ? "Oopbuy 官方联名云存档" : "Oopbuy Cloud Vault Sync"}</span>
      <h3 style="margin:10px 0 6px;color:var(--gold);font-size:18px">
        ${zh ? `你的 ${p.owned_count} 件珍品暂存在临时浏览器里！` : `Your ${p.owned_count} artifacts are only saved in this browser!`}
      </h3>
      <p style="font-size:12px;color:var(--muted);margin:0">
        ${zh ? "清理缓存或换设备会永久丢失当前图鉴。关联 / 注册 Oopbuy 账号立刻云端锁定，并送新人补给大礼：" : "Clearing browser cache will wipe your vault. Link or register an Oopbuy account to save permanently & claim a welcome drop:"}
      </p>
    </div>

    ${top3.length ? `
      <div style="display:grid;grid-template-columns:repeat(${top3.length},minmax(0,1fr));gap:8px;margin:12px 0">
        ${top3.map((c) => `
          <div style="min-width:0;background:#0f1420;border:1px solid var(--border);border-radius:10px;padding:6px;text-align:center">
            <span class="badge tier-${c.tier}" style="font-size:10px">${c.iconic ? "⭐" : ""}${c.tier}</span>
            <img src="${esc(c.img_url)}" style="width:100%;height:78px;object-fit:contain;margin:4px 0;background:#0a0d14;border-radius:6px" />
            <div style="font-size:11px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.short_title)}</div>
          </div>`).join("")}
      </div>` : ""}

    <div style="background:#101828;border:1px solid rgba(245,197,66,.35);border-radius:10px;padding:10px 12px;margin-bottom:14px;font-size:12px;line-height:1.7">
      <div>✅ <strong>${zh ? "永久跨端云同步" : "Cloud Cross-Device Sync"}</strong>：${zh ? "手机 / 电脑登录 Oopbuy 随时接着玩" : "Sign in with Oopbuy on any device"}</div>
      <div>✅ <strong>${zh ? "立刻到账 +2 免费木箱 + 100 修复金粉" : "Instant +2 Free Crates + 100 Dust"}</strong>：${zh ? "马上多开 10 张新文物" : "Unbox 10 more artifacts right away"}</div>
      <div>✅ <strong>${zh ? "解锁 Oopbuy 联动任务中心" : "Unlock Oopbuy Missions"}</strong>：${zh ? "每日逛商城、首单、拉新领高闪红木箱" : "Earn crates from daily mall browse & orders"}</div>
    </div>

    <div style="display:flex;flex-direction:column;gap:8px">
      <button class="btn" id="btnPromptLinkOopbuy" style="width:100%;font-size:14px;padding:12px">
        ⚡ ${zh ? "一键注册 / 关联 Oopbuy 账号（领 +2 箱 + 100 金粉）" : "Link / Register Oopbuy Account (+2 Crates & +100 Dust)"}
      </button>
      <button class="btn sec sm" id="btnPromptGuestLater" style="width:100%">
        ${zh ? "先以游客身份继续（稍后可在右上角绑定）" : "Continue as Guest (Link anytime in top bar)"}
      </button>
    </div>
  `, (m) => {
    // 隐藏默认关闭按钮避免底部重复，保留清晰的双按钮决策
    const defClose = m.querySelector("#modalCloseBtn");
    if (defClose) defClose.style.display = "none";
    m.querySelector("#btnPromptLinkOopbuy").onclick = () => openOopbuyAuthModal(ctx, "register");
    m.querySelector("#btnPromptGuestLater").onclick = () => ctx.closeModal();
  });
}

/**
 * 统一 Oopbuy 注册 / 关联 / 登录弹窗
 * - 生产配置 OOPBUY_OAUTH_URL 后直接跳转 Oopbuy 官方 OAuth2 授权页
 * - 未配置时提供完整本地 Oopbuy 模拟授权面板（支持新注册、老账号登录与无损位图合并）
 */
export async function openOopbuyAuthModal(ctx, initialMode = "register", { forceLogin = false } = {}) {
  const zh = ctx.lang === "zh";
  const authRes = await apiPost("/api/v1/oopbuy-auth", { action: "authorize_url" });
  if (!authRes.ok) {
    return ctx.toast(authRes.data.error || "Oopbuy auth unavailable");
  }

  // 真实 Oopbuy OAuth 2.0 + PKCE (S256) 或 App WebView Bridge 主动登录模式
  if (authRes.data.mode === "oauth") {
    ctx.closeModal();
    if (hasOopbuyAppOAuthBridge()) {
      ctx.toast(zh ? "🔗 正在唤起 Oopbuy App 登录…" : "🔗 Opening Oopbuy App Sign-In…");
      const bRes = await authenticateViaAppBridge(authRes.data, "oauthLogin");
      if (bRes.ok && bRes.loggedIn && bRes.data?.profile) {
        ctx.setProfile(bRes.data.profile);
        if (bRes.data.bind_reward_granted) {
          ctx.toast(zh ? `🎉 已关联 Oopbuy「${bRes.data.profile.oopbuy.name}」！+2 免费木箱与 +100 金粉已到账！` : `🎉 Linked Oopbuy (${bRes.data.profile.oopbuy.name})! +2 Crates & +100 Dust!`);
        } else {
          ctx.toast(zh ? `✅ 已登录 Oopbuy「${bRes.data.profile.oopbuy.name}」！` : `✅ Signed in as ${bRes.data.profile.oopbuy.name}!`);
        }
        ctx.render();
      } else if (bRes.error === "user_cancelled") {
        ctx.toast(zh ? "已取消 Oopbuy 登录" : "Oopbuy sign-in cancelled");
      } else {
        ctx.toast(zh ? `Oopbuy App 登录未完成 (${bRes.error || "failed"})` : `Oopbuy App sign-in failed (${bRes.error || "error"})`);
      }
      return;
    }

    await startWebOAuthRedirect(authRes.data, {
      prompt: forceLogin ? "login" : "",
      lang: ctx.lang,
    });
    return;
  }

  const stateToken = authRes.data.state;
  let activeMode = initialMode === "login" ? "login" : "register";

  const drawAuth = () => {
    ctx.openModal(`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
        <h3 style="margin:0;color:var(--gold)">🔗 ${zh ? "Oopbuy 账号关联与登录" : "Oopbuy Account Link & Sign In"}</h3>
        <span class="badge" style="color:#8ab4f8">${zh ? "本地联调模拟授权" : "Local OAuth Mock"}</span>
      </div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:12px">
        ${zh
          ? "首次关联 / 注册即刻赠送 <strong style='color:var(--gold)'>+2 免费木箱 + 100 金粉</strong>；已有存档的老账号登录会自动无损合并你当前游客抽到的全部藏品！"
          : "First-time link grants <strong style='color:var(--gold)'>+2 Free Crates + 100 Dust</strong>. Signing into an existing Oopbuy vault automatically merges your guest artifacts!"}
      </div>

      <div style="display:flex;gap:8px;margin-bottom:12px">
        <button class="chip-btn ${activeMode === "register" ? "active" : ""}" id="tabObReg" style="flex:1">
          ✨ ${zh ? "注册新 Oopbuy 账号" : "Register New Oopbuy"}
        </button>
        <button class="chip-btn ${activeMode === "login" ? "active" : ""}" id="tabObLogin" style="flex:1">
          🔑 ${zh ? "登录已有 Oopbuy 账号" : "Sign In Existing Oopbuy"}
        </button>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px">
        <div>
          <label style="font-size:12px;color:var(--muted);display:block;margin-bottom:4px">
            ${zh ? "Oopbuy 邮箱 / 用户名" : "Oopbuy Email or Username"}
          </label>
          <input class="input" id="inpObAccount" placeholder="${zh ? "例如：alice@oopbuy.com" : "e.g. alice@oopbuy.com"}" />
        </div>
        ${activeMode === "register" ? `
          <div>
            <label style="font-size:12px;color:var(--muted);display:block;margin-bottom:4px">
              ${zh ? "馆长显示昵称（选填）" : "Display Name (Optional)"}
            </label>
            <input class="input" id="inpObName" placeholder="${zh ? "默认取邮箱前缀" : "Defaults to email prefix"}" />
          </div>
          <div style="font-size:11px;color:var(--green);background:#0f1b16;border:1px solid rgba(52,211,153,.3);border-radius:8px;padding:8px 10px">
            🎁 ${zh ? "若你通过好友邀请链接进入，完成此步新注册 + 打完 1 局盲斗，即可同时帮好友解锁拉新奖励！" : "Invited by a friend? Completing new registration + 1 duel unlocks their referral reward!"}
          </div>
        ` : `
          <div style="font-size:11px;color:#93c5fd;background:#0f1728;border:1px solid rgba(96,165,250,.3);border-radius:8px;padding:8px 10px">
            ☁️ ${zh ? "跨设备登录提示：输入你之前注册过的 Oopbuy 邮箱即可切回云端主存档，当前游客的新藏品会自动并入！" : "Cross-device sync: enter your existing Oopbuy email to load your cloud vault and merge guest cards."}
          </div>
        `}
        <button class="btn" id="btnSubmitObAuth" style="width:100%;padding:11px">
          ${activeMode === "register"
            ? (zh ? "⚡ 注册并关联 Oopbuy（领 +2 箱 + 100 金粉）" : "⚡ Register & Link Oopbuy (+2 Crates & +100 Dust)")
            : (zh ? "🔑 登录 Oopbuy 并同步云存档" : "🔑 Sign In & Sync Cloud Vault")}
        </button>
      </div>
      <div style="font-size:11px;color:var(--muted);margin-top:10px">
        ${zh ? "💡 上线配置 OOPBUY_OAUTH_URL 与 OOPBUY_CLIENT_ID 后，此步骤将无缝跳转 Oopbuy 官方 OAuth2 授权页。" : "💡 In production with OOPBUY_OAUTH_URL configured, this redirects seamlessly to Oopbuy OAuth2."}
      </div>
    `, (m) => {
      m.querySelector("#tabObReg").onclick = () => { activeMode = "register"; drawAuth(); };
      m.querySelector("#tabObLogin").onclick = () => { activeMode = "login"; drawAuth(); };
      const inpAcc = m.querySelector("#inpObAccount");
      if (inpAcc) inpAcc.focus();

      m.querySelector("#btnSubmitObAuth").onclick = async () => {
        const account = (m.querySelector("#inpObAccount")?.value || "").trim();
        const displayName = (m.querySelector("#inpObName")?.value || "").trim();
        if (account.length < 3) {
          return ctx.toast(zh ? "请输入至少 3 位 Oopbuy 邮箱或用户名" : "Enter at least 3 characters");
        }
        const btn = m.querySelector("#btnSubmitObAuth");
        btn.disabled = true;
        const r = await apiPost("/api/v1/oopbuy-auth", {
          action: "mock_login",
          mode: activeMode,
          account,
          display_name: displayName,
          state: stateToken,
        });
        btn.disabled = false;
        if (!r.ok) {
          return ctx.toast(r.data.error || "Auth failed");
        }
        ctx.setProfile(r.data.profile);
        ctx.closeModal();
        if (r.data.merged_from_guest) {
          ctx.toast(zh ? `☁️ 已切回 Oopbuy 云存档「${r.data.profile.oopbuy.name}」，游客藏品已无损合并！` : `☁️ Signed in as ${r.data.profile.oopbuy.name} & merged guest cards!`);
        } else if (r.data.bind_reward_granted) {
          ctx.toast(zh ? `🎉 已关联 Oopbuy「${r.data.profile.oopbuy.name}」！+2 免费木箱与 +100 金粉已到账！` : `🎉 Linked Oopbuy (${r.data.profile.oopbuy.name})! +2 Crates & +100 Dust delivered!`);
        } else {
          ctx.toast(zh ? `✅ 已登录 Oopbuy「${r.data.profile.oopbuy.name}」！` : `✅ Signed in as ${r.data.profile.oopbuy.name}!`);
        }
        ctx.render();
      };
    });
  };

  drawAuth();
}

/**
 * 已绑定 Oopbuy 账号的个人中心弹窗（展示云同步状态、UID、快捷进任务中心、退出登录切号）
 */
export function openOopbuyAccountModal(ctx) {
  const zh = ctx.lang === "zh";
  const ob = ctx.profile?.oopbuy;
  if (!ob?.bound) return openOopbuyAuthModal(ctx, "register");

  ctx.openModal(`
    <h3 style="margin-top:0;color:var(--green)">👤 ${zh ? "已关联 Oopbuy 云存档" : "Oopbuy Cloud Vault Connected"}</h3>
    <div style="background:#0f1420;border:1px solid var(--border);border-radius:10px;padding:12px;font-size:13px;line-height:1.8">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">
        ${ob.avatar ? `<img src="${esc(ob.avatar)}" alt="" style="width:40px;height:40px;border-radius:50%;object-fit:cover;border:1px solid var(--green)" />` : ""}
        <div>
          <div><strong>${zh ? "Oopbuy 昵称" : "Oopbuy Name"}</strong>：${esc(ob.name)}</div>
          ${ob.email ? `<div style="font-size:12px;color:var(--muted)">${esc(ob.email)}</div>` : ""}
        </div>
      </div>
      <div><strong>Oopbuy OpenID</strong>：<code>${esc(ob.uid)}</code></div>
      ${ob.internal_uid ? `<div><strong>Oopbuy UserID</strong>：<code>${esc(ob.internal_uid)}</code></div>` : ""}
      <div><strong>${zh ? "馆长编号" : "Curator Tag"}</strong>：${esc(ctx.profile.short_tag)} · ${zh ? `已藏 ${ctx.profile.owned_count} 件文物` : `${ctx.profile.owned_count} artifacts`}</div>
      <div style="color:var(--green);font-size:12px;margin-top:4px">☁️ ${zh ? "图鉴、展柜与金粉已实时云端保存，换设备登录同一 Oopbuy 账号即可无缝续玩。" : "Your vault is synced to the cloud. Sign in on any device to continue."}</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
      <button class="btn sm" id="btnObGoMissions">🎯 ${zh ? "前往 Oopbuy 任务中心" : "Open Oopbuy Missions"}</button>
      <button class="btn sec sm" id="btnObSwitch">🔄 ${zh ? "切换 Oopbuy 账号" : "Switch Account"}</button>
      <button class="btn sec sm" id="btnObLogout" style="color:var(--red);border-color:rgba(248,113,113,.4)">
        ${zh ? "退出登录" : "Log Out"}
      </button>
    </div>
  `, (m) => {
    m.querySelector("#btnObGoMissions").onclick = () => {
      ctx.closeModal();
      ctx.navigate("missions");
    };
    m.querySelector("#btnObSwitch").onclick = () => openOopbuyAuthModal(ctx, "login", { forceLogin: true });
    m.querySelector("#btnObLogout").onclick = async () => {
      await apiPost("/api/v1/oopbuy-auth", { action: "logout" });
      sessionStorage.removeItem("cc_oopbuy_prompted");
      sessionStorage.removeItem("cc_active_duel");
      sessionStorage.setItem(LOGGED_OUT_KEY, "1");
      location.reload();
    };
  });
}
