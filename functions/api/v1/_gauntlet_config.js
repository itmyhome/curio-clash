// 🏰 闭馆夜巡 · 7 层 Roguelike 轮抽爬塔（共享圣物词典、楼层配置与状态快照构造函数）

export const GAUNTLET_MAX_FLOORS = 7;
export const GAUNTLET_DRAFT_ROUNDS = 5;
export const GAUNTLET_WEEKLY_CLEAR_LIMIT = 2;
export const GAUNTLET_DAILY_DUST_CAP = 150;

export const GAUNTLET_FLOORS = [
  { floor: 1, name_zh: "1F · 迎宾大厅巡逻哨", name_en: "1F · Great Hall Patrol", hpScale: 0.78, atkScale: 0.84, boss: false },
  { floor: 2, name_zh: "2F · 古埃及石棺廊道", name_en: "2F · Egyptian Sarcophagus Wing", hpScale: 0.85, atkScale: 0.88, boss: false },
  { floor: 3, name_zh: "3F · 欧洲武器盔甲库", name_en: "3F · Arms & Armor Gallery", hpScale: 0.92, atkScale: 0.93, boss: false },
  { floor: 4, name_zh: "4F · 亚洲漆器秘藏厅", name_en: "4F · Asian Vault Corridor", hpScale: 0.98, atkScale: 0.97, boss: false },
  { floor: 5, name_zh: "5F · 午夜乐器共鸣室", name_en: "5F · Midnight Orchestra Hall", hpScale: 1.04, atkScale: 1.02, boss: false },
  { floor: 6, name_zh: "6F · 镇馆名作警戒线", name_en: "6F · Masterpiece Lockdown", hpScale: 1.10, atkScale: 1.06, boss: false },
  { floor: 7, name_zh: "7F · 终极馆长镇馆防线 (BOSS)", name_en: "7F · Chief Curator's Vault (BOSS)", hpScale: 1.18, atkScale: 1.10, boss: true },
];

/**
 * 7 件奇葩博物馆夜班圣物 Buff（每通关 1 层 3 选 1 永久叠加）
 */
export const GAUNTLET_RELICS = [
  {
    id: "flashlight",
    icon: "🔦",
    name_zh: "保安强光手电",
    name_en: "Guard's Tactical Flashlight",
    desc_zh: "己方所有 <15cm 掌心件暴击率 +18%、攻击 +4",
    desc_en: "Your Palm pieces (<15cm) gain +18% CRIT & +4 ATK",
    instant: false,
  },
  {
    id: "superglue",
    icon: "🧴",
    name_zh: "博物馆 502 强力胶",
    name_en: "Museum 502 Superglue",
    desc_zh: "立刻为全队回复 50% 血量，并粘合复活 1 张阵亡卡至 50% HP！",
    desc_en: "Instantly heal squad +50% HP & revive 1 shattered card to 50% HP!",
    instant: true,
  },
  {
    id: "fake_ruler",
    icon: "📏",
    name_zh: "夜班劣质皮尺",
    name_en: "Rigged Measuring Tape",
    desc_zh: "下 1 层将敌方最高血量卡强行缩成 1.5cm，血量直接腰斩 −45%！",
    desc_en: "Next floor shrinks enemy's tankiest card to 1.5cm (−45% HP!)",
    instant: false,
    consumable: true,
  },
  {
    id: "glass_shatter",
    icon: "💥",
    name_zh: "展柜粉碎机",
    name_en: "Showcase Breaker",
    desc_zh: "己方全队基础攻击力永久 +5（无视体型减伤）",
    desc_en: "Permanent +5 ATK to your entire squad",
    instant: false,
  },
  {
    id: "velvet_rope",
    icon: "🛡️",
    name_zh: "防撞红绒围栏",
    name_en: "Velvet Stanchion Rope",
    desc_zh: "己方全队最大血量永久 +20%，并立刻回复同等血量！",
    desc_en: "Permanent +20% Max HP to all cards & heal that amount now!",
    instant: false,
  },
  {
    id: "whistle",
    icon: "⚡",
    name_zh: "夜班紧急哨子",
    name_en: "Night-Shift Whistle",
    desc_zh: "己方全队首回合必先手 + 暴击率永久 +12%！",
    desc_en: "Guaranteed Round-1 First Strike & permanent +12% CRIT!",
    instant: false,
  },
  {
    id: "reinforce_ur",
    icon: "🏺",
    name_zh: "地下馆际急援",
    name_en: "Secret Vault Reinforcement",
    desc_zh: "立刻征召 1 张全库顶级 SSR / UR 满血生力军加入夜巡小队！",
    desc_en: "Instantly recruit a full-HP SSR or UR masterpiece into your squad!",
    instant: true,
  },
];

export const RELIC_MAP = new Map(GAUNTLET_RELICS.map((r) => [r.id, r]));

export function buildGauntletProfile(entitlements, week, today) {
  const raw = (entitlements && typeof entitlements.gauntlet === "object" && entitlements.gauntlet) || {};
  const sameWeek = String(raw.week || "") === week;
  const sameDay = String(raw.day || "") === today;
  const weeklyClears = sameWeek ? Math.max(0, Number(raw.weekly_clears) || 0) : 0;
  const dailyDust = sameDay ? Math.max(0, Number(raw.daily_dust) || 0) : 0;
  const run = raw.active_run && typeof raw.active_run === "object" ? raw.active_run : null;

  return {
    week,
    today,
    best_floor: Math.max(0, Number(raw.best_floor) || 0),
    total_clears: Math.max(0, Number(raw.total_clears) || 0),
    weekly_clears: weeklyClears,
    weekly_clear_limit: GAUNTLET_WEEKLY_CLEAR_LIMIT,
    weekly_grand_left: Math.max(0, GAUNTLET_WEEKLY_CLEAR_LIMIT - weeklyClears),
    daily_dust: dailyDust,
    daily_dust_cap: GAUNTLET_DAILY_DUST_CAP,
    has_active_run: Boolean(run && run.phase && run.phase !== "ended"),
    active_floor: run ? Number(run.floor || 1) : 0,
    active_phase: run ? String(run.phase || "") : "",
  };
}
