// 10 卡出战展柜编辑器（按稀有度上限：UR≤2, SSR≤2, SR≤4, R≤5, N≤5 + 一键智能配队 + 5 槽位切换 + V1.5 精修/评级/朱印展示）
import {
  apiPost,
  attachHoloTilt,
  cardEnhancementPillsHtml,
  cardSealsOverlayHtml,
  hydrateClientCards,
  slabClass,
  slabHeaderHtml,
} from "./api.js";
import { describeArtifact, openArtifactDossierModal } from "./artifact_dossier.js";
import { deptLabel, esc, sizeBadge, yearLabel } from "./i18n.js";

const TIER_CAPS = { UR: 2, SSR: 2, SR: 4, R: 5, N: 5 };
const TIER_ORDER = ["UR", "SSR", "SR", "R", "N"];

let editingDeck = null;
let editingSlot = 0;

export async function renderShowcaseView(root, ctx) {
  const p = ctx.profile;
  const zh = ctx.lang === "zh";
  if (!p.owned_iids.length) {
    root.innerHTML = `
      <section class="panel vault-empty" aria-labelledby="deckTitle">
        <h1 id="deckTitle">${zh ? "出战展柜" : "Battle Deck"}</h1>
        <p>${zh ? "你还没有藏品。收集 10 张不同藏品后，就能编组出战。" : "Your collection is empty. Collect 10 different artifacts to build a battle deck."}</p>
        <button class="btn" type="button" id="btnDeckGoCrates">${zh ? "去撬箱" : "Open Crates"}</button>
      </section>`;
    root.querySelector("#btnDeckGoCrates").onclick = () => ctx.navigate("crates");
    return;
  }
  const maxSlots = p.entitlements.deck_slots || 1;
  if (editingDeck === null || editingSlot !== p.showcase.active) {
    editingSlot = p.showcase.active || 0;
    editingDeck = [...(p.showcase.slots[editingSlot] || [])];
  }

  root.innerHTML = `<div class="panel">${zh ? "正在加载你的图鉴藏品…" : "Loading your collection…"}</div>`;
  const ownedMap = await hydrateClientCards(p.owned_iids);
  if (ctx.tab !== "showcase" || (ctx.lang === "zh") !== zh) return;
  const ownedCards = p.owned_iids
    .map((id) => ownedMap.get(id))
    .filter(Boolean)
    .sort((a, b) => b.tier_idx - a.tier_idx || (b.iconic ? 1 : 0) - (a.iconic ? 1 : 0) || a.iid - b.iid);

  const selectedCards = editingDeck.map((id) => ownedMap.get(id)).filter(Boolean);
  const tierCounts = { UR: 0, SSR: 0, SR: 0, R: 0, N: 0 };
  for (const c of selectedCards) {
    if (tierCounts[c.tier] !== undefined) tierCounts[c.tier]++;
  }
  const capsOk = TIER_ORDER.every((t) => tierCounts[t] <= TIER_CAPS[t]);
  const valid = editingDeck.length === 10 && capsOk;

  const slotButtons = [0, 1, 2, 3, 4].map((idx) => {
    const unlocked = idx < maxSlots;
    const isAct = idx === editingSlot;
    return `<button class="chip-btn ${unlocked ? "" : "locked"} ${isAct ? "active" : ""}" data-slot="${idx}">
      ${unlocked ? (zh ? `展柜 #${idx + 1}` : `Deck #${idx + 1}`) : (zh ? `🔒 展柜 #${idx + 1}` : `🔒 Deck #${idx + 1}`)}
    </button>`;
  }).join("");

  const tierBadges = TIER_ORDER.map((t) => {
    const cnt = tierCounts[t];
    const cap = TIER_CAPS[t];
    const over = cnt > cap;
    const color = over ? "var(--red)" : (cnt === cap ? "var(--gold)" : "var(--muted)");
    return `<span class="badge tier-${t}" style="border-color:${over ? "var(--red)" : ""};color:${over ? "var(--red)" : color}">${t} ${cnt}/${cap}</span>`;
  }).join("");

  root.innerHTML = `
    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
        <div>
          <h3 style="margin:0;color:var(--gold)">${zh ? "🏛️ 10 卡出战展柜（盲斗卡组）" : "🏛️ 10-Card Battle Showcase"}</h3>
          <div style="font-size:12px;color:var(--muted)">
            ${zh ? "每类稀有度上限：UR ≤ 2 · SSR ≤ 2 · SR ≤ 4 · R ≤ 5 · N ≤ 5（凑满 10 张即可出战）" : "Per-Tier Caps: UR ≤ 2 · SSR ≤ 2 · SR ≤ 4 · R ≤ 5 · N ≤ 5 (10 cards total)"}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${slotButtons}</div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
        <span class="badge" style="color:${editingDeck.length === 10 ? "var(--green)" : "var(--gold)"}">${zh ? `已选 ${editingDeck.length}/10` : `Selected ${editingDeck.length}/10`}</span>
        ${tierBadges}
        <button class="btn sm" id="btnSaveDeck" ${valid ? "" : "disabled"}>${zh ? "💾 保存展柜" : "💾 Save Showcase"}</button>
        <button class="btn sec sm" id="btnAutoDeck">${zh ? "✨ 一键智能配队" : "✨ Auto-Build"}</button>
        <button class="btn sec sm" id="btnClearDeck">${zh ? "清空" : "Clear"}</button>
      </div>

      ${ownedCards.length < 10 ? `<div class="unlock-banner">${zh ? `你当前已有 ${ownedCards.length} 张藏品，去撬开免费木箱凑满 10 张即可出战！` : `You own ${ownedCards.length} cards — pry free crates to reach 10 and start dueling!`}</div>` : ""}

      <div class="grid5">
        ${ownedCards.map((c) => {
          const inDeck = editingDeck.includes(c.iid);
          const slab = p.slabs[String(c.iid)];
          const prov = p.provenance[String(c.iid)];
          return `
            <div class="card clickable holo-card tier-${c.tier} ${slabClass(slab)} ${inDeck ? "selected" : ""}" data-iid="${c.iid}">
              ${inDeck ? `<div class="order-tag">✓</div>` : ""}
              ${slabHeaderHtml(slab)}
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <span class="badge tier-${c.tier}">${c.iconic ? "⭐" : ""}${c.tier}</span>
                <span style="font-size:11px;color:var(--muted)">${esc(yearLabel(c.year_display, ctx.lang))}</span>
              </div>
              <div class="card-img-wrap">
                <img src="${esc(c.img_url)}" loading="lazy" alt="${esc(c.short_title)}" />
                ${cardSealsOverlayHtml(prov)}
              </div>
              <div class="title">${esc(c.short_title)}</div>
              ${cardEnhancementPillsHtml(slab, ctx.lang)}
              <div class="card-blurb">${esc(zh ? describeArtifact(c, ctx.lang).shortTagZh : describeArtifact(c, ctx.lang).shortTagEn)}</div>
              <div class="meta">
                <span class="badge">${sizeBadge(c.max_dim_cm, ctx.lang)}</span>
                <span class="badge">${esc(deptLabel(c.department, ctx.lang))}</span>
              </div>
              ${prov?.fromTag ? `<div style="font-size:10px;color:var(--gold);margin-top:4px">🏷️ ${zh ? `来自 ${esc(prov.fromTag)}` : `From ${esc(prov.fromTag)}`}</div>` : ""}
              <button class="card-info-btn" data-sc-info="${c.iid}">🔨 ${zh ? "精修鉴评 / 百科" : "Workshop / Dossier"}</button>
            </div>`;
        }).join("")}
      </div>
    </div>`;

  attachHoloTilt(root);

  root.querySelectorAll("[data-slot]").forEach((btn) => {
    btn.onclick = async () => {
      const idx = Number(btn.dataset.slot);
      if (idx >= maxSlots) {
        ctx.openModal(`
          <h3 style="margin-top:0;color:var(--gold)">${zh ? "🔒 解锁更多展柜卡组槽位" : "🔒 Unlock More Showcase Deck Slots"}</h3>
          <p style="font-size:13px;color:var(--muted)">${zh ? "一键切换「公元前老祖宗队」「1cm 微缩刺客队」等多种流派，不用每次拆装 10 张卡：" : "Switch between themed decks in one click without rebuilding:"}</p>
          <div style="display:flex;flex-direction:column;gap:10px;margin-top:12px">
            <button class="btn sec" id="mCopyRef">${zh ? `🤝 拉新 2 位好友永久免费解锁第 2 槽（当前 ${p.ref_count}/2）` : `🤝 Invite 2 Friends to Unlock Slot #2 Free (${p.ref_count}/2)`}</button>
            <button class="btn" id="mGoShop">${zh ? "⚡ 前往夜班商店 \$1.99（Mock）秒开全部 5 套槽位" : "⚡ Unlock All 5 Slots Now in Vault Shop (\$1.99 Mock)"}</button>
          </div>
        `, (m) => {
          m.querySelector("#mCopyRef").onclick = async () => {
            try { await navigator.clipboard.writeText(`${location.origin}/?ref=${p.ref_code}`); } catch {}
            ctx.toast(zh ? "📋 拉新链接已复制！" : "Invite link copied!");
            ctx.closeModal();
          };
          m.querySelector("#mGoShop").onclick = () => { ctx.closeModal(); ctx.navigate("shop"); };
        });
        return;
      }
      const res = await apiPost("/api/v1/showcase-save", { action: "switch", slot_idx: idx });
      if (res.ok) {
        ctx.setProfile(res.data.profile);
        editingSlot = idx;
        editingDeck = [...(res.data.profile.showcase.slots[idx] || [])];
        renderShowcaseView(root, ctx);
      }
    };
  });

  root.querySelectorAll("[data-sc-info]").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const card = ownedMap.get(Number(btn.dataset.scInfo));
      if (card) openArtifactDossierModal(card, ctx);
    };
  });

  root.querySelectorAll(".card.clickable").forEach((el) => {
    el.onclick = () => {
      const iid = Number(el.dataset.iid);
      const pos = editingDeck.indexOf(iid);
      if (pos >= 0) {
        editingDeck.splice(pos, 1);
      } else if (editingDeck.length >= 10) {
        ctx.toast(zh ? "展柜最多 10 张，先点掉一张再换" : "Max 10 cards — remove one first");
        return;
      } else {
        const card = ownedMap.get(iid);
        const cap = card ? TIER_CAPS[card.tier] : 10;
        if (card && tierCounts[card.tier] >= cap) {
          ctx.toast(zh ? `${card.tier} 最多带 ${cap} 张，请先点掉一张 ${card.tier}` : `Max ${cap} ${card.tier} cards — remove one first`);
          return;
        }
        editingDeck.push(iid);
      }
      renderShowcaseView(root, ctx);
    };
  });

  root.querySelector("#btnClearDeck").onclick = () => { editingDeck = []; renderShowcaseView(root, ctx); };
  root.querySelector("#btnAutoDeck").onclick = async () => {
    const res = await apiPost("/api/v1/showcase-save", { action: "auto", slot_idx: editingSlot });
    if (!res.ok) return ctx.toast(res.data.error || "Auto-build failed");
    ctx.setProfile(res.data.profile);
    editingDeck = [...res.data.profile.showcase.slots[editingSlot]];
    ctx.toast(zh ? "✨ 已按稀有度上限与三体型均衡智能配好 10 卡展柜！" : "✨ Showcase auto-built within tier caps!");
    renderShowcaseView(root, ctx);
  };
  root.querySelector("#btnSaveDeck").onclick = async () => {
    const res = await apiPost("/api/v1/showcase-save", { iids: editingDeck, slot_idx: editingSlot });
    if (!res.ok) return ctx.toast(res.data.error || "Save failed");
    ctx.setProfile(res.data.profile);
    ctx.toast(zh ? "💾 10 卡出战展柜已保存！" : "💾 Showcase saved!");
  };
}
