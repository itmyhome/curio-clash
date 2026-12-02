// POST /api/v1/webhook/oopbuy —— Oopbuy 主站服务端回调接口（HMAC-SHA256 验签 + 事件号防重放 + 支持本地 Mock 演练首单）
import {
  buildClientProfile,
  isTestMockEnabled,
  jsonWithCookie,
  loadUserByOopbuyUid,
  loadUserFromRequest,
} from "../_auth.js";
import {
  getUserMissions,
  upsertMissionProgress,
  verifyOopbuyWebhook,
} from "../_oopbuy.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);

  const rawBody = await request.text();
  let body = {};
  try {
    body = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    return jsonWithCookie({ error: "Invalid JSON payload" }, 400);
  }

  let targetUser = null;
  let eventId = String(body.event_id || "").trim().slice(0, 80);
  let eventType = String(body.event_type || "").trim();

  // 生产模式：强制 HMAC-SHA256 验签 + 5 分钟时间窗校验
  if (env.OOPBUY_WEBHOOK_SECRET) {
    const ts = request.headers.get("X-Oopbuy-Timestamp") || "";
    const sig = request.headers.get("X-Oopbuy-Signature") || "";
    const check = await verifyOopbuyWebhook(env.OOPBUY_WEBHOOK_SECRET, ts, rawBody, sig);
    if (!check.ok) {
      return jsonWithCookie({ error: check.error }, 401);
    }
    const oopbuyUid = String(body.oopbuy_uid || "").trim();
    if (!oopbuyUid || !eventId || !eventType) {
      return jsonWithCookie({ error: "Missing oopbuy_uid, event_id, or event_type" }, 400);
    }
    targetUser = await loadUserByOopbuyUid(env, oopbuyUid);
    if (!targetUser) {
      return jsonWithCookie({ ok: true, ignored: "USER_NOT_LINKED" }, 200);
    }
  } else {
    // CC-01：缺少 OOPBUY_WEBHOOK_SECRET 时，仅在显式开启 ALLOW_TEST_MOCKS="1" 的隔离测试环境允许模拟回调；生产漏配密钥一律拒绝！
    if (!isTestMockEnabled(env)) {
      return jsonWithCookie(
        { error: "Webhook signature secret is not configured", code: "WEBHOOK_SECRET_REQUIRED" },
        503
      );
    }
    if (body.mock_simulate) {
      const currentUser = await loadUserFromRequest(request, env);
      if (!currentUser) return jsonWithCookie({ error: "Session required" }, 401);
      if (!currentUser.oopbuy_uid) {
        return jsonWithCookie({ error: "Please link your Oopbuy account before simulating an order" }, 400);
      }
      targetUser = currentUser;
      eventType = eventType || "order.paid";
      eventId = eventId || `mock_${eventType}_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
    } else if (body.oopbuy_uid && eventId && eventType) {
      // 本地集成测试也可直接按 oopbuy_uid 投递事件
      targetUser = await loadUserByOopbuyUid(env, String(body.oopbuy_uid));
      if (!targetUser) return jsonWithCookie({ ok: true, ignored: "USER_NOT_LINKED" }, 200);
    } else {
      return jsonWithCookie({ error: "Missing webhook parameters" }, 400);
    }
  }

  // V3.1 闭环：支持 Oopbuy 主站真券核销（coupon.redeemed）与退单退款（coupon.refunded）对账回调！
  if (eventType === "coupon.redeemed" || eventType === "coupon.refunded") {
    const couponCode = String(body.coupon_code || body.code || "").trim().slice(0, 64);
    if (!couponCode) {
      return jsonWithCookie({ error: "Missing coupon_code for coupon reconciliation event" }, 400);
    }
    const existingEv = await env.DB.prepare(
      `SELECT event_id FROM oopbuy_webhook_events WHERE event_id = ?`
    )
      .bind(eventId)
      .first();
    if (existingEv) {
      return jsonWithCookie({ ok: true, duplicate: true, event_id: eventId });
    }

    // 严格跳过曾回滚作废（ROLLED_BACK/PENDING）的历史草稿单，精准命中最新生效真券单！
    const orderRow = await env.DB.prepare(
      `SELECT id, user_id, oopbuy_uid, sku, code, dust_cost, status
       FROM coupon_redemptions
       WHERE code = ? AND status IN ('ISSUED', 'REDEEMED', 'REFUNDED')
       ORDER BY updated_at DESC, rowid DESC
       LIMIT 1`
    )
      .bind(couponCode)
      .first();
    if (!orderRow) {
      return jsonWithCookie({ ok: true, ignored: "COUPON_ORDER_NOT_FOUND", coupon_code: couponCode }, 200);
    }

    // 强校验账号归属：回调解析出的目标玩家必须与券单归属 user_id 严格一致，跨账号串单直接 403 拒绝（状态/余额/流水/事件表均零变动）
    if (!targetUser || orderRow.user_id !== targetUser.id) {
      return jsonWithCookie(
        {
          error: "Coupon order does not belong to the notified Oopbuy account",
          code: "COUPON_OWNER_MISMATCH",
          order_id: orderRow.id,
          coupon_code: couponCode,
        },
        403
      );
    }

    // 严格校验 restore_dust 为 JSON 布尔值，禁止 "false" 字符串等隐式真值误触发退粉！
    if (eventType === "coupon.refunded" && body.restore_dust !== undefined && typeof body.restore_dust !== "boolean") {
      return jsonWithCookie(
        { error: "restore_dust must be a JSON boolean (true or false)", code: "INVALID_RESTORE_DUST_TYPE" },
        400
      );
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const extOrderRef = String(body.order_id || body.reason || "").trim().slice(0, 90);
    const nextStatus = eventType === "coupon.redeemed" ? "REDEEMED" : "REFUNDED";
    const allowedFrom = eventType === "coupon.redeemed" ? ["ISSUED"] : ["ISSUED", "REDEEMED"];
    if (!allowedFrom.includes(String(orderRow.status || "").toUpperCase())) {
      return jsonWithCookie({
        ok: true,
        ignored: "ORDER_STATUS_UNCHANGED",
        order_id: orderRow.id,
        current_status: orderRow.status,
      });
    }

    // V3.1.2 P0 财务级单事务原子对账：
    // 1. note 带唯一 eventId 签名，insertEventStmt 在事务内以 NOT NULL 强校验 order 已真正流转（0 行命中直接 ROLLBACK）；
    // 2. 退粉采用相对增量 `SET dust = MAX(0, dust) + ?, version = version + 1 WHERE id = ?`，与玩家并发开箱/对战零冲突零失粉；
    // 3. economy_ledger 退款流水纳入同一 batch() 原子事务（且通过 `(SELECT id FROM users WHERE id = ?)` 校验用户存在），
    //    流水写库失败将回滚整笔退款与事件去重表并返回 500，等待主站重试，绝不出现“订单已 REFUNDED 但未退粉/缺流水”！
    const refundAmount = Math.max(0, Math.floor(Number(orderRow.dust_cost) || 0));
    const shouldRestoreDust = eventType === "coupon.refunded" && body.restore_dust === true && refundAmount > 0;
    const noteStamp = `${eventType}:${eventId}${extOrderRef ? `:${extOrderRef}` : ""}`.slice(0, 160);
    const uidForEvent = orderRow.oopbuy_uid || targetUser?.oopbuy_uid || orderRow.user_id || "";

    const updateOrderStmt =
      eventType === "coupon.redeemed"
        ? env.DB.prepare(
            `UPDATE coupon_redemptions SET status = 'REDEEMED', note = ?, updated_at = ? WHERE id = ? AND user_id = ? AND status = 'ISSUED'`
          ).bind(noteStamp, nowSec, orderRow.id, targetUser.id)
        : env.DB.prepare(
            `UPDATE coupon_redemptions SET status = 'REFUNDED', note = ?, updated_at = ? WHERE id = ? AND user_id = ? AND status IN ('ISSUED', 'REDEEMED')`
          ).bind(noteStamp, nowSec, orderRow.id, targetUser.id);

    const insertEventStmt = env.DB.prepare(
      `INSERT INTO oopbuy_webhook_events (event_id, oopbuy_uid, event_type, payload_json, created_at)
       VALUES (
         ?,
         (SELECT CASE
            WHEN EXISTS (
              SELECT 1 FROM coupon_redemptions WHERE id = ? AND status = ? AND note = ?
            ) THEN ?
            ELSE NULL
          END),
         ?, ?, ?
       )`
    ).bind(eventId, orderRow.id, nextStatus, noteStamp, uidForEvent, eventType, rawBody.slice(0, 2000), nowSec);

    const stmts = [updateOrderStmt, insertEventStmt];
    if (shouldRestoreDust) {
      const refundDustStmt = env.DB.prepare(
        `UPDATE users
         SET dust = MAX(0, dust) + ?, version = version + 1, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      ).bind(refundAmount, orderRow.user_id);

      const refundLedgerStmt = env.DB.prepare(
        `INSERT INTO economy_ledger (user_id, oopbuy_uid, resource, delta, source, ref_id, meta_json, created_at)
         VALUES (
           (SELECT id FROM users WHERE id = ?),
           ?, 'dust', ?, 'coupon_refund', ?, ?, ?
         )`
      ).bind(
        orderRow.user_id,
        orderRow.oopbuy_uid || "",
        refundAmount,
        orderRow.id,
        JSON.stringify({ coupon_code: couponCode, event_id: eventId }),
        nowSec
      );
      stmts.push(refundDustStmt, refundLedgerStmt);
    }

    try {
      await env.DB.batch(stmts);
    } catch (err) {
      const msg = String(err?.message || "");
      // 并发重复投递同一 event_id 命中主键冲突时幂等返回 duplicate: true
      if (/UNIQUE constraint failed: oopbuy_webhook_events\.event_id/i.test(msg)) {
        return jsonWithCookie({ ok: true, duplicate: true, event_id: eventId });
      }
      const isStateConflict = /oopbuy_webhook_events\.oopbuy_uid/i.test(msg);
      return jsonWithCookie(
        {
          error: isStateConflict
            ? "Coupon order state changed concurrently, please retry"
            : "Coupon reconciliation transaction rolled back, please retry",
          code: isStateConflict ? "COUPON_RECONCILE_CONFLICT" : "COUPON_RECONCILE_FAILED",
        },
        isStateConflict ? 409 : 500
      );
    }

    return jsonWithCookie({
      ok: true,
      event_id: eventId,
      event_type: eventType,
      order_id: orderRow.id,
      coupon_code: couponCode,
      status: nextStatus,
      dust_restored: shouldRestoreDust ? refundAmount : 0,
    });
  }

  // 校验支持的任务事件类型
  let updatedMission = null;
  if (eventType === "order.paid") {
    updatedMission = "daily_first_order";
  } else if (eventType === "parcel.shipped") {
    updatedMission = "daily_parcel_shipped";
  } else if (eventType === "mall.browsed") {
    updatedMission = "daily_browse_mall";
  } else {
    return jsonWithCookie({ ok: true, ignored: `UNSUPPORTED_EVENT:${eventType}` });
  }

  // CC-04：先查去重表；若尚未记录，必须先推进任务进度成功后再写入去重记录（防止任务写入失败后重投被当成重复事件吞掉！）
  const existingEv = await env.DB.prepare(
    `SELECT event_id FROM oopbuy_webhook_events WHERE event_id = ?`
  )
    .bind(eventId)
    .first();

  if (existingEv) {
    return jsonWithCookie({ ok: true, duplicate: true, event_id: eventId });
  }

  try {
    await upsertMissionProgress(env, targetUser.id, updatedMission, 1, "CLAIMABLE", targetUser.crates_date);
  } catch (err) {
    return jsonWithCookie(
      { error: "Failed to persist mission progress — please retry webhook delivery", code: "WEBHOOK_PROGRESS_FAILED" },
      500
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const ins = await env.DB.prepare(
    `INSERT OR IGNORE INTO oopbuy_webhook_events (event_id, oopbuy_uid, event_type, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(eventId, targetUser.oopbuy_uid || targetUser.id, eventType, rawBody.slice(0, 2000), nowSec)
    .run();

  if ((ins?.meta?.changes ?? 0) === 0) {
    return jsonWithCookie({ ok: true, duplicate: true, event_id: eventId });
  }

  const missions = await getUserMissions(env, targetUser);
  return jsonWithCookie({
    ok: true,
    event_id: eventId,
    event_type: eventType,
    updated_mission: updatedMission,
    missions,
    profile: await buildClientProfile(env, targetUser),
  });
}
