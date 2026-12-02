// GET & POST /api/v1/workshop —— V1.5 镇馆精修与鉴评工坊：
// 1. star_up：1★ -> 2★ -> 3★ 满星精修（优先免费消耗同款重复卡，否则消耗 60 / 120 金粉；2★ 解锁灵魂词条，3★ 晋升大师词条）
// 2. reroll_perk：35 金粉重铸文物灵魂词条（必定不与当前词条重复）
// 3. equip_gear：50 金粉挂载/切换 Oopbuy 跨境打包配件（卸下免费）
// 4. grade_slab：150 金粉首次送检 / 80 金粉重评刷黑标 10.0（含全服唯一钢印流水号、4 维子分、5 款 3D 闪膜、4 次重评必出黑标 10.0 保底）
// 5. switch_foil：25 金粉为已评级卡更换 3D 全息闪卡镀层或铭牌
// 6. stamp_seal：乾隆式朱红藏家鉴藏印（单卡首次盖印 0 金粉免费，重刻改字 20 金粉；换卡/赠礼时印章随卡流转叠加）

import {
  buildClientProfile,
  jsonWithCookie,
  loadUserFromRequest,
  saveUserOptimistic,
} from "./_auth.js";
import { DUST_BY_TIER, clearBit, countBits, getCard, hasBit, isCardInShowcase } from "./_catalog.js";
import { notifyDiscordHighlight } from "./_discord.js";
import { recordLedger } from "./_economy.js";
import {
  EQUIP_GEAR_COST,
  GEAR_MAP,
  PERK_MAP,
  REROLL_PERK_COST,
  SEAL_RECARVE_COST,
  SEAL_STYLES,
  SLAB_FOIL_SWITCH_COST,
  SLAB_GRADE_COST,
  SLAB_REGRADE_COST,
  STAR_COSTS_BY_TIER,
  STAR_UPGRADE_COSTS,
  WORKSHOP_FOILS,
  WORKSHOP_GEARS,
  WORKSHOP_PERKS,
  appendProvenanceSeal,
  getStarUpgradeCost,
  normalizeSealText,
  rollRandomPerk,
  rollSlabGrade,
} from "./_workshop_config.js";

export async function onRequestGet({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  return jsonWithCookie({
    ok: true,
    costs: {
      star_up: STAR_UPGRADE_COSTS,
      star_by_tier: STAR_COSTS_BY_TIER,
      reroll_perk: REROLL_PERK_COST,
      equip_gear: EQUIP_GEAR_COST,
      slab_grade: SLAB_GRADE_COST,
      slab_regrade: SLAB_REGRADE_COST,
      slab_foil_switch: SLAB_FOIL_SWITCH_COST,
      seal_recarve: SEAL_RECARVE_COST,
      salvage_by_tier: DUST_BY_TIER,
    },
    perks: WORKSHOP_PERKS,
    gears: WORKSHOP_GEARS,
    foils: Object.values(WORKSHOP_FOILS),
    seal_styles: Object.values(SEAL_STYLES),
  });
}

export async function onRequestPost({ request, env, waitUntil }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "").trim();
  const iid = Number(body.iid);
  const card = getCard(iid);
  if (!card || !hasBit(user.bitmap, iid)) {
    return jsonWithCookie({ error: "You must own this artifact in your Vault first" }, 400);
  }

  const key = String(iid);
  const prevSlab = user.slabs[key] && typeof user.slabs[key] === "object" ? { ...user.slabs[key] } : {};

  // ① 镇馆精修升星（1★ -> 2★ -> 3★ 满星封顶）
  if (action === "star_up") {
    const curStar = Math.max(1, Math.min(3, Number(prevSlab.star) || 1));
    if (curStar >= 3) {
      return jsonWithCookie({ error: "Already at max 3★ Masterpiece level" }, 409);
    }
    const targetStar = curStar + 1;
    const dupIdx = Array.isArray(user.dup_tray)
      ? user.dup_tray.findIndex((d) => Number(d?.iid) === iid)
      : -1;
    const cost = dupIdx >= 0 ? 0 : getStarUpgradeCost(card.tier, targetStar);

    if (user.dust < cost) {
      return jsonWithCookie({ error: `Need ${cost} Gold Dust (you have ${user.dust})` }, 400);
    }
    if (dupIdx >= 0) {
      user.dup_tray.splice(dupIdx, 1);
    } else {
      user.dust -= cost;
    }

    const perkId = prevSlab.perk && PERK_MAP.has(prevSlab.perk)
      ? prevSlab.perk
      : rollRandomPerk("");

    user.slabs[key] = {
      ...prevSlab,
      star: targetStar,
      perk: perkId,
      kills: Number(prevSlab.kills) || 0,
      iconic_kills: Number(prevSlab.iconic_kills) || 0,
      max_slain_cm: Number(prevSlab.max_slain_cm) || 0,
    };

    await saveUserOptimistic(env, user);
    const perkObj = PERK_MAP.get(perkId);
    return jsonWithCookie({
      ok: true,
      action: "star_up",
      iid,
      star: targetStar,
      used_duplicate: dupIdx >= 0,
      dust_spent: cost,
      perk: perkObj,
      slab: user.slabs[key],
      profile: await buildClientProfile(env, user),
    });
  }

  // ② 重铸文物灵魂词条（2★ 及以上可洗词条）
  if (action === "reroll_perk") {
    const curStar = Math.max(1, Number(prevSlab.star) || 1);
    if (curStar < 2) {
      return jsonWithCookie({ error: "Upgrade to 2★ first to unlock Artifact Perks" }, 400);
    }
    if (user.dust < REROLL_PERK_COST) {
      return jsonWithCookie({ error: `Need ${REROLL_PERK_COST} Gold Dust to re-forge perk` }, 400);
    }
    user.dust -= REROLL_PERK_COST;
    const newPerkId = rollRandomPerk(prevSlab.perk || "");
    user.slabs[key] = {
      ...prevSlab,
      perk: newPerkId,
    };
    await saveUserOptimistic(env, user);
    return jsonWithCookie({
      ok: true,
      action: "reroll_perk",
      iid,
      dust_spent: REROLL_PERK_COST,
      perk: PERK_MAP.get(newPerkId),
      slab: user.slabs[key],
      profile: await buildClientProfile(env, user),
    });
  }

  // ③ 挂载 / 切换 / 卸下 Oopbuy 跨境打包配件
  if (action === "equip_gear") {
    const gearId = String(body.gear || "").trim();
    if (!gearId || gearId === "none") {
      delete prevSlab.gear;
      user.slabs[key] = prevSlab;
      await saveUserOptimistic(env, user);
      return jsonWithCookie({
        ok: true,
        action: "equip_gear",
        iid,
        gear: null,
        dust_spent: 0,
        slab: user.slabs[key],
        profile: await buildClientProfile(env, user),
      });
    }
    if (!GEAR_MAP.has(gearId)) {
      return jsonWithCookie({ error: "Invalid packing gear" }, 400);
    }
    if (prevSlab.gear === gearId) {
      return jsonWithCookie({ error: "This packing gear is already equipped" }, 409);
    }
    if (user.dust < EQUIP_GEAR_COST) {
      return jsonWithCookie({ error: `Need ${EQUIP_GEAR_COST} Gold Dust to pack & equip gear` }, 400);
    }
    user.dust -= EQUIP_GEAR_COST;
    user.slabs[key] = {
      ...prevSlab,
      star: Math.max(1, Number(prevSlab.star) || 1),
      gear: gearId,
    };
    await saveUserOptimistic(env, user);
    return jsonWithCookie({
      ok: true,
      action: "equip_gear",
      iid,
      gear: GEAR_MAP.get(gearId),
      dust_spent: EQUIP_GEAR_COST,
      slab: user.slabs[key],
      profile: await buildClientProfile(env, user),
    });
  }

  // ④ 大都会 × Oopbuy 权威鉴评封壳（1.0 ~ 10.0 评分 + 全服唯一流水号 + 5 款 3D 全息镀层）
  if (action === "grade_slab") {
    const isRegrade = Boolean(prevSlab.serial && prevSlab.grade);
    const cost = isRegrade ? SLAB_REGRADE_COST : SLAB_GRADE_COST;
    if (user.dust < cost) {
      return jsonWithCookie({ error: `Need ${cost} Gold Dust for Slab Grading` }, 400);
    }

    const foilKey = WORKSHOP_FOILS[body.foil] ? body.foil : (prevSlab.foil || "holo");
    const foilObj = WORKSHOP_FOILS[foilKey];
    const customLabel = String(body.label || prevSlab.label || "CURATOR CERTIFIED")
      .trim()
      .toUpperCase()
      .replace(/[<>"'`&\\]/g, "")
      .slice(0, 22) || "CURATOR CERTIFIED";

    let serial = prevSlab.serial || "";
    if (!serial) {
      await env.DB.prepare(`UPDATE slab_counter SET seq = seq + 1 WHERE id = 1`).run();
      const seqRow = await env.DB.prepare(`SELECT seq FROM slab_counter WHERE id = 1`).first();
      const serialNum = (seqRow && seqRow.seq) || 1;
      serial = `#${String(serialNum).padStart(5, "0")}`;
    }

    const attempts = (Number(prevSlab.grade_attempts) || 0) + 1;
    const rolled = rollSlabGrade(attempts);

    user.dust -= cost;
    user.entitlements.first_slab_used = true;
    user.slabs[key] = {
      ...prevSlab,
      star: Math.max(1, Number(prevSlab.star) || 1),
      serial,
      foil: foilObj.id,
      foil_name: foilObj.name,
      label: customLabel,
      grade: rolled.grade,
      grade_tier: rolled.grade_tier,
      grade_title: rolled.grade_title,
      grade_title_zh: rolled.grade_title_zh,
      subgrades: rolled.subgrades,
      grade_attempts: attempts,
      kills: Number(prevSlab.kills) || 0,
      iconic_kills: Number(prevSlab.iconic_kills) || 0,
      max_slain_cm: Number(prevSlab.max_slain_cm) || 0,
    };

    await saveUserOptimistic(env, user);

    if (rolled.grade_tier === "black_label" || rolled.grade_tier === "scarred") {
      const playerName = user.oopbuy_name ? `${user.oopbuy_name} (${user.short_tag})` : user.short_tag;
      notifyDiscordHighlight(env, waitUntil, {
        type: "slab_grade",
        title: rolled.grade_tier === "black_label"
          ? `🏆 全服黑标 10.0 诞生！${playerName} 鉴定出传世神品 ${serial}`
          : `💀 战损 1.0 孤品出土！${playerName} 鉴定出伊拉克成色 ${serial}`,
        description: `藏家 **${playerName}** 在镇馆鉴评工坊将 [${card.tier}] 藏品 #${iid} 评出 **${rolled.grade_title}**（全服钢印 ${serial}）！`,
      });
    }

    return jsonWithCookie({
      ok: true,
      action: "grade_slab",
      iid,
      is_regrade: isRegrade,
      dust_spent: cost,
      slab: user.slabs[key],
      profile: await buildClientProfile(env, user),
    });
  }

  // ⑤ 更换已封壳卡牌的 3D 全息镀层或铭牌
  if (action === "switch_foil") {
    if (!prevSlab.serial) {
      return jsonWithCookie({ error: "Grade & slab this artifact first before switching foil" }, 400);
    }
    const foilKey = WORKSHOP_FOILS[body.foil] ? body.foil : prevSlab.foil;
    if (!foilKey) return jsonWithCookie({ error: "Invalid foil type" }, 400);
    if (user.dust < SLAB_FOIL_SWITCH_COST) {
      return jsonWithCookie({ error: `Need ${SLAB_FOIL_SWITCH_COST} Gold Dust to switch 3D foil` }, 400);
    }
    const foilObj = WORKSHOP_FOILS[foilKey];
    const customLabel = body.label !== undefined
      ? (String(body.label).trim().toUpperCase().replace(/[<>"'`&\\]/g, "").slice(0, 22) || prevSlab.label)
      : prevSlab.label;

    user.dust -= SLAB_FOIL_SWITCH_COST;
    user.slabs[key] = {
      ...prevSlab,
      foil: foilObj.id,
      foil_name: foilObj.name,
      label: customLabel,
    };
    await saveUserOptimistic(env, user);
    return jsonWithCookie({
      ok: true,
      action: "switch_foil",
      iid,
      dust_spent: SLAB_FOIL_SWITCH_COST,
      slab: user.slabs[key],
      profile: await buildClientProfile(env, user),
    });
  }

  // ⑥ 乾隆式朱红藏家鉴藏印（单卡首次免费盖印，重刻 20 金粉；流转时自动叠印）
  if (action === "stamp_seal") {
    const curProv = user.provenance[key] && typeof user.provenance[key] === "object"
      ? { ...user.provenance[key] }
      : {};
    const existingSeals = Array.isArray(curProv.seals) ? curProv.seals : [];
    const alreadyStampedByMe = existingSeals.some((s) => s && s.owner_tag === user.short_tag);
    const cost = alreadyStampedByMe ? SEAL_RECARVE_COST : 0;

    if (user.dust < cost) {
      return jsonWithCookie({ error: `Need ${cost} Gold Dust to re-carve your collector seal` }, 400);
    }
    if (cost > 0) user.dust -= cost;

    const styleKey = SEAL_STYLES[body.seal_style] ? body.seal_style : "square_zhu";
    const sealText = normalizeSealText(body.seal_text, user.oopbuy_name || user.short_tag);
    const sealObj = {
      owner_tag: user.short_tag,
      text: sealText,
      style: styleKey,
      at: user.crates_date,
    };

    user.provenance[key] = appendProvenanceSeal(curProv, sealObj);
    await saveUserOptimistic(env, user);

    return jsonWithCookie({
      ok: true,
      action: "stamp_seal",
      iid,
      dust_spent: cost,
      seal: sealObj,
      provenance: user.provenance[key],
      profile: await buildClientProfile(env, user),
    });
  }

  // ⑦ V1.5.1 盘活 2.4 万大卡池：捐赠未上阵闲置卡或多余重复卡换取修复金粉
  if (action === "salvage_card") {
    const dustGain = DUST_BY_TIER[card.tier] || 15;
    const tray = Array.isArray(user.dup_tray) ? user.dup_tray : [];
    // V3.1 P1 严格白名单判定：仅显式标记 refunded === false 的 V3.1 新副本允许分解返粉；
    // 凡 V3.0 历史已返粉旧副本（缺少 refunded 字段，即 undefined）或社交换入副本（refunded: true）一律拒绝二次返粉！
    let dupIdx = tray.findIndex((d) => Number(d?.iid) === iid && d?.refunded === false);
    if (dupIdx < 0) dupIdx = tray.findIndex((d) => Number(d?.iid) === iid);

    if (dupIdx >= 0) {
      const dupObj = tray[dupIdx];
      if (!dupObj || dupObj.refunded !== false) {
        return jsonWithCookie(
          { error: "This duplicate already settled Dust (including legacy V3.0 duplicates) and can only be used for Star-Up or trading", code: "DUPLICATE_ALREADY_REFUNDED" },
          409
        );
      }
      user.dup_tray.splice(dupIdx, 1);
      user.dust += dustGain;
      await saveUserOptimistic(env, user);
      await recordLedger(env, { user, resource: "dust", delta: dustGain, source: "salvage_dup", refId: String(iid) });
      return jsonWithCookie({
        ok: true,
        action: "salvage_card",
        iid,
        from_duplicate: true,
        dust_gained: dustGain,
        profile: await buildClientProfile(env, user),
      });
    }

    if (isCardInShowcase(user.showcase, iid)) {
      return jsonWithCookie({ error: "Remove this artifact from your 10-card Showcase before donating it for Dust" }, 400);
    }
    if (countBits(user.bitmap) <= 10) {
      return jsonWithCookie({ error: "Keep at least 10 artifacts in your Vault for dueling before donating spare cards" }, 400);
    }

    clearBit(user.bitmap, iid);
    delete user.slabs[key];
    user.dust += dustGain;
    await saveUserOptimistic(env, user);

    return jsonWithCookie({
      ok: true,
      action: "salvage_card",
      iid,
      from_duplicate: false,
      dust_gained: dustGain,
      profile: await buildClientProfile(env, user),
    });
  }

  return jsonWithCookie({ error: "Unknown workshop action" }, 400);
}
