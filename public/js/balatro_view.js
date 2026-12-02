// 《世界巡展 · World Tour Run》V1.0 独立策略肉鸽前端视图
// 100dvh 单屏五段式零翻页牌桌（2×4 全 8 张手牌同屏）+ Dark Academia 暗金羊皮纸铭牌 + 关联牌柔和共振高亮 + 每日特展 Daily Seed
import { apiGet, apiPost, slabClass } from "./api.js";
import { openArtifactDossierModal } from "./artifact_dossier.js";
import { playBigScore, playCardFlip, playJackpot, playScoreTick } from "./duel_sfx.js";
import { deptLabel, esc, fmtCm, formatCardTitle } from "./i18n.js";

const ERA_BADGES = [
  { zh: "上古", en: "BCE", cls: "era-0" },
  { zh: "帝国", en: "0+", cls: "era-1" },
  { zh: "中世", en: "1000+", cls: "era-2" },
  { zh: "古典", en: "1600+", cls: "era-3" },
  { zh: "近代", en: "1850+", cls: "era-4" },
];

const DEPT_SHORT_ZH = {
  "Ancient West Asian Art": "西亚",
  "Arms and Armor": "兵器",
  "Asian Art": "亚洲",
  "Costume Institute": "服饰",
  "Drawings and Prints": "版画",
  "Egyptian Art": "埃及",
  "European Paintings": "欧画",
  "European Sculpture and Decorative Arts": "欧雕",
  "Greek and Roman Art": "希罗",
  "Islamic Art": "伊斯兰",
  "Medieval Art": "中世纪",
  "Modern and Contemporary Art": "现当代",
  "Musical Instruments": "乐器",
  "Photographs": "摄影",
  "Robert Lehman Collection": "雷曼",
  "The American Wing": "美国",
  "The Cloisters": "修道院",
  "The Libraries": "图书",
};

const FLAG_WEAPON = 1 << 3;
const FLAG_COSTUME = 1 << 4;
const FLAG_ANIMAL = 1 << 5;
const FLAG_FELINE = 1 << 6;
const FLAG_VESSEL = 1 << 7;
const FLAG_PORTRAIT = 1 << 8;
const FLAG_GOLD = 1 << 9;
const FLAG_MUSIC = 1 << 10;
const FLAG_BLADE = 1 << 11;
const FLAG_FRAGMENT = 1 << 0;

const THEME_LABELS = [
  { mask: FLAG_WEAPON | FLAG_BLADE, zh: "兵器/利刃", en: "Weapons" },
  { mask: FLAG_VESSEL, zh: "瓷器/器皿", en: "Vessels" },
  { mask: FLAG_ANIMAL | FLAG_FELINE, zh: "动物/猫科", en: "Animals" },
  { mask: FLAG_GOLD, zh: "金器/珠宝", en: "Gold" },
  { mask: FLAG_PORTRAIT, zh: "肖像/面具", en: "Portraits" },
  { mask: FLAG_COSTUME, zh: "服饰/织物", en: "Costume" },
  { mask: FLAG_MUSIC, zh: "乐器", en: "Instruments" },
  { mask: FLAG_FRAGMENT, zh: "历史残片", en: "Fragments" },
];

const TIER_CHIPS = { N: 12, R: 18, SR: 26, SSR: 38, UR: 55 };

const PREF_LOBBY_GUIDE = "cc_tour_lobby_guide_collapsed";
const PREF_TABLE_COACH = "cc_tour_coach_done";
const PREF_SHOP_COACH = "cc_tour_shop_coach_done";

function readPref(key) {
  try { return localStorage.getItem(key) || ""; } catch { return ""; }
}
function writePref(key, val) {
  try {
    if (val) localStorage.setItem(key, String(val));
    else localStorage.removeItem(key);
  } catch {}
}

let state = {
  loaded: false,
  config: null,
  run: null,
  stats: null,
  selected: [],
  sortBy: "dept", // "dept" | "era" | "size"
  busy: false,
  lastPlay: null,
  animBanner: null,
  minimizedTable: false,
  hasPlayedOnce: false,
};

function shortWing(dept, zh) {
  if (zh) return DEPT_SHORT_ZH[dept] || deptLabel(dept, "zh").slice(0, 3);
  const w = String(dept || "").replace(/^The\s+/i, "").split(/\s+/)[0] || "Wing";
  return w.slice(0, 6);
}

function getHandDef(id) {
  return (state.config?.hands || []).find((h) => h.id === id) || {
    id: "solo_exhibit",
    name: "Solo Exhibit",
    name_zh: "单品亮相",
    base_chips: 12,
    base_mult: 1,
    chips_per_lv: 8,
    mult_per_lv: 1,
  };
}

function getRelicDef(id) {
  return (state.config?.jokers || []).find((j) => j.id === id) || null;
}

/**
 * 实时牌型与「馆藏估价 × 策展热度」精确预估计算
 */
function previewCurioHand(cards, handLevels = {}, run = null, lang = "en") {
  if (!cards.length) return null;
  const n = cards.length;
  const deptGroups = new Map();
  const eraGroups = new Map();
  for (const c of cards) {
    if (!deptGroups.has(c.department)) deptGroups.set(c.department, []);
    deptGroups.get(c.department).push(c.iid);
    if (!eraGroups.has(c.era)) eraGroups.set(c.era, []);
    eraGroups.get(c.era).push(c.iid);
  }
  const deptSorted = [...deptGroups.entries()].sort((a, b) => b[1].length - a[1].length);
  const eraSorted = [...eraGroups.entries()].sort((a, b) => b[1].length - a[1].length);
  const topDept = deptSorted[0];
  const topEra = eraSorted[0];
  const distinctEras = eraGroups.size;
  const allIids = cards.map((c) => c.iid);

  const tierIdx = (t) => ({ N: 0, R: 1, SR: 2, SSR: 3, UR: 4 }[t] ?? 0);
  let handId = "solo_exhibit";
  let coreIids = [cards[0].iid];
  let reason_zh = "单件展出计分";
  let reason_en = "Single exhibit appraisal";

  if (n === 5 && topDept[1].length === 5 && distinctEras >= 4) {
    handId = "curator_royal";
    coreIids = allIids;
    reason_zh = `5 张同馆【${shortWing(topDept[0], true)}】跨 ${distinctEras} 纪元`;
    reason_en = `5× ${shortWing(topDept[0], false)} across ${distinctEras} eras`;
  } else if (n === 5 && cards.every((c) => tierIdx(c.tier) >= 2 || c.iconic)) {
    handId = "legend_five";
    coreIids = allIids;
    reason_zh = "5 张全员 SR+ 或镇馆名作";
    reason_en = "All 5 SR+ or Iconic masterpieces";
  } else if (n === 5) {
    const giants = cards.filter((c) => c.max_dim_cm >= 60);
    const minis = cards.filter((c) => c.max_dim_cm <= 20);
    if ((giants.length === 3 && minis.length === 2) || (giants.length === 2 && minis.length === 3)) {
      handId = "contrast_house";
      coreIids = allIids;
      reason_zh = `${giants.length} 巨物 + ${minis.length} 微雕极差`;
      reason_en = `${giants.length} Giants + ${minis.length} Minis`;
    } else if (topDept[1].length === 5) {
      handId = "dept_flush";
      coreIids = allIids;
      reason_zh = `5 张同馆【${shortWing(topDept[0], true)}】`;
      reason_en = `5× ${shortWing(topDept[0], false)} Wing`;
    } else if (distinctEras === 5) {
      handId = "millennium_straight";
      coreIids = allIids;
      reason_zh = "集齐全部 5 大历史纪元";
      reason_en = "All 5 historical eras";
    }
  }

  if (handId === "solo_exhibit") {
    const hit4Theme = THEME_LABELS.find((t) => cards.filter((c) => ((c.flags || 0) & t.mask) !== 0).length >= 4);
    const hit2Theme = THEME_LABELS.find((t) => cards.filter((c) => ((c.flags || 0) & t.mask) !== 0).length >= 2);
    const years = cards.map((c) => Number(c.year) || 0);
    const dims = cards.map((c) => Math.max(0.5, Number(c.max_dim_cm) || 1));
    const span = n >= 2 ? Math.max(...years) - Math.min(...years) : 0;
    const ratio = n >= 2 ? Math.max(...dims) / Math.min(...dims) : 1;

    if (topDept[1].length >= 4) {
      handId = "theme_set";
      coreIids = topDept[1];
      reason_zh = `4 张同馆【${shortWing(topDept[0], true)}】`;
      reason_en = `4× ${shortWing(topDept[0], false)}`;
    } else if (hit4Theme) {
      handId = "theme_set";
      coreIids = cards.filter((c) => ((c.flags || 0) & hit4Theme.mask) !== 0).map((c) => c.iid);
      reason_zh = `${coreIids.length} 张【${hit4Theme.zh}】`;
      reason_en = `${coreIids.length}× ${hit4Theme.en}`;
    } else if (topDept[1].length >= 3) {
      handId = "hall_trio";
      coreIids = topDept[1];
      reason_zh = `3 张同馆【${shortWing(topDept[0], true)}】`;
      reason_en = `3× ${shortWing(topDept[0], false)}`;
    } else if (topEra[1].length >= 3) {
      handId = "hall_trio";
      coreIids = topEra[1];
      const eb = ERA_BADGES[topEra[0]] || ERA_BADGES[0];
      reason_zh = `3 张同纪元【${eb.zh}】`;
      reason_en = `3× ${eb.en} era`;
    } else if (deptSorted.length >= 2 && deptSorted[0][1].length >= 2 && deptSorted[1][1].length >= 2) {
      handId = "contrast_two_pair";
      coreIids = [...deptSorted[0][1], ...deptSorted[1][1]];
      reason_zh = "两组同馆对子";
      reason_en = "Two Wing Pairs";
    } else if (span >= 1500 && ratio >= 5) {
      handId = "contrast_two_pair";
      coreIids = allIids;
      reason_zh = `跨 ${span} 年 · ${ratio.toFixed(1)}× 尺寸差`;
      reason_en = `${span}yr span · ${ratio.toFixed(1)}× scale`;
    } else if (topDept[1].length >= 2) {
      handId = "curator_pair";
      coreIids = topDept[1];
      reason_zh = `2 张同馆【${shortWing(topDept[0], true)}】`;
      reason_en = `2× ${shortWing(topDept[0], false)}`;
    } else if (topEra[1].length >= 2) {
      handId = "curator_pair";
      coreIids = topEra[1];
      const eb = ERA_BADGES[topEra[0]] || ERA_BADGES[0];
      reason_zh = `2 张同纪元【${eb.zh}】`;
      reason_en = `2× ${eb.en}`;
    } else if (hit2Theme) {
      handId = "curator_pair";
      coreIids = cards.filter((c) => ((c.flags || 0) & hit2Theme.mask) !== 0).map((c) => c.iid);
      reason_zh = `2 张【${hit2Theme.zh}】`;
      reason_en = `2× ${hit2Theme.en}`;
    }
  }

  const def = getHandDef(handId);
  const lv = Math.max(1, Number(handLevels[handId]) || 1);
  let baseChips = def.base_chips + (lv - 1) * def.chips_per_lv;
  let baseMult = def.base_mult + (lv - 1) * def.mult_per_lv;
  if (run?.boss?.id === "no_cheap_hands" && (handId === "solo_exhibit" || handId === "curator_pair")) {
    baseMult = Math.max(1, Math.floor(baseMult * 0.5));
  }

  let estChips = baseChips;
  let estMult = baseMult;
  const relicIds = (run?.jokers || []).map((j) => j.id);
  const hasEcho = relicIds.includes("echo_gallery");
  const addCardVal = (c) => {
    estChips += (TIER_CHIPS[c.tier] || 12) + (c.iconic ? 15 : 0) + (Number(c.hall_aura) || 0);
    const st = Number(c.slab?.star) || 1;
    if (st === 2) estChips += 20;
    else if (st >= 3) { estChips += 45; estMult += 4; }
    const gr = Number(c.slab?.grade) || 0;
    if (gr >= 10) estMult = Math.round(estMult * 1.5 * 10) / 10;
    else if (gr >= 9.5) estMult = Math.round(estMult * 1.25 * 10) / 10;
    if (c.slab?.foil && c.slab.foil !== "none") estMult += 6;
    const seals = Array.isArray(c.provenance?.seals) ? c.provenance.seals.length : 0;
    if (seals > 0) estChips += Math.min(50, seals * 10);
  };
  cards.forEach((c, idx) => {
    addCardVal(c);
    if (idx === 0 && hasEcho) addCardVal(c);
  });

  const years = cards.map((c) => Number(c.year) || 0);
  const dims = cards.map((c) => Math.max(0.5, Number(c.max_dim_cm) || 1));
  const yearSpan = n >= 2 ? Math.max(...years) - Math.min(...years) : 0;
  const sizeRatio = n >= 2 ? Math.max(...dims) / Math.min(...dims) : 1;
  const hasEast = cards.some((c) => c.department === "Asian Art" || c.department === "Islamic Art");
  const hasWest = cards.some((c) => ["European Paintings", "European Sculpture and Decorative Arts", "Egyptian Art", "Greek and Roman Art"].includes(c.department));

  for (const jid of relicIds) {
    if (jid === "magnifier") estMult += cards.filter((c) => c.max_dim_cm <= 15).length * 6;
    else if (jid === "forklift") estMult += cards.filter((c) => c.max_dim_cm >= 100).length * 7;
    else if (jid === "bce_scroll") estMult += cards.filter((c) => c.year < 0).length * 8;
    else if (jid === "underdog_banner") estMult += cards.filter((c) => c.tier === "N" || c.tier === "R").length * 5;
    else if (jid === "cat_mascot") estMult += cards.filter((c) => ((c.flags || 0) & (FLAG_ANIMAL | FLAG_FELINE | FLAG_PORTRAIT)) !== 0).length * 9;
    else if (jid === "fragment_glue") estMult += cards.filter((c) => ((c.flags || 0) & (FLAG_FRAGMENT | (1 << 1))) !== 0).length * 10;
    else if (jid === "armory_rack") estMult += cards.filter((c) => ((c.flags || 0) & (FLAG_WEAPON | FLAG_BLADE | FLAG_MUSIC)) !== 0).length * 9;
    else if (jid === "golden_ratio" && ["dept_flush", "millennium_straight", "curator_royal"].includes(handId)) estMult += 20;
    else if (jid === "archive_ledger") estChips += n * 24;
    else if (jid === "century_clock") estChips += Math.floor(yearSpan / 500) * 25;
    else if (jid === "size_caliper" && sizeRatio >= 5) estChips += 120;
    else if (jid === "oopbuy_bubble" && n === 5) estMult = Math.round(estMult * 1.75 * 10) / 10;
    else if (jid === "velvet_rope" && (run?.hands_left || 1) === 1) estMult = Math.round(estMult * 2.5 * 10) / 10;
    else if (jid === "black_label_lens") {
      const cnt = cards.filter((c) => tierIdx(c.tier) >= 2 || c.iconic || Boolean(c.slab?.grade)).length;
      if (cnt > 0) estMult = Math.round(estMult * Math.pow(1.35, cnt) * 10) / 10;
    } else if (jid === "kintsugi_heart" && deptGroups.size >= 4) estMult = Math.round(estMult * 2.2 * 10) / 10;
    else if (jid === "minimalist" && n <= 3) estMult = Math.round(estMult * 2.2 * 10) / 10;
    else if (jid === "silk_road_compass" && hasEast && hasWest) estMult = Math.round(estMult * 2.4 * 10) / 10;
    else if (jid === "ticket_booth") estChips += 20;
    else if (jid === "extra_shift") estMult += 5;
  }

  return {
    def,
    lv,
    chips: baseChips,
    mult: baseMult,
    estChips: Math.round(estChips),
    estMult: Math.round(estMult * 10) / 10,
    estTotal: Math.round(estChips * estMult),
    coreSet: new Set(coreIids),
    reason: lang === "zh" ? reason_zh : reason_en,
  };
}

/**
 * 柔和策略辅助：选中 1~4 张手牌时高亮能与之产生羁绊共振的关联手牌，并标注共振原因（+同馆 / +纪元 / +极差）
 */
function computeResonantMap(handCards, selectedCards, zh) {
  const res = new Map();
  if (!selectedCards.length || selectedCards.length >= 5) return res;
  const selSet = new Set(selectedCards.map((c) => c.iid));
  const selDepts = new Set(selectedCards.map((c) => c.department));
  const selEras = new Set(selectedCards.map((c) => c.era));
  const allDistinctEras = selEras.size === selectedCards.length && selectedCards.length >= 2;
  const hasGiant = selectedCards.some((c) => c.max_dim_cm >= 60);
  const hasMini = selectedCards.some((c) => c.max_dim_cm <= 20);

  for (const c of handCards) {
    if (selSet.has(c.iid)) continue;
    // 1. 同分馆凑同花/三连/对子
    if (selDepts.has(c.department)) {
      res.set(c.iid, { kind: "wing", label: zh ? "+同馆" : "+Wing" });
      continue;
    }
    // 2. 正在凑千年顺子（已选牌纪元互不相同，高亮缺失的新纪元）
    if (allDistinctEras && !selEras.has(c.era)) {
      res.set(c.iid, { kind: "era", label: zh ? "+纪元" : "+Era" });
      continue;
    }
    // 3. 巨物/微雕凑极差葫芦（David & Goliath House）
    if ((hasGiant && c.max_dim_cm <= 20) || (hasMini && c.max_dim_cm >= 60)) {
      res.set(c.iid, { kind: "scale", label: zh ? "+极差" : "+Scale" });
    }
  }
  return res;
}

/**
 * 新手第 1 手实操教练扫描器：自动从当前 8 张手牌中识别 1 个最易看懂的真实牌型示例，
 * 仅用于首局脉冲指引，不替玩家出牌，帮助 10 秒建立「牌面线索 → 牌型 → 估价×热度」心智模型。
 */
function findCoachStarterCombo(handCards, zh) {
  if (!Array.isArray(handCards) || !handCards.length) return null;
  const byDept = new Map();
  const byEra = new Map();
  for (const c of handCards) {
    if (!byDept.has(c.department)) byDept.set(c.department, []);
    byDept.get(c.department).push(c);
    if (!byEra.has(c.era)) byEra.set(c.era, []);
    byEra.get(c.era).push(c);
  }
  const topDept = [...byDept.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  if (topDept && topDept[1].length >= 3) {
    const cards = topDept[1].slice(0, 5);
    const wing = shortWing(topDept[0], zh);
    const recipe = cards.length >= 5
      ? (zh ? "同馆同花" : "Wing Flush")
      : cards.length === 4
        ? (zh ? "主题特展" : "Curated Showcase")
        : (zh ? "同馆三连" : "Hall Trio");
    return {
      iids: new Set(cards.map((c) => c.iid)),
      tip: zh
        ? `新手 1/3：点选闪烁的 ${cards.length} 张【${wing}】凑「${recipe}」（看左上分馆标）`
        : `Step 1/3: Tap the ${cards.length} glowing ${wing} cards for a ${recipe}`,
    };
  }
  if (byEra.size >= 5) {
    const pick = [...byEra.values()].slice(0, 5).map((arr) => arr[0]);
    return {
      iids: new Set(pick.map((c) => c.iid)),
      tip: zh
        ? "新手 1/3：点选闪烁的 5 张不同纪元藏品，凑出「千年顺子」（看右上纪元标）"
        : "Step 1/3: Tap the 5 glowing cards across all 5 eras for a Millennia Run",
    };
  }
  if (topDept && topDept[1].length >= 2) {
    const cards = topDept[1].slice(0, 2);
    const wing = shortWing(topDept[0], zh);
    return {
      iids: new Set(cards.map((c) => c.iid)),
      tip: zh
        ? `新手 1/3：点选闪烁的 2 张【${wing}】凑「同馆对子」，或凑满 5 张冲高分`
        : `Step 1/3: Tap the 2 glowing ${wing} cards for a Curator Pair (up to 5 cards)`,
    };
  }
  const topEra = [...byEra.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  if (topEra && topEra[1].length >= 2) {
    const cards = topEra[1].slice(0, 3);
    const eb = ERA_BADGES[topEra[0]] || ERA_BADGES[0];
    return {
      iids: new Set(cards.map((c) => c.iid)),
      tip: zh
        ? `新手 1/3：点选闪烁的 ${cards.length} 张【${eb.zh}】同纪元牌凑组合`
        : `Step 1/3: Tap the ${cards.length} glowing ${eb.en} cards for an Era combo`,
    };
  }
  return {
    iids: new Set(handCards.slice(0, 2).map((c) => c.iid)),
    tip: zh
      ? "新手 1/3：点选 1–5 张藏品凑组合，牌散可点左下【弃牌换牌】重抽"
      : "Step 1/3: Tap 1–5 artifacts to score, or tap Discard to redraw",
  };
}

/**
 * 15 秒极速玩法图解弹窗（大厅与牌桌随时点 ? 展开，含卡牌解剖与重置新手教练）
 */
function openHowToPlayModal(root, ctx) {
  const zh = ctx.lang === "zh";
  ctx.openModal(`
    <h3 style="margin-top:0;color:var(--gold)">${zh ? "15 秒看懂《世界巡展》怎么玩" : "How to Play World Tour Run (15s Guide)"}</h3>
    <p style="font-size:12.5px;color:#cbd5e1;margin:0 0 12px;line-height:1.55">
      ${zh
        ? "核心目标：每关用 <strong>4 次出牌</strong> 和 <strong>3 次弃牌换牌</strong>，把累计得分打满顶部目标分，过关进商店买圣物滚雪球冲完 6 站！"
        : "Goal: Use <strong>4 Hands</strong> and <strong>3 Discards</strong> per tour to beat the target score, then buy Curator's Relics in the shop to snowball multipliers across 6 tours."}
    </p>
    <div class="tour-guide-anatomy">
      <div class="tour-anatomy-card">
        <div class="tour-anatomy-row">
          <span class="tour-pip wing">${zh ? "埃及 (分馆)" : "Egypt (Wing)"}</span>
          <span class="tour-pip era era-0">${zh ? "上古 (纪元)" : "BCE (Era)"}</span>
        </div>
        <div class="tour-anatomy-mid">${zh ? "真实大都会文物" : "Real Met Artifact"}</div>
        <div class="tour-anatomy-row">
          <span style="font-size:10px;color:#93c5fd">${zh ? "14 cm (尺寸)" : "14 cm (Scale)"}</span>
          <span style="font-size:10px;color:#f3d27a;font-weight:900">SR+</span>
        </div>
      </div>
      <div class="tour-anatomy-notes">
        <div><strong>1. ${zh ? "看左上【分馆】" : "Match Top-Left Wing"}</strong>：${zh ? "2/3/4/5 张同分馆 = 对子 → 三连 → 主题特展 → 同馆同花！" : "2/3/4/5 same Wing = Pair → Trio → Showcase → Wing Flush!"}</div>
        <div><strong>2. ${zh ? "看右上【纪元】" : "Span Top-Right Eras"}</strong>：${zh ? "5 张跨全 5 纪元（上古→近代）= 千年顺子（60×6）！" : "5 cards across all 5 eras = Millennia Run (60×6)!"}</div>
        <div><strong>3. ${zh ? "看左下【尺寸】" : "Contrast Bottom-Left Scale"}</strong>：${zh ? "3 巨物(≥60cm)+2 微雕(≤20cm) = 极差葫芦（85×7）！" : "3 Giants (≥60cm) + 2 Minis (≤20cm) = David & Goliath (85×7)!"}</div>
        <div><strong>4. ${zh ? "牌散就弃牌，过关买圣物" : "Discard Weak Cards, Buy Relics"}</strong>：${zh ? "得分 = 馆藏估价 × 策展热度；商店最多装 5 枚圣物自动加倍。" : "Score = Appraisal × Hype. Stack up to 5 Relics in the shop after each clear."}</div>
      </div>
    </div>
    <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
      <button type="button" class="btn sm" id="btnGuideRecipes" style="flex:1">${zh ? "查看全部 10 大牌型倍率" : "View All 10 Hand Recipes"}</button>
      <button type="button" class="btn sec sm" id="btnResetTourCoach">${zh ? "重新开启第 1 手实操引导" : "Replay In-Table Hints"}</button>
    </div>
  `, (m) => {
    m.querySelector("#btnGuideRecipes")?.addEventListener("click", () => openHandGuideModal(ctx));
    m.querySelector("#btnResetTourCoach")?.addEventListener("click", () => {
      writePref(PREF_TABLE_COACH, "");
      writePref(PREF_SHOP_COACH, "");
      state.hasPlayedOnce = false;
      ctx.closeModal();
      ctx.toast(zh ? "已重新开启世界巡展实操引导" : "World Tour interactive hints re-enabled");
      renderBalatroView(root, ctx);
    });
  });
}

function sortHandCards(cards) {
  const list = [...cards];
  const tRank = { UR: 4, SSR: 3, SR: 2, R: 1, N: 0 };
  if (state.sortBy === "dept") {
    list.sort((a, b) => a.department.localeCompare(b.department) || a.era - b.era || (tRank[b.tier] || 0) - (tRank[a.tier] || 0));
  } else if (state.sortBy === "era") {
    list.sort((a, b) => a.era - b.era || a.year - b.year);
  } else {
    list.sort((a, b) => b.max_dim_cm - a.max_dim_cm);
  }
  return list;
}

function openHandGuideModal(ctx) {
  const zh = ctx.lang === "zh";
  const levels = state.run?.hand_levels || {};
  const rows = (state.config?.hands || []).map((h) => {
    const lv = Math.max(1, Number(levels[h.id]) || 1);
    const ch = h.base_chips + (lv - 1) * h.chips_per_lv;
    const mu = h.base_mult + (lv - 1) * h.mult_per_lv;
    return `
      <div class="bal-guide-row">
        <div style="min-width:135px">
          <div style="font-weight:900;font-size:13px;color:#f3ead8">${esc(zh ? h.name_zh : h.name)} <span class="badge">Lv.${lv}</span></div>
          <div style="font-size:11px;color:var(--muted)">${esc(zh ? h.rule_zh : h.rule_en)}</div>
        </div>
        <div style="display:flex;align-items:center;gap:5px;flex-shrink:0">
          <span class="tour-val-pill">${ch}</span>
          <span style="color:var(--muted);font-weight:900">×</span>
          <span class="tour-hype-pill">${mu}</span>
        </div>
      </div>`;
  }).join("");

  ctx.openModal(`
    <h3 style="margin-top:0;color:var(--gold)">${zh ? "世界巡展 · 十大文物策展牌型" : "World Tour · 10 Exhibition Hand Recipes"}</h3>
    <p style="font-size:12px;color:var(--muted);margin-top:0">
      ${zh
        ? "最终得分 = 馆藏估价 (Appraisal) × 策展热度 (Hype)。单卡稀有度、分馆声望光环与最多 5 枚策展圣物会逐一连锁叠加。"
        : "Score = Appraisal × Hype. Card rarity, Museum Wing Auras, and up to 5 Curator's Relics trigger left to right."}
    </p>
    <div style="display:flex;flex-direction:column;gap:6px;max-height:58vh;overflow:auto">${rows}</div>
  `);
}

function openRelicInspectModal(relic, ctx, onSold) {
  const zh = ctx.lang === "zh";
  const sellVal = Math.max(2, Math.floor((relic.cost || 4) / 2));
  const kindLabel = relic.kind === "mul_mult"
    ? (zh ? "热度乘算" : "×Hype")
    : relic.kind === "add_chips"
      ? (zh ? "估价加成" : "+Appraisal")
      : relic.kind === "retrigger"
        ? (zh ? "回声重触发" : "Retrigger")
        : (zh ? "热度加成" : "+Hype");
  ctx.openModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
      <h3 style="margin:0;color:var(--gold)">${esc(zh ? relic.name_zh : relic.name)}</h3>
      <span class="badge">${kindLabel}</span>
    </div>
    <p style="font-size:13px;color:#e2e8f0;line-height:1.55;margin:6px 0 14px">${esc(zh ? relic.desc_zh : relic.desc)}</p>
    <button class="btn red sm" id="btnSellRelicModal" style="width:100%">
      ${zh ? `出售圣物回收 $${sellVal}` : `Sell Relic for $${sellVal}`}
    </button>
  `, (m) => {
    m.querySelector("#btnSellRelicModal").onclick = async () => {
      ctx.closeModal();
      await onSold(relic.id);
    };
  });
}

function renderDeckSelectLobby(root, ctx) {
  document.body.classList.remove("tour-table-active");
  const zh = ctx.lang === "zh";
  const st = state.stats || ctx.profile.balatro || {};
  const decks = state.config?.decks || [];
  const totalAura = (ctx.profile.museum_halls || []).reduce((s, h) => s + (h.aura_chips || 0), 0);
  const hasPausedRun = Boolean(state.run && state.minimizedTable);

  root.innerHTML = `
    <div class="tour-lobby-hero">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px">
        <div>
          <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--gold);font-weight:800">
            ${zh ? "CURATOR DECKBUILDER · 0% 氪金肉鸽" : "CURATOR DECKBUILDER · 0% PAY-TO-WIN"}
          </div>
          <h2 style="margin:4px 0 6px;font-size:22px;color:#f3ead8">
            ${zh ? "世界巡展 · World Tour Run" : "World Tour Run"}
          </h2>
          <p style="margin:0;font-size:13px;color:#cbd5e1;max-width:660px;line-height:1.55">
            ${zh
              ? "把真实大都会馆藏编成巡展牌组：凑出「同馆同花」「千年顺子」「极差葫芦」，用 5 枚策展圣物把【馆藏估价 × 策展热度】滚雪球推向高潮。"
              : "Curate real Met Museum artifacts into Wing Flushes, Millennia Runs & David & Goliath Houses. Stack up to 5 Curator's Relics to multiply Appraisal × Hype."}
          </p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${hasPausedRun ? `<button class="btn sm" id="btnResumeTour">${zh ? "继续当前巡展" : "Resume Tour"}</button>` : ""}
          <button class="btn sec sm" id="btnTourHowTo">${zh ? "? 15秒玩法" : "? How to Play"}</button>
          <button class="btn sec sm" id="btnBalGuide">${zh ? "牌型图鉴" : "Hand Recipes"}</button>
          <button class="btn sec sm" id="btnTourRanks">${zh ? "巡展榜" : "Rankings"}</button>
        </div>
      </div>

      ${(() => {
        const collapsed = readPref(PREF_LOBBY_GUIDE) === "1";
        return `
          <div class="tour-howto-strip ${collapsed ? "is-collapsed" : ""}" id="tourHowToStrip">
            <div class="tour-howto-head">
              <span class="tour-howto-kicker">${zh ? "3 步看懂世界巡展（博物馆版小丑牌）" : "HOW TO PLAY IN 3 STEPS (MUSEUM DECKBUILDER)"}</span>
              <button type="button" class="tour-howto-toggle" id="btnToggleTourGuide">
                ${collapsed ? (zh ? "展开教学" : "Show Guide") : (zh ? "收起" : "Hide")}
              </button>
            </div>
            ${collapsed ? "" : `
              <div class="tour-howto-grid">
                <div class="tour-howto-step">
                  <span class="tour-step-num">01</span>
                  <div>
                    <strong>${zh ? "看牌面 3 线索凑组合" : "Match 3 Card Clues"}</strong>
                    <p>${zh ? "挑 1–5 张手牌凑【同分馆】【跨5纪元】或【大≥60cm+小≤20cm 极差】。" : "Pick 1–5 cards by matching Wings, spanning 5 Eras, or contrasting Giants & Minis."}</p>
                  </div>
                </div>
                <div class="tour-howto-step">
                  <span class="tour-step-num">02</span>
                  <div>
                    <strong>${zh ? "估价 × 热度 冲过关分" : "Appraisal × Hype"}</strong>
                    <p>${zh ? "每关 4 次出牌 / 3 次弃牌换牌，打满目标分过关；牌散直接弃牌重抽！" : "4 Hands & 3 Discards per tour to clear target score. Discard weak cards freely."}</p>
                  </div>
                </div>
                <div class="tour-howto-step">
                  <span class="tour-step-num">03</span>
                  <div>
                    <strong>${zh ? "过关买圣物 滚雪球翻倍" : "Stack Relics in Shop"}</strong>
                    <p>${zh ? "用过关金币买最多 5 枚【策展圣物】与牌型典籍，连乘倍率冲完 6 站！" : "Spend gold on up to 5 Curator's Relics & guide upgrades to multiply scores."}</p>
                  </div>
                </div>
              </div>`}
          </div>`;
      })()}

      <div class="bal-stat-strip">
        <div class="bal-stat-box"><span>${zh ? "单手最高估分" : "Best Hand"}</span><strong>${(st.best_hand_score || 0).toLocaleString()}</strong></div>
        <div class="bal-stat-box"><span>${zh ? "最高到达站" : "Best Tour"}</span><strong>${zh ? `第 ${st.best_ante || 0} 站` : `Tour ${st.best_ante || 0}`}</strong></div>
        <div class="bal-stat-box"><span>${zh ? "6 站通关" : "Clears"}</span><strong>${st.total_clears || 0}</strong></div>
        <div class="bal-stat-box"><span>${zh ? "分馆声望光环" : "Wing Aura"}</span><strong>+${totalAura}</strong></div>
      </div>

      <div class="tour-daily-card">
        <div>
          <div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);font-weight:800">
            ${zh ? `每日特展 · DAILY SEED (${st.today || "UTC+8"})` : `DAILY EXHIBIT · FIXED SEED (${st.today || "UTC+8"})`}
          </div>
          <div style="font-size:15px;font-weight:900;color:#fff;margin-top:3px">
            ${zh ? "全服同日同一套 32 件馆藏与商店序列 · 绝对公平竞技" : "Same 32-artifact deck & shop order for every curator today"}
          </div>
          <div style="font-size:12px;color:var(--muted);margin-top:2px">
            ${st.daily_best_score > 0
              ? (zh ? `今日最高总分：${st.daily_best_score.toLocaleString()}${st.daily_completed_today ? " · 已通关" : ""}` : `Today's Best: ${st.daily_best_score.toLocaleString()}${st.daily_completed_today ? " · Cleared" : ""}`)
              : (zh ? "无需开箱、0 卡直接开打！每天 UTC+8 00:00 刷新全服统一巡展题。" : "Zero cards required — refreshes daily at 00:00 UTC+8.")}
          </div>
        </div>
        <button class="btn" id="btnStartDailySeed" ${state.busy ? "disabled" : ""} style="min-width:170px">
          ${zh ? "挑战今日特展" : "Play Daily Exhibit"}
        </button>
      </div>
    </div>

    <div class="panel" style="margin-top:12px">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:10px">
        <h3 style="margin:0;color:var(--gold)">${zh ? "标准世界巡展 · 选择策展牌组" : "Standard World Tour · Select Deck"}</h3>
        <span style="font-size:11.5px;color:var(--muted)">${zh ? "馆藏不足 24 件时自动借用大都会公开展品，0 门槛直开" : "Auto-loans Met gallery artifacts if vault < 24"}</span>
      </div>
      <div class="bal-deck-grid">
        ${decks.map((d) => `
          <div class="bal-deck-card" data-start-deck="${d.id}">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong style="font-size:15px;color:#f3ead8">${esc(zh ? d.name_zh : d.name)}</strong>
              <span class="badge">$${d.start_money} · ${d.hand_size}${zh ? "手牌" : " hand"}</span>
            </div>
            <div style="font-size:12px;color:var(--muted);margin:6px 0 12px;min-height:36px">${esc(zh ? d.desc_zh : d.desc)}</div>
            <button class="btn sec sm" style="width:100%">${zh ? "使用该牌组出发" : "Launch Tour"}</button>
          </div>`).join("")}
      </div>
    </div>`;

  const startRun = async (payload) => {
    if (state.busy) return;
    state.busy = true;
    const res = await apiPost("/api/v1/balatro", { action: "start", ...payload });
    state.busy = false;
    if (!res.ok) return ctx.toast(res.data.error || "Failed to start");
    state.run = res.data.run;
    state.stats = res.data.stats;
    state.selected = [];
    state.lastPlay = null;
    state.minimizedTable = false;
    ctx.track?.("run_start", payload.mode === "daily" ? "world_tour_daily" : "world_tour", { deck: payload.deck_id || "daily_seed" });
    ctx.setProfile(res.data.profile);
    playCardFlip(3);
    renderBalatroView(root, ctx);
  };

  root.querySelector("#btnResumeTour")?.addEventListener("click", () => {
    state.minimizedTable = false;
    renderBalatroView(root, ctx);
  });
  root.querySelector("#btnTourHowTo")?.addEventListener("click", () => openHowToPlayModal(root, ctx));
  root.querySelector("#btnToggleTourGuide")?.addEventListener("click", () => {
    const next = readPref(PREF_LOBBY_GUIDE) === "1" ? "" : "1";
    writePref(PREF_LOBBY_GUIDE, next);
    renderBalatroView(root, ctx);
  });
  root.querySelector("#btnBalGuide").onclick = () => openHandGuideModal(ctx);
  root.querySelector("#btnTourRanks").onclick = () => {
    ctx.preferredLeaderboardBoard = "balatro_hand";
    ctx.navigate("leaderboard");
  };
  root.querySelector("#btnStartDailySeed").onclick = () => startRun({ mode: "daily" });
  root.querySelectorAll("[data-start-deck]").forEach((el) => {
    el.onclick = () => startRun({ deck_id: el.dataset.startDeck });
  });
}

function renderShopPanel(run, zh) {
  const pay = run.last_clear_payout;
  const shop = run.shop || { jokers: [], upgrades: [], reroll_cost: 4 };
  const isMainClear = Boolean(pay?.cleared_main);
  const heldRelics = (run.jokers || []).length;
  const maxRelics = state.config?.max_jokers || 5;

  return `
    <div class="panel bal-shop-panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
        <div>
          <div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);font-weight:800">
            ${run.is_daily ? (zh ? `每日特展 · ${run.daily_day}` : `DAILY EXHIBIT · ${run.daily_day}`) : (zh ? `巡展第 ${run.ante} 站完赛` : `TOUR ${run.ante} CLEARED`)}
          </div>
          <h3 style="margin:3px 0 0;color:${isMainClear ? "#f3d27a" : "#86efac"}">
            ${isMainClear
              ? (zh ? "第 6 站大展圆满收官 · 已解锁无尽巡展" : "Tour 6 Cleared · Endless Mode Unlocked")
              : (zh ? `第 ${pay?.ante || run.ante} 站过关 · 轮间策展商店` : `Tour ${pay?.ante || run.ante} Cleared · Curator Shop`)}
          </h3>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <span class="pill gold">$${run.money}</span>
          <button class="btn sec sm" id="btnBalGuideIn">${zh ? "牌型表" : "Recipes"}</button>
          <button class="btn sec sm" id="btnBalAbandon" style="color:#fca5a5">${zh ? "重开" : "Reset"}</button>
        </div>
      </div>

      ${readPref(PREF_SHOP_COACH) !== "1" ? `
        <div class="tour-shop-coach">
          <div>
            <strong>${zh ? "新手第 3 步 · 轮间策展商店" : "Step 3/3 · Curator Shop Tip"}</strong>
            <span>${zh
              ? "优先买 1 枚【策展圣物】装进上方 5 个槽位，之后每一手出牌都会自动触发加倍；留存 $5 下站多生 $1 利息，买完点右下角进入下一站！"
              : "Buy a Curator's Relic first to fill your 5 slots — every hand triggers it automatically. Keep $5 for +$1 interest, then advance below."}</span>
          </div>
          <button type="button" class="tour-coach-dismiss" id="btnDismissShopCoach">${zh ? "知道了" : "Got it"}</button>
        </div>` : ""}

      ${pay ? `
        <div style="font-size:12px;color:#cbd5e1;padding:8px 10px;border-radius:8px;background:rgba(201,162,75,.09);border:1px solid rgba(201,162,75,.28);margin-bottom:12px">
          ${zh
            ? `本关收益：基础 $${pay.base_gold} + 余牌 $${pay.hands_bonus} + 利息 $${pay.interest}${pay.ticket_bonus ? ` + 售票亭 $${pay.ticket_bonus}` : ""} = 共 $${pay.total_gold}`
            : `Payout: Base $${pay.base_gold} + Hands $${pay.hands_bonus} + Interest $${pay.interest}${pay.ticket_bonus ? ` + Booth $${pay.ticket_bonus}` : ""} = +$${pay.total_gold}`}
          ${pay.dust_award ? ` · ${zh ? `局外金粉 +${pay.dust_award}` : `Vault Dust +${pay.dust_award}`}` : ""}
          ${pay.mahogany_award ? ` · ${zh ? "周首通奖励：+1 红木箱" : "Weekly Clear: +1 Mahogany Crate"}` : ""}
        </div>` : ""}

      <div style="margin-bottom:12px">
        <div style="font-size:11.5px;color:var(--muted);margin-bottom:6px">
          ${zh ? `当前策展圣物架 (${heldRelics}/${maxRelics}) · 点击已装备圣物可查看或出售` : `Curator's Relics (${heldRelics}/${maxRelics}) · Tap to inspect or sell`}
        </div>
        <div class="tour-relic-strip">
          ${Array.from({ length: maxRelics }, (_, i) => {
            const r = (run.jokers || [])[i];
            if (!r) return `<div class="tour-relic-slot empty">+</div>`;
            return `<button type="button" class="tour-relic-slot filled kind-${r.kind}" data-inspect-relic="${r.id}">
              <span class="tour-relic-short">${esc((zh ? r.name_zh : r.name).slice(0, 6))}</span>
            </button>`;
          }).join("")}
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin:10px 0 8px">
        <strong style="color:var(--gold);font-size:13.5px">${zh ? "策展圣物（每手自动连锁生效）" : "Curator's Relics (Active Every Hand)"}</strong>
        <button class="btn sec sm" id="btnRerollShop" ${run.money < shop.reroll_cost ? "disabled" : ""}>
          ${zh ? `刷新货架 ($${shop.reroll_cost})` : `Reroll ($${shop.reroll_cost})`}
        </button>
      </div>
      <div class="bal-shop-grid">
        ${(shop.jokers || []).map((item) => {
          const j = getRelicDef(item.id);
          if (!j) return "";
          const kindLabel = j.kind === "mul_mult" ? "×Hype" : j.kind === "add_chips" ? "+Appraisal" : j.kind === "retrigger" ? "Retrigger" : "+Hype";
          const canBuy = !item.sold && run.money >= item.cost && heldRelics < maxRelics;
          return `
            <div class="bal-shop-item ${item.sold ? "sold" : ""}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                <strong style="font-size:14px;color:#f3ead8">${esc(zh ? j.name_zh : j.name)}</strong>
                <span class="badge">${kindLabel}</span>
              </div>
              <div style="font-size:12px;color:#cbd5e1;margin:6px 0 10px;min-height:34px">${esc(zh ? j.desc_zh : j.desc)}</div>
              <button class="btn sm" style="width:100%" data-buy-joker="${j.id}" ${canBuy ? "" : "disabled"}>
                ${item.sold
                  ? (zh ? "已装备" : "Equipped")
                  : heldRelics >= maxRelics
                    ? (zh ? "槽位已满 · 点击上方出售" : "Full · Sell a Relic above")
                    : `$${item.cost} · ${zh ? "购入" : "Buy"}`}
              </button>
            </div>`;
        }).join("")}
      </div>

      <div style="font-size:12px;color:var(--muted);margin:14px 0 6px">${zh ? "策展典籍（永久提升本局对应牌型估价与热度）" : "Exhibition Guides (Level up a hand type)"}</div>
      <div class="bal-upgrade-grid">
        ${(shop.upgrades || []).map((up) => {
          const h = getHandDef(up.hand_id);
          const curLv = Math.max(1, Number(run.hand_levels?.[up.hand_id]) || 1);
          const canBuy = !up.sold && run.money >= up.cost;
          return `
            <div class="bal-upgrade-item ${up.sold ? "sold" : ""}">
              <div>
                <div style="font-weight:900;font-size:13.5px;color:#f3ead8">${esc(zh ? h.name_zh : h.name)} <span class="badge">Lv.${curLv} → ${curLv + 1}</span></div>
                <div style="font-size:11px;color:#93c5fd;margin-top:3px">
                  +${h.chips_per_lv} ${zh ? "估价" : "Appraisal"} · +${h.mult_per_lv} ${zh ? "热度" : "Hype"}
                </div>
              </div>
              <button class="btn sec sm" data-buy-up="${up.hand_id}" ${canBuy ? "" : "disabled"}>
                ${up.sold ? (zh ? "已升级" : "Upgraded") : `$${up.cost}`}
              </button>
            </div>`;
        }).join("")}
      </div>

      <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <span style="font-size:11.5px;color:var(--muted)">
          ${zh ? "每留存 $5 下站产生 $1 利息（封顶 $5）" : "Every $5 saved earns +$1 interest (max $5)"}
        </span>
        <button class="btn" id="btnNextAnte" style="min-width:200px">
          ${run.ante >= 6
            ? (zh ? `进入无尽第 ${run.ante + 1} 站 →` : `Enter Endless Tour ${run.ante + 1} →`)
            : (zh ? `启程前往第 ${run.ante + 1} 站 →` : `Advance to Tour ${run.ante + 1} →`)}
        </button>
      </div>
    </div>`;
}

function renderGameOverPanel(run, zh) {
  return `
    <div class="panel" style="text-align:center;padding:28px 18px;border-color:rgba(201,162,75,.45)">
      <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#fca5a5;font-weight:800">
        ${run.is_daily ? (zh ? `每日特展 · ${run.daily_day}` : `DAILY EXHIBIT · ${run.daily_day}`) : (zh ? "WORLD TOUR COMPLETE" : "WORLD TOUR ENDED")}
      </div>
      <h2 style="margin:6px 0;color:#f3ead8">${zh ? "午夜闭馆 · 本轮世界巡展止步" : "Gallery Closed · Tour Ended"}</h2>
      <p style="font-size:13px;color:var(--muted);margin:4px 0 16px">
        ${zh
          ? `止步于第 ${run.ante} 站（本关 ${run.stage_score.toLocaleString()} / ${run.target_score.toLocaleString()}）· 巡展累计总分 ${run.run_score.toLocaleString()}`
          : `Reached Tour ${run.ante} (${run.stage_score.toLocaleString()} / ${run.target_score.toLocaleString()}) · Total ${run.run_score.toLocaleString()}`}
      </p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        <button class="btn" id="btnRetrySameDeck">${zh ? "再来一局" : "Play Again"}</button>
        <button class="btn blue" id="btnShareTourPoster">${zh ? "导出 3:4 巡展战报 (PNG)" : "Export 3:4 Tour Poster"}</button>
        <button class="btn sec" id="btnBackToDecks">${zh ? "切换牌组" : "Switch Deck"}</button>
      </div>
    </div>`;
}

async function runScoreAnimation(root, playRes, zh) {
  const chipsEl = root.querySelector("#tourAppraisalVal");
  const multEl = root.querySelector("#tourHypeVal");
  const previewEl = root.querySelector("#tourPreviewText");
  if (!chipsEl || !multEl || !playRes?.steps?.length) return;

  let tick = 0;
  for (const st of playRes.steps) {
    chipsEl.textContent = String(Math.round(st.chips));
    multEl.textContent = String(st.mult);
    if (st.kind === "hand_base") {
      if (previewEl) previewEl.textContent = `${zh ? st.label_zh : st.label_en} · ${Math.round(st.chips)} × ${st.mult}`;
      playScoreTick(tick++, false);
    } else if (st.kind === "card_score" || st.kind === "card_retrigger") {
      const cardEl = root.querySelector(`[data-bal-card="${st.iid}"]`);
      if (cardEl) {
        cardEl.classList.remove("bal-pop");
        void cardEl.offsetWidth;
        cardEl.classList.add("bal-pop");
      }
      const bits = [];
      if (st.add_chips) bits.push(`+${st.add_chips}`);
      if (st.add_mult) bits.push(`+${st.add_mult}${zh ? "热" : "H"}`);
      if (st.mul_mult) bits.push(`×${st.mul_mult}`);
      if (previewEl) previewEl.textContent = `${bits.join(" · ")}`;
      playScoreTick(tick++, Boolean(st.mul_mult));
    } else if (st.kind === "joker") {
      const jkEl = root.querySelector(`[data-inspect-relic="${st.joker_id}"]`);
      if (jkEl) {
        jkEl.classList.remove("bal-pop");
        void jkEl.offsetWidth;
        jkEl.classList.add("bal-pop");
      }
      const bits = [];
      if (st.add_chips) bits.push(`+${st.add_chips}`);
      if (st.add_mult) bits.push(`+${st.add_mult}`);
      if (st.mul_mult) bits.push(`×${st.mul_mult}`);
      if (previewEl) previewEl.textContent = `${zh ? st.name_zh : st.name_en}: ${bits.join(" ")}`;
      playScoreTick(tick++, Boolean(st.mul_mult));
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (previewEl) {
    previewEl.innerHTML = `<strong style="color:var(--gold)">${zh ? "本手展出得分" : "HAND SCORE"}: +${playRes.total_score.toLocaleString()}</strong>`;
  }
  playBigScore();
  await new Promise((r) => setTimeout(r, 340));
}

export async function renderBalatroView(root, ctx) {
  const zh = ctx.lang === "zh";
  if (!state.loaded) {
    root.innerHTML = `<div class="panel" style="text-align:center;padding:30px;color:var(--muted)">${zh ? "正在布置世界巡展展厅…" : "Preparing World Tour gallery…"}</div>`;
    const res = await apiGet("/api/v1/balatro");
    if (!res.ok) {
      root.innerHTML = `<div class="panel" style="color:#fca5a5">${esc(res.data.error || "Load failed")}</div>`;
      return;
    }
    state.loaded = true;
    state.config = res.data.config;
    state.run = res.data.run;
    state.stats = res.data.stats;
    if (res.data.profile) ctx.setProfile(res.data.profile);
  }

  const run = state.run;
  if (!run || state.minimizedTable) {
    renderDeckSelectLobby(root, ctx);
    return;
  }

  // 非对局态（商店 / 结算）恢复自然滚动
  if (run.status !== "playing") {
    document.body.classList.remove("tour-table-active");
    root.innerHTML = run.status === "shop" ? renderShopPanel(run, zh) : renderGameOverPanel(run, zh);

    root.querySelector("#btnBalGuideIn")?.addEventListener("click", () => openHandGuideModal(ctx));
    root.querySelector("#btnBalAbandon")?.addEventListener("click", async () => {
      if (state.busy) return;
      state.busy = true;
      const res = await apiPost("/api/v1/balatro", { action: "abandon" });
      state.busy = false;
      if (res.ok) {
        state.run = null;
        state.stats = res.data.stats;
        state.selected = [];
        ctx.setProfile(res.data.profile);
        renderBalatroView(root, ctx);
      }
    });
    root.querySelectorAll("[data-inspect-relic]").forEach((btn) => {
      btn.onclick = () => {
        const relic = (run.jokers || []).find((j) => j.id === btn.dataset.inspectRelic);
        if (!relic) return;
        openRelicInspectModal(relic, ctx, async (jid) => {
          if (state.busy) return;
          state.busy = true;
          const r = await apiPost("/api/v1/balatro", { action: "sell_joker", joker_id: jid });
          state.busy = false;
          if (!r.ok) return ctx.toast(r.data.error || "Sell failed");
          state.run = r.data.run;
          ctx.toast(zh ? "已出售圣物" : "Relic sold");
          renderBalatroView(root, ctx);
        });
      };
    });

    if (run.status === "shop") {
      root.querySelector("#btnDismissShopCoach")?.addEventListener("click", () => {
        writePref(PREF_SHOP_COACH, "1");
        renderBalatroView(root, ctx);
      });
      root.querySelectorAll("[data-buy-joker]").forEach((btn) => {
        btn.onclick = async () => {
          if (state.busy) return;
          state.busy = true;
          const res = await apiPost("/api/v1/balatro", { action: "buy_joker", joker_id: btn.dataset.buyJoker });
          state.busy = false;
          if (!res.ok) return ctx.toast(res.data.error || "Buy failed");
          state.run = res.data.run;
          playCardFlip(3);
          ctx.toast(zh ? "策展圣物已上架" : "Relic equipped");
          renderBalatroView(root, ctx);
        };
      });
      root.querySelectorAll("[data-buy-up]").forEach((btn) => {
        btn.onclick = async () => {
          if (state.busy) return;
          state.busy = true;
          const res = await apiPost("/api/v1/balatro", { action: "buy_upgrade", hand_id: btn.dataset.buyUp });
          state.busy = false;
          if (!res.ok) return ctx.toast(res.data.error || "Upgrade failed");
          state.run = res.data.run;
          playBigScore();
          ctx.toast(zh ? "牌型估价与热度已提升" : "Hand recipe upgraded");
          renderBalatroView(root, ctx);
        };
      });
      root.querySelector("#btnRerollShop")?.addEventListener("click", async () => {
        if (state.busy) return;
        state.busy = true;
        const res = await apiPost("/api/v1/balatro", { action: "reroll_shop" });
        state.busy = false;
        if (!res.ok) return ctx.toast(res.data.error || "Reroll failed");
        state.run = res.data.run;
        renderBalatroView(root, ctx);
      });
      root.querySelector("#btnNextAnte")?.addEventListener("click", async () => {
        if (state.busy) return;
        state.busy = true;
        const res = await apiPost("/api/v1/balatro", { action: "next_ante" });
        state.busy = false;
        if (!res.ok) return ctx.toast(res.data.error || "Next stage failed");
        state.run = res.data.run;
        state.selected = [];
        state.lastPlay = null;
        playCardFlip(2);
        renderBalatroView(root, ctx);
      });
    } else {
      root.querySelector("#btnRetrySameDeck")?.addEventListener("click", async () => {
        if (state.busy) return;
        state.busy = true;
        const payload = run.is_daily ? { mode: "daily" } : { deck_id: run.deck_id };
        const res = await apiPost("/api/v1/balatro", { action: "start", ...payload });
        state.busy = false;
        if (!res.ok) return ctx.toast(res.data.error || "Restart failed");
        state.run = res.data.run;
        state.stats = res.data.stats;
        state.selected = [];
        ctx.track?.("run_start", run.is_daily ? "world_tour_daily" : "world_tour", { replay: true });
        ctx.setProfile(res.data.profile);
        renderBalatroView(root, ctx);
      });
      root.querySelector("#btnShareTourPoster")?.addEventListener("click", async () => {
        const mod = await import("./share_studio.js");
        mod.openWorldTourPosterModal(run, state.lastPlay, ctx);
      });
      root.querySelector("#btnBackToDecks")?.addEventListener("click", async () => {
        await apiPost("/api/v1/balatro", { action: "abandon" });
        state.run = null;
        renderBalatroView(root, ctx);
      });
    }
    return;
  }

  // ===== 对局中：严格锁定 100dvh 五段式单屏零翻页博物馆牌桌 =====
  document.body.classList.add("tour-table-active");

  const handMap = new Map((run.hand_cards || []).map((c) => [c.iid, c]));
  state.selected = state.selected.filter((id) => handMap.has(id));
  const selectedCards = state.selected.map((id) => handMap.get(id)).filter(Boolean);
  const preview = previewCurioHand(selectedCards, run.hand_levels, run, ctx.lang);
  const resonantMap = computeResonantMap(run.hand_cards || [], selectedCards, zh);
  const sortedHand = sortHandCards(run.hand_cards || []);
  const coachActive = readPref(PREF_TABLE_COACH) !== "1";
  const coachCombo = coachActive && !state.hasPlayedOnce && !selectedCards.length
    ? findCoachStarterCombo(sortedHand, zh)
    : null;
  const pct = Math.min(100, Math.round((run.stage_score / Math.max(1, run.target_score)) * 100));
  const maxRelics = state.config?.max_jokers || 5;
  const cols = sortedHand.length > 8 ? 5 : 4;

  const previewHtml = (() => {
    if (preview) {
      const coachStep2 = coachActive && !state.hasPlayedOnce
        ? `<span class="tour-coach-tag">${zh ? "点右下展出→" : "Tap Exhibit →"}</span>`
        : "";
      return `<strong style="color:var(--gold)">${esc(zh ? preview.def.name_zh : preview.def.name)}</strong> <span class="tour-preview-est">${preview.estTotal.toLocaleString()}</span> <span class="tour-preview-reason">${esc(preview.reason)}</span> ${coachStep2}`;
    }
    if (coachCombo) {
      return `<span class="tour-coach-inline">${esc(coachCombo.tip)}</span>`;
    }
    if (coachActive && state.hasPlayedOnce) {
      return `<span class="tour-coach-inline">${zh
        ? `新手 3/3：打满顶部 ${run.target_score.toLocaleString()} 分即可进【策展商店】买圣物加倍！`
        : `Step 3/3: Hit ${run.target_score.toLocaleString()} pts to enter the Curator Shop & buy Relics!`}</span>`;
    }
    return `<span style="color:var(--muted)">${run.boss ? esc(zh ? `本关限制：${run.boss.desc_zh}` : `Rule: ${run.boss.desc_en}`) : (zh ? "点选 1–5 张馆藏凑牌型（关联牌将自动亮金边）" : "Pick 1–5 artifacts (matching cards glow gold)")}</span>`;
  })();

  root.innerHTML = `
    <div class="tour-table-shell">
      <!-- 1. 顶部紧凑 HUD (12%) -->
      <header class="tour-hud">
        <button type="button" class="tour-exit-btn" id="btnTourExit" title="${zh ? "暂离牌桌（进度自动保留）" : "Pause to lobby (progress saved)"}">✕</button>
        <div class="tour-stage-meta">
          <div class="tour-stage-top">
            <span class="tour-stage-pill">${run.is_daily ? (zh ? "特展" : "DAILY") : (zh ? `巡展 ${run.ante}/6` : `Tour ${run.ante}/6`)}</span>
            <span class="tour-score-nums"><strong>${run.stage_score.toLocaleString()}</strong> / ${run.target_score.toLocaleString()}</span>
            <span class="tour-gold-pill">$${run.money}</span>
          </div>
          <div class="tour-progress-track">
            <div class="tour-progress-fill" style="width:${pct}%"></div>
          </div>
        </div>
        <div class="tour-plaque" title="${zh ? "本手得分 = 馆藏估价 × 策展热度" : "Hand Score = Appraisal × Hype"}">
          <div class="tour-plaque-lbl">${zh ? "估价 × 热度" : "VAL × HYPE"}</div>
          <div class="tour-plaque-nums">
            <span class="tour-plaque-val" id="tourAppraisalVal">${preview ? preview.estChips : 0}</span>
            <span class="tour-plaque-x">×</span>
            <span class="tour-plaque-hype" id="tourHypeVal">${preview ? preview.estMult : 0}</span>
          </div>
        </div>
        <div class="tour-counters">
          <span class="tour-cnt-play" title="${zh ? "剩余展出次数" : "Hands Left"}">${zh ? "出" : "H"}${run.hands_left}</span>
          <span class="tour-cnt-disc" title="${zh ? "剩余弃牌次数" : "Discards Left"}">${zh ? "弃" : "D"}${run.discards_left}</span>
        </div>
      </header>

      <!-- 2. 圣物槽条 + 牌型表 + 快捷玩法问号 (13%) -->
      <section class="tour-relic-row">
        <div class="tour-relic-strip">
          ${Array.from({ length: maxRelics }, (_, i) => {
            const r = (run.jokers || [])[i];
            if (!r) return `<div class="tour-relic-slot empty" title="${zh ? "空圣物槽（过关商店购入）" : "Empty Relic Slot"}">+</div>`;
            return `<button type="button" class="tour-relic-slot filled kind-${r.kind}" data-inspect-relic="${r.id}" title="${esc(zh ? `${r.name_zh}：${r.desc_zh}` : `${r.name}: ${r.desc}`)}">
              <span class="tour-relic-short">${esc((zh ? r.name_zh : r.name).slice(0, 6))}</span>
            </button>`;
          }).join("")}
        </div>
        <button type="button" class="tour-help-btn" id="btnTourHelpIn" title="${zh ? "15 秒玩法速查" : "15s How to Play"}">?</button>
        <button type="button" class="tour-guide-btn" id="btnBalGuideIn">${zh ? "牌型表" : "Hands"}</button>
      </section>

      <!-- 3. 2×4 全 8 张紧凑手牌矩阵 (52%) -->
      <section class="tour-hand-grid" style="--tour-cols:${cols}">
        ${sortedHand.map((c) => {
          const selIdx = state.selected.indexOf(c.iid);
          const isSel = selIdx >= 0;
          const resInfo = !isSel ? resonantMap.get(c.iid) : null;
          const isCoachHint = Boolean(!isSel && coachCombo && coachCombo.iids.has(c.iid));
          const era = ERA_BADGES[c.era] || ERA_BADGES[0];
          const displayTitle = formatCardTitle(c, ctx.lang);
          const wingTag = shortWing(c.department, zh);
          const dimTag = fmtCm(c.max_dim_cm);
          return `
            <div class="tour-card tier-${c.tier} ${isSel ? "is-selected" : ""} ${resInfo ? "is-resonant" : ""} ${isCoachHint ? "is-coach-hint" : ""} ${slabClass(c.slab)}" data-bal-card="${c.iid}" role="button" tabindex="0">
              <div class="tour-card-top">
                <span class="tour-pip wing">${esc(wingTag)}</span>
                <span class="tour-pip era ${era.cls}">${zh ? era.zh : era.en}</span>
              </div>
              <div class="tour-card-art">
                <img src="${esc(c.img_url)}" alt="${esc(displayTitle)}" loading="eager" />
                ${isSel ? `<span class="tour-sel-num">${selIdx + 1}</span>` : ""}
                ${resInfo ? `<span class="tour-res-tag kind-${resInfo.kind}">${esc(resInfo.label)}</span>` : ""}
                ${!resInfo && isCoachHint ? `<span class="tour-res-tag kind-coach">${zh ? "推荐点选" : "Tap"}</span>` : ""}
                <button type="button" class="tour-info-btn" data-dossier-card="${c.iid}" aria-label="Dossier">i</button>
              </div>
              <div class="tour-card-foot">
                <div class="tour-card-title">${esc(displayTitle)}</div>
                <div class="tour-card-sub">
                  <span>${esc(dimTag)}</span>
                  <span class="tour-tier-dot tier-${c.tier}">${c.tier}</span>
                </div>
              </div>
            </div>`;
        }).join("")}
      </section>

      <!-- 4. 牌型实时预览与排序条 (10%) -->
      <section class="tour-preview-bar ${coachActive ? "has-coach" : ""}">
        <div class="tour-preview-left" id="tourPreviewText">
          ${previewHtml}
        </div>
        <div class="tour-sort-group">
          ${coachActive ? `<button type="button" class="tour-sort-btn tour-coach-skip" id="btnDismissTableCoach" title="${zh ? "关闭新手提示" : "Dismiss tutorial hints"}">${zh ? "懂了" : "Skip"}</button>` : ""}
          ${[
            ["dept", zh ? "馆" : "Wing"],
            ["era", zh ? "纪" : "Era"],
            ["size", zh ? "尺" : "Size"],
          ].map(([k, lbl]) => `<button type="button" class="tour-sort-btn ${state.sortBy === k ? "active" : ""}" data-bal-sort="${k}">${lbl}</button>`).join("")}
          ${state.selected.length ? `<button type="button" class="tour-sort-btn" id="btnBalClear">${zh ? "清" : "×"}</button>` : ""}
        </div>
      </section>

      <!-- 5. 底部大拇指操作坞 (13%) -->
      <footer class="tour-dock">
        <button type="button" class="btn red tour-dock-btn" id="btnBalDiscard" ${state.selected.length < 1 || run.discards_left <= 0 || state.busy ? "disabled" : ""}>
          ${zh ? `弃牌换牌 (${run.discards_left})` : `Discard (${run.discards_left})`}
        </button>
        <button type="button" class="btn tour-dock-btn primary ${coachActive && !state.hasPlayedOnce && state.selected.length > 0 ? "is-coach-cta" : ""}" id="btnBalPlay" ${state.selected.length < 1 || state.busy ? "disabled" : ""}>
          ${zh ? `展出计分 (${state.selected.length}/5)` : `Exhibit (${state.selected.length}/5)`}
        </button>
      </footer>
    </div>`;

  // 绑定单屏牌桌交互
  root.querySelector("#btnTourExit").onclick = () => {
    state.minimizedTable = true;
    document.body.classList.remove("tour-table-active");
    renderBalatroView(root, ctx);
  };
  root.querySelector("#btnTourHelpIn").onclick = () => openHowToPlayModal(root, ctx);
  root.querySelector("#btnBalGuideIn").onclick = () => openHandGuideModal(ctx);
  root.querySelector("#btnDismissTableCoach")?.addEventListener("click", () => {
    writePref(PREF_TABLE_COACH, "1");
    renderBalatroView(root, ctx);
  });

  root.querySelectorAll("[data-inspect-relic]").forEach((btn) => {
    btn.onclick = () => {
      const relic = (run.jokers || []).find((j) => j.id === btn.dataset.inspectRelic);
      if (!relic) return;
      openRelicInspectModal(relic, ctx, async (jid) => {
        if (state.busy) return;
        state.busy = true;
        const r = await apiPost("/api/v1/balatro", { action: "sell_joker", joker_id: jid });
        state.busy = false;
        if (!r.ok) return ctx.toast(r.data.error || "Sell failed");
        state.run = r.data.run;
        ctx.toast(zh ? "已出售圣物" : "Relic sold");
        renderBalatroView(root, ctx);
      });
    };
  });

  root.querySelectorAll("[data-bal-sort]").forEach((b) => {
    b.onclick = () => {
      state.sortBy = b.dataset.balSort;
      renderBalatroView(root, ctx);
    };
  });

  root.querySelectorAll("[data-dossier-card]").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const card = handMap.get(Number(btn.dataset.dossierCard));
      if (card) openArtifactDossierModal(card, ctx);
    };
  });

  root.querySelectorAll("[data-bal-card]").forEach((cardEl) => {
    cardEl.onclick = () => {
      if (state.busy) return;
      const iid = Number(cardEl.dataset.balCard);
      const idx = state.selected.indexOf(iid);
      if (idx >= 0) {
        state.selected.splice(idx, 1);
      } else {
        if (state.selected.length >= 5) {
          ctx.toast(zh ? "每手最多选择 5 张馆藏" : "Max 5 artifacts per hand");
          return;
        }
        state.selected.push(iid);
        playCardFlip(1);
      }
      renderBalatroView(root, ctx);
    };
  });

  root.querySelector("#btnBalClear")?.addEventListener("click", () => {
    state.selected = [];
    renderBalatroView(root, ctx);
  });

  const playBtn = root.querySelector("#btnBalPlay");
  playBtn.onclick = async () => {
    if (state.busy || state.selected.length < 1) return;
    state.busy = true;
    playBtn.disabled = true;
    const res = await apiPost("/api/v1/balatro", { action: "play", iids: state.selected });
    if (!res.ok) {
      state.busy = false;
      playBtn.disabled = false;
      return ctx.toast(res.data.error || "Play failed");
    }
    if (res.data.play_result) {
      await runScoreAnimation(root, res.data.play_result, zh);
    }
    state.lastPlay = res.data.play_result || null;
    state.hasPlayedOnce = true;
    state.run = res.data.run;
    state.stats = res.data.stats;
    state.selected = [];
    state.busy = false;
    ctx.setProfile(res.data.profile);
    if (state.run?.status === "shop") {
      // 成功打满第 1 站进商店，自动完成牌桌新手提示并衔接商店 Step 3 引导
      writePref(PREF_TABLE_COACH, "1");
      playJackpot(Boolean(state.run.last_clear_payout?.cleared_main));
      if (state.run.last_clear_payout?.cleared_main) {
        ctx.track?.("run_complete", state.run.is_daily ? "world_tour_daily" : "world_tour", { outcome: "clear", score: state.run.run_score });
      }
    } else if (state.run?.status === "gameover") {
      ctx.track?.("run_complete", state.run.is_daily ? "world_tour_daily" : "world_tour", { outcome: "gameover", ante: state.run.ante, score: state.run.run_score });
    }
    renderBalatroView(root, ctx);
  };

  const discBtn = root.querySelector("#btnBalDiscard");
  discBtn.onclick = async () => {
    if (state.busy || state.selected.length < 1) return;
    state.busy = true;
    const res = await apiPost("/api/v1/balatro", { action: "discard", iids: state.selected });
    state.busy = false;
    if (!res.ok) return ctx.toast(res.data.error || "Discard failed");
    state.run = res.data.run;
    state.selected = [];
    playCardFlip(0);
    renderBalatroView(root, ctx);
  };
}
