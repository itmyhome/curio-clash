// POST /api/v1/showcase-save —— 校验并保存 10 卡出战展柜（按稀有度上限：UR≤2, SSR≤2, SR≤4, R≤5, N≤5）
import { buildClientProfile, jsonWithCookie, loadUserFromRequest, saveUserOptimistic } from "./_auth.js";
import { autoBuildShowcase, getCard, ownedIds, validateShowcase } from "./_catalog.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const maxSlots = Math.max(1, Number(user.entitlements.deck_slots) || 1);
  const slotIdx = Math.max(0, Math.min(maxSlots - 1, parseInt(body.slot_idx ?? user.showcase.active ?? 0, 10) || 0));

  while (user.showcase.slots.length < maxSlots) user.showcase.slots.push([]);

  // 仅切换已激活槽位
  if (body.action === "switch") {
    user.showcase.active = slotIdx;
    await saveUserOptimistic(env, user);
    return jsonWithCookie({ ok: true, profile: await buildClientProfile(env, user) });
  }

  // 一键智能配队
  let targetDeck = body.iids;
  if (body.action === "auto") {
    const ownedCards = ownedIds(user.bitmap).map((id) => getCard(id)).filter(Boolean);
    targetDeck = autoBuildShowcase(ownedCards);
    if (!targetDeck) {
      return jsonWithCookie({ error: "Open more crates first to meet the 10-card tier caps (UR≤2, SSR≤2, SR≤4, R≤5, N≤5)" }, 400);
    }
  }

  const check = validateShowcase(targetDeck, user.bitmap);
  if (!check.ok) {
    return jsonWithCookie({ error: check.error }, 400);
  }

  user.showcase.slots[slotIdx] = targetDeck.map(Number);
  user.showcase.active = slotIdx;
  await saveUserOptimistic(env, user);

  return jsonWithCookie({
    ok: true,
    slot_idx: slotIdx,
    stats: { tier_counts: check.tierCounts },
    profile: await buildClientProfile(env, user),
  });
}
