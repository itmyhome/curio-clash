// POST /api/v1/telemetry —— Phase 1 种子验证 5 大漏斗埋点 & 前端全局异常轻量接收端点
// 严格白名单事件名 + 字段长度截断，防脏数据与存储放大
import { jsonWithCookie, loadUserFromRequest } from "./_auth.js";
import { siteDay } from "./_calendar.js";

const ALLOWED_EVENTS = new Set([
  "page_open",
  "run_start",
  "run_complete",
  "share_export",
  "trade_create",
  "client_error",
]);

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ ok: false, error: "Database not configured" }, 500);

  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonWithCookie({ ok: false, error: "Invalid JSON" }, 400);
  }

  const eventName = String(body.event || "").trim().slice(0, 32);
  if (!ALLOWED_EVENTS.has(eventName)) {
    return jsonWithCookie({ ok: false, error: "Unsupported telemetry event" }, 400);
  }

  const user = await loadUserFromRequest(request, env).catch(() => null);
  const userId = user?.id || "";
  const anonId = String(body.anon_id || userId || "anon").trim().slice(0, 48);
  const mode = String(body.mode || "").trim().slice(0, 32);
  const today = siteDay();
  const nowSec = Math.floor(Date.now() / 1000);

  try {
    if (eventName === "client_error") {
      const m = body.meta && typeof body.meta === "object" ? body.meta : {};
      await env.DB.prepare(
        `INSERT INTO client_errors (user_id, anon_id, site_day, kind, mode, message, stack, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          userId,
          anonId,
          today,
          String(m.kind || "error").slice(0, 24),
          mode,
          String(m.message || "").slice(0, 260),
          String(m.stack || "").slice(0, 420),
          nowSec
        )
        .run();
    } else {
      const safeMeta = body.meta && typeof body.meta === "object"
        ? JSON.stringify(body.meta).slice(0, 400)
        : "{}";
      await env.DB.prepare(
        `INSERT INTO funnel_events (user_id, anon_id, site_day, event_name, mode, meta_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(userId, anonId, today, eventName, mode, safeMeta, nowSec)
        .run();
    }
    return jsonWithCookie({ ok: true, event: eventName, site_day: today });
  } catch (err) {
    return jsonWithCookie({ ok: false, error: `Telemetry write failed: ${err?.message || err}` }, 500);
  }
}
