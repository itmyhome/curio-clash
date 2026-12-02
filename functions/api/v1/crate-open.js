// POST /api/v1/crate-open —— 撬开 1 个免费木箱或高闪红木箱（5 张/箱，40 箱 UR 硬保底，乐观锁防刷）
import { buildClientProfile, jsonWithCookie, loadUserFromRequest, saveUserOptimistic } from "./_auth.js";
import { consumeOrdinaryCrate, recordLedger } from "./_economy.js";
import { notifyDiscordHighlight } from "./_discord.js";
import {
  CRATE_POOLS,
  DUST_BY_TIER,
  autoBuildShowcase,
  getCard,
  getCratePool,
  hydrateCards,
  ownedIds,
  rollCrate,
  setBit,
  toRevealCardObj,
} from "./_catalog.js";

export async function onRequestPost({ request, env, waitUntil }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const kind = body.kind === "mahogany" ? "mahogany" : "free";
  const reqPoolId = String(body.pool || "all");
  const validPool = CRATE_POOLS.some((p) => p.id === reqPoolId);
  if (!validPool) {
    return jsonWithCookie({ error: `Unknown crate pool: ${reqPoolId}`, code: "INVALID_POOL" }, 400);
  }
  const poolObj = getCratePool(reqPoolId);

  let consumedFromBonus = false;
  if (kind === "mahogany") {
    if ((user.entitlements.mahogany_crates || 0) <= 0) {
      return jsonWithCookie({ error: "No Mahogany Crates available", code: "NO_CRATES" }, 400);
    }
    user.entitlements.mahogany_crates -= 1;
  } else {
    const taken = consumeOrdinaryCrate(user);
    if (!taken.ok) {
      // 返回精准「夜班警戒胶带锁箱」卡点数据
      const profile = await buildClientProfile(env, user);
      return jsonWithCookie(
        {
          error: "Shift crates locked until next delivery",
          code: "SHIFT_LOCKOUT",
          pity_ur_left: profile.pity_ur_left,
          next_reset_sec: profile.next_reset_sec,
          profile,
        },
        409
      );
    }
    consumedFromBonus = taken.fromBonus;
  }

  const roll = rollCrate(user.pity_ur, Math.random, kind === "mahogany", poolObj.id);
  user.pity_ur = roll.nextPity;

  // V3.1 经济止血：
  // 1) 每次开箱固定伴生「木箱拆解金粉」（普通箱 +15，红木箱 +40）
  // 2) 抽到重复卡不再“开箱发一次 + 副本分解再发一次”双倍印粉！
  //    新副本先进入 dup_tray（refunded: false），玩家可在「升星抵扣 / 换卡赠礼 / 工坊分解返粉」三选一消费一次；
  //    仅当 dup_tray 满 20 张溢出时，才将挤出的最旧未返粉副本自动结算 1 次金粉！
  const baseCrateDust = kind === "mahogany" ? 40 : 15;
  user.dust += baseCrateDust;
  let dustGained = baseCrateDust;
  const results = [];
  for (const c of roll.cards) {
    const isNew = setBit(user.bitmap, c.iid);
    let dustFromCard = 0;
    if (!isNew) {
      user.dup_tray.push({ iid: c.iid, tier: c.tier, refunded: false });
      while (user.dup_tray.length > 20) {
        const overflowed = user.dup_tray.shift();
        // V3.1 P1 严格白名单：仅显式 refunded === false 的 V3.1 新副本溢流时自动结算 1 次金粉，V3.0 历史旧副本绝不二次返粉
        if (overflowed && overflowed.refunded === false) {
          const ovDust = DUST_BY_TIER[overflowed.tier] || 15;
          user.dust += ovDust;
          dustGained += ovDust;
          dustFromCard += ovDust;
        }
      }
    }
    results.push({ iid: c.iid, is_new: isNew, dust_gained: dustFromCard });
  }

  // 新手无缝丝滑体验：若当前激活展柜尚未配满 10 张，且图鉴已够 10 张合法卡，自动帮玩家智能装配第一套展柜！
  const activeIdx = user.showcase.active || 0;
  const activeDeck = user.showcase.slots[activeIdx] || [];
  let autoAssembled = false;
  if (activeDeck.length < 10) {
    const allOwned = ownedIds(user.bitmap).map((id) => getCard(id)).filter(Boolean);
    const autoDeck = autoBuildShowcase(allOwned);
    if (autoDeck) {
      user.showcase.slots[activeIdx] = autoDeck;
      autoAssembled = true;
    }
  }

  try {
    await saveUserOptimistic(env, user);
  } catch (e) {
    if (String(e.message) === "OPTIMISTIC_LOCK_CONFLICT") {
      return jsonWithCookie({ error: "Concurrent crate open detected, please retry" }, 409);
    }
    throw e;
  }
  await recordLedger(env, {
    user,
    resource: "dust",
    delta: dustGained,
    source: "crate_open",
    refId: `${kind}:${poolObj.id}`,
    meta: { kind, pool: poolObj.id, from_bonus: consumedFromBonus },
  });

  const hydratedMap = await hydrateCards(
    roll.cards.map((c) => c.iid),
    env,
    request.url
  );
  const wishSet = new Set(Array.isArray(user.entitlements.wishlist) ? user.entitlements.wishlist.map(Number) : []);
  const drawn = results.map((r) => ({
    ...toRevealCardObj(hydratedMap.get(r.iid), user.slabs[String(r.iid)], user.provenance[String(r.iid)]),
    is_new: r.is_new,
    dust_gained: r.dust_gained,
    wishlist_hit: wishSet.has(r.iid),
  }));

  // V1.4 Discord 高光播报：开出 Iconic UR 镇馆重器时异步推送至官方频道
  const iconicUr = drawn.find((c) => c.tier === "UR" && c.iconic) || drawn.find((c) => c.tier === "UR");
  if (iconicUr) {
    const who = user.oopbuy_name || user.short_tag;
    notifyDiscordHighlight(env, waitUntil, {
      type: "ur_pull",
      title: `🌟 ${iconicUr.iconic ? "ICONIC " : ""}UR MASTERPIECE UNBOXED!`,
      description: `Curator **${who}** just pried a ${kind === "mahogany" ? "Mahogany" : "Free"} Crate (${poolObj.name}) and pulled **${iconicUr.short_title}** (${iconicUr.max_dim_cm} cm)!`,
      thumbnailUrl: iconicUr.img_url,
      fields: [
        { name: "Rarity", value: `${iconicUr.iconic ? "⭐ ICONIC " : ""}UR`, inline: true },
        { name: "Stats", value: `HP ${iconicUr.hp} · ATK ${iconicUr.atk} · CRIT ${iconicUr.crit}%`, inline: true },
      ],
    });
  }

  const profile = await buildClientProfile(env, user);
  return jsonWithCookie({
    ok: true,
    kind,
    pool: poolObj.id,
    near_miss: roll.nearMiss,
    got_ur: roll.gotUr,
    max_tier_idx: roll.maxTierIdx,
    dust_gained: dustGained,
    auto_assembled_showcase: autoAssembled,
    drawn,
    profile,
  });
}
