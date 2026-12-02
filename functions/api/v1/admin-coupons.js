// GET/POST /api/v1/admin-coupons —— 受 ADMIN_KEY 保护的 Oopbuy 真实优惠券码池监控与批量导入接口
import { isTestMockEnabled, jsonWithCookie } from "./_auth.js";

const VALID_SKUS = new Set(["oopbuy_coupon_1", "oopbuy_coupon_5"]);

function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function checkAdminAuth(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const provided = auth.startsWith("Bearer ")
    ? auth.slice(7).trim()
    : (request.headers.get("X-Admin-Key") || "").trim();
  // CC-01：缺少 ADMIN_KEY 时一律拒绝
  const prodKey = String(env.ADMIN_KEY || "").trim();
  if (!prodKey || !provided) return false;
  return timingSafeEqualStr(provided, prodKey);
}

async function queryPoolSummary(env) {
  const { results: stats } = await env.DB.prepare(
    `SELECT sku,
            COUNT(*) AS total,
            SUM(CASE WHEN claimed_by = '' THEN 1 ELSE 0 END) AS available,
            SUM(CASE WHEN claimed_by != '' THEN 1 ELSE 0 END) AS claimed
     FROM coupon_pool
     GROUP BY sku`
  ).all();

  const { results: recent } = await env.DB.prepare(
    `SELECT sku, code, claimed_by, claimed_at
     FROM coupon_pool
     WHERE claimed_by != ''
     ORDER BY claimed_at DESC
     LIMIT 15`
  ).all();

  const map = {
    oopbuy_coupon_1: { sku: "oopbuy_coupon_1", label: "Oopbuy $1 质检/无门槛小额券 (300金粉)", total: 0, available: 0, claimed: 0 },
    oopbuy_coupon_5: { sku: "oopbuy_coupon_5", label: "Oopbuy $5 国际运费抵扣券 (1000金粉)", total: 0, available: 0, claimed: 0 },
  };
  for (const r of stats || []) {
    if (map[r.sku]) {
      map[r.sku].total = Number(r.total) || 0;
      map[r.sku].available = Number(r.available) || 0;
      map[r.sku].claimed = Number(r.claimed) || 0;
    }
  }
  return {
    strict_mode: String(env.STRICT_COUPON_POOL || "0") === "1",
    pools: Object.values(map),
    recent_claims: recent || [],
  };
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  if (!checkAdminAuth(request, env)) return jsonWithCookie({ error: "Unauthorized" }, 401);
  return jsonWithCookie({ ok: true, ...(await queryPoolSummary(env)) });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  if (!checkAdminAuth(request, env)) return jsonWithCookie({ error: "Unauthorized" }, 401);

  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonWithCookie({ error: "Invalid JSON body" }, 400);
  }

  const sku = String(body.sku || "").trim();
  if (!VALID_SKUS.has(sku)) {
    return jsonWithCookie({ error: "Invalid coupon sku (use oopbuy_coupon_1 or oopbuy_coupon_5)" }, 400);
  }

  // 支持按换行、逗号或空格批量粘贴优惠码，单次上限 1000 条并自动去重
  const rawList = Array.isArray(body.codes)
    ? body.codes
    : String(body.codes_text || "").split(/[\r\n,;\s]+/);

  const validList = rawList
    .map((s) => String(s || "").trim().slice(0, 64))
    .filter((s) => s.length >= 4);
  const cleanCodes = [...new Set(validList)].slice(0, 1000);
  const inBatchDupes = Math.max(0, validList.length - cleanCodes.length);

  if (!cleanCodes.length) {
    return jsonWithCookie({ error: "No valid coupon codes found (min 4 chars each)" }, 400);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  let inserted = 0;
  let skipped = inBatchDupes;

  for (const code of cleanCodes) {
    const res = await env.DB.prepare(
      `INSERT OR IGNORE INTO coupon_pool (sku, code, claimed_by, claimed_at, created_at) VALUES (?, ?, '', 0, ?)`
    )
      .bind(sku, code, nowSec)
      .run();
    if ((res?.meta?.changes ?? 0) > 0) inserted++;
    else skipped++;
  }

  return jsonWithCookie({
    ok: true,
    sku,
    inserted,
    skipped_duplicates: skipped,
    ...(await queryPoolSummary(env)),
  });
}
