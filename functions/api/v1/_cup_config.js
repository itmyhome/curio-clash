// 🏆 V1.4 每周/周末主题规则杯赛共享配置（4 大轮换规则 + 3 胜里程碑）

export const CUP_DAILY_PLAY_LIMIT = 5;
export const CUP_WEEKLY_WIN_MILESTONE = 3;
export const CUP_MILESTONE_REWARD = { crates_free: 1, dust: 80 };

export const CUP_THEMES = [
  {
    id: "underdog_nr",
    icon: "🏷️",
    name_zh: "草根地摊杯（仅限 N / R 卡）",
    name_en: "Gift-Shop Underdog Cup (N / R Only)",
    desc_zh: "全面禁止 SR / SSR / UR！全员草根藏品硬碰硬，纯粹比拼体型克制与眼光！",
    desc_en: "Zero SR/SSR/UR allowed! Pure N & R common artifacts brawl on equal ground!",
    test: (c) => c.tier === "N" || c.tier === "R",
  },
  {
    id: "pocket_20cm",
    icon: "🤏",
    name_zh: "掌心暗器杯（全员 < 20 cm）",
    name_en: "Pocket Assassins Cup (< 20 cm Only)",
    desc_zh: "所有参战藏品实物尺寸必须小于 20 厘米！超高暴击互相秒杀的极速快攻杯！",
    desc_en: "Every artifact must be under 20 cm — ultra-high CRIT lightning rounds!",
    test: (c) => Number(c.max_dim_cm) < 20,
  },
  {
    id: "ancient_pre1000",
    icon: "⏳",
    name_zh: "上古神仙杯（公元 1000 年以前）",
    name_en: "Ancient Elders Cup (Pre-1000 CE)",
    desc_zh: "穿越千年的上古神仙打架！仅限公元 1000 年以前的古埃及、古希腊罗马与商周唐宋珍品参赛！",
    desc_en: "Only artifacts crafted before 1000 CE may enter this mythic antiquity clash!",
    test: (c) => Number(c.year) <= 1000,
  },
  {
    id: "colossus_60cm",
    icon: "🗿",
    name_zh: "巨兽碰撞杯（全员 ≥ 60 cm）",
    name_en: "Colossus Rumble Cup (≥ 60 cm Giants)",
    desc_zh: "巨物搬运工的狂欢！全员 60cm 以上庞然大物肉搏对轰，彻底告别微型刺客偷袭！",
    desc_en: "Giants ≥ 60 cm only — massive bronze statues, tapestries & armor slug it out!",
    test: (c) => Number(c.max_dim_cm) >= 60,
  },
];

export function getWeeklyCupTheme(weekStr) {
  const m = String(weekStr || "").match(/W(\d+)/);
  const wNum = m ? Number(m[1]) : 1;
  return CUP_THEMES[wNum % CUP_THEMES.length];
}

export function buildCupProfile(entitlements, week, today) {
  const raw = (entitlements && typeof entitlements.cup === "object" && entitlements.cup) || {};
  const sameWeek = String(raw.week || "") === week;
  const sameDay = String(raw.day || "") === today;
  const playsToday = sameDay ? Math.max(0, Number(raw.plays_today) || 0) : 0;
  const winsWeek = sameWeek ? Math.max(0, Number(raw.wins_week) || 0) : 0;
  const milestoneClaimed = sameWeek ? Boolean(raw.milestone_claimed) : false;

  return {
    week,
    today,
    plays_today: playsToday,
    plays_limit_daily: CUP_DAILY_PLAY_LIMIT,
    plays_left_today: Math.max(0, CUP_DAILY_PLAY_LIMIT - playsToday),
    wins_week: winsWeek,
    milestone_target: CUP_WEEKLY_WIN_MILESTONE,
    milestone_claimed: milestoneClaimed,
    can_claim_milestone: winsWeek >= CUP_WEEKLY_WIN_MILESTONE && !milestoneClaimed,
  };
}
