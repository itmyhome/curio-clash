// Oopbuy 账号打通 + 可扩展联动任务引擎（Mission Engine）+ 双条件拉新漏斗核心逻辑
import { BITMAP_BYTES, autoBuildShowcase, countBits, getCard, ownedIds } from "./_catalog.js";
import { loadUserById, saveUserOptimistic, sha256Hex } from "./_auth.js";
import { siteDay } from "./_calendar.js";
import { getBonusCrates, grantBonusCrates, recordLedger } from "./_economy.js";

export const BIND_REWARD_CRATES = 2;
export const BIND_REWARD_DUST = 100;

/**
 * 配置驱动的任务定义表：后续运营新增活动任务（如“订阅推送”“晒单分享”“周末双倍”）只需在此追加条目。
 */
export const MISSION_DEFS = [
  {
    id: "bind_oopbuy",
    period: "ONCE",
    target: 1,
    requires_bind: false,
    auto_claim: true,
    icon: "🔗",
    title_zh: "关联 / 注册 Oopbuy 账号",
    title_en: "Link or Register an Oopbuy Account",
    desc_zh: "云端永久同步 2.4 万张藏品图鉴，首次绑定立刻到账新人补给！",
    desc_en: "Sync your vault permanently across devices & claim your welcome drop!",
    reward: { crates_free: BIND_REWARD_CRATES, dust: BIND_REWARD_DUST },
    reward_zh: "+2 免费木箱 · +100 金粉",
    reward_en: "+2 Free Crates · +100 Dust",
    cta_zh: "去关联 / 注册",
    cta_en: "Link Oopbuy",
    action_type: "bind",
  },
  {
    id: "daily_browse_mall",
    period: "DAILY",
    target: 1,
    requires_bind: false,
    auto_claim: false,
    icon: "🛍️",
    title_zh: "每日浏览 Oopbuy 商城 15 秒",
    title_en: "Browse Oopbuy Mall for 15s (Daily)",
    desc_zh: "前往 Oopbuy 商城逛逛好物并停留满 15 秒，返回即可领免费木箱。",
    desc_en: "Visit Oopbuy Mall for 15 seconds and return to claim a free crate.",
    reward: { crates_free: 1, dust: 0 },
    reward_zh: "+1 免费木箱",
    reward_en: "+1 Free Crate",
    cta_zh: "去逛商城",
    cta_en: "Visit Mall",
    action_type: "browse",
  },
  {
    id: "daily_first_order",
    period: "DAILY",
    target: 1,
    requires_bind: true,
    auto_claim: false,
    icon: "📦",
    title_zh: "完成 Oopbuy 每日首单",
    title_en: "Complete Daily First Order on Oopbuy",
    desc_zh: "在 Oopbuy 主站完成任意订单支付后，系统自动点亮领奖按钮。",
    desc_en: "Complete any order on Oopbuy today to unlock a Mahogany Crate + Dust.",
    reward: { mahogany_crates: 1, dust: 200 },
    reward_zh: "+1 高闪红木箱 · +200 金粉",
    reward_en: "+1 Mahogany Crate · +200 Dust",
    cta_zh: "前往 Oopbuy 下单",
    cta_en: "Shop on Oopbuy",
    action_type: "order",
  },
  {
    id: "daily_parcel_shipped",
    period: "DAILY",
    target: 1,
    requires_bind: true,
    auto_claim: false,
    icon: "✈️",
    title_zh: "提交 Oopbuy 国际转运包裹",
    title_en: "Ship an Oopbuy International Parcel",
    desc_zh: "在 Oopbuy 提交并寄出国际转运包裹，空投 1 个「✈️ 跨洋空运红木箱」陪你快乐等物流！",
    desc_en: "Submit an international parcel on Oopbuy to receive an Airdrop Mahogany Crate + Dust!",
    reward: { mahogany_crates: 1, dust: 150 },
    reward_zh: "+1 跨洋空运红木箱 · +150 金粉",
    reward_en: "+1 Airdrop Mahogany Crate · +150 Dust",
    cta_zh: "前往 Oopbuy 发包裹",
    cta_en: "Ship on Oopbuy",
    action_type: "parcel",
  },
  {
    id: "daily_duel_3",
    period: "DAILY",
    target: 3,
    requires_bind: false,
    auto_claim: true,
    icon: "⚔️",
    title_zh: "每日打满 3 局盲斗",
    title_en: "Play 3 Blind Duels Today",
    desc_zh: "不论胜负，今日打满 3 局展柜盲斗自动发放 +2 免费木箱。",
    desc_en: "Complete 3 blind duels today (win or lose) for +2 free crates.",
    reward: { crates_free: 2, dust: 0 },
    reward_zh: "+2 免费木箱",
    reward_en: "+2 Free Crates",
    cta_zh: "去打盲斗",
    cta_en: "Play Duel",
    action_type: "duel",
  },
  {
    id: "daily_invite_oopbuy",
    period: "DAILY",
    target: 3,
    requires_bind: false,
    auto_claim: true,
    icon: "🤝",
    title_zh: "邀请新好友注册 Oopbuy 并完赛 1 局",
    title_en: "Invite Friends: Register Oopbuy + 1 Duel",
    desc_zh: "好友通过你的链接「新注册 Oopbuy + 打完 1 局盲斗」双达标，每成功 1 位秒发奖励（每日上限 3 位）。",
    desc_en: "Friends must register a new Oopbuy account AND finish 1 duel. Up to 3/day.",
    reward: { crates_free: 1, loan_permits: 1 },
    reward_zh: "每 1 位送 +1 木箱 · +1 借调令",
    reward_en: "+1 Crate & +1 Loan Permit each",
    cta_zh: "复制拉新链接",
    cta_en: "Copy Invite Link",
    action_type: "invite",
  },
];

export const MISSION_MAP = new Map(MISSION_DEFS.map((m) => [m.id, m]));

export function periodKeyFor(def, day = siteDay()) {
  return def.period === "ONCE" ? "ONCE" : day;
}

/**
 * 两个 4KB 图鉴位图按位 OR 无损合并（老玩家跨设备先玩后登不丢任何新卡）
 */
export function mergeBitmapsOr(a, b) {
  const out = new Uint8Array(BITMAP_BYTES);
  const lenA = a ? a.length : 0;
  const lenB = b ? b.length : 0;
  for (let i = 0; i < BITMAP_BYTES; i++) {
    out[i] = (i < lenA ? a[i] : 0) | (i < lenB ? b[i] : 0);
  }
  return out;
}

/**
 * 常量时间字符串比较（防签名定时侧信道攻击）
 */
function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * 计算 HMAC-SHA256 十六进制摘要，用于 Oopbuy 主站 Webhook 验签。
 */
export async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(String(message)));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * 校验 Oopbuy Webhook 请求头签名（X-Oopbuy-Timestamp + X-Oopbuy-Signature）
 */
export async function verifyOopbuyWebhook(secret, timestampStr, rawBody, signatureHex) {
  const ts = Number(timestampStr);
  if (!Number.isFinite(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) {
    return { ok: false, error: "Webhook timestamp expired or invalid" };
  }
  const expected = await hmacSha256Hex(secret, `${ts}.${rawBody}`);
  if (!timingSafeEqualStr(expected, String(signatureHex || "").toLowerCase())) {
    return { ok: false, error: "Invalid webhook signature" };
  }
  return { ok: true };
}

/**
 * 读取某个用户的完整任务列表状态（自动合并 DB 记录与内存实时指标）
 */
export async function getUserMissions(env, user) {
  const today = user.crates_date;
  const rowsByKey = new Map();
  if (env.DB) {
    try {
      const { results } = await env.DB.prepare(
        `SELECT mission_id, period_key, progress, target, status, claimed_at
         FROM user_missions WHERE user_id = ? AND period_key IN ('ONCE', ?)`
      )
        .bind(user.id, today)
        .all();
      for (const r of results || []) {
        rowsByKey.set(`${r.mission_id}:${r.period_key}`, r);
      }
    } catch {}
  }

  return MISSION_DEFS.map((def) => {
    const pk = periodKeyFor(def, today);
    const row = rowsByKey.get(`${def.id}:${pk}`);
    let progress = row ? Number(row.progress) || 0 : 0;
    let status = row ? row.status : "IN_PROGRESS";

    // 与 users 主表实时字段对齐，保证零延迟一致
    if (def.id === "bind_oopbuy") {
      if (user.oopbuy_uid) {
        progress = 1;
        status = "CLAIMED";
      }
    } else if (def.id === "daily_duel_3") {
      progress = Math.min(def.target, Number(user.duels_today) || 0);
      if (user.duel_crate_claimed || progress >= def.target) {
        status = "CLAIMED";
      }
    } else if (def.id === "daily_invite_oopbuy") {
      progress = Math.min(def.target, Number(user.ref_daily?.crate_rewards) || 0);
      status = progress >= def.target ? "CLAIMED" : "IN_PROGRESS";
    }

    return {
      ...def,
      period_key: pk,
      progress,
      status,
    };
  });
}

/**
 * 统计当前用户可主动一键领取的红点任务数
 */
export async function countClaimableMissions(env, user) {
  const list = await getUserMissions(env, user);
  return list.filter((m) => m.status === "CLAIMABLE").length;
}

/**
 * 推进指定任务进度（若已 CLAIMED 则幂等跳过）
 */
export async function upsertMissionProgress(env, userId, missionId, nextProgress, forceStatus = null, day = siteDay()) {
  const def = MISSION_MAP.get(missionId);
  if (!def || !env.DB) return null;
  const pk = periodKeyFor(def, day);
  const nowSec = Math.floor(Date.now() / 1000);
  const clamped = Math.max(0, Math.min(def.target, Math.floor(nextProgress)));

  const existing = await env.DB.prepare(
    `SELECT progress, status FROM user_missions WHERE user_id = ? AND mission_id = ? AND period_key = ?`
  )
    .bind(userId, missionId, pk)
    .first();

  if (existing && existing.status === "CLAIMED") {
    return { status: "CLAIMED", progress: existing.progress };
  }

  const finalProgress = Math.max(existing ? Number(existing.progress) || 0 : 0, clamped);
  let status = forceStatus || (finalProgress >= def.target ? (def.auto_claim ? "CLAIMED" : "CLAIMABLE") : "IN_PROGRESS");

  if (!existing) {
    await env.DB.prepare(
      `INSERT INTO user_missions (user_id, mission_id, period_key, progress, target, status, updated_at, claimed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(userId, missionId, pk, finalProgress, def.target, status, nowSec, status === "CLAIMED" ? nowSec : 0)
      .run();
  } else {
    await env.DB.prepare(
      `UPDATE user_missions SET progress = ?, status = ?, updated_at = ?, claimed_at = CASE WHEN ? = 'CLAIMED' THEN ? ELSE claimed_at END
       WHERE user_id = ? AND mission_id = ? AND period_key = ? AND status != 'CLAIMED'`
    )
      .bind(finalProgress, status, nowSec, status, nowSec, userId, missionId, pk)
      .run();
  }
  return { status, progress: finalProgress };
}

/**
 * 原子幂等领取任务奖励（CLAIMABLE -> CLAIMED）
 */
export async function claimMissionReward(env, user, missionId) {
  const def = MISSION_MAP.get(missionId);
  if (!def) return { ok: false, error: "Unknown mission" };
  if (def.requires_bind && !user.oopbuy_uid) {
    return { ok: false, error: "Please link your Oopbuy account first" };
  }
  const pk = periodKeyFor(def, user.crates_date);
  const nowSec = Math.floor(Date.now() / 1000);

  const upd = await env.DB.prepare(
    `UPDATE user_missions SET status = 'CLAIMED', claimed_at = ?, updated_at = ?
     WHERE user_id = ? AND mission_id = ? AND period_key = ? AND status = 'CLAIMABLE'`
  )
    .bind(nowSec, nowSec, user.id, missionId, pk)
    .run();

  if ((upd?.meta?.changes ?? 0) === 0) {
    return { ok: false, error: "Mission is not claimable or already claimed" };
  }

  const r = def.reward || {};
  const cratesAdded = r.crates_free ? grantBonusCrates(user, r.crates_free) : 0;
  if (r.mahogany_crates) user.entitlements.mahogany_crates = (user.entitlements.mahogany_crates || 0) + r.mahogany_crates;
  if (r.dust) user.dust += r.dust;
  if (r.loan_permits) user.entitlements.loan_permits = (user.entitlements.loan_permits || 0) + r.loan_permits;

  // CC-04：若用户资产乐观锁写入冲突或异常，必须回滚 user_missions 为 CLAIMABLE，保证玩家重试可正常领奖且不丢箱子！
  try {
    await saveUserOptimistic(env, user);
  } catch (err) {
    await env.DB.prepare(
      `UPDATE user_missions SET status = 'CLAIMABLE', claimed_at = 0
       WHERE user_id = ? AND mission_id = ? AND period_key = ? AND status = 'CLAIMED'`
    )
      .bind(user.id, missionId, pk)
      .run()
      .catch(() => {});
    const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
    return {
      ok: false,
      status: isConflict ? 409 : 500,
      code: "CLAIM_CONFLICT_RETRYABLE",
      error: "Concurrent profile update conflict — mission reward preserved, please retry",
    };
  }
  if (cratesAdded > 0) await recordLedger(env, { user, resource: "bonus_crates", delta: cratesAdded, source: "mission_claim", refId: `${missionId}:${pk}` });
  if (r.mahogany_crates) await recordLedger(env, { user, resource: "mahogany_crates", delta: r.mahogany_crates, source: "mission_claim", refId: `${missionId}:${pk}` });
  if (r.dust) await recordLedger(env, { user, resource: "dust", delta: r.dust, source: "mission_claim", refId: `${missionId}:${pk}` });
  return { ok: true, reward: r, mission: def };
}

/**
 * 记录受邀好友进场试玩（在首次 session 建档带 ref 时调用）
 */
export async function recordReferralFunnelEntry(env, inviteeUser, ipHash = "") {
  if (!env.DB || !inviteeUser.ref_by) return;
  const nowSec = Math.floor(Date.now() / 1000);
  try {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO referral_funnel (
        invitee_id, inviter_id, invitee_tag, invitee_ip_hash,
        duel_done, oopbuy_new_registered, qualified, rewarded_at, created_at
      ) VALUES (?, ?, ?, ?, 0, 0, 0, 0, ?)`
    )
      .bind(inviteeUser.id, inviteeUser.ref_by, inviteeUser.short_tag, ipHash || "", nowSec)
      .run();
  } catch {}
}

/**
 * 双条件拉新原子结算引擎：
 * 好友必须同时满足「① 新注册 Oopbuy 账号」+「② 打完至少 1 局盲斗」，
 * 无论两个条件按何种先后顺序完成，均在第二个条件达成瞬间原子给邀请人发放拉新奖励！
 */
export async function tryQualifyReferral(env, inviteeUser, clientIp = "0.0.0.0") {
  if (!env.DB || !inviteeUser.ref_by || inviteeUser.ref_rewarded) {
    return { rewarded: false };
  }

  const duelDone = (Number(inviteeUser.total_duels) || 0) >= 1 ? 1 : 0;
  const oopbuyNew = inviteeUser.oopbuy_uid && Number(inviteeUser.oopbuy_is_new) === 1 ? 1 : 0;
  const nowSec = Math.floor(Date.now() / 1000);
  const ipHash = await sha256Hex(`ref:${clientIp}`);

  // 确保漏斗行存在并同步最新双条件状态
  await env.DB.prepare(
    `INSERT OR IGNORE INTO referral_funnel (
      invitee_id, inviter_id, invitee_tag, invitee_ip_hash,
      duel_done, oopbuy_new_registered, qualified, rewarded_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)`
  )
    .bind(inviteeUser.id, inviteeUser.ref_by, inviteeUser.short_tag, ipHash, duelDone, oopbuyNew, nowSec)
    .run();

  await env.DB.prepare(
    `UPDATE referral_funnel
     SET duel_done = MAX(duel_done, ?),
         oopbuy_new_registered = MAX(oopbuy_new_registered, ?),
         invitee_ip_hash = CASE WHEN invitee_ip_hash = '' THEN ? ELSE invitee_ip_hash END
     WHERE invitee_id = ?`
  )
    .bind(duelDone, oopbuyNew, ipHash, inviteeUser.id)
    .run();

  // 尚未双达标：仅更新漏斗进度，等待另一个条件完成
  if (!duelDone || !oopbuyNew) {
    return { rewarded: false, duel_done: Boolean(duelDone), oopbuy_new: Boolean(oopbuyNew) };
  }

  // 双条件均已达成 -> 校验同 IP 同日防刷（防小号群刷）
  const inviter = await loadUserById(env, inviteeUser.ref_by);
  const today = inviter?.crates_date || siteDay(nowSec * 1000);
  const sameIpRow = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM referral_claims WHERE inviter_id = ? AND ip_hash = ? AND day = ?`
  )
    .bind(inviteeUser.ref_by, ipHash, today)
    .first();

  if (Number(sameIpRow?.cnt || 0) >= 1) {
    return { rewarded: false, blocked_reason: "SAME_IP_DAILY_LIMIT" };
  }

  // 原子抢占资格，防并发双发
  const claimLock = await env.DB.prepare(
    `UPDATE referral_funnel SET qualified = 1, rewarded_at = ?
     WHERE invitee_id = ? AND qualified = 0 AND duel_done = 1 AND oopbuy_new_registered = 1`
  )
    .bind(nowSec, inviteeUser.id)
    .run();

  if ((claimLock?.meta?.changes ?? 0) === 0) {
    return { rewarded: false };
  }

  // 写入防刷审计表 referral_claims
  try {
    await env.DB.prepare(
      `INSERT INTO referral_claims (inviter_id, invitee_id, ip_hash, day) VALUES (?, ?, ?, ?)`
    )
      .bind(inviteeUser.ref_by, inviteeUser.id, ipHash, today)
      .run();
  } catch {
    return { rewarded: false };
  }

  inviteeUser.ref_rewarded = 1;

  // 给邀请人发奖：+1 免费木箱（每日上限 3 箱）+ 1 借调令 + 毒舌红章 + 拉满 2 人解锁第 2 展柜槽
  if (inviter) {
    let refCratesAdded = 0;
    if ((inviter.ref_daily.crate_rewards || 0) < 3) {
      refCratesAdded = grantBonusCrates(inviter, 1);
      inviter.ref_daily.crate_rewards = (inviter.ref_daily.crate_rewards || 0) + 1;
    }
    inviter.ref_count += 1;
    inviter.entitlements.loan_permits = (inviter.entitlements.loan_permits || 0) + 1;
    inviter.entitlements.stamps_unlocked = true;
    if (inviter.ref_count >= 2 && (inviter.entitlements.deck_slots || 1) < 2) {
      inviter.entitlements.deck_slots = 2;
    }
    await saveUserOptimistic(env, inviter);
    if (refCratesAdded > 0) {
      await recordLedger(env, { user: inviter, resource: "bonus_crates", delta: refCratesAdded, source: "referral_qualified", refId: inviteeUser.id });
    }
    await upsertMissionProgress(env, inviter.id, "daily_invite_oopbuy", inviter.ref_daily.crate_rewards, null, today);
    return { rewarded: true, inviter_tag: inviter.short_tag };
  }
  return { rewarded: false };
}

/**
 * 查询邀请人的拉新漏斗明细（用于社交/任务页实时展示好友达标状态）
 */
export async function getReferralFunnel(env, inviterId) {
  if (!env.DB) return [];
  try {
    const { results } = await env.DB.prepare(
      `SELECT invitee_tag, duel_done, oopbuy_new_registered, qualified, rewarded_at, created_at
       FROM referral_funnel WHERE inviter_id = ? ORDER BY created_at DESC LIMIT 15`
    )
      .bind(inviterId)
      .all();
    return (results || []).map((r) => ({
      invitee_tag: r.invitee_tag,
      duel_done: Boolean(r.duel_done),
      oopbuy_new_registered: Boolean(r.oopbuy_new_registered),
      qualified: Boolean(r.qualified),
      rewarded_at: Number(r.rewarded_at) || 0,
      created_at: Number(r.created_at) || 0,
    }));
  } catch {
    return [];
  }
}

/**
 * 将游客存档无损合并进已有的 Oopbuy 主存档：
 * - 图鉴 4KB 位图、策展勋章、硬壳、印章、最高纪录始终无损合并；
 * - V3.1 经济止血：每个 Oopbuy 云账号最多只允许合并 1 次游客流动资产（金粉 / 木箱 / 红木箱），
 *   彻底堵死「无痕窗口反复建游客 -> 登录同一 Oopbuy 账号叠加初始 4 箱与金粉」的刷资源漏洞！
 */
export function mergeGuestIntoCloudUser(cloudUser, guestUser) {
  if (!guestUser || guestUser.id === cloudUser.id) return cloudUser;
  cloudUser.bitmap = mergeBitmapsOr(cloudUser.bitmap, guestUser.bitmap);
  cloudUser.owned_count = countBits(cloudUser.bitmap);

  const prevAssetMerges = Number(cloudUser.entitlements.guest_asset_merges) || 0;
  const allowAssetTransfer = prevAssetMerges < 1 && !guestUser.entitlements?.merged_into_cloud;
  if (allowAssetTransfer) {
    cloudUser.dust = Math.max(0, Number(cloudUser.dust) || 0) + Math.max(0, Number(guestUser.dust) || 0);
    const guestOrdinaryCrates = Math.max(0, Number(guestUser.crates_free) || 0) + getBonusCrates(guestUser);
    if (guestOrdinaryCrates > 0) {
      grantBonusCrates(cloudUser, Math.min(20, guestOrdinaryCrates));
    }
    cloudUser.entitlements.mahogany_crates =
      (Number(cloudUser.entitlements.mahogany_crates) || 0) + Math.max(0, Number(guestUser.entitlements.mahogany_crates) || 0);
    cloudUser.entitlements.guest_asset_merges = prevAssetMerges + 1;
  }
  // 合并 7 日签到进度（保留更高进度与最新签到日期，防换绑丢失连签天数）
  const cCk = cloudUser.entitlements.checkin || { cycle_day: 0, total: 0, last_day: "" };
  const gCk = guestUser.entitlements.checkin || { cycle_day: 0, total: 0, last_day: "" };
  cloudUser.entitlements.checkin = {
    cycle_day: Math.max(Number(cCk.cycle_day) || 0, Number(gCk.cycle_day) || 0),
    total: Math.max(Number(cCk.total) || 0, Number(gCk.total) || 0),
    last_day: String(cCk.last_day || "") >= String(gCk.last_day || "") ? String(cCk.last_day || "") : String(gCk.last_day || ""),
  };
  // 合并午夜鉴宝狂飙最高连胜与累计战绩
  const cBz = cloudUser.entitlements.blitz || {};
  const gBz = guestUser.entitlements.blitz || {};
  cloudUser.entitlements.blitz = {
    ...cBz,
    best_streak: Math.max(Number(cBz.best_streak) || 0, Number(gBz.best_streak) || 0),
    total_correct: (Number(cBz.total_correct) || 0) + (Number(gBz.total_correct) || 0),
    total_dust_won: (Number(cBz.total_dust_won) || 0) + (Number(gBz.total_dust_won) || 0),
  };
  // 合并 7 层夜巡爬塔最高层数与通关数
  const cGt = cloudUser.entitlements.gauntlet || {};
  const gGt = guestUser.entitlements.gauntlet || {};
  cloudUser.entitlements.gauntlet = {
    ...cGt,
    best_floor: Math.max(Number(cGt.best_floor) || 0, Number(gGt.best_floor) || 0),
    total_clears: (Number(cGt.total_clears) || 0) + (Number(gGt.total_clears) || 0),
  };
  cloudUser.exhibits_mask = (cloudUser.exhibits_mask | 0) | (guestUser.exhibits_mask | 0);
  cloudUser.slabs = { ...guestUser.slabs, ...cloudUser.slabs };
  cloudUser.provenance = { ...guestUser.provenance, ...cloudUser.provenance };
  cloudUser.total_duels = (Number(cloudUser.total_duels) || 0) + (Number(guestUser.total_duels) || 0);
  cloudUser.total_wins = (Number(cloudUser.total_wins) || 0) + (Number(guestUser.total_wins) || 0);
  // 若主存档尚无合法展柜而合并后已有足够藏品，自动补齐一套
  const activeIdx = cloudUser.showcase.active || 0;
  if (!(cloudUser.showcase.slots[activeIdx] || []).length) {
    const ownedCards = ownedIds(cloudUser.bitmap).map((id) => getCard(id)).filter(Boolean);
    const built = autoBuildShowcase(ownedCards);
    if (built) cloudUser.showcase.slots[activeIdx] = built;
  }
  return cloudUser;
}
