// POST /api/v1/blitz —— 午夜鉴宝狂飙（比大小 / 比古老 · 10 秒限时防作弊 · 见好就收心跳连胜 · 服务端 HMAC + 步进防重放）
import {
  buildClientProfile,
  jsonWithCookie,
  loadUserFromRequest,
  randomCode,
  saveUserOptimistic,
  signJsonToken,
  verifyJsonToken,
} from "./_auth.js";
import { getAllCards, hydrateCards, toRevealCardObj } from "./_catalog.js";
import {
  BLITZ_DAILY_RUNS,
  BLITZ_QUESTION_SEC,
  BLITZ_SERVER_GRACE_MS,
  blitzDustForStreak,
} from "./_blitz_config.js";
import { notifyDiscordHighlight } from "./_discord.js";
import { BLITZ_DAILY_DUST_CAP, awardActivityDust, grantBonusCrates, recordLedger } from "./_economy.js";

/**
 * 盲态卡片序列化：严格剥离 iid、object_id、尺寸、年份、面板数值，配合 10 秒服务端硬限时彻底防查表作弊
 */
function toBlindCard(c) {
  return {
    short_title: c.short_title,
    department: c.department,
    tier: c.tier,
    iconic: Boolean(c.iconic),
    artist_name: c.artist_name || "",
    img_url: c.img_url,
  };
}

/**
 * 挑选两件具有戏剧反差感且答案无歧义的真文物对决
 */
function pickBlitzPair(streak, seenSet) {
  const all = getAllCards();
  const n = all.length;
  const qType = streak === 0
    ? (Math.random() < 0.65 ? "size" : "age")
    : (Math.random() < 0.55 ? "size" : "age");

  const minSizeRatio = streak < 3 ? 2.2 : streak < 6 ? 1.7 : 1.4;
  const minAgeGap = streak < 3 ? 280 : streak < 6 ? 150 : 90;

  let left = null;
  let right = null;

  for (let attempt = 0; attempt < 90; attempt++) {
    const a = all[Math.floor(Math.random() * n)];
    const b = all[Math.floor(Math.random() * n)];
    if (!a || !b || a.iid === b.iid) continue;
    if (seenSet.has(a.iid) || seenSet.has(b.iid)) continue;

    if (qType === "size") {
      const ca = Number(a.max_dim_cm) || 0;
      const cb = Number(b.max_dim_cm) || 0;
      if (ca <= 0 || cb <= 0) continue;
      const hi = Math.max(ca, cb);
      const lo = Math.min(ca, cb);
      if (hi / lo < minSizeRatio) continue;
      if (attempt < 45 && streak < 4 && !(lo <= 15 || hi >= 60)) continue;
      left = a;
      right = b;
      break;
    } else {
      const ya = Number(a.year);
      const yb = Number(b.year);
      if (!Number.isFinite(ya) || !Number.isFinite(yb)) continue;
      const gap = Math.abs(ya - yb);
      if (gap < minAgeGap) continue;
      if (attempt < 40 && streak < 3 && gap < 500) continue;
      left = a;
      right = b;
      break;
    }
  }

  if (!left || !right) {
    left = all[0];
    right = all[Math.min(100, n - 1)];
  }

  const winner = qType === "size"
    ? (left.max_dim_cm > right.max_dim_cm ? "left" : "right")
    : (left.year < right.year ? "left" : "right");

  return { qType, left, right, winner };
}

function normalizeUserBlitz(user, today) {
  const raw = (user.entitlements && typeof user.entitlements.blitz === "object" && user.entitlements.blitz) || {};
  const sameDay = String(raw.day || "") === today;
  user.entitlements.blitz = {
    day: today,
    runs_used: sameDay ? Math.max(0, Number(raw.runs_used) || 0) : 0,
    daily_dust: sameDay ? Math.max(0, Number(raw.daily_dust) || 0) : 0,
    best_streak: Math.max(0, Number(raw.best_streak) || 0),
    free_best_streak: Math.max(0, Number(raw.free_best_streak) || 0),
    total_correct: Math.max(0, Number(raw.total_correct) || 0),
    total_dust_won: Math.max(0, Number(raw.total_dust_won) || 0),
    crate5_claimed: sameDay ? Boolean(raw.crate5_claimed) : false,
    mah10_claimed: sameDay ? Boolean(raw.mah10_claimed) : false,
    active_run_id: sameDay ? String(raw.active_run_id || "") : "",
    active_run_ranked: sameDay ? Boolean(raw.active_run_ranked) : false,
    active_step: sameDay ? Math.max(0, Number(raw.active_step) || 0) : 0,
    active_q: sameDay && raw.active_q && typeof raw.active_q === "object" ? raw.active_q : null,
  };
  return user.entitlements.blitz;
}

/**
 * CC-06：签发带有严格服务端截止时间戳（q_deadline）的新一题盲猜令牌
 * 正确答案（winner）与真实藏品编号（left_iid / right_iid）仅保存在服务端 bState.active_q 中，绝不放入客户端可读的 run_token！
 */
async function buildSignedQuestion(bState, userId, runId, step, streak, bankDust, seenArr, env, requestUrl, isRanked = true) {
  const seenSet = new Set(seenArr);
  const { qType, left, right, winner } = pickBlitzPair(streak, seenSet);
  const hydrated = await hydrateCards([left.iid, right.iid], env, requestUrl);
  const hLeft = hydrated.get(left.iid) || left;
  const hRight = hydrated.get(right.iid) || right;
  const nextSeen = [...seenArr.slice(-18), left.iid, right.iid];
  const nowMs = Date.now();
  const limitMs = BLITZ_QUESTION_SEC * 1000;
  const hardDeadlineMs = nowMs + limitMs + BLITZ_SERVER_GRACE_MS;

  bState.active_q = {
    run_id: runId,
    step,
    ranked: Boolean(isRanked),
    q_type: qType,
    left_iid: left.iid,
    right_iid: right.iid,
    winner,
    seen: nextSeen,
    q_started_at: nowMs,
    q_deadline: hardDeadlineMs,
  };

  const token = await signJsonToken(
    {
      v: 3,
      stage: "question",
      uid: userId,
      run_id: runId,
      ranked: Boolean(isRanked),
      step,
      streak,
      bank_dust: bankDust,
      q_type: qType,
      q_started_at: nowMs,
      q_deadline: hardDeadlineMs,
      exp: nowMs + 10 * 60 * 1000,
    },
    env.MATCH_SECRET
  );

  return {
    run_token: token,
    ranked_run: Boolean(isRanked),
    question: {
      step: step + 1,
      q_type: qType,
      ranked_run: Boolean(isRanked),
      left: toBlindCard(hLeft),
      right: toBlindCard(hRight),
      next_bank_dust: isRanked ? blitzDustForStreak(streak + 1) : 0,
      time_limit_sec: BLITZ_QUESTION_SEC,
      server_now_ms: nowMs,
    },
  };
}

export async function onRequestPost({ request, env, waitUntil }) {
  try {
    const user = await loadUserFromRequest(request, env);
    if (!user) return jsonWithCookie({ error: "No active session" }, 401);

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonWithCookie({ error: "Invalid JSON body" }, 400);
    }

    const action = String(body.action || "").trim();
    const today = user.crates_date;
    const bState = normalizeUserBlitz(user, today);

    // 1. 开始新一轮午夜鉴宝狂飙（V1.0 无限畅玩：前 3 轮计入每日奖金池与冲榜成绩，第 4 轮起无缝进入自由鉴宝模式）
    if (action === "start") {
      const isRankedRun = bState.runs_used < BLITZ_DAILY_RUNS;
      const runId = randomCode(10);
      bState.runs_used += 1;
      bState.active_run_id = runId;
      bState.active_run_ranked = isRankedRun;
      bState.active_step = 0;

      const qPack = await buildSignedQuestion(bState, user.id, runId, 0, 0, 0, [], env, request.url, isRankedRun);
      await saveUserOptimistic(env, user);

      return jsonWithCookie({
        ok: true,
        streak: 0,
        bank_dust: 0,
        ranked_run: isRankedRun,
        ...qPack,
        profile: await buildClientProfile(env, user),
      });
    }

    // 2. 提交本题选择（严格校验 10s + 2.5s 服务端硬截止时间，超时自动判翻车防搜索作弊！）
    if (action === "answer") {
      const pick = body.pick === "left" ? "left" : body.pick === "right" ? "right" : body.pick === "timeout" ? "timeout" : "";
      if (!pick) return jsonWithCookie({ error: "pick must be 'left', 'right', or 'timeout'" }, 400);

      const tok = await verifyJsonToken(body.run_token, env.MATCH_SECRET);
      if (!tok || tok.uid !== user.id || tok.stage !== "question" || tok.exp < Date.now()) {
        return jsonWithCookie({ error: "Invalid or expired blitz question token" }, 400);
      }
      if (!bState.active_run_id || bState.active_run_id !== tok.run_id || bState.active_step !== tok.step) {
        return jsonWithCookie({ error: "This question has already been answered or ended", code: "BLITZ_STALE_STEP" }, 409);
      }

      const qSecret = bState.active_q;
      if (!qSecret || qSecret.run_id !== tok.run_id || qSecret.step !== tok.step || !qSecret.left_iid || !qSecret.right_iid) {
        return jsonWithCookie({ error: "Server question state missing or already resolved", code: "BLITZ_STALE_STEP" }, 409);
      }

      const hydrated = await hydrateCards([qSecret.left_iid, qSecret.right_iid], env, request.url);
      const hLeft = hydrated.get(qSecret.left_iid);
      const hRight = hydrated.get(qSecret.right_iid);
      if (!hLeft || !hRight) return jsonWithCookie({ error: "Artifact metadata missing" }, 500);

      const nowMs = Date.now();
      const deadlineMs = Number(qSecret.q_deadline || tok.q_deadline) || 0;
      const timedOut = pick === "timeout" || (deadlineMs > 0 && nowMs > deadlineMs);
      const correct = !timedOut && pick === qSecret.winner;
      const qType = qSecret.q_type || tok.q_type;
      const ratio = qType === "size"
        ? Number((Math.max(hLeft.max_dim_cm, hRight.max_dim_cm) / Math.max(0.1, Math.min(hLeft.max_dim_cm, hRight.max_dim_cm))).toFixed(1))
        : Math.abs(Number(hLeft.year) - Number(hRight.year));

      const revealed = {
        q_type: qType,
        pick: timedOut ? "timeout" : pick,
        winner: qSecret.winner,
        correct,
        timed_out: timedOut,
        diff_value: ratio,
        left: toRevealCardObj(hLeft),
        right: toRevealCardObj(hRight),
      };

      if (!correct) {
        const lostDust = Number(tok.bank_dust) || 0;
        bState.active_run_id = "";
        bState.active_run_ranked = false;
        bState.active_step = 0;
        bState.active_q = null;
        await saveUserOptimistic(env, user);

        if ((Number(tok.streak) || 0) >= 6) {
          const who = user.oopbuy_name || user.short_tag;
          notifyDiscordHighlight(env, waitUntil, {
            type: "blitz_bust",
            title: `💥 ${timedOut ? "TIMED OUT" : "HEARTBREAK"} IN MIDNIGHT BLITZ! (${tok.streak}-Streak Busted)`,
            description: `**${who}** ${timedOut ? "ran out of time" : "got fooled"} on a **${tok.streak}-streak** (${hLeft.short_title} vs ${hRight.short_title}) — losing **${lostDust} Dust**!`,
            thumbnailUrl: hLeft.img_url,
          });
        }

        return jsonWithCookie({
          ok: true,
          correct: false,
          busted: true,
          timed_out: timedOut,
          streak: tok.streak,
          lost_dust: lostDust,
          bank_dust: 0,
          revealed,
          profile: await buildClientProfile(env, user),
        });
      }

      // 答对：连胜 +1，签发「抉择态」decision_token（玩家可从容看文物百科 / 决定见好就收 or 点击「继续冲关」开启下一题 10s 倒计时！）
      const isRanked = tok.ranked !== false && bState.active_run_ranked !== false;
      const nextStreak = (Number(tok.streak) || 0) + 1;
      const nextBankDust = isRanked ? blitzDustForStreak(nextStreak) : 0;
      const nextStep = (Number(tok.step) || 0) + 1;

      bState.total_correct += 1;
      if (isRanked) {
        if (nextStreak > bState.best_streak) bState.best_streak = nextStreak;
      } else {
        if (nextStreak > (bState.free_best_streak || 0)) bState.free_best_streak = nextStreak;
      }
      bState.active_step = nextStep;
      bState.active_q = {
        run_id: tok.run_id,
        step: nextStep,
        ranked: isRanked,
        seen: Array.isArray(qSecret.seen) ? qSecret.seen : [],
      };

      const milestones = [];
      let crate5Added = 0;
      let mah10Granted = false;
      if (isRanked && nextStreak === 5 && !bState.crate5_claimed) {
        bState.crate5_claimed = true;
        crate5Added = grantBonusCrates(user, 1);
        milestones.push({ streak: 5, kind: "free_crate", zh: "5 连胜里程碑：+1 永久木箱已入账！", en: "5-Streak Bonus: +1 Bonus Crate!" });
      }
      if (isRanked && nextStreak === 10 && !bState.mah10_claimed) {
        bState.mah10_claimed = true;
        user.entitlements.mahogany_crates = (Number(user.entitlements.mahogany_crates) || 0) + 1;
        mah10Granted = true;
        milestones.push({ streak: 10, kind: "mahogany_crate", zh: "10 连胜神话：+1 高闪红木箱已入账！", en: "10-Streak Mythic: +1 Mahogany Crate!" });
      }

      const decisionToken = await signJsonToken(
        {
          v: 3,
          stage: "decision",
          uid: user.id,
          run_id: tok.run_id,
          ranked: isRanked,
          step: nextStep,
          streak: nextStreak,
          bank_dust: nextBankDust,
          exp: nowMs + 30 * 60 * 1000,
        },
        env.MATCH_SECRET
      );

      await saveUserOptimistic(env, user);
      if (crate5Added > 0) await recordLedger(env, { user, resource: "bonus_crates", delta: crate5Added, source: "blitz_streak5", refId: today });
      if (mah10Granted) await recordLedger(env, { user, resource: "mahogany_crates", delta: 1, source: "blitz_streak10", refId: today });

      if (isRanked && (nextStreak === 10 || (nextStreak > 10 && nextStreak % 5 === 0))) {
        const who = user.oopbuy_name || user.short_tag;
        notifyDiscordHighlight(env, waitUntil, {
          type: "blitz_streak",
          title: `🔥 ${nextStreak}-STREAK APPRAISAL LEGEND!`,
          description: `**${who}** just reached a blistering **${nextStreak}-streak** in Midnight Appraisal (Pot: **+${nextBankDust} Dust**)!`,
          thumbnailUrl: hLeft.img_url,
        });
      }

      return jsonWithCookie({
        ok: true,
        correct: true,
        busted: false,
        timed_out: false,
        ranked_run: isRanked,
        streak: nextStreak,
        bank_dust: nextBankDust,
        milestones,
        revealed,
        decision_token: decisionToken,
        next_step: nextStep + 1,
        next_bank_dust: isRanked ? blitzDustForStreak(nextStreak + 1) : 0,
        profile: await buildClientProfile(env, user),
      });
    }

    // 3. 玩家在揭晓页选择「继续冲下一关」：此时才签发新一题并正式启动新的 10 秒倒计时！
    if (action === "next") {
      const tok = await verifyJsonToken(body.run_token, env.MATCH_SECRET);
      if (!tok || tok.uid !== user.id || tok.stage !== "decision" || tok.exp < Date.now()) {
        return jsonWithCookie({ error: "Invalid or expired blitz decision token" }, 400);
      }
      if (!bState.active_run_id || bState.active_run_id !== tok.run_id || bState.active_step !== tok.step) {
        return jsonWithCookie({ error: "This blitz run is no longer active", code: "BLITZ_STALE_STEP" }, 409);
      }

      const prevSeen = Array.isArray(bState.active_q?.seen) ? bState.active_q.seen : [];
      const isRanked = tok.ranked !== false;
      const qPack = await buildSignedQuestion(
        bState,
        user.id,
        tok.run_id,
        tok.step,
        tok.streak,
        tok.bank_dust,
        prevSeen,
        env,
        request.url,
        isRanked
      );
      await saveUserOptimistic(env, user);

      return jsonWithCookie({
        ok: true,
        streak: tok.streak,
        bank_dust: tok.bank_dust,
        ranked_run: isRanked,
        ...qPack,
      });
    }

    // 4. 见好就收：仅允许在揭晓抉择态（未看下一题前）落袋为安，彻底杜绝「偷看下一题难不难再决定撤退」漏洞！
    if (action === "cashout") {
      const tok = await verifyJsonToken(body.run_token, env.MATCH_SECRET);
      if (!tok || tok.uid !== user.id || tok.exp < Date.now()) {
        return jsonWithCookie({ error: "Invalid or expired blitz token" }, 400);
      }
      if (tok.stage !== "decision") {
        return jsonWithCookie({ error: "You have already entered this round — answer within 10s!", code: "BLITZ_COMMITTED" }, 409);
      }
      if (!bState.active_run_id || bState.active_run_id !== tok.run_id || bState.active_step !== tok.step) {
        return jsonWithCookie({ error: "This blitz run is no longer active", code: "BLITZ_STALE_STEP" }, 409);
      }
      const isRanked = tok.ranked !== false;
      const rawPayout = isRanked ? Math.max(0, Math.floor(Number(tok.bank_dust) || 0)) : 0;
      if (Number(tok.streak || 0) <= 0 || (isRanked && rawPayout <= 0)) {
        return jsonWithCookie({ error: "Answer at least 1 question before cashing out" }, 400);
      }

      // V3.1 经济止血：鉴宝狂飙每日金粉封顶 BLITZ_DAILY_DUST_CAP (200) 且计入全站每日共享活动金粉池 (260)
      let payout = 0;
      if (isRanked && rawPayout > 0) {
        const blitzRoom = Math.max(0, BLITZ_DAILY_DUST_CAP - (Number(bState.daily_dust) || 0));
        const modeAllowed = Math.min(rawPayout, blitzRoom);
        const dustRes = awardActivityDust(user, modeAllowed, today);
        payout = dustRes.granted;
        bState.daily_dust = (Number(bState.daily_dust) || 0) + payout;
        bState.total_dust_won += payout;
      }
      bState.active_run_id = "";
      bState.active_run_ranked = false;
      bState.active_step = 0;
      bState.active_q = null;

      await saveUserOptimistic(env, user);
      if (payout > 0) {
        await recordLedger(env, { user, resource: "dust", delta: payout, source: "blitz_cashout", refId: tok.run_id });
      }

      return jsonWithCookie({
        ok: true,
        cashed_out: true,
        ranked_run: isRanked,
        free_play: !isRanked,
        streak: tok.streak,
        dust_won: payout,
        dust_capped: isRanked && payout < rawPayout,
        daily_dust_cap: BLITZ_DAILY_DUST_CAP,
        profile: await buildClientProfile(env, user),
      });
    }

    return jsonWithCookie({ error: "Unsupported blitz action" }, 400);
  } catch (err) {
    const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
    return jsonWithCookie(
      { error: isConflict ? "Concurrent request detected, please retry" : `Blitz error: ${err?.message || err}` },
      isConflict ? 409 : 500
    );
  }
}
