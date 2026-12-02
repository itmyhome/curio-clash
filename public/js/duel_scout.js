// 盲斗战术参谋引擎（纯前端推理：卡面定位标签 + 实时体型/10倍修脚克制预测 + 对手威胁侦察与 Ban 推荐 + 3卡羁绊配对高亮）
import { L, esc } from "./i18n.js";

/**
 * 根据文物真实物理尺寸与年代生成一眼看懂的战斗定位标签
 */
export function getCardArchetype(c, lang = "zh") {
  const zh = lang === "zh";
  const ancient = Number(c.year) < 0;
  if (c.size_cls === 2) {
    return {
      icon: "🛡️",
      label: zh ? (ancient ? "上古巨坦" : "重装巨坦") : (ancient ? "Ancient Tank" : "Heavy Tank"),
      color: "#93c5fd",
    };
  }
  if (c.size_cls === 0) {
    return {
      icon: "🗡️",
      label: zh ? (ancient ? "上古刺客" : "暴击刺客") : (ancient ? "Ancient Assassin" : "Crit Assassin"),
      color: "#f59e0b",
    };
  }
  return {
    icon: "⚖️",
    label: zh ? (ancient ? "上古重击" : "均衡重击") : (ancient ? "Ancient Bruiser" : "Steady Bruiser"),
    color: "#c4b5fd",
  };
}

/**
 * 计算「我方卡 vs 对手卡」的真实体型克制与 10 倍钻缝修脚关系
 * 返回：{ code: 'ankle_win'|'win'|'even'|'lose'|'ankle_lose', badge, shortBadge, score }
 */
export function evaluatePairMatchup(myCard, oppCard, lang = "zh") {
  const zh = lang === "zh";
  const myDim = Math.max(0.1, Number(myCard.max_dim_cm) || 20);
  const oppDim = Math.max(0.1, Number(oppCard.max_dim_cm) || 20);

  // 1. 10 倍修脚反杀判定（掌心件 <15cm 遇上 >=10 倍大块头）
  if (myCard.size_cls === 0 && oppDim >= myDim * 10) {
    const ratio = Math.round(oppDim / myDim);
    return {
      code: "ankle_win",
      badge: zh ? `🦶 ${ratio}倍修脚反杀!` : `🦶 ${ratio}× Ankle-Breaker!`,
      shortBadge: zh ? "🦶 修脚克制" : "🦶 Ankle Win",
      score: 2,
    };
  }
  if (oppCard.size_cls === 0 && myDim >= oppDim * 10) {
    const ratio = Math.round(myDim / oppDim);
    return {
      code: "ankle_lose",
      badge: zh ? `⚠️ 小心被${ratio}倍修脚!` : `⚠️ ${ratio}× Ankle Danger!`,
      shortBadge: zh ? "⚠️ 怕修脚" : "⚠️ Ankle Risk",
      score: -2,
    };
  }

  // 2. 常规体型三角：巨物(2) > 中型(1) > 掌心(0)
  if (myCard.size_cls === 2 && oppCard.size_cls === 1) {
    return { code: "win", badge: zh ? "✅ 体型压制" : "✅ Size Adv", shortBadge: zh ? "✅ 优势" : "✅ Adv", score: 1 };
  }
  if (myCard.size_cls === 1 && oppCard.size_cls === 0) {
    return { code: "win", badge: zh ? "✅ 稳健克掌心" : "✅ Swats Palm", shortBadge: zh ? "✅ 优势" : "✅ Adv", score: 1 };
  }
  if (myCard.size_cls === 1 && oppCard.size_cls === 2) {
    return { code: "lose", badge: zh ? "❌ 被巨物压制" : "❌ Giant Adv", shortBadge: zh ? "❌ 劣势" : "❌ Disadv", score: -1 };
  }
  if (myCard.size_cls === 0 && oppCard.size_cls === 1) {
    return { code: "lose", badge: zh ? "❌ 被中型克制" : "❌ Mid Swats", shortBadge: zh ? "❌ 劣势" : "❌ Disadv", score: -1 };
  }
  if (myCard.size_cls === 2 && oppCard.size_cls === 0) {
    // 巨物打非 10 倍差掌心：血量占优但需防暴击
    return { code: "win", badge: zh ? "✅ 血厚占优" : "✅ Bulk Adv", shortBadge: zh ? "✅ 略优" : "✅ Slight Adv", score: 0.5 };
  }
  if (myCard.size_cls === 0 && oppCard.size_cls === 2) {
    return { code: "lose", badge: zh ? "⚡ 靠暴击博弈" : "⚡ Crit Gamble", shortBadge: zh ? "⚡ 博暴击" : "⚡ Crit", score: -0.5 };
  }

  // 3. 同体型：年代越古越占优
  const yearDiff = (Number(oppCard.year) || 1500) - (Number(myCard.year) || 1500);
  if (yearDiff >= 400) {
    return { code: "win", badge: zh ? "✅ 更古老高攻" : "✅ Older ATK+", shortBadge: zh ? "✅ 更古老" : "✅ Older", score: 0.6 };
  }
  if (yearDiff <= -400) {
    return { code: "lose", badge: zh ? "⏳ 对方更古老" : "⏳ Opp Older", shortBadge: zh ? "⏳ 较年轻" : "⏳ Newer", score: -0.6 };
  }
  return { code: "even", badge: zh ? "⚖️ 势均力敌" : "⚖️ Even Match", shortBadge: zh ? "⚖️ 五五开" : "⚖️ Even", score: 0 };
}

/**
 * 侦察对手 5 张牌的公开威胁度（只基于公开信息：尺寸、年代、词条高亮、同馆部门），找出最值得 Ban 的 1 号威胁！
 */
export function scoreOpponentThreats(botHand, myPlayable, lang = "zh") {
  const zh = lang === "zh";
  const deptCounts = {};
  for (const c of botHand) deptCounts[c.department] = (deptCounts[c.department] || 0) + 1;

  const list = botHand.map((opp) => {
    let score = 0;
    const reasons = [];

    // 检查是否触发 10 倍修脚专杀我方巨物
    let ankleKills = 0;
    let maxRatio = 0;
    let beatsCount = 0;
    for (const mine of myPlayable) {
      const m = evaluatePairMatchup(mine, opp, lang);
      if (m.code === "ankle_lose") {
        ankleKills++;
        maxRatio = Math.max(maxRatio, Math.round((Number(mine.max_dim_cm) || 60) / Math.max(0.1, Number(opp.max_dim_cm) || 1)));
      } else if (m.score < 0) {
        beatsCount++;
      }
    }
    if (ankleKills > 0) {
      score += 48 + ankleKills * 12;
      reasons.push(zh ? `🦶 ${maxRatio}倍修脚专杀你巨物` : `🦶 ${maxRatio}× Ankle-Breaker vs your Giant`);
    }
    if (beatsCount >= 2) {
      score += beatsCount * 14;
      reasons.push(zh ? `⚔️ 体型克你 ${beatsCount} 张卡` : `⚔️ Counters ${beatsCount} of your cards`);
    }

    // 命中展台增益词条
    const buffs = (opp.mod_hl || []).filter((h) => h === "buff").length;
    const pens = (opp.mod_hl || []).filter((h) => h === "penalty").length;
    if (buffs > 0) {
      score += buffs * 24;
      reasons.push(zh ? `✦ 命中 ${buffs} 条展台增益` : `✦ ${buffs} Exhibit Buff(s)`);
    }
    score -= pens * 16;

    // 公元前古物高攻击力
    if (Number(opp.year) < 0) {
      score += 15;
      reasons.push(zh ? "🔥 公元前高攻" : "🔥 BCE High ATK");
    }

    // 同馆部门羁绊威胁
    if ((deptCounts[opp.department] || 0) >= 2) {
      score += 12;
      reasons.push(zh ? "🏛️ 同馆羁绊核心" : "🏛️ Wing Synergy Pair");
    }

    return {
      iid: opp.iid,
      card: opp,
      score,
      reasons: reasons.slice(0, 2),
      isTopBan: false,
    };
  });

  const sorted = [...list].sort((a, b) => b.score - a.score);
  if (sorted.length && sorted[0].score > 10) {
    sorted[0].isTopBan = true;
  }
  const map = new Map(list.map((x) => [x.iid, x]));
  return { map, top: sorted[0] || null };
}

/**
 * 评估我方单张卡面对对手当前剩余手牌的整体胜面（用于选先锋与变阵直观提示）
 */
export function scoreMyCardSpread(myCard, oppActiveCards, boutSlot = 1, lang = "zh") {
  const zh = lang === "zh";
  let wins = 0;
  let ankleRisks = 0;
  let totalScore = 0;
  for (const opp of oppActiveCards) {
    const m = evaluatePairMatchup(myCard, opp, lang);
    if (m.score >= 0.6) wins++;
    if (m.code === "ankle_lose") ankleRisks++;
    totalScore += m.score * 10;
  }
  const hl = (myCard.mod_hl || [])[boutSlot - 1];
  if (hl === "buff") totalScore += 18;
  if (hl === "penalty") totalScore -= 18;

  let pillText = "";
  let pillCls = "even";
  if (ankleRisks > 0) {
    pillText = zh ? `⚠️ 怕对面 ${ankleRisks} 张修脚` : `⚠️ ${ankleRisks} Ankle Risk`;
    pillCls = "danger";
  } else if (wins >= Math.max(2, Math.ceil(oppActiveCards.length / 2))) {
    pillText = zh ? `🔥 压制对手 ${wins}/${oppActiveCards.length} 张` : `🔥 Beats ${wins}/${oppActiveCards.length}`;
    pillCls = "good";
  } else if (wins >= 1) {
    pillText = zh ? `✅ 克制 ${wins} 张` : `✅ Beats ${wins}`;
    pillCls = "ok";
  } else {
    pillText = zh ? "⚖️ 均衡对位" : "⚖️ Balanced";
    pillCls = "even";
  }

  return { wins, ankleRisks, totalScore, pillText, pillCls, hasBoutBuff: hl === "buff" };
}

/**
 * 生成一句话「💡 策展军师建议」HTML（把复杂机制翻译成当下最直白的一步操作建议）
 */
export function buildAct1AdvisorHtml(botHand, myPlayable, banOppIid, bout1Iid, threatInfo, lang = "zh") {
  const zh = lang === "zh";
  if (banOppIid === null) {
    const top = threatInfo.top;
    if (top && top.reasons.length) {
      return zh
        ? `<strong>💡 策展军师（第 1 步 Ban 牌建议）：</strong>对手的 <strong>《${esc(top.card.short_title)}》</strong>（${top.reasons.join(" · ")}）威胁最大——强烈建议先点它 <strong>Ban 掉</strong>！`
        : `<strong>💡 Tactical Scout (Step 1 · Ban):</strong> Opponent's <strong>"${esc(top.card.short_title)}"</strong> (${top.reasons.join(" · ")}) is the biggest threat — recommended BAN!`;
    }
    return zh
      ? `<strong>💡 策展军师：</strong>优先 Ban 掉对手<strong>命中展台增益（✦）</strong>或<strong>公元前古老高攻 / 迷你修脚卡</strong>，拆散对方节奏！`
      : `<strong>💡 Tactical Scout:</strong> Ban an opponent card with Exhibit Buffs (✦), ancient BCE attack, or 10× palm Ankle-Breaker risk!`;
  }

  const oppRem = botHand.filter((c) => c.iid !== banOppIid);
  const ranked = myPlayable
    .map((c) => ({ card: c, spread: scoreMyCardSpread(c, oppRem, 1, lang) }))
    .sort((a, b) => b.spread.totalScore - a.spread.totalScore);
  const best = ranked[0];

  if (bout1Iid === null && best) {
    const why = best.spread.hasBoutBuff
      ? (zh ? "命中第 1 场展台增益✦ 且 " : "matches Bout 1 buff ✦ & ")
      : "";
    return zh
      ? `<strong>💡 策展军师（第 2 步派先锋）：</strong>Ban 完后，推荐派你的 <strong>《${esc(best.card.short_title)}》</strong>（${why}${best.spread.pillText}，❤️${best.card.hp} / ⚔️${best.card.atk}）打第 1 场先锋！鼠标悬停我方任意卡可看实时克制。`
      : `<strong>💡 Tactical Scout (Step 2 · Vanguard):</strong> After your Ban, <strong>"${esc(best.card.short_title)}"</strong> (${why}${best.spread.pillText}) has the strongest Bout 1 spread. Hover any of your cards to preview matchups!`;
  }

  return zh
    ? `<strong>✅ 阵型已锁定！</strong>点击右下角 <strong>「⚔️ 先锋开撞」</strong> 观看第 1 场实况激战（暗招建议留到第 2 幕看清局势再翻盘）。`
    : `<strong>✅ Vanguard Ready!</strong> Hit <strong>"Clash Bout 1 Live"</strong> below (saving your Curator Tactic for Act 2 is usually strongest).`;
}

/**
 * Act 2 羁绊配对雷达：判断如果把 candidate 加入 [bout1Card, pickedOneCard]，会立刻点亮哪些 3 卡羁绊！
 */
export function predictAct2SynergiesForCandidate(bout1Card, selected23Cards, candidate, allSynergies) {
  if (!bout1Card || !candidate || !allSynergies?.length) return [];
  const synMap = new Map(allSynergies.map((s) => [s.id, s]));

  const evalTrio = (trio) => {
    const out = [];
    const clsSet = new Set(trio.map((c) => c.size_cls));
    if (clsSet.has(0) && clsSet.has(1) && clsSet.has(2)) out.push(synMap.get("trifecta"));
    const deptCnt = {};
    for (const c of trio) deptCnt[c.department] = (deptCnt[c.department] || 0) + 1;
    if (Object.values(deptCnt).some((n) => n >= 2)) out.push(synMap.get("dept_duo"));
    const bce = trio.filter((c) => c.year < 0).length;
    const c19 = trio.filter((c) => c.year >= 1800 && c.year <= 1900).length;
    if (bce >= 2 || c19 >= 2) out.push(synMap.get("era_echo"));
    if (trio.every((c) => c.max_dim_cm < 30)) out.push(synMap.get("pocket_squad"));
    if (trio.filter((c) => c.max_dim_cm >= 100).length >= 2) out.push(synMap.get("colossus_wall"));
    return out.filter(Boolean).slice(0, 2);
  };

  if (selected23Cards.length === 1 && selected23Cards[0].iid !== candidate.iid) {
    return evalTrio([bout1Card, selected23Cards[0], candidate]);
  }
  return [];
}

export function renderTriangleLegendHtml(lang = "zh") {
  const zh = lang === "zh";
  return `
    <div class="triangle-legend">
      <span><strong>${zh ? "克制速查：" : "Triangle:"}</strong></span>
      <span class="tl-chip">🗿 ${zh ? "巨物(≥60cm)" : "Giant"} ≻ 📦 ${zh ? "中型" : "Mid"} ≻ ✋ ${zh ? "掌心(<15cm)" : "Palm"}</span>
      <span class="tl-chip warn">🦶 ${zh ? "掌心遇 ≥10倍大块头 = 钻缝修脚反杀!" : "Palm vs ≥10× Giant = Ankle-Breaker!"}</span>
      <span class="tl-chip info">⏳ ${zh ? "越古老攻击越高 · 悬停我方卡实时看克制" : "Older = Higher ATK · Hover your card for matchups"}</span>
    </div>`;
}
