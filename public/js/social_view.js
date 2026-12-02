// 馆际交换站与社交裂变中心：用多余副本发 /t/ 换卡函（支持盲盒互换）& /g/ 吐槽赠礼箱 + 好友落地拆箱成交弹窗
import { apiGet, apiPost, hydrateClientCards } from "./api.js";
import { esc, sizeBadge, yearLabel } from "./i18n.js";

let formKind = "trade";
let selectedDupIid = null;
let wantTag = "any";
let isBlind = false;
let noteText = "";

function getShowcasedIidSet(profile) {
  const set = new Set();
  for (const slot of profile?.showcase?.slots || []) {
    if (Array.isArray(slot)) {
      for (const id of slot) set.add(Number(id));
    }
  }
  return set;
}

/**
 * 好友通过 /t/{code} 或 /g/{code} 跳入主应用时弹出的专属拆箱 / 同档换卡成交浮层
 */
export async function openInboundSocialModal(kind, code, ctx) {
  const zh = ctx.lang === "zh";
  const res = await apiGet(`/api/v1/social-claim?code=${encodeURIComponent(code)}`);
  if (!res.ok || !res.data.link) {
    return ctx.toast(res.data.error || (zh ? "该链接已失效" : "Link expired"));
  }
  const lk = res.data.link;
  const p = ctx.profile;

  if (lk.status !== "open") {
    if (lk.kind === "trade") ctx.clearPendingTrade?.();
    ctx.openModal(`
      <h3 style="margin-top:0;color:var(--gold)">${zh ? "📦 该馆际木箱已被领取" : "📦 Crate Already Claimed"}</h3>
      <p style="font-size:13px;color:var(--muted)">${zh ? `已被馆长 ${esc(lk.claimed_tag)} 捷足先登！你也可以免费撬开 4 个新手木箱开启夜班！` : `Claimed by ${esc(lk.claimed_tag)} — grab your own 4 free crates!`}</p>
    `);
    return;
  }

  if (lk.kind === "gift") {
    ctx.openModal(`
      <div style="text-align:center">
        <div style="font-size:48px">🎁</div>
        <h3 style="margin:6px 0;color:var(--gold)">${zh ? `馆长 ${esc(lk.creator_tag)} 寄给你一件奇葩文物！` : `Curator ${esc(lk.creator_tag)} shipped you a gift artifact!`}</h3>
        ${lk.note ? `<p style="background:#0f1420;padding:10px;border-radius:8px;border-left:3px solid var(--gold);font-style:italic;color:#fae08c">“${esc(lk.note)}”</p>` : ""}
        <p style="font-size:12px;color:var(--muted)">${zh ? "零门槛一键拆箱收入图鉴（还会自动带上馆际溯源签！）" : "Unbox it free into your Codex (with permanent provenance tag!)"}</p>
        <button class="btn" id="btnClaimGift" style="margin-top:8px">${zh ? "🔨 立即撬开礼盒收下！" : "🔨 Pry Open Gift Crate!"}</button>
      </div>
    `, (m) => {
      m.querySelector("#btnClaimGift").onclick = async () => {
        const r2 = await apiPost("/api/v1/social-claim", { code: lk.code });
        if (!r2.ok) return ctx.toast(r2.data.error || "Failed");
        ctx.setProfile(r2.data.profile);
        const c = r2.data.received;
        m.innerHTML = `
          <div style="text-align:center">
            <h3 style="margin-top:0;color:var(--green)">${zh ? "🎉 拆箱成功！已收入图鉴" : "🎉 Unboxed into Your Codex!"}</h3>
            <span class="badge tier-${c.tier}">${c.iconic ? "⭐" : ""}${c.tier}</span>
            <img src="${esc(c.img_url)}" style="max-width:100%;max-height:200px;margin:10px auto;display:block;border-radius:8px" />
            <div style="font-weight:800">${esc(c.short_title)}</div>
            <div style="font-size:12px;color:var(--muted);margin-top:4px">${sizeBadge(c.max_dim_cm, ctx.lang)} · ${esc(yearLabel(c.year_display, ctx.lang))}</div>
            <button class="btn" id="btnDoneGift" style="margin-top:14px">${zh ? "再去撬开我的 4 个免费箱！" : "Now Open My 4 Free Crates!"}</button>
          </div>`;
        m.querySelector("#btnDoneGift").onclick = () => { ctx.closeModal(); ctx.navigate("crates"); };
      };
    });
    return;
  }

  // CC-09：异步换卡成交弹窗（前后端统一规则：优先使用同档重复卡、新手首单特权、或未上阵展柜的同档闲置真卡！）
  const isNewbie = p.total_duels <= 2 && (p.entitlements.trades_used_today || 0) === 0;
  const showcasedSet = getShowcasedIidSet(p);
  const dupIds = p.dup_tray.filter((d) => d.tier === lk.offer_tier).map((d) => Number(d.iid));
  const sparePoolIds = isNewbie
    ? p.owned_iids.map(Number)
    : (p.owned_iids.length >= 10 ? p.owned_iids.map(Number).filter((id) => !showcasedSet.has(id)) : []);
  const allCandidateIds = [...new Set([...dupIds, ...sparePoolIds])];
  const ownedMap = await hydrateClientCards(allCandidateIds);
  const eligible = allCandidateIds
    .map((id) => ownedMap.get(id))
    .filter((c) => c && c.tier === lk.offer_tier)
    .slice(0, 12);

  ctx.openModal(`
    <h3 style="margin-top:0;color:var(--gold)">${lk.is_blind ? (zh ? "🎲 神秘盲盒同档互换" : "🎲 Mystery Blind Swap") : (zh ? "🤝 馆际同档 1 换 1 交换函" : "🤝 Fair 1-for-1 Inter-Museum Swap")}</h3>
    <p style="font-size:13px;color:var(--muted)">
      ${zh ? `来自馆长 <strong>${esc(lk.creator_tag)}</strong> · 稀有度要求：<span class="badge tier-${lk.offer_tier}">${lk.offer_tier}</span>` : `From Curator <strong>${esc(lk.creator_tag)}</strong> · Tier: <span class="badge tier-${lk.offer_tier}">${lk.offer_tier}</span>`}
    </p>
    ${lk.offer_card ? `
      <div style="display:flex;gap:12px;align-items:center;background:#101522;padding:10px;border-radius:10px;margin-bottom:10px">
        <img src="${esc(lk.offer_card.img_url)}" style="width:80px;height:80px;object-fit:contain;background:#090b10;border-radius:6px" />
        <div>
          <div style="font-weight:800">${esc(lk.offer_card.short_title)}</div>
          <div style="font-size:12px;color:var(--muted)">${sizeBadge(lk.offer_card.max_dim_cm, ctx.lang)} · ${esc(yearLabel(lk.offer_card.year_display, ctx.lang))}</div>
        </div>
      </div>` : `<div class="unlock-banner">🎲 ${zh ? "这是一份密封盲盒交换！双方都看不到对方塞了什么，点成交瞬间一起揭晓！" : "Sealed Blind Swap! Both artifacts reveal the instant you confirm!"}</div>`}
    ${lk.note ? `<p style="font-size:12px;font-style:italic;color:#fae08c">“${esc(lk.note)}”</p>` : ""}

    <div style="font-weight:700;font-size:13px;margin:10px 0 6px">${zh ? `选 1 张你的 ${lk.offer_tier} 级藏品一键成交${isNewbie ? "（新馆长首单免重复卡特权！）" : ""}：` : `Pick 1 of your ${lk.offer_tier} artifacts to swap${isNewbie ? " (Newbie 1st-trade perk!)" : ""}:`}</div>
    ${eligible.length ? `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(125px,1fr));gap:8px">
        ${eligible.map((c) => `
          <div class="card clickable" style="padding:7px" data-pick="${c.iid}">
            <img src="${esc(c.img_url)}" style="height:80px" />
            <div style="font-size:11px;font-weight:700;margin-top:4px">${esc(c.short_title)}</div>
            <button class="btn sm" style="width:100%;margin-top:6px">${zh ? "🤝 换它" : "🤝 Swap"}</button>
          </div>`).join("")}
      </div>` : `
      <div style="background:#101522;border:1px solid rgba(245,197,66,.35);border-radius:10px;padding:12px;text-align:center">
        <div style="color:#fde047;font-size:12.5px;font-weight:700;margin-bottom:8px">
          ${zh ? `你手里暂时还没有可用的 ${lk.offer_tier} 级文物——先去免费撬 4 个新手木箱吧！` : `No eligible ${lk.offer_tier} cards yet — open your 4 free starter crates first!`}
        </div>
        <div style="font-size:11.5px;color:var(--muted);margin-bottom:10px">
          ${zh ? "这份换卡函已自动为你保存在页面顶部，撬出同档卡后随时一键回来成交！" : "This swap link is pinned at the top — come right back after opening crates!"}
        </div>
        <button type="button" class="btn sm" id="btnTradeGoCrates">🔨 ${zh ? "立即去撬 4 个免费木箱 →" : "Open 4 Free Crates →"}</button>
      </div>`}
  `, (m) => {
    ctx.setPendingTrade?.(lk.code);
    const goCrates = m.querySelector("#btnTradeGoCrates");
    if (goCrates) {
      goCrates.onclick = () => {
        ctx.closeModal();
        ctx.navigate("crates");
      };
    }
    m.querySelectorAll("[data-pick]").forEach((el) => {
      el.onclick = async () => {
        const counterIid = Number(el.dataset.pick);
        const r2 = await apiPost("/api/v1/social-claim", { code: lk.code, counter_iid: counterIid });
        if (!r2.ok) return ctx.toast(r2.data.error || "Swap failed");
        ctx.clearPendingTrade?.();
        ctx.setProfile(r2.data.profile);
        const rec = r2.data.received;
        ctx.closeModal();
        ctx.toast(zh ? `🎉 交换成交！收到 ${lk.creator_tag} 的《${rec.short_title}》！` : `🎉 Swap complete! Received "${rec.short_title}"!`);
        ctx.render();
      };
    });
  });
}

export async function renderSocialView(root, ctx) {
  const p = ctx.profile;
  const zh = ctx.lang === "zh";
  const dupCounts = {};
  for (const d of p.dup_tray) dupCounts[Number(d.iid)] = (dupCounts[Number(d.iid)] || 0) + 1;
  const uniqueDupIids = [...new Set(p.dup_tray.map((d) => Number(d.iid)))];

  // CC-09：前后端规则对齐——「赠礼 (/g/)」仅限使用多余重复卡；「换卡 (/t/)」支持多余重复卡 + 未上阵展柜的闲置真卡（保底留 10 张出战卡）
  const showcasedSet = getShowcasedIidSet(p);
  const canTradeSpares = formKind === "trade" && (p.owned_iids?.length || 0) > 10;
  const spareIids = canTradeSpares
    ? p.owned_iids.map(Number).filter((id) => !showcasedSet.has(id) && !dupCounts[id])
    : [];
  const candidateIids = formKind === "trade" ? [...uniqueDupIids, ...spareIids] : uniqueDupIids;
  const cardMap = await hydrateClientCards(candidateIids);
  const selectableCards = candidateIids.map((id) => cardMap.get(id)).filter(Boolean);

  if (selectedDupIid && !candidateIids.includes(Number(selectedDupIid))) selectedDupIid = null;
  const inviteUrl = `${location.origin}/?ref=${encodeURIComponent(p.ref_code)}`;
  const oopbuyOn = p.oopbuy_integration_enabled !== false;

  root.innerHTML = `
    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div>
          <h3 style="margin:0;color:var(--gold);font-family:var(--font-serif);font-size:22px">${zh ? "馆际溯源交换站 · Provenance Trade" : "Inter-Museum Provenance Trade"}</h3>
          <div style="font-size:12px;color:var(--muted)">
            ${zh ? "无需加好友！用多余副本或闲置藏品发起同稀有度 1 换 1 交换或赠礼，成交后文物将永久保留赠送人的馆际溯源签。" : "Zero friend-list friction! Create fair 1-for-1 same-tier swaps or gift crates — every swapped piece keeps a permanent Provenance Tag."}
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${oopbuyOn ? `<span class="badge">${zh ? `有效拉新 ${p.ref_count} 人` : `${p.ref_count} Friends Invited`}</span>` : ""}
          <span class="badge">${zh ? `今日换卡 ${p.entitlements.trades_used_today}/${p.entitlements.trades_limit_daily}` : `Trades Today ${p.entitlements.trades_used_today}/${p.entitlements.trades_limit_daily}`}</span>
          <span class="badge" style="color:var(--gold)">${zh ? `借调令 ×${p.entitlements.loan_permits}` : `Loan Permits ×${p.entitlements.loan_permits}`}</span>
        </div>
      </div>

      ${oopbuyOn ? `
      <div style="background:var(--card);border:1px solid var(--border);border-radius:10px;padding:12px;margin:12px 0;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <div style="font-size:12px">
          <strong style="color:var(--green)">${zh ? "专属拉新邀请链（好友须「新注册 Oopbuy 账号 + 完赛 1 局」，你立刻获 +1 免费木箱 + 1 张借调令）" : "Your Referral Link (Friend registers Oopbuy + finishes 1 duel: +1 Free Crate + 1 Loan Permit)"}</strong>
          <div style="color:var(--muted);margin-top:4px;word-break:break-all">${esc(inviteUrl)}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn sm" id="btnCopyInvite">${zh ? "复制邀请链" : "Copy Link"}</button>
          <button class="btn sec sm" id="btnViewFunnel">${zh ? "查看拉新漏斗" : "Funnel"}</button>
        </div>
      </div>` : ""}

      <div style="display:flex;gap:8px;margin:14px 0 10px;flex-wrap:wrap">
        <button class="chip-btn ${formKind === "trade" ? "active" : ""}" id="tabTrade">${zh ? "生成馆际换卡函 (/t/)" : "Create Swap Link (/t/)"}</button>
        <button class="chip-btn ${formKind === "gift" ? "active" : ""}" id="tabGift">${zh ? "塞进馆际赠礼箱 (/g/)" : "Create Gift Crate (/g/)"}</button>
      </div>

      ${selectableCards.length ? `
        <p style="font-size:12px;color:var(--muted);margin:6px 0">${
          formKind === "trade"
            ? (zh
              ? `第 1 步：选 1 张用于同档 1 换 1 的藏品（共 ${selectableCards.length} 张可选，含重复副本与未上阵闲置卡）：`
              : `Step 1: Pick 1 artifact for 1-for-1 Swap (${selectableCards.length} eligible duplicates & un-showcased spare cards):`)
            : (zh
              ? `第 1 步：从你的多余副本槽（共 ${p.dup_tray.length} 张）选 1 张塞入礼盒：`
              : `Step 1: Pick 1 card from your Duplicate Tray (${p.dup_tray.length} duplicates) to gift:`)
        }</p>
        <div class="grid5" style="margin-bottom:12px">
          ${selectableCards.map((c) => {
            const dCnt = dupCounts[c.iid] || 0;
            const tagText = dCnt > 0 ? `×${dCnt}` : (zh ? "闲置可换" : "Spare");
            return `
            <div class="card clickable ${selectedDupIid === c.iid ? "selected" : ""}" data-dup="${c.iid}" style="padding:8px">
              <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                <span class="badge tier-${c.tier}">${c.tier}</span>
                <span class="badge">${tagText}</span>
              </div>
              <img src="${esc(c.img_url)}" style="height:105px" />
              <div class="title" style="font-size:12px;min-height:30px">${esc(c.short_title)}</div>
            </div>`;
          }).join("")}
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;background:var(--card);border:1px solid var(--border);padding:12px;border-radius:10px">
          ${formKind === "trade" ? `
            <div>
              <label style="font-size:12px;color:var(--muted)">${zh ? "心愿标签（告诉群友你想换啥）" : "Wishlist tag"}</label>
              <select class="input" id="selWant" style="margin-top:4px">
                <option value="any" ${wantTag === "any" ? "selected" : ""}>${zh ? "任意同档新藏品" : "Any same-tier artifact"}</option>
                <option value="palm" ${wantTag === "palm" ? "selected" : ""}>${zh ? "求掌心小件 (<15 cm)" : "Want Palm-size (<15 cm)"}</option>
                <option value="giant" ${wantTag === "giant" ? "selected" : ""}>${zh ? "求巨物 (≥60 cm)" : "Want Giant (≥60 cm)"}</option>
                <option value="bce" ${wantTag === "bce" ? "selected" : ""}>${zh ? "求公元前上古文物" : "Want BCE Ancient"}</option>
              </select>
              <label style="display:flex;align-items:center;gap:6px;margin-top:8px;font-size:12px;cursor:pointer;color:var(--gold)">
                <input type="checkbox" id="chkBlind" ${isBlind ? "checked" : ""} />
                ${zh ? "🎲 开启【盲盒互换】（双方不透底，成交瞬间一起开盲盒！）" : "🎲 Enable Mystery Blind Swap (hidden until both swap!)"}
              </label>
            </div>` : ""}
          <div>
            <label style="font-size:12px;color:var(--muted)">${formKind === "gift" ? (zh ? "写一句吐槽便签送给朋友（拉新神器！）" : "Write a funny roast note for your friend:") : (zh ? "附言（可选）" : "Note (optional)")}</label>
            <input class="input" id="inpNote" style="margin-top:4px" maxlength="120" value="${esc(noteText)}" placeholder="${zh ? "例：看到这只丑陶罐第一秒就想起你" : "e.g. Saw this ugly 16th-century pot and thought of you"}" />
            <button class="btn" id="btnGenSocial" style="margin-top:10px" ${selectedDupIid ? "" : "disabled"}>
              ${formKind === "gift" ? (zh ? "🎁 生成吐槽赠礼短链 (/g/)" : "🎁 Generate Gift Link (/g/)") : (zh ? "🤝 生成馆际换卡短链 (/t/)" : "🤝 Generate Swap Link (/t/)")}
            </button>
          </div>
        </div>
      ` : `<div class="unlock-banner">${
        formKind === "trade"
          ? (zh
            ? "📦 你当前还没有可换的闲置卡（需总藏品 > 10 张且未放入当前展柜，或拥有重复卡）——先去撬几个免费木箱吧！"
            : "📦 No eligible spare or duplicate cards yet (own >10 cards with un-showcased spares, or pull duplicates) — open free crates first!")
          : (zh
            ? "📦 赠礼箱仅消耗多余重复卡（你目前的副本槽还是空的；若想用未上阵的闲置卡交换，请切换到上方「🤝 生成馆际换卡函 (/t/)」！）"
            : "📦 Gift Crates require duplicates from your Duplicate Tray (switch to 'Create Swap Link (/t/)' above to trade un-showcased spare cards!)")
      }</div>`}
    </div>

    ${p.my_links && p.my_links.length ? `
      <div class="panel">
        <h4 style="margin:0 0 10px">${zh ? "📮 我发出的换卡函 & 吐槽礼盒" : "📮 My Active Swaps & Gifts"}</h4>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${p.my_links.map((l) => {
            const url = `${location.origin}/${l.kind === "gift" ? "g" : "t"}/${l.code}?ref=${p.ref_code}`;
            return `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;background:#101522;padding:10px;border-radius:8px;font-size:12px">
                <div>
                  <span class="badge">${l.kind === "gift" ? "🎁 GIFT" : (l.is_blind ? "🎲 BLIND SWAP" : "🤝 SWAP")}</span>
                  <span class="badge tier-${l.offer_tier}">${l.offer_tier}</span>
                  <strong>/${l.kind === "gift" ? "g" : "t"}/${esc(l.code)}</strong>
                  <span style="color:var(--muted);margin-left:6px">${l.status === "open" ? (zh ? "等待好友领取" : "Open") : l.status === "claimed" ? (zh ? `✅ 已被 ${esc(l.claimed_tag)} 成交` : `✅ Claimed by ${esc(l.claimed_tag)}`) : (zh ? "已撤回" : "Cancelled")}</span>
                </div>
                <div style="display:flex;gap:6px">
                  ${l.status === "open" ? `<button class="btn sec sm" data-cp="${esc(url)}">${zh ? "复制链接" : "Copy"}</button><button class="btn danger sm" data-cancel="${esc(l.code)}">${zh ? "撤回" : "Cancel"}</button>` : ""}
                </div>
              </div>`;
          }).join("")}
        </div>
      </div>` : ""}
  `;

  const btnCopyInv = root.querySelector("#btnCopyInvite");
  if (btnCopyInv) {
    btnCopyInv.onclick = async () => {
      try { await navigator.clipboard.writeText(inviteUrl); } catch {}
      ctx.toast(zh ? "专属邀请链接已复制！" : "Invite link copied!");
    };
  }
  const btnFunnel = root.querySelector("#btnViewFunnel");
  if (btnFunnel) btnFunnel.onclick = () => ctx.navigate("missions");
  root.querySelector("#tabTrade").onclick = () => { formKind = "trade"; renderSocialView(root, ctx); };
  root.querySelector("#tabGift").onclick = () => { formKind = "gift"; renderSocialView(root, ctx); };
  root.querySelectorAll("[data-dup]").forEach((el) => el.onclick = () => { selectedDupIid = Number(el.dataset.dup); renderSocialView(root, ctx); });
  const selWant = root.querySelector("#selWant");
  if (selWant) selWant.onchange = (e) => { wantTag = e.target.value; };
  const chkBlind = root.querySelector("#chkBlind");
  if (chkBlind) chkBlind.onchange = (e) => { isBlind = e.target.checked; };
  const inpNote = root.querySelector("#inpNote");
  if (inpNote) inpNote.oninput = (e) => { noteText = e.target.value; };

  const genBtn = root.querySelector("#btnGenSocial");
  if (genBtn) {
    genBtn.onclick = async () => {
      genBtn.disabled = true;
      const res = await apiPost("/api/v1/social-create", {
        kind: formKind,
        offer_iid: selectedDupIid,
        want_tag: wantTag,
        is_blind: isBlind,
        note: noteText,
      });
      if (!res.ok) {
        genBtn.disabled = false;
        return ctx.toast(res.data.error || "Create failed");
      }
      ctx.setProfile(res.data.profile);
      ctx.track?.("trade_create", formKind, { tier: res.data.link?.offer_tier || "" });
      selectedDupIid = null;
      noteText = "";
      try { await navigator.clipboard.writeText(res.data.url); } catch {}
      ctx.toast(zh ? `🎉 短链已生成并复制：${res.data.url}` : `🎉 Link created & copied: ${res.data.url}`);
      ctx.render();
    };
  }

  root.querySelectorAll("[data-cp]").forEach((b) => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.cp); } catch {}
    ctx.toast(zh ? "已复制短链！" : "Copied!");
  });
  root.querySelectorAll("[data-cancel]").forEach((b) => b.onclick = async () => {
    const res = await apiPost("/api/v1/social-claim", { code: b.dataset.cancel, action: "cancel" });
    if (res.ok) {
      ctx.setProfile(res.data.profile);
      ctx.toast(zh ? "已撤回并退回副本槽" : "Cancelled & returned to Duplicate Tray");
      ctx.render();
    }
  });
}
