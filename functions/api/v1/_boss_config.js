// 👹 V1.4 每日镇馆世界 Boss 突袭战共享配置（7 天轮换弱点规则 + 确定性每日 UR 巨兽 Boss）
import { FLAG_MUSIC, FLAG_VESSEL, FLAG_WEAPON } from "./_catalog.js";

export const BOSS_MAX_HP_DEFAULT = 50000;
export const BOSS_DAILY_ATTEMPTS = 3;

export const BOSS_PERSONAL_MILESTONES = [
  { id: "dmg_300", target: 300, reward: { dust: 40 }, label_zh: "+40 修复金粉", label_en: "+40 Dust" },
  { id: "dmg_900", target: 900, reward: { crates_free: 1 }, label_zh: "+1 免费木箱", label_en: "+1 Free Crate" },
];

export const BOSS_KILL_REWARD = { crates_free: 1, dust: 80 };

/**
 * 7 天轮换弱点规则（星期日 0 ~ 星期六 6），精准激活全图鉴 2.4 万冷门藏品！
 */
export const BOSS_WEAKNESSES = [
  {
    id: "tiny_palm",
    icon: "🤏",
    mult: 2.2,
    name_zh: "弱点：袖珍刺客（< 10 cm）",
    name_en: "Weakness: Micro Relics (< 10 cm)",
    desc_zh: "实物尺寸 < 10 cm 的袖珍藏品对 Boss 造成 2.2× 暴击伤害！",
    desc_en: "Artifacts under 10 cm deal 2.2× damage to today's Boss!",
    test: (c) => Number(c.max_dim_cm) < 10,
  },
  {
    id: "bce_ancient",
    icon: "⏳",
    mult: 1.9,
    name_zh: "弱点：公元前上古古董",
    name_en: "Weakness: Ancient BCE Relics",
    desc_zh: "创作于公元前（BCE）的古老藏品对 Boss 造成 1.9× 伤害！",
    desc_en: "BCE ancient artifacts deal 1.9× damage today!",
    test: (c) => Number(c.year) < 0,
  },
  {
    id: "silk_road",
    icon: "🏯",
    mult: 1.9,
    name_zh: "弱点：丝路瑰宝（亚洲 / 伊斯兰艺术部）",
    name_en: "Weakness: Asian & Islamic Art",
    desc_zh: "亚洲艺术部或伊斯兰艺术部藏品对 Boss 造成 1.9× 伤害！",
    desc_en: "Asian Art & Islamic Art pieces deal 1.9× damage today!",
    test: (c) => c.department === "Asian Art" || c.department === "Islamic Art",
  },
  {
    id: "armory_strike",
    icon: "⚔️",
    mult: 1.9,
    name_zh: "弱点：古代兵器与盔甲",
    name_en: "Weakness: Arms & Weaponry",
    desc_zh: "武器盔甲部或带兵器特质的藏品对 Boss 造成 1.9× 伤害！",
    desc_en: "Weapons & Arms/Armor pieces deal 1.9× damage today!",
    test: (c) => c.department === "Arms and Armor" || Boolean((Number(c.flags) || 0) & FLAG_WEAPON),
  },
  {
    id: "orchestra_vessels",
    icon: "🎵",
    mult: 2.0,
    name_zh: "弱点：古董乐器与陶瓷礼器",
    name_en: "Weakness: Instruments & Vessels",
    desc_zh: "乐器或陶瓷/青铜器皿藏品对 Boss 造成 2.0× 伤害！",
    desc_en: "Musical instruments & historic vessels deal 2.0× damage today!",
    test: (c) => Boolean((Number(c.flags) || 0) & (FLAG_MUSIC | FLAG_VESSEL)),
  },
  {
    id: "underdog_nr",
    icon: "🏷️",
    mult: 2.1,
    name_zh: "弱点：地摊草根逆袭（N / R 卡）",
    name_en: "Weakness: N & R Underdogs",
    desc_zh: "普通 N 卡与 R 卡对傲慢的 UR 镇馆 Boss 造成 2.1× 反杀伤害！",
    desc_en: "Common N & R cards deal 2.1× underdog damage to the UR Boss!",
    test: (c) => c.tier === "N" || c.tier === "R",
  },
  {
    id: "modern_1850",
    icon: "📸",
    mult: 1.9,
    name_zh: "弱点：维多利亚时代（1850–1900 年）",
    name_en: "Weakness: 1850–1900 Era",
    desc_zh: "1850 至 1900 年间创作的近代珍品对 Boss 造成 1.9× 伤害！",
    desc_en: "Artifacts crafted between 1850–1900 deal 1.9× damage today!",
    test: (c) => Number(c.year) >= 1850,
  },
];

export function hashDaySeed(dayStr) {
  let h = 2166136261;
  for (let i = 0; i < dayStr.length; i++) {
    h ^= dayStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getDailyWeakness(dayStr) {
  const ts = Date.parse(`${dayStr}T00:00:00Z`);
  const dow = Number.isFinite(ts) ? new Date(ts).getUTCDay() : 0;
  return BOSS_WEAKNESSES[dow % BOSS_WEAKNESSES.length];
}

export function buildBossProfile(entitlements, today) {
  const raw = (entitlements && typeof entitlements.boss === "object" && entitlements.boss) || {};
  const sameDay = String(raw.day || "") === today;
  const attacks = sameDay ? Math.max(0, Number(raw.attacks) || 0) : 0;
  const damageToday = sameDay ? Math.max(0, Number(raw.damage_today) || 0) : 0;
  const claimedMs = sameDay && Array.isArray(raw.claimed_ms) ? raw.claimed_ms : [];
  const killClaimed = sameDay ? Boolean(raw.kill_claimed) : false;

  return {
    today,
    attacks_used: attacks,
    attempts_limit: BOSS_DAILY_ATTEMPTS,
    attempts_left: Math.max(0, BOSS_DAILY_ATTEMPTS - attacks),
    damage_today: damageToday,
    total_damage: Math.max(0, Number(raw.total_damage) || 0),
    boss_kills_claimed: Math.max(0, Number(raw.boss_kills_claimed) || 0),
    claimed_milestones: claimedMs,
    kill_claimed_today: killClaimed,
  };
}
