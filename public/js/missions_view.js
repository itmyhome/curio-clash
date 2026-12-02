// 🎯 Oopbuy 联动任务中心（浏览商城 15 秒 / 每日首单 Webhook / 每日盲斗 3 局 / 双条件拉新漏斗）
import { apiGet, apiPost } from "./api.js";
import { esc } from "./i18n.js";
import { openOopbuyAccountModal, openOopbuyAuthModal } from "./oopbuy_modal.js";

let activeBrowse = null; // { token, startedAt, requiredSec, timerId }

function stopBrowseTimer() {
  if (activeBrowse?.timerId) {
    clearInterval(activeBrowse.timerId);
    activeBrowse.timerId = null;
  }
}

export async function renderMissionsView(root, ctx) {
  const zh = ctx.lang === "zh";
  root.innerHTML = `<div class="panel">${zh ? "正在加载 Oopbuy 联动任务中心…" : "Loading Oopbuy Mission Center…"}</div>`;

  const res = await apiGet("/api/v1/missions");
  if (ctx.tab !== "missions" || (ctx.lang === "zh") !== zh) return;
  if (!res.ok) {
    root.innerHTML = `<div class="panel">${esc(res.data.error || "Failed to load missions")}</div>`;
    return;
  }

  const { missions, referral_funnel: funnel, oopbuy_mall_url: mallUrl, webhook_mock_enabled: mockWebhook, oopbuy_integration_enabled: oopbuyLiveFlag } = res.data;
  if (res.data.profile) ctx.setProfile(res.data.profile);
  const p = ctx.profile;
  const ob = p.oopbuy || {};
  const ck = p.checkin || null;
  const oopbuyLive = oopbuyLiveFlag !== false && p.oopbuy_integration_enabled !== false;

  const renderCheckinPanel = () => {
    if (!ck || !Array.isArray(ck.days)) return "";
    return `
      <div class="panel" style="border-color:${ck.can_claim ? "rgba(245,197,66,.65)" : "var(--border)"}">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
          <div>
            <h3 style="margin:0 0 3px;color:var(--gold)">📅 ${zh ? "7 日策展人签到" : "7-Day Curator Check-In"}</h3>
            <div style="font-size:12px;color:var(--muted)">
              ${zh
                ? `本轮已签 <strong>${ck.cycle_day}/7</strong> 天 · 累计签到 <strong>${ck.total_days}</strong> 天 · 断签不清零，第 3 天送红木箱、第 7 天领双红木大奖！`
                : `Cycle <strong>${ck.cycle_day}/7</strong> · Total <strong>${ck.total_days}</strong> days · Never resets on missed days — Day 3 Mahogany & Day 7 Grand Prize!`}
            </div>
          </div>
          <div>
            ${ck.can_claim
              ? `<button class="btn" id="btnClaimCheckin">🎁 ${zh ? `领取第 ${ck.next_day} 天奖励 (${esc(ck.next_reward_zh)})` : `Claim Day ${ck.next_day} (${esc(ck.next_reward_en)})`}</button>`
              : `<span class="badge" style="color:var(--green);border-color:rgba(52,211,153,.4);padding:7px 12px;font-size:12px">✅ ${zh ? "今日已签到 · 明天再来领下一档" : "Claimed Today · Come back tomorrow!"}</span>`}
          </div>
        </div>
        <div class="checkin-grid">
          ${ck.days.map((d) => `
            <div class="checkin-day ${d.state} ${d.highlight ? "is-grand" : ""}" ${d.state === "claimable" ? 'data-ck-claim="1" role="button" tabindex="0"' : ""}>
              <div class="ck-top">
                <span class="ck-day-lbl">${zh ? `第 ${d.day} 天` : `Day ${d.day}`}</span>
                ${d.state === "claimed" ? `<span style="color:var(--green);font-weight:900">✓</span>` : d.state === "claimable" ? `<span class="ck-now-pill">${zh ? "可领" : "NOW"}</span>` : ""}
              </div>
              <div class="ck-icon">${d.icon}</div>
              <div class="ck-reward">${esc(zh ? d.label_zh : d.label_en)}</div>
            </div>`).join("")}
        </div>
      </div>`;
  };

  const renderMissionCard = (m) => {
    const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
    const title = zh ? m.title_zh : m.title_en;
    const desc = zh ? m.desc_zh : m.desc_en;
    const rewardTxt = zh ? m.reward_zh : m.reward_en;
    const periodLabel = m.period === "ONCE" ? (zh ? "一次性" : "One-Time") : (zh ? "每日重置" : "Daily");

    let actionHtml = "";
    if (m.status === "CLAIMED") {
      actionHtml = `<span class="badge" style="color:var(--green);border-color:rgba(52,211,153,.4);padding:6px 10px">✅ ${zh ? "已领取" : "Claimed"}</span>`;
    } else if (m.status === "CLAIMABLE") {
      actionHtml = `<button class="btn sm" data-claim-m="${m.id}">✨ ${zh ? "立即领取奖励" : "Claim Reward"}</button>`;
    } else if (m.action_type === "bind") {
      actionHtml = `<button class="btn sm" data-act-m="bind">🔗 ${zh ? m.cta_zh : m.cta_en}</button>`;
    } else if (m.action_type === "browse") {
      if (activeBrowse) {
        const left = Math.max(0, activeBrowse.requiredSec - Math.floor((Date.now() - activeBrowse.startedAt) / 1000));
        actionHtml = `
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <span class="badge" id="browseCountdown" style="color:var(--gold)">⏱️ ${zh ? `浏览计时 ${left}s…` : `Browsing ${left}s…`}</span>
            ${mockWebhook ? `<button class="btn sec sm" data-act-m="browse_sim">⚡ ${zh ? "模拟逛完 15s" : "Sim 15s"}</button>` : ""}
          </div>`;
      } else {
        actionHtml = `<button class="btn sm" data-act-m="browse">🛍️ ${zh ? m.cta_zh : m.cta_en}</button>`;
      }
    } else if (m.action_type === "order") {
      actionHtml = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          ${ob.bound
            ? `<a class="btn sm" href="${esc(mallUrl)}" target="_blank" rel="noopener" style="text-decoration:none">📦 ${zh ? m.cta_zh : m.cta_en}</a>`
            : `<button class="btn sm" data-act-m="bind">🔗 ${zh ? "先关联 Oopbuy" : "Link Oopbuy First"}</button>`}
          ${mockWebhook && ob.bound
            ? `<button class="btn sec sm" data-act-m="order_sim">🧪 ${zh ? "模拟首单支付回调" : "Sim Order Webhook"}</button>`
            : ""}
        </div>`;
    } else if (m.action_type === "parcel") {
      actionHtml = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          ${ob.bound
            ? `<a class="btn sm" href="${esc(mallUrl)}" target="_blank" rel="noopener" style="text-decoration:none">✈️ ${zh ? m.cta_zh : m.cta_en}</a>`
            : `<button class="btn sm" data-act-m="bind">🔗 ${zh ? "先关联 Oopbuy" : "Link Oopbuy First"}</button>`}
          ${mockWebhook && ob.bound
            ? `<button class="btn sec sm" data-act-m="parcel_sim">🧪 ${zh ? "模拟包裹发货回调" : "Sim Parcel Webhook"}</button>`
            : ""}
        </div>`;
    } else if (m.action_type === "duel") {
      actionHtml = `<button class="btn sec sm" data-act-m="duel">⚔️ ${zh ? m.cta_zh : m.cta_en}</button>`;
    } else if (m.action_type === "invite") {
      actionHtml = `<button class="btn sec sm" data-act-m="invite">📋 ${zh ? m.cta_zh : m.cta_en}</button>`;
    }

    return `
      <div class="mission-card ${m.status === "CLAIMABLE" ? "claimable" : ""}">
        <div style="flex:1;min-width:220px">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px">
            <span style="font-size:18px">${m.icon}</span>
            <strong style="font-size:14px">${esc(title)}</strong>
            <span class="badge" style="font-size:10px">${periodLabel}</span>
            <span class="badge tier-UR" style="font-size:10px">${esc(rewardTxt)}</span>
          </div>
          <div style="font-size:12px;color:var(--muted);margin-bottom:8px">${esc(desc)}</div>
          <div style="display:flex;align-items:center;gap:8px">
            <div class="m-bar"><div class="m-fill" style="width:${pct}%"></div></div>
            <span style="font-size:11px;color:var(--muted);min-width:38px">${m.progress}/${m.target}</span>
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:flex-end">${actionHtml}</div>
      </div>`;
  };

  root.innerHTML = `
    ${renderCheckinPanel()}

    ${ob.bound ? `
      <div class="vault-next">
        <div>
          <h2>${zh ? "Oopbuy 账号" : "Oopbuy Account"}</h2>
          <p>${esc(ob.name)} · ${zh ? "云端存档已同步" : "Cloud sync active"}</p>
        </div>
        <div class="vault-next-actions">
          <button class="btn sec sm" type="button" id="btnMManageOb">${zh ? "管理账号" : "Manage account"}</button>
          <a class="vault-quiet-button" href="${esc(mallUrl)}" target="_blank" rel="noopener">${zh ? "进入商城" : "Open Mall"}</a>
        </div>
      </div>` : ""}

    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px">
        <h3 style="margin:0;color:var(--gold)">🎯 ${oopbuyLive ? (zh ? "Oopbuy 联动任务中心" : "Oopbuy Mission Center") : (zh ? "每日策展任务" : "Daily Curator Missions")}</h3>
        <span style="font-size:11px;color:var(--muted)">${zh ? "每日任务于 UTC+8 00:00 重置" : "Daily missions reset at 00:00 UTC+8"}</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px">
        ${missions.map(renderMissionCard).join("")}
      </div>
    </div>

    ${oopbuyLive ? `<div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
        <h3 style="margin:0;color:var(--gold)">🤝 ${zh ? "双条件拉新追踪漏斗（好友须：新注册 Oopbuy + 完赛 1 局）" : "Referral Funnel (Friend must Register Oopbuy + Play 1 Duel)"}</h3>
        <button class="btn sec sm" id="btnMCopyRef">📋 ${zh ? "复制我的拉新链接" : "Copy Invite Link"}</button>
      </div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:10px">
        ${zh
          ? `累计已达标好友：<strong>${p.ref_count}</strong> 位（满 2 位永久免费解锁第 2 展柜槽）· 今日已领拉新箱：<strong>${p.entitlements.ref_crates_today}/3</strong>`
          : `Qualified friends: <strong>${p.ref_count}</strong> (2 = Free Deck Slot #2) · Today's referral crates: <strong>${p.entitlements.ref_crates_today}/3</strong>`}
      </div>
      ${funnel && funnel.length ? `
        <div style="display:flex;flex-direction:column;gap:6px">
          ${funnel.map((f) => `
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:#0f1420;border:1px solid var(--border);border-radius:8px;padding:8px 12px;font-size:12px">
              <strong>${zh ? `好友 ${esc(f.invitee_tag)}` : `Friend ${esc(f.invitee_tag)}`}</strong>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <span class="badge" style="color:${f.duel_done ? "var(--green)" : "var(--muted)"}">${f.duel_done ? "✅" : "⏳"} ${zh ? "完赛 1 局" : "1 Duel"}</span>
                <span class="badge" style="color:${f.oopbuy_new_registered ? "var(--green)" : "var(--muted)"}">${f.oopbuy_new_registered ? "✅" : "⏳"} ${zh ? "新注册 Oopbuy" : "New Oopbuy"}</span>
                <span class="badge" style="color:${f.qualified ? "var(--gold)" : "var(--muted)"}">${f.qualified ? (zh ? "🎉 奖励已发" : "🎉 Rewarded") : (zh ? "待双达标" : "Pending")}</span>
              </div>
            </div>`).join("")}
        </div>
      ` : `<div style="font-size:12px;color:var(--muted);padding:10px;background:#0f1420;border-radius:8px">
        ${zh ? "还没有好友通过你的链接进场——把拉新链接或盲斗战报发进群里，好友新注册 Oopbuy 并打完 1 局，你立刻拿 +1 免费木箱 + 1 借调令！" : "No invited friends yet — share your invite link! When they register Oopbuy & play 1 duel, you get +1 Crate & +1 Loan Permit."}
      </div>`}
    </div>` : ""}`;

  // 绑定顶部账号按钮
  const btnManage = root.querySelector("#btnMManageOb");
  if (btnManage) btnManage.onclick = () => openOopbuyAccountModal(ctx);

  // 绑定 7 日签到领取按钮（按钮或当日卡片点击均可领取）
  const doClaimCheckin = async () => {
    const ckBtn = root.querySelector("#btnClaimCheckin");
    if (ckBtn) ckBtn.disabled = true;
    const r = await apiPost("/api/v1/checkin", {});
    if (!r.ok) {
      if (ckBtn) ckBtn.disabled = false;
      return ctx.toast(r.data.error || (zh ? "今日已签到" : "Already claimed today"));
    }
    if (r.data.profile) ctx.setProfile(r.data.profile);
    ctx.toast(zh
      ? `🎉 第 ${r.data.claimed_day} 天签到成功！奖励已到账：${r.data.label_zh}`
      : `🎉 Day ${r.data.claimed_day} Check-In claimed: ${r.data.label_en}`);
    if (ctx.tab === "missions") renderMissionsView(root, ctx);
  };
  const ckBtn = root.querySelector("#btnClaimCheckin");
  if (ckBtn) ckBtn.onclick = doClaimCheckin;
  const ckTile = root.querySelector('[data-ck-claim="1"]');
  if (ckTile) ckTile.onclick = doClaimCheckin;

  // 复制拉新链接
  const copyInvite = async () => {
    const link = `${location.origin}/?ref=${p.ref_code}`;
    try { await navigator.clipboard.writeText(link); } catch {}
    ctx.toast(zh ? `📋 拉新链接已复制：${link}` : `📋 Invite link copied: ${link}`);
  };
  root.querySelector("#btnMCopyRef").onclick = copyInvite;

  // 绑定领奖按钮
  root.querySelectorAll("[data-claim-m]").forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      const r = await apiPost("/api/v1/missions", { action: "claim", mission_id: btn.dataset.claimM });
      if (!r.ok) {
        btn.disabled = false;
        return ctx.toast(r.data.error || "Claim failed");
      }
      ctx.setProfile(r.data.profile);
      ctx.toast(zh ? "🎉 任务奖励已发放到账！" : "🎉 Mission reward claimed!");
      renderMissionsView(root, ctx);
    };
  });

  // 绑定各任务动作按钮
  root.querySelectorAll("[data-act-m]").forEach((btn) => {
    btn.onclick = async () => {
      const act = btn.dataset.actM;
      if (act === "bind") return openOopbuyAuthModal(ctx, "register");
      if (act === "duel") return ctx.navigate("duel");
      if (act === "invite") return copyInvite();

      if (act === "browse") {
        const r = await apiPost("/api/v1/missions", { action: "start_browse" });
        if (!r.ok) return ctx.toast(r.data.error || "Failed to start browse");
        window.open(r.data.mall_url, "_blank", "noopener");
        stopBrowseTimer();
        activeBrowse = {
          token: r.data.browse_token,
          startedAt: Date.now(),
          requiredSec: r.data.required_sec || 15,
          timerId: null,
        };
        activeBrowse.timerId = setInterval(async () => {
          const left = Math.max(0, activeBrowse.requiredSec - Math.floor((Date.now() - activeBrowse.startedAt) / 1000));
          const el = root.querySelector("#browseCountdown");
          if (el) el.textContent = `⏱️ ${zh ? `浏览计时 ${left}s…` : `Browsing ${left}s…`}`;
          if (left <= 0) {
            const tok = activeBrowse.token;
            stopBrowseTimer();
            activeBrowse = null;
            const cr = await apiPost("/api/v1/missions", { action: "complete_browse", browse_token: tok });
            if (cr.ok) {
              ctx.setProfile(cr.data.profile);
              ctx.toast(zh ? "✅ 已浏览满 15 秒！快点击领取 +1 免费木箱！" : "✅ 15s browse complete! Claim your +1 Free Crate!");
              renderMissionsView(root, ctx);
            }
          }
        }, 1000);
        renderMissionsView(root, ctx);
        return;
      }

      if (act === "browse_sim" && activeBrowse) {
        const tok = activeBrowse.token;
        stopBrowseTimer();
        activeBrowse = null;
        const cr = await apiPost("/api/v1/missions", { action: "complete_browse", browse_token: tok, simulate: true });
        if (!cr.ok) return ctx.toast(cr.data.error || "Simulate failed");
        ctx.setProfile(cr.data.profile);
        ctx.toast(zh ? "✅ 已模拟逛完商城 15 秒！点击按钮领取 +1 木箱！" : "✅ Simulated 15s mall browse! Claim your crate!");
        renderMissionsView(root, ctx);
        return;
      }

      if (act === "order_sim" || act === "parcel_sim") {
        btn.disabled = true;
        const isParcel = act === "parcel_sim";
        const wr = await apiPost("/api/v1/webhook/oopbuy", {
          mock_simulate: true,
          event_type: isParcel ? "parcel.shipped" : "order.paid",
        });
        if (!wr.ok) {
          btn.disabled = false;
          return ctx.toast(wr.data.error || "Webhook simulation failed");
        }
        ctx.setProfile(wr.data.profile);
        ctx.toast(isParcel
          ? (zh ? "✈️ 已收到模拟 Oopbuy 国际包裹发货回调！快领跨洋空运红木箱 + 150 金粉！" : "✈️ Simulated parcel shipped webhook! Claim your Airdrop Mahogany Crate!")
          : (zh ? "📦 已收到模拟 Oopbuy 首单支付回调！快领 +1 高闪红木箱 + 200 金粉！" : "📦 Simulated Oopbuy order webhook received! Claim your Mahogany Crate!"));
        renderMissionsView(root, ctx);
      }
    };
  });
}
