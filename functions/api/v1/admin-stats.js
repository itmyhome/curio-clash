// GET /api/v1/admin-stats —— 受密钥保护的运营增长数据看板聚合接口（转化漏斗 / 每日趋势 / Oopbuy 任务 / 拉新榜 / 社交裂变）
import { jsonWithCookie } from "./_auth.js";
import { DAY_MS, SITE_UTC_OFFSET, siteDay, siteDayStartMs } from "./_calendar.js";

function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function extractAdminKey(request) {
  const auth = request.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  return (request.headers.get("X-Admin-Key") || "").trim();
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);

  const provided = extractAdminKey(request);
  const prodKey = String(env.ADMIN_KEY || "").trim();
  let authorized = false;
  let authMode = "prod_admin_key";

  // CC-01：缺少 ADMIN_KEY 时一律拒绝（不再接受未配密钥时的 MATCH_SECRET 或硬编码开发密钥兜底）
  if (prodKey) {
    authorized = Boolean(provided && timingSafeEqualStr(provided, prodKey));
  } else {
    authorized = false;
  }

  if (!authorized) {
    return new Response(JSON.stringify({ error: "Unauthorized admin key" }), {
      status: 401,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  }

  const url = new URL(request.url);
  const days = Math.min(30, Math.max(7, parseInt(url.searchParams.get("days") || "14", 10) || 14));
  const today = siteDay();
  const startMs = siteDayStartMs(today) - (days - 1) * DAY_MS;
  const dateList = Array.from({ length: days }, (_, i) => siteDay(startMs + i * DAY_MS));
  const startTs = startMs / 1000;
  const startText = new Date(startMs).toISOString().slice(0, 19).replace("T", " ");

  // 1. 玩家总览 & 转化漏斗聚合（不读取 4KB bitmap BLOB，毫秒级响应）
  const overview = await env.DB.prepare(
    `SELECT
       COUNT(*) AS total_users,
       SUM(CASE WHEN date(created_at, ?) = ? THEN 1 ELSE 0 END) AS users_today,
       SUM(CASE WHEN owned_count >= 10 THEN 1 ELSE 0 END) AS owned_10_plus,
       SUM(CASE WHEN total_duels >= 1 THEN 1 ELSE 0 END) AS duel_1_plus,
       SUM(CASE WHEN total_duels >= 3 THEN 1 ELSE 0 END) AS duel_3_plus,
       SUM(CASE WHEN oopbuy_uid IS NOT NULL AND oopbuy_uid != '' THEN 1 ELSE 0 END) AS oopbuy_bound,
       SUM(CASE WHEN oopbuy_uid IS NOT NULL AND oopbuy_is_new = 1 THEN 1 ELSE 0 END) AS oopbuy_new_reg,
       COALESCE(SUM(total_duels), 0) AS total_duels_sum,
       COALESCE(SUM(total_wins), 0) AS total_wins_sum,
       COALESCE(SUM(ref_count), 0) AS total_ref_qualified
     FROM users`
  )
    .bind(SITE_UTC_OFFSET, today)
    .first();

  // 统计月卡活跃数与已兑换 Oopbuy 券数（仅扫有权益变动的小子集）
  let passActiveCount = 0;
  let couponsIssued = 0;
  try {
    const { results: entRows } = await env.DB.prepare(
      `SELECT entitlements_json FROM users
       WHERE entitlements_json LIKE '%pass_until%' OR entitlements_json LIKE '%OPB-SHIP5%'`
    ).all();
    const nowMs = Date.now();
    for (const r of entRows || []) {
      try {
        const e = JSON.parse(r.entitlements_json || "{}");
        if (e.pass_until && Date.parse(e.pass_until) > nowMs) passActiveCount++;
        if (Array.isArray(e.oopbuy_coupons)) couponsIssued += e.oopbuy_coupons.length;
      } catch {}
    }
  } catch {}

  // 2. 社交裂变统计（群聊擂台 / 换卡 / 吐槽赠礼）
  const arenaStats = (await env.DB.prepare(
    `SELECT COUNT(*) AS total, COALESCE(SUM(challengers), 0) AS challengers,
            COALESCE(SUM(dethroned), 0) AS dethroned
     FROM shared_matches`
  ).first()) || { total: 0, challengers: 0, dethroned: 0 };

  const socialRows = (await env.DB.prepare(
    `SELECT kind, status, COUNT(*) AS cnt FROM social_links GROUP BY kind, status`
  ).all()).results || [];
  const socialSummary = { trade_open: 0, trade_claimed: 0, gift_open: 0, gift_claimed: 0 };
  for (const r of socialRows) {
    const key = `${r.kind}_${r.status}`;
    if (socialSummary[key] !== undefined) socialSummary[key] = Number(r.cnt) || 0;
  }

  // 3. 装壳编号、Webhook 回调、拉新漏斗总览
  const slabRow = (await env.DB.prepare(`SELECT seq FROM slab_counter WHERE id = 1`).first()) || { seq: 0 };

  let webhookSummary = { total: 0, order_paid: 0, mall_browsed: 0 };
  try {
    const whRows = (await env.DB.prepare(
      `SELECT event_type, COUNT(*) AS cnt FROM oopbuy_webhook_events GROUP BY event_type`
    ).all()).results || [];
    for (const r of whRows) {
      const c = Number(r.cnt) || 0;
      webhookSummary.total += c;
      if (r.event_type === "order.paid") webhookSummary.order_paid += c;
      if (r.event_type === "mall.browsed") webhookSummary.mall_browsed += c;
    }
  } catch {}

  let funnelSummary = { total: 0, duel_only: 0, reg_only: 0, qualified: 0 };
  let recentFunnel = [];
  try {
    const fRow = await env.DB.prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN duel_done = 1 AND oopbuy_new_registered = 0 THEN 1 ELSE 0 END) AS duel_only,
              SUM(CASE WHEN duel_done = 0 AND oopbuy_new_registered = 1 THEN 1 ELSE 0 END) AS reg_only,
              SUM(CASE WHEN qualified = 1 THEN 1 ELSE 0 END) AS qualified
       FROM referral_funnel`
    ).first();
    if (fRow) {
      funnelSummary = {
        total: Number(fRow.total) || 0,
        duel_only: Number(fRow.duel_only) || 0,
        reg_only: Number(fRow.reg_only) || 0,
        qualified: Number(fRow.qualified) || 0,
      };
    }
    recentFunnel = (await env.DB.prepare(
      `SELECT rf.invitee_tag, rf.duel_done, rf.oopbuy_new_registered, rf.qualified, rf.created_at,
              u.short_tag AS inviter_tag, u.oopbuy_name AS inviter_oopbuy
       FROM referral_funnel rf
       LEFT JOIN users u ON u.id = rf.inviter_id
       ORDER BY rf.created_at DESC LIMIT 15`
    ).all()).results || [];
  } catch {}

  // 4. 任务中心聚合统计
  let missionStats = [];
  try {
    missionStats = (await env.DB.prepare(
      `SELECT mission_id,
              SUM(CASE WHEN status = 'CLAIMABLE' THEN 1 ELSE 0 END) AS claimable_cnt,
              SUM(CASE WHEN status = 'CLAIMED' THEN 1 ELSE 0 END) AS claimed_cnt,
              SUM(CASE WHEN period_key = ? AND status = 'CLAIMED' THEN 1 ELSE 0 END) AS claimed_today
       FROM user_missions
       GROUP BY mission_id
       ORDER BY claimed_cnt DESC`
    )
      .bind(today)
      .all()).results || [];
  } catch {}

  // 5. 每日趋势（最近 N 天：新增游客 / Oopbuy 绑定 / 盲斗局数 / 有效拉新）
  const trendMap = new Map(dateList.map((d) => [d, { day: d, new_users: 0, oopbuy_binds: 0, duels: 0, qualified_refs: 0 }]));
  try {
    const uDaily = (await env.DB.prepare(
      `SELECT date(created_at, ?) AS day, COUNT(*) AS cnt
       FROM users WHERE created_at >= ? GROUP BY day`
    ).bind(SITE_UTC_OFFSET, startText).all()).results || [];
    for (const r of uDaily) if (trendMap.has(r.day)) trendMap.get(r.day).new_users = Number(r.cnt) || 0;

    const bDaily = (await env.DB.prepare(
      `SELECT date(oopbuy_bound_at, 'unixepoch', ?) AS day, COUNT(*) AS cnt
       FROM users WHERE oopbuy_bound_at >= ? GROUP BY day`
    ).bind(SITE_UTC_OFFSET, startTs).all()).results || [];
    for (const r of bDaily) if (trendMap.has(r.day)) trendMap.get(r.day).oopbuy_binds = Number(r.cnt) || 0;

    const dDaily = (await env.DB.prepare(
      `SELECT date(created_at, 'unixepoch', ?) AS day, COUNT(*) AS cnt
       FROM duel_history WHERE created_at >= ? GROUP BY day`
    ).bind(SITE_UTC_OFFSET, startTs).all()).results || [];
    for (const r of dDaily) if (trendMap.has(r.day)) trendMap.get(r.day).duels = Number(r.cnt) || 0;

    const rDaily = (await env.DB.prepare(
      `SELECT date(rewarded_at, 'unixepoch', ?) AS day, COUNT(*) AS cnt
       FROM referral_funnel WHERE qualified = 1 AND rewarded_at >= ? GROUP BY day`
    ).bind(SITE_UTC_OFFSET, startTs).all()).results || [];
    for (const r of rDaily) if (trendMap.has(r.day)) trendMap.get(r.day).qualified_refs = Number(r.cnt) || 0;
  } catch {}

  // 6. Top 10 拉新达人 & Top 10 热门群聊擂台
  const topInviters = (await env.DB.prepare(
    `SELECT short_tag, oopbuy_name, oopbuy_uid, ref_count, total_duels, owned_count
     FROM users WHERE ref_count > 0
     ORDER BY ref_count DESC, total_duels DESC LIMIT 10`
  ).all()).results || [];

  const topArenas = (await env.DB.prepare(
    `SELECT code, owner_tag, challengers, defended_wins, dethroned, dethroned_by, created_at
     FROM shared_matches
     ORDER BY challengers DESC, defended_wins DESC LIMIT 10`
  ).all()).results || [];

  // 7. V3.1 真券订单财务对账汇总（coupon_redemptions）与统一经济流水台账汇总（economy_ledger）
  let redemptionsSummary = { issued: 0, redeemed: 0, pending: 0, rolled_back: 0, refunded: 0, total_dust_spent: 0, by_sku: [] };
  try {
    const rRows = (await env.DB.prepare(
      `SELECT sku, status, COUNT(*) AS cnt, COALESCE(SUM(dust_cost), 0) AS dust_sum
       FROM coupon_redemptions
       GROUP BY sku, status`
    ).all()).results || [];
    const skuMap = new Map();
    for (const r of rRows) {
      const c = Number(r.cnt) || 0;
      const d = Number(r.dust_sum) || 0;
      const st = String(r.status || "").toUpperCase();
      if (st === "ISSUED") {
        redemptionsSummary.issued += c;
        redemptionsSummary.total_dust_spent += d;
      } else if (st === "REDEEMED") {
        redemptionsSummary.redeemed += c;
        redemptionsSummary.total_dust_spent += d;
      } else if (st === "PENDING") {
        redemptionsSummary.pending += c;
      } else if (st === "ROLLED_BACK") {
        redemptionsSummary.rolled_back += c;
      } else if (st === "REFUNDED") {
        redemptionsSummary.refunded += c;
      }
      if (!skuMap.has(r.sku)) skuMap.set(r.sku, { sku: r.sku, issued: 0, redeemed: 0, refunded: 0, rolled_back: 0, pending: 0, dust_spent: 0 });
      const entry = skuMap.get(r.sku);
      if (st === "ISSUED") {
        entry.issued += c;
        entry.dust_spent += d;
      } else if (st === "REDEEMED") {
        entry.redeemed += c;
        entry.dust_spent += d;
      } else if (st === "REFUNDED") entry.refunded += c;
      else if (st === "ROLLED_BACK") entry.rolled_back += c;
      else if (st === "PENDING") entry.pending += c;
    }
    redemptionsSummary.by_sku = Array.from(skuMap.values());
    const totalEffectiveIssued = redemptionsSummary.issued + redemptionsSummary.redeemed;
    if (totalEffectiveIssued > couponsIssued) couponsIssued = totalEffectiveIssued;
  } catch {}

  let ledgerSummary = [];
  try {
    ledgerSummary = (await env.DB.prepare(
      `SELECT resource, source, COUNT(*) AS tx_cnt, COALESCE(SUM(delta), 0) AS net_delta
       FROM economy_ledger
       WHERE created_at >= ?
       GROUP BY resource, source
       ORDER BY tx_cnt DESC
       LIMIT 30`
    )
      .bind(startTs)
      .all()).results || [];
  } catch {}

  // 8. V1.0 Phase 1 种子验证 5 大漏斗指标（首局进入 / 完赛 / 次局连开 / 分享 / D1 次留）
  let v1Funnel = {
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
  try {
    const fRows = (await env.DB.prepare(
      `SELECT anon_id, site_day, event_name, COUNT(*) AS cnt
       FROM funnel_events
       WHERE created_at >= ?
       GROUP BY anon_id, site_day, event_name`
    ).bind(startTs).all()).results || [];
    const byActor = new Map();
    for (const r of fRows) {
      const aid = String(r.anon_id || "");
      if (!aid) continue;
      if (!byActor.has(aid)) {
        byActor.set(aid, { opened: false, starts: 0, completes: 0, shares: 0, days: new Set(), firstCompleteDay: "" });
      }
      const st = byActor.get(aid);
      st.days.add(r.site_day);
      const cnt = Number(r.cnt) || 0;
      if (r.event_name === "page_open") st.opened = true;
      else if (r.event_name === "run_start") st.starts += cnt;
      else if (r.event_name === "run_complete") {
        st.completes += cnt;
        if (!st.firstCompleteDay || r.site_day < st.firstCompleteDay) st.firstCompleteDay = r.site_day;
      } else if (r.event_name === "share_export" || r.event_name === "trade_create") {
        st.shares += cnt;
      }
    }
    for (const st of byActor.values()) {
      if (st.opened || st.starts > 0) v1Funnel.visitors += 1;
      if (st.starts >= 1) v1Funnel.started_1st += 1;
      if (st.completes >= 1) v1Funnel.completed_1st += 1;
      if (st.completes >= 1 && st.starts >= 2) v1Funnel.started_2nd += 1;
      if (st.completes >= 1 && st.shares >= 1) v1Funnel.shared += 1;
      if (st.firstCompleteDay && [...st.days].some((d) => d > st.firstCompleteDay)) {
        v1Funnel.d1_retained += 1;
      }
    }
    const rate = (num, den) => (den > 0 ? Number(((num / den) * 100).toFixed(1)) : 0);
    v1Funnel.entry_rate = rate(v1Funnel.started_1st, v1Funnel.visitors);
    v1Funnel.completion_rate = rate(v1Funnel.completed_1st, v1Funnel.started_1st);
    v1Funnel.replay_rate = rate(v1Funnel.started_2nd, v1Funnel.completed_1st);
    v1Funnel.share_rate = rate(v1Funnel.shared, v1Funnel.completed_1st);
    v1Funnel.d1_retention = rate(v1Funnel.d1_retained, v1Funnel.completed_1st);
    const errRow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM client_errors WHERE created_at >= ?`).bind(startTs).first();
    v1Funnel.client_errors_recent = Number(errRow?.cnt || 0);
  } catch {}

  const totalUsers = Number(overview?.total_users) || 0;
  const pct = (n) => (totalUsers > 0 ? Number(((Number(n || 0) / totalUsers) * 100).toFixed(1)) : 0);

  const payload = {
    ok: true,
    generated_at: new Date().toISOString(),
    today,
    days,
    auth_mode: authMode,
    kpi: {
      total_users: totalUsers,
      users_today: Number(overview?.users_today) || 0,
      oopbuy_bound: Number(overview?.oopbuy_bound) || 0,
      oopbuy_new_reg: Number(overview?.oopbuy_new_reg) || 0,
      oopbuy_bind_rate: pct(overview?.oopbuy_bound),
      first_duel_rate: pct(overview?.duel_1_plus),
      duel_3_rate: pct(overview?.duel_3_plus),
      total_duels: Number(overview?.total_duels_sum) || 0,
      total_wins: Number(overview?.total_wins_sum) || 0,
      qualified_referrals: Number(overview?.total_ref_qualified) || 0,
      pass_active: passActiveCount,
      slabs_minted: Number(slabRow?.seq) || 0,
      coupons_issued: couponsIssued,
    },
    funnel: [
      { step: "visitors", label: "游客建档", count: totalUsers, pct: 100 },
      { step: "owned_10", label: "撬箱集满 ≥10 张", count: Number(overview?.owned_10_plus) || 0, pct: pct(overview?.owned_10_plus) },
      { step: "duel_1", label: "打完第 1 局盲斗", count: Number(overview?.duel_1_plus) || 0, pct: pct(overview?.duel_1_plus) },
      { step: "oopbuy_bind", label: "关联 / 注册 Oopbuy", count: Number(overview?.oopbuy_bound) || 0, pct: pct(overview?.oopbuy_bound) },
      { step: "duel_3", label: "深度活跃（≥3 局）", count: Number(overview?.duel_3_plus) || 0, pct: pct(overview?.duel_3_plus) },
    ],
    referral_funnel_summary: funnelSummary,
    recent_funnel: recentFunnel,
    social: {
      arenas_total: Number(arenaStats.total) || 0,
      arenas_challengers: Number(arenaStats.challengers) || 0,
      arenas_dethroned: Number(arenaStats.dethroned) || 0,
      ...socialSummary,
    },
    webhooks: webhookSummary,
    missions: missionStats,
    daily_trend: Array.from(trendMap.values()),
    top_inviters: topInviters,
    top_arenas: topArenas,
    redemptions_summary: redemptionsSummary,
    ledger_summary: ledgerSummary,
    v1_funnel: v1Funnel,
  };

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
