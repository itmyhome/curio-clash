// 预埋 V1.1 确定性商店（Mock Checkout，后续一键切换 Lemon Squeezy）+ 12 位 Crockford Base32 恢复码与 GDPR 注销
import { apiPost, hydrateClientCards, slabClass, slabHeaderHtml } from "./api.js";
import { esc, sizeBadge, yearLabel } from "./i18n.js";
import { bindDustExchangeEvents, renderDustExchangeHtml } from "./dust_modal.js";

let slabCardIid = null;
let slabFoil = "kintsugi";
let slabLabel = "CERTIFIED MENACE";
let ageChecked = true;

async function openWeeklyPickModal(ctx) {
  const zh = ctx.lang === "zh";
  const res = await apiPost("/api/v1/pass-weekly-pick", { mode: "preview" });
  if (!res.ok) return ctx.toast(res.data.error || "Not available");

  ctx.openModal(`
    <h3 style="margin-top:0;color:var(--gold)">👑 ${zh ? "夜班月卡 · 每周档案馆 3 选 1 明牌领卡" : "👑 Night-Shift Pass · Weekly 3-Pick-1 Archive"}</h3>
    <p style="font-size:12px;color:var(--muted)">${zh ? "100% 明牌定向自选（公开透明无随机）：从本周为你精选的 SR / SSR / UR 中直接挑走 1 张收入图鉴！" : "100% deterministic selection (fully transparent): pick 1 of this week's curated SR / SSR / UR artifacts!"}</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin-top:12px">
      ${res.data.candidates.map((c) => `
        <div class="card clickable" style="padding:8px" data-wp="${c.iid}">
          <span class="badge tier-${c.tier}">${c.iconic ? "⭐" : ""}${c.tier}</span>
          <img src="${esc(c.img_url)}" style="height:115px;margin-top:4px" />
          <div class="title" style="font-size:12px;min-height:30px">${esc(c.short_title)}</div>
          <div style="font-size:11px;color:var(--muted)">${sizeBadge(c.max_dim_cm, ctx.lang)} · ${esc(yearLabel(c.year_display, ctx.lang))}</div>
          <button class="btn sm" style="width:100%;margin-top:8px">${zh ? "✨ 领走这张" : "✨ Claim This"}</button>
        </div>`).join("")}
    </div>
  `, (m) => {
    m.querySelectorAll("[data-wp]").forEach((el) => {
      el.onclick = async () => {
        const r2 = await apiPost("/api/v1/pass-weekly-pick", { mode: "claim", iid: Number(el.dataset.wp) });
        if (!r2.ok) return ctx.toast(r2.data.error || "Claim failed");
        ctx.setProfile(r2.data.profile);
        ctx.closeModal();
        ctx.toast(zh ? `👑 已明牌收入《${r2.data.claimed.short_title}》！` : `👑 Claimed "${r2.data.claimed.short_title}"!`);
        ctx.render();
      };
    });
  });
}

export async function renderShopView(root, ctx) {
  const p = ctx.profile;
  const zh = ctx.lang === "zh";
  const ent = p.entitlements;
  const ownedMap = await hydrateClientCards(p.owned_iids.slice(0, 40));
  if (ctx.tab !== "shop" || (ctx.lang === "zh") !== zh) return;
  const slabChoices = p.owned_iids.slice(0, 40).map((id) => ownedMap.get(id)).filter(Boolean);
  if (!slabCardIid && slabChoices.length) slabCardIid = slabChoices[0].iid;
  const previewCard = slabChoices.find((c) => c.iid === slabCardIid);

  const paidEnabled = p.paid_shop_enabled !== false;

  root.innerHTML = `
    <div class="panel" style="border-color:rgba(245,197,66,.45)">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
        <div>
          <h3 style="margin:0;color:var(--gold)">✨ ${zh ? "修复金粉兑换柜台（100% 免费货币兑换）" : "✨ Curator Dust Exchange (100% Free Currency)"}</h3>
          <div style="font-size:12px;color:var(--muted)">
            ${zh ? "打盲斗、重复卡分解、Oopbuy 任务均可得金粉——可随时兑换木箱、高闪红木箱、4/5 借调令或 Oopbuy 国际运费抵扣券！" : "Earn Dust from duels, duplicates & Oopbuy missions — redeem for crates, Loan Permits, or Oopbuy shipping coupons!"}
          </div>
        </div>
        <span class="pill gold" style="font-weight:900">✨ ${p.dust} ${zh ? "金粉" : "Dust"}</span>
      </div>
      <div id="shopDustGrid">${renderDustExchangeHtml(p, zh)}</div>
    </div>

    ${paidEnabled ? `<div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
        <div>
          <h3 style="margin:0;color:var(--gold)">${zh ? "🕯️ 夜班馆长商店（V1.1 确定性商业化预埋 · Mock 试运行）" : "🕯️ Night-Shift Vault Shop (V1.1 Mock Preview)"}</h3>
          <div style="font-size:12px;color:var(--muted)">
            ${zh ? "全站 0 付费随机箱 · 0 数值售卖 · 当前为本地模拟结账（不扣真实费用），正式版将一键切换 Lemon Squeezy。" : "Zero paid loot boxes · Zero P2W stat boosts · Local Mock Checkout (no real charge; ready for Lemon Squeezy)."}
          </div>
        </div>
        <label style="font-size:12px;color:#fae08c;display:flex;align-items:center;gap:6px;cursor:pointer">
          <input type="checkbox" id="chkAge" ${ageChecked ? "checked" : ""} />
          ${zh ? "我已年满 13 岁（欧盟 16 岁）或已获监护人同意" : "I confirm I am 13+ (or have guardian consent)"}
        </label>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;align-items:stretch">
        <!-- ① 夜班馆长月卡 -->
        <div class="card shop-card" style="border-color:var(--gold)">
          <div>
            <div class="shop-card-head">
              <strong style="color:var(--gold);font-size:15px">👑 ${zh ? "夜班馆长通行证" : "Night-Shift Pass"}</strong>
              <span class="badge tier-UR nowrap-badge">\$3.99 / mo</span>
            </div>
            <ul style="font-size:12px;color:var(--muted);padding-left:18px;margin:10px 0 0;line-height:1.65">
              <li>${zh ? "每日固定领取 +150 修复金粉（确定性·非随机箱）" : "+150 Curator Dust daily (100% deterministic)"}</li>
              <li>${zh ? "每周 1 次「档案馆 3 选 1 明牌领卡」" : "Weekly 3-Pick-1 Archive Card Selection"}</li>
              <li>${zh ? "免费木箱离线囤积上限 6 → 18 箱（3天周末连撬）" : "Free crate bank expanded 6 → 18 (3-day stash)"}</li>
              <li>${zh ? "每日换卡上限 2 → 5 次 + 每周 2 次连胜护盾 + 毒舌红章" : "5 daily trades + 2 weekly Streak Shields + Roast Stamps"}</li>
            </ul>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn sm" data-buy="night_pass_monthly">${ent.pass_active ? (zh ? "🔄 续期 30 天 (Mock)" : "🔄 Extend 30d (Mock)") : (zh ? "⚡ 立即开通 (Mock)" : "⚡ Activate (Mock)")}</button>
            ${ent.weekly_pick_ready ? `<button class="btn blue sm" id="btnWeeklyPick">${zh ? "🎁 领取本周 3 选 1 明牌卡！" : "🎁 Claim Weekly 3-Pick-1!"}</button>` : ""}
          </div>
        </div>

        <!-- ② 毒舌红章 & 原创事故小票皮肤包 -->
        <div class="card shop-card">
          <div>
            <div class="shop-card-head">
              <strong style="font-size:15px">🏷️ ${zh ? "群聊毒舌红章 & 小票包" : "Roast Stamp & Receipt Pack"}</strong>
              <span class="badge nowrap-badge">\$1.99</span>
            </div>
            <p style="font-size:12px;color:var(--muted);margin:10px 0 0;line-height:1.65">
              ${zh ? "永久解锁 SKILL ISSUE / 滚去纪念品店 / 精神破防 红章 + 3 套原创事故小票皮肤（拍卖行流拍单、证物扣押单、平板拼装失败单），战报 0.1 秒去水印导出！" : "Permanently unlock SKILL ISSUE, GIFT SHOP JUNK, EMOTIONAL DAMAGE stamps + 3 original receipt themes!"}
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn ${ent.stamps_unlocked && ent.receipt_skins.length > 1 ? "sec" : ""} sm" data-buy="roast_stamp_pack">
              ${ent.stamps_unlocked && ent.receipt_skins.length > 1 ? (zh ? "✅ 已永久拥有" : "✅ Owned") : (zh ? "⚡ 秒解锁全部红章与小票 (Mock)" : "⚡ Instant Unlock (Mock)")}
            </button>
          </div>
        </div>

        <!-- ③ 多展柜槽位 & 连胜护盾 -->
        <div class="card shop-card">
          <div>
            <div class="shop-card-head">
              <strong style="font-size:15px">🏛️ ${zh ? "5 套展柜槽位 + 主题展厅" : "5 Deck Slots + Gallery Themes"}</strong>
              <span class="badge nowrap-badge">\$1.99</span>
            </div>
            <p style="font-size:12px;color:var(--muted);margin:10px 0 0;line-height:1.65">
              ${zh ? `解锁全部 5 套 10 卡出战展柜（当前 ${ent.deck_slots}/5）一键切换不同流派，外加 3 套展厅主题！` : `Unlock all 5 Showcase deck slots (currently ${ent.deck_slots}/5) + 3 Gallery themes!`}
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn ${ent.deck_slots >= 5 ? "sec" : ""} sm" data-buy="deck_slots_bundle">
              ${ent.deck_slots >= 5 ? (zh ? "✅ 已满 5 槽" : "✅ All 5 Unlocked") : (zh ? "⚡ 秒开 5 槽 (Mock)" : "⚡ Unlock 5 Slots (Mock)")}
            </button>
            <button class="btn sec sm" data-buy="streak_shield_3pk">${zh ? `🛡️ +3 连胜护盾 \$0.99 (现有 ${ent.streak_shields})` : `🛡️ +3 Shields \$0.99 (Have ${ent.streak_shields})`}</button>
          </div>
        </div>
      </div>

      <!-- ④ CURATOR GRADE 10 评级硬壳 & 金缮高定闪膜工坊 -->
      <div style="margin-top:14px;background:#101522;border:1px solid rgba(245,197,66,.45);border-radius:12px;padding:14px">
        <div class="shop-card-head" style="flex-wrap:wrap">
          <strong style="color:var(--gold);font-size:15px">🛡️ ${zh ? "CURATOR GRADE 10 评级装壳工坊（带全服唯一永久编号 + Shatter Ledger 击杀账本）" : "🛡️ CURATOR GRADE 10 Slabbing Workshop (Global Serial + Shatter Ledger)"}</strong>
          <span class="badge tier-UR nowrap-badge">${ent.first_slab_used ? "\$1.99" : (zh ? "首单特惠 \$0.99" : "First Slab \$0.99")}</span>
        </div>
        ${slabChoices.length ? `
          <div class="slab-workshop-grid" style="margin-top:12px">
            ${previewCard ? `
              <div class="card holo-card ${slabClass({ foil: slabFoil })}" style="padding:8px;max-width:220px;width:100%;margin:0 auto">
                ${slabHeaderHtml({
                  label: slabLabel,
                  serial: p.slabs[String(previewCard.iid)]?.serial || "#?????",
                  kills: p.slabs[String(previewCard.iid)]?.kills || 0,
                })}
                <img src="${esc(previewCard.img_url)}" style="height:125px" />
                <div class="title" style="font-size:12px;min-height:28px">${esc(previewCard.short_title)}</div>
              </div>` : ""}
            <div style="display:flex;flex-direction:column;gap:10px">
              <div>
                <label style="font-size:12px;color:var(--muted)">${zh ? "选择本命藏品（支持任意 N–UR 卡！）" : "Pick your favorite artifact (any N–UR card!)"}</label>
                <select class="input" id="selSlabCard" style="margin-top:4px;height:38px">
                  ${slabChoices.map((c) => `<option value="${c.iid}" ${c.iid === slabCardIid ? "selected" : ""}>[${c.tier}] ${esc(c.short_title)} ${p.slabs[String(c.iid)] ? `(${p.slabs[String(c.iid)].serial})` : ""}</option>`).join("")}
                </select>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                ${[["kintsugi", zh ? "✨ 金缮裂纹金箔" : "✨ Kintsugi Gold"], ["obsidian", zh ? "💎 黑曜石碎钻闪" : "💎 Obsidian Prism"], ["laser", zh ? "🚨 防盗红外激光网" : "🚨 Security Laser"]].map(([k, lbl]) => `
                  <button class="chip-btn ${slabFoil === k ? "active" : ""}" data-foil="${k}">${lbl}</button>`).join("")}
              </div>
              <div style="display:flex;gap:8px;align-items:stretch;flex-wrap:wrap">
                <input class="input" id="inpSlabLabel" style="max-width:240px;height:38px" maxlength="24" value="${esc(slabLabel)}" placeholder="CERTIFIED MENACE" />
                <button class="btn" id="btnBuySlab" style="height:38px;padding:0 16px">${zh ? "🛡️ 立即装壳抢全服编号 (Mock)" : "🛡️ Encase & Claim Serial (Mock)"}</button>
              </div>
            </div>
          </div>
        ` : `<p style="font-size:12px;color:var(--muted)">${zh ? "先去撬开木箱拥有藏品后再来装壳！" : "Open crates first to encase an artifact!"}</p>`}
      </div>
    </div>` : ""}

    <!-- ⑤ 存档安全：12 位 Crockford Base32 恢复码 + GDPR 一键注销 -->
    <div class="panel">
      <h4 style="margin:0 0 8px">${zh ? "🔐 免登录存档安全（12 位 Crockford Base32 恢复码 · 防 Safari 7 天清理）" : "🔐 Vault Recovery & Privacy (12-Char Crockford Base32)"}</h4>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
        <div style="font-size:12px;color:var(--muted)">
          ${zh ? `当前馆长编号：<strong>${esc(p.short_tag)}</strong>` : `Curator Tag: <strong>${esc(p.short_tag)}</strong>`}
          ${ctx.localRecoveryCode ? ` · ${zh ? "本机备份恢复码：" : "Local Backup Code:"} <code style="color:var(--gold);font-weight:800">${esc(ctx.localRecoveryCode)}</code>` : ""}
        </div>
        ${ctx.localRecoveryCode ? `<button class="btn sec sm" id="btnCpRec">${zh ? "📋 复制恢复码" : "📋 Copy Recovery Code"}</button>` : ""}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <input class="input" id="inpRecover" aria-label="${zh ? "备用恢复码" : "Backup recovery code"}" style="max-width:260px" placeholder="XXXX-XXXX-XXXX" />
        <button class="btn blue sm" id="btnDoRecover">${zh ? "🔄 恢复旧存档" : "🔄 Recover Vault"}</button>
        <button class="btn danger sm" id="btnDeleteAcc" style="margin-left:auto">${zh ? "🗑️ 注销当前游戏存档" : "🗑️ Delete My Vault"}</button>
      </div>
      <div style="font-size:11px;color:var(--muted);margin-top:8px;line-height:1.6">
        ${zh
          ? "说明：注销会永久删除本游戏主档、展柜、图鉴进度并取消未成交的换卡/赠礼链接，同时清除本机恢复码；涉及防刷或真券财务对账的匿名流水按合规要求留存。如需恢复或核对问题，请保存馆长编号并联系官方客服。"
          : "Note: Deleting your vault permanently removes your profile, showcase, and collection progress and cancels open trade/gift links. Anonymized anti-fraud or redemption audit logs may be retained for compliance. Keep your Curator Tag when contacting support."}
      </div>
    </div>`;

  if (ctx.focusRecovery) {
    ctx.focusRecovery = false;
    root.querySelector("#inpRecover")?.focus();
  }

  const chkAge = root.querySelector("#chkAge");
  if (chkAge) chkAge.onchange = (e) => { ageChecked = e.target.checked; };
  const wpBtn = root.querySelector("#btnWeeklyPick");
  if (wpBtn) wpBtn.onclick = () => openWeeklyPickModal(ctx);

  const dustGrid = root.querySelector("#shopDustGrid");
  if (dustGrid) {
    bindDustExchangeEvents(dustGrid, ctx, () => renderShopView(root, ctx));
  }

  root.querySelectorAll("[data-buy]").forEach((btn) => {
    btn.onclick = async () => {
      const res = await apiPost("/api/v1/shop-mock", { sku: btn.dataset.buy, age_confirmed: ageChecked });
      if (!res.ok) return ctx.toast(res.data.error || "Checkout failed");
      ctx.setProfile(res.data.profile);
      ctx.toast(`🎉 ${res.data.message}`);
      ctx.render();
    };
  });

  const selCard = root.querySelector("#selSlabCard");
  if (selCard) selCard.onchange = (e) => { slabCardIid = Number(e.target.value); renderShopView(root, ctx); };
  root.querySelectorAll("[data-foil]").forEach((b) => b.onclick = () => { slabFoil = b.dataset.foil; renderShopView(root, ctx); });
  const inpLbl = root.querySelector("#inpSlabLabel");
  if (inpLbl) inpLbl.oninput = (e) => { slabLabel = e.target.value; };
  const buySlab = root.querySelector("#btnBuySlab");
  if (buySlab) buySlab.onclick = async () => {
    const res = await apiPost("/api/v1/shop-mock", {
      sku: "curator_slab",
      iid: slabCardIid,
      foil: slabFoil,
      label: slabLabel,
      age_confirmed: ageChecked,
    });
    if (!res.ok) return ctx.toast(res.data.error || "Slab failed");
    ctx.setProfile(res.data.profile);
    ctx.toast(`🛡️ ${res.data.message}`);
    ctx.render();
  };

  const cpRec = root.querySelector("#btnCpRec");
  if (cpRec) cpRec.onclick = async () => {
    try { await navigator.clipboard.writeText(ctx.localRecoveryCode); } catch {}
    ctx.toast(zh ? "🔐 12 位恢复码已复制，请妥善保存！" : "🔐 Recovery code copied!");
  };

  root.querySelector("#btnDoRecover").onclick = async () => {
    const code = root.querySelector("#inpRecover").value.trim();
    const res = await apiPost("/api/v1/recover", { recovery_code: code });
    if (!res.ok) return ctx.toast(res.data.error || "Recovery failed");
    ctx.setProfile(res.data);
    ctx.localRecoveryCode = code.toUpperCase();
    localStorage.setItem("cc_recovery", ctx.localRecoveryCode);
    ctx.toast(zh ? "🎉 存档已跨设备找回！" : "🎉 Vault recovered!");
    ctx.render();
  };

  root.querySelector("#btnDeleteAcc").onclick = async () => {
    const okConfirm = confirm(
      zh
        ? "确定注销当前游戏主档并取消未成交的换卡/赠礼链接？删除后图鉴、展柜与恢复码将无法找回（匿名审计/财务对账流水按合规保留）。"
        : "Permanently delete your vault profile and cancel open trade/gift links? Your collection and recovery code cannot be restored (anonymized audit logs may be retained)."
    );
    if (!okConfirm) return;
    const delBtn = root.querySelector("#btnDeleteAcc");
    if (delBtn) delBtn.disabled = true;
    const res = await apiPost("/api/v1/account-delete", {});
    if (!res.ok || !res.data?.ok) {
      if (delBtn) delBtn.disabled = false;
      return ctx.toast(
        res.data?.error || (zh ? "注销失败，当前存档与本机恢复码未被清除，请稍后重试。" : "Delete failed — your vault and recovery code were NOT cleared.")
      );
    }
    localStorage.removeItem("cc_recovery");
    ctx.localRecoveryCode = "";
    ctx.toast(
      res.data.deleted
        ? (zh ? "已注销游戏主档并取消未成交挂单，正在重建空白访客档案…" : "Vault profile deleted and open links cancelled — refreshing…")
        : (zh ? "当前会话已清除，正在刷新…" : "Session cleared — refreshing…")
    );
    setTimeout(() => location.reload(), 900);
  };
}
