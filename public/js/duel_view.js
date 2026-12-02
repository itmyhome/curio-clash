// 第二层 · 深度博弈 2.0 激燃竞技场：两段式自动定位引导 + 街机撞击演出 & 音效 + 持久战斗历史回看 + 战报工作台
import { apiGet, apiPost, attachHoloTilt, boutCombatHintHtml, cardCombatHintHtml, hydrateClientCards, sameSizeAttackLabel, slabClass, slabHeaderHtml } from "./api.js";
import { getSameSizeAttackBonus } from "./card_combat.js";
import { isSfxEnabled, playDodge, playHit, playKO, playTactic, playVictory, toggleSfx } from "./duel_sfx.js";
import {
  buildAct1AdvisorHtml,
  evaluatePairMatchup,
  getCardArchetype,
  predictAct2SynergiesForCandidate,
  renderTriangleLegendHtml,
  scoreMyCardSpread,
  scoreOpponentThreats,
} from "./duel_scout.js";
import { L, deptLabel, esc, sizeBadge, tOf, yearLabel } from "./i18n.js";
import { openFirstDuelOopbuyPrompt } from "./oopbuy_modal.js";
import { mountShareStudio } from "./share_studio.js";
import { renderGauntletView } from "./gauntlet_view.js";
import { joinRoomByCode, renderRoomView, stopRoomPolling } from "./room_view.js";
import { renderBossView } from "./boss_view.js";
import { renderCupView } from "./cup_view.js";

const ACTIVE_DUEL_KEY = "cc_active_duel";
const ACTIVE_DUEL_TTL_MS = 14 * 60 * 1000; // 与服务端 15 分钟 token 有效期对齐

let subTab = "play";      // "play" | "gauntlet" | "room" | "history"
let pendingRoomCode = ""; // 外部 /?room=XXXXXX 深链自动进房码
let deal = null;          // Act 1 发牌数据
let banOppIid = null;
let bout1Iid = null;
let act1Tactic = null;    // null | "glass" | "flash" | "bluff" | "double"

let act1Res = null;       // Act 1 结算结果（含 stage2_token + bout1）
let order23 = [];         // [bout2_iid, bout3_iid]
let act2Tactic = null;    // null | { id, slot: 2 | 3 }

let finalResult = null;   // 终局完整 3 场结果
let activeOwnerId = "";   // 绑定当前用户 ID，防切号串局
let instantReveal = localStorage.getItem("cc_instant") === "1";
let revealSeq = 0;

function persistActiveDuel(ownerId) {
  if (!deal || finalResult) {
    try { sessionStorage.removeItem(ACTIVE_DUEL_KEY); } catch {}
    return;
  }
  activeOwnerId = ownerId || activeOwnerId;
  try {
    sessionStorage.setItem(ACTIVE_DUEL_KEY, JSON.stringify({
      ownerId: activeOwnerId,
      savedAt: Date.now(),
      deal,
      banOppIid,
      bout1Iid,
      act1Tactic,
      act1Res,
      order23,
      act2Tactic,
    }));
  } catch {}
}

function hydratePersistedDuel(ownerId) {
  if (deal && (!ownerId || !activeOwnerId || activeOwnerId === ownerId)) return;
  try {
    const raw = sessionStorage.getItem(ACTIVE_DUEL_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || !saved.deal || Date.now() - Number(saved.savedAt || 0) > ACTIVE_DUEL_TTL_MS) {
      sessionStorage.removeItem(ACTIVE_DUEL_KEY);
      return;
    }
    if (ownerId && saved.ownerId && saved.ownerId !== ownerId) return;
    activeOwnerId = saved.ownerId || ownerId || "";
    deal = saved.deal;
    banOppIid = saved.banOppIid ?? null;
    bout1Iid = saved.bout1Iid ?? null;
    act1Tactic = saved.act1Tactic ?? null;
    act1Res = saved.act1Res ?? null;
    order23 = Array.isArray(saved.order23) ? saved.order23 : [];
    act2Tactic = saved.act2Tactic ?? null;
    finalResult = null;
  } catch {}
}

export function hasActiveDuel(ownerId = "") {
  hydratePersistedDuel(ownerId);
  return Boolean(deal && !finalResult && (!ownerId || !activeOwnerId || activeOwnerId === ownerId));
}

export function resetDuelState() {
  subTab = "play";
  deal = null;
  banOppIid = null;
  bout1Iid = null;
  act1Tactic = null;
  act1Res = null;
  order23 = [];
  act2Tactic = null;
  finalResult = null;
  revealSeq++;
  try { sessionStorage.removeItem(ACTIVE_DUEL_KEY); } catch {}
}

/**
 * 从其他导航页切回「⚔️ 展柜盲斗」时调用：
 * - 若有未打完的对局：原封不动保留并无缝续打（绝不清空！）
 * - 若上一局已结算完毕且玩家去过别的页面再回来：自动回到清爽的匹配大厅准备下一局
 */
export function prepareEnterDuelTab(ownerId = "") {
  hydratePersistedDuel(ownerId);
  if (finalResult) {
    resetDuelState();
  } else if (deal && !finalResult) {
    subTab = "play";
  }
}

function smoothFocus(el, block = "start") {
  if (!el) return;
  requestAnimationFrame(() => {
    try {
      el.scrollIntoView({ behavior: "smooth", block });
    } catch {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
}

function hpColorClass(pct) {
  if (pct <= 30) return "low";
  if (pct <= 60) return "mid";
  return "";
}

function previewSynergies(threeCards) {
  if (!threeCards || threeCards.length !== 3 || !deal?.synergies) return [];
  const map = new Map(deal.synergies.map((s) => [s.id, s]));
  const out = [];
  const clsSet = new Set(threeCards.map((c) => c.size_cls));
  if (clsSet.has(0) && clsSet.has(1) && clsSet.has(2)) out.push(map.get("trifecta"));
  const deptCnt = {};
  for (const c of threeCards) deptCnt[c.department] = (deptCnt[c.department] || 0) + 1;
  if (Object.values(deptCnt).some((n) => n >= 2)) out.push(map.get("dept_duo"));
  const bce = threeCards.filter((c) => c.year < 0).length;
  const c19 = threeCards.filter((c) => c.year >= 1800 && c.year <= 1900).length;
  if (bce >= 2 || c19 >= 2) out.push(map.get("era_echo"));
  if (threeCards.every((c) => c.max_dim_cm < 30)) out.push(map.get("pocket_squad"));
  if (threeCards.filter((c) => c.max_dim_cm >= 100).length >= 2) out.push(map.get("colossus_wall"));
  return out.filter(Boolean).slice(0, 2);
}

const TACTIC_FALLBACK = {
  glass: { icon: "🛡️", zh: "加厚玻璃", en: "Reinforce Glass" },
  flash: { icon: "📸", zh: "闪光偷袭", en: "Flash Photo" },
  bluff: { icon: "🪞", zh: "展台调包", en: "Pedestal Bluff" },
  double: { icon: "🔥", zh: "孤注一掷", en: "Double Stakes" },
};

function tacticBadgeText(tacId, lang) {
  if (!tacId) return "";
  if (deal?.tactics) {
    const tc = deal.tactics.find((x) => x.id === tacId);
    if (tc) return `${tc.icon} ${L(tc, "name", lang)}`;
  }
  const fb = TACTIC_FALLBACK[tacId];
  return fb ? `${fb.icon} ${lang === "zh" ? fb.zh : fb.en}` : tacId;
}

function formatTimeAgo(tsSec, zh) {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - (Number(tsSec) || 0));
  if (diff < 60) return zh ? "刚刚" : "Just now";
  if (diff < 3600) return zh ? `${Math.floor(diff / 60)} 分钟前` : `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return zh ? `${Math.floor(diff / 3600)} 小时前` : `${Math.floor(diff / 3600)}h ago`;
  return zh ? `${Math.floor(diff / 86400)} 天前` : `${Math.floor(diff / 86400)}d ago`;
}

// ---------------------------------------------------------------- 顶部子导航（当前对局 / 战斗历史 + 3 步进度条 + 音效开关）
function renderDuelSubNav(ctx, stepNum = 1) {
  const zh = ctx.lang === "zh";
  const totalDuels = ctx.profile?.total_duels || 0;
  const hasGt = ctx.profile?.gauntlet?.has_active_run;
  const bossLeft = ctx.profile?.boss?.attempts_left || 0;
  const cupLeft = ctx.profile?.cup?.plays_left_today || 0;
  const sCls = (n) => (stepNum > n ? "done" : stepNum === n ? "active" : "");
  return `
    <div class="duel-subnav">
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <button class="chip-btn ${subTab === "play" ? "active" : ""}" id="btnDuelSubPlay">⚔️ ${zh ? "展柜盲斗" : "Blind Duel"}</button>
        <button class="chip-btn ${subTab === "boss" ? "active" : ""}" id="btnDuelSubBoss">👹 ${zh ? "世界Boss" : "World Boss"}${bossLeft > 0 ? ` (${bossLeft})` : ""}</button>
        <button class="chip-btn ${subTab === "gauntlet" ? "active" : ""}" id="btnDuelSubGauntlet">🏰 ${zh ? "7层爬塔" : "7F Gauntlet"}${hasGt ? " · LIVE" : ""}</button>
        <button class="chip-btn ${subTab === "cup" ? "active" : ""}" id="btnDuelSubCup">🏆 ${zh ? "主题杯赛" : "Theme Cup"}${cupLeft > 0 ? ` (${cupLeft})` : ""}</button>
        <button class="chip-btn ${subTab === "room" ? "active" : ""}" id="btnDuelSubRoom">⚡ ${zh ? "6位码约战" : "1v1 Room"}</button>
        <button class="chip-btn ${subTab === "history" ? "active" : ""}" id="btnDuelSubHist">📜 ${zh ? `历史 (${totalDuels})` : `History (${totalDuels})`}</button>
        <button class="chip-btn" id="btnToggleSfx" title="${zh ? "开启/关闭战斗撞击音效" : "Toggle Battle SFX"}">
          ${isSfxEnabled() ? (zh ? "🔊 音效" : "🔊 SFX") : (zh ? "🔇 静音" : "🔇 Mute")}
        </button>
      </div>
      ${subTab === "play" && stepNum > 0 ? `
        <div class="duel-stepper">
          <span class="step-pill ${sCls(1)}">${zh ? "① 盲禁·派先锋" : "1. Ban & Vanguard"}</span>
          <span style="color:var(--muted);font-size:11px">›</span>
          <span class="step-pill ${sCls(2)}">${zh ? "② 第1场交锋·变阵" : "2. Bout 1 & Pivot"}</span>
          <span style="color:var(--muted);font-size:11px">›</span>
          <span class="step-pill ${sCls(3)}">${zh ? "③ 终局激战" : "3. Final Clash"}</span>
        </div>` : ""}
    </div>`;
}

function bindDuelSubNav(root, ctx, rerenderCurrent) {
  const switchTo = (target) => {
    if (subTab === target) return;
    if (subTab === "room") stopRoomPolling();
    subTab = target;
    renderDuelView(root, ctx);
  };
  const bPlay = root.querySelector("#btnDuelSubPlay");
  if (bPlay) bPlay.onclick = () => switchTo("play");
  const bBoss = root.querySelector("#btnDuelSubBoss");
  if (bBoss) bBoss.onclick = () => switchTo("boss");
  const bGt = root.querySelector("#btnDuelSubGauntlet");
  if (bGt) bGt.onclick = () => switchTo("gauntlet");
  const bCup = root.querySelector("#btnDuelSubCup");
  if (bCup) bCup.onclick = () => switchTo("cup");
  const bRoom = root.querySelector("#btnDuelSubRoom");
  if (bRoom) bRoom.onclick = () => switchTo("room");
  const bHist = root.querySelector("#btnDuelSubHist");
  if (bHist) bHist.onclick = () => {
    if (subTab === "room") stopRoomPolling();
    subTab = "history";
    renderHistoryView(root, ctx);
  };
  const bSfx = root.querySelector("#btnToggleSfx");
  if (bSfx) bSfx.onclick = () => {
    toggleSfx();
    if (rerenderCurrent) rerenderCurrent();
  };
}

export function openRoomInDuelTab(code) {
  subTab = "room";
  pendingRoomCode = String(code || "").trim().toUpperCase();
}

// ---------------------------------------------------------------- 战斗特效原语（冲撞 / 冲击波 / 浮动暴击字 / KO 盖章）
function spawnPop(fighterEl, text, cls = "") {
  if (!fighterEl) return;
  const el = document.createElement("div");
  el.className = `pop ${cls}`;
  el.textContent = text;
  fighterEl.appendChild(el);
  setTimeout(() => el.remove(), 780);
}

function spawnImpactRing(fighterEl, isRed = false) {
  if (!fighterEl) return;
  const ring = document.createElement("div");
  ring.className = `impact-ring ${isRed ? "red" : ""}`;
  fighterEl.appendChild(ring);
  setTimeout(() => ring.remove(), 440);
}

function triggerTempClass(el, cls, ms = 240) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), ms);
}

function addKoStamp(fighterEl, won, isMutual, t) {
  if (!fighterEl || fighterEl.querySelector(".ko-stamp")) return;
  const stamp = document.createElement("div");
  stamp.className = `ko-stamp ${won ? "win" : "lose"}`;
  stamp.textContent = won
    ? (isMutual ? t.stampWinMutual : t.stampWin)
    : (isMutual ? t.stampLoseMutual : t.stampLose);
  fighterEl.appendChild(stamp);
}

/**
 * 渲染高燃对撞舞台 HTML（复用于第 1 场实时对撞 & 第 2/3 场终局激战）
 */
function renderProArenaHtml(rd, idx, ctx, { animateStart = false, idPrefix = "v1" } = {}) {
  const zh = ctx.lang === "zh";
  const t = tOf(ctx.lang);
  const sim = rd.sim;
  const who = [sim.modHitA ? t.you : "", sim.modHitB ? t.bot : ""].filter(Boolean).join(t.and);
  const modLine = sim.modNullified
    ? `<div style="font-size:11px;color:var(--red);margin-top:4px">🪞 ${zh ? "展台词条已被调包失效！" : "Modifier nullified!"}</div>`
    : rd.modifier
      ? `<div style="font-size:11px;color:var(--gold);margin-top:4px">${esc(L(rd.modifier, "name", ctx.lang))}: ${who ? t.appliedTo(who) : t.noOne}</div>`
      : "";
  const statusText = sim.endType === "coin_flip"
    ? t.coinFlip(sim.aWins ? t.you : t.bot)
    : sim.isMutualKO
      ? t.mutual(sim.aWins ? t.you : t.bot, sim.hpA, sim.hpB)
      : (sim.aWins ? t.youWin : t.botWins)(sim.roundsPlayed);

  const tacticBannerParts = [];
  if (sim.tacticA) tacticBannerParts.push(`${zh ? "你发动暗招" : "Your Tactic"} ${tacticBadgeText(sim.tacticA, ctx.lang)}`);
  if (sim.tacticB) tacticBannerParts.push(`${zh ? "对手发动暗招" : "Opponent Tactic"} ${tacticBadgeText(sim.tacticB, ctx.lang)}`);

  const fighterCard = (card, side) => {
    const hp = side === "A" ? sim.hpA : sim.hpB;
    const max = side === "A" ? sim.maxA : sim.maxB;
    const attack = (side === "A" ? sim.atkA : sim.atkB) ?? card.atk;
    const bonus = side === "A" ? sim.sameSizeAttackA : sim.sameSizeAttackB;
    const won = side === "A" ? sim.aWins : !sim.aWins;
    const tac = side === "A" ? sim.tacticA : sim.tacticB;
    const state = sim.isMutualKO ? (won ? "shattered survived" : "shattered") : (won ? "survived" : "shattered");
    const pct = Math.max(0, Math.round((hp / max) * 100));
    const initPct = animateStart ? 100 : pct;
    const initHp = animateStart ? max : hp;
    const stampHtml = !animateStart
      ? `<div class="ko-stamp ${won ? "win" : "lose"}">${won ? (sim.isMutualKO ? t.stampWinMutual : t.stampWin) : (sim.isMutualKO ? t.stampLoseMutual : t.stampLose)}</div>`
      : "";

    return `
      <div class="fighter-pro ${slabClass(card.slab)} ${animateStart ? "facedown" : state}" id="${idPrefix}f${side}${idx}" data-state="${state}" data-won="${won ? "1" : "0"}">
        ${stampHtml}
        ${slabHeaderHtml(card.slab)}
        <div style="display:flex;gap:4px;justify-content:center;flex-wrap:wrap;margin-bottom:5px">
          <span class="badge" style="background:${side === "A" ? "rgba(88,166,255,.18)" : "rgba(255,93,93,.18)"};color:${side === "A" ? "#93c5fd" : "#fca5a5"}">${side === "A" ? (zh ? "我方" : "YOU") : (zh ? "对手" : "OPP")}</span>
          <span class="badge tier-${card.tier}">${card.iconic ? "⭐ICONIC " : ""}${card.tier}</span>
          ${tac ? `<span class="badge" style="background:#3a2710;color:var(--gold)">${esc(tacticBadgeText(tac, ctx.lang))}</span>` : ""}
        </div>
        <img src="${esc(card.img_url)}" alt="${esc(card.short_title)}" />
        <div class="title" style="min-height:32px;font-size:13px">${esc(card.short_title)}</div>
        <div class="hpbar-pro">
          <div class="hpfill-trail" id="${idPrefix}hptrail${side}${idx}" style="width:${initPct}%"></div>
          <div class="hpfill-main ${hpColorClass(initPct)}" id="${idPrefix}hp${side}${idx}" style="width:${initPct}%"></div>
        </div>
        <div class="fighter-stats">
          HP <span id="${idPrefix}hpt${side}${idx}">${initHp}</span>/${max} · ATK ${attack} · CRIT ${card.crit}%
        </div>
        ${bonus > 0 ? `<div class="combat-hint combat-hint-rare">${sameSizeAttackLabel(bonus, ctx.lang)}</div>` : ""}
        <div class="meta" style="justify-content:center;margin-top:5px">
          <span class="badge">${sizeBadge(card.max_dim_cm, ctx.lang)}</span>
          <span class="badge">${esc(yearLabel(card.year_display, ctx.lang))}</span>
        </div>
      </div>`;
  };

  const logLines = sim.log
    .map((e) => `<div>R${e.r} · ${t.you} → ${e.dmgA}${e.critA ? " 💥CRIT" : ""}${e.dodgeB ? " ⚡MISS" : ""} · ${t.bot} → ${e.dmgB}${e.critB ? " 💥CRIT" : ""}${e.dodgeA ? " ⚡MISS" : ""} · HP ${e.hpA}/${e.hpB}</div>`)
    .join("");

  return `
    <div class="arena-pro" id="${idPrefix}arena${idx}">
      ${tacticBannerParts.length ? `<div class="arena-banner">⚡ ${esc(tacticBannerParts.join("  ×  "))}</div>` : ""}
      ${fighterCard(rd.player, "A")}
      <div class="vs-core">
        <div class="vs-bout-label">
          ${t.bout(rd.slot)} ${sim.boutValue >= 2 ? `<span class="badge tier-UR">🔥${sim.boutValue}P</span>` : ""}
        </div>
        <div class="vs-emblem" id="${idPrefix}vs${idx}">VS</div>
        <div class="round-pill" id="${idPrefix}rnd${idx}">${animateStart ? "READY" : `R${sim.roundsPlayed} KO`}</div>
      </div>
      ${fighterCard(rd.bot, "B")}
      <div class="arena-status-foot ${animateStart ? "later" : "later shown"}" id="${idPrefix}st${idx}">
        <span style="font-size:12px;font-weight:800;color:var(--gold)">${statusText}</span>
        ${modLine}
        ${sim.ankleBreaker ? `<div style="font-size:11px;color:#fde047;margin-top:2px">${t.ankle(sim.ankleBreaker === "A")}</div>` : ""}
        ${sim.firstStrikeKOs ? `<div style="font-size:11px;color:#93c5fd;margin-top:2px">${t.firstKO}</div>` : ""}
      </div>
    </div>
    <details style="font-size:12px;color:var(--muted);margin:-4px 0 10px" class="${animateStart ? "later" : "later shown"}" id="${idPrefix}lg${idx}">
      <summary style="cursor:pointer">${t.logToggle}</summary>${logLines}
    </details>`;
}

/**
 * 激燃单场战斗演出协程：自动滚屏聚焦该擂台 -> 翻牌 -> 暗招音效 -> 逐回合冲撞/闪避/暴击震屏/双层扣血 -> 碎裂 KO 盖章！
 */
async function playProBoutAnimation(root, rd, idx, ctx, runId, idPrefix = "v1") {
  const t = tOf(ctx.lang);
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const arena = root.querySelector(`#${idPrefix}arena${idx}`);
  const alive = () => runId === revealSeq && arena && arena.isConnected;
  if (!alive()) return;

  // 自动平滑滚动定位到正在激战的擂台正中央！
  smoothFocus(arena, "center");
  arena.classList.add("active-bout");

  const fA = root.querySelector(`#${idPrefix}fA${idx}`);
  const fB = root.querySelector(`#${idPrefix}fB${idx}`);
  const vsEl = root.querySelector(`#${idPrefix}vs${idx}`);
  const rndEl = root.querySelector(`#${idPrefix}rnd${idx}`);

  // 1. 双方文物亮牌入场
  for (const el of [fA, fB]) {
    if (el) {
      el.classList.remove("facedown");
      el.classList.add("flip");
    }
  }
  if (rd.sim.tacticA || rd.sim.tacticB) playTactic();
  await wait(480);
  if (!alive()) return;
  for (const el of [fA, fB]) el?.classList.remove("flip");

  // 2. 逐回合激烈物理对撞（自适应节奏，既紧凑又看得清每一次暴击/闪避！）
  const logs = rd.sim.log || [];
  const stepMs = Math.max(150, Math.min(280, Math.round(1350 / Math.max(1, logs.length))));

  for (const e of logs) {
    if (!alive()) return;
    if (rndEl) rndEl.textContent = `ROUND ${e.r}`;
    triggerTempClass(vsEl, "clash-pulse", 220);

    // 我方出击 -> 冲向对手
    if (e.dmgA > 0 || e.dodgeB) {
      triggerTempClass(fA, "lunge-r", 170);
      if (e.dodgeB) {
        playDodge();
        spawnPop(fB, `⚡ ${t.popMiss}`, "miss");
      } else {
        playHit(Boolean(e.critA));
        triggerTempClass(fB, e.critA ? "hit-crit-flash" : "hit-flash", 220);
        spawnImpactRing(fB, !e.critA);
        spawnPop(fB, `${e.critA ? `💥 ${t.popCrit} ` : ""}-${Math.round(e.dmgA)}`, e.critA ? "crit" : "");
        triggerTempClass(arena, e.critA ? "arena-mega-shake" : "arena-shake", e.critA ? 360 : 220);
      }
    }

    // 更新对手双层血条
    const pctB = Math.max(0, Math.round((e.hpB / rd.sim.maxB) * 100));
    const hpBMain = root.querySelector(`#${idPrefix}hpB${idx}`);
    const hpBTrail = root.querySelector(`#${idPrefix}hptrailB${idx}`);
    const hpBTxt = root.querySelector(`#${idPrefix}hptB${idx}`);
    if (hpBMain) {
      hpBMain.style.width = `${pctB}%`;
      hpBMain.className = `hpfill-main ${hpColorClass(pctB)}`;
    }
    if (hpBTrail) hpBTrail.style.width = `${pctB}%`;
    if (hpBTxt) hpBTxt.textContent = e.hpB;

    await wait(Math.round(stepMs * 0.45));
    if (!alive()) return;

    // 对手反击 -> 冲向我方
    if (e.dmgB > 0 || e.dodgeA) {
      triggerTempClass(fB, "lunge-l", 170);
      if (e.dodgeA) {
        playDodge();
        spawnPop(fA, `⚡ ${t.popMiss}`, "miss");
      } else {
        playHit(Boolean(e.critB));
        triggerTempClass(fA, e.critB ? "hit-crit-flash" : "hit-flash", 220);
        spawnImpactRing(fA, !e.critB);
        spawnPop(fA, `${e.critB ? `💥 ${t.popCrit} ` : ""}-${Math.round(e.dmgB)}`, e.critB ? "crit" : "");
        triggerTempClass(arena, e.critB ? "arena-mega-shake" : "arena-shake", e.critB ? 360 : 220);
      }
    }

    // 更新我方双层血条
    const pctA = Math.max(0, Math.round((e.hpA / rd.sim.maxA) * 100));
    const hpAMain = root.querySelector(`#${idPrefix}hpA${idx}`);
    const hpATrail = root.querySelector(`#${idPrefix}hptrailA${idx}`);
    const hpATxt = root.querySelector(`#${idPrefix}hptA${idx}`);
    if (hpAMain) {
      hpAMain.style.width = `${pctA}%`;
      hpAMain.className = `hpfill-main ${hpColorClass(pctA)}`;
    }
    if (hpATrail) hpATrail.style.width = `${pctA}%`;
    if (hpATxt) hpATxt.textContent = e.hpA;

    await wait(Math.round(stepMs * 0.55));
  }

  if (!alive()) return;

  // 3. KO 碎裂终结 + 盖章演出！
  playKO();
  triggerTempClass(arena, "arena-mega-shake", 360);
  if (rndEl) rndEl.textContent = `R${rd.sim.roundsPlayed} KO`;
  for (const el of [fA, fB]) {
    if (!el) continue;
    el.classList.add(...el.dataset.state.split(" "));
    addKoStamp(el, el.dataset.won === "1", rd.sim.isMutualKO, t);
  }
  root.querySelector(`#${idPrefix}st${idx}`)?.classList.add("shown");
  root.querySelector(`#${idPrefix}lg${idx}`)?.classList.add("shown");
  await wait(320);
  if (alive()) arena.classList.remove("active-bout");
}

// ---------------------------------------------------------------- 盲斗大厅（展示 10 卡出战展柜 + 开始匹配按钮）与雷达匹配入口
async function renderDuelLobby(root, ctx) {
  const zh = ctx.lang === "zh";
  const p = ctx.profile;
  const activeIdx = p.showcase?.active || 0;
  const activeDeck = p.showcase?.slots?.[activeIdx] || [];
  const deckReady = activeDeck.length === 10;

  if (!deckReady) {
    if (ctx.pendingChallenge) {
      root.innerHTML = `
        <div class="panel">
          ${renderDuelSubNav(ctx, 0)}
          <div class="unlock-banner" style="margin-top:0;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <span>⚔️ ${zh ? `群聊踢馆模式已就绪 · 挑战擂台 <strong>/r/${esc(ctx.pendingChallenge)}</strong>` : `Arena Challenge Ready · Target <strong>/r/${esc(ctx.pendingChallenge)}</strong>`}</span>
            <button class="btn sec sm" id="btnLobbyExitCh">${zh ? "退出踢馆模式" : "Exit Challenge"}</button>
          </div>
          <div class="duel-lobby-hero">
            <h2 style="margin:0 0 8px;font-size:22px;color:var(--gold)">⚡ ${zh ? `0 卡也能 3 秒踢馆擂台 /r/${esc(ctx.pendingChallenge)}！` : `Challenge /r/${esc(ctx.pendingChallenge)} Instantly!`}</h2>
            <p style="color:var(--muted);font-size:13px;max-width:540px;margin:0 auto 18px;line-height:1.6">
              ${zh
                ? `你当前展柜为 ${activeDeck.length}/10 张，无需等待！可直接借用 5 张博物馆公开展柜藏品立刻迎战好友的幽灵阵容（你的 4 个免费新手箱也已存好，随时可撬）！`
                : `Your showcase has ${activeDeck.length}/10 cards — borrow a balanced 5-card Museum Loaner hand right now to battle this Arena immediately!`}
            </p>
            <button class="btn-match-big" id="btnStartLoanerChallenge">⚡ ${zh ? "借用公开展柜 · 立即踢馆！" : "Borrow Loaner Hand & Fight!"}</button>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:14px">
              <button class="btn sec sm" id="btnLobbyCrate">🔨 ${zh ? "先去撬 4 个免费木箱（用自己卡组打）" : "Pry 4 Free Crates First"}</button>
            </div>
          </div>
        </div>`;
      bindDuelSubNav(root, ctx, () => renderDuelLobby(root, ctx));
      root.querySelector("#btnStartLoanerChallenge").onclick = () => startDeal(root, ctx);
      root.querySelector("#btnLobbyCrate").onclick = () => ctx.navigate("crates");
      root.querySelector("#btnLobbyExitCh").onclick = () => {
        ctx.clearPendingChallenge ? ctx.clearPendingChallenge() : (ctx.pendingChallenge = "");
        renderDuelLobby(root, ctx);
      };
      return;
    }

    root.innerHTML = `
      <div class="panel">
        ${renderDuelSubNav(ctx, 0)}
        <div class="duel-lobby-hero">
          <h3 style="margin:0 0 8px;color:var(--gold)">${zh ? "🏛️ 先凑齐 10 张出战展柜即可开启匹配！" : "🏛️ Assemble Your 10-Card Showcase to Start Matchmaking!"}</h3>
          <p style="color:var(--muted);font-size:13px;margin:0 0 16px">
            ${zh ? `当前出战展柜已配 ${activeDeck.length}/10 张。去撬开免费木箱（开 2~3 箱自动装配），或手动挑选 10 张心仪文物！` : `Currently ${activeDeck.length}/10 cards in your active Showcase.`}
          </p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
            <button class="btn" id="btnLobbyCrate">🔨 ${zh ? "去撬开免费木箱" : "Pry Free Crates"}</button>
            <button class="btn sec" id="btnLobbyShow">🏛️ ${zh ? "去编辑出战展柜" : "Edit Showcase"}</button>
          </div>
        </div>
      </div>`;
    bindDuelSubNav(root, ctx, () => renderDuelLobby(root, ctx));
    root.querySelector("#btnLobbyCrate").onclick = () => ctx.navigate("crates");
    root.querySelector("#btnLobbyShow").onclick = () => ctx.navigate("showcase");
    return;
  }

  root.innerHTML = `<div class="panel">${renderDuelSubNav(ctx, 0)}<p>${zh ? "正在准备出战展柜…" : "Preparing your Showcase…"}</p></div>`;
  const cardMap = await hydrateClientCards(activeDeck);
  const deckCards = activeDeck.map((id) => cardMap.get(id)).filter(Boolean);

  root.innerHTML = `
    <div class="panel">
      ${renderDuelSubNav(ctx, 0)}

      ${ctx.pendingChallenge ? `
        <div class="unlock-banner" style="margin-top:0;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <span>⚔️ ${zh ? `群聊踢馆模式已就绪 · 挑战擂台 <strong>/r/${esc(ctx.pendingChallenge)}</strong>` : `Arena Challenge Ready · Target <strong>/r/${esc(ctx.pendingChallenge)}</strong>`}</span>
          <button class="btn sec sm" id="btnLobbyExitCh">${zh ? "切回常规匹配" : "Switch to Standard Match"}</button>
        </div>` : ""}

      <div class="duel-lobby-hero">
        <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <span class="badge" style="color:${p.duel_crate_claimed ? "var(--green)" : "var(--gold)"}">
            ⚔️ ${zh ? `今日盲斗 ${p.duels_today}/3 局${p.duel_crate_claimed ? "（+2 箱已领）" : "（满 3 局送 +2 箱）"}` : `Daily Duels ${p.duels_today}/3${p.duel_crate_claimed ? " (+2 Claimed)" : " (3 = +2 Crates)"}`}
          </span>
          <span class="badge" style="color:#f59e0b">🔥 ${zh ? `当前连胜 ${p.win_streak}` : `Win Streak ${p.win_streak}`}</span>
          <span class="badge" style="color:#93c5fd">🛡️ ${zh ? `连胜护盾 ×${p.entitlements?.streak_shields || 0}` : `Streak Shields ×${p.entitlements?.streak_shields || 0}`}</span>
        </div>

        <h2 style="margin:0 0 6px;font-size:22px;color:var(--gold)">
          ${ctx.pendingChallenge
            ? (zh ? `⚔️ 准备踢馆擂台 /r/${esc(ctx.pendingChallenge)}` : `⚔️ Ready to Challenge /r/${esc(ctx.pendingChallenge)}`)
            : (zh ? "⚔️ 闭馆盲斗匹配大厅" : "⚔️ After-Hours Blind Duel Lobby")}
        </h2>
        <p style="font-size:13px;color:var(--muted);max-width:560px;margin:0 auto 20px;line-height:1.6">
          ${zh
            ? "从你的 10 卡展柜随机盲抽 5 张入场，体验「① 盲禁拆阵 → ② 先锋实况对撞 → ③ 临场变阵 + 羁绊暗招翻盘」三局两胜！"
            : "5 artifacts are drawn blind from your 10-card Showcase. Ban 1, clash Bout 1 Vanguard live, then adapt Bouts 2 & 3 with Synergies & Tactics!"}
        </p>

        <button class="btn-match-big" id="btnStartMatch">
          ${ctx.pendingChallenge
            ? (zh ? "⚔️ 开始踢馆匹配！" : "⚔️ Launch Arena Challenge!")
            : (zh ? "⚔️ 开始匹配对手" : "⚔️ Start Matchmaking")}
        </button>

        <div style="margin-top:12px;font-size:11px;color:var(--muted)">
          ${zh ? "每次对局必得金粉（胜 +25 / 负 +10），战绩自动记入「📜 战斗历史」" : "Earn Dust every match (+25 Win / +10 Loss) · Archived in Battle History"}
        </div>
      </div>

      <div style="background:#0f1523;border:1px solid var(--border);border-radius:12px;padding:12px 14px">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div>
            <strong style="font-size:13px;color:var(--gold)">🏛️ ${zh ? `当前出战阵容：展柜 #${activeIdx + 1}（10 张）` : `Active Lineup: Showcase #${activeIdx + 1} (10 Cards)`}</strong>
            <span style="font-size:11px;color:var(--muted);margin-left:8px">${zh ? "匹配时会从中随机抽出 5 张上场" : "5 random cards drawn per duel"}</span>
          </div>
          <button class="btn sec sm" id="btnLobbyEditDeck">✏️ ${zh ? "更换 / 调整展柜" : "Edit Showcase"}</button>
        </div>
        <div class="lobby-deck-strip">
          ${deckCards.map((c) => `
            <div class="lobby-mini-card" title="${esc(c.short_title)}">
              <span class="badge tier-${c.tier}" style="font-size:9px;padding:1px 4px">${c.iconic ? "⭐" : ""}${c.tier}</span>
              <img src="${esc(c.img_url)}" loading="lazy" alt="${esc(c.short_title)}" style="margin-top:3px" />
              <div style="font-size:10px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px">${esc(c.short_title)}</div>
            </div>`).join("")}
        </div>
      </div>
    </div>`;

  bindDuelSubNav(root, ctx, () => renderDuelLobby(root, ctx));
  const exitCh = root.querySelector("#btnLobbyExitCh");
  if (exitCh) exitCh.onclick = () => {
    ctx.clearPendingChallenge ? ctx.clearPendingChallenge() : (ctx.pendingChallenge = "");
    renderDuelLobby(root, ctx);
  };
  root.querySelector("#btnLobbyEditDeck").onclick = () => ctx.navigate("showcase");
  root.querySelector("#btnStartMatch").onclick = () => startDeal(root, ctx);
}

// ---------------------------------------------------------------- 雷达匹配动效 + 发牌入口
async function startDeal(root, ctx) {
  const zh = ctx.lang === "zh";
  resetDuelState();
  playTactic();

  root.innerHTML = `
    <div class="panel">
      ${renderDuelSubNav(ctx, 1)}
      <div class="radar-stage" id="radarStage">
        <div class="radar-ring-wrap">
          <div class="radar-ring"></div>
          <div class="radar-ring r2"></div>
          <div class="radar-core">⚔️</div>
        </div>
        <h3 style="margin:0 0 6px;color:var(--gold)" id="radarTitle">
          ${ctx.pendingChallenge
            ? (zh ? `正在连线擂台 /r/${esc(ctx.pendingChallenge)}…` : `Connecting to Arena /r/${esc(ctx.pendingChallenge)}…`)
            : (zh ? "正在馆内搜索同段位夜班馆长…" : "Searching for a Night-Shift Curator…")}
        </h3>
        <div style="font-size:12px;color:var(--muted)" id="radarSub">
          ${zh ? "同步盲抽 5 张藏品 · 随机生成 3 条展厅环境词条" : "Drawing 5 hidden artifacts · Rolling 3 Exhibit Modifiers"}
        </div>
      </div>
    </div>`;
  bindDuelSubNav(root, ctx, () => renderDuelLobby(root, ctx));
  smoothFocus(root, "start");

  const minDelay = new Promise((r) => setTimeout(r, 850));
  const [res] = await Promise.all([
    apiPost("/api/v1/duel-deal", { challenge_code: ctx.pendingChallenge || "" }),
    minDelay,
  ]);

  if (!res.ok) {
    if (res.data.code === "SHOWCASE_NOT_READY") {
      return renderDuelLobby(root, ctx);
    }
    root.innerHTML = `<div class="panel">${renderDuelSubNav(ctx, 0)}<p>${esc(res.data.error || "Deal failed")}</p><button class="btn" id="btnRetry">${zh ? "重新匹配" : "Retry"}</button></div>`;
    bindDuelSubNav(root, ctx, () => renderDuelLobby(root, ctx));
    root.querySelector("#btnRetry").onclick = () => startDeal(root, ctx);
    return;
  }

  deal = res.data;
  persistActiveDuel(ctx.profile?.id);
  ctx.refreshNav?.();
  const rTitle = root.querySelector("#radarTitle");
  const rSub = root.querySelector("#radarSub");
  if (rTitle) {
    rTitle.style.color = "#4ade80";
    rTitle.textContent = zh
      ? `✅ 匹配成功！对手：${L(deal.bot, "name", ctx.lang)}`
      : `✅ Match Found! Opponent: ${L(deal.bot, "name", ctx.lang)}`;
  }
  if (rSub) rSub.textContent = L(deal.bot, "blurb", ctx.lang);
  await new Promise((r) => setTimeout(r, 340));

  renderAct1(root, ctx);
  smoothFocus(root, "start");
}

function renderModBar(mods, ctx, activeSlots = [1, 2, 3]) {
  const t = tOf(ctx.lang);
  return `
    <div class="mods">${mods.map((m) => `
      <div class="mod ${m.penalty ? "penalty" : ""}" style="${activeSlots.includes(m.bout) ? "" : "opacity:.45"}">
        <div>${t.bout(m.bout)} · <span class="mname">${esc(L(m, "name", ctx.lang))}</span></div>
        <div style="color:var(--muted);font-size:12px">${esc(L(m, "trigger", ctx.lang))}</div>
        <div style="font-size:12px">${esc(L(m, "effect", ctx.lang))}</div>
      </div>`).join("")}</div>`;
}

// 实时在对手每张卡顶部渲染「我方当前悬停/选中卡 vs 对手卡」的克制角标（不重绘整页，零闪烁）
function paintOpponentMatchups(root, activeMyCard, oppCards, lang) {
  for (const opp of oppCards) {
    const slot = root.querySelector(`[data-opp-ov="${opp.iid}"]`);
    if (!slot) continue;
    if (!activeMyCard) {
      slot.innerHTML = "";
      continue;
    }
    const bonus = deal?.same_size_attack ? getSameSizeAttackBonus(activeMyCard, opp) : 0;
    const m = evaluatePairMatchup(activeMyCard, opp, lang);
    slot.innerHTML = bonus
      ? `<span class="mu-pill even">${esc(sameSizeAttackLabel(bonus, lang))}</span>`
      : `<span class="mu-pill ${m.code}">${esc(m.badge)}</span>`;
  }
}

// ---------------------------------------------------------------- 第 1 幕：Ban 1 + 派先锋（知己三围 + 对手威胁雷达 + 军师提示 + 悬停实时克制）
function renderAct1(root, ctx, focusTarget = null) {
  const zh = ctx.lang === "zh";
  const t = tOf(ctx.lang);
  const d = deal;
  const botBannedCard = d.player_hand.find((c) => c.iid === d.bot_banned_iid);
  const myPlayable = d.player_hand.filter((c) => c.iid !== d.bot_banned_iid);
  const oppActive = d.bot_hand.filter((c) => c.iid !== banOppIid);
  const bannedOppCard = d.bot_hand.find((c) => c.iid === banOppIid);
  const myVanguardCard = d.player_hand.find((c) => c.iid === bout1Iid);
  const canLaunch = banOppIid !== null && bout1Iid !== null;
  const mods = d.modifiers || [];

  const threatInfo = scoreOpponentThreats(d.bot_hand, myPlayable, ctx.lang);
  const advisorHtml = buildAct1AdvisorHtml(d.bot_hand, myPlayable, banOppIid, bout1Iid, threatInfo, ctx.lang);

  // 计算我方每张可出战卡的胜面分，标出最佳先锋推荐
  const mySpreadMap = new Map();
  let bestVanguardIid = null;
  let bestVanguardScore = -999;
  for (const c of myPlayable) {
    const sp = scoreMyCardSpread(c, oppActive, 1, ctx.lang);
    mySpreadMap.set(c.iid, sp);
    if (banOppIid !== null && sp.totalScore > bestVanguardScore) {
      bestVanguardScore = sp.totalScore;
      bestVanguardIid = c.iid;
    }
  }

  const hlChips = (c) =>
    (c.mod_hl || [])
      .map((h, i) => (h ? `<span class="hl ${h}" title="${esc(L(mods[i], "name", ctx.lang))}">${t.bout(i + 1)} ${h === "buff" ? "✦" : "▼"}</span>` : ""))
      .join("");

  const renderCard = (c, side) => {
    const isBotBanned = side === "player" && c.iid === d.bot_banned_iid;
    const isMyBan = side === "bot" && c.iid === banOppIid;
    const isB1 = side === "player" && c.iid === bout1Iid;
    const arch = getCardArchetype(c, ctx.lang);
    const threat = side === "bot" ? threatInfo.map.get(c.iid) : null;
    const spread = side === "player" && !isBotBanned ? mySpreadMap.get(c.iid) : null;
    const showTopBan = side === "bot" && banOppIid === null && threat?.isTopBan;
    const showBestVan = side === "player" && !isBotBanned && banOppIid !== null && bout1Iid === null && c.iid === bestVanguardIid;

    const cls = ["card", "holo-card", slabClass(c.slab)];
    if (!isBotBanned) cls.push("clickable");
    if ((c.mod_hl || []).includes("buff") || showTopBan || showBestVan) cls.push("lit");
    if (isBotBanned || isMyBan) cls.push("banned");
    if (isB1) cls.push("selected");

    const statsHtml = side === "player" && c.hp
      ? `<div class="stat-strip">
           <span class="st-hp" title="${zh ? "生命值（由物理尺寸决定）" : "HP (from physical cm)"}">❤️ ${c.hp}</span>
           <span class="st-atk" title="${zh ? "攻击力（由年代与馆藏资历决定）" : "ATK (from historical age)"}">⚔️ ${c.atk}</span>
           <span class="st-crit" title="${zh ? "暴击率（越小越容易暴击）" : "CRIT (smaller = higher crit)"}">⚡ ${c.crit}%</span>
         </div>`
      : `<div class="stat-strip" style="justify-content:center;color:var(--muted);font-weight:600">
           <span>❓ ${zh ? "暗牌面板 · 靠尺寸与年代推理" : "Hidden Stats · Deduce from cm & age"}</span>
         </div>`;

    return `
      <div class="${cls.join(" ")}" data-side="${side}" data-iid="${c.iid}">
        ${isBotBanned ? `<div class="ban-tag">${zh ? "被对手 BAN" : "BOT BANNED"}</div>` : ""}
        ${isMyBan ? `<div class="ban-tag">${zh ? "你 BAN 的" : "YOU BANNED"}</div>` : ""}
        ${showTopBan ? `<div class="threat-badge">🎯 ${zh ? "建议 Ban" : "TOP BAN"}</div>` : ""}
        ${showBestVan ? `<div class="threat-badge" style="background:linear-gradient(135deg,#22c55e,#10b981)">⭐ ${zh ? "推荐先锋" : "BEST PICK"}</div>` : ""}
        ${isB1 ? `<div class="order-tag">1</div>` : ""}
        ${slabHeaderHtml(c.slab)}
        ${side === "bot" ? `<div class="matchup-ov" data-opp-ov="${c.iid}"></div>` : ""}
        <div class="role-row">
          <span class="badge" style="color:${arch.color};font-size:10px">${arch.icon} ${esc(arch.label)}</span>
          ${side === "player" && c.tier ? `<span class="badge tier-${c.tier}" style="font-size:10px">${c.iconic ? "⭐" : ""}${c.tier}</span>` : ""}
        </div>
        <img src="${esc(c.img_url)}" alt="${esc(c.short_title)}" />
        <div class="title">${esc(c.short_title)}</div>
        ${statsHtml}
        ${side === "player" && d.same_size_attack ? cardCombatHintHtml(c, ctx.lang) : ""}
        <div class="meta">
          <span class="badge">${sizeBadge(c.max_dim_cm, ctx.lang)}</span>
          <span class="badge">${esc(yearLabel(c.year_display, ctx.lang))}</span>
          <span class="badge">${esc(deptLabel(c.department, ctx.lang))}</span>
        </div>
        <div>${hlChips(c)}</div>
        ${spread ? `<div><span class="spread-pill ${spread.pillCls}">${esc(spread.pillText)}</span></div>` : ""}
        ${threat && threat.reasons.length ? `<div class="threat-reasons">${threat.reasons.map((r) => `<span class="threat-chip">${esc(r)}</span>`).join("")}</div>` : ""}
      </div>`;
  };

  root.innerHTML = `
    <div class="panel">
      ${renderDuelSubNav(ctx, 1)}
      ${d.challenge ? `<div class="unlock-banner" style="margin-top:0;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <span>⚔️ ${zh ? `正在踢馆群聊擂主 <strong>${esc(d.challenge.owner_tag)}</strong>（已守擂 ${d.challenge.defended_wins} 场）` : `Challenging Arena King <strong>${esc(d.challenge.owner_tag)}</strong> (${d.challenge.defended_wins} wins defended)`}</span>
        <button class="btn sec sm" id="btnExitCh">${zh ? "退出攻擂" : "Exit Arena"}</button>
      </div>` : ""}

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
        <div style="font-size:13px;color:var(--muted)">
          <span class="badge tier-UR" style="margin-right:6px">${zh ? "第 1 幕 · 盲禁与先锋" : "ACT 1 · BAN & VANGUARD"}</span>
          ${zh ? `对手：<strong>${esc(L(d.bot, "name", ctx.lang))}</strong> —— ${esc(L(d.bot, "blurb", ctx.lang))}` : `Opponent: <strong>${esc(L(d.bot, "name", ctx.lang))}</strong> — ${esc(L(d.bot, "blurb", ctx.lang))}`}
        </div>
        <div class="badge">${zh ? `第 ${d.duel_idx} 局 · 连胜 ${ctx.profile.win_streak}` : `Duel #${d.duel_idx} · Streak ${ctx.profile.win_streak}`}</div>
      </div>

      ${renderTriangleLegendHtml(ctx.lang)}
      <div class="scout-advisor">${advisorHtml}</div>
      ${renderModBar(mods, ctx, [1, 2, 3])}

      <div class="step-section ${banOppIid === null ? "step-focus-pulse" : ""}" id="step1Ban">
        <p style="margin:0 0 8px">
          <strong style="color:${banOppIid !== null ? "var(--green)" : "var(--gold)"}">${banOppIid !== null ? "✅" : "👉"} ${zh ? "第 1 步（拆阵 Ban 1）：" : "Step 1 (Ban 1):"}</strong>
          ${zh ? `对手 ban 掉了你的 <em>${esc(botBannedCard?.short_title)}</em>。点击 <strong>对手的 1 张卡</strong> ban 掉它：` : `Opponent banned <em>${esc(botBannedCard?.short_title)}</em>. Click <strong>1 opponent card</strong> to BAN:`}
        </p>
        <div class="grid5">${d.bot_hand.map((c) => renderCard(c, "bot")).join("")}</div>
      </div>

      <div class="step-section ${banOppIid !== null && bout1Iid === null ? "step-focus-pulse" : ""}" id="step2Vanguard">
        <p style="margin:0 0 8px">
          <strong style="color:${bout1Iid !== null ? "var(--green)" : "var(--gold)"}">${bout1Iid !== null ? "✅" : "👉"} ${zh ? "第 2 步（派第 1 场先锋）：" : "Step 2 (Pick Bout 1 Vanguard):"}</strong>
          ${zh ? "悬停任意我方卡可在上方实时预览克制，点击 <strong>1 张卡打第 1 场先锋战</strong>！" : "Hover any of your cards to preview matchups above, then click <strong>1 card for Bout 1</strong>!"}
        </p>
        <div class="grid5">${d.player_hand.map((c) => renderCard(c, "player")).join("")}</div>
      </div>

      <div style="margin-top:12px;background:#101522;border:1px solid var(--border);border-radius:10px;padding:12px">
        <div style="font-size:12px;font-weight:800;color:var(--gold);margin-bottom:8px">
          🃏 ${zh ? "馆长暗招（每局限用 1 次 · 可选：现在暗扣到第 1 场，或留到第 2 幕翻盘！）" : "Curator Tactic (1 per duel · Optional: commit now or save for Act 2!)"}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="chip-btn ${act1Tactic === null ? "active" : ""}" data-tac="">${zh ? "⏳ 保留到第 2 幕再用（推荐）" : "⏳ Save for Act 2 (Recommended)"}</button>
          ${d.tactics.map((tc) => `
            <button class="chip-btn ${act1Tactic === tc.id ? "active" : ""}" data-tac="${tc.id}" title="${esc(L(tc, "desc", ctx.lang))}">
              ${tc.icon} ${esc(L(tc, "name", ctx.lang))}
            </button>`).join("")}
        </div>
        ${act1Tactic ? `<div style="font-size:12px;color:#fae08c;margin-top:6px">👉 ${esc(L(d.tactics.find((x) => x.id === act1Tactic), "desc", ctx.lang))}</div>` : ""}
      </div>

      <!-- 吸底实时行动栏：选完牌一眼看到并直接开撞！（移动端直接展示所选先锋胜面速报） -->
      <div class="duel-sticky-bar ${canLaunch ? "ready" : ""}" id="act1StickyBar">
        <div class="sticky-chips">
          <span class="badge" style="color:${banOppIid !== null ? "var(--green)" : "var(--gold)"}">
            ${banOppIid !== null ? `✅ Ban: ${esc(bannedOppCard?.short_title?.slice(0, 12) || "")}` : (zh ? "1. Ban 对手 1 张" : "1. Ban 1 card")}
          </span>
          <span class="badge" style="color:${bout1Iid !== null ? "var(--green)" : "var(--muted)"}">
            ${bout1Iid !== null ? `✅ ${zh ? "先锋" : "B1"}: ${esc(myVanguardCard?.short_title?.slice(0, 12) || "")}` : (zh ? "2. 选第 1 场先锋" : "2. Pick Bout 1")}
          </span>
          ${bout1Iid !== null && mySpreadMap.get(bout1Iid) ? `<span class="spread-pill ${mySpreadMap.get(bout1Iid).pillCls}" style="margin:0">${esc(mySpreadMap.get(bout1Iid).pillText)}</span>` : ""}
        </div>
        <div class="sticky-actions">
          <button class="btn sec sm" id="btnAbandonAct1" title="${zh ? "放弃本局并返回大厅" : "Abandon match"}">🏳️ ${zh ? "放弃" : "Quit"}</button>
          <button class="btn" id="btnRunAct1" ${canLaunch ? "" : "disabled"}>
            ⚔️ ${zh ? "先锋开撞！（激战第 1 场）" : "Clash Bout 1 Live!"}
          </button>
        </div>
      </div>
    </div>`;

  attachHoloTilt(root);
  bindDuelSubNav(root, ctx, () => renderAct1(root, ctx));
  const exitBtn = root.querySelector("#btnExitCh");
  if (exitBtn) exitBtn.onclick = () => { ctx.pendingChallenge = ""; startDeal(root, ctx); };
  root.querySelector("#btnAbandonAct1").onclick = () => {
    if (!confirm(zh ? "确定放弃当前盲斗并返回匹配大厅？（本局不计奖励）" : "Abandon this match and return to Lobby?")) return;
    resetDuelState();
    ctx.refreshNav?.();
    renderDuelLobby(root, ctx);
  };

  root.querySelectorAll(".card.clickable").forEach((el) => {
    const iid = Number(el.dataset.iid);
    if (el.dataset.side === "player") {
      const cardObj = d.player_hand.find((c) => c.iid === iid);
      el.addEventListener("mouseenter", () => paintOpponentMatchups(root, cardObj, d.bot_hand, ctx.lang));
      el.addEventListener("mouseleave", () => paintOpponentMatchups(root, myVanguardCard || null, d.bot_hand, ctx.lang));
    }
    el.onclick = () => {
      let nextFocus = null;
      if (el.dataset.side === "bot") {
        banOppIid = iid;
        // 选完 Ban 后，若还没选先锋，自动平滑滚动到「第 2 步：选先锋卡」！
        if (bout1Iid === null) nextFocus = "#step2Vanguard";
      } else {
        bout1Iid = bout1Iid === iid ? null : iid;
        if (bout1Iid !== null && banOppIid === null) nextFocus = "#step1Ban";
      }
      persistActiveDuel(ctx.profile?.id);
      renderAct1(root, ctx, nextFocus);
    };
  });
  // 若已选中第 1 场先锋，立即在对手牌面标出实时克制关系
  paintOpponentMatchups(root, myVanguardCard || null, d.bot_hand, ctx.lang);
  root.querySelectorAll("[data-tac]").forEach((b) => {
    b.onclick = () => {
      act1Tactic = b.dataset.tac || null;
      persistActiveDuel(ctx.profile?.id);
      renderAct1(root, ctx);
    };
  });

  if (focusTarget) {
    smoothFocus(root.querySelector(focusTarget), "center");
  }

  root.querySelector("#btnRunAct1").onclick = async () => {
    const btn = root.querySelector("#btnRunAct1");
    btn.disabled = true;
    const res = await apiPost("/api/v1/duel-act1", {
      stage1_token: deal.stage1_token,
      ban_opp_iid: banOppIid,
      bout1_iid: bout1Iid,
      tactic_id: act1Tactic,
    });
    if (!res.ok) {
      ctx.toast(res.data.error || "Act 1 failed");
      resetDuelState();
      ctx.refreshNav?.();
      return renderDuelLobby(root, ctx);
    }
    act1Res = res.data;
    order23 = [];
    act2Tactic = null;
    persistActiveDuel(ctx.profile?.id);
    // 进入第 2 幕时，自动滚回顶部擂台并播放第 1 场高燃对撞动画！
    renderAct2(root, ctx, !instantReveal);
  };
}

// ---------------------------------------------------------------- 第 2 幕：先实况激战第 1 场 -> 再自动引导变阵第 2 & 3 场
function renderAct2(root, ctx, animateBout1 = false) {
  const zh = ctx.lang === "zh";
  const t = tOf(ctx.lang);
  const d = deal;
  const b1 = act1Res.bout1;
  const mods = d.modifiers || [];
  const run = ++revealSeq;

  const myBout1Card = d.player_hand.find((c) => c.iid === bout1Iid);
  const myRem3 = d.player_hand.filter((c) => c.iid !== d.bot_banned_iid && c.iid !== bout1Iid);
  const botRem3 = d.bot_hand.filter((c) => c.iid !== banOppIid && c.iid !== act1Res.bot_bout1_iid);

  const selected23Cards = order23.map((id) => myRem3.find((c) => c.iid === id)).filter(Boolean);
  const liveSynergies = selected23Cards.length === 2 ? previewSynergies([myBout1Card, ...selected23Cards]) : [];
  const canResolve = order23.length === 2;

  const hlChips = (c) =>
    (c.mod_hl || [])
      .map((h, i) => (i >= 1 && h ? `<span class="hl ${h}">${t.bout(i + 1)} ${h === "buff" ? "✦" : "▼"}</span>` : ""))
      .join("");

  root.innerHTML = `
    <div class="panel">
      ${renderDuelSubNav(ctx, 2)}
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px" id="act2Top">
        <div>
          <span class="badge tier-UR">${zh ? "第 2 幕 · 第 1 场先锋激战 & 临场变阵" : "ACT 2 · BOUT 1 CLASH & LIVE PIVOT"}</span>
          <strong style="margin-left:8px;font-size:16px;color:var(--gold)">
            ${zh ? `当前总分：你 ${act1Res.score.player} — ${act1Res.score.bot} 对手` : `Score: You ${act1Res.score.player} — ${act1Res.score.bot} Opp`}
          </strong>
        </div>
        <span class="badge" style="color:${act1Res.bot_tactic_used ? "var(--green)" : "var(--red)"}">
          ${act1Res.bot_tactic_used
            ? (zh ? "✅ 对手已在第 1 场交完暗招！" : "✅ Opponent already spent their Tactic!")
            : (zh ? "⚠️ 警惕：对手手里还捏着 1 枚暗招！" : "⚠️ Watch out: Opponent still holds 1 Tactic!")}
        </span>
      </div>

      <!-- 第 1 场激燃对撞主舞台 -->
      ${renderProArenaHtml(b1, 0, ctx, { animateStart: animateBout1, idPrefix: "b1" })}

      <div id="act2PivotZone" style="margin-top:12px">
        ${renderTriangleLegendHtml(ctx.lang)}
        ${renderModBar(mods, ctx, [2, 3])}

        <p style="font-size:12px;color:var(--muted);margin:6px 0">${zh ? "对手手中剩余的 3 张未上场暗牌（悬停下方我方卡可在上方实时预览克制）：" : "Opponent's remaining 3 cards (hover your cards below to preview matchups):"}</p>
        <div class="grid5" style="margin-bottom:12px">
          ${botRem3.map((c) => {
            const arch = getCardArchetype(c, ctx.lang);
            return `
            <div class="card" style="opacity:.92;padding:8px">
              <div class="matchup-ov" data-opp-ov="${c.iid}"></div>
              <div class="role-row"><span class="badge" style="color:${arch.color};font-size:10px">${arch.icon} ${esc(arch.label)}</span></div>
              <img src="${esc(c.img_url)}" style="height:105px" />
              <div class="title" style="font-size:12px;min-height:30px">${esc(c.short_title)}</div>
              <div class="meta"><span class="badge">${sizeBadge(c.max_dim_cm, ctx.lang)}</span><span class="badge">${esc(yearLabel(c.year_display, ctx.lang))}</span><span class="badge">${esc(deptLabel(c.department, ctx.lang))}</span></div>
              <div>${hlChips(c)}</div>
            </div>`;
          }).join("")}
        </div>

        <!-- 实时 3 卡出战羁绊预告条 -->
        <div style="background:#101828;border:1px solid ${liveSynergies.length ? "var(--gold)" : "var(--border)"};border-radius:10px;padding:10px 12px;margin-bottom:10px">
          <div style="font-size:12px;font-weight:800;color:var(--gold)">
            ⚡ ${zh ? "3 卡出战羁绊（由第 1 场先锋 + 你选的第 2、3 场共同触发，作用于第 2、3 场）：" : "3-Card Synergies (Bout 1 + Bout 2 + Bout 3 → boosts Bouts 2 & 3):"}
          </div>
          ${liveSynergies.length ? `
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
              ${liveSynergies.map((s) => `<span class="badge tier-UR">${s.icon} ${esc(L(s, "name", ctx.lang))}：${esc(L(s, "desc", ctx.lang))}</span>`).join("")}
            </div>` : `<div style="font-size:11px;color:var(--muted);margin-top:4px">
            ${zh ? "尝试凑：掌心+中型+巨物【三体平衡】 / 2张同部门【同馆联动】 / 2张公元前或1800s【时代共振】 / 全<30cm【暗杀小队】 / 2张≥100cm【泰坦重压】" : "Try: 1 Palm+1 Mid+1 Giant (Trifecta) · 2 Same Wing · 2 BCE/1800s · All <30cm · 2 Giants ≥100cm"}
          </div>`}
        </div>

        <div class="step-section ${order23.length < 2 ? "step-focus-pulse" : ""}" id="step3PivotPick">
          <p style="margin:0 0 8px">
            <strong style="color:${order23.length === 2 ? "var(--green)" : "var(--gold)"}">
              ${order23.length === 2 ? "✅" : "👉"} ${zh ? `选择你的第 2 场 → 第 3 场出战卡（已选 ${order23.length}/2）：` : `Pick 2 cards for Bout 2 → Bout 3 (${order23.length}/2):`}
            </strong>
          </p>
          <div class="grid5">
            ${myRem3.map((c) => {
              const idx = order23.indexOf(c.iid);
              const slab = ctx.profile.slabs[String(c.iid)];
              const arch = getCardArchetype(c, ctx.lang);
              const sp = scoreMyCardSpread(c, botRem3, idx === 1 ? 3 : 2, ctx.lang);
              const synHints = idx < 0 ? predictAct2SynergiesForCandidate(myBout1Card, selected23Cards, c, d.synergies) : [];
              return `
                <div class="card clickable holo-card ${slabClass(slab)} ${idx >= 0 ? "selected" : ""} ${synHints.length ? "lit" : ""}" data-p23="${c.iid}">
                  ${idx >= 0 ? `<div class="order-tag">${idx + 2}</div>` : ""}
                  ${slabHeaderHtml(slab)}
                  <div class="role-row">
                    <span class="badge" style="color:${arch.color};font-size:10px">${arch.icon} ${esc(arch.label)}</span>
                    ${c.tier ? `<span class="badge tier-${c.tier}" style="font-size:10px">${c.iconic ? "⭐" : ""}${c.tier}</span>` : ""}
                  </div>
                  <img src="${esc(c.img_url)}" alt="${esc(c.short_title)}" />
                  <div class="title">${esc(c.short_title)}</div>
                  ${c.hp ? `<div class="stat-strip"><span class="st-hp">❤️ ${c.hp}</span><span class="st-atk">⚔️ ${c.atk}</span><span class="st-crit">⚡ ${c.crit}%</span></div>` : ""}
                  ${d.same_size_attack ? cardCombatHintHtml(c, ctx.lang) : ""}
                  <div class="meta">
                    <span class="badge">${sizeBadge(c.max_dim_cm, ctx.lang)}</span>
                    <span class="badge">${esc(yearLabel(c.year_display, ctx.lang))}</span>
                    <span class="badge">${esc(deptLabel(c.department, ctx.lang))}</span>
                  </div>
                  <div>${hlChips(c)}</div>
                  <div><span class="spread-pill ${sp.pillCls}">${esc(sp.pillText)}</span></div>
                  ${synHints.length ? `<div><span class="syn-hint-chip">⚡ ${zh ? "选我触发" : "Triggers"} ${synHints.map((s) => `${s.icon}${L(s, "name", ctx.lang)}`).join("+")}</span></div>` : ""}
                </div>`;
            }).join("")}
          </div>
        </div>

        ${!act1Res.player_tactic_used ? `
          <div style="margin-top:12px;background:#101522;border:1px solid rgba(245,197,66,.45);border-radius:10px;padding:12px">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
              <strong style="font-size:12px;color:var(--gold)">🃏 ${zh ? "亮出你的馆长暗招！选 1 枚暗扣到第 2 场或第 3 场：" : "Deploy Your Curator Tactic on Bout 2 or Bout 3:"}</strong>
              ${act2Tactic ? `<div style="display:flex;gap:6px">
                <button class="chip-btn ${act2Tactic.slot === 2 ? "active" : ""}" data-tslot="2">${zh ? "压在第 2 场" : "Target Bout 2"}</button>
                <button class="chip-btn ${act2Tactic.slot === 3 ? "active" : ""}" data-tslot="3">${zh ? "压在第 3 场" : "Target Bout 3"}</button>
              </div>` : ""}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${d.tactics.map((tc) => `
                <button class="chip-btn ${act2Tactic?.id === tc.id ? "active" : ""}" data-t2="${tc.id}">
                  ${tc.icon} ${esc(L(tc, "name", ctx.lang))}
                </button>`).join("")}
            </div>
            ${act2Tactic ? `<div style="font-size:12px;color:#fae08c;margin-top:6px">👉 ${t.bout(act2Tactic.slot)}：${esc(L(d.tactics.find((x) => x.id === act2Tactic.id), "desc", ctx.lang))}</div>` : `<div style="font-size:11px;color:var(--muted);margin-top:6px">${zh ? "落后时强烈推荐把「🔥 孤注一掷」压在胜率最高的那一路抢 2 分翻盘！" : "Behind after Bout 1? Put 🔥 Double Stakes on your strongest Bout for a 2-point comeback!"}</div>`}
          </div>` : `<div style="font-size:12px;color:var(--muted);margin-top:10px">🃏 ${zh ? "你已在第 1 场使用过暗招。" : "You already used your Tactic in Bout 1."}</div>`}

        <!-- 第 2 幕吸底开战栏 -->
        <div class="duel-sticky-bar ${canResolve ? "ready" : ""}">
          <div class="sticky-chips">
            <span class="badge" style="color:${order23.length >= 1 ? "var(--green)" : "var(--gold)"}">
              ${order23.length >= 1 ? `✅ ${t.bout(2)}` : `${t.bout(2)} ?`}
            </span>
            <span class="badge" style="color:${order23.length >= 2 ? "var(--green)" : "var(--muted)"}">
              ${order23.length >= 2 ? `✅ ${t.bout(3)}` : `${t.bout(3)} ?`}
            </span>
            ${liveSynergies.length ? `<span class="badge tier-UR">⚡ ${liveSynergies.map((s) => `${s.icon}${L(s, "name", ctx.lang)}`).join(" + ")}</span>` : ""}
          </div>
          <div class="sticky-actions">
            <button class="btn sec sm" id="btnAbandonAct2">🏳️ ${zh ? "放弃" : "Quit"}</button>
            <button class="btn sec sm" id="btnReset23">${t.resetOrder}</button>
            <button class="btn" id="btnRunAct2" ${canResolve ? "" : "disabled"}>🔥 ${zh ? "决胜变阵开打！" : "Lock Pivot & Clash!"}</button>
          </div>
        </div>
      </div>
    </div>`;

  attachHoloTilt(root);
  bindDuelSubNav(root, ctx, () => renderAct2(root, ctx, false));
  root.querySelector("#btnAbandonAct2").onclick = () => {
    if (!confirm(zh ? "确定放弃当前盲斗并返回匹配大厅？（本局不计奖励）" : "Abandon this match and return to Lobby?")) return;
    resetDuelState();
    ctx.refreshNav?.();
    renderDuelLobby(root, ctx);
  };

  const activePivotCard = selected23Cards[selected23Cards.length - 1] || null;
  root.querySelectorAll("[data-p23]").forEach((el) => {
    const iid = Number(el.dataset.p23);
    const cardObj = myRem3.find((c) => c.iid === iid);
    el.addEventListener("mouseenter", () => paintOpponentMatchups(root, cardObj, botRem3, ctx.lang));
    el.addEventListener("mouseleave", () => paintOpponentMatchups(root, activePivotCard, botRem3, ctx.lang));
    el.onclick = () => {
      const pos = order23.indexOf(iid);
      if (pos >= 0) order23.splice(pos, 1);
      else if (order23.length < 2) order23.push(iid);
      persistActiveDuel(ctx.profile?.id);
      renderAct2(root, ctx, false);
    };
  });
  paintOpponentMatchups(root, activePivotCard, botRem3, ctx.lang);
  root.querySelectorAll("[data-t2]").forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.t2;
      act2Tactic = act2Tactic?.id === id ? null : { id, slot: act2Tactic?.slot || 2 };
      persistActiveDuel(ctx.profile?.id);
      renderAct2(root, ctx, false);
    };
  });
  root.querySelectorAll("[data-tslot]").forEach((b) => {
    b.onclick = () => {
      if (act2Tactic) act2Tactic.slot = Number(b.dataset.tslot);
      persistActiveDuel(ctx.profile?.id);
      renderAct2(root, ctx, false);
    };
  });
  root.querySelector("#btnReset23").onclick = () => {
    order23 = [];
    persistActiveDuel(ctx.profile?.id);
    renderAct2(root, ctx, false);
  };

  root.querySelector("#btnRunAct2").onclick = async () => {
    const btn = root.querySelector("#btnRunAct2");
    btn.disabled = true;
    const res = await apiPost("/api/v1/duel-resolve", {
      stage2_token: act1Res.stage2_token,
      order23,
      tactic: act2Tactic,
      use_shield: true,
    });
    if (!res.ok) {
      ctx.toast(res.data.error || "Resolve failed");
      resetDuelState();
      ctx.refreshNav?.();
      return renderDuelLobby(root, ctx);
    }
    finalResult = res.data;
    try { sessionStorage.removeItem(ACTIVE_DUEL_KEY); } catch {}
    ctx.setProfile(res.data.profile);
    if (res.data.daily_crates_awarded) {
      ctx.toast(zh ? "🎉 今日打满 3 局！已发放 +2 个免费木箱！" : "🎉 3 Daily Duels complete! +2 Free Crates awarded!");
    }
    if (res.data.shield_saved) {
      ctx.toast(zh ? "🛡️ 连胜护盾自动生效！你的连胜纪录已保住！" : "🛡️ Streak Shield saved your win streak!");
    }
    if (res.data.challenge_outcome?.dethroned_now) {
      ctx.toast(zh ? `👑 成功撞翻擂主 ${res.data.challenge_outcome.owner_tag}！赢得 DETHRONED 印章！` : `👑 You DETHRONED ${res.data.challenge_outcome.owner_tag}!`);
    }
    renderFinalResult(root, ctx, true);
    if (res.data.prompt_oopbuy_bind) {
      setTimeout(() => {
        if (ctx.tab === "duel" && !ctx.profile?.oopbuy?.bound) {
          openFirstDuelOopbuyPrompt(ctx);
        }
      }, instantReveal ? 1200 : 4200);
    }
  };

  // 第 1 幕点击开撞后：立即自动定位到第 1 场对撞舞台并播放激燃战斗动画！
  if (animateBout1) {
    playProBoutAnimation(root, b1, 0, ctx, run, "b1");
  }
}

// ---------------------------------------------------------------- 终局激战（自动追踪镜头滚至第 2 场 -> 第 3 场 -> 胜利横幅）
function renderFinalResult(root, ctx, animate = false) {
  const zh = ctx.lang === "zh";
  const t = tOf(ctx.lang);
  const r = finalResult;
  const run = ++revealSeq;
  animate = animate && !instantReveal;
  const later = animate ? "later" : "later shown";

  const roundsHtml = r.rounds
    .map((rd, i) => renderProArenaHtml(rd, i, ctx, { animateStart: animate && i >= 1, idPrefix: "v1" }))
    .join("");

  const synBar = `
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin:8px 0;font-size:12px">
      <div><strong>${zh ? "你的激活羁绊：" : "Your Synergies:"}</strong> ${(r.player_synergies || []).length ? r.player_synergies.map((s) => `<span class="badge tier-UR">${s.icon} ${esc(L(s, "name", ctx.lang))}</span>`).join(" ") : `<span style="color:var(--muted)">${zh ? "无" : "None"}</span>`}</div>
      <div><strong>${zh ? "对手激活羁绊：" : "Opponent Synergies:"}</strong> ${(r.bot_synergies || []).length ? r.bot_synergies.map((s) => `<span class="badge">${s.icon} ${esc(L(s, "name", ctx.lang))}</span>`).join(" ") : `<span style="color:var(--muted)">${zh ? "无" : "None"}</span>`}</div>
    </div>`;

  const spot = r.slab_spotlight;
  const spotHtml = spot ? `
    <div class="tape-lock" style="max-width:100%;margin:12px 0">
      <div class="tape-lock-inner" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <div>
          <div class="badge tier-UR">✨ ${esc(spot.reason)}</div>
          <div style="font-weight:900;font-size:15px;margin-top:6px;color:var(--gold)">
            ${zh ? `史诗高光！给《${esc(spot.short_title)}》装上金缮硬壳，抢占全服唯一编号 ${esc(spot.next_serial)}！` : `Epic clutch! Encase "${esc(spot.short_title)}" in Kintsugi Gold & claim Global Serial ${esc(spot.next_serial)}!`}
          </div>
          <div style="font-size:12px;color:var(--muted);margin-top:3px">
            ${zh ? `永久记录 Shatter Ledger 累计击杀并同步印上战报图！（${spot.first_discount ? "首单 \$0.99" : "\$1.99"} Mock）` : `Tracks lifetime Shatter Ledger kills live on your battle card! (${spot.first_discount ? "\$0.99 First Slab" : "\$1.99"} Mock)`}
          </div>
        </div>
        <button class="btn" id="btnInstantSlab">${zh ? `🛡️ 抢占 ${esc(spot.next_serial)} 装壳` : `🛡️ Claim ${esc(spot.next_serial)} Now`}</button>
      </div>
    </div>` : "";

  root.innerHTML = `
    <div class="panel">
      ${renderDuelSubNav(ctx, 3)}
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:8px" id="v1topBanner">
        <div class="${later}" id="v1head">
          <h2 style="margin:0;color:${r.match_win ? "#4ade80" : "#ff6b6b"}">
            ${r.match_win ? t.matchWon : t.matchLost}
            <span style="color:var(--gold);margin-left:6px">${r.player_wins} — ${r.bot_wins} ${zh ? "分" : "pts"}</span>
            <span class="badge" style="margin-left:8px;color:var(--gold)">+${r.dust_reward} ✨ ${zh ? "金粉" : "Dust"}</span>
          </h2>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${animate ? `<button class="chip-btn" id="btnSkip">${t.skip}</button>` : ""}
          <button class="chip-btn" id="btnInst">${t.instant(instantReveal)}</button>
          <button class="btn blue sm" id="btnJumpFlex">📸 ${zh ? "晒图发 Discord" : "Flex PNG"}</button>
          <button class="btn sec sm" id="btnBackLobby">🏛️ ${zh ? "返回大厅" : "Lobby"}</button>
          <button class="btn sm" id="btnNextDuel">⚔️ ${zh ? "再次匹配" : "Match Again"}</button>
        </div>
      </div>

      ${synBar}

      <p class="${later}" id="v1flav" style="background:#1c2333;padding:10px 12px;border-radius:8px;border-left:4px solid var(--gold);margin:8px 0">
        <strong>${zh ? `高光（第 ${r.highlight_slot} 场）：` : `Highlight (Bout ${r.highlight_slot}):`}</strong> ${esc(L(r, "flavor_copy", ctx.lang))}
      </p>

      ${roundsHtml}

      <div class="${later}" id="v1after">
        ${spotHtml}
        <div id="v1StudioMount"></div>
      </div>
    </div>`;

  bindDuelSubNav(root, ctx, () => renderFinalResult(root, ctx, false));
  mountShareStudio(root.querySelector("#v1StudioMount"), r, ctx);

  const skipBtn = root.querySelector("#btnSkip");
  if (skipBtn) skipBtn.onclick = () => renderFinalResult(root, ctx, false);
  root.querySelector("#btnInst").onclick = () => {
    instantReveal = !instantReveal;
    localStorage.setItem("cc_instant", instantReveal ? "1" : "0");
    renderFinalResult(root, ctx, false);
  };
  const jumpFlex = root.querySelector("#btnJumpFlex");
  if (jumpFlex) {
    jumpFlex.onclick = () => {
      if (animate) {
        renderFinalResult(root, ctx, false);
        requestAnimationFrame(() => {
          root.querySelector("#v1StudioMount")?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
      } else {
        root.querySelector("#v1StudioMount")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    };
  }
  root.querySelector("#btnBackLobby").onclick = () => { resetDuelState(); renderDuelLobby(root, ctx); };
  root.querySelector("#btnNextDuel").onclick = () => startDeal(root, ctx);

  const slabBtn = root.querySelector("#btnInstantSlab");
  if (slabBtn && spot) {
    slabBtn.onclick = async () => {
      const res = await apiPost("/api/v1/shop-mock", {
        sku: "curator_slab",
        iid: spot.iid,
        foil: "kintsugi",
        label: "CLUTCH LEGEND",
        age_confirmed: true,
      });
      if (!res.ok) return ctx.toast(res.data.error || "Failed");
      ctx.setProfile(res.data.profile);
      const slabObj = res.data.profile.slabs[String(spot.iid)];
      r.rounds.forEach((rd) => { if (rd.player.iid === spot.iid) rd.player.slab = slabObj; });
      r.slab_spotlight = null;
      ctx.toast(zh ? `🛡️ 装壳成功！全服唯一编号 ${slabObj.serial} 已同步印上战报图！` : `🛡️ Slabbed! Global Serial ${slabObj.serial} live on card!`);
      renderFinalResult(root, ctx, false);
    };
  }

  if (animate) {
    (async () => {
      const alive = () => run === revealSeq && root.querySelector("#v1arena1");
      // 自动逐场追踪滚动并播放第 2 场 & 第 3 场高燃对撞！
      for (const i of [1, 2]) {
        if (!alive()) return;
        await playProBoutAnimation(root, r.rounds[i], i, ctx, run, "v1");
      }
      if (!alive()) return;
      playVictory(Boolean(r.match_win));
      root.querySelector("#v1head")?.classList.add("shown");
      root.querySelector("#v1flav")?.classList.add("shown");
      root.querySelector("#v1after")?.classList.add("shown");
      root.querySelector("#btnSkip")?.remove();
      smoothFocus(root.querySelector("#v1topBanner"), "start");
    })();
  } else {
    smoothFocus(root.querySelector("#v1topBanner"), "start");
  }
}

// ---------------------------------------------------------------- 📜 战斗历史回看视图（最近 20 场完整战绩 + 每回合战报）
async function renderHistoryView(root, ctx) {
  const zh = ctx.lang === "zh";
  const t = tOf(ctx.lang);
  root.innerHTML = `<div class="panel">${renderDuelSubNav(ctx, 0)}<p>${zh ? "正在加载你的战斗历史档案…" : "Loading your battle history…"}</p></div>`;
  bindDuelSubNav(root, ctx, () => renderHistoryView(root, ctx));

  const res = await apiGet("/api/v1/duel-history");
  if (!res.ok) {
    root.innerHTML = `<div class="panel">${renderDuelSubNav(ctx, 0)}<p>${esc(res.data.error || "Failed to load history")}</p></div>`;
    bindDuelSubNav(root, ctx, () => renderHistoryView(root, ctx));
    return;
  }

  const { stats, history } = res.data;
  const listHtml = history.length
    ? history.map((h) => {
        const synChips = (h.player_synergies || [])
          .map((s) => `<span class="badge tier-UR" style="font-size:10px">${s.icon} ${esc(L(s, "name", ctx.lang))}</span>`)
          .join(" ");
        const boutsHtml = (h.rounds || []).map((rd) => {
          const won = rd.sim?.aWins;
          const tacTxt = [
            rd.sim?.tacticA ? `${zh ? "我" : "U"}:${tacticBadgeText(rd.sim.tacticA, ctx.lang)}` : "",
            rd.sim?.tacticB ? `${zh ? "敌" : "O"}:${tacticBadgeText(rd.sim.tacticB, ctx.lang)}` : "",
          ].filter(Boolean).join(" · ");
          return `
            <div class="hist-bout-chip ${won ? "won" : "lost"}">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <strong>${t.bout(rd.slot)} ${rd.sim?.boutValue >= 2 ? "🔥2pt" : ""}</strong>
                <span style="color:${won ? "var(--green)" : "var(--red)"};font-weight:800">${won ? (zh ? "胜" : "WIN") : (zh ? "负" : "LOSS")}</span>
              </div>
              <div style="display:flex;align-items:center;gap:6px">
                <img src="${esc(rd.player?.img_url || "")}" style="width:36px;height:36px;object-fit:contain;background:#070a10;border-radius:5px;flex-shrink:0" />
                <div style="min-width:0;flex:1">
                  <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:700">${esc(rd.player?.short_title || "")}</div>
                  <div style="color:var(--muted);font-size:10px">vs ${esc(rd.bot?.short_title || "")}</div>
                </div>
                <img src="${esc(rd.bot?.img_url || "")}" style="width:36px;height:36px;object-fit:contain;background:#070a10;border-radius:5px;flex-shrink:0;opacity:.85" />
              </div>
              ${tacTxt ? `<div style="color:var(--gold);font-size:10px;margin-top:4px">${esc(tacTxt)}</div>` : ""}
              ${boutCombatHintHtml(rd.sim, ctx.lang)}
            </div>`;
        }).join("");

        const detailsHtml = (h.rounds || []).map((rd) => {
          const lines = (rd.sim?.log || [])
            .map((e) => `R${e.r}: ${t.you}→${e.dmgA}${e.critA ? "💥" : ""}${e.dodgeB ? "⚡" : ""} | ${t.bot}→${e.dmgB}${e.critB ? "💥" : ""}${e.dodgeA ? "⚡" : ""} (HP ${e.hpA}/${e.hpB})`)
            .join(" · ");
          return `<div style="margin:4px 0"><strong>${t.bout(rd.slot)}</strong>（${esc(rd.player?.short_title || "")} vs ${esc(rd.bot?.short_title || "")}）：<span style="color:var(--muted)">${esc(lines)}</span></div>`;
        }).join("");

        return `
          <div class="hist-card ${h.match_win ? "win" : "lose"}">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="badge" style="background:${h.match_win ? "rgba(63,185,80,.2)" : "rgba(255,93,93,.2)"};color:${h.match_win ? "#4ade80" : "#ff6b6b"};font-weight:900">
                  ${h.match_win ? (zh ? "🏆 胜利" : "🏆 WIN") : (zh ? "💀 落败" : "💀 LOSS")} ${h.player_pts} - ${h.bot_pts}
                </span>
                ${h.challenge_code ? `<span class="badge tier-UR">⚔️ /r/${esc(h.challenge_code)}</span>` : ""}
                ${synChips}
              </div>
              <span style="font-size:11px;color:var(--muted)">${formatTimeAgo(h.created_at, zh)}</span>
            </div>
            <div style="font-size:12px;color:#cbd5e1;margin-top:6px">
              💬 ${esc(L(h, "flavor_copy", ctx.lang) || "")}
            </div>
            <div class="hist-bouts">${boutsHtml}</div>
            <details style="margin-top:8px;font-size:11px;color:var(--muted)">
              <summary style="cursor:pointer;color:#93c5fd">${zh ? "展开逐回合交锋日志" : "Inspect round-by-round log"}</summary>
              <div style="margin-top:6px;background:#0a0e17;padding:8px 10px;border-radius:8px;line-height:1.6">${detailsHtml}</div>
            </details>
          </div>`;
      }).join("")
    : `<div style="text-align:center;padding:28px;color:var(--muted)">
        <div style="font-size:28px;margin-bottom:8px">📜</div>
        <div>${zh ? "你还没有历史战绩——快去打完第 1 局展柜盲斗，每场精彩对撞都会自动存入这里！" : "No duels recorded yet — play your first blind duel and every bout will be archived here!"}</div>
        <button class="btn sm" id="btnHistGoPlay" style="margin-top:12px">⚔️ ${zh ? "立即开打第 1 局" : "Play First Duel"}</button>
      </div>`;

  root.innerHTML = `
    <div class="panel">
      ${renderDuelSubNav(ctx, 0)}
      <div class="hist-stats">
        <div class="hist-stat-box">
          <div style="font-size:11px;color:var(--muted)">${zh ? "累计对局" : "Total Duels"}</div>
          <div style="font-size:22px;font-weight:900;color:var(--gold)">${stats.total_duels}</div>
        </div>
        <div class="hist-stat-box">
          <div style="font-size:11px;color:var(--muted)">${zh ? "累计胜场" : "Wins"}</div>
          <div style="font-size:22px;font-weight:900;color:var(--green)">${stats.total_wins}</div>
        </div>
        <div class="hist-stat-box">
          <div style="font-size:11px;color:var(--muted)">${zh ? "生涯胜率" : "Win Rate"}</div>
          <div style="font-size:22px;font-weight:900;color:#93c5fd">${stats.win_rate}%</div>
        </div>
        <div class="hist-stat-box">
          <div style="font-size:11px;color:var(--muted)">${zh ? "当前连胜" : "Win Streak"}</div>
          <div style="font-size:22px;font-weight:900;color:#f59e0b">🔥 ${stats.win_streak}</div>
        </div>
      </div>
      ${listHtml}
    </div>`;

  bindDuelSubNav(root, ctx, () => renderHistoryView(root, ctx));
  const goPlay = root.querySelector("#btnHistGoPlay");
  if (goPlay) goPlay.onclick = () => {
    subTab = "play";
    renderDuelView(root, ctx);
  };
}

export function renderDuelView(root, ctx) {
  hydratePersistedDuel(ctx.profile?.id);
  if (subTab === "boss") {
    root.innerHTML = `<div class="panel" style="padding:10px 14px;margin-bottom:12px" id="duelSubNavHost">${renderDuelSubNav(ctx, 0)}</div><div id="duelModeBody"></div>`;
    bindDuelSubNav(root, ctx, () => renderDuelView(root, ctx));
    renderBossView(root.querySelector("#duelModeBody"), ctx, true);
    return;
  }
  if (subTab === "cup") {
    root.innerHTML = `<div class="panel" style="padding:10px 14px;margin-bottom:12px" id="duelSubNavHost">${renderDuelSubNav(ctx, 0)}</div><div id="duelModeBody"></div>`;
    bindDuelSubNav(root, ctx, () => renderDuelView(root, ctx));
    renderCupView(root.querySelector("#duelModeBody"), ctx, true);
    return;
  }
  if (subTab === "gauntlet") {
    root.innerHTML = `<div class="panel" style="padding:10px 14px;margin-bottom:12px" id="duelSubNavHost">${renderDuelSubNav(ctx, 0)}</div><div id="duelModeBody"></div>`;
    bindDuelSubNav(root, ctx, () => renderDuelView(root, ctx));
    renderGauntletView(root.querySelector("#duelModeBody"), ctx, "");
    return;
  }
  if (subTab === "room") {
    root.innerHTML = `<div class="panel" style="padding:10px 14px;margin-bottom:12px" id="duelSubNavHost">${renderDuelSubNav(ctx, 0)}</div><div id="duelModeBody"></div>`;
    bindDuelSubNav(root, ctx, () => renderDuelView(root, ctx));
    const body = root.querySelector("#duelModeBody");
    if (pendingRoomCode) {
      const code = pendingRoomCode;
      pendingRoomCode = "";
      joinRoomByCode(code, body, ctx, "");
      return;
    }
    renderRoomView(body, ctx, "");
    return;
  }
  if (subTab === "history") return renderHistoryView(root, ctx);
  if (finalResult) return renderFinalResult(root, ctx, false);
  if (act1Res) return renderAct2(root, ctx, false);
  if (deal) return renderAct1(root, ctx);
  renderDuelLobby(root, ctx);
}
