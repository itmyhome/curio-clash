// POST /api/v1/exhibits-snipe —— 5 卡策展册 4/5 临门一脚确定性明牌借调（0 随机：支持金粉 / 拉新借调令 / Mock $0.99）
import { buildClientProfile, jsonWithCookie, loadUserFromRequest, saveUserOptimistic } from "./_auth.js";
import {
  EXHIBITS,
  getCard,
  hydrateCards,
  ownedIds,
  pickExhibitSnipeCandidates,
  setBit,
  toRevealCardObj,
} from "./_catalog.js";

const SNIPE_DUST_COST = 300;

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const exId = Number(body.exhibit_id);
  const ex = EXHIBITS[exId];
  if (!ex) return jsonWithCookie({ error: "Invalid exhibit_id" }, 400);

  if ((user.exhibits_mask & (1 << ex.id)) !== 0) {
    return jsonWithCookie({ error: "Exhibit already completed" }, 409);
  }

  const ownedCards = ownedIds(user.bitmap).map((id) => getCard(id)).filter(Boolean);
  const matchedCount = ownedCards.filter((c) => ex.test(c)).length;
  if (matchedCount !== 4) {
    return jsonWithCookie({ error: "Snipe is unlocked when exhibit progress reaches 4 / 5" }, 400);
  }

  const seed = `${user.id}|${ex.id}|${user.crates_date}`;
  const cands = pickExhibitSnipeCandidates(ex.id, user.bitmap, seed);
  if (!cands.length) return jsonWithCookie({ error: "No available candidates left" }, 404);

  const hydrated = await hydrateCards(
    cands.map((c) => c.iid),
    env,
    request.url
  );
  const publicCands = cands.map((c) => toRevealCardObj(hydrated.get(c.iid)));

  if (body.mode !== "claim") {
    return jsonWithCookie({
      ok: true,
      exhibit_id: ex.id,
      dust_cost: SNIPE_DUST_COST,
      loan_permits: user.entitlements.loan_permits || 0,
      candidates: publicCands,
    });
  }

  // 执行确定性明牌借调
  const targetIid = Number(body.iid);
  const picked = cands.find((c) => c.iid === targetIid);
  if (!picked) return jsonWithCookie({ error: "Selected artifact is not in today's 3-card offer" }, 400);

  const method = String(body.method || "dust");
  if (method === "permit") {
    if ((user.entitlements.loan_permits || 0) <= 0) {
      return jsonWithCookie({ error: "No Loan Permits available (invite 1 friend to earn one)" }, 400);
    }
    user.entitlements.loan_permits -= 1;
  } else if (method === "dust") {
    if (user.dust < SNIPE_DUST_COST) {
      return jsonWithCookie({ error: `Need ${SNIPE_DUST_COST} Curator Dust` }, 400);
    }
    user.dust -= SNIPE_DUST_COST;
  } else if (method === "mock_pay") {
    if (!body.age_confirmed) {
      return jsonWithCookie({ error: "Age confirmation (13+) is required" }, 400);
    }
  } else {
    return jsonWithCookie({ error: "Unsupported acquisition method" }, 400);
  }

  setBit(user.bitmap, picked.iid);
  await saveUserOptimistic(env, user);
  const profile = await buildClientProfile(env, user);

  return jsonWithCookie({
    ok: true,
    acquired: toRevealCardObj(hydrated.get(picked.iid)),
    method,
    profile,
  });
}
