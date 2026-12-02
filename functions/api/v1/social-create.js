// POST /api/v1/social-create —— 用多余副本创建 /t/{code} 馆际异步换卡函（支持盲盒互换）或 /g/{code} 吐槽赠礼拉新箱
import { buildClientProfile, jsonWithCookie, loadUserFromRequest, randomCode, saveUserOptimistic } from "./_auth.js";
import { clearBit, countBits, getCard, hasBit, isCardInShowcase } from "./_catalog.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const kind = body.kind === "gift" ? "gift" : "trade";
  const offerIid = Number(body.offer_iid);
  const card = getCard(offerIid);
  if (!card) return jsonWithCookie({ error: "Unknown artifact" }, 400);

  if (!hasBit(user.bitmap, offerIid)) {
    return jsonWithCookie({ error: "Artifact not owned" }, 400);
  }

  // 防小号倒 UR：UR 换卡要求发起者至少打满 3 局
  if (kind === "trade" && card.tier === "UR" && user.total_duels < 3) {
    return jsonWithCookie({ error: "Play at least 3 duels before trading UR masterpieces" }, 400);
  }

  // V1.5.1 经济补丁 + CC-03 托管一致性：优先消耗 dup_tray 重复卡；若无重复卡，允许用未上阵展柜的闲置真卡（保底保留 10 张出战卡）发起换卡，并精确记录托管来源
  const dupIdx = user.dup_tray.findIndex((d) => Number(d.iid) === offerIid);
  let escrowSource = "dup";
  let escrowRefunded = true;
  if (dupIdx >= 0) {
    const [picked] = user.dup_tray.splice(dupIdx, 1);
    escrowSource = "dup";
    escrowRefunded = picked?.refunded === false ? false : true;
  } else {
    if (kind === "gift") {
      return jsonWithCookie(
        { error: "Gifts require a duplicate in your Duplicate Tray (use Trade /t/ to swap non-duplicate spare cards 1-for-1!)" },
        400
      );
    }
    if (isCardInShowcase(user.showcase, offerIid)) {
      return jsonWithCookie({ error: "Remove this artifact from your 10-card Showcase before trading it" }, 400);
    }
    if (countBits(user.bitmap) <= 10) {
      return jsonWithCookie({ error: "Keep at least 10 artifacts in your Vault for dueling before trading non-duplicates" }, 400);
    }
    clearBit(user.bitmap, offerIid);
    escrowSource = "bitmap";
  }

  const wantTag = String(body.want_tag || "any").slice(0, 32);
  const isBlind = kind === "trade" && body.is_blind ? 1 : 0;
  const note = String(body.note || "").trim().slice(0, 120);
  const code = randomCode(7);

  if (!user.entitlements.social_escrow || typeof user.entitlements.social_escrow !== "object") {
    user.entitlements.social_escrow = {};
  }
  user.entitlements.social_escrow[code] = {
    iid: offerIid,
    tier: card.tier,
    source: escrowSource,
    refunded: escrowRefunded,
  };

  // CC-03：先建 open 链接，再提交用户扣卡；若用户乐观锁保存失败则立刻删除新建链接，保证绝不出现“卡被扣但无链接”或“有链接但未扣卡”
  await env.DB.prepare(
    `INSERT INTO social_links (code, kind, creator_id, creator_tag, offer_iid, offer_tier, want_tag, is_blind, note, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`
  )
    .bind(code, kind, user.id, user.short_tag, offerIid, card.tier, wantTag, isBlind, note)
    .run();

  try {
    await saveUserOptimistic(env, user);
  } catch (err) {
    await env.DB.prepare(`DELETE FROM social_links WHERE code = ?`).bind(code).run().catch(() => {});
    const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
    return jsonWithCookie(
      { error: "Inventory update conflict while creating link, please retry", code: "CREATE_CONFLICT_RETRYABLE" },
      isConflict ? 409 : 500
    );
  }

  const origin = new URL(request.url).origin;
  const pathPrefix = kind === "gift" ? "g" : "t";
  return jsonWithCookie({
    ok: true,
    code,
    kind,
    url: `${origin}/${pathPrefix}/${code}?ref=${user.ref_code}`,
    profile: await buildClientProfile(env, user),
  });
}
