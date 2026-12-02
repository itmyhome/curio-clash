// 7 日策展人签到奖励配置与状态构造纯函数（供 _auth.js 与 checkin.js 共享，避免循环依赖）

export const CHECKIN_SCHEDULE = [
  {
    day: 1,
    icon: "📦",
    label_zh: "+1 免费木箱",
    label_en: "+1 Free Crate",
    reward: { crates_free: 1 },
    highlight: false,
  },
  {
    day: 2,
    icon: "✨",
    label_zh: "+80 修复金粉",
    label_en: "+80 Dust",
    reward: { dust: 80 },
    highlight: false,
  },
  {
    day: 3,
    icon: "💎",
    label_zh: "+1 红木精选箱",
    label_en: "+1 Mahogany Crate",
    reward: { mahogany_crates: 1 },
    highlight: true,
  },
  {
    day: 4,
    icon: "✨",
    label_zh: "+120 修复金粉",
    label_en: "+120 Dust",
    reward: { dust: 120 },
    highlight: false,
  },
  {
    day: 5,
    icon: "📦",
    label_zh: "+2 免费木箱",
    label_en: "+2 Free Crates",
    reward: { crates_free: 2 },
    highlight: false,
  },
  {
    day: 6,
    icon: "🔄",
    label_zh: "+1 馆际调包令",
    label_en: "+1 Loan Permit",
    reward: { loan_permits: 1 },
    highlight: false,
  },
  {
    day: 7,
    icon: "👑",
    label_zh: "2 红木箱 + 150 金粉",
    label_en: "2 Mahogany + 150 Dust",
    reward: { mahogany_crates: 2, dust: 150 },
    highlight: true,
  },
];

/**
 * 构造下发给前端的 7 日签到状态快照
 * @param {object} entitlements 用户权益对象
 * @param {string} today 当前 UTC+8 日期 YYYY-MM-DD
 */
export function buildCheckinProfile(entitlements, today) {
  const raw = (entitlements && typeof entitlements.checkin === "object" && entitlements.checkin) || {};
  const lastDay = String(raw.last_day || "");
  const total = Math.max(0, Number(raw.total) || 0);
  const rawCycle = Math.min(7, Math.max(0, Number(raw.cycle_day) || 0));
  const claimedToday = lastDay === today;

  // 若上一轮已领满第 7 天且今天是新的一天，前端展示为新周期第 1 天待领状态
  const cycleDay = !claimedToday && rawCycle >= 7 ? 0 : rawCycle;
  const nextDay = Math.min(7, cycleDay + 1);

  const days = CHECKIN_SCHEDULE.map((item) => {
    let state = "locked";
    if (item.day <= cycleDay) state = "claimed";
    else if (!claimedToday && item.day === nextDay) state = "claimable";
    return {
      day: item.day,
      icon: item.icon,
      label_zh: item.label_zh,
      label_en: item.label_en,
      reward: item.reward,
      highlight: item.highlight,
      state,
    };
  });

  const todayItem = CHECKIN_SCHEDULE[nextDay - 1] || CHECKIN_SCHEDULE[0];

  return {
    today,
    claimed_today: claimedToday,
    can_claim: !claimedToday,
    cycle_day: cycleDay,
    next_day: nextDay,
    total_days: total,
    last_day: lastDay,
    next_reward_zh: todayItem.label_zh,
    next_reward_en: todayItem.label_en,
    days,
  };
}
