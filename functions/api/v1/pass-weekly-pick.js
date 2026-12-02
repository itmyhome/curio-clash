// POST /api/v1/pass-weekly-pick —— 夜班馆长月卡专属：每周确定性「档案馆 3 选 1 明牌领卡」（可见面板与照片直接挑 1 张，纯确定性自选）
import {
  buildClientProfile,
  isPassActive,
  jsonWithCookie,
  loadUserFromRequest,
  saveUserOptimistic,
} from "./_auth.js";
import { siteWeek } from "./_calendar.js";
import { getAllCards, hasBit, hydrateCards, setBit, toRevealCardObj } from "./_catalog.js";

function pickWeeklyThree(userId, weekKey, bitmap) {
  // 精选未拥有的 SR / SSR / UR 藏品各 1 张（确定性哈希，同一周内稳定不变）
  const all = getAllCards();
  let h = 2166136261;
  const seed = `${userId}|WEEKLY|${weekKey}`;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const picks = [];
  const used = new Set();
  for (const targetTierIdx of [2, 3, 4]) {
    const pool = all.filter((c) => c.tier_idx === targetTierIdx && !hasBit(bitmap, c.iid) && !used.has(c.iid));
    const use = pool.length ? pool : all.filter((c) => !hasBit(bitmap, c.iid) && !used.has(c.iid));
    if (!use.length) continue;
    h = Math.imul(h ^ (h >>> 13), 1597334677);
    const chosen = use[Math.abs(h) % use.length];
    used.add(chosen.iid);
    picks.push(chosen);
  }
  return picks;
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  if (!isPassActive(user.entitlements)) {
    return jsonWithCookie({ error: "Night-Shift Pass required for Weekly 3-Pick-1 Archive Selection" }, 403);
  }
  const week = siteWeek(user.crates_date);
  if (user.entitlements.weekly_pick_week === week) {
    return jsonWithCookie({ error: "This week's Archive Selection has already been claimed", claimed_week: week }, 409);
  }

  const body = await request.json().catch(() => ({}));
  const cands = pickWeeklyThree(user.id, week, user.bitmap);
  const hydrated = await hydrateCards(
    cands.map((c) => c.iid),
    env,
    request.url
  );
  const publicCands = cands.map((c) => toRevealCardObj(hydrated.get(c.iid)));

  if (body.mode !== "claim") {
    return jsonWithCookie({ ok: true, week, candidates: publicCands });
  }

  const iid = Number(body.iid);
  const chosen = cands.find((c) => c.iid === iid);
  if (!chosen) return jsonWithCookie({ error: "Selected artifact is not in this week's 3-card lineup" }, 400);

  setBit(user.bitmap, chosen.iid);
  user.entitlements.weekly_pick_week = week;
  await saveUserOptimistic(env, user);

  return jsonWithCookie({
    ok: true,
    week,
    claimed: toRevealCardObj(hydrated.get(chosen.iid)),
    profile: await buildClientProfile(env, user),
  });
}
