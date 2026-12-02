// GET & POST /api/v1/missions —— 统一可扩展 Oopbuy 联动任务中心（浏览商城 / 每日首单 / 盲斗 / 双条件拉新漏斗）
import { secretOrNull } from "../_shared.js";
import {
  buildClientProfile,
  isOopbuyIntegrationEnabled,
  isTestMockEnabled,
  jsonWithCookie,
  loadUserFromRequest,
  signJsonToken,
  verifyJsonToken,
} from "./_auth.js";
import {
  claimMissionReward,
  getReferralFunnel,
  getUserMissions,
  upsertMissionProgress,
} from "./_oopbuy.js";

const BROWSE_MIN_MS = 14 * 1000; // 15 秒浏览任务，留 1 秒时钟容差
const BROWSE_TTL_MS = 30 * 60 * 1000;

export async function onRequestGet({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const oopbuyLive = isOopbuyIntegrationEnabled(env);
  const [rawMissions, funnel, profile] = await Promise.all([
    getUserMissions(env, user),
    oopbuyLive ? getReferralFunnel(env, user.id) : Promise.resolve([]),
    buildClientProfile(env, user),
  ]);
  const missions = oopbuyLive ? rawMissions : rawMissions.filter((m) => m.action_type === "duel");

  return jsonWithCookie({
    ok: true,
    oopbuy_integration_enabled: oopbuyLive,
    missions,
    referral_funnel: funnel,
    oopbuy_mall_url: env.OOPBUY_MALL_URL || "https://oopbuy.com/",
    webhook_mock_enabled: oopbuyLive && !env.OOPBUY_WEBHOOK_SECRET && isTestMockEnabled(env),
    profile,
  });
}

export async function onRequestPost({ request, env }) {
  const secret = secretOrNull(env);
  if (!secret) return jsonWithCookie({ error: "Server is not configured" }, 500);
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);

  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "").trim();

  // 1. 发起「浏览 Oopbuy 商城 15 秒」任务：签发防伪 browse_token
  if (action === "start_browse") {
    if (!isOopbuyIntegrationEnabled(env)) {
      return jsonWithCookie({ error: "Oopbuy missions are not enabled yet", code: "OOPBUY_INTEGRATION_PAUSED" }, 503);
    }
    const browseToken = await signJsonToken({ u: user.id, t: Date.now(), kind: "mall" }, secret);
    const mallBase = env.OOPBUY_MALL_URL || "https://oopbuy.com/";
    const sep = mallBase.includes("?") ? "&" : "?";
    const mallUrl = `${mallBase}${sep}utm_source=curio_clash&utm_medium=daily_mission${user.oopbuy_uid ? `&uid=${encodeURIComponent(user.oopbuy_uid)}` : ""}`;
    return jsonWithCookie({
      ok: true,
      browse_token: browseToken,
      mall_url: mallUrl,
      required_sec: 15,
    });
  }

  // 2. 核销「浏览 Oopbuy 商城 15 秒」任务：校验签名与停留时长（未配置正式 Webhook 密钥时支持本地 simulate 一键演示）
  if (action === "complete_browse") {
    const tok = await verifyJsonToken(body.browse_token, secret);
    if (!tok || tok.u !== user.id || tok.kind !== "mall") {
      return jsonWithCookie({ error: "Invalid browse token" }, 400);
    }
    const elapsed = Date.now() - Number(tok.t || 0);
    if (elapsed > BROWSE_TTL_MS) {
      return jsonWithCookie({ error: "Browse session expired, please start again" }, 400);
    }
    const allowSim = !env.OOPBUY_WEBHOOK_SECRET && isTestMockEnabled(env) && Boolean(body.simulate);
    if (!allowSim && elapsed < BROWSE_MIN_MS) {
      const waitSec = Math.ceil((BROWSE_MIN_MS - elapsed) / 1000);
      return jsonWithCookie({ error: `Please browse Oopbuy Mall for ${waitSec}s more`, wait_sec: waitSec }, 400);
    }

    await upsertMissionProgress(env, user.id, "daily_browse_mall", 1, "CLAIMABLE", user.crates_date);
    const missions = await getUserMissions(env, user);
    return jsonWithCookie({
      ok: true,
      missions,
      profile: await buildClientProfile(env, user),
    });
  }

  // 3. 原子领取已完成任务奖励（CLAIMABLE -> CLAIMED）
  if (action === "claim") {
    const missionId = String(body.mission_id || "").trim();
    const res = await claimMissionReward(env, user, missionId);
    if (!res.ok) return jsonWithCookie({ error: res.error, code: res.code }, res.status || 400);

    const missions = await getUserMissions(env, user);
    return jsonWithCookie({
      ok: true,
      claimed_mission: missionId,
      reward: res.reward,
      missions,
      profile: await buildClientProfile(env, user),
    });
  }

  return jsonWithCookie({ error: "Unsupported mission action" }, 400);
}
