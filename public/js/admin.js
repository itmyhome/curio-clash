// 📊 运营增长数据看板前端控制器（受 ADMIN_KEY 保护，实时读取 D1 转化漏斗、每日趋势、拉新榜与 CSV 导出）
const KEY_STORAGE = "cc_admin_key";

const MISSION_NAMES = {
  bind_oopbuy: "🔗 关联 / 注册 Oopbuy 账号",
  daily_browse_mall: "🛍️ 每日浏览 Oopbuy 商城 15s",
  daily_first_order: "📦 完成 Oopbuy 每日首单",
  daily_duel_3: "⚔️ 每日打满 3 局盲斗",
  daily_invite_oopbuy: "🤝 邀请好友注册 Oopbuy 并完赛",
};

let adminKey = sessionStorage.getItem(KEY_STORAGE) || "";
let daysRange = 14;
let lastData = null;

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderLogin(errMsg = "") {
  const root = document.getElementById("adminRoot");
  root.innerHTML = `
    <div class="login-card">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
        <h2 style="margin:0;color:var(--gold);font-size:19px">📊 运营增长数据看板</h2>
        <a href="/" class="badge" style="text-decoration:none">← 返回游戏</a>
      </div>
      <p style="font-size:12px;color:var(--muted);margin:0 0 14px;line-height:1.6">
        请输入环境变量 <code>ADMIN_KEY</code> 解锁实时 D1 转化漏斗、Oopbuy 拉新转化与任务统计。<br>
        <span style="color:#93c5fd">本地开发未配 ADMIN_KEY 时可输入 <code>local-admin-dev</code>。</span>
      </p>
      ${errMsg ? `<div style="background:rgba(255,93,93,.15);border:1px solid var(--red);color:#fca5a5;border-radius:8px;padding:8px 10px;font-size:12px;margin-bottom:12px">${esc(errMsg)}</div>` : ""}
      <form id="admLoginForm" style="display:flex;flex-direction:column;gap:10px">
        <input class="input" type="password" id="inpAdminKey" placeholder="输入 ADMIN_KEY…" autocomplete="current-password" required />
        <button class="btn" type="submit" style="width:100%">🔐 验证并进入看板</button>
      </form>
    </div>`;
  const inp = root.querySelector("#inpAdminKey");
  inp.focus();
  root.querySelector("#admLoginForm").onsubmit = (e) => {
    e.preventDefault();
    adminKey = inp.value.trim();
    if (!adminKey) return;
    sessionStorage.setItem(KEY_STORAGE, adminKey);
    loadAndRender();
  };
}

function exportCsv(data) {
  const rows = [
    ["日期", "新增游客", "Oopbuy绑定/注册", "盲斗局数", "双条件有效拉新"],
    ...data.daily_trend.map((d) => [d.day, d.new_users, d.oopbuy_binds, d.duels, d.qualified_refs]),
  ];
  const csv = "\uFEFF" + rows.map((r) => r.join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `curio-clash-growth-${data.today}-${data.days}d.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function renderV1FunnelPanel(data) {
  const vf = data.v1_funnel || {
    visitors: 0,
    started_1st: 0,
    completed_1st: 0,
    started_2nd: 0,
    shared: 0,
    d1_retained: 0,
    entry_rate: 0,
    completion_rate: 0,
    replay_rate: 0,
    share_rate: 0,
    d1_retention: 0,
    client_errors_recent: 0,
  };
  const cards = [
    {
      label: "首局进入率",
      value: `${vf.entry_rate}%`,
      target: "目标 ≥ 65%",
      pass: vf.visitors > 0 && vf.entry_rate >= 65,
      hasSample: vf.visitors > 0,
      detail: `${vf.started_1st} / ${vf.visitors} 访客`,
    },
    {
      label: "首局完赛率",
      value: `${vf.completion_rate}%`,
      target: "目标 ≥ 55%",
      pass: vf.started_1st > 0 && vf.completion_rate >= 55,
      hasSample: vf.started_1st > 0,
      detail: `${vf.completed_1st} / ${vf.started_1st} 开局`,
    },
    {
      label: "次局连开率",
      value: `${vf.replay_rate}%`,
      target: "目标 ≥ 40%",
      pass: vf.completed_1st > 0 && vf.replay_rate >= 40,
      hasSample: vf.completed_1st > 0,
      detail: `${vf.started_2nd} / ${vf.completed_1st} 完赛`,
    },
    {
      label: "主动分享率",
      value: `${vf.share_rate}%`,
      target: "目标 ≥ 8%",
      pass: vf.completed_1st > 0 && vf.share_rate >= 8,
      hasSample: vf.completed_1st > 0,
      detail: `${vf.shared} / ${vf.completed_1st} 完赛`,
    },
    {
      label: "D1 次日留存",
      value: `${vf.d1_retention}%`,
      target: "目标 ≥ 20%",
      pass: vf.completed_1st > 0 && vf.d1_retention >= 20,
      hasSample: vf.completed_1st > 0,
      detail: `${vf.d1_retained} / ${vf.completed_1st} 完赛`,
    },
    {
      label: "前端异常上报",
      value: `${vf.client_errors_recent}`,
      target: "目标 = 0",
      pass: vf.client_errors_recent === 0,
      hasSample: true,
      detail: `近 ${data.days} 天 client_errors`,
    },
  ];

  const passCount = cards.slice(0, 5).filter((c) => c.pass).length;
  return `
    <div class="panel" style="margin:0 0 14px;border-color:rgba(201,162,75,.55);background:linear-gradient(180deg,#161310,#111622)">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
        <div>
          <h3 style="margin:0;color:var(--gold);font-size:15px">🌍 V1.0 海外冷启动 · Phase 1 五大种子验证指标（近 ${data.days} 天）</h3>
          <div style="font-size:11.5px;color:var(--muted);margin-top:3px">
            口径来源：D1 <code>funnel_events</code> 匿名访客去重统计 · Show HN / Reddit / itch.io 200~500 种子用户验证标准
          </div>
        </div>
        <span class="badge" style="color:${passCount >= 4 ? "#4ade80" : "#f5c542"};border-color:${passCount >= 4 ? "rgba(74,222,128,.45)" : "rgba(245,197,66,.45)"}">
          达标项 ${passCount} / 5 · 活跃访客 ${vf.visitors}
        </span>
      </div>
      <div class="adm-kpi-grid" style="margin-bottom:0">
        ${cards.map((c) => {
          const border = !c.hasSample
            ? "var(--border)"
            : c.pass
              ? "rgba(74,222,128,.5)"
              : "rgba(248,113,113,.48)";
          const statusBadge = !c.hasSample
            ? `<span style="color:var(--muted)">待采集</span>`
            : c.pass
              ? `<span style="color:#4ade80;font-weight:800">PASS</span>`
              : `<span style="color:#fca5a5;font-weight:800">低于基线</span>`;
          return `
            <div class="adm-kpi" style="border-color:${border}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                <span class="lbl">${esc(c.label)}</span>
                <span style="font-size:10.5px">${statusBadge}</span>
              </div>
              <div class="val" style="color:${!c.hasSample ? "#e2e8f0" : c.pass ? "#4ade80" : "#fbbf24"}">${esc(c.value)}</div>
              <div class="sub">${esc(c.detail)} · ${esc(c.target)}</div>
            </div>`;
        }).join("")}
      </div>
    </div>`;
}

function renderDashboard(data) {
  lastData = data;
  const root = document.getElementById("adminRoot");
  const k = data.kpi;
  const maxTrend = Math.max(
    1,
    ...data.daily_trend.map((d) => Math.max(d.new_users, d.oopbuy_binds, d.duels))
  );

  root.innerHTML = `
    <div class="topbar" style="margin-bottom:14px">
      <div class="brand">
        <strong>📊 Curio Clash · V1.0 冷启动与运营看板</strong>
        <span class="badge" style="color:var(--green)">UTC+8 ${esc(data.today)}</span>
      </div>
      <div class="status-pills">
        ${[7, 14, 30].map((d) => `<button class="chip-btn ${daysRange === d ? "active" : ""}" data-days="${d}">近 ${d} 天</button>`).join("")}
        <button class="btn sec sm" id="btnAdmRefresh">🔄 刷新</button>
        <button class="btn sm" id="btnAdmCsv">⬇️ 导出 CSV</button>
        <button class="btn sec sm" id="btnAdmLogout">🔒 锁定</button>
        <a class="btn sec sm" href="/" style="text-decoration:none">← 回游戏</a>
      </div>
    </div>

    ${renderV1FunnelPanel(data)}

    ${data.auth_mode === "dev_fallback" ? `
      <div class="unlock-banner" style="margin-top:0">
        ⚠️ 当前处于未配置 <code>ADMIN_KEY</code> 的开发模式。正式生产环境请务必执行
        <code>npx wrangler pages secret put ADMIN_KEY --project-name=curio-phase0-test</code> 设置强密码！
      </div>` : ""}

    <!-- 顶层 6 大核心 KPI -->
    <div class="adm-kpi-grid">
      <div class="adm-kpi">
        <div class="lbl">累计访客建档</div>
        <div class="val">${k.total_users.toLocaleString()}</div>
        <div class="sub">今日新增 +${k.users_today}</div>
      </div>
      <div class="adm-kpi" style="border-color:rgba(245,197,66,.55)">
        <div class="lbl">Oopbuy 绑定 / 新注册</div>
        <div class="val">${k.oopbuy_bound.toLocaleString()}</div>
        <div class="sub">绑定率 ${k.oopbuy_bind_rate}% · 新注册 ${k.oopbuy_new_reg} 人</div>
      </div>
      <div class="adm-kpi">
        <div class="lbl">盲斗总场次</div>
        <div class="val">${k.total_duels.toLocaleString()}</div>
        <div class="sub">首局完赛率 ${k.first_duel_rate}% · 3局深度 ${k.duel_3_rate}%</div>
      </div>
      <div class="adm-kpi" style="border-color:rgba(63,185,80,.45)">
        <div class="lbl">双条件有效拉新</div>
        <div class="val" style="color:var(--green)">${k.qualified_referrals.toLocaleString()}</div>
        <div class="sub">待注册 ${data.referral_funnel_summary.duel_only} · 待完赛 ${data.referral_funnel_summary.reg_only}</div>
      </div>
      <div class="adm-kpi">
        <div class="lbl">社交裂变总互动</div>
        <div class="val">${(data.social.arenas_challengers + data.social.trade_claimed + data.social.gift_claimed).toLocaleString()}</div>
        <div class="sub">擂台 ${data.social.arenas_total} · 换卡 ${data.social.trade_claimed} · 赠礼 ${data.social.gift_claimed}</div>
      </div>
      <div class="adm-kpi">
        <div class="lbl">运费券 / 装壳 / 月卡</div>
        <div class="val">${k.coupons_issued} <span style="font-size:14px;color:var(--muted)">券</span></div>
        <div class="sub">硬壳 #${k.slabs_minted} · 活跃月卡 ${k.pass_active} · 首单回调 ${data.webhooks.order_paid}</div>
      </div>
    </div>

    <!-- 转化漏斗 + 每日趋势 -->
    <div class="adm-grid2">
      <div class="panel" style="margin:0">
        <h3 style="margin:0 0 12px;color:var(--gold)">🔻 核心增长转化漏斗</h3>
        ${data.funnel.map((st, idx) => {
          const prev = idx > 0 ? data.funnel[idx - 1].count : st.count;
          const stepRate = prev > 0 ? ((st.count / prev) * 100).toFixed(1) : "0.0";
          return `
            <div class="funnel-row">
              <div class="funnel-head">
                <strong>${idx + 1}. ${esc(st.label)}</strong>
                <span><strong>${st.count}</strong> 人（全局 ${st.pct}%${idx > 0 ? ` · 环节 ${stepRate}%` : ""}）</span>
              </div>
              <div class="funnel-track"><div class="funnel-bar" style="width:${Math.max(st.count > 0 ? 3 : 0, st.pct)}%"></div></div>
            </div>`;
        }).join("")}
      </div>

      <div class="panel" style="margin:0">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
          <h3 style="margin:0;color:var(--gold)">📈 近 ${data.days} 天每日趋势</h3>
          <div style="font-size:11px;display:flex;gap:10px">
            <span style="color:#60a5fa">■ 新增游客</span>
            <span style="color:#f5c542">■ Oopbuy绑定</span>
            <span style="color:#4ade80">■ 盲斗场次</span>
          </div>
        </div>
        <div class="trend-bars">
          ${data.daily_trend.map((d) => `
            <div class="trend-col" title="${d.day}: 游客 ${d.new_users} · Oopbuy ${d.oopbuy_binds} · 盲斗 ${d.duels} · 拉新 ${d.qualified_refs}">
              <div class="trend-pair">
                <div class="tbar-u" style="height:${Math.round((d.new_users / maxTrend) * 100)}%"></div>
                <div class="tbar-b" style="height:${Math.round((d.oopbuy_binds / maxTrend) * 100)}%"></div>
                <div class="tbar-d" style="height:${Math.round((d.duels / maxTrend) * 100)}%"></div>
              </div>
              <div class="trend-lbl">${d.day.slice(5)}</div>
            </div>`).join("")}
        </div>
      </div>
    </div>

    <!-- 任务中心完成率 + 拉新达人榜 -->
    <div class="adm-grid2">
      <div class="panel" style="margin:0">
        <h3 style="margin:0 0 10px;color:var(--gold)">🎯 Oopbuy 联动任务统计</h3>
        <table class="adm-table">
          <thead>
            <tr><th>任务名称</th><th>待领奖</th><th>累计领奖</th><th>今日领奖</th></tr>
          </thead>
          <tbody>
            ${data.missions.length ? data.missions.map((m) => `
              <tr>
                <td>${esc(MISSION_NAMES[m.mission_id] || m.mission_id)}</td>
                <td>${Number(m.claimable_cnt) || 0}</td>
                <td style="color:var(--gold);font-weight:800">${Number(m.claimed_cnt) || 0}</td>
                <td style="color:var(--green)">${Number(m.claimed_today) || 0}</td>
              </tr>`).join("") : `<tr><td colspan="4" style="color:var(--muted)">暂无任务记录</td></tr>`}
          </tbody>
        </table>
      </div>

      <div class="panel" style="margin:0">
        <h3 style="margin:0 0 10px;color:var(--gold)">🏆 种子拉新达人 Top 10</h3>
        <table class="adm-table">
          <thead>
            <tr><th>馆长 / Oopbuy</th><th>有效拉新</th><th>对局数</th><th>图鉴数</th></tr>
          </thead>
          <tbody>
            ${data.top_inviters.length ? data.top_inviters.map((u) => `
              <tr>
                <td><strong>${esc(u.oopbuy_name || u.short_tag)}</strong> <span style="color:var(--muted);font-size:11px">${esc(u.short_tag)}</span></td>
                <td style="color:var(--green);font-weight:900">${u.ref_count}</td>
                <td>${u.total_duels}</td>
                <td>${u.owned_count}</td>
              </tr>`).join("") : `<tr><td colspan="4" style="color:var(--muted)">暂无有效拉新达人</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <!-- 近期双条件拉新明细 + 热门群聊擂台 -->
    <div class="adm-grid2">
      <div class="panel" style="margin:0">
        <h3 style="margin:0 0 10px;color:var(--gold)">🤝 最近 15 条拉新追踪漏斗</h3>
        <table class="adm-table">
          <thead>
            <tr><th>邀请人</th><th>新好友</th><th>完赛1局</th><th>新注Oopbuy</th><th>达标发奖</th></tr>
          </thead>
          <tbody>
            ${data.recent_funnel.length ? data.recent_funnel.map((f) => `
              <tr>
                <td>${esc(f.inviter_oopbuy || f.inviter_tag || "-")}</td>
                <td>${esc(f.invitee_tag)}</td>
                <td>${f.duel_done ? "✅" : "⏳"}</td>
                <td>${f.oopbuy_new_registered ? "✅" : "⏳"}</td>
                <td style="color:${f.qualified ? "var(--gold)" : "var(--muted)"}">${f.qualified ? "🎉 已发" : "进行中"}</td>
              </tr>`).join("") : `<tr><td colspan="5" style="color:var(--muted)">暂无邀请记录</td></tr>`}
          </tbody>
        </table>
      </div>

      <div class="panel" style="margin:0">
        <h3 style="margin:0 0 10px;color:var(--gold)">⚔️ 高人气群聊擂台 Top 10</h3>
        <table class="adm-table">
          <thead>
            <tr><th>擂台短码</th><th>擂主</th><th>踢馆人次</th><th>守擂胜场</th><th>状态</th></tr>
          </thead>
          <tbody>
            ${data.top_arenas.length ? data.top_arenas.map((a) => `
              <tr>
                <td><a href="/r/${esc(a.code)}" target="_blank" style="color:var(--accent)">/r/${esc(a.code)}</a></td>
                <td>${esc(a.owner_tag)}</td>
                <td style="font-weight:800">${a.challengers}</td>
                <td style="color:var(--gold)">${a.defended_wins}</td>
                <td>${a.dethroned ? `👑 被 ${esc(a.dethroned_by)} 撞翻` : "🛡️ 守擂中"}</td>
              </tr>`).join("") : `<tr><td colspan="5" style="color:var(--muted)">暂无群聊擂台</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel" style="margin-top:14px;border-color:rgba(245,197,66,.5)" id="admCouponPanel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
        <h3 style="margin:0;color:var(--gold)">🎟️ Oopbuy 真实优惠券码池管理 & 批量导入</h3>
        <span style="font-size:11px;color:var(--muted)">玩家用金粉兑换时优先从下方真实券池原子发码（线上配置 STRICT_COUPON_POOL=1 可防越库发模拟码）</span>
      </div>
      <div id="admCouponBody" style="font-size:12px;color:var(--muted)">正在加载真实券码池库存…</div>
    </div>

    <div style="text-align:right;font-size:11px;color:var(--muted)">数据生成时间：${esc(data.generated_at)}</div>`;

  // 加载并渲染真实优惠券码池面板
  const renderCouponPool = async () => {
    const bodyEl = root.querySelector("#admCouponBody");
    if (!bodyEl) return;
    try {
      const cr = await fetch("/api/v1/admin-coupons", { headers: { Authorization: `Bearer ${adminKey}` } });
      const cd = await cr.json().catch(() => ({}));
      if (!cr.ok) {
        bodyEl.textContent = cd.error || "加载券码池失败（请确认已执行 0013 迁移）";
        return;
      }
      bodyEl.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-bottom:12px">
          ${(cd.pools || []).map((pl) => `
            <div style="background:#0f1523;border:1px solid ${pl.available < 20 ? "var(--red)" : "rgba(63,185,80,.45)"};border-radius:10px;padding:12px">
              <div style="font-weight:800;color:#fff;margin-bottom:4px">${esc(pl.label)}</div>
              <div style="display:flex;gap:12px;font-size:12px">
                <span style="color:${pl.available < 20 ? "#ff6b6b" : "#4ade80"};font-weight:900">剩余可用：${pl.available}</span>
                <span>已发放：${pl.claimed}</span>
                <span>累计导入：${pl.total}</span>
              </div>
              ${pl.available < 20 ? `<div style="font-size:11px;color:#fca5a5;margin-top:4px">⚠️ 库存低于 20 枚，请及时从 Oopbuy 后台补充导入！</div>` : ""}
            </div>`).join("")}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-start">
          <select class="input" id="admCouponSku" style="max-width:260px">
            <option value="oopbuy_coupon_1">Oopbuy $1 质检/小额券 (300金粉)</option>
            <option value="oopbuy_coupon_5" selected>Oopbuy $5 国际运费券 (1000金粉)</option>
          </select>
          <textarea class="input" id="admCouponCodes" rows="3" style="flex:1;min-width:240px;font-family:monospace" placeholder="每行粘贴 1 个真实 Oopbuy 优惠码（支持逗号/空格/换行分隔，单次最多 1000 条自动去重）"></textarea>
          <button class="btn" id="btnAdmImportCoupons">📥 批量入库</button>
        </div>
        <div id="admCouponMsg" style="margin-top:6px;font-size:12px;color:var(--gold)"></div>`;
      bodyEl.querySelector("#btnAdmImportCoupons").onclick = async () => {
        const sku = bodyEl.querySelector("#admCouponSku").value;
        const codes_text = bodyEl.querySelector("#admCouponCodes").value;
        const msgEl = bodyEl.querySelector("#admCouponMsg");
        const ir = await fetch("/api/v1/admin-coupons", {
          method: "POST",
          headers: { Authorization: `Bearer ${adminKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ sku, codes_text }),
        });
        const idata = await ir.json().catch(() => ({}));
        if (!ir.ok) {
          msgEl.style.color = "#ff6b6b";
          msgEl.textContent = idata.error || "导入失败";
          return;
        }
        msgEl.style.color = "#4ade80";
        msgEl.textContent = `✅ 成功入库 ${idata.inserted} 枚新优惠码（自动去重跳过 ${idata.skipped_duplicates} 条）！`;
        renderCouponPool();
      };
    } catch (e) {
      bodyEl.textContent = `加载异常：${e.message}`;
    }
  };
  renderCouponPool();

  root.querySelectorAll("[data-days]").forEach((btn) => {
    btn.onclick = () => {
      daysRange = Number(btn.dataset.days);
      loadAndRender();
    };
  });
  root.querySelector("#btnAdmRefresh").onclick = () => loadAndRender();
  root.querySelector("#btnAdmCsv").onclick = () => exportCsv(lastData);
  root.querySelector("#btnAdmLogout").onclick = () => {
    adminKey = "";
    sessionStorage.removeItem(KEY_STORAGE);
    renderLogin();
  };
}

async function loadAndRender() {
  if (!adminKey) return renderLogin();
  const root = document.getElementById("adminRoot");
  root.innerHTML = `<div class="panel">正在加载 D1 实时增长数据…</div>`;
  try {
    const res = await fetch(`/api/v1/admin-stats?days=${daysRange}`, {
      headers: { Authorization: `Bearer ${adminKey}` },
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      sessionStorage.removeItem(KEY_STORAGE);
      adminKey = "";
      return renderLogin("管理员密钥不正确，请重新输入。");
    }
    if (!res.ok) {
      return renderLogin(data.error || `HTTP ${res.status}`);
    }
    renderDashboard(data);
  } catch (e) {
    renderLogin(`网络请求失败：${e.message}`);
  }
}

loadAndRender();
