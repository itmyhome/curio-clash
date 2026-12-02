// GET/POST /api/v1/room —— 玩法 4：6 位房间码 · DC 好友双人心理约战房（同步暗牌 Ban 1 + 4 卡顺位替补 + 馆长暗招心理博弈）
import {
  buildClientProfile,
  jsonWithCookie,
  loadUserById,
  loadUserFromRequest,
  randomCode,
  saveUserOptimistic,
} from "./_auth.js";
import { getAllCards, getCard, hydrateCards, toRevealCardObj } from "./_catalog.js";
import { MODS, MOD_MAP, publicMod as modSummary } from "../_battle.js";
import { awardActivityDust, recordLedger } from "./_economy.js";
import { TACTIC_MAP, evaluateSynergies, fightV3 } from "./_tactics.js";

const ROOM_DAILY_DUST_CAP = 5; // 每日最多 5 局好友房金粉防互刷
const ROOM_TTL_SEC = 24 * 3600;

function pickFiveFromShowcase(iids) {
  const arr = [...iids].sort(() => Math.random() - 0.5);
  return arr.slice(0, 5);
}

/**
 * 若刚进来的 Discord 新朋友还不足 10 张卡，自动借一套均衡的「博物馆公开展柜 5 张手牌」，0 门槛 3 秒开打！
 */
function pickLoanerFive(excludeIids = []) {
  const ex = new Set(excludeIids.map(Number));
  const all = getAllCards();
  const pools = [
    all.filter((c) => c.tier === "UR" && !ex.has(c.iid)),
    all.filter((c) => c.tier === "SSR" && !ex.has(c.iid)),
    all.filter((c) => c.max_dim_cm < 12 && !ex.has(c.iid)),
    all.filter((c) => c.max_dim_cm >= 100 && !ex.has(c.iid)),
    all.filter((c) => c.tier === "SR" && !ex.has(c.iid)),
  ];
  const out = [];
  for (const pool of pools) {
    const src = pool.length ? pool : all;
    const c = src[Math.floor(Math.random() * src.length)];
    ex.add(c.iid);
    out.push(c.iid);
  }
  return out;
}

function pickThreeMods() {
  const cats = ["size", "age", "underdog", "dept"];
  const chosenCats = [...cats].sort(() => Math.random() - 0.5).slice(0, 3);
  return chosenCats.map((cat) => {
    const pool = MODS.filter((m) => m.cat === cat);
    return pool[Math.floor(Math.random() * pool.length)].id;
  });
}

function safeParse(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * 双方提交完毕后执行公平双向心理结算：
 * 1. 先各自划掉被对面 Ban 掉的那张卡（若正好在顺位前 3 里，第 4 张替补自动顺位顶上！）
 * 2. 分别评估各自 3 张出战卡的 5 大羁绊
 * 3. 用 fightV3 逐场执行 3 场对决（含双方暗招碰撞 + 孤注一掷 2 分翻盘）
 */
async function resolveRoomMatch(row, env, requestUrl) {
  const hostHand = safeParse(row.host_hand_json, []);
  const guestHand = safeParse(row.guest_hand_json, []);
  const hostSub = safeParse(row.host_submit_json, null);
  const guestSub = safeParse(row.guest_submit_json, null);
  const modIds = safeParse(row.mod_ids_json, []);

  const hydrated = await hydrateCards([...hostHand, ...guestHand], env, requestUrl);
  const fullCard = (iid) => toRevealCardObj(hydrated.get(Number(iid)) || getCard(iid));

  // 根据对面 Ban 掉的卡，从己方 4 卡优先级队列顺位取出最终 3 张出战卡
  const hostLineupIds = hostSub.order_iids.filter((id) => id !== guestSub.ban_iid).slice(0, 3);
  const guestLineupIds = guestSub.order_iids.filter((id) => id !== hostSub.ban_iid).slice(0, 3);

  const hostCards = hostLineupIds.map(fullCard);
  const guestCards = guestLineupIds.map(fullCard);

  const hostSyns = evaluateSynergies(hostCards);
  const guestSyns = evaluateSynergies(guestCards);

  let hostScore = 0;
  let guestScore = 0;
  const rounds = [];

  for (let i = 0; i < 3; i++) {
    const slot = i + 1;
    const mod = MOD_MAP.get(modIds[i]) || null;
    const tacH = hostSub.tactic_slot === slot ? hostSub.tactic_id : null;
    const tacG = guestSub.tactic_slot === slot ? guestSub.tactic_id : null;

    const sim = fightV3(hostCards[i], guestCards[i], mod, {
      tacticA: tacH,
      tacticB: tacG,
      synergiesA: slot >= 2 ? hostSyns : [],
      synergiesB: slot >= 2 ? guestSyns : [],
    });

    const pts = tacH === "double" || tacG === "double" ? 2 : 1;
    if (sim.aWins) hostScore += pts;
    else guestScore += pts;

    rounds.push({
      slot,
      points: pts,
      modifier: mod ? modSummary(mod) : null,
      host: hostCards[i],
      guest: guestCards[i],
      host_tactic: tacH,
      guest_tactic: tacG,
      sim,
    });
  }

  // 选出最精彩的一场作为战报高光
  let highlightSlot = 1;
  let bestDrama = -1;
  for (const rd of rounds) {
    const ratio = Math.max(rd.host.max_dim_cm, rd.guest.max_dim_cm) / Math.max(0.1, Math.min(rd.host.max_dim_cm, rd.guest.max_dim_cm));
    const drama = (rd.sim.ankleBreaker ? 100 : 0) + (rd.points > 1 ? 45 : 0) + Math.min(40, ratio);
    if (drama > bestDrama) {
      bestDrama = drama;
      highlightSlot = rd.slot;
    }
  }

  const hostWon = hostScore > guestScore;
  const hi = rounds[highlightSlot - 1];
  const winnerName = hostWon ? row.host_name : row.guest_name;
  const loserName = hostWon ? row.guest_name : row.host_name;

  return {
    resolved_at: Math.floor(Date.now() / 1000),
    fair_play_standardized: true,
    host_score: hostScore,
    guest_score: guestScore,
    host_won: hostWon,
    host_ban: hostSub.ban_iid,
    guest_ban: guestSub.ban_iid,
    host_ban_hit_top3: guestSub.order_iids.slice(0, 3).includes(hostSub.ban_iid),
    guest_ban_hit_top3: hostSub.order_iids.slice(0, 3).includes(guestSub.ban_iid),
    host_synergies: hostSyns.map((s) => ({ id: s.id, icon: s.icon, name: s.name, name_zh: s.name_zh })),
    guest_synergies: guestSyns.map((s) => ({ id: s.id, icon: s.icon, name: s.name, name_zh: s.name_zh })),
    highlight_slot: highlightSlot,
    flavor_copy: `${winnerName} outsmarted ${loserName} (${hostScore}-${guestScore}) in Room #${row.code}!`,
    flavor_copy_zh: `【房间 #${row.code} 公开处刑】${winnerName} 心理博弈碾压 ${loserName}（${hostScore}-${guestScore}）！`,
    rounds,
    highlight_card_host: hi.host.short_title,
    highlight_card_guest: hi.guest.short_title,
  };
}

/**
 * 面向当前视角构造安全的房间状态（结算前绝对隐藏对手的 Ban/排阵/暗招！）
 */
async function buildRoomClientView(row, viewerId, env, requestUrl) {
  const isHost = row.host_id === viewerId;
  const isGuest = row.guest_id === viewerId;
  const role = isHost ? "host" : isGuest ? "guest" : "spectator";

  const hostHandIds = safeParse(row.host_hand_json, []);
  const guestHandIds = safeParse(row.guest_hand_json, []);
  const modIds = safeParse(row.mod_ids_json, []);
  const hostSub = safeParse(row.host_submit_json, null);
  const guestSub = safeParse(row.guest_submit_json, null);
  const resolved = safeParse(row.result_json, null);

  const hydrated = await hydrateCards([...hostHandIds, ...guestHandIds], env, requestUrl);
  const fullCard = (iid) => toRevealCardObj(hydrated.get(Number(iid)) || getCard(iid));

  const myHandIds = isGuest ? guestHandIds : hostHandIds;
  const oppHandIds = isGuest ? hostHandIds : guestHandIds;

  // 结算后将结果视角自动翻转成「我 vs 对手」，方便直接复用 share_studio.js 战报 PNG！
  let studioResult = null;
  if (resolved) {
    const meWon = isGuest ? !resolved.host_won : resolved.host_won;
    studioResult = {
      match_win: meWon,
      player_wins: isGuest ? resolved.guest_score : resolved.host_score,
      bot_wins: isGuest ? resolved.host_score : resolved.guest_score,
      highlight_slot: resolved.highlight_slot,
      flavor_copy: resolved.flavor_copy,
      flavor_copy_zh: resolved.flavor_copy_zh,
      rounds: resolved.rounds.map((rd) => {
        const flip = isGuest;
        return {
          slot: rd.slot,
          points: rd.points,
          modifier: rd.modifier,
          player: flip ? rd.guest : rd.host,
          bot: flip ? rd.host : rd.guest,
          player_tactic: flip ? rd.guest_tactic : rd.host_tactic,
          bot_tactic: flip ? rd.host_tactic : rd.guest_tactic,
          sim: flip
            ? {
                ...rd.sim,
                aWins: !rd.sim.aWins,
                hpA: rd.sim.hpB,
                hpB: rd.sim.hpA,
                maxA: rd.sim.maxB,
                maxB: rd.sim.maxA,
                atkA: rd.sim.atkB,
                atkB: rd.sim.atkA,
                sameSizeAttackA: rd.sim.sameSizeAttackB,
                sameSizeAttackB: rd.sim.sameSizeAttackA,
                ankleBreaker: rd.sim.ankleBreaker === "A" ? "B" : rd.sim.ankleBreaker === "B" ? "A" : null,
              }
            : rd.sim,
        };
      }),
    };
  }

  return {
    code: row.code,
    role,
    status: row.status,
    host_name: row.host_name,
    guest_name: row.guest_name || "",
    modifiers: modIds.map((id) => {
      const m = MOD_MAP.get(id);
      return m ? modSummary(m) : null;
    }).filter(Boolean),
    my_hand: myHandIds.map(fullCard),
    opp_hand: oppHandIds.map(fullCard),
    my_submitted: isHost ? Boolean(hostSub) : isGuest ? Boolean(guestSub) : false,
    opp_submitted: isHost ? Boolean(guestSub) : isGuest ? Boolean(hostSub) : false,
    my_submit: isHost ? hostSub : isGuest ? guestSub : null,
    result: resolved,
    studio_result: studioResult,
    created_at: row.created_at,
  };
}

export async function onRequestGet({ request, env }) {
  try {
    if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
    const user = await loadUserFromRequest(request, env);
    if (!user) return jsonWithCookie({ error: "No active session" }, 401);

    const url = new URL(request.url);
    const code = String(url.searchParams.get("code") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!code) return jsonWithCookie({ error: "Missing room code" }, 400);

    const row = await env.DB.prepare(`SELECT * FROM duel_rooms WHERE code = ?`).bind(code).first();
    if (!row) return jsonWithCookie({ error: "Room not found or expired", code: "ROOM_NOT_FOUND" }, 404);

    return jsonWithCookie({
      ok: true,
      room: await buildRoomClientView(row, user.id, env, request.url),
    });
  } catch (err) {
    return jsonWithCookie({ error: `Room poll failed: ${err?.message || err}` }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);
    let user = await loadUserFromRequest(request, env);
    if (!user) return jsonWithCookie({ error: "No active session" }, 401);

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonWithCookie({ error: "Invalid JSON body" }, 400);
    }

    const action = String(body.action || "").trim();
    const nowSec = Math.floor(Date.now() / 1000);
    const displayName = user.oopbuy_name || user.short_tag;

    // 1. 房主建房，生成 6 位易读房间码
    if (action === "create") {
      const activeDeck = user.showcase?.slots?.[user.showcase.active || 0] || [];
      const hostHand = activeDeck.length === 10 ? pickFiveFromShowcase(activeDeck) : pickLoanerFive();
      const modIds = pickThreeMods();

      let code = "";
      for (let i = 0; i < 8; i++) {
        const cand = randomCode(6);
        const exists = await env.DB.prepare(`SELECT code FROM duel_rooms WHERE code = ?`).bind(cand).first();
        if (!exists) {
          code = cand;
          break;
        }
      }
      if (!code) return jsonWithCookie({ error: "Failed to allocate room code" }, 500);

      await env.DB.prepare(
        `INSERT INTO duel_rooms (
          code, host_id, host_name, guest_id, guest_name, status,
          mod_ids_json, host_hand_json, guest_hand_json,
          host_submit_json, guest_submit_json, result_json, created_at, updated_at
        ) VALUES (?, ?, ?, '', '', 'WAITING', ?, ?, '[]', '', '', '', ?, ?)`
      )
        .bind(code, user.id, displayName, JSON.stringify(modIds), JSON.stringify(hostHand), nowSec, nowSec)
        .run();

      const row = await env.DB.prepare(`SELECT * FROM duel_rooms WHERE code = ?`).bind(code).first();
      return jsonWithCookie({
        ok: true,
        room: await buildRoomClientView(row, user.id, env, request.url),
      });
    }

    const code = String(body.code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!code) return jsonWithCookie({ error: "Missing 6-digit room code" }, 400);

    const row = await env.DB.prepare(`SELECT * FROM duel_rooms WHERE code = ?`).bind(code).first();
    if (!row) return jsonWithCookie({ error: "Room code not found", code: "ROOM_NOT_FOUND" }, 404);
    if (nowSec - Number(row.created_at || 0) > ROOM_TTL_SEC && row.status !== "RESOLVED") {
      return jsonWithCookie({ error: "Room expired (24h limit)", code: "ROOM_EXPIRED" }, 410);
    }

    // 2. 好友输入 6 位码加入约战房（0 卡新手自动配发博物馆租借展柜 5 卡，3 秒开打！）
    if (action === "join") {
      if (row.host_id === user.id || row.guest_id === user.id) {
        return jsonWithCookie({
          ok: true,
          room: await buildRoomClientView(row, user.id, env, request.url),
        });
      }
      if (row.status !== "WAITING" || row.guest_id) {
        return jsonWithCookie({ error: "This room is already full", code: "ROOM_FULL" }, 409);
      }

      const hostHand = safeParse(row.host_hand_json, []);
      const activeDeck = user.showcase?.slots?.[user.showcase.active || 0] || [];
      const guestHand = activeDeck.length === 10 ? pickFiveFromShowcase(activeDeck) : pickLoanerFive(hostHand);

      const upd = await env.DB.prepare(
        `UPDATE duel_rooms
         SET guest_id = ?, guest_name = ?, guest_hand_json = ?, status = 'PLANNING', updated_at = ?
         WHERE code = ? AND status = 'WAITING' AND guest_id = ''`
      )
        .bind(user.id, displayName, JSON.stringify(guestHand), nowSec, code)
        .run();

      if ((upd?.meta?.changes ?? 1) === 0) {
        return jsonWithCookie({ error: "Someone else just joined this room", code: "ROOM_FULL" }, 409);
      }

      const fresh = await env.DB.prepare(`SELECT * FROM duel_rooms WHERE code = ?`).bind(code).first();
      return jsonWithCookie({
        ok: true,
        room: await buildRoomClientView(fresh, user.id, env, request.url),
      });
    }

    // 3. 双方同步提交心理博弈方案（Ban 1 + 己方 4 卡优先级顺位 + 暗招）
    if (action === "submit") {
      if (row.status !== "PLANNING") {
        return jsonWithCookie({ error: "Room is not accepting submissions right now" }, 409);
      }
      const isHost = row.host_id === user.id;
      const isGuest = row.guest_id === user.id;
      if (!isHost && !isGuest) {
        return jsonWithCookie({ error: "You are not a player in this room" }, 403);
      }

      const myHand = safeParse(isHost ? row.host_hand_json : row.guest_hand_json, []);
      const oppHand = safeParse(isHost ? row.guest_hand_json : row.host_hand_json, []);
      const banIid = Number(body.ban_iid);
      const orderIids = Array.isArray(body.order_iids) ? body.order_iids.map(Number) : [];
      const tacticId = body.tactic_id && TACTIC_MAP.has(body.tactic_id) ? body.tactic_id : null;
      const tacticSlot = tacticId ? Math.min(3, Math.max(1, Number(body.tactic_slot) || 1)) : 0;

      if (!oppHand.includes(banIid)) {
        return jsonWithCookie({ error: "Invalid Ban target (must be in opponent's 5 cards)" }, 400);
      }
      if (orderIids.length !== 4 || new Set(orderIids).size !== 4 || orderIids.some((id) => !myHand.includes(id))) {
        return jsonWithCookie({ error: "Rank exactly 4 unique cards from your 5-card hand (3 starters + 1 backup)" }, 400);
      }

      const subPayload = JSON.stringify({
        ban_iid: banIid,
        order_iids: orderIids,
        tactic_id: tacticId,
        tactic_slot: tacticSlot,
        submitted_at: nowSec,
      });

      const col = isHost ? "host_submit_json" : "guest_submit_json";
      await env.DB.prepare(`UPDATE duel_rooms SET ${col} = ?, updated_at = ? WHERE code = ? AND status = 'PLANNING'`)
        .bind(subPayload, nowSec, code)
        .run();

      let fresh = await env.DB.prepare(`SELECT * FROM duel_rooms WHERE code = ?`).bind(code).first();

      // CC-07：若双方均已提交，触发公平结算并按双方各自胜负结果分别发放金粉（与谁先提交、谁后提交完全无关，每房每人只发 1 次）
      if (fresh.status === "PLANNING" && fresh.host_submit_json && fresh.guest_submit_json) {
        const resObj = await resolveRoomMatch(fresh, env, request.url);
        const updRes = await env.DB.prepare(
          `UPDATE duel_rooms SET status = 'RESOLVED', result_json = ?, updated_at = ? WHERE code = ? AND status = 'PLANNING'`
        )
          .bind(JSON.stringify(resObj), nowSec, code)
          .run();

        if ((updRes?.meta?.changes ?? 1) > 0) {
          const awardParticipant = async (targetUserId, didWin) => {
            if (!targetUserId) return;
            for (let attempt = 0; attempt < 2; attempt++) {
              const target = targetUserId === user.id && attempt === 0 ? user : await loadUserById(env, targetUserId);
              if (!target) return;
              const today = target.crates_date;
              const curDaily = target.ref_daily && typeof target.ref_daily === "object" ? target.ref_daily : {};
              const sameDay = curDaily.day === today;
              const roomPlays = sameDay ? Number(curDaily.room_duels || 0) : 0;
              const rewardedRooms = sameDay && Array.isArray(curDaily.room_codes) ? curDaily.room_codes : [];
              if (rewardedRooms.includes(code) || roomPlays >= ROOM_DAILY_DUST_CAP) return;

              const rawRoomDust = didWin ? 60 : 25;
              const roomDustRes = awardActivityDust(target, rawRoomDust, today);
              target.ref_daily = {
                ...target.ref_daily,
                day: today,
                room_duels: roomPlays + 1,
                room_codes: [...rewardedRooms.slice(-15), code],
              };
              try {
                await saveUserOptimistic(env, target);
                if (roomDustRes.granted > 0) {
                  await recordLedger(env, { user: target, resource: "dust", delta: roomDustRes.granted, source: "pvp_room", refId: code });
                }
                if (targetUserId === user.id) {
                  user = target;
                }
                return;
              } catch {}
            }
          };

          const hostWon = Boolean(resObj.host_won);
          await awardParticipant(fresh.host_id, hostWon);
          if (fresh.guest_id && fresh.guest_id !== fresh.host_id) {
            await awardParticipant(fresh.guest_id, !hostWon);
          }
        }
        fresh = await env.DB.prepare(`SELECT * FROM duel_rooms WHERE code = ?`).bind(code).first();
      }

      return jsonWithCookie({
        ok: true,
        room: await buildRoomClientView(fresh, user.id, env, request.url),
        profile: await buildClientProfile(env, user),
      });
    }

    return jsonWithCookie({ error: "Unsupported room action" }, 400);
  } catch (err) {
    return jsonWithCookie({ error: `Room error: ${err?.message || err}` }, 500);
  }
}
