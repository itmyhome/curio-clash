// POST /api/v1/shop-mock —— 预埋 V1.1 确定性商店 Mock Checkout（0 付费随机箱、0 第三方商标；后续一键切换 Lemon Squeezy Webhook）
import {
  buildClientProfile,
  isPaidShopEnabled,
  isTestMockEnabled,
  jsonWithCookie,
  loadUserFromRequest,
  saveUserOptimistic,
} from "./_auth.js";
import { siteWeek } from "./_calendar.js";
import { getCard, hasBit } from "./_catalog.js";

const VALID_FOILS = {
  kintsugi: "Kintsugi Gold",
  obsidian: "Obsidian Prism",
  laser: "Security Laser",
};

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  // CC-01：生产环境默认关闭模拟商店发权；必须同时显式开启 PAID_SHOP_ENABLED="1" 与隔离测试开关 ALLOW_TEST_MOCKS="1"
  if (!isPaidShopEnabled(env) || !isTestMockEnabled(env)) {
    return jsonWithCookie(
      { error: "Paid shop / mock checkout is disabled on this environment", code: "SHOP_DISABLED" },
      403
    );
  }
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  if (!body.age_confirmed) {
    return jsonWithCookie({ error: "Please confirm you are 13+ (or have guardian consent)" }, 400);
  }

  const sku = String(body.sku || "");
  let unlockedSummary = "";

  if (sku === "night_pass_monthly") {
    // 夜班馆长月卡（$3.99/月 Mock）：100% 确定性权益，不送付费随机箱！
    const baseTime = user.entitlements.pass_until && Date.parse(user.entitlements.pass_until) > Date.now()
      ? Date.parse(user.entitlements.pass_until)
      : Date.now();
    user.entitlements.pass_until = new Date(baseTime + 30 * 86400000).toISOString();
    user.dust += 150; // 立刻发放当日固定 +150 修复金粉
    user.entitlements.streak_shields = Math.max(user.entitlements.streak_shields || 0, 2);
    user.entitlements.weekly_shield_week = siteWeek(user.crates_date);
    user.entitlements.stamps_unlocked = true;
    unlockedSummary = "Night-Shift Pass active (30 days) · +150 Dust · Weekly 3-Pick-1 unlocked · 18-crate bank unlocked!";
  } else if (sku === "curator_slab") {
    // CURATOR GRADE 10 评级保护壳 + 金缮/黑曜石/激光闪膜 + 全服唯一永久流水号 + Shatter Ledger
    const iid = Number(body.iid);
    const card = getCard(iid);
    if (!card || !hasBit(user.bitmap, iid)) {
      return jsonWithCookie({ error: "You must own this artifact before slabbing it" }, 400);
    }
    const foil = VALID_FOILS[body.foil] ? body.foil : "kintsugi";
    const label = String(body.label || "CERTIFIED MENACE").trim().toUpperCase().slice(0, 24) || "CERTIFIED MENACE";

    // 原子递增全服唯一装壳序列号
    await env.DB.prepare(`UPDATE slab_counter SET seq = seq + 1 WHERE id = 1`).run();
    const seqRow = await env.DB.prepare(`SELECT seq FROM slab_counter WHERE id = 1`).first();
    const serialNum = (seqRow && seqRow.seq) || 1;
    const serial = `#${String(serialNum).padStart(5, "0")}`;

    const prev = user.slabs[String(iid)] || {};
    user.slabs[String(iid)] = {
      serial: prev.serial || serial,
      foil,
      foil_name: VALID_FOILS[foil],
      label,
      kills: prev.kills || 0,
      iconic_kills: prev.iconic_kills || 0,
    };
    user.entitlements.first_slab_used = true;
    unlockedSummary = `Slabbed in CURATOR GRADE 10 (${VALID_FOILS[foil]}) · Global Serial ${user.slabs[String(iid)].serial}`;
  } else if (sku === "roast_stamp_pack") {
    // 毒舌处刑红章 + 原创事故小票皮肤包（$1.99 Mock，0 第三方商标）
    user.entitlements.stamps_unlocked = true;
    user.entitlements.receipt_skins = ["default", "auction_return", "evidence_tag", "flat_pack"];
    unlockedSummary = "All Roast Stamps & 3 Original Receipt Skins unlocked permanently!";
  } else if (sku === "deck_slots_bundle") {
    // 解锁全部 5 套展柜槽位 + 高定主题展厅背景（$1.99 Mock）
    user.entitlements.deck_slots = 5;
    while (user.showcase.slots.length < 5) user.showcase.slots.push([]);
    user.entitlements.gallery_themes = ["midnight", "infrared_heist", "roman_bath", "gothic_vault"];
    unlockedSummary = "All 5 Showcase Deck Slots & 3 Gallery Themes unlocked!";
  } else if (sku === "streak_shield_3pk") {
    // 3 张连胜护盾 / 踢馆复仇券（$0.99 Mock）
    user.entitlements.streak_shields = (user.entitlements.streak_shields || 0) + 3;
    user.entitlements.rematch_tickets = (user.entitlements.rematch_tickets || 0) + 3;
    unlockedSummary = "+3 Streak Shields & Rematch Tickets added!";
  } else {
    return jsonWithCookie({ error: "Unknown SKU" }, 400);
  }

  await saveUserOptimistic(env, user);
  const profile = await buildClientProfile(env, user);
  return jsonWithCookie({
    ok: true,
    mock_mode: true,
    sku,
    message: unlockedSummary,
    profile,
  });
}
