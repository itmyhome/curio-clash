// V2.0 《策展小丑牌（Curio Balatro）》核心规则与算分引擎
// 纯数据驱动 24,081 张大都会文物：10 大文物牌型 + 20 枚策展圣物（Jokers）+ 4 套策展牌组 + 逐卡/逐圣物可回放算分流水线
import {
  FLAG_ANIMAL,
  FLAG_ANON,
  FLAG_BLADE,
  FLAG_COSTUME,
  FLAG_FELINE,
  FLAG_FRAGMENT,
  FLAG_GOLD,
  FLAG_MUSIC,
  FLAG_PORTRAIT,
  FLAG_VESSEL,
  FLAG_WEAPON,
  getAllCards,
  getCardEraIndex,
} from "./_catalog.js";

export const BALATRO_MAX_JOKERS = 5;
export const BALATRO_HAND_SIZE = 8;
export const BALATRO_DAILY_DUST_CAP = 120;
export const BALATRO_DUST_PER_ANTE = 15;
export const BALATRO_CLEAR_ANTE = 6;

export const BALATRO_DECKS = [
  {
    id: "curator_mix",
    icon: "🏛️",
    name: "Grand Curator Deck",
    name_zh: "全馆均衡牌组",
    desc: "Balanced mix of your collection · 4 Hands / 3 Discards",
    desc_zh: "兼顾分馆与星级的均衡牌组 · 每关 4 次出牌 / 3 次弃牌",
    hands: 4,
    discards: 3,
    hand_size: 8,
    start_money: 6,
    start_joker: null,
  },
  {
    id: "chrono_voyager",
    icon: "⏳",
    name: "Chrono Voyager Deck",
    name_zh: "千年跨度牌组",
    desc: "Prioritizes all 5 historical eras · +1 Hand Size (9 cards)",
    desc_zh: "优先编入五大历史纪元藏品，极易凑「千年顺子」· 手牌上限 +1",
    hands: 4,
    discards: 3,
    hand_size: 9,
    start_money: 5,
    start_joker: null,
  },
  {
    id: "contrast_vault",
    icon: "⚖️",
    name: "Giants & Minis Deck",
    name_zh: "巨兽微雕牌组",
    desc: "Prioritizes <15cm & ≥80cm contrast pieces · Start with $10",
    desc_zh: "专挑极端尺寸巨兽与掌心微雕，专打「极差葫芦」· 开局金币 $10",
    hands: 4,
    discards: 3,
    hand_size: 8,
    start_money: 10,
    start_joker: null,
  },
  {
    id: "workshop_elite",
    icon: "🔨",
    name: "Workshop Elite Deck",
    name_zh: "精修黑标牌组",
    desc: "Prioritizes your Graded/Starred artifacts · Starts with 1 Relic",
    desc_zh: "优先带上你的精修/黑标评级藏品 · 开局白送 1 枚策展圣物",
    hands: 4,
    discards: 2,
    hand_size: 8,
    start_money: 5,
    start_joker: "archive_ledger",
  },
];

export const BALATRO_HANDS = [
  {
    id: "curator_royal",
    icon: "👑",
    name: "Civilization Royal",
    name_zh: "镇馆同花顺",
    rule_zh: "5 张同分馆且横跨 ≥4 个历史纪元",
    rule_en: "5 cards from the same wing spanning ≥4 eras",
    base_chips: 120,
    base_mult: 10,
    chips_per_lv: 35,
    mult_per_lv: 4,
  },
  {
    id: "legend_five",
    icon: "🌌",
    name: "Masterpiece Quintet",
    name_zh: "传奇五珍",
    rule_zh: "5 张全部为 SR+ 或 Iconic 镇馆名作",
    rule_en: "5 cards all SR+ or Iconic masterpieces",
    base_chips: 100,
    base_mult: 8,
    chips_per_lv: 30,
    mult_per_lv: 3,
  },
  {
    id: "contrast_house",
    icon: "⚖️",
    name: "David & Goliath House",
    name_zh: "极差葫芦",
    rule_zh: "3 巨物(≥60cm)+2 小件(≤20cm)，或 3 小件+2 巨物",
    rule_en: "3 Giants (≥60cm) + 2 Minis (≤20cm), or vice versa",
    base_chips: 85,
    base_mult: 7,
    chips_per_lv: 25,
    mult_per_lv: 3,
  },
  {
    id: "dept_flush",
    icon: "🌈",
    name: "Wing Flush",
    name_zh: "同馆同花",
    rule_zh: "5 张全部来自同一座大都会分馆",
    rule_en: "5 cards from the exact same Met wing",
    base_chips: 65,
    base_mult: 6,
    chips_per_lv: 22,
    mult_per_lv: 2,
  },
  {
    id: "millennium_straight",
    icon: "⏳",
    name: "Millennia Run",
    name_zh: "千年顺子",
    rule_zh: "5 张横跨全部 5 个不同历史纪元",
    rule_en: "5 cards spanning all 5 historical eras",
    base_chips: 60,
    base_mult: 6,
    chips_per_lv: 22,
    mult_per_lv: 2,
  },
  {
    id: "theme_set",
    icon: "🏷️",
    name: "Curated Showcase",
    name_zh: "主题特展",
    rule_zh: "4 张同分馆，或 ≥4 张共享同一文物标签（兵器/瓷器/动物/金器等）",
    rule_en: "4 of same wing, or ≥4 sharing a curio tag",
    base_chips: 50,
    base_mult: 5,
    chips_per_lv: 18,
    mult_per_lv: 2,
  },
  {
    id: "hall_trio",
    icon: "🏛️",
    name: "Hall Trio",
    name_zh: "三联展柜",
    rule_zh: "至少 3 张同分馆，或 3 张同历史纪元",
    rule_en: "3+ cards from the same wing or same era",
    base_chips: 35,
    base_mult: 4,
    chips_per_lv: 15,
    mult_per_lv: 2,
  },
  {
    id: "contrast_two_pair",
    icon: "🎭",
    name: "Dual Contrast",
    name_zh: "反差双对",
    rule_zh: "2 组不同分馆对子，或同时达成 ≥1500 年跨度 + ≥5 倍尺寸差",
    rule_en: "Two wing pairs, OR ≥1500yr span + ≥5x size ratio",
    base_chips: 30,
    base_mult: 3,
    chips_per_lv: 12,
    mult_per_lv: 1,
  },
  {
    id: "curator_pair",
    icon: "✨",
    name: "Curator Pair",
    name_zh: "策展对子",
    rule_zh: "至少 2 张同分馆、同纪元或共享同一标签",
    rule_en: "2+ cards sharing wing, era, or curio tag",
    base_chips: 20,
    base_mult: 2,
    chips_per_lv: 10,
    mult_per_lv: 1,
  },
  {
    id: "solo_exhibit",
    icon: "🖼️",
    name: "Solo Exhibit",
    name_zh: "单品亮相",
    rule_zh: "任意 1~5 张藏品独立出展",
    rule_en: "Any 1–5 standalone artifacts",
    base_chips: 12,
    base_mult: 1,
    chips_per_lv: 8,
    mult_per_lv: 1,
  },
];

export const HAND_MAP = new Map(BALATRO_HANDS.map((h) => [h.id, h]));

const THEME_FLAG_MASKS = [
  { bit: FLAG_WEAPON | FLAG_BLADE, id: "weapon" },
  { bit: FLAG_VESSEL, id: "vessel" },
  { bit: FLAG_ANIMAL | FLAG_FELINE, id: "animal" },
  { bit: FLAG_GOLD, id: "gold" },
  { bit: FLAG_PORTRAIT, id: "portrait" },
  { bit: FLAG_COSTUME, id: "costume" },
  { bit: FLAG_MUSIC, id: "music" },
  { bit: FLAG_FRAGMENT, id: "fragment" },
];

export const BALATRO_JOKERS = [
  {
    id: "magnifier",
    icon: "🔍",
    rarity: "common",
    cost: 4,
    name: "Jeweler's Loupe",
    name_zh: "策展放大镜",
    desc: "+6 Mult for each scored Mini artifact (≤15 cm)",
    desc_zh: "每打出 1 张小件藏品（≤15cm），倍率 +6",
    kind: "add_mult",
  },
  {
    id: "forklift",
    icon: "🏗️",
    rarity: "common",
    cost: 4,
    name: "Night Forklift",
    name_zh: "夜班叉车",
    desc: "+7 Mult for each scored Giant artifact (≥100 cm)",
    desc_zh: "每打出 1 张巨兽藏品（≥100cm），倍率 +7",
    kind: "add_mult",
  },
  {
    id: "bce_scroll",
    icon: "📜",
    rarity: "common",
    cost: 5,
    name: "Papyrus Scroll",
    name_zh: "莎草纸古卷",
    desc: "+8 Mult for each Ancient BCE artifact played",
    desc_zh: "每打出 1 张公元前（BCE）上古文物，倍率 +8",
    kind: "add_mult",
  },
  {
    id: "underdog_banner",
    icon: "🚩",
    rarity: "common",
    cost: 4,
    name: "Underdog Banner",
    name_zh: "草根逆袭旗",
    desc: "+5 Mult for each N or R common artifact played",
    desc_zh: "每打出 1 张 N 或 R 普通藏品，倍率 +5（白卡变神卡！）",
    kind: "add_mult",
  },
  {
    id: "cat_mascot",
    icon: "🐈",
    rarity: "common",
    cost: 5,
    name: "Museum Ginger Cat",
    name_zh: "馆长橘猫",
    desc: "+9 Mult for each Animal, Feline, or Portrait card played",
    desc_zh: "每打出 1 张动物、猫科或肖像藏品，倍率 +9",
    kind: "add_mult",
  },
  {
    id: "fragment_glue",
    icon: "⚱️",
    rarity: "common",
    cost: 5,
    name: "Kintsugi Resin",
    name_zh: "金缮修复胶",
    desc: "+10 Mult for each Fragment or Anonymous Maker card played",
    desc_zh: "每打出 1 张残片或无名工匠藏品，倍率 +10",
    kind: "add_mult",
  },
  {
    id: "armory_rack",
    icon: "⚔️",
    rarity: "common",
    cost: 5,
    name: "Armory Display Rack",
    name_zh: "兵器展示架",
    desc: "+9 Mult for each Weapon, Blade, or Musical Instrument",
    desc_zh: "每打出 1 张兵器、利刃或乐器藏品，倍率 +9",
    kind: "add_mult",
  },
  {
    id: "golden_ratio",
    icon: "📐",
    rarity: "uncommon",
    cost: 6,
    name: "Golden Ratio Ruler",
    name_zh: "黄金分割尺",
    desc: "+20 Mult when playing Gallery Flush, Straight, or Royal",
    desc_zh: "打出「同馆同花 / 千年顺子 / 镇馆同花顺」时，倍率 +20",
    kind: "add_mult",
  },
  {
    id: "archive_ledger",
    icon: "📚",
    rarity: "common",
    cost: 4,
    name: "Met Master Ledger",
    name_zh: "大都会总账本",
    desc: "+24 Chips for every card played in your hand",
    desc_zh: "每打出 1 张牌，筹码 +24（稳定兜底神器）",
    kind: "add_chips",
  },
  {
    id: "century_clock",
    icon: "🕰️",
    rarity: "uncommon",
    cost: 5,
    name: "Millennium Pendulum",
    name_zh: "千年古钟",
    desc: "+25 Chips per 500 years between oldest & newest card played",
    desc_zh: "本手牌最老与最新藏品每相差 500 年，筹码 +25",
    kind: "add_chips",
  },
  {
    id: "size_caliper",
    icon: "📏",
    rarity: "uncommon",
    cost: 6,
    name: "Contrast Caliper",
    name_zh: "反差游标卡尺",
    desc: "+120 Chips when max/min card size ratio in hand is ≥ 5×",
    desc_zh: "本手牌最大与最小藏品尺寸比 ≥ 5 倍时，筹码 +120",
    kind: "add_chips",
  },
  {
    id: "oopbuy_bubble",
    icon: "🫧",
    rarity: "uncommon",
    cost: 7,
    name: "Archival Bubble Wrap",
    name_zh: "馆藏防震气泡膜",
    desc: "×1.75 Total Hype when exhibiting a full 5-artifact spread",
    desc_zh: "打满 5 张完整策展手牌时，策展热度 ×1.75",
    kind: "mul_mult",
  },
  {
    id: "velvet_rope",
    icon: "🎗️",
    rarity: "uncommon",
    cost: 6,
    name: "Velvet Stanchion",
    name_zh: "红丝绒围栏",
    desc: "×2.5 Total Mult on your FINAL hand of the stage",
    desc_zh: "本关最后 1 次出牌时，总倍率 ×2.5（绝地翻盘！）",
    kind: "mul_mult",
  },
  {
    id: "black_label_lens",
    icon: "💎",
    rarity: "rare",
    cost: 8,
    name: "Black Label Loupe",
    name_zh: "黑标鉴评镜",
    desc: "×1.35 Total Mult for EACH SR+/Iconic/Graded card played",
    desc_zh: "每打出 1 张 SR+ / 名作 / 已评级封壳卡，总倍率叠乘 ×1.35！",
    kind: "mul_mult",
  },
  {
    id: "kintsugi_heart",
    icon: "🌈",
    rarity: "rare",
    cost: 8,
    name: "Rainbow Curio Heart",
    name_zh: "万国融汇之心",
    desc: "×2.2 Total Mult if played hand has ≥4 distinct departments",
    desc_zh: "本手牌包含 ≥4 个不同大都会分馆时，总倍率 ×2.2！",
    kind: "mul_mult",
  },
  {
    id: "minimalist",
    icon: "⬜",
    rarity: "uncommon",
    cost: 6,
    name: "Minimalist White Wall",
    name_zh: "极简白墙展位",
    desc: "×2.2 Total Mult when playing 3 or fewer cards",
    desc_zh: "只打出 1~3 张精选藏品时，总倍率 ×2.2！",
    kind: "mul_mult",
  },
  {
    id: "silk_road_compass",
    icon: "🧭",
    rarity: "rare",
    cost: 8,
    name: "Silk Road Compass",
    name_zh: "丝路罗盘",
    desc: "×2.4 Total Mult if hand mixes Asian/Islamic + European/Egyptian",
    desc_zh: "本手牌同时包含东方(亚/伊)与西方(欧/埃/希罗)文物时，总倍率 ×2.4！",
    kind: "mul_mult",
  },
  {
    id: "ticket_booth",
    icon: "🎟️",
    rarity: "common",
    cost: 5,
    name: "Museum Ticket Booth",
    name_zh: "自动售票亭",
    desc: "Earn +$5 bonus gold after clearing each stage (+20 Chips)",
    desc_zh: "每次过关额外赚 +$5 局内金币（并附带筹码 +20）",
    kind: "econ",
  },
  {
    id: "extra_shift",
    icon: "🌙",
    rarity: "uncommon",
    cost: 7,
    name: "Midnight Overtime",
    name_zh: "通宵夜班表",
    desc: "+1 Hand per stage and +5 Mult every play",
    desc_zh: "每关出牌次数 +1，且每次出牌固定倍率 +5",
    kind: "utility",
  },
  {
    id: "echo_gallery",
    icon: "🔊",
    rarity: "rare",
    cost: 9,
    name: "Echo Rotunda",
    name_zh: "回声穹顶",
    desc: "Retriggers your FIRST played card's Chips & Slab Mult again!",
    desc_zh: "本手牌第 1 张卡完整【重触发】一次（含星级/黑标乘算）！",
    kind: "retrigger",
  },
];

export const JOKER_MAP = new Map(BALATRO_JOKERS.map((j) => [j.id, j]));

export function getAnteSpec(ante) {
  const n = Math.max(1, Number(ante) || 1);
  const presets = [
    { ante: 1, target: 300, reward: 5, title_zh: "第 1 关 · 社区快闪展", title_en: "Ante 1 · Pop-Up Preview", boss: null },
    { ante: 2, target: 800, reward: 6, title_zh: "第 2 关 · 城市巡回展", title_en: "Ante 2 · City Tour", boss: null },
    {
      ante: 3,
      target: 2000,
      reward: 8,
      title_zh: "第 3 关 BOSS · 严苛安检展",
      title_en: "Ante 3 BOSS · Strict Customs",
      boss: { id: "strict_discard", desc_zh: "BOSS 机制：本关弃牌次数 -1（过关多奖 $2）", desc_en: "BOSS: -1 Discard this stage (+$2 bonus)" },
    },
    { ante: 4, target: 4800, reward: 7, title_zh: "第 4 关 · 大都会特展厅", title_en: "Ante 4 · Grand Special Hall", boss: null },
    { ante: 5, target: 11000, reward: 8, title_zh: "第 5 关 · 国际双年展", title_en: "Ante 5 · World Biennale", boss: null },
    {
      ante: 6,
      target: 24000,
      reward: 10,
      title_zh: "第 6 关 终极 BOSS · 午夜传奇大展",
      title_en: "Ante 6 FINAL BOSS · Midnight Gala",
      boss: { id: "no_cheap_hands", desc_zh: "BOSS 机制：「单品亮相 / 策展对子」基础倍率减半，需组高阶牌型！", desc_en: "BOSS: Solo & Pair base Mult halved!" },
    },
  ];
  if (n <= presets.length) return presets[n - 1];
  const target = Math.round(24000 * Math.pow(2.15, n - 6));
  return {
    ante: n,
    target,
    reward: 10 + Math.min(8, n - 6),
    title_zh: `无尽第 ${n} 关 · 传说殿堂`,
    title_en: `Endless Ante ${n} · Hall of Legends`,
    boss: n % 3 === 0 ? { id: "no_cheap_hands", desc_zh: "无尽 BOSS：单品与对子基础倍率减半", desc_en: "Endless BOSS: Solo & Pair Mult halved" } : null,
  };
}

/**
 * 判定玩家选中的 1~5 张真实文物卡构成的最高优先级牌型
 */
export function evaluateCurioHand(cards) {
  if (!Array.isArray(cards) || !cards.length) {
    return { hand: HAND_MAP.get("solo_exhibit"), coreIids: [] };
  }
  const n = cards.length;
  const deptGroups = new Map();
  const eraGroups = new Map();
  for (const c of cards) {
    const d = c.department || "Other";
    if (!deptGroups.has(d)) deptGroups.set(d, []);
    deptGroups.get(d).push(c.iid);
    const e = getCardEraIndex(c.year);
    if (!eraGroups.has(e)) eraGroups.set(e, []);
    eraGroups.get(e).push(c.iid);
  }
  const deptSizes = [...deptGroups.entries()].sort((a, b) => b[1].length - a[1].length);
  const eraSizes = [...eraGroups.entries()].sort((a, b) => b[1].length - a[1].length);
  const distinctEras = eraGroups.size;
  const allIids = cards.map((c) => c.iid);

  // 1. 镇馆同花顺：5 张同分馆且横跨 ≥4 个纪元
  if (n === 5 && deptSizes[0][1].length === 5 && distinctEras >= 4) {
    return { hand: HAND_MAP.get("curator_royal"), coreIids: allIids };
  }
  // 2. 传奇五珍：5 张全为 SR+ 或 Iconic
  if (n === 5 && cards.every((c) => c.tier_idx >= 2 || c.iconic)) {
    return { hand: HAND_MAP.get("legend_five"), coreIids: allIids };
  }
  // 3. 极差葫芦：5 张恰好 3 巨物(≥60cm)+2 小件(≤20cm) 或 3 小件+2 巨物
  if (n === 5) {
    const giants = cards.filter((c) => c.max_dim_cm >= 60);
    const minis = cards.filter((c) => c.max_dim_cm <= 20);
    if ((giants.length === 3 && minis.length === 2) || (giants.length === 2 && minis.length === 3)) {
      return { hand: HAND_MAP.get("contrast_house"), coreIids: allIids };
    }
  }
  // 4. 同馆同花：5 张同一分馆
  if (n === 5 && deptSizes[0][1].length === 5) {
    return { hand: HAND_MAP.get("dept_flush"), coreIids: allIids };
  }
  // 5. 千年顺子：5 张横跨全部 5 个纪元
  if (n === 5 && distinctEras === 5) {
    return { hand: HAND_MAP.get("millennium_straight"), coreIids: allIids };
  }
  // 6. 主题特展：4 张同分馆，或 ≥4 张共享同一语义标签
  if (deptSizes[0][1].length >= 4) {
    return { hand: HAND_MAP.get("theme_set"), coreIids: deptSizes[0][1] };
  }
  for (const tf of THEME_FLAG_MASKS) {
    const hits = cards.filter((c) => (c.flags & tf.bit) !== 0).map((c) => c.iid);
    if (hits.length >= 4) {
      return { hand: HAND_MAP.get("theme_set"), coreIids: hits };
    }
  }
  // 7. 三联展柜：≥3 张同分馆或同纪元
  if (deptSizes[0][1].length >= 3) {
    return { hand: HAND_MAP.get("hall_trio"), coreIids: deptSizes[0][1] };
  }
  if (eraSizes[0][1].length >= 3) {
    return { hand: HAND_MAP.get("hall_trio"), coreIids: eraSizes[0][1] };
  }
  // 8. 反差双对：2 组不同分馆对子，或同时达成 ≥1500 年跨度 + ≥5 倍尺寸差
  if (deptSizes.length >= 2 && deptSizes[0][1].length >= 2 && deptSizes[1][1].length >= 2) {
    return { hand: HAND_MAP.get("contrast_two_pair"), coreIids: [...deptSizes[0][1], ...deptSizes[1][1]] };
  }
  if (n >= 2) {
    const years = cards.map((c) => Number(c.year) || 0);
    const dims = cards.map((c) => Math.max(0.5, Number(c.max_dim_cm) || 1));
    const span = Math.max(...years) - Math.min(...years);
    const ratio = Math.max(...dims) / Math.min(...dims);
    if (span >= 1500 && ratio >= 5) {
      return { hand: HAND_MAP.get("contrast_two_pair"), coreIids: allIids };
    }
  }
  // 9. 策展对子：2 张同分馆 / 同纪元 / 同标签
  if (deptSizes[0][1].length >= 2) {
    return { hand: HAND_MAP.get("curator_pair"), coreIids: deptSizes[0][1] };
  }
  if (eraSizes[0][1].length >= 2) {
    return { hand: HAND_MAP.get("curator_pair"), coreIids: eraSizes[0][1] };
  }
  for (const tf of THEME_FLAG_MASKS) {
    const hits = cards.filter((c) => (c.flags & tf.bit) !== 0).map((c) => c.iid);
    if (hits.length >= 2) {
      return { hand: HAND_MAP.get("curator_pair"), coreIids: hits };
    }
  }
  // 10. 单品亮相
  return { hand: HAND_MAP.get("solo_exhibit"), coreIids: [cards[0].iid] };
}

const TIER_BASE_CHIPS = { N: 12, R: 18, SR: 26, SSR: 38, UR: 55 };

/**
 * 执行一次完整的 Balatro 连锁计分（服务端权威计算 + 返回逐步骤动画数据 steps）
 */
export function scoreHandPlay({
  cards,
  handLevels = {},
  jokers = [],
  slabs = {},
  provenance = {},
  hallAuras = {},
  handsLeftAfterPlay = 1,
  bossId = null,
}) {
  const evalRes = evaluateCurioHand(cards);
  const handDef = evalRes.hand;
  const lv = Math.max(1, Number(handLevels[handDef.id]) || 1);
  let chips = handDef.base_chips + (lv - 1) * handDef.chips_per_lv;
  let mult = handDef.base_mult + (lv - 1) * handDef.mult_per_lv;

  const steps = [];
  if (bossId === "no_cheap_hands" && (handDef.id === "solo_exhibit" || handDef.id === "curator_pair")) {
    mult = Math.max(1, Math.floor(mult * 0.5));
    steps.push({
      kind: "boss_debuff",
      label_zh: `BOSS 压制：${handDef.name_zh}基础倍率减半`,
      label_en: `BOSS Debuff: ${handDef.name} base Mult halved`,
      chips,
      mult,
    });
  }

  steps.push({
    kind: "hand_base",
    hand_id: handDef.id,
    level: lv,
    label_zh: `${handDef.icon} ${handDef.name_zh} Lv.${lv}`,
    label_en: `${handDef.icon} ${handDef.name} Lv.${lv}`,
    chips,
    mult,
  });

  const hasEcho = jokers.includes("echo_gallery");

  const scoreSingleCard = (c, isRetrigger = false) => {
    const slab = slabs[String(c.iid)] || null;
    const prov = provenance[String(c.iid)] || null;
    let addChips = (TIER_BASE_CHIPS[c.tier] || 12) + (c.iconic ? 15 : 0);
    let addMult = 0;
    let mulMult = 1;
    const tags = [];

    // 18 馆博物馆永久筹码光环
    const aura = Number(hallAuras[c.department]) || 0;
    if (aura > 0) {
      addChips += aura;
      tags.push(`🏛️+${aura}`);
    }
    // V1.5 精修星级联动
    const star = Math.max(1, Number(slab?.star) || 1);
    if (star === 2) {
      addChips += 20;
      tags.push("★★+20");
    } else if (star >= 3) {
      addChips += 45;
      addMult += 4;
      tags.push("★★★+45/+4");
    }
    // V1.5 评级封壳联动
    const grade = Number(slab?.grade) || 0;
    if (grade >= 10) {
      mulMult *= 1.5;
      tags.push("🖤10.0 ×1.5");
    } else if (grade >= 9.5) {
      mulMult *= 1.25;
      tags.push("🏅9.5 ×1.25");
    }
    // 3D 闪膜联动
    if (slab?.foil && slab.foil !== "none") {
      addMult += 6;
      tags.push("✨闪膜+6");
    }
    // 朱红藏家印章联动
    const sealCnt = Array.isArray(prov?.seals) ? prov.seals.length : 0;
    if (sealCnt > 0) {
      const sChips = Math.min(50, sealCnt * 10);
      addChips += sChips;
      tags.push(`印+${sChips}`);
    }

    chips += addChips;
    mult += addMult;
    if (mulMult > 1) mult = Math.round(mult * mulMult * 10) / 10;

    steps.push({
      kind: isRetrigger ? "card_retrigger" : "card_score",
      iid: c.iid,
      add_chips: addChips,
      add_mult: addMult,
      mul_mult: mulMult > 1 ? mulMult : 0,
      tags,
      chips,
      mult,
    });
  };

  // 逐卡计分（若持有「回声穹顶」圣物，第 1 张卡完整重触发！）
  cards.forEach((c, idx) => {
    scoreSingleCard(c, false);
    if (idx === 0 && hasEcho) {
      scoreSingleCard(c, true);
    }
  });

  // 逐圣物结算（从左到右：先加筹码/加倍率，再乘算，让玩家看清每枚圣物发威！）
  const years = cards.map((c) => Number(c.year) || 0);
  const dims = cards.map((c) => Math.max(0.5, Number(c.max_dim_cm) || 1));
  const yearSpan = cards.length >= 2 ? Math.max(...years) - Math.min(...years) : 0;
  const sizeRatio = cards.length >= 2 ? Math.max(...dims) / Math.min(...dims) : 1;
  const distinctDepts = new Set(cards.map((c) => c.department)).size;
  const hasEast = cards.some((c) => c.department === "Asian Art" || c.department === "Islamic Art");
  const hasWest = cards.some(
    (c) =>
      c.department === "European Paintings" ||
      c.department === "European Sculpture and Decorative Arts" ||
      c.department === "Egyptian Art" ||
      c.department === "Greek and Roman Art"
  );

  for (const jid of jokers) {
    const j = JOKER_MAP.get(jid);
    if (!j || jid === "echo_gallery") continue;
    let dChips = 0;
    let dMult = 0;
    let xMult = 1;

    switch (jid) {
      case "magnifier": {
        const cnt = cards.filter((c) => c.max_dim_cm <= 15).length;
        if (cnt > 0) dMult = cnt * 6;
        break;
      }
      case "forklift": {
        const cnt = cards.filter((c) => c.max_dim_cm >= 100).length;
        if (cnt > 0) dMult = cnt * 7;
        break;
      }
      case "bce_scroll": {
        const cnt = cards.filter((c) => c.year < 0).length;
        if (cnt > 0) dMult = cnt * 8;
        break;
      }
      case "underdog_banner": {
        const cnt = cards.filter((c) => c.tier === "N" || c.tier === "R").length;
        if (cnt > 0) dMult = cnt * 5;
        break;
      }
      case "cat_mascot": {
        const cnt = cards.filter((c) => (c.flags & (FLAG_ANIMAL | FLAG_FELINE | FLAG_PORTRAIT)) !== 0).length;
        if (cnt > 0) dMult = cnt * 9;
        break;
      }
      case "fragment_glue": {
        const cnt = cards.filter((c) => (c.flags & (FLAG_FRAGMENT | FLAG_ANON)) !== 0).length;
        if (cnt > 0) dMult = cnt * 10;
        break;
      }
      case "armory_rack": {
        const cnt = cards.filter((c) => (c.flags & (FLAG_WEAPON | FLAG_BLADE | FLAG_MUSIC)) !== 0).length;
        if (cnt > 0) dMult = cnt * 9;
        break;
      }
      case "golden_ratio": {
        if (["dept_flush", "millennium_straight", "curator_royal"].includes(handDef.id)) dMult = 20;
        break;
      }
      case "archive_ledger": {
        dChips = cards.length * 24;
        break;
      }
      case "century_clock": {
        const blocks = Math.floor(yearSpan / 500);
        if (blocks > 0) dChips = blocks * 25;
        break;
      }
      case "size_caliper": {
        if (sizeRatio >= 5) dChips = 120;
        break;
      }
      case "oopbuy_bubble": {
        if (cards.length === 5) xMult = 1.75;
        break;
      }
      case "velvet_rope": {
        if (handsLeftAfterPlay === 0) xMult = 2.5;
        break;
      }
      case "black_label_lens": {
        const cnt = cards.filter((c) => c.tier_idx >= 2 || c.iconic || Boolean(slabs[String(c.iid)]?.grade)).length;
        if (cnt > 0) xMult = Math.round(Math.pow(1.35, cnt) * 100) / 100;
        break;
      }
      case "kintsugi_heart": {
        if (distinctDepts >= 4) xMult = 2.2;
        break;
      }
      case "minimalist": {
        if (cards.length <= 3) xMult = 2.2;
        break;
      }
      case "silk_road_compass": {
        if (hasEast && hasWest) xMult = 2.4;
        break;
      }
      case "ticket_booth": {
        dChips = 20;
        break;
      }
      case "extra_shift": {
        dMult = 5;
        break;
      }
    }

    if (dChips > 0 || dMult > 0 || xMult > 1) {
      chips += dChips;
      mult += dMult;
      if (xMult > 1) mult = Math.round(mult * xMult * 10) / 10;
      steps.push({
        kind: "joker",
        joker_id: jid,
        icon: j.icon,
        name_zh: j.name_zh,
        name_en: j.name,
        add_chips: dChips,
        add_mult: dMult,
        mul_mult: xMult > 1 ? xMult : 0,
        chips,
        mult,
      });
    }
  }

  const totalScore = Math.max(1, Math.round(chips * mult));
  return {
    hand_id: handDef.id,
    hand_name_zh: handDef.name_zh,
    hand_name_en: handDef.name,
    hand_icon: handDef.icon,
    hand_level: lv,
    core_iids: evalRes.coreIids,
    chips: Math.round(chips),
    mult: Math.round(mult * 10) / 10,
    total_score: totalScore,
    steps,
  };
}

/**
 * 为玩家组建一局 32 张策展小丑牌库（优先纳入玩家个人仓库 + 高星黑标卡，不足 24 张自动免费补借馆藏体验卡）
 */
export function buildBalatroRunDeck(ownedCards, slabs = {}, deckId = "curator_mix", rand = Math.random) {
  const TARGET_SIZE = 32;
  const chosen = [];
  const used = new Set();
  const pushCard = (c) => {
    if (!c || used.has(c.iid) || chosen.length >= TARGET_SIZE) return false;
    used.add(c.iid);
    chosen.push(c.iid);
    return true;
  };

  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const pool = ownedCards.length >= 24 ? ownedCards : [...ownedCards];
  // 1. 若选择精修牌组或全馆牌组，优先带入玩家自己强化/评级过的爱卡
  const enhanced = ownedCards.filter((c) => {
    const s = slabs[String(c.iid)];
    return s && ((Number(s.star) || 1) > 1 || Number(s.grade) > 0 || (s.foil && s.foil !== "none"));
  });
  for (const c of shuffle(enhanced).slice(0, deckId === "workshop_elite" ? 16 : 8)) pushCard(c);

  // 2. 按流派偏好挑选仓库藏品
  if (deckId === "chrono_voyager") {
    for (let era = 0; era < 5; era++) {
      const bucket = shuffle(pool.filter((c) => getCardEraIndex(c.year) === era && !used.has(c.iid)));
      for (const c of bucket.slice(0, 6)) pushCard(c);
    }
  } else if (deckId === "contrast_vault") {
    const giants = shuffle(pool.filter((c) => c.max_dim_cm >= 60 && !used.has(c.iid)));
    const minis = shuffle(pool.filter((c) => c.max_dim_cm <= 20 && !used.has(c.iid)));
    for (const c of giants.slice(0, 14)) pushCard(c);
    for (const c of minis.slice(0, 14)) pushCard(c);
  } else {
    // 兼顾同分馆深度（方便做同馆同花）+ 5 大纪元覆盖（方便做千年顺子）
    const byDept = new Map();
    for (const c of pool) {
      if (!byDept.has(c.department)) byDept.set(c.department, []);
      byDept.get(c.department).push(c);
    }
    const topDepts = [...byDept.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 4);
    for (const [, list] of topDepts) {
      for (const c of shuffle(list).slice(0, 6)) pushCard(c);
    }
  }

  // 3. 剩余位从玩家剩余仓库补齐
  for (const c of shuffle(pool)) {
    if (chosen.length >= TARGET_SIZE) break;
    pushCard(c);
  }

  // 4. 若新手藏品不足 24 张，从全库精选跨分馆/跨时代免费体验卡补齐至 28 张（确保上手就能凑大牌型！）
  if (chosen.length < 28) {
    const all = getAllCards();
    const favDepts = ["Asian Art", "Egyptian Art", "European Paintings", "Arms and Armor"];
    for (const dept of favDepts) {
      const cand = all.filter((c) => c.department === dept && !used.has(c.iid));
      for (let k = 0; k < 5 && chosen.length < 28 && cand.length; k++) {
        pushCard(cand[Math.floor(rand() * cand.length)]);
      }
    }
    let guard = 0;
    while (chosen.length < 28 && guard < 200) {
      guard++;
      pushCard(all[Math.floor(rand() * all.length)]);
    }
  }

  return shuffle(chosen);
}

/**
 * 生成轮间策展商店货架（3 枚不重复未持有圣物 + 2 本牌型升级指南）
 */
export function generateBalatroShop(ownedJokers = [], handLevels = {}, rand = Math.random) {
  const ownedSet = new Set(ownedJokers);
  const availJokers = BALATRO_JOKERS.filter((j) => !ownedSet.has(j.id));
  const pickedJokers = [];
  const usedJ = new Set();
  for (let i = 0; i < 3 && availJokers.length > usedJ.size; i++) {
    for (let k = 0; k < 30; k++) {
      const cand = availJokers[Math.floor(rand() * availJokers.length)];
      if (!usedJ.has(cand.id)) {
        usedJ.add(cand.id);
        pickedJokers.push({ id: cand.id, cost: cand.cost, sold: false });
        break;
      }
    }
  }
  const upgradePool = BALATRO_HANDS.filter((h) => h.id !== "solo_exhibit");
  const pickedUpgrades = [];
  const usedU = new Set();
  for (let i = 0; i < 2; i++) {
    for (let k = 0; k < 30; k++) {
      const cand = upgradePool[Math.floor(rand() * upgradePool.length)];
      if (!usedU.has(cand.id)) {
        usedU.add(cand.id);
        const curLv = Math.max(1, Number(handLevels[cand.id]) || 1);
        pickedUpgrades.push({
          hand_id: cand.id,
          cost: 3 + Math.min(4, curLv - 1),
          sold: false,
        });
        break;
      }
    }
  }
  return {
    jokers: pickedJokers,
    upgrades: pickedUpgrades,
    reroll_cost: 4,
  };
}

/**
 * 确定性伪随机数生成器（FNV-1a + Mulberry32），用于「每日特展 Daily Seed」确保同日全服玩家发牌与商店序列完全一致。
 * @param {string} seedStr 种子字符串（如 "daily:2026-11-26"）
 */
export function createSeededRng(seedStr) {
  let h = 2166136261 >>> 0;
  const s = String(seedStr || "curio");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 构建每日特展（Daily Seed）固定 32 张公开巡展牌库：全服同日完全相同，零门槛公平竞技
 */
export function buildDailySeedDeck(dayStr) {
  const rand = createSeededRng(`daily-deck:${dayStr}`);
  const all = getAllCards();
  const chosen = [];
  const used = new Set();
  const pick = (pool, count) => {
    for (let k = 0; k < count && chosen.length < 32 && pool.length; k++) {
      for (let t = 0; t < 30; t++) {
        const c = pool[Math.floor(rand() * pool.length)];
        if (c && !used.has(c.iid)) {
          used.add(c.iid);
          chosen.push(c.iid);
          break;
        }
      }
    }
  };
  const wings = ["Egyptian Art", "Asian Art", "European Paintings", "Arms and Armor", "Greek and Roman Art"];
  for (const w of wings) {
    pick(all.filter((c) => c.department === w), 5);
  }
  pick(all.filter((c) => c.max_dim_cm <= 15), 4);
  pick(all.filter((c) => c.max_dim_cm >= 100), 3);
  return chosen;
}

export function buildBalatroProfile(entitlements, todayStr, weekStr) {
  const b = entitlements?.balatro || {};
  const dailyDust = b.day === todayStr ? Math.max(0, Number(b.daily_dust) || 0) : 0;
  return {
    today: todayStr,
    best_score: Math.max(0, Number(b.best_score) || 0),
    best_hand_score: Math.max(0, Number(b.best_hand_score) || 0),
    best_ante: Math.max(0, Number(b.best_ante) || 0),
    daily_best_score: b.daily_seed_day === todayStr ? Math.max(0, Number(b.daily_seed_best) || 0) : 0,
    daily_completed_today: b.daily_seed_day === todayStr && Boolean(b.daily_seed_cleared),
    total_clears: Math.max(0, Number(b.total_clears) || 0),
    total_runs: Math.max(0, Number(b.total_runs) || 0),
    daily_dust: dailyDust,
    daily_dust_cap: BALATRO_DAILY_DUST_CAP,
    weekly_clear_claimed: b.weekly_clear_week === weekStr,
    has_active_run: Boolean(b.active_run && b.active_run.status && b.active_run.status !== "ended"),
    active_ante: b.active_run ? Number(b.active_run.ante) || 1 : 0,
    active_is_daily: Boolean(b.active_run?.is_daily),
  };
}
