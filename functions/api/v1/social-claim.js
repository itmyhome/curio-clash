// GET & POST /api/v1/social-claim —— 查询或成交 /t/{code} 馆际换卡函（同档 1 换 1 + 盲盒互换）与 /g/{code} 吐槽赠礼箱
import {
  buildClientProfile,
  hydrateUserRow,
  isPassActive,
  jsonWithCookie,
  loadUserById,
  loadUserFromRequest,
  saveUserOptimistic,
} from "./_auth.js";
import { siteDay } from "./_calendar.js";
import { clearBit, countBits, getCard, hasBit, hydrateCards, isCardInShowcase, setBit, toRevealCardObj } from "./_catalog.js";
import { appendProvenanceSeal, normalizeSealText } from "./_workshop_config.js";

export async function onRequestGet({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const url = new URL(request.url);
  const code = String(url.searchParams.get("code") || "").trim().toUpperCase().slice(0, 12);
  if (!code) return jsonWithCookie({ error: "Missing code" }, 400);

  const link = await env.DB.prepare(`SELECT * FROM social_links WHERE code = ?`).bind(code).first();
  if (!link) return jsonWithCookie({ error: "Link not found or expired" }, 404);

  const user = await loadUserFromRequest(request, env);
  const isCreator = user && user.id === link.creator_id;
  const hideOffer = link.kind === "trade" && link.is_blind && link.status === "open" && !isCreator;

  let offerCard = null;
  let counterCard = null;
  const toHydrate = [];
  if (!hideOffer) toHydrate.push(link.offer_iid);
  if (link.counter_iid) toHydrate.push(link.counter_iid);
  if (toHydrate.length) {
    const map = await hydrateCards(toHydrate, env, request.url);
    if (!hideOffer && map.has(link.offer_iid)) offerCard = toRevealCardObj(map.get(link.offer_iid));
    if (link.counter_iid && map.has(link.counter_iid)) counterCard = toRevealCardObj(map.get(link.counter_iid));
  }

  return jsonWithCookie({
    ok: true,
    link: {
      code: link.code,
      kind: link.kind,
      creator_tag: link.creator_tag,
      offer_tier: link.offer_tier,
      want_tag: link.want_tag,
      is_blind: Boolean(link.is_blind),
      note: link.note,
      status: link.status,
      claimed_tag: link.claimed_tag,
      is_creator: Boolean(isCreator),
      offer_card: offerCard,
      counter_card: counterCard,
    },
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const code = String(body.code || "").trim().toUpperCase().slice(0, 12);
  const action = String(body.action || "claim");

  const link = await env.DB.prepare(`SELECT * FROM social_links WHERE code = ?`).bind(code).first();
  if (!link) return jsonWithCookie({ error: "Link not found" }, 404);

  // 发单人撤回尚未成交的换卡/赠礼，按原托管来源（dup 或 bitmap）精确归还
  if (action === "cancel") {
    if (link.creator_id !== user.id) return jsonWithCookie({ error: "Not your link" }, 403);
    if (link.status !== "open") return jsonWithCookie({ error: "Link already closed" }, 409);
    const upd = await env.DB.prepare(`UPDATE social_links SET status = 'cancelled' WHERE code = ? AND status = 'open'`)
      .bind(code)
      .run();
    if ((upd?.meta?.changes ?? 1) === 0) return jsonWithCookie({ error: "Already claimed" }, 409);

    const escrow = user.entitlements?.social_escrow?.[code];
    const restoredRefunded = escrow?.refunded === false ? false : true;
    if (escrow?.source === "bitmap") {
      const wasNewRestore = setBit(user.bitmap, link.offer_iid);
      if (!wasNewRestore) {
        user.dup_tray.push({ iid: link.offer_iid, tier: link.offer_tier, refunded: restoredRefunded });
      }
    } else {
      if (!hasBit(user.bitmap, link.offer_iid)) {
        setBit(user.bitmap, link.offer_iid);
      } else {
        user.dup_tray.push({ iid: link.offer_iid, tier: link.offer_tier, refunded: restoredRefunded });
      }
    }
    if (user.entitlements?.social_escrow) {
      delete user.entitlements.social_escrow[code];
    }

    try {
      await saveUserOptimistic(env, user);
    } catch (err) {
      await env.DB.prepare(`UPDATE social_links SET status = 'open' WHERE code = ? AND status = 'cancelled'`)
        .bind(code)
        .run()
        .catch(() => {});
      const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
      return jsonWithCookie(
        { error: "Concurrent update conflict while cancelling, please retry", code: "CANCEL_CONFLICT_RETRYABLE" },
        isConflict ? 409 : 500
      );
    }
    return jsonWithCookie({ ok: true, cancelled: true, profile: await buildClientProfile(env, user) });
  }

  if (link.status !== "open") {
    return jsonWithCookie({ error: "This crate has already been claimed!" }, 409);
  }
  if (link.creator_id === user.id) {
    return jsonWithCookie({ error: "Cannot claim your own link — share it with a friend!" }, 400);
  }

  // ① 吐槽赠礼拉新箱 /g/{code}：零门槛直接拆箱收卡（带写库冲突自动回滚链接状态）！
  if (link.kind === "gift") {
    const upd = await env.DB.prepare(
      `UPDATE social_links SET status = 'claimed', claimed_by = ?, claimed_tag = ?, claimed_at = CURRENT_TIMESTAMP
       WHERE code = ? AND status = 'open'`
    )
      .bind(user.id, user.short_tag, code)
      .run();
    if ((upd?.meta?.changes ?? 1) === 0) return jsonWithCookie({ error: "Already claimed" }, 409);

    const isNew = setBit(user.bitmap, link.offer_iid);
    const offerKey = String(link.offer_iid);
    const giftCreator = await loadUserById(env, link.creator_id).catch(() => null);
    const inheritedSeals = Array.isArray(giftCreator?.provenance?.[offerKey]?.seals)
      ? giftCreator.provenance[offerKey].seals
      : [];
    const baseGiftProv = {
      ...(user.provenance[offerKey] || {}),
      fromTag: link.creator_tag,
      kind: "gift",
      at: siteDay(),
      seals: [...inheritedSeals, ...(Array.isArray(user.provenance[offerKey]?.seals) ? user.provenance[offerKey].seals : [])].slice(-6),
    };
    user.provenance[offerKey] = appendProvenanceSeal(baseGiftProv, {
      owner_tag: link.creator_tag,
      text: normalizeSealText("", link.creator_tag),
      style: "square_zhu",
      at: siteDay(),
    });
    if (!user.slabs[offerKey] && giftCreator?.slabs?.[offerKey]) {
      user.slabs[offerKey] = { ...giftCreator.slabs[offerKey] };
    }
    // V3.1 经济止血：社交互赠不再无中生有增发 +25 重复金粉；已有同款仅记为已结算副卡（可用于升星/再换卡）并继承馆藏印章与硬壳
    if (!isNew) {
      user.dup_tray.push({ iid: link.offer_iid, tier: link.offer_tier, refunded: true });
      if (user.dup_tray.length > 20) user.dup_tray.shift();
    }

    try {
      await saveUserOptimistic(env, user);
    } catch (err) {
      await env.DB.prepare(
        `UPDATE social_links SET status = 'open', claimed_by = '', claimed_tag = '', claimed_at = '' WHERE code = ?`
      )
        .bind(code)
        .run()
        .catch(() => {});
      const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
      return jsonWithCookie(
        { error: "Concurrent update conflict, please retry claiming gift", code: "GIFT_CONFLICT_RETRYABLE" },
        isConflict ? 409 : 500
      );
    }

    const map = await hydrateCards([link.offer_iid], env, request.url);
    return jsonWithCookie({
      ok: true,
      kind: "gift",
      is_new: isNew,
      received: toRevealCardObj(map.get(link.offer_iid), user.slabs[offerKey], user.provenance[offerKey]),
      note: link.note,
      from_tag: link.creator_tag,
      profile: await buildClientProfile(env, user),
    });
  }

  // ② 馆际同档异步换卡 /t/{code}
  const passOn = isPassActive(user.entitlements);
  const dailyLimit = passOn ? 5 : 2;
  if ((user.ref_daily.trades_used || 0) >= dailyLimit) {
    return jsonWithCookie(
      { error: `Daily trade limit reached (${dailyLimit}/day). Upgrade Night-Shift Pass for 5/day!` },
      429
    );
  }

  const counterIid = Number(body.counter_iid);
  const counterCard = getCard(counterIid);
  if (!counterCard) return jsonWithCookie({ error: "Pick an artifact to trade back" }, 400);
  if (counterCard.tier !== link.offer_tier) {
    return jsonWithCookie({ error: `Fair trade rule: must offer a ${link.offer_tier}-tier artifact` }, 400);
  }
  if (counterCard.tier === "UR" && user.total_duels < 3) {
    return jsonWithCookie({ error: "Play at least 3 duels before trading UR masterpieces" }, 400);
  }

  // V1.5.1 经济补丁：优先使用 dup_tray 重复卡或新手首单特权；若无重复卡，允许用未上阵展柜的同档闲置真卡 1 换 1 转移所有权！
  const dupIdx = user.dup_tray.findIndex((d) => Number(d.iid) === counterIid);
  const isNewbieFirstTrade = dupIdx < 0 && user.total_duels <= 2 && hasBit(user.bitmap, counterIid) && (user.ref_daily.trades_used || 0) === 0;
  const canUseSpareOwned =
    dupIdx < 0 &&
    !isNewbieFirstTrade &&
    hasBit(user.bitmap, counterIid) &&
    !isCardInShowcase(user.showcase, counterIid) &&
    countBits(user.bitmap) >= 10;

  if (dupIdx < 0 && !isNewbieFirstTrade && !canUseSpareOwned) {
    return jsonWithCookie(
      { error: "Select a matching-tier duplicate, or an un-showcased spare artifact from your Vault (keep ≥10 cards)" },
      400
    );
  }

  const creatorOrigRow = await env.DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(link.creator_id).first();
  if (!creatorOrigRow) {
    return jsonWithCookie({ error: "Trade creator account no longer exists" }, 404);
  }
  const creator = hydrateUserRow(creatorOrigRow);

  // 原子抢单（防止两个好友同时点成交造成双发）
  const upd = await env.DB.prepare(
    `UPDATE social_links SET status = 'claimed', claimed_by = ?, claimed_tag = ?, counter_iid = ?, claimed_at = CURRENT_TIMESTAMP
     WHERE code = ? AND status = 'open'`
  )
    .bind(user.id, user.short_tag, counterIid, code)
    .run();
  if ((upd?.meta?.changes ?? 1) === 0) return jsonWithCookie({ error: "Someone just beat you to this trade!" }, 409);

  const rollbackLinkOpen = async () => {
    await env.DB.prepare(
      `UPDATE social_links SET status = 'open', claimed_by = '', claimed_tag = '', counter_iid = NULL, claimed_at = '' WHERE code = ?`
    )
      .bind(code)
      .run()
      .catch(() => {});
  };

  const offerKey = String(link.offer_iid);
  const counterKey = String(counterIid);
  const creatorOfferSeals = Array.isArray(creator.provenance?.[offerKey]?.seals)
    ? creator.provenance[offerKey].seals
    : [];
  const receiverCounterSeals = Array.isArray(user.provenance[counterKey]?.seals)
    ? user.provenance[counterKey].seals
    : [];

  // 1. 先准备并提交发单人 creator 资产（若 creator 保存失败，此时接单人 user 尚未写库，直接回滚 social_links 为 open 返回 409！）
  const creatorIsNew = setBit(creator.bitmap, counterIid);
  if (!creatorIsNew) {
    // V3.1 经济止血：换卡属于存量藏品交换，不再额外凭空印 +25 重复金粉；副卡标为 refunded:true 供升星/再换卡
    creator.dup_tray.push({ iid: counterIid, tier: counterCard.tier, refunded: true });
    if (creator.dup_tray.length > 20) creator.dup_tray.shift();
  }
  const baseCreatorProv = {
    ...(creator.provenance[counterKey] || {}),
    fromTag: user.short_tag,
    kind: link.is_blind ? "blind_trade" : "trade",
    at: siteDay(),
    seals: [...receiverCounterSeals, ...(Array.isArray(creator.provenance[counterKey]?.seals) ? creator.provenance[counterKey].seals : [])].slice(-6),
  };
  creator.provenance[counterKey] = appendProvenanceSeal(baseCreatorProv, {
    owner_tag: user.short_tag,
    text: normalizeSealText("", user.short_tag),
    style: "square_zhu",
    at: siteDay(),
  });
  if (!creator.slabs[counterKey] && user.slabs[counterKey]) {
    creator.slabs[counterKey] = { ...user.slabs[counterKey] };
  }
  if (creator.entitlements?.social_escrow) {
    delete creator.entitlements.social_escrow[code];
  }

  try {
    await saveUserOptimistic(env, creator);
  } catch (err) {
    await rollbackLinkOpen();
    const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
    return jsonWithCookie(
      { error: "Trade creator inventory conflict — trade was not finalized, please retry", code: "TRADE_CONFLICT_RETRYABLE" },
      isConflict ? 409 : 500
    );
  }

  // 2. 再准备并提交接单人 user 资产（若接单人写库冲突，则回滚已提交的 creator 原档与 social_links，保证双方资产 100% 一致！）
  if (dupIdx >= 0) user.dup_tray.splice(dupIdx, 1);
  else if (canUseSpareOwned) clearBit(user.bitmap, counterIid);
  const receiverIsNew = setBit(user.bitmap, link.offer_iid);
  if (!receiverIsNew) {
    // V3.1 经济止血：换卡不额外增发重复金粉，副卡标为 refunded:true
    user.dup_tray.push({ iid: link.offer_iid, tier: link.offer_tier, refunded: true });
    if (user.dup_tray.length > 20) user.dup_tray.shift();
  }
  const baseRecvProv = {
    ...(user.provenance[offerKey] || {}),
    fromTag: link.creator_tag,
    kind: link.is_blind ? "blind_trade" : "trade",
    at: siteDay(),
    seals: [...creatorOfferSeals, ...(Array.isArray(user.provenance[offerKey]?.seals) ? user.provenance[offerKey].seals : [])].slice(-6),
  };
  user.provenance[offerKey] = appendProvenanceSeal(baseRecvProv, {
    owner_tag: link.creator_tag,
    text: normalizeSealText("", link.creator_tag),
    style: "square_zhu",
    at: siteDay(),
  });
  if (!user.slabs[offerKey] && creator.slabs?.[offerKey]) {
    user.slabs[offerKey] = { ...creator.slabs[offerKey] };
  }
  user.ref_daily.trades_used = (user.ref_daily.trades_used || 0) + 1;

  try {
    await saveUserOptimistic(env, user);
  } catch (err) {
    const restoreCreator = hydrateUserRow(creatorOrigRow);
    restoreCreator.version = creator.version;
    await saveUserOptimistic(env, restoreCreator).catch(() => {});
    await rollbackLinkOpen();
    const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
    return jsonWithCookie(
      { error: "Concurrent inventory conflict — trade was rolled back, please retry", code: "TRADE_CONFLICT_RETRYABLE" },
      isConflict ? 409 : 500
    );
  }

  const map = await hydrateCards([link.offer_iid, counterIid], env, request.url);
  return jsonWithCookie({
    ok: true,
    kind: "trade",
    is_blind: Boolean(link.is_blind),
    is_new: receiverIsNew,
    received: toRevealCardObj(map.get(link.offer_iid), user.slabs[offerKey], user.provenance[offerKey]),
    sent: toRevealCardObj(map.get(counterIid)),
    from_tag: link.creator_tag,
    profile: await buildClientProfile(env, user),
  });
}
