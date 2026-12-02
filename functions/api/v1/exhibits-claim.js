// POST /api/v1/exhibits-claim —— 领取已集满 5 张的微型主题策展册奖励
// V3.1 首周奖励节奏平滑化：前 3 本策展册保留 +1 高闪红木箱 + 100 金粉（强新手正反馈）；
// 第 4 本起改为每满 3 本（#6/#9/#12/#15/#18）发放高闪红木箱 + 80 金粉，中间册发放 +1 永久奖励木箱 + 60 金粉，避免首日 18 个红木箱雪崩！
import { buildClientProfile, jsonWithCookie, loadUserFromRequest, saveUserOptimistic } from "./_auth.js";
import { EXHIBITS, getCard, ownedIds } from "./_catalog.js";
import { grantBonusCrates, recordLedger } from "./_economy.js";

function countClaimedBits(mask) {
  let m = mask | 0;
  let n = 0;
  while (m) {
    m &= m - 1;
    n++;
  }
  return n;
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const exId = Number(body.exhibit_id);
  const ex = EXHIBITS[exId];
  if (!ex) return jsonWithCookie({ error: "Invalid exhibit_id" }, 400);

  if ((user.exhibits_mask & (1 << ex.id)) !== 0) {
    return jsonWithCookie({ error: "Exhibit reward already claimed" }, 409);
  }

  const ownedCards = ownedIds(user.bitmap).map((id) => getCard(id)).filter(Boolean);
  const matchedCount = ownedCards.filter((c) => ex.test(c)).length;
  if (matchedCount < 5) {
    return jsonWithCookie({ error: `Need 5 matching artifacts (currently ${matchedCount})` }, 400);
  }

  user.exhibits_mask |= 1 << ex.id;
  const claimedSeq = countClaimedBits(user.exhibits_mask);
  const isMahoganyMilestone = claimedSeq <= 3 || claimedSeq % 3 === 0;
  const mahoganyGain = isMahoganyMilestone ? 1 : 0;
  const bonusCrateGain = isMahoganyMilestone ? 0 : 1;
  const dustGain = claimedSeq <= 3 ? 100 : isMahoganyMilestone ? 80 : 60;

  if (mahoganyGain > 0) {
    user.entitlements.mahogany_crates = (user.entitlements.mahogany_crates || 0) + mahoganyGain;
  }
  let bonusCrateAdded = 0;
  if (bonusCrateGain > 0) {
    bonusCrateAdded = grantBonusCrates(user, bonusCrateGain);
  }
  user.dust += dustGain;

  await saveUserOptimistic(env, user);
  await recordLedger(env, { user, resource: "dust", delta: dustGain, source: "exhibit_claim", refId: `ex${ex.id}` });
  if (mahoganyGain > 0) {
    await recordLedger(env, { user, resource: "mahogany_crates", delta: mahoganyGain, source: "exhibit_claim", refId: `ex${ex.id}` });
  }
  if (bonusCrateAdded > 0) {
    await recordLedger(env, { user, resource: "bonus_crates", delta: bonusCrateAdded, source: "exhibit_claim", refId: `ex${ex.id}` });
  }

  const profile = await buildClientProfile(env, user);
  return jsonWithCookie({
    ok: true,
    exhibit_id: ex.id,
    claimed_seq: claimedSeq,
    reward: { mahogany_crates: mahoganyGain, bonus_crates: bonusCrateAdded, dust: dustGain },
    profile,
  });
}
