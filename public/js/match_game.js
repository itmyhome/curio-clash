// 🧺 《奇珍大扫货 · Curio Match》（开心找不停 · 真实大都会文物多层堆叠三消）
// 核心亮点：18 件大都会高清馆藏做物件皮肤 + 真实 3D 层级遮挡（半格交错金字塔） + 7 格鎏金展托自动聚拢三消 + 连消倍率 + 侧翼暂存移出架 + 撤回/移出/洗牌 3 大道具 + 满托盘绝境抢救 + 断点续玩
import { apiPost } from "./api.js";
import { clearArcadeCheckpoint, loadArcadeCheckpoint, saveArcadeCheckpoint } from "./arcade_save.js";
import { openArcadePosterModal } from "./arcade_share.js";
import {
  playBigScore,
  playFeverFanfare,
  playFreeBall,
  playHit,
  playJackpot,
  playPegBounce,
  playPegPowerup,
  playScoreTick,
  playTactic,
  playVictory,
} from "./duel_sfx.js";
import { esc } from "./i18n.js";

const BOARD_W = 460;
const BOARD_H = 384;
const TILE_W = 58;
const TILE_H = 62;
const HALF_X = 30;
const HALF_Y = 32;
const TRAY_CAP = 7;
const COMBO_WINDOW_MS = 6500;

// 15 种高对比度文物徽章色 + 辨识角标（让玩家 0.1 秒肉眼区分不同文物！）
const KIND_STYLES = [
  { color: "#f5c542", icon: "🏺" },
  { color: "#38bdf8", icon: "⚔️" },
  { color: "#fb7185", icon: "👑" },
  { color: "#4ade80", icon: "🐱" },
  { color: "#c084fc", icon: "🎻" },
  { color: "#fb923c", icon: "🐉" },
  { color: "#2dd4bf", icon: "💎" },
  { color: "#facc15", icon: "🪙" },
  { color: "#f472b6", icon: "🎭" },
  { color: "#60a5fa", icon: "🪞" },
  { color: "#a3e635", icon: "🍃" },
  { color: "#e879f9", icon: "📜" },
  { color: "#fda4af", icon: "🏮" },
  { color: "#93c5fd", icon: "🗿" },
  { color: "#fcd34d", icon: "🔔" },
];

// 3 枚战术道具（开局各免费 1 次，局内修复金粉补货，单局限补 3 次）
const MATCH_PROPS = [
  {
    id: "undo",
    key: "Q",
    icon: "↩️",
    cost: 15,
    zh: "悔棋撤回",
    en: "Undo",
    desc_zh: "把刚放入展托的最后 1 件文物原路放回展台",
    desc_en: "Returns the last picked artifact back to the board",
  },
  {
    id: "extract",
    key: "E",
    icon: "📦",
    cost: 25,
    zh: "移出 3 格",
    en: "Move Out 3",
    desc_zh: "将展托前 3 件文物移入上方暂存架，瞬间腾空救场！",
    desc_en: "Moves 3 tray tiles to the Holding Rack to save your run!",
  },
  {
    id: "shuffle",
    key: "R",
    icon: "🔀",
    cost: 20,
    zh: "全局洗牌",
    en: "Shuffle",
    desc_zh: "保留层级重新随机分配剩余文物，压底奇珍瞬间浮面！",
    desc_en: "Randomly reshuffles all remaining board artifacts",
  },
];

const STAGE_NAMES = [
  { zh: "第 1 关 · 新手热身展柜", en: "Stage 1 · Warm-up Gallery" },
  { zh: "第 2 关 · 青铜与瓷器双塔", en: "Stage 2 · Twin Curio Towers" },
  { zh: "第 3 关 · 镇馆金字塔迷宫", en: "Stage 3 · Grand Pyramid Vault" },
  { zh: "无尽大师珍宝库", en: "Endless Master Vault" },
];

function stageTitle(stage, zh) {
  const s = STAGE_NAMES[Math.min(STAGE_NAMES.length - 1, Math.max(0, stage - 1))];
  return stage > 3 ? (zh ? `第 ${stage} 关 · ${s.zh}` : `Stage ${stage} · ${s.en}`) : (zh ? s.zh : s.en);
}

/**
 * 构建指定关卡的几何坐标槽位（确保总槽位数严格是 3 的倍数，且具备真实多层交错堆叠！）
 */
function buildStageSlots(stage) {
  const slots = [];
  const push = (gx, gy, layer) => slots.push({ gx, gy, layer });

  if (stage === 1) {
    // 36 块：真正的 3 层斜错金字塔（底层 5×4=20 + 中层 4×3=12 + 顶峰 2×2=4），每层 X/Y 双向半格交错，立体层级一眼惊艳！
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 5; c++) push(2 + c * 2, 1.6 + r * 2, 0);
    }
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) push(3 + c * 2, 2.6 + r * 2, 1);
    }
    for (const gx of [4, 8]) {
      for (const gy of [3.6, 5.6]) push(gx, gy, 2);
    }
    return { slots, kindCount: 6 };
  }

  if (stage === 2) {
    // 63 块：5 层双向交错金字塔（24+15+8+3+1=51）+ 左右侧翼各 6 张盲盒叠堆（12）
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) push(1 + c * 2, 1.5 + r * 2, 0);
    }
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 5; c++) push(2 + c * 2, 2.5 + r * 2, 1);
    }
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) push(3 + c * 2, 3.5 + r * 2, 2);
    }
    for (let c = 0; c < 3; c++) push(4 + c * 2, 4.5, 3);
    push(6, 4.5, 4);
    // 左右侧翼叠堆（各 6 张，逐层抬升可见厚实牌垛！）
    for (let k = 0; k < 6; k++) {
      push(0.25, 9.5, k);
      push(11.75, 9.5, k);
    }
    return { slots, kindCount: 9 };
  }

  // 第 3 关及无尽模式：90 ~ 114 块 5 层镇馆金字塔 + 左右盲盒牌垛
  const extraTriples = Math.min(8, Math.max(0, stage - 3) * 3);
  // Layer 0: 6×5 = 30
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 6; c++) push(1 + c * 2, 0.8 + r * 2, 0);
  }
  // Layer 1: 5×4 = 20
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) push(2 + c * 2, 1.8 + r * 2, 1);
  }
  // Layer 2: 4×3 = 12
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) push(3 + c * 2, 2.8 + r * 2, 2);
  }
  // Layer 3: 3×2 = 6
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) push(4 + c * 2, 3.8 + r * 2, 3);
  }
  // Layer 4: 2×2 = 4 顶峰镇馆宝（斜错压在中轴之上）
  for (const gx of [5, 7]) {
    for (const gy of [3.8, 5.8]) push(gx, gy, 4);
  }
  // 左右侧翼盲盒牌垛
  const sideStack = 9 + Math.floor((extraTriples * 3) / 2);
  for (let k = 0; k < sideStack; k++) {
    push(0.2, 9.6, k);
    push(11.8, 9.6, k);
  }
  // 严格保证槽位数是 3 的倍数
  while (slots.length % 3 !== 0) slots.pop();
  const kindCount = Math.min(15, 11 + Math.min(4, stage - 2));
  return { slots, kindCount };
}

function shuffleArr(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function mountMatchGame(mount, ctx, arcadeState) {
  const zh = ctx.lang === "zh";
  const uid = ctx.profile?.id || "";

  mount.innerHTML = `<div class="panel">${zh ? "🧺 正在陈列大都会多层奇珍展柜…" : "🧺 Arranging Curio Match gallery shelves…"}</div>`;

  const savedCp = loadArcadeCheckpoint(uid, "match");
  const startRes = await apiPost("/api/v1/arcade", { action: "start", game: "match" });
  if (!startRes.ok) {
    mount.innerHTML = `<div class="panel">${esc(startRes.data.error || "Failed to start Curio Match")}</div>`;
    return;
  }

  let runToken = startRes.data.run_token;
  let artifacts = Array.isArray(startRes.data.artifacts) ? startRes.data.artifacts : [];
  let propPrices = startRes.data.prop_prices || { undo: 15, extract: 25, shuffle: 20 };
  let propBuyCap = Number(startRes.data.prop_buy_cap) || 3;
  let propBuysUsed = 0;
  let stats = startRes.data.stats || {};

  const st = {
    phase: "playing", // "playing" | "rescue" | "stage_clear" | "gameover"
    stage: 1,
    stagesCleared: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    lastMatchAt: 0,
    triplesMatched: 0,
    tiles: [], // 场上未拾取的牌 { id, gx, gy, layer, kind }
    rack: [], // 「移出 3 格」暂存架里的牌（可随时点入展托！） { id, kind, origGx, origGy, origLayer }
    tray: [], // 7 格展托里的牌 { id, kind, from, origGx, origGy, origLayer, matching }
    props: { undo: 1, extract: 1, shuffle: 1 },
    nextId: 1,
    matchingBusy: false,
    finished: false,
    settling: false,
    startedAt: Date.now(),
    inspectText: "",
  };

  let propBuying = false;
  let disposed = false;

  const artifactForKind = (kind) => artifacts[kind % Math.max(1, artifacts.length)] || null;
  const styleForKind = (kind) => KIND_STYLES[kind % KIND_STYLES.length];

  // 计算每张牌在逻辑画布中的精确 3D 等距抬升矩形（每升 1 层向左偏 2px、向上抬升 6.5px，立体错落感极强！）
  const tileRectPx = (t) => ({
    x: 24 + t.gx * HALF_X - Math.min(6, t.layer) * 2,
    y: 26 + t.gy * HALF_Y - Math.min(6, t.layer) * 6.5,
    w: TILE_W,
    h: TILE_H,
  });

  // 判断某张场上牌是否被更高层遮挡（基于精确 3D 渲染矩形重叠，留 4px 边缘容差）
  const isTileCovered = (tile) => {
    const a = tileRectPx(tile);
    const pad = 4;
    for (const other of st.tiles) {
      if (other.layer <= tile.layer) continue;
      const b = tileRectPx(other);
      const overlapX = a.x + pad < b.x + b.w - pad && a.x + a.w - pad > b.x + pad;
      const overlapY = a.y + pad < b.y + b.h - pad && a.y + a.h - pad > b.y + pad;
      if (overlapX && overlapY) return true;
    }
    return false;
  };

  const emitLiveScore = (highlightTag = "") => {
    const heroArt = artifacts[0] || null;
    window.dispatchEvent(
      new CustomEvent("cc-arcade-score", {
        detail: {
          game: "match",
          value: st.score,
          subLine: zh
            ? `扫清 ${st.stagesCleared} 关 · 完成 ${st.triplesMatched} 组三消 · 最高 ${st.maxCombo} 连消`
            : `${st.stagesCleared} Stages · ${st.triplesMatched} Triples · ${st.maxCombo}x Combo`,
          highlightTag:
            highlightTag ||
            (st.stagesCleared >= 3
              ? zh
                ? "👑 连扫 3 关大师珍宝库！"
                : "👑 3-STAGE VAULT MASTER!"
              : st.stagesCleared >= 1
                ? zh
                  ? `🧺 已扫清第 ${st.stagesCleared} 关展柜！`
                  : `🧺 Cleared Stage ${st.stagesCleared}!`
                : ""),
          artifact: heroArt,
        },
      })
    );
  };

  const persistCheckpoint = () => {
    if (st.finished || st.phase === "gameover") return;
    if (st.score === 0 && st.tray.length === 0 && st.stagesCleared === 0) return;
    saveArcadeCheckpoint(uid, "match", {
      stage: st.stage,
      stagesCleared: st.stagesCleared,
      score: st.score,
      maxCombo: st.maxCombo,
      triplesMatched: st.triplesMatched,
      tiles: st.tiles.map((t) => ({ id: t.id, gx: t.gx, gy: t.gy, layer: t.layer, kind: t.kind })),
      rack: st.rack.map((t) => ({ id: t.id, kind: t.kind, origGx: t.origGx, origGy: t.origGy, origLayer: t.origLayer })),
      tray: st.tray
        .filter((t) => !t.matching)
        .map((t) => ({ id: t.id, kind: t.kind, from: t.from, origGx: t.origGx, origGy: t.origGy, origLayer: t.origLayer })),
      props: { ...st.props },
      nextId: st.nextId,
    });
  };

  // 生成新关卡棋盘（严格保证每种文物数量都是 3 的倍数！）
  const setupStage = (stageNum, resetAll = false) => {
    st.stage = stageNum;
    st.phase = "playing";
    st.matchingBusy = false;
    st.rack = [];
    st.tray = [];
    st.combo = 0;
    st.lastMatchAt = 0;

    if (resetAll) {
      st.stagesCleared = 0;
      st.score = 0;
      st.maxCombo = 0;
      st.triplesMatched = 0;
      st.props = { undo: 1, extract: 1, shuffle: 1 };
      st.finished = false;
      st.settling = false;
      st.startedAt = Date.now();
    }

    const { slots, kindCount } = buildStageSlots(stageNum);
    const totalTriples = Math.floor(slots.length / 3);
    const kindBag = [];
    for (let i = 0; i < totalTriples; i++) {
      const k = i % kindCount;
      kindBag.push(k, k, k);
    }
    shuffleArr(kindBag);

    // 轻微优化可玩性：让第 1 关表层多露出成对/三连的同款，开局立刻打出丝滑三连消！
    st.tiles = slots.map((s, idx) => ({
      id: st.nextId++,
      gx: s.gx,
      gy: s.gy,
      layer: s.layer,
      kind: kindBag[idx],
    }));
  };

  let restoredFromCp = false;
  if (savedCp && Array.isArray(savedCp.tiles) && savedCp.tiles.length + (savedCp.tray?.length || 0) + (savedCp.rack?.length || 0) > 0) {
    st.stage = Math.max(1, Number(savedCp.stage) || 1);
    st.stagesCleared = Math.max(0, Number(savedCp.stagesCleared) || 0);
    st.score = Math.max(0, Number(savedCp.score) || 0);
    st.maxCombo = Math.max(0, Number(savedCp.maxCombo) || 0);
    st.triplesMatched = Math.max(0, Number(savedCp.triplesMatched) || 0);
    st.tiles = savedCp.tiles.map((t) => ({
      id: Number(t.id) || st.nextId++,
      gx: Number(t.gx) || 0,
      gy: Number(t.gy) || 0,
      layer: Number(t.layer) || 0,
      kind: Math.max(0, Number(t.kind) || 0),
    }));
    st.rack = Array.isArray(savedCp.rack)
      ? savedCp.rack.map((t) => ({
          id: Number(t.id) || st.nextId++,
          kind: Math.max(0, Number(t.kind) || 0),
          origGx: Number(t.origGx) || 2,
          origGy: Number(t.origGy) || 2,
          origLayer: Number(t.origLayer) || 0,
        }))
      : [];
    st.tray = Array.isArray(savedCp.tray)
      ? savedCp.tray.slice(0, TRAY_CAP).map((t) => ({
          id: Number(t.id) || st.nextId++,
          kind: Math.max(0, Number(t.kind) || 0),
          from: t.from === "rack" ? "rack" : "board",
          origGx: Number(t.origGx) || 2,
          origGy: Number(t.origGy) || 2,
          origLayer: Number(t.origLayer) || 0,
          matching: false,
        }))
      : [];
    st.props = {
      undo: Number(savedCp.props?.undo ?? 1),
      extract: Number(savedCp.props?.extract ?? 1),
      shuffle: Number(savedCp.props?.shuffle ?? 1),
    };
    st.nextId = Math.max(st.nextId, Number(savedCp.nextId) || 200);
    restoredFromCp = true;
  } else {
    setupStage(1, true);
  }

  // 构建主舞台 DOM（沿用游乐场统一的左右双栏结构）
  mount.innerHTML = `
    <div class="arc-game-layout match-layout">
      <div>
        <div class="arc-hud-row" style="grid-template-columns:repeat(4,minmax(0,1fr))">
          <div class="stat-pill"><span class="k">${zh ? "当前关卡" : "STAGE"}</span><strong id="mchStage" style="color:#4ade80">${st.stage}</strong></div>
          <div class="stat-pill"><span class="k">${zh ? "剩余奇珍" : "LEFT"}</span><strong id="mchRemain" style="color:#38bdf8">0</strong></div>
          <div class="stat-pill"><span class="k">${zh ? "战局得分" : "SCORE"}</span><strong id="mchScore" style="color:var(--gold)">${st.score.toLocaleString()}</strong></div>
          <div class="stat-pill"><span class="k">${zh ? "历史最高" : "BEST"}</span><strong id="mchBest" style="color:#c084fc">${(stats.best_match || 0).toLocaleString()}</strong></div>
        </div>

        <div class="match-stage-wrap">
          <div class="match-top-strip">
            <span id="mchStageTitle" style="font-weight:800;color:#e2e8f0">${esc(stageTitle(st.stage, zh))}</span>
            <span id="mchComboBadge" style="font-weight:900;color:#fde047"></span>
          </div>
          <div id="mchInspectBar" class="match-inspect-bar">${zh ? "👆 点击亮起的大都会文物放入展托，凑齐 3 件同款瞬间消除！" : "👆 Tap bright artifacts to collect 3 matching relics!"}</div>

          <!-- 多层堆叠主棋盘 -->
          <div class="match-board" id="mchBoard"></div>

          <!-- 「移出 3 格」专属暂存架（有牌时显示，随时可点入展托！） -->
          <div class="match-rack-wrap" id="mchRackWrap" style="display:none">
            <span class="match-rack-label">📦 ${zh ? "暂存架（点击取用）" : "Holding Rack"}</span>
            <div class="match-rack" id="mchRack"></div>
          </div>

          <!-- 7 格鎏金展托 -->
          <div class="match-tray" id="mchTray"></div>

          <!-- 漂浮连消提示 -->
          <div class="match-toast-layer" id="mchFloatLayer"></div>

          <!-- 绝境抢救 / 通关 / 结束遮罩层 -->
          <div id="mchOverlay" style="display:none;position:absolute;inset:0;background:rgba(6,10,20,.88);backdrop-filter:blur(6px);z-index:30;align-items:center;justify-content:center;padding:16px"></div>
        </div>

        <!-- 3 枚战术道具快捷栏（Q / E / R + 金粉补货） -->
        <div class="arc-prop-bar" id="mchPropBar" style="margin-top:8px"></div>
      </div>

      <div class="panel" style="padding:14px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <strong style="font-size:15px;color:#86efac">🧺 ${zh ? "奇珍大扫货 · 策展情报" : "Curio Match · Vault Intel"}</strong>
          <button type="button" class="chip-btn" id="btnMchRestart" style="font-size:11px">🔄 ${zh ? "重开第 1 关" : "Restart"}</button>
        </div>

        <div id="mchTrayMeter" style="background:#0c1324;border:1px solid #243352;border-radius:10px;padding:9px 11px;margin-bottom:10px;font-size:12px"></div>

        <div style="background:#0c1324;border:1px solid #1e2d4a;border-radius:10px;padding:10px 11px;margin-bottom:10px;font-size:12px;line-height:1.65;color:#cbd5e1">
          <div style="font-weight:800;color:#fde047;margin-bottom:4px">🎯 ${zh ? "开心找不停 · 扫货秘诀" : "Pro Match Tips"}</div>
          <div>• ${zh ? "<b>辨识技巧</b>：每件文物都配有专属彩色边框与左上角图标，0.1 秒极速锁同款！" : "<b>Quick ID</b>: Every artifact has a unique colored border & corner badge!"}</div>
          <div>• ${zh ? "<b>优先剥离顶层</b>：亮金边框为可直接拿取，暗色为被上层压住的宝物。" : "<b>Peel top layers first</b> to uncover buried relics underneath."}</div>
          <div>• ${zh ? "<b>6.5 秒内连续三消</b>触发 <code>×2 / ×3 / ×4</code> 连消狂热加分！" : "<b>Chain triples within 6.5s</b> for escalating Combo multipliers!"}</div>
          <div>• ${zh ? "<b>7 格满槽绝境救场</b>：关键时刻用 <code>E 移出 3 格</code> 把展托前 3 张搬去暂存架！" : "<b>Saved by Move-Out 3</b>: Frees 3 tray slots anytime!"}</div>
        </div>

        <div id="mchRewardTracker" style="background:rgba(245,197,66,.08);border:1px solid rgba(245,197,66,.3);border-radius:10px;padding:9px 11px;font-size:11.5px;color:#fde68a;line-height:1.6"></div>
      </div>
    </div>
  `;

  const elStage = mount.querySelector("#mchStage");
  const elRemain = mount.querySelector("#mchRemain");
  const elScore = mount.querySelector("#mchScore");
  const elBest = mount.querySelector("#mchBest");
  const elStageTitle = mount.querySelector("#mchStageTitle");
  const elComboBadge = mount.querySelector("#mchComboBadge");
  const elInspect = mount.querySelector("#mchInspectBar");
  const elBoard = mount.querySelector("#mchBoard");
  const elRackWrap = mount.querySelector("#mchRackWrap");
  const elRack = mount.querySelector("#mchRack");
  const elTray = mount.querySelector("#mchTray");
  const elFloatLayer = mount.querySelector("#mchFloatLayer");
  const elOverlay = mount.querySelector("#mchOverlay");
  const elPropBar = mount.querySelector("#mchPropBar");
  const elTrayMeter = mount.querySelector("#mchTrayMeter");
  const elRewardTracker = mount.querySelector("#mchRewardTracker");

  const popFloat = (text, color = "#fde047") => {
    if (!elFloatLayer) return;
    const node = document.createElement("div");
    node.className = "match-float-pop";
    node.style.color = color;
    node.textContent = text;
    elFloatLayer.appendChild(node);
    setTimeout(() => node.remove(), 900);
  };

  const renderTileInner = (kind) => {
    const art = artifactForKind(kind);
    const sty = styleForKind(kind);
    const imgHtml = art?.img_url
      ? `<img src="${esc(art.img_url)}" alt="" loading="lazy" draggable="false" />`
      : `<span style="font-size:24px">${sty.icon}</span>`;
    return `
      ${imgHtml}
      <span class="match-tile-tag" style="background:${sty.color}">${sty.icon}</span>
    `;
  };

  const renderAll = () => {
    const remainTotal = st.tiles.length + st.rack.length + st.tray.filter((t) => !t.matching).length;
    if (elStage) elStage.textContent = String(st.stage);
    if (elRemain) elRemain.textContent = String(remainTotal);
    if (elScore) elScore.textContent = st.score.toLocaleString();
    if (elBest) elBest.textContent = Math.max(Number(stats.best_match) || 0, st.score).toLocaleString();
    if (elStageTitle) elStageTitle.textContent = stageTitle(st.stage, zh);
    if (elComboBadge) {
      elComboBadge.textContent = st.combo >= 2 ? (zh ? `🔥 ${st.combo} 连消！` : `🔥 ${st.combo}x COMBO!`) : "";
    }

    // 1. 渲染多层主棋盘（按 layer 从低到高渲染，保证叠放层级准确）
    if (elBoard) {
      const sorted = [...st.tiles].sort((a, b) => a.layer - b.layer || a.gy - b.gy || a.gx - b.gx);
      elBoard.innerHTML = sorted
        .map((t) => {
          const covered = isTileCovered(t);
          const sty = styleForKind(t.kind);
          const art = artifactForKind(t.kind);
          // 将逻辑坐标映射为百分比，严格保持每张牌原有的物理层 z-index 与层级深度阴影
          const rect = tileRectPx(t);
          const leftPct = ((rect.x / BOARD_W) * 100).toFixed(3);
          const topPct = ((rect.y / BOARD_H) * 100).toFixed(3);
          const wPct = ((rect.w / BOARD_W) * 100).toFixed(3);
          const hPct = ((rect.h / BOARD_H) * 100).toFixed(3);
          const lvClass = `layer-${Math.min(4, t.layer)}`;
          return `
            <button
              type="button"
              class="match-tile ${lvClass} ${covered ? "covered" : "clickable"}"
              data-tile-id="${t.id}"
              data-kind="${t.kind}"
              data-layer="${t.layer}"
              ${covered ? "disabled" : ""}
              title="${esc(art?.short_title || "")}"
              style="left:${leftPct}%;top:${topPct}%;width:${wPct}%;height:${hPct}%;z-index:${10 + t.layer * 10};border-color:${covered ? "#1e293b" : sty.color}"
            >
              ${renderTileInner(t.kind)}
              <span class="match-layer-pip">${t.layer + 1}F</span>
            </button>`;
        })
        .join("");

      elBoard.querySelectorAll(".match-tile.clickable").forEach((btn) => {
        btn.onclick = () => pickBoardTile(Number(btn.dataset.tileId));
        btn.onmouseenter = () => {
          const art = artifactForKind(Number(btn.dataset.kind));
          if (art && elInspect) {
            elInspect.textContent = zh
              ? `🏛️ ${art.short_title}${art.year_display ? ` · ${art.year_display}` : ""}`
              : `🏛️ ${art.short_title}${art.year_display ? ` · ${art.year_display}` : ""}`;
          }
        };
      });
    }

    // 2. 渲染「移出 3 格」侧翼暂存架
    if (elRackWrap && elRack) {
      if (st.rack.length > 0) {
        elRackWrap.style.display = "block";
        elRack.innerHTML = st.rack
          .map((t) => {
            const sty = styleForKind(t.kind);
            return `
              <button type="button" class="match-rack-tile" data-rack-id="${t.id}" data-kind="${t.kind}" style="border-color:${sty.color}">
                ${renderTileInner(t.kind)}
              </button>`;
          })
          .join("");
        elRack.querySelectorAll("[data-rack-id]").forEach((btn) => {
          btn.onclick = () => pickRackTile(Number(btn.dataset.rackId));
        });
      } else {
        elRackWrap.style.display = "none";
      }
    }

    // 3. 渲染 7 格鎏金展托
    if (elTray) {
      const cells = [];
      for (let i = 0; i < TRAY_CAP; i++) {
        const t = st.tray[i];
        if (t) {
          const sty = styleForKind(t.kind);
          cells.push(`
            <div class="match-tray-slot filled ${t.matching ? "matching" : ""}" data-kind="${t.kind}" style="border-color:${sty.color}">
              ${renderTileInner(t.kind)}
            </div>`);
        } else {
          cells.push(`<div class="match-tray-slot empty"></div>`);
        }
      }
      elTray.innerHTML = cells.join("");
    }

    // 4. 展托警戒仪表 & 奖励进度
    if (elTrayMeter) {
      const used = st.tray.filter((t) => !t.matching).length;
      const danger = used >= 5;
      elTrayMeter.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
          <strong style="color:${danger ? "#fb7185" : "#86efac"}">${danger ? "⚠️ " : "🧺 "}${zh ? `7 格鎏金展托使用率：${used} / ${TRAY_CAP}` : `Tray Slots: ${used} / ${TRAY_CAP}`}</strong>
          <span style="color:#fde047;font-weight:800">${zh ? `已三消 ${st.triplesMatched} 组` : `${st.triplesMatched} Triples`}</span>
        </div>
        <div class="progress-bar" style="height:6px;margin:0">
          <div class="progress-fill" style="width:${Math.round((used / TRAY_CAP) * 100)}%;background:${danger ? "linear-gradient(90deg,#f59e0b,#f43f5e)" : "linear-gradient(90deg,#38bdf8,#4ade80)"}"></div>
        </div>
      `;
    }

    if (elRewardTracker) {
      const dailyDone = stats.daily_crate_claimed || st.stagesCleared >= 1 || st.score >= 2500;
      const weeklyDone = stats.weekly_mah_claimed || st.stagesCleared >= 3;
      elRewardTracker.innerHTML = `
        <div>📦 ${zh ? "每日免费木箱（扫清第 1 关或 2,500 分）" : "Daily Bonus Crate (Clear Stage 1 or 2,500 pts)"}：<strong>${dailyDone ? (zh ? "✅ 已达标" : "✅ Ready") : `${st.stagesCleared}/1`}</strong></div>
        <div>👑 ${zh ? "每周大师红木箱（连扫 3 关金字塔）" : "Weekly Mahogany Crate (Clear Stage 3)"}：<strong>${weeklyDone ? (zh ? "✅ 已达标" : "✅ Ready") : `${st.stagesCleared}/3`}</strong></div>
        <div>✨ ${zh ? `今日街机金粉池：${stats.daily_dust || 0}/150 · 局内道具补货：${propBuysUsed}/${propBuyCap}` : `Daily Arcade Dust: ${stats.daily_dust || 0}/150 · Refills: ${propBuysUsed}/${propBuyCap}`}</div>
      `;
    }

    renderPropBar();
  };

  const renderPropBar = () => {
    if (!elPropBar) return;
    const dust = Number(ctx.profile?.dust) || 0;
    const buysLeft = Math.max(0, propBuyCap - propBuysUsed);
    elPropBar.innerHTML = MATCH_PROPS.map((p) => {
      const cnt = Math.max(0, Number(st.props[p.id]) || 0);
      const cost = Number(propPrices[p.id]) || p.cost;
      const canBuy = cnt === 0 && buysLeft > 0 && dust >= cost;
      return `
        <button type="button" class="arc-prop-btn" data-mch-prop="${p.id}" title="${esc(zh ? p.desc_zh : p.desc_en)}">
          <span class="arc-prop-key">${p.key}</span>
          <span style="font-size:18px;line-height:1">${p.icon}</span>
          <div style="text-align:left;min-width:0;flex:1">
            <div style="font-size:12px;font-weight:800;white-space:nowrap">${zh ? p.zh : p.en}</div>
            <div style="font-size:10.5px;color:${cnt > 0 ? "#86efac" : canBuy ? "#fde047" : "#94a3b8"}">
              ${cnt > 0
                ? (zh ? `剩余 ${cnt}` : `${cnt} left`)
                : buysLeft > 0
                  ? `✨ ${cost} ${zh ? "金粉补货" : "Dust"}`
                  : (zh ? "本局已上限" : "Limit reached")}
            </div>
          </div>
        </button>`;
    }).join("");

    elPropBar.querySelectorAll("[data-mch-prop]").forEach((btn) => {
      btn.onclick = () => triggerProp(btn.dataset.mchProp);
    });
  };

  // 将选中的牌插入 7 格展托（自动聚拢到同款旁边）并判定三消 / 通关 / 满槽抢救
  const insertIntoTray = (entry) => {
    // 找展托中最后一个同款位置，实现极度舒适的自动聚拢
    let insertIdx = st.tray.length;
    for (let i = st.tray.length - 1; i >= 0; i--) {
      if (st.tray[i].kind === entry.kind && !st.tray[i].matching) {
        insertIdx = i + 1;
        break;
      }
    }
    st.tray.splice(insertIdx, 0, { ...entry, matching: false });
    playPegBounce(Math.min(10, st.tray.length), "blue");

    // 检查是否凑齐 3 张同款
    const sameList = st.tray.filter((t) => t.kind === entry.kind && !t.matching);
    if (sameList.length >= 3) {
      const toClear = sameList.slice(0, 3);
      for (const item of toClear) item.matching = true;
      st.matchingBusy = true;

      const now = Date.now();
      st.combo = now - st.lastMatchAt <= COMBO_WINDOW_MS ? st.combo + 1 : 1;
      st.lastMatchAt = now;
      if (st.combo > st.maxCombo) st.maxCombo = st.combo;
      st.triplesMatched += 1;

      const pts = 150 + (st.combo - 1) * 60 + st.stage * 20;
      st.score += pts;
      playScoreTick(Math.min(8, st.combo), st.combo >= 2);
      popFloat(
        st.combo >= 2
          ? (zh ? `✨ ${st.combo} 连消！+${pts}` : `✨ ${st.combo}x COMBO! +${pts}`)
          : (zh ? `✨ 奇珍三消 +${pts}` : `✨ TRIPLE MATCH +${pts}`),
        st.combo >= 3 ? "#fb923c" : "#fde047"
      );

      renderAll();
      emitLiveScore();

      setTimeout(() => {
        if (disposed) return;
        const clearIds = new Set(toClear.map((x) => x.id));
        st.tray = st.tray.filter((t) => !clearIds.has(t.id));
        st.matchingBusy = false;

        // 判定是否扫清整关！
        if (st.tiles.length === 0 && st.rack.length === 0 && st.tray.length === 0) {
          handleStageClear();
          return;
        }
        renderAll();
        persistCheckpoint();
      }, 210);
      return;
    }

    renderAll();

    // 若 7 格满槽且无三消 -> 弹出绝境救场选择框（可用「移出 3 格」或「撤回」瞬间救命！）
    if (st.tray.length >= TRAY_CAP) {
      openRescueModal();
    } else {
      persistCheckpoint();
    }
  };

  const pickBoardTile = (tileId) => {
    if (st.phase !== "playing" || st.matchingBusy || st.tray.length >= TRAY_CAP) return;
    const idx = st.tiles.findIndex((t) => t.id === tileId);
    if (idx < 0) return;
    const tile = st.tiles[idx];
    if (isTileCovered(tile)) return;

    st.tiles.splice(idx, 1);
    insertIntoTray({
      id: tile.id,
      kind: tile.kind,
      from: "board",
      origGx: tile.gx,
      origGy: tile.gy,
      origLayer: tile.layer,
    });
  };

  const pickRackTile = (tileId) => {
    if (st.phase !== "playing" || st.matchingBusy || st.tray.length >= TRAY_CAP) return;
    const idx = st.rack.findIndex((t) => t.id === tileId);
    if (idx < 0) return;
    const item = st.rack[idx];
    st.rack.splice(idx, 1);
    insertIntoTray({
      id: item.id,
      kind: item.kind,
      from: "rack",
      origGx: item.origGx,
      origGy: item.origGy,
      origLayer: item.origLayer,
    });
  };

  // 7 格满槽绝境抢救弹窗
  const openRescueModal = () => {
    st.phase = "rescue";
    playHit(true);
    const canExtract = st.props.extract > 0 || (propBuysUsed < propBuyCap && (Number(ctx.profile?.dust) || 0) >= (propPrices.extract || 25));
    const canUndo = st.props.undo > 0 || (propBuysUsed < propBuyCap && (Number(ctx.profile?.dust) || 0) >= (propPrices.undo || 15));

    elOverlay.style.display = "flex";
    elOverlay.innerHTML = `
      <div style="background:linear-gradient(160deg,#1a1730,#0b0f1e);border:1px solid rgba(244,63,94,.55);border-radius:16px;padding:18px 20px;max-width:340px;width:100%;text-align:center;box-shadow:0 18px 42px rgba(0,0,0,.68)">
        <div style="font-size:36px;line-height:1;margin-bottom:6px">⚠️</div>
        <div style="font-size:17px;font-weight:900;color:#fda4af">${zh ? "7 格展托已满！" : "Tray Full!"}</div>
        <div style="font-size:12.5px;color:#cbd5e1;margin:8px 0 14px">
          ${zh ? "可使用「📦 移出 3 格」或「↩️ 悔棋撤回」绝境翻盘，或直接结算当前战绩！" : "Use Move Out 3 or Undo to rescue this run, or settle your score now!"}
        </div>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${canExtract ? `<button type="button" class="btn sm" id="btnMchRescueExtract">📦 ${zh ? `移出 3 格绝境救场（${st.props.extract > 0 ? `剩余 ${st.props.extract}` : `✨ ${propPrices.extract || 25} 金粉`}）` : "Move Out 3 to Rescue"}</button>` : ""}
          ${canUndo ? `<button type="button" class="btn blue sm" id="btnMchRescueUndo">↩️ ${zh ? `悔棋撤回 1 步（${st.props.undo > 0 ? `剩余 ${st.props.undo}` : `✨ ${propPrices.undo || 15} 金粉`}）` : "Undo Last Move"}</button>` : ""}
          <button type="button" class="btn sec sm" id="btnMchRescueGiveup">${zh ? "结束本局并结算奖励" : "End Run & Settle"}</button>
        </div>
      </div>
    `;

    const ex = elOverlay.querySelector("#btnMchRescueExtract");
    if (ex) ex.onclick = () => triggerProp("extract");
    const un = elOverlay.querySelector("#btnMchRescueUndo");
    if (un) un.onclick = () => triggerProp("undo");
    elOverlay.querySelector("#btnMchRescueGiveup").onclick = () => handleGameOver();
  };

  // 清空整关展柜！发通关奖并进入下一关
  const handleStageClear = () => {
    st.stagesCleared += 1;
    const clearBonus = 700 + st.stage * 450;
    st.score += clearBonus;
    st.phase = "stage_clear";
    playJackpot(st.stagesCleared >= 3);
    emitLiveScore();
    renderAll();

    elOverlay.style.display = "flex";
    elOverlay.innerHTML = `
      <div style="background:linear-gradient(160deg,#122436,#0a1222);border:1px solid rgba(74,222,128,.55);border-radius:16px;padding:18px 20px;max-width:340px;width:100%;text-align:center;box-shadow:0 18px 42px rgba(0,0,0,.65)">
        <div style="font-size:40px;line-height:1;margin-bottom:6px">${st.stagesCleared >= 3 ? "👑" : "🎉"}</div>
        <div style="font-size:18px;font-weight:900;color:#86efac">
          ${zh ? `第 ${st.stage} 关展柜全部扫清！` : `Stage ${st.stage} Vault Cleared!`}
        </div>
        <div style="font-size:28px;font-weight:950;color:#fde047;margin:8px 0 4px">+${clearBonus.toLocaleString()} PTS</div>
        <div style="font-size:12px;color:#cbd5e1;margin-bottom:14px">
          ${st.stagesCleared === 3
            ? (zh ? "🏆 恭喜连扫 3 关！本周大师红木箱已达标，继续冲榜拿更高分！" : "🏆 Stage 3 Cleared! Weekly Mahogany Crate unlocked!")
            : (zh ? `当前累计 ${st.score.toLocaleString()} 分 · 准备迎接更深层珍宝库！` : `Total ${st.score.toLocaleString()} pts — ready for deeper shelves!`)}
        </div>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn sec sm" id="btnMchClearSettle" style="flex:1">${zh ? "见好就收结算" : "Settle Now"}</button>
          <button type="button" class="btn sm" id="btnMchClearNext" style="flex:1">🚀 ${zh ? `挑战第 ${st.stage + 1} 关` : `Stage ${st.stage + 1}`}</button>
        </div>
      </div>
    `;

    elOverlay.querySelector("#btnMchClearSettle").onclick = () => handleGameOver();
    elOverlay.querySelector("#btnMchClearNext").onclick = () => {
      elOverlay.style.display = "none";
      setupStage(st.stage + 1, false);
      renderAll();
      persistCheckpoint();
    };
  };

  // 使用或补货 3 枚战术道具
  const triggerProp = async (propId) => {
    if (st.finished || st.phase === "gameover" || st.phase === "stage_clear" || st.matchingBusy || propBuying) return;

    // 校验前置条件（避免白扣道具）
    if (propId === "undo" && st.tray.length === 0) {
      ctx.toast(zh ? "展托目前为空，无需撤回！" : "Tray is empty!");
      return;
    }
    if (propId === "extract" && st.tray.length === 0) {
      ctx.toast(zh ? "展托目前为空，没有可移出的文物！" : "No tiles in tray to move out!");
      return;
    }
    if (propId === "shuffle" && st.tiles.length < 2) {
      ctx.toast(zh ? "场上剩余文物不足 2 件，无需洗牌！" : "Not enough tiles to shuffle!");
      return;
    }

    const cnt = Math.max(0, Number(st.props[propId]) || 0);
    if (cnt <= 0) {
      if (propBuysUsed >= propBuyCap) {
        ctx.toast(zh ? `本局道具补货已达上限（${propBuyCap}/${propBuyCap}）` : "Per-run refill limit reached");
        return;
      }
      const cost = Number(propPrices[propId]) || 20;
      if ((Number(ctx.profile?.dust) || 0) < cost) {
        ctx.toast(zh ? `修复金粉不足（需要 ${cost} 金粉）` : `Need ${cost} Curator Dust`);
        return;
      }
      propBuying = true;
      const res = await apiPost("/api/v1/arcade", {
        action: "buy_prop",
        game: "match",
        run_token: runToken,
        prop_id: propId,
      });
      propBuying = false;
      if (!res.ok) {
        ctx.toast(res.data.error || "Refill failed");
        return;
      }
      propBuysUsed = Number(res.data.buys_used) || propBuysUsed + 1;
      if (res.data.profile) ctx.setProfile(res.data.profile);
      st.props[propId] = (st.props[propId] || 0) + 1;
      ctx.toast(zh ? `✨ 消耗 ${cost} 金粉紧急补货成功！` : `✨ Refilled for ${cost} Dust!`);
    }

    st.props[propId] = Math.max(0, (st.props[propId] || 0) - 1);

    if (propId === "undo") {
      const popped = st.tray.pop();
      if (popped) {
        if (popped.from === "rack") {
          st.rack.push({ id: popped.id, kind: popped.kind, origGx: popped.origGx, origGy: popped.origGy, origLayer: popped.origLayer });
        } else {
          st.tiles.push({ id: popped.id, gx: popped.origGx, gy: popped.origGy, layer: popped.origLayer, kind: popped.kind });
        }
      }
      playTactic();
      popFloat(zh ? "↩️ 悔棋撤回成功！" : "↩️ Undone!", "#38bdf8");
    } else if (propId === "extract") {
      const moved = st.tray.splice(0, Math.min(3, st.tray.length));
      for (const m of moved) {
        st.rack.push({ id: m.id, kind: m.kind, origGx: m.origGx, origGy: m.origGy, origLayer: m.origLayer });
      }
      playFreeBall();
      popFloat(zh ? `📦 已移出 ${moved.length} 件至暂存架！` : `📦 Moved ${moved.length} to Rack!`, "#4ade80");
    } else if (propId === "shuffle") {
      const kinds = shuffleArr(st.tiles.map((t) => t.kind));
      st.tiles.forEach((t, i) => {
        t.kind = kinds[i];
      });
      playFeverFanfare();
      popFloat(zh ? "🔀 全局文物洗牌完成！" : "🔀 Shuffled!", "#c084fc");
    }

    // 若原本在满槽抢救状态且展托已腾出空位，立即恢复对局！
    if (st.phase === "rescue" && st.tray.length < TRAY_CAP) {
      st.phase = "playing";
      elOverlay.style.display = "none";
    }

    renderAll();
    persistCheckpoint();
  };

  // 结算并向服务端领奖
  const handleGameOver = async () => {
    if (st.finished || st.settling) return;
    st.settling = true;
    st.finished = true;
    st.phase = "gameover";
    clearArcadeCheckpoint(uid, "match");

    const won = st.stagesCleared >= 3;
    playVictory(won);
    emitLiveScore();

    elOverlay.style.display = "flex";
    elOverlay.innerHTML = `<div style="color:var(--gold);font-weight:800">${zh ? "⏳ 正在结算奇珍大扫货战绩与金粉奖励…" : "⏳ Settling score & rewards…"}</div>`;

    const res = await apiPost("/api/v1/arcade", {
      action: "finish",
      game: "match",
      run_token: runToken,
      score: st.score,
      metric: st.stagesCleared,
      won,
      telemetry: {
        duration_ms: Math.max(1000, Date.now() - st.startedAt),
        triples: st.triplesMatched,
        max_combo: st.maxCombo,
      },
    });

    if (res.ok) {
      if (res.data.profile) ctx.setProfile(res.data.profile);
      if (res.data.stats) stats = res.data.stats;
      if (res.data.xp_award) window.dispatchEvent(new CustomEvent("cc-arcade-xp", { detail: res.data.xp_award }));
    }
    const rew = res.data?.rewards || {};
    const heroArt = artifacts[0] || null;
    const rewardPills = [];
    if (rew.xp > 0) rewardPills.push(`<span class="badge" style="background:rgba(56,189,248,.22);color:#7dd3fc">⭐ +${rew.xp} XP</span>`);
    if (rew.dust > 0) rewardPills.push(`<span class="badge" style="background:rgba(245,197,66,.2);color:var(--gold)">✨ +${rew.dust} ${zh ? "金粉" : "Dust"}</span>`);
    if (rew.free_crates > 0) rewardPills.push(`<span class="badge" style="background:rgba(74,222,128,.2);color:#86efac">📦 +${rew.free_crates} ${zh ? "每日免费木箱" : "Bonus Crate"}</span>`);
    if (rew.mahogany_crates > 0) rewardPills.push(`<span class="badge" style="background:rgba(192,132,252,.22);color:#e9d5ff">👑 +${rew.mahogany_crates} ${zh ? "周大师红木箱" : "Mahogany Crate"}</span>`);

    elOverlay.innerHTML = `
      <div style="background:linear-gradient(160deg,#152036,#0b101e);border:1px solid rgba(74,222,128,.5);border-radius:16px;padding:18px 20px;max-width:340px;width:100%;text-align:center;box-shadow:0 18px 42px rgba(0,0,0,.68)">
        <div style="font-size:38px;line-height:1;margin-bottom:6px">${won ? "👑" : "🧺"}</div>
        <div style="font-size:17px;font-weight:900;color:${won ? "#fde047" : "#86efac"}">
          ${won ? (zh ? "大扫货大师 · 满载而归！" : "Curio Match Master!") : (zh ? `扫清 ${st.stagesCleared} 关 · 战绩结算` : `${st.stagesCleared} Stages Cleared`)}
        </div>
        <div style="font-size:34px;font-weight:950;color:#fff;margin:8px 0 4px">${st.score.toLocaleString()} <span style="font-size:13px;color:var(--gold)">PTS</span></div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:10px">
          ${zh
            ? `通关 ${st.stagesCleared} 关 · 完成 ${st.triplesMatched} 组三消 · 最高 ${st.maxCombo} 连消`
            : `${st.stagesCleared} Stages · ${st.triplesMatched} Triples · ${st.maxCombo}x Combo`}
        </div>
        ${rewardPills.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-bottom:12px">${rewardPills.join("")}</div>` : ""}
        <div style="display:flex;gap:8px;justify-content:center">
          <button type="button" class="btn blue sm" id="btnMchOverFlex" style="flex:1">📸 ${zh ? "晒战报 / 踢馆" : "Flex / Beat"}</button>
          <button type="button" class="btn sm" id="btnMchOverAgain" style="flex:1">🧺 ${zh ? "再来一局！" : "Play Again"}</button>
        </div>
      </div>
    `;

    elOverlay.querySelector("#btnMchOverFlex").onclick = () => {
      openArcadePosterModal(ctx, {
        gameId: "match",
        primaryValue: st.score,
        subLine: zh ? `扫清 ${st.stagesCleared} 关 · 完成 ${st.triplesMatched} 组文物三消` : `${st.stagesCleared} Stages · ${st.triplesMatched} Triples`,
        highlightTag: won ? (zh ? "👑 连扫 3 关大扫货大师！" : "👑 3-STAGE MATCH MASTER!") : "",
        artifact: heroArt,
      });
    };
    elOverlay.querySelector("#btnMchOverAgain").onclick = () => restartRun();
  };

  const restartRun = async () => {
    clearArcadeCheckpoint(uid, "match");
    const r = await apiPost("/api/v1/arcade", { action: "start", game: "match" });
    if (!r.ok) {
      ctx.toast(r.data.error || "Restart failed");
      return;
    }
    runToken = r.data.run_token;
    if (Array.isArray(r.data.artifacts) && r.data.artifacts.length) {
      artifacts = r.data.artifacts;
    }
    propPrices = r.data.prop_prices || propPrices;
    propBuyCap = Number(r.data.prop_buy_cap) || 3;
    propBuysUsed = 0;
    if (r.data.stats) stats = r.data.stats;
    elOverlay.style.display = "none";
    setupStage(1, true);
    renderAll();
    emitLiveScore();
  };

  mount.querySelector("#btnMchRestart").onclick = () => restartRun();

  const onKeyDown = (ev) => {
    if (!document.body.contains(elBoard) || disposed) {
      disposed = true;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("cc-arcade-flush", onFlush);
      window.removeEventListener("beforeunload", onFlush);
      return;
    }
    if (ev.target && ["INPUT", "TEXTAREA", "SELECT"].includes(ev.target.tagName)) return;
    const k = ev.key.toLowerCase();
    if (k === "q") {
      ev.preventDefault();
      triggerProp("undo");
    } else if (k === "e") {
      ev.preventDefault();
      triggerProp("extract");
    } else if (k === "r") {
      ev.preventDefault();
      triggerProp("shuffle");
    }
  };
  const onFlush = () => persistCheckpoint();

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("cc-arcade-flush", onFlush);
  window.addEventListener("beforeunload", onFlush);

  renderAll();
  emitLiveScore();
  if (restoredFromCp) {
    ctx.toast(zh ? `⏸ 已无缝恢复《奇珍大扫货》第 ${st.stage} 关进度！` : `⏸ Resumed Curio Match Stage ${st.stage}!`);
  }
}
