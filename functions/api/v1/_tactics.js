// 《CURIO CLASH》深度博弈 2.0 战斗核心：5 大 3 卡出战羁绊 + 4 枚馆长暗招 + 增强版 fightV3 + 两段式人味 Bot
import { MOD_MAP, V2, modHits, placeScore } from "../_battle.js";
import { getSameSizeAttackBonus } from "../../../public/js/card_combat.js";

// ---------------------------------------------------------------- ① 5 大「3 卡出战羁绊」
export const SYNERGIES = [
  {
    id: "trifecta",
    icon: "⚖️",
    name: "Scale Trifecta",
    name_zh: "三体平衡",
    desc: "1 Palm + 1 Mid + 1 Giant → +10% Max HP to Bout 2 & 3",
    desc_zh: "出战 3 张含掌心+中型+巨物各 1 张 → 第 2、3 场生命 +10%",
  },
  {
    id: "dept_duo",
    icon: "🏛️",
    name: "Wing Synergy",
    name_zh: "同馆联动",
    desc: "2+ from same Department → +10% Crit & +6% HP for matching cards",
    desc_zh: "至少 2 张同属一个博物馆部门 → 同馆卡暴击 +10%、生命 +6%",
  },
  {
    id: "era_echo",
    icon: "⏳",
    name: "Era Echo",
    name_zh: "时代共振",
    desc: "2+ BCE or 2+ 1800s artifacts → +2 ATK for matching era cards",
    desc_zh: "至少 2 张同为公元前或同为 19 世纪 → 同代卡攻击 +2",
  },
  {
    id: "pocket_squad",
    icon: "🪶",
    name: "Pocket Squad",
    name_zh: "暗杀小队",
    desc: "All 3 under 30 cm → 75% First-Strike chance in Bout 2 & 3",
    desc_zh: "3 张全小于 30 cm → 第 2、3 场每回合 75% 概率抢先手",
  },
  {
    id: "colossus_wall",
    icon: "🗿",
    name: "Colossus Wall",
    name_zh: "泰坦重压",
    desc: "2+ giants ≥100 cm → −6% incoming damage in Bout 2 & 3",
    desc_zh: "至少 2 张 ≥100 cm 巨物 → 第 2、3 场受到伤害 −6%",
  },
];

export const SYNERGY_MAP = new Map(SYNERGIES.map((s) => [s.id, s]));

/**
 * 评估 3 张出战卡激活的羁绊列表（最多取前 2 条最强羁绊，保持规则清爽）
 */
export function evaluateSynergies(threeCards) {
  if (!Array.isArray(threeCards) || threeCards.length !== 3) return [];
  const active = [];

  // 1. 三体平衡
  const clsSet = new Set(threeCards.map((c) => c.size_cls));
  if (clsSet.has(0) && clsSet.has(1) && clsSet.has(2)) {
    active.push({ ...SYNERGY_MAP.get("trifecta"), matchDept: null, matchEra: null });
  }

  // 2. 同馆联动
  const deptCnt = {};
  for (const c of threeCards) deptCnt[c.department] = (deptCnt[c.department] || 0) + 1;
  const topDept = Object.entries(deptCnt).find(([, n]) => n >= 2);
  if (topDept) {
    active.push({ ...SYNERGY_MAP.get("dept_duo"), matchDept: topDept[0], matchEra: null });
  }

  // 3. 时代共振（公元前 或 1800s）
  const bceCnt = threeCards.filter((c) => c.year < 0).length;
  const c19Cnt = threeCards.filter((c) => c.year >= 1800 && c.year <= 1900).length;
  if (bceCnt >= 2) {
    active.push({ ...SYNERGY_MAP.get("era_echo"), matchDept: null, matchEra: "bce" });
  } else if (c19Cnt >= 2) {
    active.push({ ...SYNERGY_MAP.get("era_echo"), matchDept: null, matchEra: "1800s" });
  }

  // 4. 暗杀小队
  if (threeCards.every((c) => c.max_dim_cm < 30)) {
    active.push({ ...SYNERGY_MAP.get("pocket_squad"), matchDept: null, matchEra: null });
  }

  // 5. 泰坦重压
  if (threeCards.filter((c) => c.max_dim_cm >= 100).length >= 2) {
    active.push({ ...SYNERGY_MAP.get("colossus_wall"), matchDept: null, matchEra: null });
  }

  return active.slice(0, 2);
}

function synergyBonusForCard(card, synergies) {
  let hpMult = 1;
  let atkAdd = 0;
  let critAdd = 0;
  let dmgTakenMult = 1;
  let forceFirst = 0;
  for (const s of synergies || []) {
    if (s.id === "trifecta") hpMult *= 1.10;
    else if (s.id === "dept_duo" && card.department === s.matchDept) {
      critAdd += 0.10;
      hpMult *= 1.06;
    } else if (s.id === "era_echo") {
      if ((s.matchEra === "bce" && card.year < 0) || (s.matchEra === "1800s" && card.year >= 1800 && card.year <= 1900)) {
        atkAdd += 2;
      }
    } else if (s.id === "pocket_squad") {
      forceFirst = Math.max(forceFirst, 0.75);
    } else if (s.id === "colossus_wall") {
      dmgTakenMult *= 0.94;
    }
  }
  return { hpMult, atkAdd, critAdd, dmgTakenMult, forceFirst };
}

// ---------------------------------------------------------------- ② 4 枚「馆长暗招（Curator Tactics）」
export const TACTICS = [
  {
    id: "glass",
    icon: "🛡️",
    name: "Reinforce Glass",
    name_zh: "加厚玻璃",
    desc: "+18% Max HP for your card in this Bout",
    desc_zh: "本场己方生命上限 +18%，稳抗高攻古物",
  },
  {
    id: "flash",
    icon: "📸",
    name: "Flash Photo",
    name_zh: "闪光偷袭",
    desc: "Round 1 guaranteed First-Strike + guaranteed Crit",
    desc_zh: "第 1 回合 100% 必先手且首击必定暴击",
  },
  {
    id: "bluff",
    icon: "🪞",
    name: "Pedestal Bluff",
    name_zh: "展台调包",
    desc: "Nullify this Bout's Exhibit Modifier for BOTH sides",
    desc_zh: "使本场的展台词条对双方彻底失效（专破大爹）",
  },
  {
    id: "double",
    icon: "🔥",
    name: "Double Stakes",
    name_zh: "孤注一掷",
    desc: "This Bout is worth +1 bonus point (2 pts!), but you take +8% dmg",
    desc_zh: "本场胜负额外 +1 分（2 分决胜翻盘！），己方受伤害 +8%",
  },
];

export const TACTIC_MAP = new Map(TACTICS.map((t) => [t.id, t]));

function toModEffects(m, hit) {
  if (!m || !hit) return {};
  const v = m.sign * m.val;
  if (m.eff === "atk_pt") return { atkAdd: v };
  if (m.eff === "hp") return { hpMult: 1 + v };
  if (m.eff === "crit") return { crit: v };
  if (m.eff === "dodge") return { dodge: v };
  return { first: v };
}

/**
 * 计算 V1.5 单卡精修（1★~3★ + 灵魂词条 + Oopbuy 打包配件）在当前对局中的加成
 */
export function computeCardEnhancement(card, oppCard, slab) {
  const s = slab && typeof slab === "object" ? slab : null;
  const star = s ? Math.max(1, Math.min(3, Number(s.star) || 1)) : 1;
  const perk = s && star >= 2 ? String(s.perk || "") : "";
  const gear = s ? String(s.gear || "") : "";

  let hpMult = 1;
  let atkAdd = 0;
  let critAdd = 0;
  let dodgeAdd = 0;
  let firstAdd = 0;
  let dmgOutMult = 1;
  let dmgTakenMult = 1;
  let thornsPct = 0;
  let r1TakenMult = 1;
  let r1ForceFirst = false;
  let r1BlockCrit = false;
  let noDodge = false;

  if (star === 2) {
    hpMult += 0.06;
    atkAdd += 1;
  } else if (star === 3) {
    hpMult += 0.12;
    atkAdd += 2;
    critAdd += 0.04;
  }

  const isMaster = star >= 3;
  if (perk === "ancient_aura" && card && oppCard && Number(card.year) < Number(oppCard.year)) {
    dmgOutMult *= isMaster ? 1.15 : 1.10;
  } else if (perk === "shatter_thorns") {
    thornsPct = isMaster ? 0.22 : 0.15;
  } else if (perk === "bronze_echo") {
    hpMult += isMaster ? 0.16 : 0.10;
  } else if (perk === "silk_step") {
    dodgeAdd += isMaster ? 0.11 : 0.07;
  } else if (perk === "imperial_edge") {
    critAdd += isMaster ? 0.14 : 0.09;
  } else if (perk === "underdog_spark" && card && oppCard && Number(card.max_dim_cm) < Number(oppCard.max_dim_cm)) {
    atkAdd += isMaster ? 3 : 2;
  } else if (perk === "patina_ward") {
    dmgTakenMult *= isMaster ? 0.88 : 0.92;
  } else if (perk === "first_glint") {
    firstAdd += isMaster ? 0.38 : 0.25;
  }

  if (gear === "bubble_wrap") {
    r1TakenMult = 0.55;
  } else if (gear === "express_tag") {
    r1ForceFirst = true;
    atkAdd += 1;
  } else if (gear === "jewel_loupe") {
    critAdd += 0.14;
    dmgTakenMult *= 1.08;
  } else if (gear === "wood_crate") {
    hpMult += 0.18;
    noDodge = true;
  } else if (gear === "silica_gel") {
    r1BlockCrit = true;
    dmgTakenMult *= 0.94;
  }

  return {
    star,
    perk: perk || null,
    gear: gear || null,
    hpMult,
    atkAdd,
    critAdd,
    dodgeAdd,
    firstAdd,
    dmgOutMult,
    dmgTakenMult,
    thornsPct,
    r1TakenMult,
    r1ForceFirst,
    r1BlockCrit,
    noDodge,
  };
}

/**
 * V1.5.1 高段位人机动态镜像精修度：
 * 当玩家处于高连胜（>=3）或对阵大师级 Bot (archivist) 且玩家卡牌已精修时，Bot 动态挂载对等星级与战术配件，防止后期单方面数值碾压
 */
export function buildBotSlabForLevel(botLevel, winStreak, playerSlab, botIid = 0) {
  const pStar = Math.max(1, Math.min(3, Number(playerSlab?.star) || 1));
  const hasPlayerEnh = pStar >= 2 || Boolean(playerSlab?.gear);
  if (!hasPlayerEnh) return null;
  if (botLevel === "intern" && (Number(winStreak) || 0) < 3) return null;

  const botPerks = ["ancient_aura", "bronze_echo", "imperial_edge", "patina_ward", "underdog_spark", "first_glint"];
  const botGears = ["bubble_wrap", "express_tag", "jewel_loupe", "wood_crate", "silica_gel"];
  const seed = Math.abs(Number(botIid) || 1);
  const botStar = botLevel === "archivist" || (Number(winStreak) || 0) >= 4
    ? pStar
    : Math.max(1, pStar - 1);

  return {
    star: botStar,
    perk: botStar >= 2 ? botPerks[seed % botPerks.length] : null,
    gear: (botLevel === "archivist" || (Number(winStreak) || 0) >= 3) && playerSlab?.gear
      ? botGears[(seed >> 2) % botGears.length]
      : null,
  };
}

// ---------------------------------------------------------------- ③ 深度战斗结算 fightV3（v2 核 + 羁绊 + 暗招 + V1.5 单卡精修/配件）
export function fightV3(cardA, cardB, mod = null, opts = {}, rand = Math.random) {
  const P = V2;
  const tacA = opts.tacticA && TACTIC_MAP.has(opts.tacticA) ? opts.tacticA : null;
  const tacB = opts.tacticB && TACTIC_MAP.has(opts.tacticB) ? opts.tacticB : null;
  const synA = synergyBonusForCard(cardA, opts.synergiesA);
  const synB = synergyBonusForCard(cardB, opts.synergiesB);
  const enhA = computeCardEnhancement(cardA, cardB, opts.slabA || cardA?.slab);
  const enhB = computeCardEnhancement(cardB, cardA, opts.slabB || cardB?.slab);

  // 暗招「展台调包」：任一方打出即废除本场展台词条！
  const modNullified = Boolean(mod && (tacA === "bluff" || tacB === "bluff"));
  const effectiveMod = modNullified ? null : mod;

  const [hitA, hitB] = modHits(effectiveMod, cardA, cardB);
  const mA = toModEffects(effectiveMod, hitA);
  const mB = toModEffects(effectiveMod, hitB);

  // V1.5.1 同类生命百分比加成改为加法汇总（封顶 +65%，即 1.65×），防止多重叠乘拖入 15 回合不死膀胱局
  const hpScaleA = Math.min(1.65, 1 + ((mA.hpMult ?? 1) - 1) + (synA.hpMult - 1) + (enhA.hpMult - 1) + (tacA === "glass" ? 0.18 : 0));
  const hpScaleB = Math.min(1.65, 1 + ((mB.hpMult ?? 1) - 1) + (synB.hpMult - 1) + (enhB.hpMult - 1) + (tacB === "glass" ? 0.18 : 0));
  const maxA = Math.round(cardA.hp * hpScaleA);
  const maxB = Math.round(cardB.hp * hpScaleB);
  const sameSizeAttackA = opts.sameSizeAttack === false ? 0 : getSameSizeAttackBonus(cardA, cardB);
  const sameSizeAttackB = opts.sameSizeAttack === false ? 0 : getSameSizeAttackBonus(cardB, cardA);
  const atkA = cardA.atk + (mA.atkAdd ?? 0) + synA.atkAdd + enhA.atkAdd + sameSizeAttackA;
  const atkB = cardB.atk + (mB.atkAdd ?? 0) + synB.atkAdd + enhB.atkAdd + sameSizeAttackB;
  const critA = cardA.crit / 100 + (mA.crit ?? 0) + synA.critAdd + enhA.critAdd;
  const critB = cardB.crit / 100 + (mB.crit ?? 0) + synB.critAdd + enhB.critAdd;
  const dodA = enhA.noDodge ? 0 : ((mA.dodge ?? 0) + enhA.dodgeAdd);
  const dodB = enhB.noDodge ? 0 : ((mB.dodge ?? 0) + enhB.dodgeAdd);
  const firstA = Math.min(0.95, Math.max(mA.first ?? 0, synA.forceFirst) + enhA.firstAdd);
  const firstB = Math.min(0.95, Math.max(mB.first ?? 0, synB.forceFirst) + enhB.firstAdd);

  const takenA = synA.dmgTakenMult * enhA.dmgTakenMult * (tacA === "double" ? 1.08 : 1);
  const takenB = synB.dmgTakenMult * enhB.dmgTakenMult * (tacB === "double" ? 1.08 : 1);

  const cA = cardA.size_cls;
  const cB = cardB.size_cls;
  const ratio = Math.log10(cardA.max_dim_cm) - Math.log10(cardB.max_dim_cm);
  const lr = Math.log10(P.abRatio);
  const abA = cA === 0 && cB === 2 && -ratio >= lr;
  const abB = cB === 0 && cA === 2 && ratio >= lr;
  const abDodge = P.abScale * (P.abDodgeMin + (P.abDodgeMax - P.abDodgeMin) * Math.min(1, Math.max(0, Math.abs(ratio) - 1)));
  const truePct = P.abScale * P.abTruePct;
  const multA = (cA === 1 && cB === 0 ? 1 + P.midBonus : 1) * (cA === 1 && cB === 2 ? 1 - P.giantDr : 1) * enhA.dmgOutMult * takenB;
  const multB = (cB === 1 && cA === 0 ? 1 + P.midBonus : 1) * (cB === 1 && cA === 2 ? 1 - P.giantDr : 1) * enhB.dmgOutMult * takenA;
  const smallA = ratio < 0 || (ratio === 0 && rand() < 0.5);

  const doHit = (atk, critP, attAb, dfnAb, dfnMax, mult, dfnDodge, forceCrit, blockCrit, dfnNoDodge) => {
    const crit = !blockCrit && (forceCrit || rand() < critP + (attAb ? P.abCritBonus : 0));
    let dmg = atk * (crit ? 1.5 : 1) * mult;
    const trueDmg = attAb && crit ? truePct * dfnMax : 0;
    dmg += trueDmg;
    const abDodged = !dfnNoDodge && dfnAb && rand() < abDodge;
    const modDodged = !dfnNoDodge && dfnDodge > 0 && rand() < dfnDodge;
    const dodged = !forceCrit && (abDodged || modDodged);
    return { dmg: dodged ? 0 : dmg, crit, trueDmg: dodged ? 0 : trueDmg, dodged, abDodged };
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
    const flashA = r === 1 && tacA === "flash";
    const flashB = r === 1 && tacB === "flash";
    const r1FirstA = flashA || (r === 1 && enhA.r1ForceFirst);
    const r1FirstB = flashB || (r === 1 && enhB.r1ForceFirst);
    const hA = doHit(atkA, critA, abA, abB, maxB, multA * (r === 1 ? enhB.r1TakenMult : 1), dodB, flashA, r === 1 && enhB.r1BlockCrit, enhB.noDodge);
    const hB = doHit(atkB, critB, abB, abA, maxA, multB * (r === 1 ? enhA.r1TakenMult : 1), dodA, flashB, r === 1 && enhA.r1BlockCrit, enhA.noDodge);
    let dA = hA.dmg;
    let dB = hB.dmg;

    let init = rand() < P.initP;
    let orderA = smallA;
    if (r1FirstA !== r1FirstB) {
      init = true;
      orderA = r1FirstA;
    } else if (firstA > 0 || firstB > 0) {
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
    // 易碎反伤词条（shatter_thorns）：受击存活或同时受击时反弹部分伤害
    if (dA > 0 && enhB.thornsPct > 0) dB += dA * enhB.thornsPct;
    if (dB > 0 && enhA.thornsPct > 0) dA += dB * enhA.thornsPct;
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
  let endType = "ko";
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

  // 本场分值：基础 1 分，每有一方打出「孤注一掷」再 +1 分（单方压 2 分，双方对压 3 分决死！）
  const boutValue = 1 + (tacA === "double" ? 1 : 0) + (tacB === "double" ? 1 : 0);

  return {
    aWins,
    endType,
    isMutualKO: aDead && bDead,
    hpA: +hpA.toFixed(1),
    hpB: +hpB.toFixed(1),
    maxA,
    maxB,
    atkA,
    atkB,
    sameSizeAttackA,
    sameSizeAttackB,
    roundsPlayed,
    ankleBreaker: abA ? "A" : abB ? "B" : null,
    crushTriggered: false,
    dodgeTriggered: abDodges > 0,
    firstStrikeKOs,
    gap10: Math.abs(ratio) >= 1,
    modHitA: hitA,
    modHitB: hitB,
    modNullified,
    tacticA: tacA,
    tacticB: tacB,
    boutValue,
    pointsA: aWins ? boutValue : 0,
    pointsB: aWins ? 0 : boutValue,
    log,
  };
}

// ---------------------------------------------------------------- ④ 两段式人味 Bot 决策（Act 1 先锋 & Act 2 临场变阵）
export function planBotAct1(level, playerHand, botHand, mods, rand = Math.random) {
  const m0 = mods[0] ? MOD_MAP.get(mods[0]) : null;

  // Ban 玩家 1 张（intern 随机；curator/archivist 优先拆玩家同馆/词条最赚的卡）
  let banIdx = Math.floor(rand() * playerHand.length);
  if (level !== "intern") {
    const deptCnt = {};
    for (const c of playerHand) deptCnt[c.department] = (deptCnt[c.department] || 0) + 1;
    let bestScore = -1e9;
    playerHand.forEach((c, idx) => {
      const modS = mods.reduce((acc, mid) => acc + placeScore(c, MOD_MAP.get(mid), false), 0);
      const synS = (deptCnt[c.department] >= 2 ? 0.8 : 0) + (c.year < 0 ? 0.3 : 0);
      const sc = modS + synS + rand() * 0.25;
      if (sc > bestScore) { bestScore = sc; banIdx = idx; }
    });
  }

  // 针对玩家 Ban 掉 Bot 第 i 张的 5 种情况，预锁定 Bot 的 Bout 1 先锋下标 & 是否提前交暗招
  const act1Plans = botHand.map((_, bannedPos) => {
    const remain = botHand.filter((_, j) => j !== bannedPos);
    let pick = remain[Math.floor(rand() * remain.length)];
    if (level !== "intern" && m0) {
      const scored = remain.map((c) => ({ c, s: placeScore(c, m0, true) + rand() * 0.2 }));
      scored.sort((a, b) => b.s - a.s);
      pick = scored[0].c;
    }
    // 25% 概率在 Bout 1 就交暗招（archivist 更偏好留到 Act 2 临场翻盘）
    let tactic = null;
    const pEarly = level === "archivist" ? 0.15 : 0.25;
    if (rand() < pEarly) {
      tactic = pick.size_cls === 0 ? "flash" : "glass";
    }
    return { bout1_iid: pick.iid, tactic };
  });

  return { banIdx, act1Plans };
}

export function planBotAct2(level, botRemain3, botBout1Card, mods, botUsedTactic, botPoints, playerPoints, rand = Math.random) {
  // 从剩余 3 张中挑 2 张排到 Bout 2 & Bout 3（最大化词条得分 + 3 卡羁绊加成）
  const m1 = mods[1] ? MOD_MAP.get(mods[1]) : null;
  const m2 = mods[2] ? MOD_MAP.get(mods[2]) : null;
  const pairs = [];
  for (let i = 0; i < botRemain3.length; i++) {
    for (let j = 0; j < botRemain3.length; j++) {
      if (i !== j) pairs.push([botRemain3[i], botRemain3[j]]);
    }
  }
  let chosen = pairs[Math.floor(rand() * pairs.length)];
  if (level !== "intern") {
    let best = -1e9;
    for (const [c2, c3] of pairs) {
      const synCnt = evaluateSynergies([botBout1Card, c2, c3]).length;
      const sc = placeScore(c2, m1, true) + placeScore(c3, m2, true) + synCnt * 0.9 + rand() * 0.2;
      if (sc > best) { best = sc; chosen = [c2, c3]; }
    }
  }

  // 若还没交过暗招，决定压在 Bout 2 还是 Bout 3 以及选哪枚暗招
  let tactic = null;
  if (!botUsedTactic) {
    const slot = placeScore(chosen[0], m1, true) >= placeScore(chosen[1], m2, true) ? 2 : 3;
    const targetCard = slot === 2 ? chosen[0] : chosen[1];
    const otherSlot = slot === 2 ? 3 : 2;
    if (botPoints < playerPoints && (level === "archivist" || rand() < 0.65)) {
      // 落后时果断压「孤注一掷」抢 2 分翻盘！
      tactic = { id: "double", slot };
    } else if (level === "archivist" && rand() < 0.35) {
      tactic = { id: "bluff", slot: otherSlot };
    } else {
      tactic = { id: targetCard.size_cls === 0 ? "flash" : "glass", slot };
    }
  }

  return { bout2_iid: chosen[0].iid, bout3_iid: chosen[1].iid, tactic };
}
