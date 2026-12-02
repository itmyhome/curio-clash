// GET / POST /api/v1/balatro —— V2.0 《策展小丑牌（Curio Balatro）》服务端权威肉鸽引擎
// 支持：开局选牌组 / 打出 1~5 张文物牌型连击 / 弃牌重抽 / 轮间商店买圣物与牌型升级 / 卖圣物 / 进下一关（含第 6 关通关 & 无尽模式）
import { buildClientProfile, jsonWithCookie, loadUserFromRequest, saveUserOptimistic } from "./_auth.js";
import { siteWeek } from "./_calendar.js";
import { awardActivityDust, recordLedger } from "./_economy.js";
import {
  BALATRO_CLEAR_ANTE,
  BALATRO_DAILY_DUST_CAP,
  BALATRO_DECKS,
  BALATRO_DUST_PER_ANTE,
  BALATRO_HANDS,
  BALATRO_JOKERS,
  BALATRO_MAX_JOKERS,
  JOKER_MAP,
  buildBalatroProfile,
  buildBalatroRunDeck,
  buildDailySeedDeck,
  createSeededRng,
  generateBalatroShop,
  getAnteSpec,
  scoreHandPlay,
} from "./_balatro_config.js";
import {
  computeMuseumHalls,
  getCard,
  getCardEraIndex,
  hydrateCards,
  ownedIds,
  toRevealCardObj,
} from "./_catalog.js";

function shuffleIds(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function drawFromRun(run, count, rand = Math.random) {
  for (let i = 0; i < count; i++) {
    if (!run.draw_pile.length) {
      if (!run.discard_pile.length) break;
      run.draw_pile = shuffleIds(run.discard_pile, rand);
      run.discard_pile = [];
    }
    const next = run.draw_pile.pop();
    if (next !== undefined) run.hand.push(next);
  }
}

function ensureBalatroState(user) {
  if (!user.entitlements.balatro || typeof user.entitlements.balatro !== "object") {
    user.entitlements.balatro = {
      day: "",
      daily_dust: 0,
      best_score: 0,
      best_hand_score: 0,
      best_ante: 0,
      total_clears: 0,
      total_runs: 0,
      weekly_clear_week: "",
      active_run: null,
    };
  }
  return user.entitlements.balatro;
}

function buildHallAuraMap(user) {
  const ownedCards = ownedIds(user.bitmap).map((id) => getCard(id)).filter(Boolean);
  const halls = computeMuseumHalls(ownedCards, user.entitlements.halls_claimed || {});
  const map = {};
  for (const h of halls) {
    if (h.aura_chips > 0) map[h.dept] = h.aura_chips;
  }
  return map;
}

async function hydrateRunForClient(run, user, env, requestUrl) {
  if (!run) return null;
  const needIids = [...new Set([...(run.hand || []), ...(run.last_played_iids || [])])];
  const cardMap = needIids.length ? await hydrateCards(needIids, env, requestUrl) : new Map();
  const hallAuras = buildHallAuraMap(user);

  const decorate = (iid) => {
    const c = cardMap.get(Number(iid)) || getCard(Number(iid));
    if (!c) return null;
    return {
      ...toRevealCardObj(c, user.slabs[String(c.iid)], user.provenance[String(c.iid)]),
      flags: c.flags,
      era: getCardEraIndex(c.year),
      hall_aura: hallAuras[c.department] || 0,
    };
  };

  const anteSpec = getAnteSpec(run.ante);
  return {
    run_id: run.run_id,
    deck_id: run.deck_id,
    is_daily: Boolean(run.is_daily),
    daily_day: run.daily_day || "",
    status: run.status, // "playing" | "shop" | "gameover"
    ante: run.ante,
    ante_title_zh: anteSpec.title_zh,
    ante_title_en: anteSpec.title_en,
    boss: anteSpec.boss,
    target_score: anteSpec.target,
    stage_score: run.stage_score,
    run_score: run.run_score,
    money: run.money,
    hands_left: run.hands_left,
    discards_left: run.discards_left,
    hand_size: run.hand_size,
    deck_remaining: (run.draw_pile || []).length,
    discard_count: (run.discard_pile || []).length,
    deck_total: (run.deck_iids || []).length,
    hand_levels: run.hand_levels || {},
    jokers: (run.jokers || []).map((jid) => JOKER_MAP.get(jid)).filter(Boolean),
    hand_cards: (run.hand || []).map(decorate).filter(Boolean),
    shop: run.shop || null,
    last_clear_payout: run.last_clear_payout || null,
    cleared_main: Boolean(run.cleared_main),
    hall_auras: hallAuras,
  };
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const bz = ensureBalatroState(user);
  const run = await hydrateRunForClient(bz.active_run, user, env, request.url);
  const profile = await buildClientProfile(env, user);

  return jsonWithCookie({
    ok: true,
    config: {
      decks: BALATRO_DECKS,
      hands: BALATRO_HANDS,
      jokers: BALATRO_JOKERS,
      max_jokers: BALATRO_MAX_JOKERS,
      clear_ante: BALATRO_CLEAR_ANTE,
      daily_dust_cap: BALATRO_DAILY_DUST_CAP,
    },
    run,
    stats: buildBalatroProfile(user.entitlements, user.crates_date, siteWeek(user.crates_date)),
    profile,
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");
  const bz = ensureBalatroState(user);
  const today = user.crates_date;
  const week = siteWeek(today);
  if (bz.day !== today) {
    bz.day = today;
    bz.daily_dust = 0;
  }

  let playResult = null;
  let rewardGranted = null;

  if (action === "start") {
    const isDaily = body.mode === "daily" || body.deck_id === "daily_seed";
    const deckId = isDaily ? "curator_mix" : String(body.deck_id || "curator_mix");
    const deck = BALATRO_DECKS.find((d) => d.id === deckId) || BALATRO_DECKS[0];
    const ownedCards = ownedIds(user.bitmap).map((id) => getCard(id)).filter(Boolean);
    const deckIids = isDaily ? buildDailySeedDeck(today) : buildBalatroRunDeck(ownedCards, user.slabs, deck.id);
    const drawRand = isDaily ? createSeededRng(`daily-draw:${today}:1`) : Math.random;
    const drawPile = shuffleIds(deckIids, drawRand);
    const run = {
      run_id: `bal_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`,
      deck_id: isDaily ? "daily_seed" : deck.id,
      is_daily: isDaily,
      daily_day: isDaily ? today : "",
      reroll_seq: 0,
      status: "playing",
      ante: 1,
      stage_score: 0,
      run_score: 0,
      money: deck.start_money,
      base_hands: deck.hands,
      base_discards: deck.discards,
      hand_size: deck.hand_size,
      hands_left: deck.hands,
      discards_left: deck.discards,
      deck_iids: deckIids,
      draw_pile: drawPile,
      discard_pile: [],
      hand: [],
      jokers: deck.start_joker ? [deck.start_joker] : [],
      hand_levels: {},
      shop: null,
      last_clear_payout: null,
      last_played_iids: [],
      cleared_main: false,
    };
    drawFromRun(run, run.hand_size, drawRand);
    bz.active_run = run;
    bz.total_runs = (Number(bz.total_runs) || 0) + 1;
  } else if (action === "play") {
    const run = bz.active_run;
    if (!run || run.status !== "playing") {
      return jsonWithCookie({ error: "No active playing stage", code: "NOT_PLAYING" }, 400);
    }
    const rawIds = Array.isArray(body.iids) ? body.iids.map(Number) : [];
    const selected = [...new Set(rawIds)].filter((id) => Number.isInteger(id));
    if (selected.length < 1 || selected.length > 5) {
      return jsonWithCookie({ error: "Select between 1 and 5 artifacts to play" }, 400);
    }
    const handSet = new Set(run.hand);
    if (selected.some((id) => !handSet.has(id))) {
      return jsonWithCookie({ error: "Selected artifacts must be in your current hand", code: "INVALID_HAND_CARDS" }, 400);
    }
    if (run.hands_left <= 0) {
      return jsonWithCookie({ error: "No hands remaining" }, 400);
    }

    const playedCards = selected.map((id) => getCard(id)).filter(Boolean);
    const anteSpec = getAnteSpec(run.ante);
    const hallAuras = buildHallAuraMap(user);

    run.hands_left -= 1;
    playResult = scoreHandPlay({
      cards: playedCards,
      handLevels: run.hand_levels || {},
      jokers: run.jokers || [],
      slabs: user.slabs || {},
      provenance: user.provenance || {},
      hallAuras,
      handsLeftAfterPlay: run.hands_left,
      bossId: anteSpec.boss?.id || null,
    });

    run.stage_score += playResult.total_score;
    run.run_score += playResult.total_score;
    run.last_played_iids = selected;
    if (playResult.total_score > (Number(bz.best_hand_score) || 0)) {
      bz.best_hand_score = playResult.total_score;
    }
    if (run.run_score > (Number(bz.best_score) || 0)) {
      bz.best_score = run.run_score;
    }
    if (run.is_daily && run.daily_day === today) {
      if (bz.daily_seed_day !== today) {
        bz.daily_seed_day = today;
        bz.daily_seed_best = 0;
        bz.daily_seed_cleared = false;
      }
      if (run.run_score > (Number(bz.daily_seed_best) || 0)) {
        bz.daily_seed_best = run.run_score;
      }
    }

    // 移出已打出的手牌进入弃牌堆
    const selSet = new Set(selected);
    run.hand = run.hand.filter((id) => !selSet.has(id));
    run.discard_pile.push(...selected);

    if (run.stage_score >= anteSpec.target) {
      // 本关过关！结算金币 + 局外金粉 + 第 6 关周首通红木箱
      const baseGold = anteSpec.reward;
      const handsBonus = run.hands_left;
      const interest = Math.min(5, Math.floor(run.money / 5));
      const ticketBonus = (run.jokers || []).includes("ticket_booth") ? 5 : 0;
      const totalGold = baseGold + handsBonus + interest + ticketBonus;
      run.money += totalGold;

      if (run.ante > (Number(bz.best_ante) || 0)) {
        bz.best_ante = run.ante;
      }

      // 局外修复金粉（单模式每日上限 120 + 全站共享活动金粉总预算 260）
      const dustRemain = Math.max(0, BALATRO_DAILY_DUST_CAP - (Number(bz.daily_dust) || 0));
      const dustRes = awardActivityDust(user, Math.min(dustRemain, BALATRO_DUST_PER_ANTE), today);
      const dustAward = dustRes.granted;
      let mahoganyAward = 0;
      if (dustAward > 0) {
        bz.daily_dust = (Number(bz.daily_dust) || 0) + dustAward;
      }
      if (run.ante === BALATRO_CLEAR_ANTE && !run.cleared_main) {
        run.cleared_main = true;
        bz.total_clears = (Number(bz.total_clears) || 0) + 1;
        if (run.is_daily && run.daily_day === today) {
          bz.daily_seed_day = today;
          bz.daily_seed_cleared = true;
        }
        if (bz.weekly_clear_week !== week) {
          bz.weekly_clear_week = week;
          user.entitlements.mahogany_crates = (Number(user.entitlements.mahogany_crates) || 0) + 1;
          mahoganyAward = 1;
        }
      }
      rewardGranted = { dust: dustAward, mahogany_crates: mahoganyAward };
      run.last_clear_payout = {
        ante: run.ante,
        base_gold: baseGold,
        hands_bonus: handsBonus,
        interest,
        ticket_bonus: ticketBonus,
        total_gold: totalGold,
        dust_award: dustAward,
        mahogany_award: mahoganyAward,
        cleared_main: run.ante === BALATRO_CLEAR_ANTE,
      };
      run.status = "shop";
      const shopRand = run.is_daily ? createSeededRng(`daily-shop:${run.daily_day}:${run.ante}`) : Math.random;
      run.shop = generateBalatroShop(run.jokers || [], run.hand_levels || {}, shopRand);
    } else if (run.hands_left <= 0) {
      run.status = "gameover";
    } else {
      drawFromRun(run, Math.max(0, run.hand_size - run.hand.length));
    }
  } else if (action === "discard") {
    const run = bz.active_run;
    if (!run || run.status !== "playing") {
      return jsonWithCookie({ error: "Cannot discard right now" }, 400);
    }
    if (run.discards_left <= 0) {
      return jsonWithCookie({ error: "No discards left this stage", code: "NO_DISCARDS" }, 400);
    }
    const rawIds = Array.isArray(body.iids) ? body.iids.map(Number) : [];
    const selected = [...new Set(rawIds)].filter((id) => Number.isInteger(id));
    if (selected.length < 1 || selected.length > 5) {
      return jsonWithCookie({ error: "Select 1 to 5 cards to discard" }, 400);
    }
    const handSet = new Set(run.hand);
    if (selected.some((id) => !handSet.has(id))) {
      return jsonWithCookie({ error: "Selected cards not in hand" }, 400);
    }
    run.discards_left -= 1;
    const selSet = new Set(selected);
    run.hand = run.hand.filter((id) => !selSet.has(id));
    run.discard_pile.push(...selected);
    drawFromRun(run, selected.length);
  } else if (action === "buy_joker") {
    const run = bz.active_run;
    if (!run || run.status !== "shop" || !run.shop) {
      return jsonWithCookie({ error: "Shop is not open" }, 400);
    }
    const jid = String(body.joker_id || "");
    const item = (run.shop.jokers || []).find((x) => x.id === jid && !x.sold);
    if (!item) return jsonWithCookie({ error: "Relic not available in shop" }, 400);
    if ((run.jokers || []).length >= BALATRO_MAX_JOKERS) {
      return jsonWithCookie({ error: `Max ${BALATRO_MAX_JOKERS} relics held — sell one first`, code: "JOKER_SLOTS_FULL" }, 400);
    }
    if (run.money < item.cost) {
      return jsonWithCookie({ error: "Not enough run gold ($)", code: "NO_GOLD" }, 400);
    }
    run.money -= item.cost;
    item.sold = true;
    run.jokers.push(jid);
  } else if (action === "sell_joker") {
    const run = bz.active_run;
    if (!run || (run.status !== "shop" && run.status !== "playing")) {
      return jsonWithCookie({ error: "No active run" }, 400);
    }
    const jid = String(body.joker_id || "");
    const idx = (run.jokers || []).indexOf(jid);
    if (idx < 0) return jsonWithCookie({ error: "Relic not owned" }, 400);
    const def = JOKER_MAP.get(jid);
    const refund = Math.max(2, Math.floor((def?.cost || 4) / 2));
    run.jokers.splice(idx, 1);
    run.money += refund;
  } else if (action === "buy_upgrade") {
    const run = bz.active_run;
    if (!run || run.status !== "shop" || !run.shop) {
      return jsonWithCookie({ error: "Shop is not open" }, 400);
    }
    const hid = String(body.hand_id || "");
    const item = (run.shop.upgrades || []).find((x) => x.hand_id === hid && !x.sold);
    if (!item) return jsonWithCookie({ error: "Upgrade not available" }, 400);
    if (run.money < item.cost) {
      return jsonWithCookie({ error: "Not enough run gold ($)", code: "NO_GOLD" }, 400);
    }
    run.money -= item.cost;
    item.sold = true;
    run.hand_levels = run.hand_levels || {};
    run.hand_levels[hid] = Math.max(1, Number(run.hand_levels[hid]) || 1) + 1;
  } else if (action === "reroll_shop") {
    const run = bz.active_run;
    if (!run || run.status !== "shop" || !run.shop) {
      return jsonWithCookie({ error: "Shop is not open" }, 400);
    }
    const cost = Number(run.shop.reroll_cost) || 4;
    if (run.money < cost) {
      return jsonWithCookie({ error: "Not enough run gold ($)", code: "NO_GOLD" }, 400);
    }
    run.money -= cost;
    const nextReroll = Math.min(8, cost + 1);
    run.reroll_seq = (Number(run.reroll_seq) || 0) + 1;
    const rerollRand = run.is_daily ? createSeededRng(`daily-reroll:${run.daily_day}:${run.ante}:${run.reroll_seq}`) : Math.random;
    run.shop = generateBalatroShop(run.jokers || [], run.hand_levels || {}, rerollRand);
    run.shop.reroll_cost = nextReroll;
  } else if (action === "next_ante") {
    const run = bz.active_run;
    if (!run || run.status !== "shop") {
      return jsonWithCookie({ error: "Finish current stage first" }, 400);
    }
    run.ante += 1;
    const nextSpec = getAnteSpec(run.ante);
    const hasOvertime = (run.jokers || []).includes("extra_shift");
    run.status = "playing";
    run.stage_score = 0;
    run.hands_left = (Number(run.base_hands) || 4) + (hasOvertime ? 1 : 0);
    run.discards_left = Math.max(1, (Number(run.base_discards) || 3) - (nextSpec.boss?.id === "strict_discard" ? 1 : 0));
    const drawRand = run.is_daily ? createSeededRng(`daily-draw:${run.daily_day}:${run.ante}`) : Math.random;
    run.draw_pile = shuffleIds(run.deck_iids || [], drawRand);
    run.discard_pile = [];
    run.hand = [];
    run.shop = null;
    drawFromRun(run, run.hand_size || 8, drawRand);
  } else if (action === "abandon") {
    if (bz.active_run) {
      bz.active_run = null;
    }
  } else {
    return jsonWithCookie({ error: `Unsupported action: ${action}` }, 400);
  }

  try {
    await saveUserOptimistic(env, user);
  } catch (err) {
    const isConflict = String(err?.message || "") === "OPTIMISTIC_LOCK_CONFLICT";
    return jsonWithCookie({ error: isConflict ? "Concurrent action detected, please retry" : "Failed to save run" }, isConflict ? 409 : 500);
  }
  if (rewardGranted?.dust > 0) {
    await recordLedger(env, { user, resource: "dust", delta: rewardGranted.dust, source: "balatro_ante", refId: today });
  }
  if (rewardGranted?.mahogany_crates > 0) {
    await recordLedger(env, { user, resource: "mahogany_crates", delta: rewardGranted.mahogany_crates, source: "balatro_clear", refId: week });
  }

  const hydratedRun = await hydrateRunForClient(bz.active_run, user, env, request.url);
  const profile = await buildClientProfile(env, user);

  return jsonWithCookie({
    ok: true,
    action,
    play_result: playResult,
    reward_granted: rewardGranted,
    run: hydratedRun,
    stats: buildBalatroProfile(user.entitlements, today, week),
    profile,
  });
}
