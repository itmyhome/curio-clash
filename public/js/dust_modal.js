// ✨ 修复金粉（Curator Dust）用途说明与兑换柜台 + 🎭 游客匿名编号说明弹窗
import { apiPost } from "./api.js";
import { esc } from "./i18n.js";
import { openOopbuyAuthModal } from "./oopbuy_modal.js";

export const DUST_EXCHANGE_ITEMS = [
  {
    id: "free_crate",
    cost: 250,
    limitPeriod: "daily",
    limitMax: 3,
    requiresBind: false,
    icon: "",
    nameZh: "+1 馆藏补给木箱（5 件真实文物）",
    nameEn: "+1 Artifact Supply Crate (5 Pieces)",
    descZh: "立刻打开 1 个免费木箱（保底 SR+），扩充你的主题策展册与分馆光环。",
    descEn: "Unbox 5 real artifacts immediately (SR+ guaranteed) for Exhibits & Wing Auras.",
  },
  {
    id: "loan_permit",
    cost: 300,
    limitPeriod: "daily",
    limitMax: 2,
    requiresBind: false,
    icon: "",
    nameZh: "+1 张 4/5 临门借调令",
    nameEn: "+1 Exhibit 4/5 Loan Permit",
    descZh: "在任意 4/5 主题策展册中 100% 明牌 3 选 1 补齐最后 1 件藏品。",
    descEn: "Complete any 4/5 Curated Exhibit via deterministic 3-Pick-1.",
  },
  {
    id: "oopbuy_coupon_1",
    cost: 300,
    limitPeriod: "weekly_c1",
    limitMax: 1,
    requiresBind: true,
    icon: "🎟️",
    nameZh: "Oopbuy $1 质检 / 小额破冰券",
    nameEn: "Oopbuy $1 QC / Mini Coupon",
    descZh: "低门槛首日福利！需关联 Oopbuy，每周限兑 1 张，优先从真实券码池直发。",
    descEn: "Low-cost Day-1 perk! Requires linked Oopbuy (1/week), drawn from live coupon pool.",
  },
  {
    id: "mahogany_crate",
    cost: 800,
    limitPeriod: "daily",
    limitMax: 1,
    requiresBind: false,
    icon: "💎",
    nameZh: "+1 高闪红木箱（必出 SSR/UR）",
    nameEn: "+1 Mahogany Crate (SSR/UR Guaranteed)",
    descZh: "第 5 格 85% SSR / 15% UR 高稀有度保底红木箱。",
    descEn: "Slot 5 guarantees 85% SSR or 15% UR!",
  },
  {
    id: "oopbuy_coupon",
    cost: 1000,
    limitPeriod: "weekly",
    limitMax: 1,
    requiresBind: true,
    icon: "🏷️",
    nameZh: "Oopbuy $5 国际运费抵扣券",
    nameEn: "Oopbuy $5 Shipping Coupon",
    descZh: "需关联 Oopbuy 账号，每周限兑 1 张，兑换后券码存入下方券包。",
    descEn: "Requires linked Oopbuy account (1/week). Code saved in coupon wallet below.",
  },
];

/**
 * 渲染可复用的「金粉兑换柜台 + 我的 Oopbuy 券包」HTML（供顶栏弹窗与夜班商店共用）
 */
export function renderDustExchangeHtml(p, zh) {
  const usedMap = p.entitlements?.dust_exchanges_today || {};
  const couponClaimedWeek = Boolean(p.entitlements?.coupon_claimed_this_week);
  const coupon1ClaimedWeek = Boolean(p.entitlements?.coupon1_claimed_this_week);
  const coupons = p.entitlements?.oopbuy_coupons || [];
  const bound = Boolean(p.oopbuy?.bound);
  const oopbuyEnabled = p.oopbuy_integration_enabled !== false;
  const couponEnabled = p.coupon_redemption_enabled !== false && oopbuyEnabled;
  const visibleItems = DUST_EXCHANGE_ITEMS.filter((item) => {
    if (item.requiresBind && !couponEnabled) return false;
    return true;
  });

  const cardsHtml = visibleItems.map((item) => {
    const used = item.limitPeriod === "weekly"
      ? (couponClaimedWeek ? 1 : 0)
      : item.limitPeriod === "weekly_c1"
        ? (coupon1ClaimedWeek ? 1 : 0)
        : (Number(usedMap[item.id]) || 0);
    const soldOut = used >= item.limitMax;
    const enough = (Number(p.dust) || 0) >= item.cost;
    const needBind = item.requiresBind && !bound;
    const limitLabel = item.limitPeriod.startsWith("weekly")
      ? (zh ? `本周 ${used}/${item.limitMax}` : `Week ${used}/${item.limitMax}`)
      : (zh ? `今日 ${used}/${item.limitMax}` : `Today ${used}/${item.limitMax}`);

    let btnHtml = "";
    if (soldOut) {
      btnHtml = `<button class="btn sec sm" disabled style="width:100%">✅ ${zh ? "本周期已兑满" : "Limit Reached"}</button>`;
    } else if (needBind) {
      btnHtml = `<button class="btn sec sm" data-dust-bind="1" style="width:100%">🔗 ${zh ? "先关联 Oopbuy 解锁" : "Link Oopbuy First"}</button>`;
    } else {
      btnHtml = `<button class="btn sm" data-dust-redeem="${item.id}" ${enough ? "" : "disabled"} style="width:100%">
        ${enough ? `✨ ${item.cost} ${zh ? "金粉兑换" : "Dust · Redeem"}` : `${zh ? `还差 ${item.cost - p.dust} 金粉` : `Need ${item.cost - p.dust} more Dust`}`}
      </button>`;
    }

    return `
      <div class="shop-card" style="background:var(--card);border:1px solid ${item.id === "oopbuy_coupon" ? "var(--border-gold)" : "var(--border)"};border-radius:10px;padding:12px">
        <div>
          <div class="shop-card-head" style="margin-bottom:6px;min-height:38px">
            <strong style="font-size:13px;line-height:1.35;color:var(--parchment)">${item.icon ? `${item.icon} ` : ""}${zh ? item.nameZh : item.nameEn}</strong>
            <span class="badge nowrap-badge" style="font-size:10px">${limitLabel}</span>
          </div>
          <div style="font-size:11px;color:var(--muted);line-height:1.55">${zh ? item.descZh : item.descEn}</div>
        </div>
        ${btnHtml}
      </div>`;
  }).join("");

  const couponStatusBadge = (st) => {
    const up = String(st || "ISSUED").toUpperCase();
    if (up === "REDEEMED") {
      return { text: zh ? "✅ 已核销" : "✅ Redeemed", color: "var(--muted)", usable: false };
    }
    if (up === "REFUNDED") {
      return { text: zh ? "↩️ 已退款" : "↩️ Refunded", color: "#fbbf24", usable: false };
    }
    if (up === "EXPIRED") {
      return { text: zh ? "⌛ 已过期" : "⌛ Expired", color: "var(--muted)", usable: false };
    }
    return { text: zh ? "可用" : "Available", color: "#6ee7b7", usable: true };
  };

  const walletHtml = coupons.length ? `
    <div style="margin-top:12px;background:#0f1b16;border:1px solid rgba(52,211,153,.35);border-radius:10px;padding:10px 12px">
      <div style="font-size:12px;font-weight:800;color:var(--green);margin-bottom:6px">
        🎟️ ${zh ? `我的 Oopbuy 券包（共 ${coupons.length} 张）` : `My Oopbuy Coupon Wallet (${coupons.length})`}
      </div>
      <div style="display:flex;flex-direction:column;gap:6px">
        ${coupons.map((cp) => {
          const st = couponStatusBadge(cp.redemption_status);
          return `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;background:#0a1118;border-radius:8px;padding:6px 10px;font-size:12px;opacity:${st.usable ? "1" : "0.68"}">
            <div>
              <strong style="color:${st.usable ? "var(--gold)" : "var(--muted)"}">${esc(zh ? (cp.value_zh || cp.value) : cp.value)}</strong>
              <code style="margin-left:6px;color:${st.usable ? "#6ee7b7" : "var(--muted)"};${st.usable ? "" : "text-decoration:line-through"}">${esc(cp.code)}</code>
              <span class="badge" style="margin-left:6px;font-size:10px;color:${st.color}">${st.text}</span>
              <span style="font-size:10px;color:var(--muted);margin-left:6px">${esc(cp.issued_at || "")}</span>
            </div>
            ${st.usable
              ? `<button class="btn sec sm" data-copy-coupon="${esc(cp.code)}">📋 ${zh ? "复制券码" : "Copy"}</button>`
              : `<button class="btn sec sm" disabled>${st.text}</button>`}
          </div>`;
        }).join("")}
      </div>
    </div>` : "";

  return `
    <p style="color:var(--muted);font-size:12px;margin:0 0 10px">${zh
      ? "UTC+8 零点重置。日限额每天刷新，周限额周一刷新。"
      : "Daily limits reset at 00:00 UTC+8. Weekly limits reset Monday at the same time."}</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;align-items:stretch">
      ${cardsHtml}
    </div>
    ${walletHtml}
  `;
}

/**
 * 为金粉兑换柜台容器绑定事件监听
 */
export function bindDustExchangeEvents(container, ctx, onRefresh) {
  const zh = ctx.lang === "zh";
  container.querySelectorAll("[data-dust-bind]").forEach((btn) => {
    btn.onclick = () => openOopbuyAuthModal(ctx, "register");
  });
  container.querySelectorAll("[data-copy-coupon]").forEach((btn) => {
    btn.onclick = async () => {
      const code = btn.dataset.copyCoupon;
      try { await navigator.clipboard.writeText(code); } catch {}
      ctx.toast(zh ? `📋 Oopbuy 券码已复制：${code}` : `📋 Coupon copied: ${code}`);
    };
  });
  container.querySelectorAll("[data-dust-redeem]").forEach((btn) => {
    btn.onclick = async () => {
      const itemId = btn.dataset.dustRedeem;
      // 为每次点击生成并复用稳定幂等键，网络抖动重试绝不二次扣粉或重复发券
      if (!btn.dataset.idemKey) {
        btn.dataset.idemKey = `ui_${itemId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      }
      const idemKey = btn.dataset.idemKey;
      btn.disabled = true;
      const res = await apiPost("/api/v1/dust-exchange", { item_id: itemId, idempotency_key: idemKey });
      if (!res.ok) {
        btn.disabled = false;
        // 明确业务拒绝（如 400/403/409）时清空旧键，避免下次有效操作复用失败键；500/网络超时保留同一键供幂等重试
        if (res.status >= 400 && res.status < 500 && res.status !== 409) {
          delete btn.dataset.idemKey;
        }
        return ctx.toast(res.data.error || "Exchange failed");
      }
      delete btn.dataset.idemKey;
      ctx.setProfile(res.data.profile);
      if (res.data.coupon) {
        ctx.toast(zh ? `🏷️ 兑换成功！Oopbuy 券码 ${res.data.coupon.code} 已存入券包！` : `🏷️ Redeemed Oopbuy coupon ${res.data.coupon.code}!`);
      } else {
        ctx.toast(zh ? "✨ 金粉兑换成功，已即时发放到账！" : "✨ Dust redeemed!");
      }
      if (onRefresh) onRefresh();
    };
  });
}

/**
 * 顶栏点击「✨ XX 金粉」弹出的说明与快速兑换弹窗
 */
export function openDustModal(ctx) {
  const zh = ctx.lang === "zh";
  const p = ctx.profile;
  if (!p) return;

  const draw = () => {
    const cur = ctx.profile;
    const isIndie = Boolean(cur.features?.is_indie_v1);
    const oopbuyOn = cur.oopbuy_integration_enabled !== false;
    const box = document.getElementById("modalBox");
    box.classList.add("modal-wide");
    ctx.openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
        <h3 style="margin:0;color:var(--gold);font-family:var(--font-serif);font-size:22px">${zh ? "修复金粉 · Curator Dust 兑换柜台" : "Curator Dust · Archive Exchange"}</h3>
        <span class="pill gold" style="font-weight:900">${zh ? `当前余额：${cur.dust} 金粉` : `Balance: ${cur.dust} Dust`}</span>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:10px;padding:10px 12px;font-size:12px;color:var(--muted);line-height:1.65;margin-bottom:12px">
        <strong style="color:var(--parchment)">${zh ? "免费获取途径（0% 氪金）：" : "How to earn Dust (100% free):"}</strong>
        ${isIndie
          ? (zh
            ? "午夜鉴宝连胜落袋 · 世界巡展每站过关奖励 · 主题策展册与 18 座分馆里程碑 · 打开补给箱与工坊分解重复副本。"
            : "Midnight Appraisal cashouts · World Tour stage clears · Curated Exhibits & 18 Museum Wing milestones · Crate bonuses & salvaging duplicates.")
          : (zh
            ? `开箱伴生（普通箱 +15 / 红木箱 +40）· 盲斗与游乐场等日常玩法（共享每日 260 金粉上限）· 工坊分解未结算新副本（N 15 / R 30 / SR 60 / SSR 120 / UR 250）· 7 日签到与策展/分馆里程碑${oopbuyOn ? " · 关联 Oopbuy（+100）及主站联动任务" : ""}。`
            : `Unboxing (+15 Free / +40 Mahogany) · Daily gameplay modes (260/day shared cap) · Salvaging new duplicates in Workshop (15–250 Dust) · 7-Day Check-In & Exhibit/Hall milestones${oopbuyOn ? " · Link Oopbuy (+100) & missions" : ""}.`)}
      </div>
      <div id="dustModalGrid">${renderDustExchangeHtml(cur, zh)}</div>
    `, (m) => {
      bindDustExchangeEvents(m.querySelector("#dustModalGrid"), ctx, () => {
        draw();
        ctx.render();
      });
    });
  };
  draw();
}

export function openGuestTagModal(ctx) {
  const zh = ctx.lang === "zh";
  const p = ctx.profile;
  if (!p) return;
  const oopbuyOn = p.oopbuy_integration_enabled !== false;
  const isIndie = Boolean(p.features?.is_indie_v1);

  ctx.openModal(`
    <h3 style="margin-top:0;color:var(--gold);font-family:var(--font-serif);font-size:22px">${zh ? "云端恢复码与跨设备存档" : "Vault Save & Recovery Code"}</h3>
    <p style="color:var(--muted);font-size:13px">
      ${zh ? "当前策展人编号" : "Curator tag"} <strong style="color:var(--parchment)">${esc(p.short_tag)}</strong> ·
      ${oopbuyOn
        ? (zh ? "当前浏览器会自动保存进度。关联 Oopbuy 后可跨设备同步。" : "Progress is saved in this browser. Link Oopbuy to sync across devices.")
        : (zh ? "无需注册账号，进度自动云端持久化。保存下方 12 位恢复码即可在任意新设备无损恢复。" : "Zero signup needed — progress saves automatically. Keep your 12-char code to restore on any device.")}
    </p>
    ${ctx.localRecoveryCode ? `
      <div class="account-recovery-code">
        <div>
          <div>${zh ? "我的 12 位恢复码" : "Your 12-character recovery code"}</div>
          <code>${esc(ctx.localRecoveryCode)}</code>
        </div>
        <button class="btn sec sm" type="button" id="btnGuestCopyCode">${zh ? "复制" : "Copy"}</button>
      </div>` : ""}

    <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
      <div style="font-size:12px;font-weight:700;color:var(--parchment);margin-bottom:6px">${zh ? "从其他设备恢复旧存档：" : "Restore an existing vault from another device:"}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <input class="input" id="inpInlineRecover" placeholder="XXXX-XXXX-XXXX" maxlength="16" style="flex:1;min-width:170px;font-family:ui-monospace,Menlo,monospace;text-transform:uppercase" />
        <button class="btn sm" type="button" id="btnInlineRecover">${zh ? "立即恢复存档" : "Restore Save"}</button>
      </div>
    </div>

    ${oopbuyOn && !isIndie ? `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <button class="btn sec sm" type="button" id="btnTagLinkOb">${zh ? "关联 Oopbuy" : "Link Oopbuy"}</button>
      </div>` : ""}
  `, (m) => {
    const linkBtn = m.querySelector("#btnTagLinkOb");
    if (linkBtn) linkBtn.onclick = () => openOopbuyAuthModal(ctx, "register");
    const recBtn = m.querySelector("#btnInlineRecover");
    const recInp = m.querySelector("#inpInlineRecover");
    if (recBtn && recInp) {
      recBtn.onclick = async () => {
        const code = recInp.value.trim();
        if (!code) return ctx.toast(zh ? "请输入 12 位恢复码" : "Enter a 12-char recovery code");
        recBtn.disabled = true;
        const res = await apiPost("/api/v1/recover", { recovery_code: code });
        recBtn.disabled = false;
        if (!res.ok) return ctx.toast(res.data.error || (zh ? "恢复码无效" : "Invalid recovery code"));
        ctx.localRecoveryCode = code.toUpperCase();
        localStorage.setItem("cc_recovery", ctx.localRecoveryCode);
        ctx.setProfile(res.data.profile || res.data);
        ctx.closeModal();
        ctx.toast(zh ? "旧存档已无损恢复！" : "Vault save restored!");
        ctx.render();
      };
    }
    const copy = m.querySelector("#btnGuestCopyCode");
    if (copy) copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(ctx.localRecoveryCode);
        ctx.toast(zh ? "已复制恢复码" : "Recovery code copied");
      } catch {
        ctx.toast(zh ? "可手动选择并复制恢复码" : "Select and copy the recovery code manually");
      }
    };
  });
}
