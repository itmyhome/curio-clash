// V1.5 单卡深度养成与收藏系统配置：
// 1. 🌟 1★ -> 3★ 镇馆精修升星 + 8 大文物灵魂词条（Artifact Perks，3★ 满级封顶，守住零氪公平）
// 2. 📦 5 大 Oopbuy 跨境打包配件槽（Packing Gear，横向战术克制）
// 3. 🏛️ 1.0 ~ 10.0 权威鉴评封壳（含黑标 10.0 传世神品 & 战损 1.0 出土孤品）+ 5 款 3D 全息闪卡镀层
// 4. 🏮 乾隆式流转鉴藏朱红印章链（Provenance Collector Seals，换卡/赠礼自动叠印流传有序）

export const STAR_UPGRADE_COSTS = {
  2: 60,  // 默认 1★ -> 2★
  3: 120, // 默认 2★ -> 3★
};

/**
 * V1.5.1 按稀有度差异化升星定价：
 * - N / R 草根卡极便宜，鼓励低成本培养草根奇兵打主题杯；
 * - SSR / UR 镇馆名作更有含金量，延长核心养成追求周期。
 */
export const STAR_COSTS_BY_TIER = {
  N: { 2: 35, 3: 70 },
  R: { 2: 45, 3: 90 },
  SR: { 2: 75, 3: 150 },
  SSR: { 2: 120, 3: 240 },
  UR: { 2: 180, 3: 360 },
};

export function getStarUpgradeCost(tier, targetStar) {
  const row = STAR_COSTS_BY_TIER[String(tier || "N").toUpperCase()];
  if (row && Number.isFinite(row[targetStar])) return row[targetStar];
  return STAR_UPGRADE_COSTS[targetStar] || 120;
}

export const REROLL_PERK_COST = 35;
export const EQUIP_GEAR_COST = 50;
export const SLAB_GRADE_COST = 150;
export const SLAB_REGRADE_COST = 80;
export const SLAB_FOIL_SWITCH_COST = 25;
export const SEAL_RECARVE_COST = 20; // 首次盖印免费（0 金粉），重刻改字 20 金粉

export const WORKSHOP_PERKS = [
  {
    id: "ancient_aura",
    icon: "⏳",
    name: "Ancient Aura",
    name_zh: "古董威压",
    desc: "If older than opponent: +10% DMG (3★: +15%)",
    desc_zh: "年代比对手更古老时，造成伤害 +10%（3★大师：+15%）",
  },
  {
    id: "shatter_thorns",
    icon: "💥",
    name: "Porcelain Thorns",
    name_zh: "易碎反伤",
    desc: "Reflect 15% of incoming hit damage back (3★: 22%)",
    desc_zh: "每回合受击时向对手反弹 15% 碎裂伤害（3★大师：22%）",
  },
  {
    id: "bronze_echo",
    icon: "🛡️",
    name: "Bronze Echo",
    name_zh: "青铜回响",
    desc: "+10% Max HP reinforcement (3★: +16% Max HP)",
    desc_zh: "器身青铜加固，最大生命额外 +10%（3★大师：+16%）",
  },
  {
    id: "silk_step",
    icon: "🍃",
    name: "Silk Footwork",
    name_zh: "丝路微步",
    desc: "+7% Dodge chance every round (3★: +11% Dodge)",
    desc_zh: "每回合闪避率额外 +7%（3★大师：+11%）",
  },
  {
    id: "imperial_edge",
    icon: "⚔️",
    name: "Imperial Edge",
    name_zh: "镇馆锋芒",
    desc: "+9% Crit chance (3★: +14% Crit chance)",
    desc_zh: "暴击率额外 +9%（3★大师：+14%）",
  },
  {
    id: "underdog_spark",
    icon: "🐀",
    name: "Giant Slayer",
    name_zh: "蚁噬巨象",
    desc: "Against larger opponents: +2 ATK (3★: +3 ATK)",
    desc_zh: "迎战尺寸大于自身的对手时，攻击力 +2（3★大师：+3）",
  },
  {
    id: "patina_ward",
    icon: "🧱",
    name: "Patina Ward",
    name_zh: "千年包浆",
    desc: "-8% incoming damage taken (3★: -12%)",
    desc_zh: "千年包浆护体，受到的所有伤害减免 8%（3★大师：减免 12%）",
  },
  {
    id: "first_glint",
    icon: "⚡",
    name: "First Glint",
    name_zh: "出土寒光",
    desc: "+25% First-Strike chance each round (3★: +38%)",
    desc_zh: "每回合抢先手出击概率额外 +25%（3★大师：+38%）",
  },
];

export const PERK_MAP = new Map(WORKSHOP_PERKS.map((p) => [p.id, p]));

export const WORKSHOP_GEARS = [
  {
    id: "bubble_wrap",
    icon: "🫧",
    name: "Double Bubble Wrap",
    name_zh: "双层气泡膜",
    desc: "Round 1 incoming damage reduced by 45% (Anti-Assassin)",
    desc_zh: "首回合受到的伤害减免 45%（专防 1.5cm 刺客开局秒杀）",
  },
  {
    id: "express_tag",
    icon: "⚡",
    name: "Express Priority Tag",
    name_zh: "特快优先贴纸",
    desc: "Round 1 guaranteed First-Strike + +1 ATK",
    desc_zh: "第 1 回合 100% 必定抢先手出击，且攻击力 +1",
  },
  {
    id: "jewel_loupe",
    icon: "🔍",
    name: "30x Appraiser Loupe",
    name_zh: "30倍鉴宝放大镜",
    desc: "+14% Crit chance, but take +8% incoming damage",
    desc_zh: "暴击率 +14%，但自身受到伤害 +8%（暴力输出流）",
  },
  {
    id: "wood_crate",
    icon: "🪵",
    name: "Export Wood Crate",
    name_zh: "免熏蒸加固木架",
    desc: "+18% Max HP, but Dodge is disabled (0%)",
    desc_zh: "最大生命上限 +18%，但无法闪避（重装铁桶流）",
  },
  {
    id: "silica_gel",
    icon: "🧪",
    name: "Desiccant Pack",
    name_zh: "工业防潮干燥剂",
    desc: "Immune to enemy Round 1 Crit + -6% damage taken",
    desc_zh: "免疫敌方首回合暴击，且全程受到的伤害减免 6%",
  },
];

export const GEAR_MAP = new Map(WORKSHOP_GEARS.map((g) => [g.id, g]));

export const WORKSHOP_FOILS = {
  kintsugi: {
    id: "kintsugi",
    name: "Kintsugi Gold",
    name_zh: "✨ 金缮流光",
    desc: "Traditional gold-lacquer fracture lines & warm aureate glow",
    desc_zh: "金缮大漆裂纹 + 暖金呼吸流光",
  },
  holo: {
    id: "holo",
    name: "Rainbow Prism Holo",
    name_zh: "🌈 宝可梦全息彩虹",
    desc: "3D holographic spectrum refraction on tilt & hover",
    desc_zh: "3D 倾角七彩霓虹光栅折射（鼠标/陀螺仪流光）",
  },
  xray: {
    id: "xray",
    name: "Museum UV X-Ray",
    name_zh: "🔬 修复室紫外X光",
    desc: "Conservation lab UV cyan fluorescence & scanlines",
    desc_zh: "博物馆修复室青蓝紫外透视扫描光泽",
  },
  obsidian: {
    id: "obsidian",
    name: "Obsidian Void",
    name_zh: "🔮 黑曜石暗金",
    desc: "Deep void purple-gold aura (paired with Black Label 10)",
    desc_zh: "深邃暗夜紫金光晕（黑标 10.0 绝配）",
  },
  laser: {
    id: "laser",
    name: "Security Laser",
    name_zh: "🚨 防盗红外激光",
    desc: "Vault security infrared laser grid overlay",
    desc_zh: "金库最高警戒红外防盗激光斜纹",
  },
};

export const SEAL_STYLES = {
  square_zhu: { id: "square_zhu", name: "Vermilion Relief", name_zh: "朱文方印（白底红字）" },
  square_bai: { id: "square_bai", name: "Crimson Intaglio", name_zh: "白文方印（红底白字）" },
  oval_gourd: { id: "oval_gourd", name: "Imperial Gourd", name_zh: "乾隆御览圆长印" },
};

/**
 * 随机抽取 1 条文物灵魂词条（支持排除当前已有词条，保证重铸必出新词条）
 */
export function rollRandomPerk(excludePerkId = "", rand = Math.random) {
  const pool = WORKSHOP_PERKS.filter((p) => p.id !== excludePerkId);
  const list = pool.length ? pool : WORKSHOP_PERKS;
  return list[Math.floor(rand() * list.length)].id;
}

/**
 * 权威鉴评封壳打分引擎（PSA / BGS 风格 4 维子分 + 双极稀缺黑标 10.0 / 战损 1.0）
 * - 第 4 次重评触发硬保底：100% 必出 PRISTINE BLACK LABEL 10.0！
 */
export function rollSlabGrade(attempts = 1, rand = Math.random) {
  const forceBlackLabel = attempts >= 4;
  const r = rand();

  if (forceBlackLabel || r < 0.16) {
    return {
      grade: "10.0",
      grade_tier: "black_label",
      grade_title: "BLACK LABEL 10.0",
      grade_title_zh: "🏆 黑标 10.0 · 传世神品",
      subgrades: { centering: "10.0", corners: "10.0", edges: "10.0", surface: "10.0" },
    };
  }
  if (r < 0.28) {
    // 12% 概率爆出极具社交晒图梗价值的「战损 1.0 出土孤品」
    return {
      grade: "1.0",
      grade_tier: "scarred",
      grade_title: "BATTLE-SCARRED 1.0",
      grade_title_zh: "💀 战损 1.0 · 出土孤品",
      subgrades: { centering: "1.5", corners: "1.0", edges: "1.0", surface: "9.5" },
    };
  }
  if (r < 0.66) {
    return {
      grade: "9.5",
      grade_tier: "gem_mint",
      grade_title: "GEM MINT 9.5",
      grade_title_zh: "🥇 金标 9.5 · 馆藏臻品",
      subgrades: { centering: "9.5", corners: "9.5", edges: "10.0", surface: "9.5" },
    };
  }
  return {
    grade: "9.0",
    grade_tier: "mint",
    grade_title: "MINT 9.0",
    grade_title_zh: "🥈 银标 9.0 · 优良展品",
    subgrades: { centering: "9.0", corners: "9.0", edges: "9.5", surface: "9.0" },
  };
}

/**
 * 清洗并规范化玩家印章文字（2~6 个汉字或大写字母/数字，移除特殊符号）
 */
export function normalizeSealText(input, fallbackTag = "#0000") {
  const raw = String(input || "")
    .trim()
    .replace(/[<>"'`&\\]/g, "")
    .replace(/\s+/g, "");
  if (!raw) {
    const cleanTag = String(fallbackTag || "").replace(/[^0-9A-Z]/gi, "").slice(0, 4) || "珍藏";
    return `${cleanTag}珍藏`;
  }
  return Array.from(raw).slice(0, 6).join("").toUpperCase();
}

/**
 * 将一枚藏家朱红印章追加/更新至卡牌的 provenance.seals 流转印章链中（最多保留 6 枚历史印章）
 */
export function appendProvenanceSeal(provEntry, sealObj) {
  const base = provEntry && typeof provEntry === "object" ? { ...provEntry } : {};
  const list = Array.isArray(base.seals) ? [...base.seals] : [];
  // 若同一位玩家（owner_tag）已盖过章，则更新其印文与样式；不同玩家则追加形成「乾隆式递藏多印」
  const idx = list.findIndex((s) => s && s.owner_tag === sealObj.owner_tag);
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...sealObj };
  } else {
    list.push(sealObj);
  }
  base.seals = list.slice(-6);
  return base;
}
