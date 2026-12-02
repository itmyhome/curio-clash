// POST /api/v1/checkin —— 每日领取 7 日策展人签到奖励（UTC+8 自然日幂等防重 + 乐观锁原子发放）
import {
  buildClientProfile,
  jsonWithCookie,
  loadUserFromRequest,
  saveUserOptimistic,
} from "./_auth.js";
import { CHECKIN_SCHEDULE } from "./_checkin_config.js";
import { grantBonusCrates, recordLedger } from "./_economy.js";

const jsonRes = (body, status = 200) => jsonWithCookie(body, status);

export async function onRequestPost({ request, env }) {
  try {
    const user = await loadUserFromRequest(request, env);
    if (!user) return jsonRes({ error: "No active session" }, 401);

    const today = user.crates_date;
    const cur = (user.entitlements && user.entitlements.checkin) || { cycle_day: 0, total: 0, last_day: "" };
    if (cur.last_day === today) {
      return jsonRes({ error: "Today's check-in reward has already been claimed", code: "already_claimed_today" }, 409);
    }

    const prevCycle = Math.min(7, Math.max(0, Number(cur.cycle_day) || 0));
    const nextDay = prevCycle >= 7 ? 1 : prevCycle + 1;
    const item = CHECKIN_SCHEDULE[nextDay - 1];
    if (!item) return jsonRes({ error: "Invalid check-in schedule state" }, 500);

    // V3.1：签到赠送的普通木箱记入永久 bonus_crates，跨 UTC+8 00:00 绝不被每日上限吞掉；台账严格记录真实增量
    const r = item.reward || {};
    const cratesAdded = r.crates_free ? grantBonusCrates(user, r.crates_free) : 0;
    if (r.dust) {
      user.dust = Math.max(0, (Number(user.dust) || 0) + r.dust);
    }
    if (r.mahogany_crates) {
      user.entitlements.mahogany_crates = (Number(user.entitlements.mahogany_crates) || 0) + r.mahogany_crates;
    }
    if (r.loan_permits) {
      user.entitlements.loan_permits = (Number(user.entitlements.loan_permits) || 0) + r.loan_permits;
    }

    user.entitlements.checkin = {
      cycle_day: nextDay,
      total: Math.max(0, Number(cur.total) || 0) + 1,
      last_day: today,
    };

    await saveUserOptimistic(env, user);
    if (cratesAdded > 0) await recordLedger(env, { user, resource: "bonus_crates", delta: cratesAdded, source: "checkin", refId: `${today}:d${nextDay}` });
    if (r.dust) await recordLedger(env, { user, resource: "dust", delta: r.dust, source: "checkin", refId: `${today}:d${nextDay}` });
    if (r.mahogany_crates) await recordLedger(env, { user, resource: "mahogany_crates", delta: r.mahogany_crates, source: "checkin", refId: `${today}:d${nextDay}` });

    return jsonRes({
      ok: true,
      claimed_day: nextDay,
      icon: item.icon,
      label_zh: item.label_zh,
      label_en: item.label_en,
      reward: r,
      profile: await buildClientProfile(env, user),
    });
  } catch (err) {
    const isConflict = String(err?.message || "").includes("OPTIMISTIC_LOCK_CONFLICT");
    return jsonRes(
      { error: isConflict ? "Concurrent request detected, please retry" : `Check-in failed: ${err?.message || err}` },
      isConflict ? 409 : 500
    );
  }
}
