// V1.0 免登录同站 HttpOnly Cookie + 12 位 Crockford Base32 恢复码 + D1 单行乐观锁 CRUD
import {
  emptyBitmap,
  toUint8Array,
  countBits,
  ownedIds,
  getCard,
  computeExhibitProgress,
  computeMuseumHalls,
  computeEraTimeline,
  buildCratePoolsSummary,
  CRATE_ODDS,
} from "./_catalog.js";
import { buildCheckinProfile } from "./_checkin_config.js";
import { buildBlitzProfile } from "./_blitz_config.js";
import { buildGauntletProfile } from "./_gauntlet_config.js";
import { buildBossProfile } from "./_boss_config.js";
import { buildCupProfile } from "./_cup_config.js";
import { buildBalatroProfile } from "./_balatro_config.js";
import { buildArcadePassState } from "./_arcade_pass.js";
import { getEditionMode, resolveEditionFeatures } from "./_features.js";
import { DAY_MS, daysBetweenSiteDays, siteDay, siteDayStartMs, siteWeek } from "./_calendar.js";

const COOKIE_NAME = "curio_sid";
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // 排除易混淆字母 I, L, O, U
const SHORT_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function randomCode(len, alphabet = SHORT_ALPHABET) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export function generateRecoveryCode() {
  const raw = randomCode(12, CROCKFORD);
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function normalizeRecoveryCode(input) {
  const clean = String(input || "")
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0");
  if (clean.length !== 12) return null;
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
}

export function randomTokenHex(bytesLen = 24) {
  const b = new Uint8Array(bytesLen);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(str)));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function bytesToB64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64UrlToBytes(b64u) {
  const b64 = b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

/**
 * UTF-8 安全的 HMAC-SHA256 签名令牌（支持任意中文、破折号、特殊拉丁字符，绝不触发 btoa InvalidCharacterError）
 */
export async function signJsonToken(obj, secret) {
  const payload = bytesToB64Url(new TextEncoder().encode(JSON.stringify(obj)));
  const key = await hmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
  return `${payload}.${bytesToB64Url(sig)}`;
}

export async function verifyJsonToken(token, secret) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  const [payload, sigB64] = parts;
  try {
    const key = await hmacKey(secret);
    const ok = await crypto.subtle.verify("HMAC", key, b64UrlToBytes(sigB64), new TextEncoder().encode(payload));
    if (!ok) return null;
    return JSON.parse(new TextDecoder().decode(b64UrlToBytes(payload)));
  } catch {
    return null;
  }
}

export async function getDailyIpHash(request, secret) {
  const ip =
    request.headers.get("CF-Connecting-IP") ||
    (request.headers.get("X-Forwarded-For") || "").split(",")[0].trim() ||
    "127.0.0.1";
  return sha256Hex(`${ip}|${siteDay()}|${secret}`);
}

export function parseCookies(request) {
  const raw = request.headers.get("Cookie") || "";
  const map = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return map;
}

export function makeSessionCookie(token, request, clear = false) {
  const isHttps = (request.url || "").startsWith("https://");
  const attrs = [
    `${COOKIE_NAME}=${clear ? "" : encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    clear ? "Max-Age=0" : "Max-Age=31536000",
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export function jsonWithCookie(data, status = 200, cookieHeader = null) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (cookieHeader) headers["Set-Cookie"] = cookieHeader;
  return new Response(JSON.stringify(data), { status, headers });
}

function safeJson(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
}

export function isPassActive(entitlements, now = new Date()) {
  if (!entitlements || !entitlements.pass_until) return false;
  return Date.parse(entitlements.pass_until) > now.getTime();
}

/**
 * CC-01 生产与测试隔离统一开关：
 * - isTestMockEnabled：默认关闭（生产环境绝不开放任何模拟发权、无密回调或开发后门），仅在隔离测试环境显式设置 ALLOW_TEST_MOCKS="1" 时开启
 * - isPaidShopEnabled：前后端统一读取 PAID_SHOP_ENABLED="1"，默认关闭
 */
export function isTestMockEnabled(env) {
  return String(env?.ALLOW_TEST_MOCKS ?? "0") === "1";
}

export function isPaidShopEnabled(env) {
  return String(env?.PAID_SHOP_ENABLED ?? "0") === "1";
}

/**
 * 纯玩法上线与 Oopbuy 联运解耦开关：
 * - isOopbuyIntegrationEnabled：默认开启；生产纯玩法对外上线时设为 OOPBUY_INTEGRATION_ENABLED="0" 即可隐藏未开放的主站入口与任务
 * - isCouponRedemptionEnabled：独立真券发券开关；设为 COUPON_REDEMPTION_ENABLED="0" 可立即暂停新发真券，
 *   同时已发真券的核销（coupon.redeemed）与退款（coupon.refunded）回调继续正常工作！
 */
export function isOopbuyIntegrationEnabled(env) {
  if (getEditionMode(env) === "indie_v1") {
    return String(env?.OOPBUY_INTEGRATION_ENABLED ?? "0") === "1";
  }
  return String(env?.OOPBUY_INTEGRATION_ENABLED ?? "1") !== "0";
}

export function isCouponRedemptionEnabled(env) {
  if (!isOopbuyIntegrationEnabled(env)) return false;
  return String(env?.COUPON_REDEMPTION_ENABLED ?? "1") !== "0";
}

export function hydrateUserRow(row) {
  const bitmap = toUint8Array(row.bitmap);
  const showcase = safeJson(row.showcase_json, { active: 0, slots: [[]] });
  if (!Array.isArray(showcase.slots) || !showcase.slots.length) showcase.slots = [[]];
  const entitlements = safeJson(row.entitlements_json, {});
  return {
    ...row,
    oopbuy_uid: row.oopbuy_uid || null,
    oopbuy_internal_uid: row.oopbuy_internal_uid || "",
    oopbuy_name: row.oopbuy_name || "",
    oopbuy_email: row.oopbuy_email || "",
    oopbuy_avatar: row.oopbuy_avatar || "",
    oopbuy_is_new: Number(row.oopbuy_is_new) || 0,
    oopbuy_bound_at: Number(row.oopbuy_bound_at) || 0,
    bitmap,
    showcase,
    slabs: safeJson(row.slabs_json, {}),
    dup_tray: safeJson(row.dup_tray_json, []),
    provenance: safeJson(row.provenance_json, {}),
    entitlements: {
      pass_until: entitlements.pass_until || null,
      stamps_unlocked: Boolean(entitlements.stamps_unlocked),
      receipt_skins: Array.isArray(entitlements.receipt_skins) ? entitlements.receipt_skins : ["default"],
      deck_slots: Math.max(1, Number(entitlements.deck_slots) || 1),
      loan_permits: Math.max(0, Number(entitlements.loan_permits) || 0),
      streak_shields: Math.max(0, Number(entitlements.streak_shields) || 0),
      rematch_tickets: Math.max(0, Number(entitlements.rematch_tickets) || 0),
      weekly_pick_week: entitlements.weekly_pick_week || "",
      weekly_shield_week: entitlements.weekly_shield_week || "",
      first_slab_used: Boolean(entitlements.first_slab_used),
      mahogany_crates: Math.max(0, Number(entitlements.mahogany_crates) || 0),
      gallery_theme: entitlements.gallery_theme || "midnight",
      gallery_themes: Array.isArray(entitlements.gallery_themes) ? entitlements.gallery_themes : ["midnight"],
      oopbuy_coupons: Array.isArray(entitlements.oopbuy_coupons) ? entitlements.oopbuy_coupons : [],
      coupon_week: entitlements.coupon_week || "",
      coupon1_week: entitlements.coupon1_week || "",
      checkin: entitlements.checkin && typeof entitlements.checkin === "object"
        ? {
            cycle_day: Math.min(7, Math.max(0, Number(entitlements.checkin.cycle_day) || 0)),
            total: Math.max(0, Number(entitlements.checkin.total) || 0),
            last_day: String(entitlements.checkin.last_day || ""),
          }
        : { cycle_day: 0, total: 0, last_day: "" },
      blitz: entitlements.blitz && typeof entitlements.blitz === "object"
        ? {
            day: String(entitlements.blitz.day || ""),
            runs_used: Math.max(0, Number(entitlements.blitz.runs_used) || 0),
            daily_dust: Math.max(0, Number(entitlements.blitz.daily_dust) || 0),
            best_streak: Math.max(0, Number(entitlements.blitz.best_streak) || 0),
            free_best_streak: Math.max(0, Number(entitlements.blitz.free_best_streak) || 0),
            total_correct: Math.max(0, Number(entitlements.blitz.total_correct) || 0),
            total_dust_won: Math.max(0, Number(entitlements.blitz.total_dust_won) || 0),
            crate5_claimed: Boolean(entitlements.blitz.crate5_claimed),
            mah10_claimed: Boolean(entitlements.blitz.mah10_claimed),
            active_run_id: String(entitlements.blitz.active_run_id || ""),
            active_run_ranked: Boolean(entitlements.blitz.active_run_ranked),
            active_step: Math.max(0, Number(entitlements.blitz.active_step) || 0),
            active_q: entitlements.blitz.active_q && typeof entitlements.blitz.active_q === "object" ? entitlements.blitz.active_q : null,
          }
        : { day: "", runs_used: 0, daily_dust: 0, best_streak: 0, total_correct: 0, total_dust_won: 0, crate5_claimed: false, mah10_claimed: false, active_run_id: "", active_step: 0, active_q: null },
      bonus_crates: Math.max(0, Number(entitlements.bonus_crates) || 0),
      guest_asset_merges: Math.max(0, Number(entitlements.guest_asset_merges) || 0),
      merged_guests: Array.isArray(entitlements.merged_guests) ? entitlements.merged_guests : [],
      social_escrow: entitlements.social_escrow && typeof entitlements.social_escrow === "object" ? entitlements.social_escrow : {},
      gauntlet: entitlements.gauntlet && typeof entitlements.gauntlet === "object"
        ? {
            week: String(entitlements.gauntlet.week || ""),
            day: String(entitlements.gauntlet.day || ""),
            best_floor: Math.max(0, Number(entitlements.gauntlet.best_floor) || 0),
            total_clears: Math.max(0, Number(entitlements.gauntlet.total_clears) || 0),
            weekly_clears: Math.max(0, Number(entitlements.gauntlet.weekly_clears) || 0),
            daily_dust: Math.max(0, Number(entitlements.gauntlet.daily_dust) || 0),
            active_run: entitlements.gauntlet.active_run && typeof entitlements.gauntlet.active_run === "object" ? entitlements.gauntlet.active_run : null,
          }
        : { week: "", day: "", best_floor: 0, total_clears: 0, weekly_clears: 0, daily_dust: 0, active_run: null },
      boss: entitlements.boss && typeof entitlements.boss === "object"
        ? entitlements.boss
        : { day: "", attacks: 0, damage_today: 0, total_damage: 0, boss_kills_claimed: 0, claimed_ms: [], kill_claimed: false },
      cup: entitlements.cup && typeof entitlements.cup === "object"
        ? entitlements.cup
        : { week: "", day: "", plays_today: 0, wins_week: 0, milestone_claimed: false },
      balatro: entitlements.balatro && typeof entitlements.balatro === "object"
        ? entitlements.balatro
        : { day: "", daily_dust: 0, best_score: 0, best_hand_score: 0, best_ante: 0, total_clears: 0, total_runs: 0, weekly_clear_week: "", active_run: null },
      halls_claimed: entitlements.halls_claimed && typeof entitlements.halls_claimed === "object"
        ? entitlements.halls_claimed
        : {},
      wishlist: Array.isArray(entitlements.wishlist)
        ? entitlements.wishlist.map(Number).filter((x) => Number.isInteger(x))
        : [],
      peggle: entitlements.peggle && typeof entitlements.peggle === "object"
        ? entitlements.peggle
        : { day: "", daily_dust: 0, daily_crate3_day: "", weekly_mah5_week: "", best_score: 0, best_stage: 0, total_clears: 0, active_stage: null },
      arcade: entitlements.arcade && typeof entitlements.arcade === "object"
        ? entitlements.arcade
        : { day: "", daily_dust: 0, daily_crate_day: "", weekly_mah_week: "", best_suika: 0, best_suika_tier: 0, best_survivors: 0, survivors_boss_kills: 0, best_tower: 0, best_tower_score: 0, active_run: null },
    },
    ref_daily: safeJson(row.ref_daily_json, {}),
  };
}

/**
 * 跨天懒刷新每日免费木箱、月卡确定性每日 +150 金粉与每周连胜护盾
 */
export function applyDailyRefresh(user, now = new Date()) {
  const today = siteDay(now);
  const week = siteWeek(today);
  const passOn = isPassActive(user.entitlements, now);
  let dirty = false;

  if (user.crates_date !== today) {
    const gap = Math.min(3, Math.max(1, daysBetweenSiteDays(user.crates_date, today)));
    const maxBank = passOn ? 18 : 6; // 普通每日免费配额上限 6 箱，月卡支持 3 天离线囤积最多 18 箱
    const addCrates = passOn ? gap * 4 : 4;
    const prevFree = Math.max(0, Number(user.crates_free) || 0);
    // V3.1 资产保全：若旧存档在 crates_free 里囤有超过日上限的奖励/购买箱，跨天前自动无损转入永久 bonus_crates，绝不倒扣！
    if (prevFree > maxBank) {
      const overflow = prevFree - maxBank;
      user.entitlements.bonus_crates = Math.min(60, Math.max(0, Number(user.entitlements.bonus_crates) || 0) + overflow);
      user.crates_free = maxBank;
    } else {
      user.crates_free = Math.min(maxBank, prevFree + addCrates);
    }
    user.duels_today = 0;
    user.duel_crate_claimed = 0;
    user.crates_date = today;
    // 月卡确定性每日 +150 修复金粉（不送付费随机箱！）
    if (passOn) {
      user.dust += 150;
    }
    dirty = true;
  }

  if (passOn && user.entitlements.weekly_shield_week !== week) {
    user.entitlements.streak_shields = Math.max(user.entitlements.streak_shields, 2);
    user.entitlements.weekly_shield_week = week;
    dirty = true;
  }

  if (user.ref_daily.day !== today) {
    user.ref_daily = { day: today, crate_rewards: 0, trades_used: 0, duel_dust_today: 0, activity_dust_today: 0, dust_exchanges: {} };
    dirty = true;
  }

  return dirty;
}

export async function createNewUser(env, refCodeInput = "") {
  const id = crypto.randomUUID();
  const shortTag = `#${randomCode(4)}`;
  const cookieToken = randomTokenHex(24);
  const cookieHash = await sha256Hex(cookieToken);
  const recoveryCode = generateRecoveryCode();
  const recoveryHash = await sha256Hex(recoveryCode);
  const refCode = randomCode(7);
  const today = siteDay();
  const bitmap = emptyBitmap();

  // 解析合法邀请人（存在才绑定）
  let refBy = "";
  if (refCodeInput && typeof refCodeInput === "string") {
    const cleanRef = refCodeInput.trim().toUpperCase().slice(0, 12);
    if (cleanRef) {
      const inv = await env.DB.prepare(`SELECT id FROM users WHERE ref_code = ?`).bind(cleanRef).first();
      if (inv && inv.id) refBy = inv.id;
    }
  }

  const initShowcase = JSON.stringify({ active: 0, slots: [[]] });
  const initEnt = JSON.stringify({
    pass_until: null,
    stamps_unlocked: false,
    receipt_skins: ["default"],
    deck_slots: 1,
    loan_permits: 0,
    streak_shields: 0,
    rematch_tickets: 0,
    weekly_pick_week: "",
    weekly_shield_week: "",
    first_slab_used: false,
    mahogany_crates: 0,
    gallery_theme: "midnight",
    gallery_themes: ["midnight"],
  });
  const initDaily = JSON.stringify({ day: today, crate_rewards: 0, trades_used: 0 });

  await env.DB.prepare(
    `INSERT INTO users (
      id, short_tag, cookie_hash, recovery_hash, bitmap, owned_count,
      dust, crates_free, crates_date, pity_ur, duels_today, duel_crate_claimed,
      showcase_json, slabs_json, dup_tray_json, provenance_json, entitlements_json,
      ref_code, ref_by, ref_daily_json, version
    ) VALUES (?, ?, ?, ?, ?, 0, 60, 4, ?, 0, 0, 0, ?, '{}', '[]', '{}', ?, ?, ?, ?, 1)`
  )
    .bind(
      id, shortTag, cookieHash, recoveryHash, bitmap, today,
      initShowcase, initEnt, refCode, refBy, initDaily
    )
    .run();

  const row = await env.DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(id).first();
  return { user: hydrateUserRow(row), cookieToken, recoveryCode };
}

export async function loadUserFromRequest(request, env) {
  const cookies = parseCookies(request);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  const hash = await sha256Hex(token);
  const row = await env.DB.prepare(`SELECT * FROM users WHERE cookie_hash = ?`).bind(hash).first();
  if (!row) return null;
  const user = hydrateUserRow(row);
  if (applyDailyRefresh(user)) {
    await saveUserOptimistic(env, user);
  }
  return user;
}

export async function loadUserById(env, userId) {
  const row = await env.DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(userId).first();
  if (!row) return null;
  const user = hydrateUserRow(row);
  if (applyDailyRefresh(user)) {
    await saveUserOptimistic(env, user);
  }
  return user;
}

export async function loadUserByOopbuyUid(env, oopbuyUid, internalUid = "") {
  const uidStr = String(oopbuyUid || "").trim();
  const intStr = String(internalUid || "").trim();
  if (!uidStr && !intStr) return null;
  let row = null;
  if (uidStr) {
    // 兼容 Webhook 传 openId 或直接传主站内部 userId
    row = await env.DB.prepare(
      `SELECT * FROM users WHERE oopbuy_uid = ? OR (oopbuy_internal_uid != '' AND oopbuy_internal_uid = ?)`
    )
      .bind(uidStr, uidStr)
      .first();
  }
  if (!row && intStr) {
    row = await env.DB.prepare(
      `SELECT * FROM users WHERE oopbuy_internal_uid != '' AND oopbuy_internal_uid = ?`
    )
      .bind(intStr)
      .first();
  }
  if (!row) return null;
  const user = hydrateUserRow(row);
  if (applyDailyRefresh(user)) {
    await saveUserOptimistic(env, user);
  }
  return user;
}

/**
 * 为指定用户签发新的会话 Cookie 令牌并刷新 cookie_hash（跨设备登录已有 Oopbuy 账号时调用）
 */
export async function issueFreshCookieForUser(env, user) {
  const newCookieToken = randomTokenHex(24);
  const newCookieHash = await sha256Hex(newCookieToken);
  await env.DB.prepare(`UPDATE users SET cookie_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
    .bind(newCookieHash, user.id)
    .run();
  user.cookie_hash = newCookieHash;
  return newCookieToken;
}

/**
 * 构造乐观锁保存用户单行的预处理语句（供 saveUserOptimistic 与 D1 batch 跨表原子事务复用）
 */
export function buildSaveUserOptimisticStmt(env, user) {
  user.owned_count = countBits(user.bitmap);
  const nextVer = (Number(user.version) || 1) + 1;
  const stmt = env.DB.prepare(
    `UPDATE users SET
      bitmap = ?, owned_count = ?, dust = ?, crates_free = ?, crates_date = ?,
      pity_ur = ?, duels_today = ?, duel_crate_claimed = ?,
      total_duels = ?, total_wins = ?, win_streak = ?, loss_streak = ?,
      exhibits_mask = ?, showcase_json = ?, slabs_json = ?, dup_tray_json = ?,
      provenance_json = ?, entitlements_json = ?, ref_rewarded = ?, ref_count = ?,
      ref_daily_json = ?,
      oopbuy_uid = ?, oopbuy_internal_uid = ?, oopbuy_name = ?, oopbuy_email = ?, oopbuy_avatar = ?, oopbuy_is_new = ?, oopbuy_bound_at = ?,
      version = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND version = ?`
  ).bind(
    user.bitmap,
    user.owned_count,
    Math.max(0, Math.floor(user.dust)),
    Math.max(0, Math.floor(user.crates_free)),
    user.crates_date,
    Math.max(0, Math.floor(user.pity_ur)),
    Math.max(0, Math.floor(user.duels_today)),
    user.duel_crate_claimed ? 1 : 0,
    Math.max(0, Math.floor(user.total_duels)),
    Math.max(0, Math.floor(user.total_wins)),
    Math.max(0, Math.floor(user.win_streak)),
    Math.max(0, Math.floor(user.loss_streak)),
    user.exhibits_mask | 0,
    JSON.stringify(user.showcase),
    JSON.stringify(user.slabs),
    JSON.stringify(user.dup_tray.slice(-20)),
    JSON.stringify(user.provenance),
    JSON.stringify(user.entitlements),
    user.ref_rewarded ? 1 : 0,
    Math.max(0, Math.floor(user.ref_count)),
    JSON.stringify(user.ref_daily),
    user.oopbuy_uid || null,
    String(user.oopbuy_internal_uid || "").slice(0, 64),
    String(user.oopbuy_name || "").slice(0, 64),
    String(user.oopbuy_email || "").slice(0, 120),
    String(user.oopbuy_avatar || "").slice(0, 300),
    user.oopbuy_is_new ? 1 : 0,
    Math.max(0, Math.floor(Number(user.oopbuy_bound_at) || 0)),
    nextVer,
    user.id,
    user.version
  );
  return { stmt, nextVer };
}

/**
 * 乐观锁保存用户单行：严格校验 version，防双开页并发刷箱子/刷金粉
 */
export async function saveUserOptimistic(env, user) {
  const { stmt, nextVer } = buildSaveUserOptimisticStmt(env, user);
  const res = await stmt.run();
  const changed = res?.meta?.changes ?? 1;
  if (changed === 0) {
    throw new Error("OPTIMISTIC_LOCK_CONFLICT");
  }
  user.version = nextVer;
  return true;
}

/**
 * 构建下发给前端的完整用户状态快照（含 20 本策展册进度、剩余免费箱/保底倒计时、未读社交捷报）
 */
export async function buildClientProfile(env, user, extra = {}) {
  const ids = ownedIds(user.bitmap);
  const ownedCards = ids.map((id) => getCard(id)).filter(Boolean);
  const exhibits = computeExhibitProgress(ownedCards, user.exhibits_mask);
  const now = new Date();
  const today = user.crates_date || siteDay(now);
  const passOn = isPassActive(user.entitlements, now);
  const week = siteWeek(today);

  // 查询用户发起的换卡/赠礼最新动态（未读成交捷报）+ 可领奖任务红点数
  let socialAlerts = [];
  let myLinks = [];
  let claimableMissions = 0;
  let pendingReferrals = 0;
  let couponStatusByOrder = new Map();
  let couponStatusByCode = new Map();
  if (env.DB) {
    try {
      const { results } = await env.DB.prepare(
        `SELECT code, kind, offer_iid, offer_tier, want_tag, is_blind, note, status, claimed_tag, counter_iid, creator_notified, created_at
         FROM social_links WHERE creator_id = ? ORDER BY created_at DESC LIMIT 12`
      )
        .bind(user.id)
        .all();
      myLinks = results || [];
      socialAlerts = myLinks.filter((l) => l.status === "claimed" && !l.creator_notified);
      if (socialAlerts.length) {
        await env.DB.prepare(
          `UPDATE social_links SET creator_notified = 1 WHERE creator_id = ? AND status = 'claimed' AND creator_notified = 0`
        )
          .bind(user.id)
          .run();
      }
    } catch {}
    try {
      const mRow = await env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM user_missions WHERE user_id = ? AND period_key IN ('ONCE', ?) AND status = 'CLAIMABLE'`
      )
        .bind(user.id, today)
        .first();
      claimableMissions = Number(mRow?.cnt || 0);
      const rRow = await env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM referral_funnel WHERE inviter_id = ? AND qualified = 0`
      )
        .bind(user.id)
        .first();
      pendingReferrals = Number(rRow?.cnt || 0);
    } catch {}
    // 实时同步玩家券包中每张真券在 coupon_redemptions 表中的最新核销/退款状态，避免前端永远只显示发放快照
    if (Array.isArray(user.entitlements?.oopbuy_coupons) && user.entitlements.oopbuy_coupons.length > 0) {
      try {
        const { results: redRows } = await env.DB.prepare(
          `SELECT id, code, status, updated_at
           FROM coupon_redemptions
           WHERE user_id = ? AND status IN ('ISSUED', 'REDEEMED', 'REFUNDED', 'EXPIRED')
           ORDER BY updated_at DESC, rowid DESC
           LIMIT 30`
        )
          .bind(user.id)
          .all();
        for (const r of redRows || []) {
          if (r.id && !couponStatusByOrder.has(r.id)) couponStatusByOrder.set(r.id, r);
          if (r.code && !couponStatusByCode.has(r.code)) couponStatusByCode.set(r.code, r);
        }
      } catch {}
    }
  }

  const nextResetSec = Math.max(0, Math.ceil((siteDayStartMs(today) + DAY_MS - Date.now()) / 1000));

  return {
    id: user.id,
    short_tag: user.short_tag,
    oopbuy: {
      bound: Boolean(user.oopbuy_uid),
      uid: user.oopbuy_uid || null,
      internal_uid: user.oopbuy_internal_uid || "",
      name: user.oopbuy_name || "",
      email: user.oopbuy_email || "",
      avatar: user.oopbuy_avatar || "",
      is_new: Boolean(user.oopbuy_is_new),
      bound_at: Number(user.oopbuy_bound_at) || 0,
    },
    claimable_missions: claimableMissions,
    pending_referrals: pendingReferrals,
    ref_code: user.ref_code,
    ref_count: user.ref_count,
    owned_count: ids.length,
    owned_iids: ids,
    dust: user.dust,
    crates_free: Math.max(0, Number(user.crates_free) || 0) + Math.max(0, Number(user.entitlements?.bonus_crates) || 0),
    crates_daily: Math.max(0, Number(user.crates_free) || 0),
    crates_bonus: Math.max(0, Number(user.entitlements?.bonus_crates) || 0),
    mahogany_crates: user.entitlements.mahogany_crates || 0,
    crates_max_bank: passOn ? 18 : 6,
    pity_ur: user.pity_ur,
    pity_ur_left: Math.max(1, CRATE_ODDS.ur_hard_pity_crates - user.pity_ur),
    duels_today: user.duels_today,
    duel_crate_claimed: Boolean(user.duel_crate_claimed),
    total_duels: user.total_duels,
    total_wins: user.total_wins,
    win_streak: user.win_streak,
    loss_streak: user.loss_streak,
    showcase: user.showcase,
    slabs: user.slabs,
    dup_tray: user.dup_tray,
    provenance: user.provenance,
    entitlements: (() => {
      const { social_escrow: _se, merged_guests: _mg, blitz: rawBz, balatro: rawBal, peggle: rawPg, arcade: rawArc, ...pubEnt } = user.entitlements || {};
      const safeBz = rawBz && typeof rawBz === "object" ? { ...rawBz } : {};
      delete safeBz.active_q;
      const safeBal = rawBal && typeof rawBal === "object" ? { ...rawBal } : {};
      delete safeBal.active_run;
      const safePg = rawPg && typeof rawPg === "object" ? { ...rawPg } : {};
      delete safePg.active_stage;
      const safeArc = rawArc && typeof rawArc === "object" ? { ...rawArc } : {};
      delete safeArc.active_run;
      delete safeArc.active_runs;
      const hydratedCoupons = Array.isArray(pubEnt.oopbuy_coupons)
        ? pubEnt.oopbuy_coupons.map((cp) => {
            const live = (cp?.order_id && couponStatusByOrder.get(cp.order_id)) || (cp?.code && couponStatusByCode.get(cp.code)) || null;
            const liveStatus = live ? String(live.status || "ISSUED").toUpperCase() : "ISSUED";
            return {
              ...cp,
              redemption_status: liveStatus,
              status_updated_at: live ? Number(live.updated_at) || 0 : 0,
            };
          })
        : [];
      return {
        ...pubEnt,
        oopbuy_coupons: hydratedCoupons,
        blitz: safeBz,
        balatro: safeBal,
        peggle: safePg,
        arcade: safeArc,
        pass_active: passOn,
        weekly_pick_ready: passOn && user.entitlements.weekly_pick_week !== week,
        trades_limit_daily: passOn ? 5 : 2,
        trades_used_today: user.ref_daily.trades_used || 0,
        ref_crates_today: user.ref_daily.crate_rewards || 0,
        ref_crates_limit: 3,
        duel_dust_today: Number(user.ref_daily.duel_dust_today) || 0,
        duel_dust_cap: 150,
        activity_dust_today: Number(user.ref_daily.activity_dust_today) || 0,
        activity_dust_cap: 260,
        dust_exchanges_today: user.ref_daily.dust_exchanges || {},
        coupon_claimed_this_week: user.entitlements.coupon_week === week,
        coupon1_claimed_this_week: user.entitlements.coupon1_week === week,
      };
    })(),
    exhibits,
    museum_halls: computeMuseumHalls(ownedCards, user.entitlements.halls_claimed || {}),
    era_timeline: computeEraTimeline(ownedCards),
    wishlist: Array.isArray(user.entitlements.wishlist) ? user.entitlements.wishlist : [],
    crate_pools: buildCratePoolsSummary(ownedCards, user.entitlements.wishlist || []),
    crate_odds: CRATE_ODDS,
    next_reset_sec: nextResetSec,
    paid_shop_enabled: isPaidShopEnabled(env),
    oopbuy_integration_enabled: isOopbuyIntegrationEnabled(env),
    coupon_redemption_enabled: isCouponRedemptionEnabled(env),
    features: resolveEditionFeatures(env),
    checkin: buildCheckinProfile(user.entitlements, today),
    blitz: buildBlitzProfile(user.entitlements, today),
    gauntlet: buildGauntletProfile(user.entitlements, week, today),
    boss: buildBossProfile(user.entitlements, today),
    cup: buildCupProfile(user.entitlements, week, today),
    balatro: buildBalatroProfile(user.entitlements, today, week),
    arcade_pass: buildArcadePassState(user.entitlements),
    peggle: (() => {
      const pg = user.entitlements?.peggle || {};
      return {
        best_score: Math.max(0, Number(pg.best_score) || 0),
        best_stage: Math.max(0, Number(pg.best_stage) || 0),
        total_clears: Math.max(0, Number(pg.total_clears) || 0),
        daily_dust: pg.day === today ? Math.max(0, Number(pg.daily_dust) || 0) : 0,
        daily_dust_cap: 120,
      };
    })(),
    my_links: myLinks,
    social_alerts: socialAlerts,
    ...extra,
  };
}
