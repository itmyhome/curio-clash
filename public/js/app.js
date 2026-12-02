// 《奇珍对撞 Curio Clash》V1.0 独立游戏化主入口
// 特性开关驱动（indie_v1 极简 4 入口 + 动态懒加载非核心模块）+ 顶部全局音效 + EN-First 语言分流 + 首屏进度兜底 + 轻量漏斗埋点
import { apiPost, getCatalogSummary, hydrateClientCards } from "./api.js";
import { renderCodexView } from "./codex_view.js";
import { renderCratesView } from "./crate_view.js";
import { isSfxEnabled, toggleSfx } from "./duel_sfx.js";
import { esc, getLang, loadCuratedZhNames, setLang, sizeBadge, tOf, yearLabel } from "./i18n.js";
import { openInboundSocialModal, renderSocialView } from "./social_view.js";
import { openDetailedRulesModal } from "./rules_modal.js";
import { renderLeaderboardView, setLeaderboardTab } from "./leaderboard_view.js";
import { renderBlitzView } from "./blitz_view.js";
import { renderBalatroView } from "./balatro_view.js";
import { openDustModal, openGuestTagModal } from "./dust_modal.js";

const PENDING_CHALLENGE_KEY = "cc_pending_challenge";
const PENDING_TRADE_KEY = "cc_pending_trade";
const ANON_ID_KEY = "cc_anon_id";

// 轻量内联 SVG 线性图标（去系统原生 Emoji 塑料感）
const ICON_SFX_ON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const ICON_SFX_OFF = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;

function loadSessionVal(k) {
  try { return sessionStorage.getItem(k) || ""; } catch { return ""; }
}
function saveSessionVal(k, v) {
  try {
    if (v) sessionStorage.setItem(k, String(v));
    else sessionStorage.removeItem(k);
  } catch {}
}

function getOrCreateAnonId() {
  try {
    let id = localStorage.getItem(ANON_ID_KEY);
    if (!id) {
      id = `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(ANON_ID_KEY, id);
    }
    return id;
  } catch {
    return "anon";
  }
}

// 轻量遥测发送（节流防刷，永不阻塞主交互）
const reportedErrors = new Set();
let errorCount = 0;

function sendTelemetry(payload) {
  try {
    const body = JSON.stringify({ anon_id: getOrCreateAnonId(), ...payload });
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      navigator.sendBeacon("/api/v1/telemetry", blob);
    } else {
      fetch("/api/v1/telemetry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {}
}

function installGlobalErrorMonitor() {
  const report = (kind, message, stack = "") => {
    if (errorCount >= 6) return;
    const key = `${kind}:${String(message || "").slice(0, 120)}`;
    if (reportedErrors.has(key)) return;
    reportedErrors.add(key);
    errorCount += 1;
    sendTelemetry({
      event: "client_error",
      mode: ctx.tab || "boot",
      meta: { kind, message: String(message || "").slice(0, 260), stack: String(stack || "").slice(0, 400) },
    });
  };
  window.addEventListener("error", (ev) => {
    report("error", ev?.message || "Script error", ev?.error?.stack || `${ev?.filename || ""}:${ev?.lineno || 0}`);
  });
  window.addEventListener("unhandledrejection", (ev) => {
    const reason = ev?.reason;
    report("rejection", reason?.message || String(reason || "Unhandled rejection"), reason?.stack || "");
  });
}

// 非 V1.0 模块按需动态加载缓存（确保 indie_v1 首屏零多余脚本下载）
const lazyCache = {};
async function loadLazy(name, loader) {
  if (!lazyCache[name]) lazyCache[name] = loader();
  return lazyCache[name];
}

const ctx = {
  lang: getLang(),
  tab: "blitz",
  profile: null,
  totalCatalog: 24081,
  pendingChallenge: loadSessionVal(PENDING_CHALLENGE_KEY),
  pendingTrade: loadSessionVal(PENDING_TRADE_KEY),
  focusRecovery: false,
  localRecoveryCode: localStorage.getItem("cc_recovery") || "",
  track(event, mode = "", meta = null) {
    sendTelemetry({ event, mode: mode || this.tab, meta: meta || undefined });
  },
  setPendingChallenge(code) {
    this.pendingChallenge = String(code || "").trim().toUpperCase();
    saveSessionVal(PENDING_CHALLENGE_KEY, this.pendingChallenge);
    renderOnboardingBar();
  },
  clearPendingChallenge() {
    this.setPendingChallenge("");
  },
  setPendingTrade(code) {
    this.pendingTrade = String(code || "").trim().toUpperCase();
    saveSessionVal(PENDING_TRADE_KEY, this.pendingTrade);
    renderOnboardingBar();
  },
  clearPendingTrade() {
    this.setPendingTrade("");
  },
  setProfile(p) {
    this.profile = p;
    this.nextResetDeadline = performance.now() + p.next_reset_sec * 1000;
    renderHeader();
    renderNav();
    renderOnboardingBar();
    if (p.social_alerts && p.social_alerts.length) {
      const a = p.social_alerts[0];
      this.toast(
        this.lang === "zh"
          ? `馆际捷报：你的 ${a.kind === "gift" ? "赠礼" : "换卡函"} /${a.code} 已被 ${a.claimed_tag} 成交！`
          : `Provenance Alert: ${a.claimed_tag} claimed your ${a.kind} /${a.code}!`
      );
    }
  },
  refreshNav() {
    renderNav();
  },
  async navigate(tab) {
    const f = this.profile?.features || {};
    // 若当前在 indie_v1 模式且目标为隐藏模块，平滑引导至对应 V1.0 核心玩法
    if (f.is_indie_v1) {
      if (tab === "arcade" || tab === "duel" || tab === "showcase") tab = "balatro";
      if (tab === "missions" || tab === "shop") tab = "codex";
    }
    if (this.tab === "arcade" && tab !== "arcade") {
      window.dispatchEvent(new Event("cc-arcade-flush"));
      try {
        if (location.search.includes("tab=arcade") || location.hash.startsWith("#arcade")) {
          history.replaceState({}, "", "/");
        }
      } catch {}
    }
    if (this.tab !== tab) window.scrollTo(0, 0);
    if (tab !== "shop") this.focusRecovery = false;
    this.tab = tab;
    if (tab === "duel") {
      const mod = await loadLazy("duel", () => import("./duel_view.js"));
      mod.prepareEnterDuelTab(this.profile?.id);
    }
    this.render();
  },
  async openArcade(gameId = "", opts = null) {
    if (this.profile?.features?.arcade_enabled === false) {
      return this.navigate("balatro");
    }
    if (this.tab === "arcade") {
      window.dispatchEvent(new Event("cc-arcade-flush"));
    }
    const mod = await loadLazy("arcade", () => import("./arcade_view.js"));
    if (gameId) mod.setArcadeTarget(gameId, opts);
    if (this.tab !== "arcade") window.scrollTo(0, 0);
    this.focusRecovery = false;
    this.tab = "arcade";
    this.render();
  },
  openLeaderboard(boardId = "") {
    if (boardId) {
      setLeaderboardTab(boardId);
      this.preferredLeaderboardBoard = boardId;
    }
    this.navigate("leaderboard");
  },
  render() {
    // 切换页面时默认解除世界巡展牌桌的 100dvh 锁屏类，由 balatro_view 在牌局进行中按需开启
    document.body.classList.remove("tour-table-active");
    renderHeader();
    renderNav();
    renderOnboardingBar();
    const view = document.getElementById("mainView");
    if (!this.profile) return;
    if (this.tab === "blitz") renderBlitzView(view, this);
    else if (this.tab === "balatro") renderBalatroView(view, this);
    else if (this.tab === "codex") renderCodexView(view, this);
    else if (this.tab === "crates") renderCratesView(view, this);
    else if (this.tab === "social") renderSocialView(view, this);
    else if (this.tab === "leaderboard") renderLeaderboardView(view, this);
    else if (this.tab === "arcade") {
      loadLazy("arcade", () => import("./arcade_view.js")).then((m) => m.renderArcadeView(view, this));
    } else if (this.tab === "duel") {
      loadLazy("duel", () => import("./duel_view.js")).then((m) => m.renderDuelView(view, this));
    } else if (this.tab === "showcase") {
      loadLazy("showcase", () => import("./showcase_view.js")).then((m) => m.renderShowcaseView(view, this));
    } else if (this.tab === "missions") {
      loadLazy("missions", () => import("./missions_view.js")).then((m) => m.renderMissionsView(view, this));
    } else if (this.tab === "shop") {
      loadLazy("shop", () => import("./shop_view.js")).then((m) => m.renderShopView(view, this));
    }
  },
  toast(msg) {
    const old = document.querySelector(".toast");
    if (old) old.remove();
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  },
  openModal(html, onBind) {
    const bg = document.getElementById("modalBg");
    const box = document.getElementById("modalBox");
    box.innerHTML = `${html}<div style="text-align:right;margin-top:14px"><button class="btn sec sm" id="modalCloseBtn">${this.lang === "zh" ? "关闭" : "Close"}</button></div>`;
    bg.style.display = "flex";
    box.querySelector("#modalCloseBtn").onclick = () => this.closeModal();
    if (typeof onBind === "function") onBind(box);
    else if (onBind && onBind.wide) box.classList.add("modal-wide");
  },
  closeModal() {
    document.getElementById("modalBox").classList.remove("modal-wide");
    document.getElementById("modalBg").style.display = "none";
  },
};

function openRulesModal() {
  openDetailedRulesModal(ctx, "card");
}

function renderHeader() {
  const t = tOf(ctx.lang);
  const p = ctx.profile;
  const f = p?.features || { is_indie_v1: true, oopbuy_enabled: false, arcade_enabled: false };
  document.documentElement.lang = ctx.lang === "zh" ? "zh-CN" : "en";
  document.title = `${t.title} — ${t.subtitle}`;
  const footer = document.getElementById("footerText");
  if (footer) footer.textContent = t.footer;

  const zh = ctx.lang === "zh";
  const ob = p?.oopbuy;
  const sfxOn = isSfxEnabled();
  const topbar = document.getElementById("topbar");
  const focusedId = topbar.contains(document.activeElement) ? document.activeElement.id : "";
  const menuWasOpen = Boolean(topbar.querySelector(".account-menu[open]"));

  topbar.innerHTML = `
    <div class="brand">
      <div class="brand-crest" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 21h18"/><path d="M5 21V9l7-5 7 5v12"/><path d="M9 21v-7h6v7"/><path d="M9 10h6"/>
        </svg>
      </div>
      <div class="brand-text">
        <strong>${esc(t.title)}</strong>
        <span class="sub">${esc(t.subtitle)}</span>
      </div>
    </div>
    <div class="status-pills">
      ${p ? `<button class="pill btn-pill" id="btnDustHdr" type="button"
        title="${zh ? "查看修复金粉" : "View Curator Dust"}">${esc(t.dust(p.dust))}</button>` : ""}
      <button class="pill btn-pill sfx-pill" id="btnGlobalSfx" type="button"
        aria-pressed="${sfxOn ? "true" : "false"}"
        title="${sfxOn ? (zh ? "关闭全局音效" : "Mute sound effects") : (zh ? "开启全局音效" : "Enable sound effects")}">
        ${sfxOn ? ICON_SFX_ON : ICON_SFX_OFF}
        <span class="sfx-pill-label">${sfxOn ? (zh ? "音效" : "SFX") : (zh ? "静音" : "Muted")}</span>
      </button>
      <details class="account-menu">
        <summary class="pill btn-pill" id="accountMenuBtn">
          ${f.oopbuy_enabled && ob?.bound && ob.avatar ? `<img src="${esc(ob.avatar)}" alt="" />` : ""}
          <span>${f.oopbuy_enabled && ob?.bound ? esc(ob.name || "Oopbuy") : (zh ? "菜单" : "Menu")}</span>
          <span aria-hidden="true">⌄</span>
        </summary>
        <div class="account-menu-panel">
          ${p ? `
            <div class="account-menu-meta">
              ${f.oopbuy_enabled && ob?.bound ? "Oopbuy" : `${zh ? "策展人" : "Curator"} ${esc(p.short_tag)}`}
              ${!f.is_indie_v1 && p.entitlements?.pass_active ? `<span>${esc(t.passBadge)}</span>` : ""}
            </div>
            ${f.oopbuy_enabled ? `<button type="button" id="btnOopbuyHdr">${ob?.bound
              ? (zh ? "管理 Oopbuy 账号" : "Manage Oopbuy account")
              : (zh ? "关联或登录 Oopbuy" : "Link or sign in to Oopbuy")}</button>` : ""}
            ${(!f.oopbuy_enabled || !ob?.bound) ? `<button type="button" id="btnGuestTagHdr">${zh ? "云端恢复码与存档" : "Save & recovery code"}</button>` : ""}` : ""}
          <button type="button" id="btnRules">${zh ? "玩法说明" : "How to Play"}</button>
          <button type="button" id="btnLang">${zh ? "Switch to English" : "切换为中文"}</button>
        </div>
      </details>
    </div>`;

  const accountMenu = topbar.querySelector(".account-menu");
  accountMenu.open = menuWasOpen;
  if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
  const bindMenuAction = (selector, run) => {
    const button = accountMenu.querySelector(selector);
    if (!button) return;
    button.onclick = () => {
      accountMenu.open = false;
      accountMenu.querySelector("summary").focus();
      run();
    };
  };

  topbar.querySelector("#btnDustHdr")?.addEventListener("click", () => openDustModal(ctx));
  topbar.querySelector("#btnGlobalSfx")?.addEventListener("click", () => {
    const next = toggleSfx();
    renderHeader();
    ctx.toast(next ? (ctx.lang === "zh" ? "全局音效已开启" : "Sound effects ON") : (ctx.lang === "zh" ? "全局音效已静音" : "Sound effects muted"));
  });
  bindMenuAction("#btnGuestTagHdr", () => openGuestTagModal(ctx));
  bindMenuAction("#btnOopbuyHdr", async () => {
    const mod = await loadLazy("oopbuy_modal", () => import("./oopbuy_modal.js"));
    if (ob?.bound) mod.openOopbuyAccountModal(ctx);
    else mod.openOopbuyAuthModal(ctx, "register");
  });
  bindMenuAction("#btnRules", openRulesModal);
  bindMenuAction("#btnLang", () => {
    ctx.lang = ctx.lang === "zh" ? "en" : "zh";
    setLang(ctx.lang);
    if (ctx.lang === "zh") loadCuratedZhNames().then(() => ctx.render());
    ctx.render();
    topbar.querySelector("#accountMenuBtn")?.focus();
  });
  accountMenu.onkeydown = (event) => {
    if (event.key === "Escape" && accountMenu.open) {
      accountMenu.open = false;
      accountMenu.querySelector("summary").focus();
    }
  };
}

// V1.0 独立游戏极简 4 入口（去电商/去街机盒子/去打卡）
const NAV_SECTIONS_INDIE = [
  { route: "blitz", zh: "午夜鉴宝", en: "Appraisal", pages: ["blitz"] },
  { route: "balatro", zh: "世界巡展", en: "World Tour", pages: ["balatro"] },
  { route: "codex", zh: "策展册", en: "Exhibits", pages: ["codex", "crates", "social"] },
  { route: "leaderboard", zh: "排行榜", en: "Rankings", pages: ["leaderboard"] },
];

// 全功能兼容模式（CURIO_EDITION=full）
const NAV_SECTIONS_FULL = [
  { route: "crates", zh: "撬箱", en: "Crates", pages: ["crates"] },
  { route: "duel", zh: "对战", en: "Battle", pages: ["duel", "blitz", "leaderboard"] },
  { route: "arcade", zh: "游乐场", en: "Arcade", pages: ["arcade", "balatro"] },
  { route: "codex", zh: "馆藏", en: "Collection", pages: ["codex", "showcase", "social"] },
  { route: "missions", zh: "奖励", en: "Rewards", pages: ["missions", "shop"] },
];

const VALID_TABS = new Set([
  "blitz", "balatro", "codex", "crates", "social", "leaderboard",
  "duel", "arcade", "showcase", "missions", "shop",
]);

const NAV_PAGE_LABELS = {
  blitz: ["10 秒鉴宝", "10s Appraisal"],
  balatro: ["世界巡展", "World Tour"],
  duel: ["盲斗", "Blind Duel"],
  leaderboard: ["排行榜", "Rankings"],
  arcade: ["街机小游戏", "Mini Games"],
  codex: ["主题策展册", "Curated Exhibits"],
  crates: ["馆藏补给箱", "Artifact Crates"],
  showcase: ["出战展柜", "Battle Deck"],
  social: ["馆际换卡", "Provenance Trade"],
  missions: ["签到与任务", "Check-in & Tasks"],
  shop: ["商店与兑换", "Shop & Exchange"],
};

function renderNav() {
  const zh = ctx.lang === "zh";
  const p = ctx.profile;
  const f = p?.features || { is_indie_v1: true };
  const sections = f.is_indie_v1 ? NAV_SECTIONS_INDIE : NAV_SECTIONS_FULL;
  const pendingClaims = f.is_indie_v1 ? 0 : (Number(p?.claimable_missions || 0) + (p?.checkin?.can_claim ? 1 : 0));
  const cratesBadge = f.is_indie_v1 ? Math.max(0, Number(p?.crates_free || 0) + Number(p?.mahogany_crates || 0)) : 0;
  const active = sections.find(({ pages }) => pages.includes(ctx.tab)) || sections[0];
  const nav = document.getElementById("navTabs");
  const sectionNav = document.getElementById("sectionNav");

  const oldFocus = document.activeElement;
  const focusedNav = nav.contains(oldFocus) ? nav : sectionNav.contains(oldFocus) ? sectionNav : null;
  const focusedRoute = focusedNav ? oldFocus.dataset.tab : "";

  nav.setAttribute("aria-label", zh ? "主导航" : "Main navigation");
  nav.innerHTML = sections.map((section) => {
    const label = zh ? section.zh : section.en;
    const hasRewards = section.route === "missions" && pendingClaims > 0;
    const hasCrates = f.is_indie_v1 && section.route === "codex" && cratesBadge > 0;
    const badgeNum = hasRewards ? pendingClaims : (hasCrates ? cratesBadge : 0);
    return `
    <button type="button" class="nav-tab ${section === active ? "active" : ""}" data-tab="${section.route}"
      ${section === active ? 'aria-current="location"' : ""}>
      ${label}
      ${badgeNum > 0 ? `<span class="nav-dot" aria-hidden="true">${badgeNum}</span>` : ""}
    </button>`;
  }).join("");

  const badges = {
    balatro: p?.balatro?.has_active_run,
    codex: p?.exhibits?.some((x) => x.can_claim || x.can_snipe) || p?.museum_halls?.some((x) => x.can_claim),
    crates: cratesBadge > 0,
    shop: !f.is_indie_v1 && p?.entitlements?.weekly_pick_ready,
  };
  sectionNav.hidden = active.pages.length < 2;
  sectionNav.setAttribute("aria-label", zh ? `${active.zh}子导航` : `${active.en} navigation`);
  sectionNav.innerHTML = sectionNav.hidden ? "" : active.pages.map((route) => `
    <button type="button" class="section-tab" data-tab="${route}" ${route === ctx.tab ? 'aria-current="page"' : ""}>
      ${NAV_PAGE_LABELS[route][zh ? 0 : 1]}
      ${badges[route] ? `<span class="section-tab-dot" aria-hidden="true"></span>` : ""}
    </button>`).join("");

  if (focusedRoute) {
    focusedNav.querySelector(`[data-tab="${focusedRoute}"]`)?.focus({ preventScroll: true });
  }
  for (const container of [nav, sectionNav]) {
    container.querySelectorAll("[data-tab]").forEach((button) => {
      button.onclick = (event) => {
        const route = button.dataset.tab;
        if (route === ctx.tab) return;
        ctx.navigate(route);
        if (event.detail === 0) container.querySelector(`[data-tab="${route}"]`)?.focus();
      };
    });
  }
}

function renderOnboardingBar() {
  const inviteHost = document.getElementById("inviteBannerHost");
  const host = document.getElementById("onboardingHost");
  const p = ctx.profile;
  if (!host || !p) return;
  const f = p.features || { is_indie_v1: true };
  const zh = ctx.lang === "zh";

  const bannerParts = [];
  if (!f.is_indie_v1 && ctx.pendingChallenge && ctx.tab !== "duel") {
    bannerParts.push(`
      <section class="vault-next" style="margin:0 0 10px;border-color:rgba(201,162,75,.55);background:linear-gradient(95deg,rgba(201,162,75,.16),rgba(17,24,39,.92))">
        <div>
          <h2 style="color:var(--gold)">${zh ? `好友攻守擂台 /r/${esc(ctx.pendingChallenge)} 等你踢馆！` : `Arena /r/${esc(ctx.pendingChallenge)} Awaits!`}</h2>
          <p>${zh ? "支持 0 卡直接借用公开展柜开打！" : "Battle right away with a free Museum Loaner deck!"}</p>
        </div>
        <div class="vault-next-actions">
          <button class="btn sm" type="button" id="btnInboundGoChallenge">${zh ? "立即踢馆" : "Challenge Now"}</button>
          <button class="vault-quiet-button" type="button" id="btnInboundDropChallenge">✕</button>
        </div>
      </section>`);
  }
  if (ctx.pendingTrade) {
    bannerParts.push(`
      <section class="vault-next" style="margin:0 0 10px;border-color:rgba(74,222,128,.55);background:linear-gradient(95deg,rgba(34,197,94,.16),rgba(17,24,39,.92))">
        <div>
          <h2 style="color:#86efac">${zh ? `馆际溯源换卡函 /t/${esc(ctx.pendingTrade)} 待成交` : `Provenance Swap /t/${esc(ctx.pendingTrade)} Pending`}</h2>
          <p>${zh ? "打开补给箱抽到同稀有度馆藏后，点右侧按钮立刻完成馆际交换。" : "Unbox a matching-tier artifact, then tap to finish the museum swap."}</p>
        </div>
        <div class="vault-next-actions">
          <button class="btn sm" type="button" id="btnInboundOpenTrade">${zh ? "打开换卡函" : "Open Swap"}</button>
          <button class="vault-quiet-button" type="button" id="btnInboundDropTrade">✕</button>
        </div>
      </section>`);
  }

  if (inviteHost) {
    inviteHost.innerHTML = bannerParts.join("");
    inviteHost.querySelector("#btnInboundGoChallenge")?.addEventListener("click", () => ctx.navigate("duel"));
    inviteHost.querySelector("#btnInboundDropChallenge")?.addEventListener("click", () => ctx.clearPendingChallenge());
    inviteHost.querySelector("#btnInboundOpenTrade")?.addEventListener("click", () => openInboundSocialModal("trade", ctx.pendingTrade, ctx));
    inviteHost.querySelector("#btnInboundDropTrade")?.addEventListener("click", () => ctx.clearPendingTrade());
  }

  // V1.0 独立模式彻底取消「集齐 10 卡打盲斗」打卡引导条
  if (f.is_indie_v1) {
    host.innerHTML = "";
    return;
  }

  const showFirstDuel = ctx.tab === "crates" && p.total_duels === 0 && localStorage.getItem("cc_onboard_dismissed") !== "1";
  if (!showFirstDuel) {
    host.innerHTML = "";
    return;
  }

  const owned = Number(p.owned_count) || 0;
  const deckReady = (p.showcase?.slots?.[p.showcase.active || 0] || []).length === 10;
  const canBuild = owned >= 10;
  const hint = deckReady
    ? (zh ? "你的出战展柜已配好，可以开始第一场盲斗。" : "Your battle deck is ready for your first Blind Duel.")
    : canBuild
      ? (zh ? "已有足够的藏品，配好 10 张出战卡即可开打。" : "You have enough artifacts. Build a valid 10-card deck to begin.")
      : (zh ? "收集 10 张不同藏品，准备你的第一套出战卡组。" : "Collect 10 different artifacts for your first battle deck.");

  host.innerHTML = `
    <section class="vault-next" aria-labelledby="vaultNextTitle">
      <div>
        <h2 id="vaultNextTitle">${zh ? "第一场盲斗" : "Your First Blind Duel"}</h2>
        <p>${hint}${!canBuild && !deckReady ? ` <strong>${owned}/10</strong>` : ""}</p>
      </div>
      <div class="vault-next-actions">
        ${deckReady ? `<button class="btn sec sm" type="button" id="btnFirstDuel">${zh ? "去盲斗" : "Go to Duel"}</button>` : ""}
        ${!deckReady && canBuild ? `<button class="btn sec sm" type="button" id="btnBuildFirstDeck">${zh ? "配出战展柜" : "Build Battle Deck"}</button>` : ""}
        <button class="vault-quiet-button" type="button" id="btnDismissOnboard">${zh ? "隐藏提示" : "Hide tip"}</button>
      </div>
    </section>`;
  host.querySelector("#btnDismissOnboard")?.addEventListener("click", () => {
    localStorage.setItem("cc_onboard_dismissed", "1");
    renderOnboardingBar();
  });
  host.querySelector("#btnFirstDuel")?.addEventListener("click", () => ctx.navigate("duel"));
  host.querySelector("#btnBuildFirstDeck")?.addEventListener("click", () => ctx.navigate("showcase"));
}

/**
 * 好友通过 /c/{iid}?from=... 单卡围观短链进入时，弹出高清大都会馆藏鉴赏卡片
 */
async function openInboundCardShareModal(cardId, fromName, appCtx) {
  const zh = appCtx.lang === "zh";
  const map = await hydrateClientCards([cardId]);
  const c = map.get(Number(cardId));
  if (!c) return;
  const sender = fromName || (zh ? "神秘策展人" : "A Curator");
  appCtx.openModal(`
    <div style="text-align:center">
      <div class="badge tier-${esc(c.tier || "N")}" style="margin-bottom:8px">${c.iconic ? "ICONIC · " : ""}${esc(c.tier || "N")}</div>
      <h3 style="margin:4px 0 8px;color:var(--gold)">${zh ? `${esc(sender)} 分享了一件大都会馆藏珍品` : `${esc(sender)} shared a Met Museum Artifact`}</h3>
      <img src="${esc(c.img_url)}" alt="${esc(c.short_title || "")}" style="max-width:100%;max-height:230px;margin:8px auto;display:block;border-radius:10px;background:#080b12;padding:6px;border:1px solid rgba(201,162,75,.45)" />
      <div style="font-size:16px;font-weight:900;color:#fff;margin-top:8px">${esc(c.short_title || "")}</div>
      <div style="font-size:12px;color:var(--muted);margin-top:4px">${sizeBadge(c.max_dim_cm, appCtx.lang)} · ${esc(yearLabel(c.year_display, appCtx.lang))}</div>
      <p style="font-size:12.5px;color:#cbd5e1;margin:10px 0 14px">
        ${zh ? "免登录直接体验 10 秒午夜鉴宝，或拆开 4 个免费馆藏补给箱收录同款文物。" : "Play 10s Midnight Appraisal instantly with zero login, or unbox 4 free starter crates."}
      </p>
      <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
        <button type="button" class="btn" id="btnInboundCardBlitz" style="flex:1">${zh ? "直接玩 10 秒鉴宝" : "Play 10s Appraisal"}</button>
        <button type="button" class="btn sec" id="btnInboundCardPry">${zh ? "打开 4 个补给箱" : "Open 4 Free Crates"}</button>
      </div>
    </div>
  `, (m) => {
    m.querySelector("#btnInboundCardBlitz").onclick = () => {
      appCtx.closeModal();
      appCtx.navigate("blitz");
    };
    m.querySelector("#btnInboundCardPry").onclick = () => {
      appCtx.closeModal();
      appCtx.navigate("crates");
    };
  });
}

function parseInboundRoute() {
  const params = new URLSearchParams(location.search);
  const rawHash = (location.hash || "").replace(/^#\/?/, "").trim();
  const hashParts = rawHash.split("/").filter(Boolean);
  let reqTab = (params.get("tab") || "").trim().toLowerCase();
  const reqGame = (params.get("game") || params.get("arcade") || "").trim().toLowerCase();

  if (!reqTab && hashParts.length) {
    const h0 = hashParts[0].toLowerCase();
    if (VALID_TABS.has(h0)) reqTab = h0;
  }
  if (reqTab === "tour" || reqTab === "world-tour") reqTab = "balatro";
  if (reqTab === "appraisal") reqTab = "blitz";
  if (reqTab === "exhibits") reqTab = "codex";
  if (reqTab === "rankings") reqTab = "leaderboard";
  if (reqTab && !VALID_TABS.has(reqTab)) reqTab = "";

  return { params, reqTab, reqGame };
}

function setBootProgress(pct, textZh, textEn) {
  const fill = document.getElementById("bootProgressFill");
  const label = document.getElementById("bootStageText");
  if (fill) fill.style.width = `${Math.min(100, Math.max(5, pct))}%`;
  if (label) label.textContent = ctx.lang === "zh" ? textZh : textEn;
}

async function boot() {
  installGlobalErrorMonitor();

  const retryTimer = setTimeout(() => {
    const retryWrap = document.getElementById("bootRetryWrap");
    if (retryWrap) retryWrap.hidden = false;
    document.getElementById("btnBootRetry")?.addEventListener("click", () => location.reload());
  }, 8000);

  setBootProgress(24, "正在接入大都会公版馆藏索引…", "Connecting to Met Open Access archive…");

  const { params, reqTab, reqGame } = parseInboundRoute();
  const refCode = params.get("ref") || "";
  const challengeCode = params.get("challenge") || "";
  const tradeCode = params.get("trade") || "";
  const giftCode = params.get("gift") || "";
  const roomCode = params.get("room") || "";
  const cardId = Math.floor(Number(params.get("card") || 0));
  const cardFrom = (params.get("from") || "").trim().slice(0, 28);

  if (challengeCode) ctx.setPendingChallenge(challengeCode);
  if (tradeCode) ctx.setPendingTrade(tradeCode);

  // 中文模式下异步预热精选幽默短名表（不阻塞首屏）
  const zhNameTask = ctx.lang === "zh" ? loadCuratedZhNames() : Promise.resolve({});

  setBootProgress(58, "正在同步策展档案与今日特展…", "Syncing curator vault & Daily Exhibit…");
  const [summary, sessRes] = await Promise.all([
    getCatalogSummary().catch(() => ({ count: 24081 })),
    apiPost("/api/v1/session", { ref_code: refCode }),
    zhNameTask,
  ]);
  clearTimeout(retryTimer);
  ctx.totalCatalog = summary.count || 24081;

  if (!sessRes.ok) {
    document.getElementById("mainView").innerHTML = `
      <div class="panel" style="max-width:460px;margin:28px auto;text-align:center;padding:24px">
        <p style="margin:0 0 12px">${esc(sessRes.data?.error || "Failed to connect to museum vault")}</p>
        <button type="button" class="btn sm" onclick="location.reload()">${ctx.lang === "zh" ? "重试连接" : "Retry"}</button>
      </div>`;
    return;
  }

  setBootProgress(92, "正在开启午夜展厅…", "Opening after-hours gallery…");
  if (sessRes.data.recovery_code) {
    ctx.localRecoveryCode = sessRes.data.recovery_code;
    localStorage.setItem("cc_recovery", ctx.localRecoveryCode);
  }
  ctx.setProfile(sessRes.data);
  ctx.track("page_open", ctx.profile.features?.edition || "indie_v1", { is_new: Boolean(sessRes.data.is_new) });

  const f = ctx.profile.features || { is_indie_v1: true, default_tab: "blitz" };
  if (f.is_indie_v1) {
    // V1.0 独立游戏默认直落「10 秒午夜鉴宝」（1A 拍板），允许直达世界巡展 / 策展册 / 排行 / 补给箱 / 换卡
    const indieAllowed = new Set(["blitz", "balatro", "codex", "crates", "social", "leaderboard"]);
    ctx.tab = reqTab && indieAllowed.has(reqTab) ? reqTab : (f.default_tab || "blitz");
  } else {
    const activeDeck = ctx.profile.showcase.slots[ctx.profile.showcase.active || 0] || [];
    if (roomCode) {
      const mod = await loadLazy("duel", () => import("./duel_view.js"));
      mod.openRoomInDuelTab(roomCode);
      ctx.tab = "duel";
    } else if (challengeCode) {
      ctx.tab = "duel";
    } else if (reqTab === "arcade" || reqGame) {
      ctx.tab = "arcade";
    } else if (reqTab) {
      ctx.tab = reqTab;
    } else if (ctx.pendingChallenge && activeDeck.length === 10) {
      ctx.tab = "duel";
    } else if (ctx.profile.crates_free === 0 && activeDeck.length === 10) {
      ctx.tab = "duel";
    } else {
      ctx.tab = "crates";
    }
  }
  ctx.render();

  if (tradeCode || giftCode || challengeCode || roomCode || refCode || cardId > 0) {
    try { history.replaceState({}, "", "/"); } catch {}
  }

  window.addEventListener("hashchange", () => {
    const h = parseInboundRoute();
    if (h.reqTab && h.reqTab !== ctx.tab) ctx.navigate(h.reqTab);
  });

  // 仅在 Oopbuy 联运开关开启时尝试静默登录，V1.0 独立模式零外部 OAuth 请求
  if (f.oopbuy_enabled) {
    try {
      const sso = await loadLazy("oopbuy_sso", () => import("./oopbuy_sso.js"));
      const rawFlash = sessionStorage.getItem(sso.AUTH_FLASH_KEY);
      if (rawFlash) {
        sessionStorage.removeItem(sso.AUTH_FLASH_KEY);
        const fl = JSON.parse(rawFlash);
        const msg = ctx.lang === "zh" ? fl.msg_zh : fl.msg_en;
        if (msg) ctx.toast(msg);
      }
      const hasInboundModal = Boolean(giftCode || tradeCode || cardId > 0 || challengeCode || roomCode);
      const silentRedirecting = await sso.tryAutoSilentLogin(ctx, { hasInboundModal });
      if (silentRedirecting && !ctx.profile?.oopbuy?.bound) return;
    } catch {}
  }

  if (giftCode) {
    openInboundSocialModal("gift", giftCode, ctx);
  } else if (tradeCode) {
    openInboundSocialModal("trade", tradeCode, ctx);
  } else if (cardId > 0) {
    openInboundCardShareModal(cardId, cardFrom, ctx);
  }

  document.addEventListener("click", (event) => {
    const menu = document.querySelector(".account-menu[open]");
    if (menu && !menu.contains(event.target)) menu.open = false;
  });

  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible") {
      const r = await apiPost("/api/v1/session", {});
      if (r.ok) ctx.setProfile(r.data);
    }
  });
}

boot();
