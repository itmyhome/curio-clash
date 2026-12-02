// 总案 v2 战斗规则 + 展台词条（纯函数，不依赖卡池文件，方便 Node 直接跑一致性测试 tests/parity.mjs）
// 数值来源：docs/sim_curio.py PRESETS["v2"] 和 docs/sim_exhibits.py MODS（改数值时两边一起改，然后跑 docs/parity_check.py）
// 卡牌面板（hp / atk / crit / size_cls / s_norm / a_norm）由 docs/export_stats_v2.py 预先写进卡池，这里只读。

export const V2 = {
  rounds: 15,
  palmMaxCm: 15,
  giantMinCm: 60,
  giantDr: 0.015, // 厚重压制：中型打巨物伤害 −1.5%
  midBonus: 0.024, // 稳准拍碎：中型打掌心伤害 +2.4%
  initP: 0.536, // 抢先一步：每回合 53.6% 概率由尺寸较小的一方先出手
  abRatio: 10, // 钻缝修脚：掌心件对巨物、尺寸差 ≥10 倍时触发
  abDodgeMin: 0.22,
  abDodgeMax: 0.4,
  abTruePct: 0.1,
  abScale: 0.278, // 闪避 / 真伤按总案原文的 27.8%
  abCritBonus: 0.15,
};

export const HAND_SIZE = 5; // 抽 5 张，ban 1，4 选 3
export const MODS_FROM_DUEL = 3; // 前 2 局新手局不挂词条

const TIER_IDX = { N: 0, R: 1, SR: 2, SSR: 3, UR: 4 };
const tierIdx = (c) => TIER_IDX[c.tier] ?? 0;
const logS = (c) => Math.log10(c.max_dim_cm);
const titleOf = (c) => `${c.title || ""} ${c.short_title || ""}`;
const isFragment = (c) => !!c.is_fragment || (c.title || "").toLowerCase().includes("fragment");
const isAnon = (c) => !c.artist;

const WEAPON_RE = new RegExp(
  "\\b(swords?|daggers?|dirks?|helmets?|helm|spears?|spearheads?|lances?|axes?|ax|arrowheads?|arrows?|shields?|" +
    "armou?r|cuirass|gauntlets?|knives|knife|maces?|blades?|halberds?|pistols?|guns?|rifles?|muskets?|crossbows?|" +
    "quivers?|tsuba|katana|wakizashi|scabbards?|sabers?|sabres?|rapiers?|scimitars?|poleaxe|glaive|" +
    "warriors?|soldiers?|knights?|battles?|samurai|archers?|horsem[ae]n|cavalry|guards?|hunters?|hunt|hunting)\\b",
  "i"
);
const COSTUME_RE = new RegExp(
  "\\b(dress|gown|robe|coat|jacket|cloak|shawl|hat|bonnet|cap|shoes?|slippers?|boots?|gloves?|fan|purse|bag|vest|" +
    "waistcoat|kimono|sash|belt|stockings?|corset|bodice|skirt|apron|veil|handkerchief|collar|cuffs?|textile|tapestry|" +
    "embroider\\w*|lace|velvet|silk|brocade|sampler|costume|garment|tunic|turban)\\b",
  "i"
);

// usesRarity：触发条件用到稀有度（对手手牌的稀有度看不到，所以不在对手牌上高亮）
export const MODS = [
  { id: "S1", cat: "size", name: "掌心暗器展", en: "Pocket Arsenal", trig: "Size under 5 cm", kind: "self", eff: "atk_pt", sign: 1, val: 2,
    cond: (c) => c.max_dim_cm < 5 },
  { id: "S2", cat: "size", name: "巨物搬运日", en: "Heavy Lifting Day", trig: "Size 100 cm or more", kind: "self", eff: "hp", sign: 1, val: 0.07,
    cond: (c) => c.max_dim_cm >= 100 },
  { id: "S3", cat: "size", name: "比例尺之夜", en: "Scale Night", trig: "The larger of the two", kind: "pair", eff: "first", sign: 1, val: 0.45,
    cond: (a, b) => logS(a) > logS(b) },
  { id: "S4", cat: "size", name: "以小博大", en: "David's Bounty", trig: "3× or more smaller than the opponent", kind: "pair", eff: "crit", sign: 1, val: 0.12,
    cond: (a, b) => logS(b) - logS(a) >= Math.log10(3) },
  { id: "S5", cat: "size", name: "刚刚好展柜", en: "Goldilocks Shelf", trig: "Size 20–40 cm", kind: "self", eff: "dodge", sign: 1, val: 0.08,
    cond: (c) => c.max_dim_cm >= 20 && c.max_dim_cm < 40 },
  { id: "A1", cat: "age", name: "公元前老祖", en: "BCE Elders", trig: "Made BCE", kind: "self", eff: "hp", sign: 1, val: 0.07,
    cond: (c) => c.year < 0 },
  { id: "A2", cat: "age", name: "维多利亚末班车", en: "Last Train to 1900", trig: "Made 1850–1900", kind: "self", eff: "atk_pt", sign: 1, val: 2,
    cond: (c) => c.year >= 1850 },
  { id: "A3", cat: "age", name: "千年代沟", en: "Millennium Gap", trig: "1,000+ years younger than the opponent", kind: "pair", eff: "atk_pt", sign: 1, val: 2,
    cond: (a, b) => a.year - b.year >= 1000 },
  { id: "A4", cat: "age", name: "约莫年份", en: "Circa Something", trig: "Year is a round century", kind: "self", eff: "crit", sign: 1, val: 0.15,
    cond: (c) => c.year % 100 === 0 },
  { id: "G1", cat: "underdog", name: "草根逆袭", en: "Underdog Hour", trig: "Lower rarity than the opponent", kind: "pair", eff: "atk_pt", sign: 1, val: 2,
    usesRarity: true, cond: (a, b) => tierIdx(a) < tierIdx(b) },
  { id: "G2", cat: "underdog", name: "名作恐高", en: "Stage Fright", trig: "SSR / UR / Iconic (penalty)", kind: "self", eff: "atk_pt", sign: -1, val: 1,
    usesRarity: true, cond: (c) => tierIdx(c) >= 3 || !!c.iconic },
  { id: "G3", cat: "underdog", name: "残片的尊严", en: "Fragment Pride", trig: "A fragment", kind: "self", eff: "hp", sign: 1, val: 0.07,
    cond: (c) => isFragment(c) },
  { id: "G4", cat: "underdog", name: "无名工匠", en: "Unknown Maker", trig: "No named artist", kind: "self", eff: "dodge", sign: 1, val: 0.09,
    cond: (c) => isAnon(c) && !(c.fame > 0) },
  { id: "D1", cat: "dept", name: "武器库开放日", en: "Armory Open Day", trig: "Arms and Armor, or a weapon / warrior in the title", kind: "self", eff: "atk_pt", sign: 1, val: 2,
    cond: (c) => c.department === "Arms and Armor" || WEAPON_RE.test(titleOf(c)) },
  { id: "D2", cat: "dept", name: "乐器馆夜演", en: "Night Concert", trig: "Musical Instruments", kind: "self", eff: "crit", sign: 1, val: 0.13,
    cond: (c) => c.department === "Musical Instruments" },
  { id: "D3", cat: "dept", name: "古着走秀", en: "Costume Runway", trig: "Costume Institute, textiles, or clothing in the title", kind: "self", eff: "dodge", sign: 1, val: 0.08,
    cond: (c) => c.department === "Costume Institute" || String(c.classification || "").startsWith("Textiles") || COSTUME_RE.test(titleOf(c)) },
  { id: "D4", cat: "dept", name: "暗房显影", en: "Darkroom", trig: "Photographs", kind: "self", eff: "first", sign: 1, val: 0.65,
    cond: (c) => c.department === "Photographs" },
  { id: "D5", cat: "dept", name: "丝路驿站", en: "Silk Road Inn", trig: "Asian Art / Islamic Art", kind: "self", eff: "hp", sign: 1, val: 0.06,
    cond: (c) => c.department === "Asian Art" || c.department === "Islamic Art" },
];
export const MOD_MAP = new Map(MODS.map((m) => [m.id, m]));
const CONTRAST_SHARE = 0.8;

// 中文版触发条件（英文在 MODS 的 trig 里；中文词条名在 name 里）
const TRIG_ZH = {
  S1: "尺寸 < 5 cm", S2: "尺寸 ≥ 100 cm", S3: "双方中尺寸较大的一方", S4: "尺寸比对手小 3 倍以上", S5: "尺寸 20–40 cm",
  A1: "公元前", A2: "1850–1900 年", A3: "比对手年轻 1000 年以上", A4: "年份是整百",
  G1: "稀有度比对手低的一方", G2: "SSR / UR / 镇馆名作（减益）", G3: "残片", G4: "没有署名作者",
  D1: "武器盔甲部，或名称里有兵器 / 武人", D2: "乐器部", D3: "服装学院、织物类，或名称里有衣帽鞋包", D4: "摄影部", D5: "亚洲艺术部 / 伊斯兰艺术部",
};

export function effectTextZh(m) {
  const s = m.sign > 0 ? "+" : "−";
  if (m.eff === "atk_pt") return `攻击 ${s}${m.val}`;
  if (m.eff === "hp") return `生命 ${s}${Math.round(m.val * 100)}%`;
  if (m.eff === "crit") return `暴击率 ${s}${Math.round(m.val * 100)}%`;
  if (m.eff === "dodge") return `闪避 ${s}${Math.round(m.val * 100)}%`;
  return `每回合 ${Math.round(m.val * 100)}% 概率抢先手`;
}

export function effectText(m) {
  const s = m.sign > 0 ? "+" : "−";
  if (m.eff === "atk_pt") return `ATK ${s}${m.val}`;
  if (m.eff === "hp") return `HP ${s}${Math.round(m.val * 100)}%`;
  if (m.eff === "crit") return `Crit ${s}${Math.round(m.val * 100)}%`;
  if (m.eff === "dodge") return `Dodge ${s}${Math.round(m.val * 100)}%`;
  return `${Math.round(m.val * 100)}% chance to strike first each round`;
}

export function publicMod(m) {
  return {
    id: m.id, kind: m.kind, penalty: m.sign < 0,
    name: m.en, trigger: m.trig, effect: effectText(m),
    name_zh: m.name, trigger_zh: TRIG_ZH[m.id], effect_zh: effectTextZh(m),
  };
}

// 抽 3 个不同词条：反差类合计 80%，部门彩蛋合计 20%
export function drawMods(rand = Math.random) {
  const nD = MODS.filter((m) => m.cat === "dept").length;
  const nC = MODS.length - nD;
  let pool = MODS.map((m) => ({ m, w: m.cat === "dept" ? (1 - CONTRAST_SHARE) / nD : CONTRAST_SHARE / nC }));
  const out = [];
  for (let k = 0; k < 3; k++) {
    const tot = pool.reduce((s, x) => s + x.w, 0);
    let r = rand() * tot;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].w;
      if (r <= 0) { idx = i; break; }
    }
    out.push(pool[idx].m.id);
    pool = pool.filter((_, i) => i !== idx);
  }
  return out;
}

// 词条对 A / B 是否生效
export function modHits(m, a, b) {
  if (!m) return [false, false];
  if (m.kind === "self") return [!!m.cond(a), !!m.cond(b)];
  return [!!m.cond(a, b), !!m.cond(b, a)];
}

function toMod(m, hit) {
  if (!m || !hit) return {};
  const v = m.sign * m.val;
  if (m.eff === "atk_pt") return { atkAdd: v };
  if (m.eff === "hp") return { hpMult: 1 + v };
  if (m.eff === "crit") return { crit: v };
  if (m.eff === "dodge") return { dodge: v };
  return { first: v };
}

// 自身型词条：手牌高亮。onOpponent=true 时跳过用到稀有度的词条（对手稀有度看不到）
export function selfHighlight(m, card, onOpponent = false) {
  if (!m || m.kind !== "self") return null;
  if (onOpponent && m.usesRarity) return null;
  return m.cond(card) ? (m.sign > 0 ? "buff" : "penalty") : null;
}

// ---------------------------------------------------------------- 1v1 战斗（对应 sim_curio.fight）
export function fightV2(cardA, cardB, mod = null, rand = Math.random) {
  const P = V2;
  const [hitA, hitB] = modHits(mod, cardA, cardB);
  const mA = toMod(mod, hitA);
  const mB = toMod(mod, hitB);
  const maxA = Math.round(cardA.hp * (mA.hpMult ?? 1));
  const maxB = Math.round(cardB.hp * (mB.hpMult ?? 1));
  const atkA = cardA.atk + (mA.atkAdd ?? 0);
  const atkB = cardB.atk + (mB.atkAdd ?? 0);
  const critA = cardA.crit / 100 + (mA.crit ?? 0);
  const critB = cardB.crit / 100 + (mB.crit ?? 0);
  const dodA = mA.dodge ?? 0;
  const dodB = mB.dodge ?? 0;
  const firstA = mA.first ?? 0;
  const firstB = mB.first ?? 0;
  const cA = cardA.size_cls;
  const cB = cardB.size_cls;
  const ratio = logS(cardA) - logS(cardB); // log10(A/B)
  const lr = Math.log10(P.abRatio);
  const abA = cA === 0 && cB === 2 && -ratio >= lr; // A 是掌心件，触发钻缝
  const abB = cB === 0 && cA === 2 && ratio >= lr;
  const abDodge = P.abScale * (P.abDodgeMin + (P.abDodgeMax - P.abDodgeMin) * Math.min(1, Math.max(0, Math.abs(ratio) - 1)));
  const truePct = P.abScale * P.abTruePct;
  const multA = (cA === 1 && cB === 0 ? 1 + P.midBonus : 1) * (cA === 1 && cB === 2 ? 1 - P.giantDr : 1);
  const multB = (cB === 1 && cA === 0 ? 1 + P.midBonus : 1) * (cB === 1 && cA === 2 ? 1 - P.giantDr : 1);
  const smallA = ratio < 0 || (ratio === 0 && rand() < 0.5); // A 尺寸更小 → 抢先

  const hit = (atk, critP, attAb, dfnAb, dfnMax, mult, dfnDodge) => {
    const crit = rand() < critP + (attAb ? P.abCritBonus : 0);
    let dmg = atk * (crit ? 1.5 : 1) * mult;
    const trueDmg = attAb && crit ? truePct * dfnMax : 0;
    dmg += trueDmg;
    const abDodged = dfnAb && rand() < abDodge;
    const modDodged = dfnDodge > 0 && rand() < dfnDodge;
    const dodged = abDodged || modDodged;
    return { dmg: dodged ? 0 : dmg, crit, trueDmg: dodged ? 0 : trueDmg, dodged, abDodged, modDodged };
  };

  let hpA = maxA;
  let hpB = maxB;
  let roundsPlayed = 0;
  let abDodges = 0;
  let firstStrikeKOs = 0;
  const log = [];
  for (let r = 1; r <= P.rounds; r++) {
    if (hpA <= 0 || hpB <= 0) break;
    roundsPlayed = r;
    const hA = hit(atkA, critA, abA, abB, maxB, multA, dodB);
    const hB = hit(atkB, critB, abB, abA, maxA, multB, dodA);
    let dA = hA.dmg;
    let dB = hB.dmg;
    let init = rand() < P.initP;
    let orderA = smallA;
    if (firstA > 0 || firstB > 0) { // 词条先手：本回合按概率抢到先手；只有一方抢到时以它为准
      const fA = rand() < firstA;
      const fB = rand() < firstB;
      if (fA !== fB) orderA = fA;
      init = init || fA || fB;
    }
    let firstStrike = null;
    if (init) {
      firstStrike = orderA ? "A" : "B";
      if (orderA && hpB - dA <= 0) { dB = 0; firstStrikeKOs++; }
      else if (!orderA && hpA - dB <= 0) { dA = 0; firstStrikeKOs++; }
    }
    if (hA.abDodged || hB.abDodged) abDodges++;
    hpB -= dA;
    hpA -= dB;
    log.push({
      r,
      dmgA: +dA.toFixed(1), critA: hA.crit, dodgeB: hA.dodged && dA === 0,
      dmgB: +dB.toFixed(1), critB: hB.crit, dodgeA: hB.dodged && dB === 0,
      first: firstStrike,
      hpA: +hpA.toFixed(1), hpB: +hpB.toFixed(1),
    });
  }

  const aDead = hpA <= 0;
  const bDead = hpB <= 0;
  let aWins;
  let endType = "ko"; // ko | mutual_ko | coin_flip | timeout
  if (bDead && !aDead) aWins = true;
  else if (aDead && !bDead) aWins = false;
  else if (aDead && bDead) {
    if (hpA !== hpB) { aWins = hpA > hpB; endType = "mutual_ko"; }
    else { aWins = rand() < 0.5; endType = "coin_flip"; }
  } else {
    endType = "timeout";
    const ra = hpA / maxA;
    const rb = hpB / maxB;
    aWins = ra !== rb ? ra > rb : rand() < 0.5;
  }
  const gap10 = Math.abs(ratio) >= 1;
  return {
    aWins,
    endType,
    isMutualKO: aDead && bDead,
    hpA: +hpA.toFixed(1),
    hpB: +hpB.toFixed(1),
    maxA,
    maxB,
    roundsPlayed,
    ankleBreaker: abA ? "A" : abB ? "B" : null,
    crushTriggered: gap10 && !abA && !abB,
    dodgeTriggered: abDodges > 0,
    firstStrikeKOs,
    gap10,
    modHitA: hitA,
    modHitB: hitB,
    log,
  };
}

// ---------------------------------------------------------------- Bot：按词条给卡打分（对应 sim_exhibits._place_score）
export function placeScore(m, card) {
  if (!m) return 0;
  if (m.kind === "self") return m.sign * (m.cond(card) ? 1 : 0);
  if (m.id === "S4") return 1 - card.s_norm - 0.5;
  if (m.id === "S3") return card.s_norm - 0.5;
  if (m.id === "A3") return 1 - card.a_norm - 0.5;
  if (m.id === "G1") return 1 - tierIdx(card) / 4 - 0.5;
  return 0;
}

function permutations3(n) {
  const out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    if (i !== j && j !== k && i !== k) out.push([i, j, k]);
  }
  return out;
}

// 从 cards 里按词条选 3 张排到 3 个 Bout；没有词条时随机。返回 3 张卡（顺序 = Bout 1/2/3）
export function arrangeByMods(cards, modIds, rand = Math.random) {
  const mods = (modIds || []).map((id) => MOD_MAP.get(id));
  const perms = permutations3(cards.length);
  if (!mods.length || mods.some((m) => !m)) {
    return perms[Math.floor(rand() * perms.length)].map((i) => cards[i]);
  }
  let best = null;
  let bestScore = -Infinity;
  for (const p of perms) {
    const s = p.reduce((acc, ci, bout) => acc + placeScore(mods[bout], cards[ci]), 0) + rand() * 1e-6;
    if (s > bestScore) { bestScore = s; best = p; }
  }
  return best.map((i) => cards[i]);
}

// 词条公布后 ban 掉对手最能吃到词条的那张（对手会随手排，所以按 3 个 Bout 的平均得分）。
// 对手手牌的稀有度看不到，所以用到稀有度的词条不计分（Bot 不偷看）
export function banByMods(oppCards, modIds, rand = Math.random) {
  const mods = modIds.map((id) => MOD_MAP.get(id)).map((m) => (m && m.usesRarity ? null : m));
  let best = 0;
  let bestScore = -Infinity;
  oppCards.forEach((c, i) => {
    const s = mods.reduce((acc, m) => acc + Math.max(0, placeScore(m, c)), 0) / mods.length + rand() * 1e-6;
    if (s > bestScore) { bestScore = s; best = i; }
  });
  return best;
}
