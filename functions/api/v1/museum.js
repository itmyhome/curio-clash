// GET / POST /api/v1/museum —— V2.0 18 座大都会分馆里程碑领奖 + 563 镇馆名录索引 + ❤️ 心愿单追踪
import { buildClientProfile, jsonWithCookie, loadUserFromRequest, saveUserOptimistic } from "./_auth.js";
import { grantBonusCrates, recordLedger } from "./_economy.js";
import {
  HALL_REWARDS,
  computeMuseumHalls,
  getCard,
  getIconicCatalogIds,
  getUrCatalogIds,
  ownedIds,
} from "./_catalog.js";

const MAX_WISHLIST = 12;

export async function onRequestGet({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  return jsonWithCookie({
    ok: true,
    iconic_iids: getIconicCatalogIds(),
    ur_iids: getUrCatalogIds(),
    max_wishlist: MAX_WISHLIST,
    hall_rewards: HALL_REWARDS,
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");

  if (action === "claim_hall") {
    const dept = String(body.dept || "").trim();
    if (!dept) return jsonWithCookie({ error: "Missing department" }, 400);

    const ownedCards = ownedIds(user.bitmap).map((id) => getCard(id)).filter(Boolean);
    user.entitlements.halls_claimed = user.entitlements.halls_claimed && typeof user.entitlements.halls_claimed === "object"
      ? user.entitlements.halls_claimed
      : {};
    const halls = computeMuseumHalls(ownedCards, user.entitlements.halls_claimed);
    const target = halls.find((h) => h.dept === dept);
    if (!target) return jsonWithCookie({ error: "Unknown museum hall" }, 404);
    if (!target.can_claim || !target.next_claim_level || !target.next_claim_reward) {
      return jsonWithCookie({ error: "No claimable milestone for this hall yet", code: "HALL_NOT_READY" }, 409);
    }

    const rew = target.next_claim_reward;
    user.entitlements.halls_claimed[dept] = target.next_claim_level;
    if (rew.dust > 0) user.dust += rew.dust;
    const cratesAdded = rew.free_crates > 0 ? grantBonusCrates(user, rew.free_crates) : 0;
    if (rew.mahogany_crates > 0) {
      user.entitlements.mahogany_crates = (Number(user.entitlements.mahogany_crates) || 0) + rew.mahogany_crates;
    }

    try {
      await saveUserOptimistic(env, user);
    } catch (err) {
      const isConflict = String(err?.message || "") === "OPTIMISTIC_LOCK_CONFLICT";
      return jsonWithCookie({ error: isConflict ? "Concurrent claim, please retry" : "Save failed" }, isConflict ? 409 : 500);
    }
    const refKey = `${dept}:lv${target.next_claim_level}`;
    if (rew.dust > 0) await recordLedger(env, { user, resource: "dust", delta: rew.dust, source: "museum_hall", refId: refKey });
    if (cratesAdded > 0) await recordLedger(env, { user, resource: "bonus_crates", delta: cratesAdded, source: "museum_hall", refId: refKey });
    if (rew.mahogany_crates > 0) await recordLedger(env, { user, resource: "mahogany_crates", delta: rew.mahogany_crates, source: "museum_hall", refId: refKey });

    const profile = await buildClientProfile(env, user);
    return jsonWithCookie({
      ok: true,
      action,
      dept,
      claimed_level: target.next_claim_level,
      reward: rew,
      profile,
    });
  }

  if (action === "toggle_wishlist") {
    const iid = Number(body.iid);
    if (!Number.isInteger(iid) || !getCard(iid)) {
      return jsonWithCookie({ error: "Invalid artifact ID" }, 400);
    }
    const list = Array.isArray(user.entitlements.wishlist)
      ? user.entitlements.wishlist.map(Number).filter((x) => Number.isInteger(x))
      : [];
    const idx = list.indexOf(iid);
    let added = false;
    if (idx >= 0) {
      list.splice(idx, 1);
      added = false;
    } else {
      if (list.length >= MAX_WISHLIST) {
        return jsonWithCookie({ error: `Wishlist limit reached (max ${MAX_WISHLIST})`, code: "WISHLIST_FULL" }, 400);
      }
      list.push(iid);
      added = true;
    }
    user.entitlements.wishlist = list;

    try {
      await saveUserOptimistic(env, user);
    } catch (err) {
      const isConflict = String(err?.message || "") === "OPTIMISTIC_LOCK_CONFLICT";
      return jsonWithCookie({ error: isConflict ? "Concurrent update, please retry" : "Save failed" }, isConflict ? 409 : 500);
    }

    const profile = await buildClientProfile(env, user);
    return jsonWithCookie({
      ok: true,
      action,
      iid,
      added,
      wishlist: list,
      profile,
    });
  }

  return jsonWithCookie({ error: `Unsupported museum action: ${action}` }, 400);
}
