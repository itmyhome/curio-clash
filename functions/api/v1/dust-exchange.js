// POST /api/v1/dust-exchange —— 修复金粉（Curator Dust）兑换柜台：木箱 / 高闪红木箱 / 借调令 / 多梯度真实 Oopbuy 优惠券码池
import {
  buildClientProfile,
  buildSaveUserOptimisticStmt,
  isCouponRedemptionEnabled,
  jsonWithCookie,
  loadUserFromRequest,
  randomCode,
  saveUserOptimistic,
} from "./_auth.js";
import { siteDay, siteWeek } from "./_calendar.js";
import { MAX_BONUS_CRATES, getBonusCrates, grantBonusCrates, recordLedger } from "./_economy.js";

/**
 * 配置驱动的金粉兑换目录（全部为确定性兑换，严格限购防通胀）
 */
export const DUST_EXCHANGE_CATALOG = [
  {
    id: "free_crate",
    cost: 250,
    limit_period: "daily",
    limit_max: 3,
    requires_bind: false,
    icon: "📦",
    name_zh: "+1 免费木箱（5 张藏品）",
    name_en: "+1 Free Crate (5 Artifacts)",
    desc_zh: "立刻获得 1 个标准木箱，计入 40 箱 UR 保底进度。",
    desc_en: "Get 1 standard crate immediately (counts toward 40-crate UR pity).",
  },
  {
    id: "loan_permit",
    cost: 300,
    limit_period: "daily",
    limit_max: 2,
    requires_bind: false,
    icon: "🎫",
    name_zh: "+1 张 4/5 临门借调令",
    name_en: "+1 Exhibit 4/5 Loan Permit",
    desc_zh: "在「图鉴」任意 4/5 策展册免费发起明牌 3 选 1 补齐最后 1 张。",
    desc_en: "Use on any 4/5 Mini-Exhibit for deterministic 3-Pick-1 completion.",
  },
  {
    id: "oopbuy_coupon_1",
    cost: 300,
    limit_period: "weekly_c1",
    limit_max: 1,
    requires_bind: true,
    pool_sku: "oopbuy_coupon_1",
    value_en: "$1 QC / Mini Coupon",
    value_zh: "Oopbuy $1 质检/无门槛小额券",
    icon: "🎟️",
    name_zh: "Oopbuy $1 质检 / 小额破冰券",
    name_en: "Oopbuy $1 QC / Mini Coupon",
    desc_zh: "低门槛首日破冰福利！每周限兑 1 张（需关联 Oopbuy），优先从真实券码池原子发券。",
    desc_en: "Low-cost Day-1 reward! Weekly limit 1 (requires Oopbuy link), drawn from live coupon pool.",
  },
  {
    id: "mahogany_crate",
    cost: 800,
    limit_period: "daily",
    limit_max: 1,
    requires_bind: false,
    icon: "💎",
    name_zh: "+1 高闪红木箱（必出 SSR/UR）",
    name_en: "+1 Mahogany Crate (SSR/UR Guaranteed)",
    desc_zh: "第 5 格 85% SSR / 15% UR 高稀有度保底红木箱！",
    desc_en: "Slot 5 guarantees 85% SSR or 15% UR!",
  },
  {
    id: "oopbuy_coupon",
    cost: 1000,
    limit_period: "weekly_c5",
    limit_max: 1,
    requires_bind: true,
    pool_sku: "oopbuy_coupon_5",
    value_en: "$5 Shipping Off",
    value_zh: "Oopbuy $5 国际运费抵扣券",
    icon: "🏷️",
    name_zh: "Oopbuy $5 国际运费抵扣券",
    name_en: "Oopbuy $5 Shipping Coupon",
    desc_zh: "每周限兑 1 张（需先关联 Oopbuy 账号），优先从真实券码池发券，自动存入券包可一键复制。",
    desc_en: "Weekly limit 1 (requires linked Oopbuy account). Drawn from real coupon pool into your wallet.",
  },
];

const ITEM_MAP = new Map(DUST_EXCHANGE_CATALOG.map((x) => [x.id, x]));
// 兼容前端或外部传 oopbuy_coupon_5 别名
ITEM_MAP.set("oopbuy_coupon_5", ITEM_MAP.get("oopbuy_coupon"));

/**
 * CC-05：从 D1 真实券码池原子领取 1 枚未核销优惠码（防并发重复发放；严格区分库存为空 EMPTY 与数据库异常 DB_ERROR）
 */
async function claimFromCouponPool(env, sku, userId) {
  const nowSec = Math.floor(Date.now() / 1000);
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const candidate = await env.DB.prepare(
        `SELECT id, code FROM coupon_pool WHERE sku = ? AND claimed_by = '' ORDER BY id ASC LIMIT 1`
      )
        .bind(sku)
        .first();
      if (!candidate) return { status: "EMPTY" };
      const upd = await env.DB.prepare(
        `UPDATE coupon_pool SET claimed_by = ?, claimed_at = ? WHERE id = ? AND claimed_by = ''`
      )
        .bind(userId, nowSec, candidate.id)
        .run();
      if ((upd?.meta?.changes ?? 0) > 0) {
        return { status: "CLAIMED", id: candidate.id, code: candidate.code };
      }
    }
    return { status: "EMPTY" };
  } catch (err) {
    return { status: "DB_ERROR", error: err };
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const itemId = String(body.item_id || "").trim();
  const idempotencyKey = String(body.idempotency_key || request.headers.get("Idempotency-Key") || "")
    .trim()
    .slice(0, 64);
  const item = ITEM_MAP.get(itemId);
  if (!item) return jsonWithCookie({ error: "Unknown exchange item" }, 400);

  // 独立真券停发总开关：暂停新发真券，同时已发真券的核销与退款 Webhook 仍正常结算
  if (item.pool_sku && !isCouponRedemptionEnabled(env)) {
    return jsonWithCookie(
      {
        error: "Oopbuy coupon redemption is currently paused — in-game crates and loan permits remain available!",
        code: "COUPON_REDEMPTION_PAUSED",
      },
      503
    );
  }

  if (item.requires_bind && !user.oopbuy_uid) {
    return jsonWithCookie({ error: "Please link your Oopbuy account first to claim Oopbuy coupons" }, 400);
  }

  // V3.1 真券幂等防重放：若带 idempotency_key 且该单已 ISSUED，直接幂等返回原券单，绝不二次扣金粉或发重券
  if (item.pool_sku && idempotencyKey) {
    try {
      const existingOrder = await env.DB.prepare(
        `SELECT id, sku, code, dust_cost, status, created_at
         FROM coupon_redemptions
         WHERE user_id = ? AND idempotency_key = ? AND status = 'ISSUED'
         LIMIT 1`
      )
        .bind(user.id, idempotencyKey)
        .first();
      if (existingOrder) {
        return jsonWithCookie({
          ok: true,
          idempotent_replay: true,
          order_id: existingOrder.id,
          exchanged: item.id,
          cost: Number(existingOrder.dust_cost) || item.cost,
          coupon: {
            sku: existingOrder.sku,
            code: existingOrder.code,
            value: item.value_en,
            value_zh: item.value_zh,
            issued_at: siteDay(new Date((Number(existingOrder.created_at) || 0) * 1000)),
            oopbuy_uid: user.oopbuy_uid,
            status: "LIVE_POOL",
            order_id: existingOrder.id,
          },
          profile: await buildClientProfile(env, user),
        });
      }
    } catch {}
  }

  const today = user.crates_date;
  const week = siteWeek(today);
  if (user.ref_daily.day !== today) {
    user.ref_daily = { day: today, crate_rewards: 0, trades_used: 0, dust_exchanges: {} };
  }
  if (!user.ref_daily.dust_exchanges || typeof user.ref_daily.dust_exchanges !== "object") {
    user.ref_daily.dust_exchanges = {};
  }

  // 限购校验优先于余额校验，避免玩家攒够金粉后才发现本周期已兑满
  if (item.limit_period === "daily") {
    const used = Number(user.ref_daily.dust_exchanges[item.id]) || 0;
    if (used >= item.limit_max) {
      return jsonWithCookie({ error: `Daily limit reached for this item (${item.limit_max}/day)` }, 409);
    }
  } else if (item.limit_period === "weekly_c1") {
    if (user.entitlements.coupon1_week === week) {
      return jsonWithCookie({ error: "Weekly limit reached (1 $1 Oopbuy coupon per week)" }, 409);
    }
  } else if (item.limit_period === "weekly_c5") {
    if (user.entitlements.coupon_week === week) {
      return jsonWithCookie({ error: "Weekly limit reached (1 $5 Oopbuy coupon per week)" }, 409);
    }
  }

  if ((Number(user.dust) || 0) < item.cost) {
    return jsonWithCookie({ error: `Need ${item.cost} Curator Dust (you have ${user.dust})` }, 400);
  }

  // V3.1 P1 满仓防空扣：若永久奖励木箱仓库已满 60 箱，直接拦截，绝不扣金粉、绝不占日限购、绝不写假流水！
  if (item.id === "free_crate" && getBonusCrates(user) >= MAX_BONUS_CRATES) {
    return jsonWithCookie(
      {
        error: `Bonus crate storage is full (${MAX_BONUS_CRATES}/${MAX_BONUS_CRATES}). Open some crates before exchanging more!`,
        code: "BONUS_CRATES_FULL",
        max_bonus_crates: MAX_BONUS_CRATES,
      },
      409
    );
  }

  // V1.5.1 真券防脚本羊毛活跃度校验：挡住 2 分钟新建 0 对局白号，保障真实玩家券池库存
  const totalCheckins = Number(user.entitlements?.checkin?.total) || 0;
  if (item.id === "oopbuy_coupon_1") {
    const qualified1 = (Number(user.total_duels) || 0) >= 1 || totalCheckins >= 2 || (Number(user.owned_count) || 0) >= 25;
    if (!qualified1) {
      return jsonWithCookie(
        {
          error: "Anti-bot protection: Complete at least 1 Blind Duel (or reach 25+ artifacts / 2-day check-in) to unlock $1 Oopbuy coupon exchange!",
          code: "COUPON_ACTIVITY_REQUIRED",
        },
        403
      );
    }
  } else if (item.id === "oopbuy_coupon") {
    const qualified5 = (Number(user.total_duels) || 0) >= 3 || totalCheckins >= 3 || (Number(user.owned_count) || 0) >= 25;
    if (!qualified5) {
      return jsonWithCookie(
        {
          error: "Anti-bot protection: Complete at least 3 Blind Duels (or reach 25+ artifacts / 3-day check-in) to unlock $5 Oopbuy coupon exchange!",
          code: "COUPON_ACTIVITY_REQUIRED",
        },
        403
      );
    }
  }

  // CC-05 + V3.1 财务级发券对账：
  // 1. 先从真实券码池原子抢占 1 枚券码；
  // 2. 立即在 coupon_redemptions 写入 PENDING 订单记录；
  // 3. saveUserOptimistic 成功后将订单流转为 ISSUED，并写 economy_ledger；
  // 4. 若写用户失败，归还券池并把订单置为 ROLLED_BACK，保证每枚真券状态均可对账！
  let issuedCoupon = null;
  let claimedPoolId = null;
  let redemptionOrderId = null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (item.pool_sku) {
    const poolPick = await claimFromCouponPool(env, item.pool_sku, user.oopbuy_uid || user.id);
    if (poolPick.status === "DB_ERROR") {
      return jsonWithCookie(
        { error: "Coupon pool service unavailable — no Dust was deducted, please try again", code: "COUPON_DB_ERROR" },
        500
      );
    }
    if (poolPick.status === "CLAIMED") {
      claimedPoolId = poolPick.id;
      redemptionOrderId = `CRD-${randomCode(10)}`;
      try {
        await env.DB.prepare(
          `INSERT INTO coupon_redemptions (
            id, user_id, oopbuy_uid, sku, pool_id, code,
            dust_cost, status, period_key, idempotency_key, note, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, '', ?, ?)`
        )
          .bind(
            redemptionOrderId,
            user.id,
            user.oopbuy_uid || "",
            item.pool_sku,
            claimedPoolId,
            poolPick.code,
            item.cost,
            week,
            idempotencyKey || redemptionOrderId,
            nowSec,
            nowSec
          )
          .run();
      } catch (err) {
        // 订单表写库失败时立即释放券池，避免孤立预占
        await env.DB.prepare(`UPDATE coupon_pool SET claimed_by = '', claimed_at = 0 WHERE id = ?`)
          .bind(claimedPoolId)
          .run()
          .catch(() => {});
        return jsonWithCookie(
          { error: "Coupon order audit log unavailable — no Dust was deducted, please retry", code: "COUPON_ORDER_ERROR" },
          500
        );
      }
      issuedCoupon = {
        order_id: redemptionOrderId,
        sku: item.pool_sku,
        code: poolPick.code,
        value: item.value_en,
        value_zh: item.value_zh,
        issued_at: today,
        oopbuy_uid: user.oopbuy_uid,
        status: "LIVE_POOL",
      };
    } else {
      return jsonWithCookie(
        { error: "This batch of real Oopbuy coupons is sold out — restocking soon!", code: "COUPON_OUT_OF_STOCK" },
        409
      );
    }
  }

  // 记入限购计数
  if (item.limit_period === "daily") {
    user.ref_daily.dust_exchanges[item.id] = (Number(user.ref_daily.dust_exchanges[item.id]) || 0) + 1;
  } else if (item.limit_period === "weekly_c1") {
    user.entitlements.coupon1_week = week;
  } else if (item.limit_period === "weekly_c5") {
    user.entitlements.coupon_week = week;
  }

  // 扣减金粉并发放对应权益（V3.1：金粉换取的普通木箱记入永久 bonus_crates，跨日绝不蒸发）
  user.dust -= item.cost;

  let bonusCratesAdded = 0;
  if (item.id === "free_crate") {
    bonusCratesAdded = grantBonusCrates(user, 1);
  } else if (item.id === "loan_permit") {
    user.entitlements.loan_permits = (user.entitlements.loan_permits || 0) + 1;
  } else if (item.id === "mahogany_crate") {
    user.entitlements.mahogany_crates = (user.entitlements.mahogany_crates || 0) + 1;
  } else if (issuedCoupon) {
    const list = Array.isArray(user.entitlements.oopbuy_coupons) ? user.entitlements.oopbuy_coupons : [];
    list.unshift(issuedCoupon);
    user.entitlements.oopbuy_coupons = list.slice(0, 15);
  }

  // V3.1.2 P0 财务级事务内强校验原子提交：
  // - 将「乐观锁扣粉入包 (UPDATE users)」「订单置为 ISSUED」「写入经济流水 (economy_ledger)」合并进同一 D1 batch() 事务；
  // - orderIssuedStmt 在事务内校验本笔唯一 redemptionOrderId 已真正写入 users.entitlements_json 且 version === nextVer，
  //   若并发更新导致 users 匹配 0 行，则向 NOT NULL 字段 status 写 NULL，直接在 SQLite 事务内触发强回滚（绝不在提交后再检查行数！）；
  // - 任意一步报错或约束失败都会整批自动 ROLLBACK，随后释放券池并把订单置为 ROLLED_BACK。
  try {
    if (redemptionOrderId) {
      const { stmt: userStmt, nextVer } = buildSaveUserOptimisticStmt(env, user);
      const issuedAt = Math.floor(Date.now() / 1000);
      const orderIssuedStmt = env.DB.prepare(
        `UPDATE coupon_redemptions
         SET status = (
           SELECT CASE
             WHEN EXISTS (
               SELECT 1 FROM users
               WHERE id = ? AND version = ? AND instr(entitlements_json, ?) > 0
             ) THEN 'ISSUED'
             ELSE NULL
           END
         ),
         updated_at = ?
         WHERE id = ? AND status = 'PENDING'`
      ).bind(user.id, nextVer, redemptionOrderId, issuedAt, redemptionOrderId);

      const couponLedgerStmt = env.DB.prepare(
        `INSERT INTO economy_ledger (user_id, oopbuy_uid, resource, delta, source, ref_id, meta_json, created_at)
         VALUES (?, ?, 'dust', ?, 'dust_exchange', ?, ?, ?)`
      ).bind(
        user.id,
        user.oopbuy_uid || "",
        -item.cost,
        redemptionOrderId,
        JSON.stringify({ item_id: item.id, sku: item.pool_sku || "" }),
        issuedAt
      );

      const batchResults = await env.DB.batch([userStmt, orderIssuedStmt, couponLedgerStmt]);
      const userChanged = batchResults?.[0]?.meta?.changes ?? 0;
      const orderChanged = batchResults?.[1]?.meta?.changes ?? 0;
      if (userChanged === 0 || orderChanged === 0) {
        throw new Error("OPTIMISTIC_LOCK_CONFLICT");
      }
      user.version = nextVer;
    } else {
      await saveUserOptimistic(env, user);
    }
  } catch (e) {
    // 事务已整体回滚：归还预占的真实券码并把对账单标记为 ROLLED_BACK，绝不扣粉不漏券不产生伪 ISSUED！
    if (claimedPoolId) {
      try {
        await env.DB.prepare(`UPDATE coupon_pool SET claimed_by = '', claimed_at = 0 WHERE id = ?`).bind(claimedPoolId).run();
      } catch {}
    }
    if (redemptionOrderId) {
      try {
        await env.DB.prepare(
          `UPDATE coupon_redemptions SET status = 'ROLLED_BACK', note = ?, updated_at = ? WHERE id = ? AND status = 'PENDING'`
        )
          .bind(String(e?.message || "atomic commit failed").slice(0, 160), Math.floor(Date.now() / 1000), redemptionOrderId)
          .run();
      } catch {}
    }
    const errMsg = String(e?.message || "");
    const isConflict =
      errMsg.includes("OPTIMISTIC_LOCK_CONFLICT") ||
      errMsg.includes("coupon_redemptions.status") ||
      /NOT NULL constraint failed/i.test(errMsg);
    return jsonWithCookie(
      {
        error: isConflict
          ? "Concurrent exchange conflict — no Dust was deducted, please retry"
          : "Coupon order commit failed — rolled back safely, no Dust was deducted",
        code: isConflict ? "EXCHANGE_CONFLICT_RETRYABLE" : "COUPON_COMMIT_ROLLED_BACK",
      },
      isConflict ? 409 : 500
    );
  }

  // 非真券普通兑换项在此补记流水（真券流水已在上面的原子事务中同提交）
  if (!redemptionOrderId) {
    await recordLedger(env, {
      user,
      resource: "dust",
      delta: -item.cost,
      source: "dust_exchange",
      refId: item.id,
      meta: { item_id: item.id, sku: "" },
    });
  }
  if (item.id === "free_crate" && bonusCratesAdded > 0) {
    await recordLedger(env, { user, resource: "bonus_crates", delta: bonusCratesAdded, source: "dust_exchange", refId: item.id });
  } else if (item.id === "mahogany_crate") {
    await recordLedger(env, { user, resource: "mahogany_crates", delta: 1, source: "dust_exchange", refId: item.id });
  }

  return jsonWithCookie({
    ok: true,
    order_id: redemptionOrderId,
    exchanged: item.id,
    cost: item.cost,
    coupon: issuedCoupon,
    profile: await buildClientProfile(env, user),
  });
}
