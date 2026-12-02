// V2.0 大都会博物馆殿堂图鉴：
// 1) 18 座真实分馆声望树 + 5,000 年文明时间轴 + 里程碑箱子/光环领奖 + 一键直达分馆定向箱
// 2) 563 件传世镇馆名录（Hall of Fame）+ 273 件 UR + ❤️ 12 格心愿单追踪
// 3) 20 本快闪策展册（保留 4/5 临门一脚明牌借调）+ 我的藏品 + 全量 2.4 万分片库
import {
  TIERS,
  apiGet,
  apiPost,
  attachHoloTilt,
  cardCombatHintHtml,
  cardEnhancementPillsHtml,
  cardSealsOverlayHtml,
  getCatalogSummary,
  getMetaShard,
  hydrateClientCards,
  resolveImgUrl,
  slabClass,
  slabHeaderHtml,
} from "./api.js";
import { describeArtifact, openArtifactDossierModal } from "./artifact_dossier.js";
import { L, deptLabel, esc, sizeBadge, yearLabel } from "./i18n.js";

let subTab = ""; // "" -> indie 默认 "exhibits"，full 默认 "halls"
let browseShard = 0;
let filterTier = "ALL";
let filterDept = "ALL";
let hofMode = "iconic"; // "iconic" | "ur" | "wishlist"
let searchQuery = "";
let pageIdx = 0;
let museumCatalogCache = null;

async function ensureMuseumCatalog() {
  if (museumCatalogCache) return museumCatalogCache;
  const res = await apiGet("/api/v1/museum");
  if (res.ok) museumCatalogCache = res.data;
  return museumCatalogCache || { iconic_iids: [], ur_iids: [], max_wishlist: 12 };
}

async function handleToggleWishlist(iid, ctx, root) {
  const zh = ctx.lang === "zh";
  const res = await apiPost("/api/v1/museum", { action: "toggle_wishlist", iid });
  if (!res.ok) return ctx.toast(res.data.error || "Wishlist update failed");
  ctx.setProfile(res.data.profile);
  ctx.toast(res.data.added
    ? (zh ? "❤️ 已加入心愿单！前往对应分馆专箱可定向追踪！" : "❤️ Added to Wishlist! Track it in themed department crates!")
    : (zh ? "🤍 已移出心愿单" : "🤍 Removed from Wishlist"));
  renderCodexView(root, ctx);
}

async function openSnipeModal(ex, ctx) {
  const zh = ctx.lang === "zh";
  const res = await apiPost("/api/v1/exhibits-snipe", { exhibit_id: ex.id, mode: "preview" });
  if (!res.ok) return ctx.toast(res.data.error || "Cannot load snipe offer");
  const { candidates, dust_cost, loan_permits } = res.data;

  ctx.openModal(`
    <h3 style="margin-top:0;color:var(--gold)">🎯 ${zh ? `《${esc(ex.name_zh)}》4/5 临门一脚 · 馆际明牌借调` : `"${esc(ex.name)}" 4/5 · Missing Piece Snipe`}</h3>
    <p style="font-size:13px;color:var(--muted)">
      ${zh ? "100% 明牌定向补缺（公开透明无随机），集齐第 5 张立刻盖火漆章领 +1 高闪红木箱 & +100 金粉！" : "100% deterministic selection (0 randomness) — complete 5/5 to claim +1 Mahogany Crate & +100 Dust!"}
    </p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin:12px 0">
      ${candidates.map((c) => `
        <div class="card" style="padding:8px">
          <span class="badge tier-${c.tier}">${c.tier}</span>
          <img src="${esc(c.img_url)}" style="height:110px;margin-top:4px" />
          <div class="title" style="font-size:12px;min-height:30px">${esc(c.short_title)}</div>
          <div style="font-size:11px;color:var(--muted)">${sizeBadge(c.max_dim_cm, ctx.lang)} · ${esc(yearLabel(c.year_display, ctx.lang))}</div>
          <div style="display:flex;flex-direction:column;gap:5px;margin-top:8px">
            ${loan_permits > 0 ? `<button class="btn sm" data-snipe="${c.iid}" data-m="permit">${zh ? "🎟️ 用拉新借调令免费领" : "🎟️ Free (Loan Permit)"}</button>` : ""}
            <button class="btn sec sm" data-snipe="${c.iid}" data-m="dust" ${ctx.profile.dust >= dust_cost ? "" : "disabled"}>✨ ${dust_cost} Dust</button>
            ${ctx.profile.paid_shop_enabled ? `<button class="btn blue sm" data-snipe="${c.iid}" data-m="mock_pay">${zh ? "⚡ $0.99 秒签 (Mock)" : "⚡ $0.99 Instant (Mock)"}</button>` : ""}
          </div>
        </div>`).join("")}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;border-top:1px solid var(--border);padding-top:10px;font-size:12px;color:var(--muted)">
      <span>${zh ? `当前借调令：${loan_permits} 张（拉 1 位好友完赛送 1 张）` : `Loan Permits: ${loan_permits} (invite 1 friend = +1 permit)`}</span>
      <button class="btn sec sm" id="goTradeForExhibit">${zh ? "🤝 发换卡函求群友救急" : "🤝 Ask Chat via /t/ Swap"}</button>
    </div>
  `, (m) => {
    m.querySelector("#goTradeForExhibit").onclick = () => { ctx.closeModal(); ctx.navigate("social"); };
    m.querySelectorAll("[data-snipe]").forEach((btn) => {
      btn.onclick = async () => {
        const iid = Number(btn.dataset.snipe);
        const method = btn.dataset.m;
        const r2 = await apiPost("/api/v1/exhibits-snipe", {
          exhibit_id: ex.id,
          mode: "claim",
          iid,
          method,
          age_confirmed: true,
        });
        if (!r2.ok) return ctx.toast(r2.data.error || "Snipe failed");
        ctx.setProfile(r2.data.profile);
        ctx.closeModal();
        ctx.toast(zh ? `🎉 借调成功！已凑齐 5/5，快点击盖火漆章领高闪红木箱！` : `🎉 Acquired! 5/5 complete — claim your Mahogany Crate now!`);
        ctx.render();
      };
    });
  });
}

export async function renderCodexView(root, ctx) {
  const p = ctx.profile;
  const zh = ctx.lang === "zh";
  const isIndie = Boolean(p.features?.is_indie_v1);
  if (!subTab) subTab = isIndie ? "exhibits" : "halls";
  const summary = await getCatalogSummary();
  const ownedSet = new Set(p.owned_iids);
  const wishSet = new Set((p.wishlist || []).map(Number));
  const halls = p.museum_halls || [];
  const eras = p.era_timeline || [];
  const exhibitsList = p.exhibits || [];
  const doneExhibits = exhibitsList.filter((e) => e.claimed).length;
  const claimableHalls = halls.filter((h) => h.can_claim).length;
  const claimableExhibits = exhibitsList.filter((e) => e.can_claim || e.can_snipe).length;
  const totalAura = halls.reduce((s, h) => s + (h.aura_chips || 0), 0);
  const unlockedHalls = halls.filter((h) => h.level > 0).length;

  root.innerHTML = `
    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
        <div>
          <h3 style="margin:0;color:var(--gold)">
            ${isIndie
              ? (zh ? `精选主题策展册 · 已收录 ${p.owned_count} 件真实馆藏` : `Curated Museum Exhibits · ${p.owned_count} Artifacts Collected`)
              : (zh ? `大都会博物馆殿堂 (${p.owned_count} / ${summary.count.toLocaleString()})` : `Grand Met Museum (${p.owned_count} / ${summary.count.toLocaleString()})`)}
          </h3>
          <div style="font-size:12px;color:var(--muted)">
            ${zh
              ? `已完成主题册：${doneExhibits}/${exhibitsList.length} · 已点亮分馆：${unlockedHalls}/${halls.length} · 世界巡展永久估价光环：+${totalAura}`
              : `Exhibits Sealed: ${doneExhibits}/${exhibitsList.length} · Wings Lit: ${unlockedHalls}/${halls.length} · World Tour Aura: +${totalAura} Appraisal`}
          </div>
          <div style="font-size:11.5px;color:#c9a24b;margin-top:4px">
            ${zh
              ? "联动说明：在「补给箱」免费开箱收集 18 座大都会分馆文物，点亮分馆光环后会永久提升你在【世界巡展】里的每手基础估价。"
              : "How it connects: Open free Artifact Crates to light up 18 Met Wings — every Wing Aura permanently boosts your base Appraisal in World Tour Run."}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="chip-btn ${subTab === "exhibits" ? "active" : ""}" data-st="exhibits">
            ${zh ? "主题策展册" : "Curated Exhibits"}${claimableExhibits ? ` <span class="badge" style="background:var(--gold);color:#111;margin-left:3px">${claimableExhibits}</span>` : ""}
          </button>
          <button class="chip-btn ${subTab === "halls" ? "active" : ""}" data-st="halls">
            ${zh ? "18 座分馆声望" : "18 Museum Wings"}${claimableHalls ? ` <span class="badge" style="background:var(--green);color:#041509;margin-left:3px">${claimableHalls}</span>` : ""}
          </button>
          <button class="chip-btn ${subTab === "hof" ? "active" : ""}" data-st="hof">
            ${zh ? "镇馆名录 & 心愿单" : "Hall of Fame"}
          </button>
          <button class="chip-btn ${subTab === "owned" ? "active" : ""}" data-st="owned">${zh ? `我的馆藏 (${p.owned_count})` : `My Vault (${p.owned_count})`}</button>
          <button class="chip-btn ${subTab === "browse" ? "active" : ""}" data-st="browse">${zh ? "档案馆全量检索" : "Full Archive Search"}</button>
        </div>
      </div>
      <div id="codexBody"></div>
    </div>`;

  root.querySelectorAll("[data-st]").forEach((b) => {
    b.onclick = () => { subTab = b.dataset.st; pageIdx = 0; renderCodexView(root, ctx); };
  });

  const body = root.querySelector("#codexBody");

  // ---------------------------------------------------------------- TAB 1: 18 座大都会分馆 + 5,000 年文明时间轴
  if (subTab === "halls") {
    body.innerHTML = `
      <div class="era-timeline-card">
        <div style="font-size:12px;font-weight:900;color:var(--gold);margin-bottom:8px">
          ⏳ ${zh ? "人类文明 5,000 年收藏时间轴（横跨 5 大纪元可触发策展小丑牌「千年顺子」！）" : "5,000-Year Civilization Timeline (Collect all 5 eras for Millennium Straight!)"}
        </div>
        <div class="era-grid">
          ${eras.map((e) => `
            <div class="era-pill-box">
              <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px">
                <strong>${e.icon} ${esc(zh ? e.name_zh : e.name)}</strong>
                <span style="color:var(--gold);font-weight:900">${e.owned}</span>
              </div>
              <div class="progress-bar" style="height:6px;margin:5px 0"><div class="progress-fill" style="width:${Math.min(100, Math.max(e.owned > 0 ? 6 : 0, Math.round((e.owned / Math.max(1, Math.min(80, e.total))) * 100)))}%"></div></div>
              <div style="font-size:10px;color:var(--muted)">${zh ? `馆藏总量 ${e.total.toLocaleString()} 件` : `Pool: ${e.total.toLocaleString()}`}</div>
            </div>`).join("")}
        </div>
      </div>

      <div class="hall-grid" style="margin-top:12px">
        ${halls.map((h) => {
          const pct = Math.min(100, Math.round((h.owned / Math.max(1, h.next_goal)) * 100));
          return `
            <div class="hall-card ${h.can_claim ? "ready" : ""}">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                <div style="display:flex;align-items:center;gap:8px;min-width:0">
                  <span style="font-size:24px">${h.icon}</span>
                  <div style="min-width:0">
                    <div style="font-weight:900;font-size:14px;color:${h.level >= 5 ? "#fde047" : "#fff"}">${esc(deptLabel(h.dept, ctx.lang))}</div>
                    <div style="font-size:11px;color:var(--muted)">${zh ? `共 ${h.total.toLocaleString()} 件 · 含 ${h.star_total} 件名作/UR` : `${h.total.toLocaleString()} artifacts · ${h.star_total} Iconic/UR`}</div>
                  </div>
                </div>
                <span class="badge" style="background:${h.level > 0 ? "rgba(34,197,94,.2);color:#86efac" : "rgba(148,163,184,.15);color:#cbd5e1"}">Lv.${h.level}</span>
              </div>

              <div style="margin-top:10px">
                <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px">
                  <span style="color:#cbd5e1">${zh ? `已收藏 ${h.owned} / 下一级 ${h.next_goal}` : `Owned ${h.owned} / Next ${h.next_goal}`}</span>
                  <span style="color:${h.aura_chips > 0 ? "#86efac" : "var(--muted)"}">${h.aura_chips > 0 ? `🃏 +${h.aura_chips} Chips` : (zh ? "升级解锁光环" : "Level up for Aura")}</span>
                </div>
                <div class="progress-bar" style="height:7px"><div class="progress-fill" style="width:${pct}%"></div></div>
              </div>

              <div style="display:flex;gap:6px;justify-content:space-between;align-items:center;margin-top:10px;flex-wrap:wrap">
                <button class="chip-btn" data-jump-pool="${h.pool_id}" style="font-size:11px">
                  🎯 ${zh ? "抽该馆专箱" : "Target Crate"}
                </button>
                ${h.can_claim ? `
                  <button class="btn sm" data-claim-hall="${esc(h.dept)}">
                    🎁 ${zh ? `领 Lv.${h.next_claim_level}：${h.next_claim_reward.label_zh}` : `Claim Lv.${h.next_claim_level}`}
                  </button>` : `
                  <span style="font-size:11px;color:var(--muted)">${h.level >= 5 ? (zh ? "👑 已满级" : "👑 Maxed") : (zh ? `Lv.${h.level + 1} 奖木箱/金粉` : `Lv.${h.level + 1} reward ahead`)}</span>`}
              </div>
            </div>`;
        }).join("")}
      </div>`;

    body.querySelectorAll("[data-claim-hall]").forEach((btn) => {
      btn.onclick = async () => {
        const dept = btn.dataset.claimHall;
        const res = await apiPost("/api/v1/museum", { action: "claim_hall", dept });
        if (!res.ok) return ctx.toast(res.data.error || "Claim failed");
        ctx.setProfile(res.data.profile);
        ctx.toast(zh
          ? `🏛️ 【${deptLabel(dept, "zh")}】声望 Lv.${res.data.claimed_level} 里程碑已领！${res.data.reward.label_zh}`
          : `🏛️ ${dept} Lv.${res.data.claimed_level} claimed! ${res.data.reward.label_en}`);
        ctx.render();
      };
    });

    body.querySelectorAll("[data-jump-pool]").forEach((btn) => {
      btn.onclick = () => {
        ctx.preferredCratePool = btn.dataset.jumpPool;
        ctx.navigate("crates");
      };
    });
    return;
  }

  // ---------------------------------------------------------------- TAB 2: 563 镇馆名录 & ❤️ 心愿单
  if (subTab === "hof") {
    body.innerHTML = `<div style="text-align:center;padding:24px;color:var(--muted)">⭐ ${zh ? "正在加载大都会传世镇馆名录…" : "Loading Hall of Fame…"}</div>`;
    const meta = await ensureMuseumCatalog();
    const rawIds = hofMode === "wishlist"
      ? [...wishSet]
      : hofMode === "ur"
        ? (meta.ur_iids || [])
        : (meta.iconic_iids || []);

    const perPage = 24;
    const totalPages = Math.max(1, Math.ceil(rawIds.length / perPage));
    if (pageIdx >= totalPages) pageIdx = 0;
    const pageIds = rawIds.slice(pageIdx * perPage, (pageIdx + 1) * perPage);
    const cardMap = pageIds.length ? await hydrateClientCards(pageIds) : new Map();
    const slice = pageIds.map((id) => cardMap.get(id)).filter(Boolean);
    const ownedInList = rawIds.filter((id) => ownedSet.has(id)).length;

    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px">
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="chip-btn ${hofMode === "iconic" ? "active" : ""}" data-hof="iconic">⭐ ${zh ? `563 镇馆名作 (${(meta.iconic_iids || []).length})` : `Iconic (${(meta.iconic_iids || []).length})`}</button>
          <button class="chip-btn ${hofMode === "ur" ? "active" : ""}" data-hof="ur">👑 ${zh ? `全部 UR 珍品 (${(meta.ur_iids || []).length})` : `All UR (${(meta.ur_iids || []).length})`}</button>
          <button class="chip-btn ${hofMode === "wishlist" ? "active" : ""}" data-hof="wishlist">❤️ ${zh ? `我的心愿单 (${wishSet.size}/12)` : `Wishlist (${wishSet.size}/12)`}</button>
        </div>
        <span style="font-size:12px;color:var(--gold)">${zh ? `当前名录已点亮：${ownedInList} / ${rawIds.length}` : `Collected: ${ownedInList} / ${rawIds.length}`}</span>
      </div>

      ${!slice.length ? `
        <div style="text-align:center;padding:28px;color:var(--muted)">
          ${hofMode === "wishlist"
            ? (zh ? "❤️ 心愿单还是空的！点开「563 镇馆名作」或「全部 UR」，给你的梦中情卡点亮红心，去分馆专箱精准狙击吧！" : "Your Wishlist is empty! Tap ❤️ on any Iconic or UR masterpiece to track it in themed crates!")
            : (zh ? "暂无数据" : "No cards")}
        </div>` : `
        <div class="grid5">
          ${slice.map((c) => {
            const own = ownedSet.has(c.iid);
            const wished = wishSet.has(c.iid);
            const info = describeArtifact(c, ctx.lang);
            return `
              <div class="card clickable holo-card tier-${c.tier}" data-hof-iid="${c.iid}" style="${own ? "border-color:rgba(245,197,66,.65)" : "opacity:.82"}">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                  <span class="badge tier-${c.tier}">${c.iconic ? "⭐" : ""}${c.tier}</span>
                  <button class="wish-btn ${wished ? "on" : ""}" data-wish-iid="${c.iid}" title="${zh ? "加入/移出心愿单" : "Toggle Wishlist"}">${wished ? "❤️" : "🤍"}</button>
                </div>
                <img src="${esc(c.img_url)}" loading="lazy" alt="${esc(c.short_title)}" style="${own ? "" : "filter:grayscale(35%)"}" />
                <div class="title">${esc(c.short_title)}</div>
                <div class="card-blurb">${esc(zh ? info.shortTagZh : info.shortTagEn)}</div>
                <div class="meta">
                  <span class="badge">${own ? "✓ 已馆藏" : "🔒 未点亮"}</span>
                  <span class="badge">${esc(deptLabel(c.department, ctx.lang))}</span>
                </div>
                ${cardCombatHintHtml(c, ctx.lang)}
              </div>`;
          }).join("")}
        </div>
        <div style="display:flex;gap:10px;justify-content:center;align-items:center;margin-top:14px">
          <button class="btn sec sm" id="pgPrev" ${pageIdx <= 0 ? "disabled" : ""}>◀</button>
          <span style="font-size:12px;color:var(--muted)">${pageIdx + 1} / ${totalPages}</span>
          <button class="btn sec sm" id="pgNext" ${pageIdx + 1 >= totalPages ? "disabled" : ""}>▶</button>
        </div>`}`;

    attachHoloTilt(body);
    body.querySelectorAll("[data-hof]").forEach((b) => {
      b.onclick = () => { hofMode = b.dataset.hof; pageIdx = 0; renderCodexView(root, ctx); };
    });
    body.querySelectorAll("[data-wish-iid]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        handleToggleWishlist(Number(btn.dataset.wishIid), ctx, root);
      };
    });
    body.querySelectorAll("[data-hof-iid]").forEach((el) => {
      el.onclick = () => {
        const card = cardMap.get(Number(el.dataset.hofIid));
        if (card) openArtifactDossierModal(card, ctx);
      };
    });
    const prev = body.querySelector("#pgPrev");
    const next = body.querySelector("#pgNext");
    if (prev) prev.onclick = () => { pageIdx--; renderCodexView(root, ctx); };
    if (next) next.onclick = () => { pageIdx++; renderCodexView(root, ctx); };
    return;
  }

  // ---------------------------------------------------------------- TAB 3: 20 本快闪策展册（兼容 4/5 借调 + 同步 V3.1 梯度奖励文案）
  if (subTab === "exhibits") {
    const claimedCount = (p.exhibits || []).filter((e) => e.claimed).length;
    const nextSeq = claimedCount + 1;
    const nextIsMahogany = nextSeq <= 3 || nextSeq % 3 === 0;
    const nextDust = nextSeq <= 3 ? 100 : nextIsMahogany ? 80 : 60;
    const claimBtnText = nextIsMahogany
      ? (zh ? `🪵 盖火漆领红木箱 +${nextDust} 金粉` : `🪵 Claim Mahogany +${nextDust} Dust`)
      : (zh ? `📦 盖火漆领永久木箱 +${nextDust} 金粉` : `📦 Claim Bonus Crate +${nextDust} Dust`);

    body.innerHTML = `
      <div style="font-size:12px;color:var(--muted);margin-bottom:10px">
        ${zh
          ? `已封章 <strong>${claimedCount}/${p.exhibits.length}</strong> 本 · 奖励梯度：前 3 本及第 6/9/12/15/18 本送高闪红木箱，其余册送永久木箱（跨日不清空）。`
          : `Sealed <strong>${claimedCount}/${p.exhibits.length}</strong> · First 3 & every 3rd exhibit award a Mahogany Crate; others award a permanent Bonus Crate.`}
      </div>
      <div class="exhibit-grid">
        ${p.exhibits.map((ex) => `
          <div class="exhibit-card ${ex.can_claim ? "ready" : (ex.can_snipe ? "snipe" : "")}">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong style="color:${ex.claimed ? "var(--green)" : "var(--gold)"}">${esc(L(ex, "name", ctx.lang))}</strong>
              <span class="badge">${ex.claimed ? "✅ DONE" : `${ex.count}/5`}</span>
            </div>
            <div style="font-size:12px;color:var(--muted);margin:4px 0 8px">${esc(L(ex, "desc", ctx.lang))}</div>
            <div class="progress-bar"><div class="progress-fill" style="width:${Math.min(100, ex.count * 20)}%"></div></div>
            <div style="display:flex;gap:6px;justify-content:flex-end;margin-top:8px">
              ${ex.can_claim ? `<button class="btn sm" data-claim="${ex.id}">${claimBtnText}</button>` : ""}
              ${ex.can_snipe ? `<button class="btn blue sm" data-snipe-ex="${ex.id}">${zh ? "🎯 4/5 明牌借调最后 1 张" : "🎯 Snipe Last Piece (4/5)"}</button>` : ""}
            </div>
          </div>`).join("")}
      </div>`;

    body.querySelectorAll("[data-claim]").forEach((btn) => {
      btn.onclick = async () => {
        const res = await apiPost("/api/v1/exhibits-claim", { exhibit_id: Number(btn.dataset.claim) });
        if (!res.ok) return ctx.toast(res.data.error || "Claim failed");
        ctx.setProfile(res.data.profile);
        const rw = res.data.reward || {};
        const crateLabelZh = rw.mahogany_crates > 0 ? `+${rw.mahogany_crates} 高闪红木箱` : rw.bonus_crates > 0 ? `+${rw.bonus_crates} 永久木箱` : "";
        const crateLabelEn = rw.mahogany_crates > 0 ? `+${rw.mahogany_crates} Mahogany Crate` : rw.bonus_crates > 0 ? `+${rw.bonus_crates} Bonus Crate` : "";
        const dustLabel = rw.dust > 0 ? `+${rw.dust}` : "";
        ctx.toast(
          zh
            ? `🪵 策展册火漆封章！已发放 ${[crateLabelZh, dustLabel ? `${dustLabel} 金粉` : ""].filter(Boolean).join(" & ")}！`
            : `🪵 Exhibit sealed! ${[crateLabelEn, dustLabel ? `${dustLabel} Dust` : ""].filter(Boolean).join(" & ")}!`
        );
        ctx.render();
      };
    });
    body.querySelectorAll("[data-snipe-ex]").forEach((btn) => {
      btn.onclick = () => {
        const ex = p.exhibits.find((x) => x.id === Number(btn.dataset.snipeEx));
        if (ex) openSnipeModal(ex, ctx);
      };
    });
    return;
  }

  // ---------------------------------------------------------------- TAB 4: 我的藏品（支持按分馆/稀有度/关键词筛选）
  if (subTab === "owned") {
    const ownedMap = await hydrateClientCards(p.owned_iids);
    const allOwned = p.owned_iids.map((id) => ownedMap.get(id)).filter(Boolean);
    const ownedDepts = [...new Set(allOwned.map((c) => c.department))].sort();
    const list = allOwned
      .filter((c) => filterTier === "ALL" || c.tier === filterTier)
      .filter((c) => filterDept === "ALL" || c.department === filterDept)
      .filter((c) => !searchQuery || c.short_title.toLowerCase().includes(searchQuery.toLowerCase()))
      .sort((a, b) => b.tier_idx - a.tier_idx || a.iid - b.iid);

    const perPage = 24;
    const slice = list.slice(pageIdx * perPage, (pageIdx + 1) * perPage);
    body.innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:center">
        <input class="input" style="max-width:210px" id="cxSearch" placeholder="${zh ? "搜索藏品名称…" : "Search artifact title…"}" value="${esc(searchQuery)}" />
        <select class="input" style="max-width:200px" id="cxDept">
          <option value="ALL">${zh ? "全部大都会分馆" : "All Departments"}</option>
          ${ownedDepts.map((d) => `<option value="${esc(d)}" ${filterDept === d ? "selected" : ""}>${esc(deptLabel(d, ctx.lang))}</option>`).join("")}
        </select>
        ${["ALL", "UR", "SSR", "SR", "R", "N"].map((t) => `<button class="chip-btn ${filterTier === t ? "active" : ""}" data-ft="${t}">${t}</button>`).join("")}
      </div>
      <div class="grid5">
        ${slice.map((c) => {
          const slab = p.slabs[String(c.iid)];
          const prov = p.provenance[String(c.iid)];
          const info = describeArtifact(c, ctx.lang);
          return `
            <div class="card clickable holo-card tier-${c.tier} ${slabClass(slab)}" data-dossier-iid="${c.iid}" title="${zh ? "点击查看文物百科介绍与大都会原档" : "Click for Curator Dossier"}">
              ${slabHeaderHtml(slab)}
              <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                <span class="badge tier-${c.tier}">${c.iconic ? "⭐" : ""}${c.tier}</span>
                <span style="font-size:11px;color:var(--muted)">${esc(yearLabel(c.year_display, ctx.lang))}</span>
              </div>
              <div class="card-img-wrap">
                <img src="${esc(c.img_url)}" loading="lazy" alt="${esc(c.short_title)}" />
                ${cardSealsOverlayHtml(prov)}
              </div>
              <div class="title">${esc(c.short_title)}</div>
              ${cardEnhancementPillsHtml(slab, ctx.lang)}
              <div class="card-blurb">${esc(zh ? info.shortTagZh : info.shortTagEn)}</div>
              <div class="meta">
                <span class="badge">${sizeBadge(c.max_dim_cm, ctx.lang)}</span>
                <span class="badge">${esc(deptLabel(c.department, ctx.lang))}</span>
              </div>
              ${cardCombatHintHtml(c, ctx.lang)}
              ${prov?.fromTag ? `<div style="font-size:10px;color:var(--gold);margin-top:4px">🏷️ ${zh ? `来自馆长 ${esc(prov.fromTag)}` : `Exchanged from ${esc(prov.fromTag)}`}</div>` : ""}
              <button class="card-info-btn" style="margin-top:5px;width:100%">🔨 ${zh ? "精修鉴评 / 百科" : "Workshop / Dossier"}</button>
            </div>`;
        }).join("")}
      </div>
      <div style="display:flex;gap:10px;justify-content:center;align-items:center;margin-top:14px">
        <button class="btn sec sm" id="pgPrev" ${pageIdx <= 0 ? "disabled" : ""}>◀</button>
        <span style="font-size:12px;color:var(--muted)">${pageIdx + 1} / ${Math.max(1, Math.ceil(list.length / perPage))}</span>
        <button class="btn sec sm" id="pgNext" ${(pageIdx + 1) * perPage >= list.length ? "disabled" : ""}>▶</button>
      </div>`;
    attachHoloTilt(body);
    body.querySelectorAll("[data-dossier-iid]").forEach((el) => {
      el.onclick = () => {
        const card = ownedMap.get(Number(el.dataset.dossierIid));
        if (card) openArtifactDossierModal(card, ctx);
      };
    });
    body.querySelector("#cxSearch").onchange = (e) => { searchQuery = e.target.value; pageIdx = 0; renderCodexView(root, ctx); };
    body.querySelector("#cxDept").onchange = (e) => { filterDept = e.target.value; pageIdx = 0; renderCodexView(root, ctx); };
    body.querySelectorAll("[data-ft]").forEach((b) => b.onclick = () => { filterTier = b.dataset.ft; pageIdx = 0; renderCodexView(root, ctx); });
    body.querySelector("#pgPrev").onclick = () => { pageIdx--; renderCodexView(root, ctx); };
    body.querySelector("#pgNext").onclick = () => { pageIdx++; renderCodexView(root, ctx); };
    return;
  }

  // ---------------------------------------------------------------- TAB 5: 全量 24,081 分片浏览（支持心愿单红心收藏）
  const shardId = summary.shards[browseShard] ?? 0;
  const rawShard = await getMetaShard(shardId);
  const allInShard = Object.entries(rawShard).map(([k, m]) => ({
    iid: Number(k), object_id: m[0], short_title: m[1], year_display: m[2], credit_line: m[3], artist_name: m[4],
    department: summary.depts[m[5]] || "", tier: TIERS[m[6]] || "N", iconic: m[7] === 1,
    max_dim_cm: m[8] / 10, year: m[9], flags: m[10], img_url: resolveImgUrl(k, m[11] || ""),
  })).filter((c) => filterTier === "ALL" || c.tier === filterTier)
    .filter((c) => !searchQuery || c.short_title.toLowerCase().includes(searchQuery.toLowerCase()));

  const slice = allInShard.slice(pageIdx * 24, (pageIdx + 1) * 24);
  const shardByIid = new Map(slice.map((c) => [c.iid, c]));
  body.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
      <select class="input" style="max-width:210px" id="shSel">
        ${summary.shards.map((sid, i) => `<option value="${i}" ${i === browseShard ? "selected" : ""}>${zh ? `馆藏展区 #${sid + 1} (${sid * 1000}–${sid * 1000 + 999})` : `Vault Wing #${sid + 1} (#${sid * 1000}–${sid * 1000 + 999})`}</option>`).join("")}
      </select>
      <input class="input" style="max-width:210px" id="cxSearch" placeholder="${zh ? "展区内搜索…" : "Filter wing…"}" value="${esc(searchQuery)}" />
      ${["ALL", "UR", "SSR", "SR", "R", "N"].map((t) => `<button class="chip-btn ${filterTier === t ? "active" : ""}" data-ft="${t}">${t}</button>`).join("")}
    </div>
    <div style="font-size:11px;color:var(--muted);margin-bottom:8px">💡 ${zh ? "点击任意藏品打开文物百科，点右上角 🤍 可加入你的 12 格心愿单！" : "Click any artifact for Dossier, or tap 🤍 to add it to your Wishlist!"}</div>
    <div class="grid5">
      ${slice.map((c) => {
        const own = ownedSet.has(c.iid);
        const wished = wishSet.has(c.iid);
        const info = describeArtifact(c, ctx.lang);
        return `
          <div class="card clickable" data-browse-iid="${c.iid}" style="${own ? "border-color:rgba(245,197,66,.55)" : "opacity:.72"}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
              <span class="badge tier-${c.tier}">${c.iconic ? "⭐" : ""}${c.tier}</span>
              <div style="display:flex;gap:4px;align-items:center">
                <span style="font-size:11px;color:${own ? "var(--green)" : "var(--muted)"}">${own ? "✓" : "🔒"}</span>
                <button class="wish-btn ${wished ? "on" : ""}" data-wish-iid="${c.iid}">${wished ? "❤️" : "🤍"}</button>
              </div>
            </div>
            <img src="${esc(c.img_url)}" loading="lazy" alt="${esc(c.short_title)}" style="${own ? "" : "filter:grayscale(45%)"}" />
            <div class="title">${esc(c.short_title)}</div>
            <div class="card-blurb">${esc(zh ? info.shortTagZh : info.shortTagEn)}</div>
            <div class="meta"><span class="badge">${sizeBadge(c.max_dim_cm, ctx.lang)}</span><span class="badge">${esc(yearLabel(c.year_display, ctx.lang))}</span></div>
            ${cardCombatHintHtml(c, ctx.lang)}
          </div>`;
      }).join("")}
    </div>
    <div style="display:flex;gap:10px;justify-content:center;align-items:center;margin-top:14px">
      <button class="btn sec sm" id="pgPrev" ${pageIdx <= 0 ? "disabled" : ""}>◀</button>
      <span style="font-size:12px;color:var(--muted)">${pageIdx + 1} / ${Math.max(1, Math.ceil(allInShard.length / 24))}</span>
      <button class="btn sec sm" id="pgNext" ${(pageIdx + 1) * 24 >= allInShard.length ? "disabled" : ""}>▶</button>
    </div>`;
  body.querySelectorAll("[data-wish-iid]").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      handleToggleWishlist(Number(btn.dataset.wishIid), ctx, root);
    };
  });
  body.querySelectorAll("[data-browse-iid]").forEach((el) => {
    el.onclick = () => {
      const card = shardByIid.get(Number(el.dataset.browseIid));
      if (card) openArtifactDossierModal(card, ctx);
    };
  });
  body.querySelector("#shSel").onchange = (e) => { browseShard = Number(e.target.value); pageIdx = 0; renderCodexView(root, ctx); };
  body.querySelector("#cxSearch").onchange = (e) => { searchQuery = e.target.value; pageIdx = 0; renderCodexView(root, ctx); };
  body.querySelectorAll("[data-ft]").forEach((b) => b.onclick = () => { filterTier = b.dataset.ft; pageIdx = 0; renderCodexView(root, ctx); });
  body.querySelector("#pgPrev").onclick = () => { pageIdx--; renderCodexView(root, ctx); };
  body.querySelector("#pgNext").onclick = () => { pageIdx++; renderCodexView(root, ctx); };
}
