// 第一层：酷炫博物馆撬木箱大厅（3D 货运木箱 + 撬盖木屑飞溅 + 稀有度箱缝透光 & 光柱 + 5 连 3D 盲盒翻牌 + 音效 + 40 箱 UR 硬保底）
import { apiPost, attachHoloTilt, cardCombatHintHtml, slabClass, slabHeaderHtml } from "./api.js";
import { isSfxEnabled, playCardFlip, playCrateBurst, playCratePry, playJackpot, toggleSfx } from "./duel_sfx.js";
import { deptLabel, esc, sizeBadge, yearLabel } from "./i18n.js";
import { describeArtifact, openArtifactDossierModal } from "./artifact_dossier.js";
import { openOopbuyAuthModal } from "./oopbuy_modal.js";
import { openPullFlexModal } from "./share_studio.js";
import { ARCADE_GAMES } from "./arcade_view.js";
import { hasArcadeCheckpoint } from "./arcade_save.js";

const TIER_RANK = { N: 0, R: 1, SR: 2, SSR: 3, UR: 4 };

let lastDrawn = null;
let lastMeta = null;
let revealedSet = new Set(); // 已翻开的卡片下标 0..4
let prying = false;
let unboxSeq = 0;
let selectedPool = "all";

function formatCountdown(sec) {
  if (sec < 60) return `${sec}s`;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function getPeakTier(cards) {
  let peak = "N";
  for (const c of cards || []) {
    if ((TIER_RANK[c.tier] || 0) > (TIER_RANK[peak] || 0)) peak = c.tier;
  }
  return peak;
}

function spawnCrateSparks(stageEl, peakTier, count = 24) {
  if (!stageEl) return;
  const palettes = {
    UR: ["#fde047", "#ffffff", "#c084fc", "#f59e0b", "#fb7185"],
    SSR: ["#fb923c", "#fde047", "#fff3c4", "#f97316"],
    SR: ["#c084fc", "#e9d5ff", "#60a5fa", "#fde68a"],
    R: ["#60a5fa", "#93c5fd", "#d4a373", "#f5c542"],
    N: ["#d4a373", "#b08968", "#e6ccb2", "#f5c542"],
  };
  const colors = palettes[peakTier] || palettes.SR;
  for (let i = 0; i < count; i++) {
    const sp = document.createElement("div");
    sp.className = "crate-spark";
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const dist = 70 + Math.random() * 135;
    sp.style.setProperty("--dx", `${Math.round(Math.cos(angle) * dist)}px`);
    sp.style.setProperty("--dy", `${Math.round(Math.sin(angle) * dist - 20)}px`);
    sp.style.setProperty("--rot", `${Math.round((Math.random() - 0.5) * 540)}deg`);
    sp.style.background = colors[i % colors.length];
    const size = 5 + Math.random() * 6;
    sp.style.width = `${size}px`;
    sp.style.height = `${size * (Math.random() > 0.5 ? 1 : 0.55)}px`;
    stageEl.appendChild(sp);
    setTimeout(() => sp.remove(), 780);
  }
}

export function renderCratesView(root, ctx, animateReveal = false) {
  const p = ctx.profile;
  const zh = ctx.lang === "zh";
  const pools = p.crate_pools || [];
  if (ctx.preferredCratePool && pools.some((x) => x.id === ctx.preferredCratePool)) {
    selectedPool = ctx.preferredCratePool;
    ctx.preferredCratePool = "";
  }
  const activePoolObj = pools.find((x) => x.id === selectedPool) || pools[0] || { id: "all", icon: "🏛️", name: "Grand Museum Mix", name_zh: "全馆综合箱", desc_zh: "全库 24,081 件藏品", desc: "All 24,081 artifacts", total: 24081 };
  const pityPct = Math.min(100, Math.round((p.pity_ur / 40) * 100));
  const hasFree = p.crates_free > 0;
  const hasMahogany = (p.mahogany_crates || 0) > 0;
  const inviteUrl = `${location.origin}/?ref=${encodeURIComponent(p.ref_code)}`;
  const allRevealed = lastDrawn ? revealedSet.size >= lastDrawn.length : true;
  const peakTier = lastDrawn ? getPeakTier(lastDrawn) : "N";
  const combatHints = (lastDrawn || []).map((card) => cardCombatHintHtml(card, ctx.lang));
  const showCombatHints = combatHints.some(Boolean);
  const runId = ++unboxSeq;

  const renderRevealCard = (c, idx) => {
    const isFlipped = revealedSet.has(idx);
    const isFinale = idx === 4;
    const year = esc(yearLabel(c.year_display, ctx.lang));
    const title = esc(c.short_title);
    const artifact = describeArtifact(c, ctx.lang);
    const blurb = esc(zh ? artifact.shortTagZh : artifact.shortTagEn);
    const size = esc(sizeBadge(c.max_dim_cm, ctx.lang));
    const department = esc(deptLabel(c.department, ctx.lang));
    const backHint = c.tier === "UR"
      ? (zh ? "🌟 传说金光！" : "🌟 UR RADIANCE!")
      : c.tier === "SSR"
        ? (zh ? "🔥 史诗红光！" : "🔥 SSR FLARE!")
        : c.tier === "SR"
          ? (zh ? "✨ 稀有紫光" : "✨ SR GLOW")
          : (zh ? "点击翻开" : "Tap to Flip");

    return `
      <div class="unbox-slot ${isFlipped ? "revealed" : ""}" data-unbox-idx="${idx}">
        <div class="unbox-inner">
          <div class="unbox-face unbox-back aura-${c.tier}">
            <div style="font-size:32px">${isFinale ? "👑" : "🏛️"}</div>
            <div style="font-size:11px;font-weight:900;letter-spacing:.8px;color:var(--gold)">
              ${isFinale ? (zh ? "保底压轴位 #5" : "FINALE SLOT #5") : `#${idx + 1}`}
            </div>
            <span class="badge tier-${c.tier}" style="font-size:10px">${backHint}</span>
          </div>
          <div class="unbox-face unbox-front">
            <div class="card holo-card unbox-card tier-${c.tier} unbox-card-${c.tier} ${slabClass(c.slab)}">
              <div class="unbox-card-header">
                <div class="unbox-card-labels">
                  <span class="badge tier-${c.tier}" title="${c.iconic ? (zh ? "镇馆名作 " : "Iconic ") : ""}${c.tier}">${c.iconic ? "★ " : ""}${c.tier}</span>
                  ${c.is_new
                    ? `<span class="badge unbox-card-new">NEW</span>`
                    : `<span class="badge unbox-card-dupe">${c.dust_gained > 0 ? `+${c.dust_gained}✨` : (zh ? "副本" : "DUPE")}</span>`}
                </div>
                <span class="unbox-card-year" title="${year}">${year}</span>
              </div>
              <div class="unbox-card-image">
                <img src="${esc(c.img_url)}" alt="${title}" />
                ${c.wishlist_hit ? `<span class="badge unbox-card-wish">💖 ${zh ? "心愿" : "Wish"}</span>` : ""}
                ${slabHeaderHtml(c.slab)}
              </div>
              <div class="title" title="${title}">${title}</div>
              <div class="card-blurb" title="${blurb}">${blurb}</div>
              <div class="unbox-card-meta">
                <span class="badge" title="${size}">${size}</span>
                <span class="badge" title="${department}">${department}</span>
              </div>
              <div class="stat-strip">
                <span class="st-hp" title="${zh ? "生命" : "Health"}">❤️<span>${c.hp}</span></span>
                <span class="st-atk" title="${zh ? "基础攻击" : "Base attack"}">⚔️<span>${c.atk}</span></span>
                <span class="st-crit" title="${zh ? "暴击率" : "Critical chance"}">⚡<span>${c.crit}%</span></span>
              </div>
              ${showCombatHints ? `<div class="unbox-card-effect">${combatHints[idx]}</div>` : ""}
              <button type="button" class="card-info-btn" data-unbox-info="${idx}">📖 ${zh ? "文物介绍" : "Dossier"}</button>
            </div>
          </div>
        </div>
      </div>`;
  };

  const ck = p.checkin || null;
  const isIndie = Boolean(p.features?.is_indie_v1);

  root.innerHTML = `
    <section class="crate-stage vault-stage" id="crateStage" aria-labelledby="crateTitle">
      <div class="crate-godrays" id="crateGodrays"></div>
      <div class="crate-flash-overlay" id="crateFlash"></div>

      <div class="vault-hero">
        <div class="vault-intro">
          <div class="vault-eyebrow">THE MET · AFTER HOURS</div>
          <h1 id="crateTitle">${zh ? "库房撬箱" : "The Crate Room"}</h1>
          <p>${zh ? "每箱 5 件真实文物，免费木箱保底 SR+。" : "Five real artifacts per crate. Every free crate guarantees an SR or better."}</p>
          ${pools.length && (hasFree || hasMahogany) ? `
            <details class="vault-pools">
              <summary>
                <span>${zh ? "主题箱" : "Crate pool"}</span>
                <strong>${esc(zh ? activePoolObj.name_zh : activePoolObj.name)}</strong>
                <span aria-hidden="true">⌄</span>
              </summary>
              <div class="pool-picker-wrap">
                <p>${esc(zh ? activePoolObj.desc_zh : activePoolObj.desc)}</p>
                <div class="pool-chip-row">
                  ${pools.map((pl) => `
                    <button type="button" class="pool-chip ${pl.id === activePoolObj.id ? "active" : ""}"
                      aria-pressed="${pl.id === activePoolObj.id}" data-pool-pick="${pl.id}">
                      <span>${pl.icon} ${esc(zh ? pl.name_zh : pl.name)}</span>
                      <span class="pool-cnt">${pl.owned}/${pl.total.toLocaleString()}</span>
                      ${pl.wishlist_hits > 0 ? `<span class="pool-wish">❤️${pl.wishlist_hits}</span>` : ""}
                    </button>`).join("")}
                </div>
              </div>
            </details>` : ""}
        </div>
      ${hasFree || hasMahogany ? `
        <div class="vault-crate-actions ${hasFree && hasMahogany ? "two-crates" : ""}">
          ${hasFree ? `
            <button type="button" class="crate-3d" id="crateFreeBtn">
              <span class="crate-lid" aria-hidden="true">
                <span class="crate-stencil">FRAGILE · MET</span>
                <span style="font-size:11px;color:#fde68a;font-weight:800">5 CARDS</span>
              </span>
              <span class="crate-seam" aria-hidden="true"></span>
              <span class="crate-body">
                <span class="crate-rivet tl"></span><span class="crate-rivet tr"></span>
                <span class="crate-rivet bl"></span><span class="crate-rivet br"></span>
                <span class="crate-crowbar" aria-hidden="true">🔨</span>
                <span class="vault-crate-label">
                  ${zh ? "撬开免费木箱" : "Open Free Crate"}
                </span>
                <span class="badge" style="margin-top:7px;background:rgba(15,10,4,.75);color:var(--gold);border:1px solid rgba(245,197,66,.45)">
                  ${zh
                    ? `剩余 ${p.crates_free} 箱${(p.crates_bonus || 0) > 0 ? `（含 ${p.crates_bonus} 永久箱）` : ""} · 保底 SR+`
                    : `${p.crates_free} left${(p.crates_bonus || 0) > 0 ? ` (${p.crates_bonus} saved)` : ""} · SR+ Guaranteed`}
                </span>
              </span>
            </button>` : ""}
          ${hasMahogany ? `
            <button type="button" class="crate-3d mahogany" id="crateMahBtn">
              <span class="crate-lid" aria-hidden="true">
                <span class="crate-stencil" style="color:#ffd8b0;border-color:rgba(255,216,176,.55)">ROYAL VAULT</span>
                <span style="font-size:11px;color:#ffb366;font-weight:800">SSR / UR</span>
              </span>
              <span class="crate-seam" aria-hidden="true"></span>
              <span class="crate-body">
                <span class="crate-rivet tl"></span><span class="crate-rivet tr"></span>
                <span class="crate-rivet bl"></span><span class="crate-rivet br"></span>
                <span class="crate-crowbar" aria-hidden="true">💎</span>
                <span class="vault-crate-label">
                  ${zh ? "撬开红木箱" : "Open Mahogany Crate"}
                </span>
                <span class="badge" style="margin-top:7px;background:rgba(43,10,16,.85);color:#ffb366;border:1px solid rgba(251,146,60,.55)">
                  ${zh ? `剩余 ${p.mahogany_crates} 箱 · 85% SSR / 15% UR` : `${p.mahogany_crates} left · 85% SSR / 15% UR`}
                </span>
              </span>
            </button>` : ""}
        </div>
      ` : `
        <div class="tape-lock" style="position:relative;z-index:4">
          <div class="tape-lock-inner">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
              <strong style="color:var(--gold);font-size:15px">${zh ? "免费馆藏木箱每日 UTC+8 00:00 补给" : "Free artifact crates restock daily at 00:00 UTC+8"} · <span id="crateResetCountdown"></span></strong>
              ${!isIndie ? `<span class="badge tier-UR">${zh ? `距 UR 保底仅差 ${p.pity_ur_left} 箱` : `${p.pity_ur_left} crates from UR pity`}</span>` : ""}
            </div>
            ${isIndie ? `
              <p style="font-size:13px;color:var(--muted);margin:8px 0 12px">
                ${zh ? "今日免费木箱已拆完——无需等待，直接游玩「10 秒午夜鉴宝」（5 连胜/10 连胜送箱）或「世界巡展」赢取更多馆藏！" : "Out of daily crates for now — play Midnight Appraisal (5/10-streak crates) or World Tour Run anytime!"}
              </p>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button class="btn sm" id="goBlitzFromLock">${zh ? "去玩 10 秒午夜鉴宝 →" : "Play Midnight Appraisal →"}</button>
                <button class="btn sec sm" id="goTourFromLock">${zh ? "开启世界巡展 →" : "Play World Tour →"}</button>
              </div>
            ` : `
            <p style="font-size:13px;color:var(--muted);margin:8px 0 12px">
              ${zh ? "免费木箱已撬完，马上选择以下任意通道立即破封：" : "Out of free crates for now — break the tape immediately via any option below:"}
            </p>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;align-items:stretch">
              ${p.oopbuy_integration_enabled !== false && !p.oopbuy?.bound ? `
                <div class="shop-card" style="background:#1a2234;border:1px solid rgba(245,197,66,.65);border-radius:10px;padding:12px">
                  <div>
                    <div style="font-weight:800;font-size:13px;color:var(--gold)">${zh ? "🔗 关联 / 注册 Oopbuy 秒领 +2 箱" : "🔗 Link Oopbuy (+2 Free Crates)"}</div>
                    <div style="font-size:12px;color:var(--muted);margin:6px 0 0">${zh ? "云端永久保存图鉴 + 立刻到账 +2 箱 + 100 金粉！" : "Cloud sync vault + instant +2 Free Crates & +100 Dust!"}</div>
                  </div>
                  <button class="btn sm" id="bindOopbuyFromLock" style="width:100%">${zh ? "⚡ 立刻关联 Oopbuy →" : "⚡ Link Oopbuy →"}</button>
                </div>` : ""}
              ${!p.duel_crate_claimed ? `
                <div class="shop-card" style="background:#1a2234;border:1px solid var(--border);border-radius:10px;padding:12px">
                  <div>
                    <div style="font-weight:800;font-size:13px">${zh ? "⚔️ 打满 3 局盲斗领 +2 箱" : "⚔️ Play 3 Duels (+2 Crates)"}</div>
                    <div style="font-size:12px;color:var(--muted);margin:6px 0 0">${zh ? `当前进度 ${p.duels_today}/3 局，不论输赢必拿` : `Progress: ${p.duels_today}/3 duels (win or lose)`}</div>
                  </div>
                  <button class="btn blue sm" id="goDuelFromLock" style="width:100%">${zh ? "去打盲斗 →" : "Go Duel →"}</button>
                </div>` : ""}
              ${p.oopbuy_integration_enabled !== false ? `
              <div class="shop-card" style="background:#1a2234;border:1px solid rgba(63,185,80,.5);border-radius:10px;padding:12px">
                <div>
                  <div style="font-weight:800;font-size:13px;color:var(--green)">${zh ? `🤝 拉 1 位新好友注册 Oopbuy (+1 箱)` : `🤝 Invite 1 Friend (+1 Free Crate)`}</div>
                  <div style="font-size:12px;color:var(--muted);margin:6px 0 0">${zh ? `好友新注册 Oopbuy + 完赛 1 局即发奖（今日 ${p.entitlements.ref_crates_today}/3）` : `Friend registers Oopbuy + 1 duel (Today ${p.entitlements.ref_crates_today}/3)`}</div>
                </div>
                <button class="btn sm" id="copyRefFromLock" style="width:100%">${zh ? "📋 复制拉新链接" : "📋 Copy Invite Link"}</button>
              </div>
              <div class="shop-card" style="background:#1a2234;border:1px solid rgba(96,165,250,.45);border-radius:10px;padding:12px">
                <div>
                  <div style="font-weight:800;font-size:13px;color:#93c5fd">${zh ? "🎯 逛 Oopbuy 商城 / 首单领红木箱" : "🎯 Oopbuy Daily Missions"}</div>
                  <div style="font-size:12px;color:var(--muted);margin:6px 0 0">${zh ? "浏览商城 15 秒领 +1 箱，每日首单领高闪红木箱 + 200 金粉！" : "Browse mall 15s for +1 crate, or daily first order for Mahogany Crate!"}</div>
                </div>
                <button class="btn sec sm" id="goMissionsFromLock" style="width:100%">${zh ? "去任务中心 →" : "Open Missions →"}</button>
              </div>` : ""}
              <div class="shop-card" style="background:#1a2234;border:1px solid rgba(245,197,66,.5);border-radius:10px;padding:12px">
                <div>
                  <div style="font-weight:800;font-size:13px;color:var(--gold)">${zh ? "👑 夜班月卡：立刻明牌 3 选 1 领卡" : "👑 Night Pass: Instant 3-Pick-1"}</div>
                  <div style="font-size:12px;color:var(--muted);margin:6px 0 0">${zh ? "明牌确定性权益：+150 金粉 + 3 选 1 明牌领卡 + 3 天囤 18 箱" : "100% deterministic: +150 Dust + Weekly 3-Pick-1 + 18-crate bank"}</div>
                </div>
                <button class="btn sm" id="goShopFromLock" style="width:100%">${zh ? "去夜班商店 →" : "Open Vault Shop →"}</button>
              </div>
            </div>
            `}
          </div>
        </div>
      `}
      </div>
      ${!isIndie ? `
      <div class="vault-status">
        <div class="vault-pity">
          <div class="vault-pity-label">
            <strong>${zh ? "UR 保底" : "Guaranteed UR"}</strong>
            <span>${p.pity_ur} / 40</span>
          </div>
          <div class="progress-bar" role="progressbar" aria-label="${zh ? "UR 保底" : "Guaranteed UR"}"
            aria-valuenow="${p.pity_ur}" aria-valuemax="40"><div class="progress-fill" style="width:${pityPct}%"></div></div>
        </div>
        <div class="vault-status-tools">
          <button type="button" class="vault-quiet-button" id="btnCrateSfx" aria-pressed="${isSfxEnabled()}">${isSfxEnabled() ? (zh ? "音效开" : "Sound on") : (zh ? "音效关" : "Sound off")}</button>
          <button type="button" class="vault-quiet-button" id="btnShowOdds">${zh ? "掉率说明" : "Drop rates"}</button>
        </div>
      </div>
      <p class="vault-daily">
        ${zh ? `今日盲斗 ${Math.min(3, p.duels_today)}/3 局 · ${p.duel_crate_claimed ? "已领 2 箱" : "打满领 2 箱"} · 免费木箱库存 ${p.crates_free}/${p.crates_max_bank}`
          : `Daily duels ${Math.min(3, p.duels_today)}/3 · ${p.duel_crate_claimed ? "2 crates claimed" : "2 crates at 3 duels"} · Crate bank ${p.crates_free}/${p.crates_max_bank}`}
      </p>` : `
      <div class="vault-status" style="justify-content:flex-end">
        <div class="vault-status-tools">
          <button type="button" class="vault-quiet-button" id="btnShowOdds">${zh ? "掉率公开" : "Drop rates"}</button>
        </div>
      </div>`}
    </section>

    ${lastDrawn ? `
      <div class="panel" id="crateRevealPanel" style="border-color:${peakTier === "UR" ? "var(--gold)" : peakTier === "SSR" ? "#fb923c" : "var(--border)"}">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px">
          <div>
            <strong style="color:${peakTier === "UR" ? "var(--gold)" : peakTier === "SSR" ? "#fb923c" : "var(--text)"}">
              ${lastMeta?.got_ur
                ? (zh ? "传说降临！开出 UR 镇馆重器！" : "UR MASTERPIECE UNBOXED!")
                : peakTier === "SSR"
                  ? (zh ? "史诗红光！开出 SSR 稀世珍宝！" : "SSR TREASURE UNBOXED!")
                  : (zh ? "已开出 5 件大都会真实馆藏" : "Unboxed 5 Real Met Artifacts")}
            </strong>
            ${lastMeta?.dust_gained ? `<span class="badge" style="margin-left:8px;color:var(--gold)">+${lastMeta.dust_gained} ${zh ? "金粉" : "Dust"}</span>` : ""}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            ${!allRevealed ? `<button class="chip-btn" id="btnRevealAll">${zh ? "一键全翻" : "Flip All"}</button>` : ""}
            <button class="btn ${peakTier === "UR" || peakTier === "SSR" ? "" : "sec"} sm" id="btnFlexPullPng">${zh ? "导出开箱图" : "Export PNG"}</button>
            ${hasFree ? `<button class="btn sm" id="btnPryAgain">${zh ? `再拆 1 箱 (${p.crates_free})` : `Open Next (${p.crates_free})`}</button>` : ""}
            ${isIndie
              ? `<button class="btn sec sm" id="goTourFromReveal">${zh ? "带入世界巡展 →" : "Use in World Tour →"}</button>`
              : (p.showcase.slots[p.showcase.active]?.length === 10
                ? `<button class="btn blue sm" id="goDuelNowBtn">${zh ? "去展柜盲斗！" : "Go Duel!"}</button>`
                : `<span style="font-size:12px;color:var(--muted)">${zh ? `还差 ${Math.max(0, 10 - p.owned_count)} 张开盲斗` : `${Math.max(0, 10 - p.owned_count)} more to duel`}</span>`)}
          </div>
        </div>
        <div class="grid5">
          ${lastDrawn.map((c, idx) => renderRevealCard(c, idx)).join("")}
        </div>
      </div>` : ""}
    ${!isIndie && ck?.can_claim ? `
      <section class="vault-next" aria-labelledby="vaultCheckinTitle">
        <div>
          <h2 id="vaultCheckinTitle">${zh ? "今日签到" : "Daily Check-in"}</h2>
          <p>${zh ? `第 ${ck.next_day} 天 · ${esc(ck.next_reward_zh)}` : `Day ${ck.next_day} · ${esc(ck.next_reward_en)}`}</p>
        </div>
        <div class="vault-next-actions">
          <button type="button" class="btn sec sm" id="btnQuickCheckin">${zh ? "领取" : "Claim"}</button>
          <button type="button" class="vault-quiet-button" id="btnViewCheckin">${zh ? "7 日奖励" : "7-Day Rewards"}</button>
        </div>
      </section>` : ""}

    ${!isIndie ? `
    <section class="vault-next vault-arcade-row" aria-labelledby="vaultArcadeTitle">
      <div>
        <h2 id="vaultArcadeTitle">${zh ? "奇珍游乐场" : "Curio Arcade"}</h2>
        <p>${zh ? "7 款免登录街机均配专属战术道具与断点续玩，每日赢木箱与金粉。" : "7 instant mini-games with tactical props, auto-resume & crate rewards."}</p>
      </div>
      <div class="vault-arcade-pills">
        ${ARCADE_GAMES.map((g) => {
          const unlockedSet = new Set(p.arcade_pass?.unlocked_games || ["suika", "match"]);
          const isUnlocked = unlockedSet.has(g.id);
          const hasCp = isUnlocked && hasArcadeCheckpoint(p.id, g.id);
          return `<button type="button" class="vault-arcade-pill ${hasCp ? "has-cp" : ""} ${isUnlocked ? "" : "locked"}" data-express-game="${g.id}"><span>${isUnlocked ? g.icon : "🔒"}</span><span>${zh ? g.zh : g.en}</span>${hasCp ? `<span class="vault-cp-dot" aria-label="saved"></span>` : ""}</button>`;
        }).join("")}
      </div>
    </section>` : ""}
  `;

  const countdown = root.querySelector("#crateResetCountdown");
  if (countdown) {
    const updateCountdown = async () => {
      if (!countdown.isConnected) return;
      const seconds = Math.max(0, Math.ceil((ctx.nextResetDeadline - performance.now()) / 1000));
      countdown.textContent = formatCountdown(seconds);
      if (seconds > 0) {
        setTimeout(updateCountdown, 1000);
      } else {
        const oldProfile = ctx.profile;
        const result = await apiPost("/api/v1/session", {}).catch(() => null);
        if (result?.ok && countdown.isConnected && ctx.profile === oldProfile) {
          ctx.setProfile(result.data);
          renderCratesView(root, ctx, false);
        }
      }
    };
    updateCountdown();
  }

  attachHoloTilt(root);

  root.querySelectorAll("[data-express-game]").forEach((btn) => {
    btn.onclick = () => ctx.openArcade(btn.dataset.expressGame);
  });

  root.querySelectorAll("[data-pool-pick]").forEach((btn) => {
    btn.onclick = () => {
      if (prying) return;
      selectedPool = btn.dataset.poolPick;
      renderCratesView(root, ctx, false);
      root.querySelector(".vault-pools summary")?.focus();
    };
  });

  const flipSlot = (idx, withSfx = true) => {
    if (!lastDrawn || idx < 0 || idx >= lastDrawn.length) return;
    if (revealedSet.has(idx)) return;
    revealedSet.add(idx);
    const slotEl = root.querySelector(`[data-unbox-idx="${idx}"]`);
    if (slotEl) {
      slotEl.classList.add("revealed", "just-popped");
    }
    const card = lastDrawn[idx];
    if (withSfx && card) {
      const rank = TIER_RANK[card.tier] || 0;
      if (rank >= 3) playJackpot(rank >= 4);
      else playCardFlip(rank);
    }
    if (revealedSet.size >= lastDrawn.length) {
      root.querySelector("#btnRevealAll")?.remove();
    }
  };

  // 单击任意未翻开盲盒卡可直接提前翻开；点击「文物介绍」打开双语百科档案室
  root.querySelectorAll("[data-unbox-idx]").forEach((el) => {
    el.onclick = () => flipSlot(Number(el.dataset.unboxIdx), true);
  });
  root.querySelectorAll("[data-unbox-info]").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const c = lastDrawn && lastDrawn[Number(btn.dataset.unboxInfo)];
      if (c) openArtifactDossierModal(c, ctx);
    };
  });

  const revealAllBtn = root.querySelector("#btnRevealAll");
  if (revealAllBtn) {
    revealAllBtn.onclick = () => {
      unboxSeq++; // 停止自动顺序翻牌协程，瞬间全翻
      lastDrawn.forEach((_, idx) => flipSlot(idx, false));
      const peakIdx = TIER_RANK[peakTier] || 0;
      if (peakIdx >= 3) playJackpot(peakIdx >= 4);
      else playCardFlip(peakIdx);
    };
  }

  // 5 连 3D 盲盒自动顺序翻牌演出（前 4 张明快，第 5 张保底压轴位留 360ms 心跳悬念！）
  if (animateReveal && lastDrawn && lastDrawn.length) {
    const revPanel = root.querySelector("#crateRevealPanel");
    if (revPanel) {
      requestAnimationFrame(() => {
        try { revPanel.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch {}
      });
    }
    (async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let i = 0; i < lastDrawn.length; i++) {
        await wait(i === 4 ? 360 : i === 0 ? 180 : 170);
        if (runId !== unboxSeq) return;
        flipSlot(i, true);
      }
    })();
  }

  const openCrate = async (kind, el) => {
    if (prying) return;
    prying = true;
    unboxSeq++;

    const stageEl = root.querySelector("#crateStage");
    const godrays = root.querySelector("#crateGodrays");
    const flashEl = root.querySelector("#crateFlash");

    if (stageEl && el) {
      const stageBounds = stageEl.getBoundingClientRect();
      const crateBounds = el.getBoundingClientRect();
      stageEl.style.setProperty("--vault-effect-x", `${crateBounds.left - stageBounds.left + crateBounds.width / 2}px`);
      stageEl.style.setProperty("--vault-effect-y", `${crateBounds.top - stageBounds.top + crateBounds.height / 2}px`);
    }

    // 阶段 1：撬棍撬动 + 木屑飞溅 + 音效
    playCratePry();
    if (el) el.classList.add("prying");
    spawnCrateSparks(stageEl, "N", 10);

    const apiPromise = apiPost("/api/v1/crate-open", { kind, pool: selectedPool });
    await new Promise((r) => setTimeout(r, 280));
    const res = await apiPromise;

    if (!res.ok) {
      prying = false;
      if (el) el.classList.remove("prying");
      if (res.data.profile) ctx.setProfile(res.data.profile);
      ctx.toast(res.data.error || "Crate open failed");
      return ctx.render();
    }

    // 阶段 2：根据本箱最高稀有度从箱缝射出强光 + 旋转神光柱（Near-Miss / SSR / UR 悬念拉满！）
    const drawn = res.data.drawn || [];
    const peak = res.data.got_ur ? "UR" : getPeakTier(drawn);
    const peakRank = TIER_RANK[peak] || 0;
    const leakClass = peak === "UR" || res.data.near_miss ? "leak-UR" : peak === "SSR" ? "leak-SSR" : "leak-SR";
    const rayClass = peak === "UR" || res.data.near_miss ? "glow-UR" : peak === "SSR" ? "glow-SSR" : "glow-SR";

    if (el) el.classList.add(leakClass);
    if (godrays) godrays.classList.add(rayClass);
    playCratePry();
    await new Promise((r) => setTimeout(r, peakRank >= 3 || res.data.near_miss ? 520 : 340));

    // 阶段 3：爆盖飞起 + 全屏强光闪爆 + 28 颗星尘粒子炸开！
    if (el) {
      el.classList.remove("prying");
      el.classList.add("burst-open");
    }
    if (flashEl) {
      flashEl.classList.add("burst", `burst-${peak}`);
    }
    playCrateBurst(peakRank);
    spawnCrateSparks(stageEl, peak, peakRank >= 3 ? 32 : 22);
    await new Promise((r) => setTimeout(r, 340));

    prying = false;
    lastDrawn = drawn;
    lastMeta = res.data;
    revealedSet = new Set(); // 重置为全背面，进入 5 连 3D 翻牌仪式！
    ctx.setProfile(res.data.profile);
    if (res.data.auto_assembled_showcase) {
      ctx.toast(zh ? "🏛️ 已自动为你装配好首套合法 10 卡出战展柜！现在可以随时开打盲斗！" : "🏛️ Your first 10-card Showcase is auto-assembled! Ready to Duel!");
    }
    if (ctx.tab === "crates") {
      renderCratesView(root, ctx, true);
    } else {
      revealedSet = new Set(drawn.map((_, idx) => idx));
    }
  };

  const fBtn = root.querySelector("#crateFreeBtn");
  if (fBtn) fBtn.onclick = () => openCrate("free", fBtn);
  const mBtn = root.querySelector("#crateMahBtn");
  if (mBtn) mBtn.onclick = () => openCrate("mahogany", mBtn);
  const againBtn = root.querySelector("#btnPryAgain");
  if (againBtn) {
    againBtn.onclick = () => {
      const stage = root.querySelector("#crateStage");
      if (stage) stage.scrollIntoView({ behavior: "smooth", block: "start" });
      openCrate("free", root.querySelector("#crateFreeBtn"));
    };
  }

  const sfxBtn = root.querySelector("#btnCrateSfx");
  if (sfxBtn) sfxBtn.onclick = () => {
    toggleSfx();
    const enabled = isSfxEnabled();
    sfxBtn.setAttribute("aria-pressed", String(enabled));
    sfxBtn.textContent = enabled ? (zh ? "音效开" : "Sound on") : (zh ? "音效关" : "Sound off");
  };

  const oddsBtn = root.querySelector("#btnShowOdds");
  if (oddsBtn) oddsBtn.onclick = () => {
    ctx.openModal(`
      <h3 style="margin-top:0">${zh ? "📊 免费木箱公开掉率表" : "📊 Transparent Crate Drop Rates"}</h3>
      <p style="font-size:13px;color:var(--muted)">${zh ? "全站 0 付费随机箱，所有藏品均可通过每日免费木箱公平获取：" : "Zero paid loot boxes — every artifact is obtainable via free daily crates:"}</p>
      <ul style="font-size:13px;line-height:1.8">
        <li><strong>${zh ? "前 4 张自由位" : "Slots 1–4 (Free)"}</strong>：N 48% · R 34% · SR 13% · SSR 4% · UR 1%</li>
        <li><strong>${zh ? "第 5 张保底位（免费箱）" : "Slot 5 (Free Crate)"}</strong>：SR 78% · SSR 18% · UR 4%</li>
        <li><strong>${zh ? "第 5 张保底位（策展红木箱）" : "Slot 5 (Mahogany Crate)"}</strong>：SSR 85% · UR 15%</li>
        <li><strong>${zh ? "硬保底机制" : "Hard Pity"}</strong>：${zh ? "连续 40 箱未出 UR 时，第 40 箱 100% 必出 UR！" : "Guaranteed UR on your 40th crate without a UR."}</li>
      </ul>
    `);
  };

  const quickCk = root.querySelector("#btnQuickCheckin");
  if (quickCk) {
    quickCk.onclick = async () => {
      quickCk.disabled = true;
      const res = await apiPost("/api/v1/checkin", {});
      if (!res.ok) {
        quickCk.disabled = false;
        return ctx.toast(res.data.error || (zh ? "今日已签到" : "Already claimed today"));
      }
      playJackpot(res.data.claimed_day === 3 || res.data.claimed_day === 7);
      if (res.data.profile) ctx.setProfile(res.data.profile);
      ctx.toast(zh
        ? `🎉 第 ${res.data.claimed_day} 天签到成功！已发放：${res.data.label_zh}`
        : `🎉 Day ${res.data.claimed_day} Check-In claimed: ${res.data.label_en}`);
      ctx.render();
    };
  }
  const viewCk = root.querySelector("#btnViewCheckin");
  if (viewCk) viewCk.onclick = () => ctx.navigate("missions");

  const flexBtn = root.querySelector("#btnFlexPullPng");
  if (flexBtn && lastDrawn) {
    flexBtn.onclick = () => openPullFlexModal(lastDrawn, lastMeta, ctx);
  }

  const bindOb = root.querySelector("#bindOopbuyFromLock");
  if (bindOb) bindOb.onclick = () => openOopbuyAuthModal(ctx, "register");
  const goMissions = root.querySelector("#goMissionsFromLock");
  if (goMissions) goMissions.onclick = () => ctx.navigate("missions");
  const goDuel = root.querySelector("#goDuelFromLock") || root.querySelector("#goDuelNowBtn");
  if (goDuel) goDuel.onclick = () => ctx.navigate("duel");
  const goBlitz = root.querySelector("#goBlitzFromLock");
  if (goBlitz) goBlitz.onclick = () => ctx.navigate("blitz");
  const goTour = root.querySelector("#goTourFromLock") || root.querySelector("#goTourFromReveal");
  if (goTour) goTour.onclick = () => ctx.navigate("balatro");
  const goShop = root.querySelector("#goShopFromLock");
  if (goShop) goShop.onclick = () => ctx.navigate("shop");
  const cpRef = root.querySelector("#copyRefFromLock");
  if (cpRef) cpRef.onclick = async () => {
    try { await navigator.clipboard.writeText(inviteUrl); } catch {}
    ctx.toast(zh ? "📋 拉新链接已复制！好友新注册 Oopbuy 并完赛 1 局即送 +1 箱 + 借调令" : "📋 Invite link copied! +1 crate & Loan Permit once friend registers Oopbuy + plays 1 duel.");
  };
}
