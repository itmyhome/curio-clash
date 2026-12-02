// 🧱 《奇珍破壁 · Curio Breaker》60fps 弹球打砖块肉鸽引擎（PunBall / Ball x Pit 风格）
// 核心亮点：高操控性拉弓/指哪打哪 2 次折射金色虚线瞄准 + 缝隙连弹清屏 + 真实大都会文物砖块 + 爆弹/激光/冰冻/2×2 镇馆 Boss 砖 + 7 大球体肉鸽进化 + 3 大金粉战术道具 + 断点续玩
import { apiPost } from "./api.js";
import { clearArcadeCheckpoint, loadArcadeCheckpoint, saveArcadeCheckpoint } from "./arcade_save.js";
import { openArcadePosterModal } from "./arcade_share.js";
import {
  playBigScore,
  playFeverFanfare,
  playFreeBall,
  playHit,
  playJackpot,
  playKO,
  playPegBounce,
  playPegLaunch,
  playPegPowerup,
  playTactic,
  playVictory,
} from "./duel_sfx.js";
import { esc } from "./i18n.js";

const W = 460;
const H = 580;
const PAD_X = 16;
const TOP_Y = 40;
const COLS = 7;
const ROWS = 9; // row 0..7 安全区，砖块落入 row 8 触发失败
const CELL_W = (W - PAD_X * 2) / COLS;
const CELL_H = 50;
const BRICK_GAP = 4;
const DANGER_Y = TOP_Y + 8 * CELL_H; // 440px 警戒线
const LAUNCH_Y = 528;
const BALL_R = 6.5;
const BALL_SPEED = 660;
const FIRE_INTERVAL = 0.055; // 弹球连发间隔（秒）
const MAX_ACTIVE_BALLS = 75; // 包含子母分裂球的同屏上限，稳保 60fps

// 7 大球体肉鸽进化池（每 3 波 & 每次击杀 2×2 Boss 触发三选一）
const EVOLUTIONS = [
  {
    id: "fire",
    icon: "🔥",
    zh: "烈焰爆球",
    en: "Inferno Splash",
    desc_zh: "每次撞击向周围溅射范围灼烧伤害（Lv↑ 扩大威力）",
    desc_en: "Balls deal AoE splash burn on every hit",
    maxLv: 5,
    color: "#fb923c",
  },
  {
    id: "lightning",
    icon: "⚡",
    zh: "连锁雷球",
    en: "Chain Lightning",
    desc_zh: "每累积数次命中释放连锁闪电，随机劈击 2 块文物砖",
    desc_en: "Arcs chain lightning to 2 bricks every few hits",
    maxLv: 5,
    color: "#38bdf8",
  },
  {
    id: "pierce",
    icon: "💎",
    zh: "穿透棱镜",
    en: "Prism Piercer",
    desc_zh: "每发射数颗球附带 1 颗幽灵棱镜球，无视反弹直穿砖阵！",
    desc_en: "Periodic Ghost Prism ball slices straight through bricks",
    maxLv: 5,
    color: "#c084fc",
  },
  {
    id: "split",
    icon: "🌀",
    zh: "子母分裂",
    en: "Mitosis Split",
    desc_zh: "命中砖块有概率裂变出临时子球，缝隙里越弹越多！",
    desc_en: "Chance on brick hit to spawn temporary mini-balls",
    maxLv: 5,
    color: "#2dd4bf",
  },
  {
    id: "power",
    icon: "⚔️",
    zh: "暴击重锤",
    en: "Crit Hammer",
    desc_zh: "所有弹球基础伤害 +1，并提升 2× 鎏金暴击率",
    desc_en: "+1 base ball dmg & +10% 2x Golden Crit chance",
    maxLv: 5,
    color: "#f5c542",
  },
  {
    id: "frost",
    icon: "❄️",
    zh: "霜冻之核",
    en: "Cryo Core",
    desc_zh: "每击碎 14 块砖自动触发 1 回合全体冰封（本回合不下落）",
    desc_en: "Every 14 brick kills auto-freezes board descent for 1 turn",
    maxLv: 4,
    color: "#60a5fa",
  },
  {
    id: "volley",
    icon: "🎱",
    zh: "弹仓扩容",
    en: "Ammo Surge",
    desc_zh: "立即永久获得 +3 颗常驻弹球，火力直接起飞！",
    desc_en: "Immediately gain +3 permanent balls in your volley",
    maxLv: 99,
    color: "#4ade80",
  },
];

// 3 大战术道具（开局各免费 1 次，局内可用修复金粉补货，单局限补 3 次）
const BREAKER_PROPS = [
  {
    id: "clear_bottom",
    key: "Q",
    icon: "🧨",
    cost: 25,
    zh: "震碎底排",
    en: "Row Blast",
    desc_zh: "瞬间震碎最底层所有危急砖块（对 Boss 造成 35% 巨伤）",
    desc_en: "Shatters lowest danger row (35% HP to Boss)",
  },
  {
    id: "freeze_turn",
    key: "E",
    icon: "❄️",
    cost: 20,
    zh: "寒玉定身",
    en: "Frost Lock",
    desc_zh: "冰封全场展柜：本次射击结束后所有砖块不下落 1 回合",
    desc_en: "Freezes board descent for 1 full turn",
  },
  {
    id: "double_volley",
    key: "R",
    icon: "🔥",
    cost: 30,
    zh: "双倍弹幕",
    en: "2x Volley",
    desc_zh: "下一发发射双倍数量鎏金弹球，专克 Boss 与高血砖阵！",
    desc_en: "Next shot fires 2x balls for massive burst!",
  },
];

function brickRect(b) {
  const x = PAD_X + b.col * CELL_W + BRICK_GAP / 2;
  const y = TOP_Y + b.row * CELL_H + BRICK_GAP / 2;
  const w = CELL_W * (b.w || 1) - BRICK_GAP;
  const h = CELL_H * (b.h || 1) - BRICK_GAP;
  return { x, y, w, h };
}

function clampAngle(rad) {
  // 限制发射仰角在 -171° ~ -9° 之间，避免水平死循环
  const minA = -Math.PI + 0.16;
  const maxA = -0.16;
  return Math.max(minA, Math.min(maxA, rad));
}

function hpColor(hp, maxHp) {
  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  if (ratio > 0.65) return "#f5c542";
  if (ratio > 0.35) return "#fb923c";
  return "#f43f5e";
}

export async function mountBreakerGame(mount, ctx, arcadeState) {
  const zh = ctx.lang === "zh";
  const uid = ctx.profile?.id || "";

  mount.innerHTML = `<div class="panel">${zh ? "🧱 正在布置大都会午夜奇珍砖阵…" : "🧱 Setting up Curio Breaker vault…"}</div>`;

  // 检测是否存在有效断点存档
  const savedCp = loadArcadeCheckpoint(uid, "breaker");
  const useTrial = Boolean(arcadeState?.consumeChallengeTrial);
  if (arcadeState) arcadeState.consumeChallengeTrial = false;
  const startRes = await apiPost("/api/v1/arcade", { action: "start", game: "breaker", challenge_trial: useTrial });
  if (!startRes.ok) {
    mount.innerHTML = `<div class="panel">${esc(startRes.data.error || "Failed to start Curio Breaker")}</div>`;
    return;
  }

  let runToken = startRes.data.run_token;
  let artifacts = Array.isArray(startRes.data.artifacts) ? startRes.data.artifacts : [];
  let propPrices = startRes.data.prop_prices || { clear_bottom: 25, freeze_turn: 20, double_volley: 30 };
  let propBuyCap = Number(startRes.data.prop_buy_cap) || 3;
  let propBuysUsed = 0;
  let stats = startRes.data.stats || {};

  // 预加载大都会真实文物图片
  const imgCache = new Map();
  const preloadArtifacts = (list) => {
    for (const a of list || []) {
      if (!a || !a.img_url || imgCache.has(a.iid)) continue;
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.src = a.img_url;
      imgCache.set(a.iid, im);
    }
  };
  preloadArtifacts(artifacts);

  // 核心对局状态
  const st = {
    phase: "aim", // "aim" | "shooting" | "upgrade" | "gameover"
    wave: 1,
    score: 0,
    ballCount: 5,
    baseDmg: 1,
    launchX: W / 2,
    nextLaunchX: null,
    aimAngle: -Math.PI / 2,
    isPointerAiming: false,
    speedMult: 1, // 1 | 2 | 3
    volleyElapsed: 0,
    furyActive: false, // 拾取 ⚡×2 球后本回合伤害翻倍
    freezeTurns: 0, // 冰封剩余回合数（>0 时回合结束不下落）
    doubleVolleyQueued: false, // 下一发双倍弹幕
    bricksBrokenTotal: 0,
    bricksBrokenSinceFrost: 0,
    hitsSinceLightning: 0,
    bossKills: 0,
    combo: 0,
    maxCombo: 0,
    evos: {}, // { [evoId]: lv }
    props: { clear_bottom: 1, freeze_turn: 1, double_volley: 1 },
    bricks: [], // { id, col, row, w, h, hp, maxHp, kind, artIdx, flash, laserCd }
    pickups: [], // { id, col, row, kind: "ball"|"fury", pulse }
    balls: [], // { x, y, vx, vy, pierce, mini, trail: [] }
    spawnQueue: [], // 待发射队列
    fireTimer: 0,
    particles: [],
    floats: [],
    beams: [], // 激光/闪电光束特效 { x1,y1,x2,y2,color,life,maxLife,width }
    shake: 0,
    nextId: 1,
    pendingEvolutions: 0,
    finished: false,
    settling: false,
    startedAt: Date.now(),
  };

  let rafId = 0;
  let lastTs = 0;
  let disposed = false;
  let propBuying = false;
  let evoModalLockUntil = 0;

  const evoLv = (id) => Math.max(0, Number(st.evos[id]) || 0);

  const emitLiveScore = (highlightTag = "") => {
    const heroArt = artifacts.find((a) => a.tier === "UR" || a.iconic) || artifacts[0] || null;
    window.dispatchEvent(
      new CustomEvent("cc-arcade-score", {
        detail: {
          game: "breaker",
          value: st.score,
          subLine: zh
            ? `抵达第 ${st.wave} 波 · ${st.ballCount} 颗弹球 · 最高 ${st.maxCombo} 连击`
            : `Wave ${st.wave} · ${st.ballCount} Balls · Max ${st.maxCombo}x Combo`,
          highlightTag:
            highlightTag ||
            (st.wave >= 10
              ? zh
                ? "👑 破壁第 10 波大师通关！"
                : "👑 WAVE 10 MASTER CLEAR!"
              : st.bossKills > 0
                ? zh
                  ? `💥 已击碎 ${st.bossKills} 座镇馆巨像 Boss！`
                  : `💥 ${st.bossKills} Vault Bosses Shattered!`
                : ""),
          artifact: heroArt,
        },
      })
    );
  };

  const persistCheckpoint = () => {
    if (st.finished || st.phase === "gameover") return;
    if (st.wave <= 1 && st.score === 0 && st.bricksBrokenTotal === 0) return;
    saveArcadeCheckpoint(uid, "breaker", {
      wave: st.wave,
      score: st.score,
      ballCount: st.ballCount,
      launchX: Math.round(st.launchX),
      freezeTurns: st.freezeTurns,
      doubleVolleyQueued: st.doubleVolleyQueued,
      bricksBrokenTotal: st.bricksBrokenTotal,
      bricksBrokenSinceFrost: st.bricksBrokenSinceFrost,
      bossKills: st.bossKills,
      maxCombo: st.maxCombo,
      evos: { ...st.evos },
      props: { ...st.props },
      bricks: st.bricks.map((b) => ({
        col: b.col,
        row: b.row,
        w: b.w,
        h: b.h,
        hp: b.hp,
        maxHp: b.maxHp,
        kind: b.kind,
        artIdx: b.artIdx,
      })),
      pickups: st.pickups.map((p) => ({ col: p.col, row: p.row, kind: p.kind })),
    });
  };

  // 生成新的一波顶部砖块（Row 0；每 5 波生成 2×2 镇馆巨像 Boss！）
  const spawnWaveRow = (waveNum) => {
    const occupied = new Set();
    for (const b of st.bricks) {
      for (let dc = 0; dc < (b.w || 1); dc++) {
        for (let dr = 0; dr < (b.h || 1); dr++) {
          if (b.row + dr <= 1) occupied.add(`${b.col + dc},${b.row + dr}`);
        }
      }
    }

    const isBossWave = waveNum > 0 && waveNum % 5 === 0;
    // 平滑血量曲线：前期爽快破阵，中后期考验缝隙连弹 + 球体进化协同
    const baseHp = Math.max(3, Math.round(3 + waveNum * 2.4 + Math.pow(Math.max(0, waveNum - 4), 1.32)));

    if (isBossWave) {
      // 寻找顶部可放 2×2 Boss 的列
      const candCols = [2, 3, 1, 4, 0, 5];
      let bossCol = 2;
      for (const c of candCols) {
        if (
          !occupied.has(`${c},0`) &&
          !occupied.has(`${c + 1},0`) &&
          !occupied.has(`${c},1`) &&
          !occupied.has(`${c + 1},1`)
        ) {
          bossCol = c;
          break;
        }
      }
      const urIdx = Math.max(0, artifacts.findIndex((a) => a.tier === "UR" || a.iconic));
      const bossHp = Math.round(baseHp * 5.2);
      st.bricks.push({
        id: st.nextId++,
        col: bossCol,
        row: 0,
        w: 2,
        h: 2,
        hp: bossHp,
        maxHp: bossHp,
        kind: "boss",
        artIdx: urIdx,
        flash: 0,
        laserCd: 0,
      });
      occupied.add(`${bossCol},0`);
      occupied.add(`${bossCol + 1},0`);
      occupied.add(`${bossCol},1`);
      occupied.add(`${bossCol + 1},1`);
    }

    // 决定本行空位与砖块数量（始终留至少 2 个缝隙，确保策略穿透空间！）
    const freeCols = [];
    for (let c = 0; c < COLS; c++) {
      if (!occupied.has(`${c},0`)) freeCols.push(c);
    }
    // 洗牌
    for (let i = freeCols.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [freeCols[i], freeCols[j]] = [freeCols[j], freeCols[i]];
    }

    // 每波必定放置 1 颗「+1 弹球」绿球在顶部空位，确保弹仓稳步成长
    if (freeCols.length > 0) {
      const ballCol = freeCols.pop();
      st.pickups.push({ id: st.nextId++, col: ballCol, row: 0, kind: "ball", pulse: Math.random() * 6 });
    }
    // 32% 概率额外放置 1 颗「⚡×2 狂暴」金球
    if (freeCols.length > 2 && Math.random() < 0.32) {
      const furyCol = freeCols.pop();
      st.pickups.push({ id: st.nextId++, col: furyCol, row: 0, kind: "fury", pulse: Math.random() * 6 });
    }

    const desiredBricks = Math.min(freeCols.length, isBossWave ? 3 : waveNum <= 2 ? 4 : 4 + (Math.random() < 0.55 ? 1 : 0));
    let specialSpawned = false;
    for (let i = 0; i < desiredBricks; i++) {
      const col = freeCols[i];
      let kind = "normal";
      if (!specialSpawned && waveNum >= 2 && Math.random() < 0.42) {
        const r = Math.random();
        if (r < 0.34) kind = "bomb";
        else if (r < 0.60) kind = "laser_h";
        else if (r < 0.82) kind = "laser_v";
        else kind = "frost";
        specialSpawned = true;
      }
      const jitter = 0.85 + Math.random() * 0.38;
      const mult = kind === "bomb" || kind === "frost" ? 0.85 : kind.startsWith("laser") ? 0.9 : 1.0;
      const hp = Math.max(2, Math.round(baseHp * jitter * mult));
      st.bricks.push({
        id: st.nextId++,
        col,
        row: 0,
        w: 1,
        h: 1,
        hp,
        maxHp: hp,
        kind,
        artIdx: artifacts.length ? Math.floor(Math.random() * artifacts.length) : 0,
        flash: 0,
        laserCd: 0,
      });
    }
  };

  // 初始化全新对局（开局生成 2 行，第一炮就能打出爽快连弹！）
  const initFreshBoard = () => {
    st.wave = 1;
    st.score = 0;
    st.ballCount = 5;
    st.launchX = W / 2;
    st.nextLaunchX = null;
    st.aimAngle = -Math.PI / 2 + 0.12;
    st.speedMult = 1;
    st.furyActive = false;
    st.freezeTurns = 0;
    st.doubleVolleyQueued = false;
    st.bricksBrokenTotal = 0;
    st.bricksBrokenSinceFrost = 0;
    st.hitsSinceLightning = 0;
    st.bossKills = 0;
    st.combo = 0;
    st.maxCombo = 0;
    st.evos = {};
    st.props = { clear_bottom: 1, freeze_turn: 1, double_volley: 1 };
    st.bricks = [];
    st.pickups = [];
    st.balls = [];
    st.spawnQueue = [];
    st.particles = [];
    st.floats = [];
    st.beams = [];
    st.shake = 0;
    st.pendingEvolutions = 0;
    st.phase = "aim";
    st.finished = false;
    st.settling = false;
    st.startedAt = Date.now();

    // 先生成第 1 行并下移 1 格，再生成第 2 行，开场阵型饱满不空洞
    spawnWaveRow(1);
    for (const b of st.bricks) b.row += 1;
    for (const p of st.pickups) p.row += 1;
    spawnWaveRow(1);
  };

  let restoredFromCp = false;
  if (savedCp && Array.isArray(savedCp.bricks) && savedCp.bricks.length > 0) {
    st.wave = Math.max(1, Number(savedCp.wave) || 1);
    st.score = Math.max(0, Number(savedCp.score) || 0);
    st.ballCount = Math.max(5, Number(savedCp.ballCount) || 5);
    st.launchX = Math.max(PAD_X + 20, Math.min(W - PAD_X - 20, Number(savedCp.launchX) || W / 2));
    st.freezeTurns = Math.max(0, Number(savedCp.freezeTurns) || 0);
    st.doubleVolleyQueued = Boolean(savedCp.doubleVolleyQueued);
    st.bricksBrokenTotal = Math.max(0, Number(savedCp.bricksBrokenTotal) || 0);
    st.bricksBrokenSinceFrost = Math.max(0, Number(savedCp.bricksBrokenSinceFrost) || 0);
    st.bossKills = Math.max(0, Number(savedCp.bossKills) || 0);
    st.maxCombo = Math.max(0, Number(savedCp.maxCombo) || 0);
    st.evos = savedCp.evos && typeof savedCp.evos === "object" ? { ...savedCp.evos } : {};
    st.props = {
      clear_bottom: Number(savedCp.props?.clear_bottom ?? 1),
      freeze_turn: Number(savedCp.props?.freeze_turn ?? 1),
      double_volley: Number(savedCp.props?.double_volley ?? 1),
    };
    st.bricks = savedCp.bricks.map((b) => ({
      id: st.nextId++,
      col: Math.max(0, Math.min(COLS - 1, Number(b.col) || 0)),
      row: Math.max(0, Math.min(ROWS - 2, Number(b.row) || 0)),
      w: b.w === 2 ? 2 : 1,
      h: b.h === 2 ? 2 : 1,
      hp: Math.max(1, Number(b.hp) || 1),
      maxHp: Math.max(1, Number(b.maxHp) || Number(b.hp) || 1),
      kind: String(b.kind || "normal"),
      artIdx: Math.max(0, Number(b.artIdx) || 0),
      flash: 0,
      laserCd: 0,
    }));
    st.pickups = Array.isArray(savedCp.pickups)
      ? savedCp.pickups.map((p) => ({
          id: st.nextId++,
          col: Math.max(0, Math.min(COLS - 1, Number(p.col) || 0)),
          row: Math.max(0, Math.min(ROWS - 2, Number(p.row) || 0)),
          kind: p.kind === "fury" ? "fury" : "ball",
          pulse: Math.random() * 6,
        }))
      : [];
    restoredFromCp = true;
  } else {
    initFreshBoard();
  }

  // 构建主舞台 DOM（复用游乐场统一的左右双栏响应式布局）
  mount.innerHTML = `
    <div class="arc-game-layout breaker-layout">
      <div>
        <div class="arc-hud-row" style="grid-template-columns:repeat(4,minmax(0,1fr))">
          <div class="stat-pill"><span class="k">${zh ? "当前波次" : "WAVE"}</span><strong id="brkWave" style="color:#38bdf8">${st.wave}</strong></div>
          <div class="stat-pill"><span class="k">${zh ? "战局得分" : "SCORE"}</span><strong id="brkScore" style="color:var(--gold)">${st.score.toLocaleString()}</strong></div>
          <div class="stat-pill"><span class="k">${zh ? "弹仓数量" : "BALLS"}</span><strong id="brkBalls" style="color:#4ade80">×${st.ballCount}</strong></div>
          <div class="stat-pill"><span class="k">${zh ? "历史最高" : "BEST"}</span><strong id="brkBest" style="color:#c084fc">${(stats.best_breaker || 0).toLocaleString()}</strong></div>
        </div>

        <div class="suika-canvas-wrap" style="border-color:rgba(56,189,248,.48)">
          <canvas id="breakerCanvas" width="${W}" height="${H}"></canvas>

          <div id="brkShootControls" style="display:none;position:absolute;right:10px;bottom:10px;gap:6px;z-index:5">
            <button type="button" class="chip-btn" id="btnBrkSpeed" style="background:rgba(15,23,42,.88);border-color:#38bdf8;color:#7dd3fc;font-weight:900">⏩ 1×</button>
            <button type="button" class="chip-btn" id="btnBrkRecall" style="background:rgba(15,23,42,.88);border-color:#f5c542;color:#fde047;font-weight:900">⬇️ ${zh ? "收回球" : "Recall"}</button>
          </div>

          <div id="brkOverlay" style="display:none;position:absolute;inset:0;background:rgba(6,10,20,.86);backdrop-filter:blur(6px);z-index:12;align-items:center;justify-content:center;padding:16px"></div>
        </div>

        <!-- 3 大战术道具快捷栏（Q / E / R + 金粉补货） -->
        <div class="arc-prop-bar" id="brkPropBar" style="margin-top:8px"></div>
      </div>

      <div class="panel" style="padding:14px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <strong style="font-size:15px;color:#7dd3fc">🧱 ${zh ? "奇珍破壁 · 战术情报" : "Curio Breaker · Tactical HUD"}</strong>
          <button type="button" class="chip-btn" id="btnBrkRestart" style="font-size:11px">🔄 ${zh ? "新开一局" : "Restart"}</button>
        </div>

        <div id="brkBossBar" style="background:#0c1324;border:1px solid #243352;border-radius:10px;padding:9px 11px;margin-bottom:10px;font-size:12px"></div>

        <div style="margin-bottom:10px">
          <div style="font-size:11.5px;font-weight:800;color:var(--gold);margin-bottom:6px">🧬 ${zh ? "已觉醒球体进化（每 3 波 & 击杀 Boss 三选一）" : "Active Ball Evolutions"}</div>
          <div id="brkEvoSlots" class="surv-weapon-slots"></div>
        </div>

        <div style="background:#0c1324;border:1px solid #1e2d4a;border-radius:10px;padding:10px 11px;margin-bottom:10px;font-size:12px;line-height:1.6;color:#cbd5e1">
          <div style="font-weight:800;color:#fde047;margin-bottom:4px">🎯 ${zh ? "高操控进阶秘诀" : "Pro Control Tips"}</div>
          <div>• ${zh ? "<b>按住拖拽瞄准</b>（支持 2 次墙面/砖块折射预判），松手连射！" : "<b>Drag to aim</b> with 2-bounce preview, release to volley!"}</div>
          <div>• ${zh ? "<b>找缝隙钻顶</b>：把整串弹球打进砖阵顶部，触发上百次极速连弹清屏！" : "<b>Thread the gap</b> behind bricks to trap balls at the ceiling!"}</div>
          <div>• ${zh ? "<b>首个落地球决定下回合发射点</b>，主动走位卡最刁钻的角度！" : "<b>First landed ball sets next launch X</b> — plan your angle!"}</div>
          <div>• ${zh ? "<b>特殊奇珍砖</b>：🏺 爆弹(3×3轰炸) · 🪞 铜镜(横纵激光) · ❄️ 寒玉(定身1回合)" : "<b>Special Tiles</b>: 🏺 Bomb · 🪞 Laser Mirror · ❄️ Frost"}</div>
        </div>

        <div id="brkRewardTracker" style="background:rgba(245,197,66,.08);border:1px solid rgba(245,197,66,.3);border-radius:10px;padding:9px 11px;font-size:11.5px;color:#fde68a;line-height:1.6"></div>
      </div>
    </div>
  `;

  const canvas = mount.querySelector("#breakerCanvas");
  const c = canvas.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  c.scale(dpr, dpr);

  const elWave = mount.querySelector("#brkWave");
  const elScore = mount.querySelector("#brkScore");
  const elBalls = mount.querySelector("#brkBalls");
  const elBest = mount.querySelector("#brkBest");
  const elShootCtrl = mount.querySelector("#brkShootControls");
  const btnSpeed = mount.querySelector("#btnBrkSpeed");
  const btnRecall = mount.querySelector("#btnBrkRecall");
  const elOverlay = mount.querySelector("#brkOverlay");
  const elPropBar = mount.querySelector("#brkPropBar");
  const elBossBar = mount.querySelector("#brkBossBar");
  const elEvoSlots = mount.querySelector("#brkEvoSlots");
  const elRewardTracker = mount.querySelector("#brkRewardTracker");

  const spawnParticles = (x, y, color, count = 10, speed = 160) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      st.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 2 + Math.random() * 2.8,
        color,
        life: 0.32 + Math.random() * 0.25,
        maxLife: 0.55,
      });
    }
  };

  const addFloat = (x, y, text, color = "#fde047", size = 14) => {
    if (st.floats.length > 35) st.floats.shift();
    st.floats.push({ x, y, text, color, size, life: 0.72, maxLife: 0.72 });
  };

  const updateHud = () => {
    if (elWave) elWave.textContent = String(st.wave);
    if (elScore) elScore.textContent = st.score.toLocaleString();
    if (elBalls) elBalls.textContent = st.doubleVolleyQueued ? `×${st.ballCount * 2} 🔥` : `×${st.ballCount}`;
    if (elBest) elBest.textContent = Math.max(Number(stats.best_breaker) || 0, st.score).toLocaleString();
    if (elShootCtrl) elShootCtrl.style.display = st.phase === "shooting" ? "flex" : "none";
    if (btnSpeed) btnSpeed.textContent = `⏩ ${st.speedMult}×`;

    // Boss 倒计时 / 状态条
    if (elBossBar) {
      const activeBoss = st.bricks.find((b) => b.kind === "boss");
      const wavesToBoss = 5 - (st.wave % 5 || 5);
      const statusBadges = [];
      if (st.freezeTurns > 0) statusBadges.push(`<span class="badge" style="background:rgba(96,165,250,.22);color:#93c5fd">❄️ ${zh ? `冰封 ${st.freezeTurns} 回合` : `Frozen ${st.freezeTurns}T`}</span>`);
      if (st.doubleVolleyQueued) statusBadges.push(`<span class="badge" style="background:rgba(251,146,60,.24);color:#fdba74">🔥 ${zh ? "双倍弹幕就绪" : "2x Volley Ready"}</span>`);
      if (st.furyActive) statusBadges.push(`<span class="badge" style="background:rgba(245,197,66,.24);color:#fde047">⚡ ${zh ? "狂暴 2× 伤害" : "2x Fury"}</span>`);

      if (activeBoss) {
        const pct = Math.max(0, Math.min(100, Math.round((activeBoss.hp / activeBoss.maxHp) * 100)));
        elBossBar.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px">
            <strong style="color:#fda4af">👑 ${zh ? `第 ${st.wave} 波 · 镇馆巨像 BOSS` : `Wave ${st.wave} · VAULT BOSS`}</strong>
            <strong style="color:#fde047">${activeBoss.hp} / ${activeBoss.maxHp}</strong>
          </div>
          <div class="progress-bar" style="height:7px;margin:0"><div class="progress-fill" style="width:${pct}%;background:linear-gradient(90deg,#f43f5e,#f59e0b)"></div></div>
          ${statusBadges.length ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">${statusBadges.join("")}</div>` : ""}
        `;
      } else {
        elBossBar.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
            <span style="color:#cbd5e1">👑 ${zh ? `距下一座镇馆 Boss 还有 <b style="color:#fde047">${wavesToBoss === 0 ? 5 : wavesToBoss}</b> 波` : `Next Vault Boss in <b style="color:#fde047">${wavesToBoss === 0 ? 5 : wavesToBoss}</b> waves`}</span>
            <span style="color:#94a3b8;font-size:11px">${zh ? `单球基础伤 ${1 + evoLv("power")}` : `Base Dmg ${1 + evoLv("power")}`}</span>
          </div>
          ${statusBadges.length ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">${statusBadges.join("")}</div>` : ""}
        `;
      }
    }

    // 已觉醒球体进化列表
    if (elEvoSlots) {
      const owned = EVOLUTIONS.filter((e) => evoLv(e.id) > 0);
      if (!owned.length) {
        elEvoSlots.innerHTML = `<span style="font-size:11.5px;color:var(--muted)">${zh ? "抵达第 3 波或击碎 Boss 即可解锁首次球体三选一进化！" : "Reach Wave 3 or shatter a Boss to unlock your first evolution!"}</span>`;
      } else {
        elEvoSlots.innerHTML = owned
          .map(
            (e) =>
              `<span class="surv-w-pill" style="border-color:${e.color}88;background:${e.color}1f;color:#f8fafc" title="${esc(zh ? e.desc_zh : e.desc_en)}">${e.icon} ${zh ? e.zh : e.en} <strong>Lv.${evoLv(e.id)}</strong></span>`
          )
          .join("");
      }
    }

    // 每日/每周奖励追踪条
    if (elRewardTracker) {
      const dailyDone = stats.daily_crate_claimed || st.wave >= 6 || st.score >= 3000;
      const weeklyDone = stats.weekly_mah_claimed || st.wave >= 10;
      elRewardTracker.innerHTML = `
        <div>📦 ${zh ? "每日免费木箱（抵达第 6 波或 3,000 分）" : "Daily Bonus Crate (Wave 6 or 3,000 pts)"}：<strong>${dailyDone ? (zh ? "✅ 已达标" : "✅ Ready") : `${st.wave}/6`}</strong></div>
        <div>👑 ${zh ? "每周大师红木箱（突破第 10 波）" : "Weekly Mahogany Crate (Wave 10)"}：<strong>${weeklyDone ? (zh ? "✅ 已达标" : "✅ Ready") : `${st.wave}/10`}</strong></div>
        <div>✨ ${zh ? `今日街机金粉池：${stats.daily_dust || 0}/150 · 局内道具补货：${propBuysUsed}/${propBuyCap}` : `Daily Arcade Dust: ${stats.daily_dust || 0}/150 · Refills: ${propBuysUsed}/${propBuyCap}`}</div>
      `;
    }
  };

  // 渲染 3 大战术道具栏（支持免费次数使用 + 修复金粉局内补货）
  const renderPropBar = () => {
    if (!elPropBar) return;
    const dust = Number(ctx.profile?.dust) || 0;
    const buysLeft = Math.max(0, propBuyCap - propBuysUsed);
    elPropBar.innerHTML = BREAKER_PROPS.map((p) => {
      const cnt = Math.max(0, Number(st.props[p.id]) || 0);
      const cost = Number(propPrices[p.id]) || p.cost;
      const canBuy = cnt === 0 && buysLeft > 0 && dust >= cost;
      const activeGlow =
        (p.id === "freeze_turn" && st.freezeTurns > 0) ||
        (p.id === "double_volley" && st.doubleVolleyQueued);
      return `
        <button type="button" class="arc-prop-btn ${activeGlow ? "active" : ""}" data-brk-prop="${p.id}" title="${esc(zh ? p.desc_zh : p.desc_en)}">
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

    elPropBar.querySelectorAll("[data-brk-prop]").forEach((btn) => {
      btn.onclick = () => triggerProp(btn.dataset.brkProp);
    });
  };

  // 对指定砖块施加伤害（统一处理爆弹连锁、铜镜激光、寒玉冰封、Boss 击杀与得分）
  const damageBrick = (brick, dmg, opts = {}) => {
    if (!brick || brick.hp <= 0) return;
    const actual = Math.max(1, Math.floor(dmg));
    brick.hp -= actual;
    brick.flash = 0.14;
    st.combo += 1;
    if (st.combo > st.maxCombo) st.maxCombo = st.combo;

    const r = brickRect(brick);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;

    if (opts.isCrit) {
      addFloat(cx, cy - 8, `💥 ${actual}!`, "#fde047", 15);
    }

    // 铜镜激光砖：每次受击都会发射整行/整列穿透光束！
    if ((brick.kind === "laser_h" || brick.kind === "laser_v") && brick.laserCd <= 0 && !opts.fromLaser) {
      brick.laserCd = 0.14;
      playTactic();
      const beamDmg = Math.max(2, Math.ceil((1 + evoLv("power")) * 1.4));
      if (brick.kind === "laser_h") {
        st.beams.push({ x1: PAD_X, y1: cy, x2: W - PAD_X, y2: cy, color: "#38bdf8", life: 0.18, maxLife: 0.18, width: 7 });
        for (const other of [...st.bricks]) {
          if (other.id !== brick.id && other.hp > 0 && brick.row >= other.row && brick.row < other.row + other.h) {
            damageBrick(other, beamDmg, { fromLaser: true });
          }
        }
      } else {
        st.beams.push({ x1: cx, y1: TOP_Y, x2: cx, y2: DANGER_Y, color: "#c084fc", life: 0.18, maxLife: 0.18, width: 7 });
        for (const other of [...st.bricks]) {
          if (other.id !== brick.id && other.hp > 0 && brick.col >= other.col && brick.col < other.col + other.w) {
            damageBrick(other, beamDmg, { fromLaser: true });
          }
        }
      }
    }

    if (brick.hp <= 0) {
      // 砖块击碎！
      st.bricksBrokenTotal += 1;
      const basePts = brick.kind === "boss" ? 2500 : 120 + st.wave * 18;
      const comboBonus = Math.min(250, st.combo * 4);
      st.score += basePts + comboBonus;
      spawnParticles(cx, cy, brick.kind === "boss" ? "#f5c542" : brick.kind === "bomb" ? "#fb923c" : "#7dd3fc", brick.kind === "boss" ? 32 : 12, brick.kind === "boss" ? 260 : 170);

      // 霜冻之核进化：每击碎 14 块砖自动赠送 1 回合冰封
      if (evoLv("frost") > 0) {
        st.bricksBrokenSinceFrost += 1;
        const need = Math.max(8, 16 - evoLv("frost") * 2);
        if (st.bricksBrokenSinceFrost >= need) {
          st.bricksBrokenSinceFrost = 0;
          st.freezeTurns = Math.min(3, st.freezeTurns + 1);
          addFloat(cx, cy - 16, zh ? "❄️ 霜冻定身 +1T!" : "❄️ Auto-Freeze +1T!", "#93c5fd", 14);
        }
      }

      if (brick.kind === "bomb") {
        // 🏺 青花爆弹砖：3×3 范围大爆炸 + 连锁引爆！
        st.shake = Math.max(st.shake, 11);
        playKO();
        addFloat(cx, cy, "💥 BOOM!", "#fb923c", 18);
        const blastDmg = Math.max(10, Math.round(st.wave * 3.8 + 8));
        for (const other of [...st.bricks]) {
          if (other.id === brick.id || other.hp <= 0) continue;
          const colDist = Math.min(
            Math.abs(other.col - brick.col),
            Math.abs(other.col + other.w - 1 - brick.col)
          );
          const rowDist = Math.min(
            Math.abs(other.row - brick.row),
            Math.abs(other.row + other.h - 1 - brick.row)
          );
          if (colDist <= 1 && rowDist <= 1) {
            damageBrick(other, blastDmg, { fromExplosion: true });
          }
        }
      } else if (brick.kind === "frost") {
        st.freezeTurns = Math.min(3, st.freezeTurns + 1);
        playPegPowerup();
        addFloat(cx, cy, zh ? "❄️ 冰封定身 1 回合!" : "❄️ Board Frozen 1T!", "#93c5fd", 15);
      } else if (brick.kind === "boss") {
        st.bossKills += 1;
        st.pendingEvolutions += 1;
        st.shake = 16;
        playJackpot(true);
        addFloat(cx, cy, zh ? "👑 BOSS 击碎! +2,500" : "👑 BOSS SHATTERED! +2,500", "#fde047", 19);
      } else {
        playPegBounce(Math.min(10, st.combo % 12), "orange");
      }

      // 从场上移除已碎砖块
      st.bricks = st.bricks.filter((b) => b.hp > 0);
    } else if (!opts.fromLaser && !opts.fromExplosion) {
      playPegBounce(Math.min(10, st.combo % 10), "blue");
    }
  };

  // 使用或补货战术道具
  const triggerProp = async (propId) => {
    if (st.finished || st.phase === "gameover" || st.phase === "upgrade" || propBuying) return;
    if (st.phase === "shooting" && propId === "double_volley") {
      ctx.toast(zh ? "🔥 双倍弹幕需在瞄准阶段开启（下回合生效）！" : "Activate 2x Volley while aiming!");
      return;
    }

    const cnt = Math.max(0, Number(st.props[propId]) || 0);
    if (cnt <= 0) {
      // 尝试用修复金粉向服务端原子补货
      if (propBuysUsed >= propBuyCap) {
        ctx.toast(zh ? `本局道具补货已达上限（${propBuyCap}/${propBuyCap}）` : "Per-run prop refill limit reached");
        return;
      }
      const cost = Number(propPrices[propId]) || 25;
      if ((Number(ctx.profile?.dust) || 0) < cost) {
        ctx.toast(zh ? `修复金粉不足（需要 ${cost} 金粉）` : `Need ${cost} Curator Dust`);
        return;
      }
      propBuying = true;
      const res = await apiPost("/api/v1/arcade", {
        action: "buy_prop",
        game: "breaker",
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

    // 消耗 1 次并立即生效
    st.props[propId] = Math.max(0, (st.props[propId] || 0) - 1);

    if (propId === "clear_bottom") {
      if (!st.bricks.length) {
        st.props[propId] += 1;
        ctx.toast(zh ? "当前场上没有可震碎的砖块！" : "No bricks to blast!");
        return;
      }
      const lowestRow = Math.max(...st.bricks.map((b) => b.row + b.h - 1));
      const targets = st.bricks.filter((b) => b.row + b.h - 1 === lowestRow);
      st.shake = 14;
      playKO();
      const rowY = TOP_Y + lowestRow * CELL_H + CELL_H / 2;
      st.beams.push({ x1: PAD_X, y1: rowY, x2: W - PAD_X, y2: rowY, color: "#fb923c", life: 0.3, maxLife: 0.3, width: 28 });
      for (const b of targets) {
        const dmg = b.kind === "boss" ? Math.max(10, Math.ceil(b.maxHp * 0.35)) : b.hp + 999;
        damageBrick(b, dmg, { fromExplosion: true });
      }
      addFloat(W / 2, rowY - 12, zh ? "🧨 震碎底排！" : "🧨 BOTTOM ROW BLASTED!", "#fb923c", 18);
    } else if (propId === "freeze_turn") {
      st.freezeTurns = Math.min(3, st.freezeTurns + 1);
      playPegPowerup();
      addFloat(W / 2, TOP_Y + 140, zh ? "❄️ 寒玉定身！下回合不下落" : "❄️ FROST LOCK! +1 Turn", "#93c5fd", 18);
    } else if (propId === "double_volley") {
      if (st.doubleVolleyQueued) {
        st.props[propId] += 1;
        ctx.toast(zh ? "🔥 双倍弹幕已经就绪！" : "2x Volley already queued!");
        return;
      }
      st.doubleVolleyQueued = true;
      playFeverFanfare();
      addFloat(st.launchX, LAUNCH_Y - 30, zh ? `🔥 下发双倍弹幕 (×${st.ballCount * 2})!` : `🔥 2x VOLLEY READY!`, "#fde047", 17);
    }

    updateHud();
    renderPropBar();
    emitLiveScore();
    persistCheckpoint();
  };

  // 打开 3 选 1 球体肉鸽进化弹窗（含 350ms 防误触锁 + 1/2/3 快捷键）
  const openEvolutionPicker = () => {
    const pool = EVOLUTIONS.filter((e) => evoLv(e.id) < e.maxLv);
    if (!pool.length) {
      st.pendingEvolutions = 0;
      st.phase = "aim";
      persistCheckpoint();
      return;
    }
    st.phase = "upgrade";
    evoModalLockUntil = performance.now() + 350;
    playBigScore();

    // 随机抽取 3 张不同进化卡
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const picks = shuffled.slice(0, 3);

    elOverlay.style.display = "flex";
    elOverlay.innerHTML = `
      <div style="width:100%;max-width:420px;text-align:center">
        <div style="font-size:12px;font-weight:900;color:#7dd3fc;letter-spacing:1px;margin-bottom:4px">🧬 ${zh ? `第 ${st.wave} 波 · 球体肉鸽进化` : `WAVE ${st.wave} · BALL EVOLUTION`}</div>
        <h3 style="margin:0 0 12px;color:var(--gold);font-size:19px">${zh ? "选择 1 项球体强化（快捷键 1 / 2 / 3）" : "Choose 1 Evolution (Keys 1 / 2 / 3)"}</h3>
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">
          ${picks
            .map((e, idx) => {
              const nextLv = evoLv(e.id) + 1;
              return `
                <button type="button" class="surv-up-card" data-evo-idx="${idx}" style="border-color:${e.color}88">
                  <div style="font-size:10px;color:#94a3b8;margin-bottom:3px">[${idx + 1}]</div>
                  <div style="font-size:28px;line-height:1.1;margin-bottom:4px">${e.icon}</div>
                  <div style="font-size:13px;font-weight:900;color:#fff;margin-bottom:2px">${zh ? e.zh : e.en}</div>
                  <div style="font-size:11px;font-weight:800;color:${e.color};margin-bottom:5px">${e.id === "volley" ? "+3 弹球" : `Lv.${nextLv}`}</div>
                  <div style="font-size:10.5px;color:#cbd5e1;line-height:1.35">${zh ? e.desc_zh : e.desc_en}</div>
                </button>`;
            })
            .join("")}
        </div>
      </div>
    `;

    const applyChoice = (idx) => {
      if (performance.now() < evoModalLockUntil) return;
      const chosen = picks[idx];
      if (!chosen) return;
      st.evos[chosen.id] = evoLv(chosen.id) + 1;
      if (chosen.id === "volley") {
        st.ballCount += 3;
      }
      playPegPowerup();
      st.pendingEvolutions = Math.max(0, st.pendingEvolutions - 1);
      elOverlay.style.display = "none";
      updateHud();
      emitLiveScore();
      if (st.pendingEvolutions > 0) {
        openEvolutionPicker();
      } else {
        st.phase = "aim";
        persistCheckpoint();
      }
    };

    elOverlay.querySelectorAll("[data-evo-idx]").forEach((btn) => {
      btn.onclick = () => applyChoice(Number(btn.dataset.evoIdx));
    });
    elOverlay._pickHandler = applyChoice;
  };

  // 回合结算（全部弹球收回后：所有砖块下移 1 格 + 判定胜负 + 生成新波次 + 触发进化）
  const finishVolleyTurn = async () => {
    st.balls = [];
    st.spawnQueue = [];
    st.speedMult = 1;
    st.volleyElapsed = 0;
    st.furyActive = false;
    st.combo = 0;

    if (st.nextLaunchX !== null) {
      st.launchX = Math.max(PAD_X + 20, Math.min(W - PAD_X - 20, st.nextLaunchX));
      st.nextLaunchX = null;
    }

    // 冰封生效时本回合砖块不下落！
    if (st.freezeTurns > 0) {
      st.freezeTurns -= 1;
      addFloat(W / 2, TOP_Y + 90, zh ? "❄️ 寒玉定身生效 · 本波未下落！" : "❄️ Frozen! Bricks held!", "#93c5fd", 14);
    } else {
      for (const b of st.bricks) b.row += 1;
      for (const p of st.pickups) p.row += 1;
      // 落到警戒线的拾取球自动消失
      st.pickups = st.pickups.filter((p) => p.row < ROWS - 1);
    }

    // 检查是否有砖块触碰底线（row + h > 8）
    const breached = st.bricks.some((b) => b.row + b.h > 8);
    if (breached) {
      await handleGameOver();
      return;
    }

    // 成功守住！推进到下一波
    st.wave += 1;
    st.score += 100 + st.wave * 15;
    if (st.wave === 10) {
      playFeverFanfare();
      addFloat(W / 2, TOP_Y + 120, zh ? "🏆 突破第 10 波！周大师红木箱达标！" : "🏆 WAVE 10! WEEKLY MASTER!", "#fde047", 17);
    }
    spawnWaveRow(st.wave);

    // 每 3 波赠送一次球体三选一进化
    if (st.wave % 3 === 0) {
      st.pendingEvolutions += 1;
    }

    updateHud();
    renderPropBar();
    emitLiveScore();

    if (st.pendingEvolutions > 0) {
      openEvolutionPicker();
    } else {
      st.phase = "aim";
      persistCheckpoint();
    }
  };

  // 游戏结束并向服务端结算奖励（金粉 + 每日免费木箱 + 每周红木箱 + 排行榜）
  const handleGameOver = async () => {
    if (st.finished || st.settling) return;
    st.settling = true;
    st.finished = true;
    st.phase = "gameover";
    clearArcadeCheckpoint(uid, "breaker");

    const won = st.wave >= 10;
    playVictory(won);
    updateHud();
    emitLiveScore();

    elOverlay.style.display = "flex";
    elOverlay.innerHTML = `<div style="color:var(--gold);font-weight:800">${zh ? "⏳ 正在结算奇珍破壁战绩与金粉奖励…" : "⏳ Settling score & rewards…"}</div>`;

    const res = await apiPost("/api/v1/arcade", {
      action: "finish",
      game: "breaker",
      run_token: runToken,
      score: st.score,
      metric: st.wave,
      won,
      telemetry: {
        duration_ms: Math.max(1000, Date.now() - st.startedAt),
        bricks_broken: st.bricksBrokenTotal,
        boss_kills: st.bossKills,
        balls: st.ballCount,
      },
    });

    if (res.ok) {
      if (res.data.profile) ctx.setProfile(res.data.profile);
      if (res.data.stats) stats = res.data.stats;
      if (res.data.xp_award) window.dispatchEvent(new CustomEvent("cc-arcade-xp", { detail: res.data.xp_award }));
    }
    const rew = res.data?.rewards || {};
    const heroArt = artifacts.find((a) => a.tier === "UR" || a.iconic) || artifacts[0] || null;
    const rewardPills = [];
    if (rew.xp > 0) rewardPills.push(`<span class="badge" style="background:rgba(56,189,248,.22);color:#7dd3fc">⭐ +${rew.xp} XP</span>`);
    if (rew.dust > 0) rewardPills.push(`<span class="badge" style="background:rgba(245,197,66,.2);color:var(--gold)">✨ +${rew.dust} ${zh ? "金粉" : "Dust"}</span>`);
    if (rew.free_crates > 0) rewardPills.push(`<span class="badge" style="background:rgba(74,222,128,.2);color:#86efac">📦 +${rew.free_crates} ${zh ? "每日免费木箱" : "Bonus Crate"}</span>`);
    if (rew.mahogany_crates > 0) rewardPills.push(`<span class="badge" style="background:rgba(192,132,252,.22);color:#e9d5ff">👑 +${rew.mahogany_crates} ${zh ? "周大师红木箱" : "Mahogany Crate"}</span>`);

    elOverlay.innerHTML = `
      <div style="background:linear-gradient(160deg,#151f36,#0c1222);border:1px solid rgba(245,197,66,.48);border-radius:16px;padding:18px 20px;max-width:340px;width:100%;text-align:center;box-shadow:0 18px 42px rgba(0,0,0,.65)">
        <div style="font-size:38px;line-height:1;margin-bottom:6px">${won ? "👑" : "🧱"}</div>
        <div style="font-size:17px;font-weight:900;color:${won ? "#fde047" : "#7dd3fc"}">
          ${won ? (zh ? "破壁大师 · 荣耀结算！" : "Breaker Master Clear!") : (zh ? `止步第 ${st.wave} 波 · 战绩结算` : `Reached Wave ${st.wave}`)}
        </div>
        <div style="font-size:34px;font-weight:950;color:#fff;margin:8px 0 4px">${st.score.toLocaleString()} <span style="font-size:13px;color:var(--gold)">PTS</span></div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:10px">
          ${zh
            ? `抵达第 ${st.wave} 波 · 击碎 ${st.bricksBrokenTotal} 块砖 · 最高 ${st.maxCombo} 连击`
            : `Wave ${st.wave} · ${st.bricksBrokenTotal} Bricks · ${st.maxCombo}x Max Combo`}
        </div>
        ${rewardPills.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-bottom:12px">${rewardPills.join("")}</div>` : ""}
        <div style="display:flex;gap:8px;justify-content:center">
          <button type="button" class="btn blue sm" id="btnBrkOverFlex" style="flex:1">📸 ${zh ? "晒战报 / 踢馆" : "Flex / Beat"}</button>
          <button type="button" class="btn sm" id="btnBrkOverAgain" style="flex:1">🧱 ${zh ? "再来一局！" : "Play Again"}</button>
        </div>
      </div>
    `;

    elOverlay.querySelector("#btnBrkOverFlex").onclick = () => {
      openArcadePosterModal(ctx, {
        gameId: "breaker",
        primaryValue: st.score,
        subLine: zh ? `抵达第 ${st.wave} 波 · 击碎 ${st.bricksBrokenTotal} 块奇珍砖` : `Wave ${st.wave} · ${st.bricksBrokenTotal} Bricks Shattered`,
        highlightTag: won ? (zh ? "👑 第 10 波破壁大师！" : "👑 WAVE 10 BREAKER MASTER!") : "",
        artifact: heroArt,
      });
    };
    elOverlay.querySelector("#btnBrkOverAgain").onclick = () => restartRun();
  };

  // 重新开启全新一局（向服务端申请新 run_token）
  const restartRun = async () => {
    clearArcadeCheckpoint(uid, "breaker");
    const r = await apiPost("/api/v1/arcade", { action: "start", game: "breaker" });
    if (!r.ok) {
      ctx.toast(r.data.error || "Restart failed");
      return;
    }
    runToken = r.data.run_token;
    if (Array.isArray(r.data.artifacts) && r.data.artifacts.length) {
      artifacts = r.data.artifacts;
      preloadArtifacts(artifacts);
    }
    propPrices = r.data.prop_prices || propPrices;
    propBuyCap = Number(r.data.prop_buy_cap) || 3;
    propBuysUsed = 0;
    if (r.data.stats) stats = r.data.stats;
    elOverlay.style.display = "none";
    initFreshBoard();
    updateHud();
    renderPropBar();
    emitLiveScore();
  };

  // 发射整串弹球！
  const fireVolley = () => {
    if (st.phase !== "aim") return;
    st.phase = "shooting";
    st.nextLaunchX = null;
    st.volleyElapsed = 0;
    st.speedMult = 1;
    st.combo = 0;
    const totalToFire = st.doubleVolleyQueued ? st.ballCount * 2 : st.ballCount;
    st.doubleVolleyQueued = false;

    const pLv = evoLv("pierce");
    const pierceEvery = pLv > 0 ? Math.max(2, 6 - pLv) : 0;

    st.spawnQueue = [];
    for (let i = 0; i < totalToFire; i++) {
      const isPierce = pierceEvery > 0 && (i + 1) % pierceEvery === 0;
      st.spawnQueue.push({ angle: st.aimAngle, pierce: isPierce });
    }
    st.fireTimer = 0;
    playPegLaunch();
    updateHud();
    renderPropBar();
  };

  // 一键收回所有在飞弹球
  const recallBalls = () => {
    if (st.phase !== "shooting") return;
    st.spawnQueue = [];
    if (st.nextLaunchX === null && st.balls.length > 0) {
      st.nextLaunchX = st.balls[0].x;
    }
    finishVolleyTurn();
  };

  // 计算 2 次折射金色虚线预览路径（精准模拟墙面反弹 + 首块砖块落点）
  const computeAimPreview = (startX, startY, angle) => {
    const pts = [{ x: startX, y: startY }];
    let x = startX;
    let y = startY;
    let dx = Math.cos(angle);
    let dy = Math.sin(angle);
    let bounces = 0;
    const step = 4;
    const maxSteps = 210;

    for (let i = 0; i < maxSteps; i++) {
      x += dx * step;
      y += dy * step;

      // 左右墙面反射
      if (x <= PAD_X + BALL_R) {
        x = PAD_X + BALL_R;
        pts.push({ x, y });
        dx = Math.abs(dx);
        bounces += 1;
        if (bounces >= 2) break;
        continue;
      }
      if (x >= W - PAD_X - BALL_R) {
        x = W - PAD_X - BALL_R;
        pts.push({ x, y });
        dx = -Math.abs(dx);
        bounces += 1;
        if (bounces >= 2) break;
        continue;
      }
      // 顶墙反射
      if (y <= TOP_Y + BALL_R) {
        y = TOP_Y + BALL_R;
        pts.push({ x, y });
        dy = Math.abs(dy);
        bounces += 1;
        if (bounces >= 2) break;
        continue;
      }
      if (y > LAUNCH_Y) {
        pts.push({ x, y });
        break;
      }

      // 检测砖块碰撞
      let hitBrick = null;
      for (const b of st.bricks) {
        const r = brickRect(b);
        const cx = Math.max(r.x, Math.min(x, r.x + r.w));
        const cy = Math.max(r.y, Math.min(y, r.y + r.h));
        const dist2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (dist2 <= BALL_R * BALL_R) {
          hitBrick = { b, r, cx, cy };
          break;
        }
      }
      if (hitBrick) {
        pts.push({ x, y });
        // 计算反弹法线，画出二段短预览！
        const nx = x - hitBrick.cx;
        const ny = y - hitBrick.cy;
        if (Math.abs(nx) > Math.abs(ny)) dx = -dx;
        else dy = -dy;
        bounces += 1;
        // 碰到砖块后再画一小段反弹方向提示
        pts.push({ x: x + dx * 48, y: y + dy * 48 });
        break;
      }
    }
    if (pts.length === 1) {
      pts.push({ x, y });
    }
    return pts;
  };

  // 更新单步物理（子步进防穿模）
  const stepPhysics = (dt) => {
    if (st.shake > 0) st.shake = Math.max(0, st.shake - dt * 34);

    // 更新砖块受击闪光与激光冷却
    for (const b of st.bricks) {
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt);
      if (b.laserCd > 0) b.laserCd = Math.max(0, b.laserCd - dt);
    }
    for (const p of st.pickups) p.pulse += dt * 4.2;

    // 粒子、漂浮字与光束衰减
    for (let i = st.particles.length - 1; i >= 0; i--) {
      const pt = st.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 260 * dt;
      pt.life -= dt;
      if (pt.life <= 0) st.particles.splice(i, 1);
    }
    for (let i = st.floats.length - 1; i >= 0; i--) {
      const f = st.floats[i];
      f.y -= 34 * dt;
      f.life -= dt;
      if (f.life <= 0) st.floats.splice(i, 1);
    }
    for (let i = st.beams.length - 1; i >= 0; i--) {
      st.beams[i].life -= dt;
      if (st.beams[i].life <= 0) st.beams.splice(i, 1);
    }

    if (st.phase !== "shooting") return;

    const scaledDt = dt * st.speedMult;
    st.volleyElapsed += dt;

    // 若单发弹幕持续超 8 秒仍未结束，自动提示或小幅加速防拖沓
    const effectiveDt = st.volleyElapsed > 12 ? scaledDt * 1.4 : scaledDt;

    // 从弹仓依次连发
    if (st.spawnQueue.length > 0) {
      st.fireTimer -= effectiveDt;
      while (st.fireTimer <= 0 && st.spawnQueue.length > 0) {
        const next = st.spawnQueue.shift();
        st.balls.push({
          x: st.launchX,
          y: LAUNCH_Y,
          vx: Math.cos(next.angle) * BALL_SPEED,
          vy: Math.sin(next.angle) * BALL_SPEED,
          pierce: next.pierce,
          mini: false,
          pierceHits: new Set(),
          trail: [],
        });
        st.fireTimer += FIRE_INTERVAL;
      }
    }

    // 子步进移动每颗球（单子步最大位移 4.5px，彻底杜绝穿砖）
    const subSteps = Math.max(1, Math.ceil((BALL_SPEED * effectiveDt) / 4.5));
    const subDt = effectiveDt / subSteps;

    const fireLv = evoLv("fire");
    const lightLv = evoLv("lightning");
    const splitLv = evoLv("split");
    const powLv = evoLv("power");

    for (let s = 0; s < subSteps; s++) {
      for (let bi = st.balls.length - 1; bi >= 0; bi--) {
        const ball = st.balls[bi];
        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        // 记录短尾迹（仅最后子步采样，减少数组开销）
        if (s === subSteps - 1) {
          ball.trail.push({ x: ball.x, y: ball.y });
          if (ball.trail.length > 5) ball.trail.shift();
        }

        // 左右墙反弹
        if (ball.x - BALL_R < PAD_X) {
          ball.x = PAD_X + BALL_R;
          ball.vx = Math.abs(ball.vx);
          if (Math.abs(ball.vy) < 42) ball.vy = ball.vy >= 0 ? 55 : -55;
        } else if (ball.x + BALL_R > W - PAD_X) {
          ball.x = W - PAD_X - BALL_R;
          ball.vx = -Math.abs(ball.vx);
          if (Math.abs(ball.vy) < 42) ball.vy = ball.vy >= 0 ? 55 : -55;
        }

        // 顶部天花板反弹
        if (ball.y - BALL_R < TOP_Y) {
          ball.y = TOP_Y + BALL_R;
          ball.vy = Math.abs(ball.vy);
        }

        // 触底回收（首个落地主球确定下一回合发射位置！）
        if (ball.y >= LAUNCH_Y + 4 && ball.vy > 0) {
          if (!ball.mini && st.nextLaunchX === null) {
            st.nextLaunchX = Math.max(PAD_X + 20, Math.min(W - PAD_X - 20, ball.x));
          }
          st.balls.splice(bi, 1);
          continue;
        }

        // 拾取场上道具球（+1 弹球 / ⚡×2 狂暴）
        for (let pi = st.pickups.length - 1; pi >= 0; pi--) {
          const p = st.pickups[pi];
          const px = PAD_X + (p.col + 0.5) * CELL_W;
          const py = TOP_Y + (p.row + 0.5) * CELL_H;
          const dx = ball.x - px;
          const dy = ball.y - py;
          if (dx * dx + dy * dy <= (BALL_R + 13) * (BALL_R + 13)) {
            st.pickups.splice(pi, 1);
            if (p.kind === "ball") {
              st.ballCount += 1;
              playFreeBall();
              addFloat(px, py - 8, "+1 🎱", "#4ade80", 15);
              spawnParticles(px, py, "#4ade80", 8, 120);
            } else {
              st.furyActive = true;
              playPegPowerup();
              addFloat(px, py - 8, zh ? "⚡ 狂暴 2×!" : "⚡ 2x FURY!", "#fde047", 15);
              spawnParticles(px, py, "#fde047", 12, 160);
            }
          }
        }

        // 碰撞文物砖块
        for (let k = 0; k < st.bricks.length; k++) {
          const b = st.bricks[k];
          if (b.hp <= 0) continue;
          const r = brickRect(b);
          const cx = Math.max(r.x, Math.min(ball.x, r.x + r.w));
          const cy = Math.max(r.y, Math.min(ball.y, r.y + r.h));
          const dx = ball.x - cx;
          const dy = ball.y - cy;
          const dist2 = dx * dx + dy * dy;

          if (dist2 <= BALL_R * BALL_R) {
            // 幽灵穿透棱镜球：对同一块砖单次穿过只结算 1 次伤害且不改变方向！
            if (ball.pierce) {
              if (ball.pierceHits.has(b.id)) continue;
              ball.pierceHits.add(b.id);
            } else {
              // 精准分离重叠并按碰撞法线反射
              const overlapX = Math.min(ball.x + BALL_R - r.x, r.x + r.w - (ball.x - BALL_R));
              const overlapY = Math.min(ball.y + BALL_R - r.y, r.y + r.h - (ball.y - BALL_R));
              if (overlapX < overlapY) {
                ball.vx = ball.x < r.x + r.w / 2 ? -Math.abs(ball.vx) : Math.abs(ball.vx);
                ball.x += ball.vx > 0 ? overlapX + 0.5 : -(overlapX + 0.5);
              } else {
                ball.vy = ball.y < r.y + r.h / 2 ? -Math.abs(ball.vy) : Math.abs(ball.vy);
                ball.y += ball.vy > 0 ? overlapY + 0.5 : -(overlapY + 0.5);
              }
              if (Math.abs(ball.vy) < 42) ball.vy = ball.vy >= 0 ? 55 : -55;
            }

            // 计算本次弹球伤害（基础 + 暴击重锤 + 狂暴双倍）
            const base = ball.mini ? Math.max(1, Math.ceil((1 + powLv) * 0.7)) : 1 + powLv;
            const critChance = powLv > 0 ? powLv * 0.1 : 0.04;
            const isCrit = Math.random() < critChance;
            const dmg = base * (isCrit ? 2 : 1) * (st.furyActive ? 2 : 1);
            damageBrick(b, dmg, { isCrit });

            // 🔥 烈焰爆球溅射
            if (fireLv > 0) {
              const splashDmg = Math.max(1, fireLv);
              const bx = r.x + r.w / 2;
              const by = r.y + r.h / 2;
              spawnParticles(ball.x, ball.y, "#fb923c", 4, 110);
              for (const other of [...st.bricks]) {
                if (other.id === b.id || other.hp <= 0) continue;
                const or = brickRect(other);
                const ox = or.x + or.w / 2;
                const oy = or.y + or.h / 2;
                if (Math.hypot(ox - bx, oy - by) <= CELL_W * 1.45) {
                  damageBrick(other, splashDmg, { fromExplosion: true });
                }
              }
            }

            // ⚡ 连锁雷球：累积命中劈击 2 块随机砖
            if (lightLv > 0 && st.bricks.length > 0) {
              st.hitsSinceLightning += 1;
              const trig = Math.max(2, 6 - lightLv);
              if (st.hitsSinceLightning >= trig) {
                st.hitsSinceLightning = 0;
                const targets = [...st.bricks].filter((x) => x.hp > 0).sort(() => Math.random() - 0.5).slice(0, 2);
                const lDmg = 2 + lightLv * 2;
                for (const t of targets) {
                  const tr = brickRect(t);
                  st.beams.push({
                    x1: ball.x,
                    y1: ball.y,
                    x2: tr.x + tr.w / 2,
                    y2: tr.y + tr.h / 2,
                    color: "#38bdf8",
                    life: 0.14,
                    maxLife: 0.14,
                    width: 3,
                  });
                  damageBrick(t, lDmg, { fromLaser: true });
                }
              }
            }

            // 🌀 子母分裂：概率分裂出临时子球
            if (splitLv > 0 && !ball.mini && st.balls.length < MAX_ACTIVE_BALLS) {
              if (Math.random() < 0.07 + splitLv * 0.045) {
                const ang = Math.atan2(ball.vy, ball.vx) + (Math.random() < 0.5 ? 0.35 : -0.35);
                st.balls.push({
                  x: ball.x,
                  y: ball.y,
                  vx: Math.cos(ang) * BALL_SPEED * 0.94,
                  vy: Math.sin(ang) * BALL_SPEED * 0.94,
                  pierce: false,
                  mini: true,
                  pierceHits: new Set(),
                  trail: [],
                });
              }
            }

            if (!ball.pierce) break;
          }
        }
      }
    }

    // 本回合所有弹球均回收完毕 -> 进入下一波
    if (st.spawnQueue.length === 0 && st.balls.length === 0) {
      finishVolleyTurn();
    } else {
      updateHud();
    }
  };

  // 绘制 60fps 午夜鎏金博物馆破壁舞台
  const render = () => {
    c.save();
    if (st.shake > 0.2) {
      c.translate((Math.random() - 0.5) * st.shake, (Math.random() - 0.5) * st.shake);
    }

    // 1. 展厅背景渐变 + 微弱网格线
    const bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#10182b");
    bg.addColorStop(0.55, "#090f1d");
    bg.addColorStop(1, "#060912");
    c.fillStyle = bg;
    c.fillRect(0, 0, W, H);

    // 顶部展厅壁纸边框
    c.strokeStyle = st.freezeTurns > 0 ? "rgba(96, 165, 250, 0.55)" : "rgba(245, 197, 66, 0.32)";
    c.lineWidth = 2;
    c.strokeRect(PAD_X, TOP_Y, W - PAD_X * 2, LAUNCH_Y + 12 - TOP_Y);

    // 极淡的列辅助线，方便玩家瞄准缝隙！
    c.strokeStyle = "rgba(148, 163, 184, 0.05)";
    c.lineWidth = 1;
    for (let col = 1; col < COLS; col++) {
      const gx = PAD_X + col * CELL_W;
      c.beginPath();
      c.moveTo(gx, TOP_Y);
      c.lineTo(gx, DANGER_Y);
      c.stroke();
    }

    // 顶部信息眉栏
    c.fillStyle = "#94a3b8";
    c.font = "700 11px system-ui, sans-serif";
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillText(
      st.phase === "aim"
        ? (zh ? "🎯 按住拖动瞄准缝隙 · 松手发射弹幕" : "🎯 Drag to aim · Release to volley")
        : (zh ? `⚡ 弹幕连弹中 · 连击 ${st.combo}×` : `⚡ Volley in flight · ${st.combo}x Combo`),
      PAD_X + 2,
      20
    );
    c.textAlign = "right";
    c.fillStyle = st.freezeTurns > 0 ? "#93c5fd" : "#fde047";
    c.fillText(
      st.freezeTurns > 0
        ? (zh ? `❄️ 冰封保护 ×${st.freezeTurns}` : `❄️ FROZEN ×${st.freezeTurns}`)
        : (zh ? `第 ${st.wave} 波` : `WAVE ${st.wave}`),
      W - PAD_X - 2,
      20
    );

    // 2. 警戒线（第 8 行底沿）
    const nearDanger = st.bricks.some((b) => b.row + b.h >= 7);
    c.save();
    c.setLineDash([7, 6]);
    c.strokeStyle = nearDanger ? "rgba(244, 63, 94, 0.85)" : "rgba(244, 63, 94, 0.32)";
    c.lineWidth = nearDanger ? 2.2 : 1.3;
    c.beginPath();
    c.moveTo(PAD_X, DANGER_Y);
    c.lineTo(W - PAD_X, DANGER_Y);
    c.stroke();
    c.restore();

    // 3. 绘制场上拾取球（+1 弹球 / ⚡×2 狂暴）
    for (const p of st.pickups) {
      const px = PAD_X + (p.col + 0.5) * CELL_W;
      const py = TOP_Y + (p.row + 0.5) * CELL_H;
      const rPulse = 12 + Math.sin(p.pulse) * 2.2;
      c.save();
      c.strokeStyle = p.kind === "ball" ? "#4ade80" : "#fde047";
      c.lineWidth = 2;
      c.beginPath();
      c.arc(px, py, rPulse, 0, Math.PI * 2);
      c.stroke();

      c.fillStyle = p.kind === "ball" ? "rgba(34, 197, 94, 0.22)" : "rgba(245, 197, 66, 0.24)";
      c.beginPath();
      c.arc(px, py, 10, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = "#ffffff";
      c.font = "900 11px system-ui, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(p.kind === "ball" ? "+1" : "⚡", px, py + 0.5);
      c.restore();
    }

    // 4. 绘制真实大都会文物砖块
    for (const b of st.bricks) {
      const r = brickRect(b);
      const art = artifacts[b.artIdx % Math.max(1, artifacts.length)];
      const img = art ? imgCache.get(art.iid) : null;

      c.save();
      c.beginPath();
      c.roundRect(r.x, r.y, r.w, r.h, b.kind === "boss" ? 12 : 8);
      c.clip();

      // 底色
      if (b.kind === "boss") {
        const g = c.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
        g.addColorStop(0, "#4c1d95");
        g.addColorStop(1, "#7f1d1d");
        c.fillStyle = g;
      } else if (b.kind === "bomb") {
        c.fillStyle = "#451a03";
      } else if (b.kind === "frost") {
        c.fillStyle = "#0c2d48";
      } else if (b.kind.startsWith("laser")) {
        c.fillStyle = "#1e1b4b";
      } else {
        c.fillStyle = "#141f38";
      }
      c.fillRect(r.x, r.y, r.w, r.h);

      // 绘制真实大都会高清文物图（裁剪填充 + 深色半透明蒙版让血量数字超清晰！）
      if (img && img.complete && img.naturalWidth > 0) {
        const sc = Math.max(r.w / img.naturalWidth, r.h / img.naturalHeight);
        const dw = img.naturalWidth * sc;
        const dh = img.naturalHeight * sc;
        c.globalAlpha = b.kind === "boss" ? 0.72 : 0.56;
        c.drawImage(img, r.x + (r.w - dw) / 2, r.y + (r.h - dh) / 2, dw, dh);
        c.globalAlpha = 1;
      }

      // 暗角蒙版
      const ov = c.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
      ov.addColorStop(0, "rgba(7,11,22,0.22)");
      ov.addColorStop(1, "rgba(7,11,22,0.72)");
      c.fillStyle = ov;
      c.fillRect(r.x, r.y, r.w, r.h);

      // 受击白闪
      if (b.flash > 0) {
        c.fillStyle = `rgba(255,255,255,${Math.min(0.65, b.flash * 4.2)})`;
        c.fillRect(r.x, r.y, r.w, r.h);
      }

      c.restore();

      // 边框高亮
      let borderCol = hpColor(b.hp, b.maxHp);
      if (b.kind === "boss") borderCol = "#f5c542";
      else if (b.kind === "bomb") borderCol = "#fb923c";
      else if (b.kind === "frost") borderCol = "#60a5fa";
      else if (b.kind === "laser_h") borderCol = "#38bdf8";
      else if (b.kind === "laser_v") borderCol = "#c084fc";

      c.strokeStyle = borderCol;
      c.lineWidth = b.kind === "boss" ? 2.6 : 1.6;
      c.beginPath();
      c.roundRect(r.x, r.y, r.w, r.h, b.kind === "boss" ? 12 : 8);
      c.stroke();

      // 特殊砖角标
      const iconMap = { boss: "👑", bomb: "🏺", frost: "❄️", laser_h: "↔️", laser_v: "↕️" };
      if (iconMap[b.kind]) {
        c.font = b.kind === "boss" ? "16px system-ui, sans-serif" : "12px system-ui, sans-serif";
        c.textAlign = "left";
        c.textBaseline = "top";
        c.fillText(iconMap[b.kind], r.x + 4, r.y + 3);
      }

      // 醒目血量数字（带黑色描边，任何背景都一清二楚）
      c.font = b.kind === "boss" ? "950 24px system-ui, sans-serif" : "900 16px system-ui, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      const textY = b.kind === "boss" ? r.y + r.h * 0.56 : r.y + r.h * 0.54;
      c.lineWidth = 3.5;
      c.strokeStyle = "rgba(4,7,15,0.9)";
      c.strokeText(String(b.hp), r.x + r.w / 2, textY);
      c.fillStyle = "#ffffff";
      c.fillText(String(b.hp), r.x + r.w / 2, textY);

      // 底部迷你血条
      const pct = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));
      c.fillStyle = "rgba(0,0,0,0.55)";
      c.fillRect(r.x + 5, r.y + r.h - 6, r.w - 10, 3);
      c.fillStyle = borderCol;
      c.fillRect(r.x + 5, r.y + r.h - 6, (r.w - 10) * pct, 3);
    }

    // 5. 绘制激光 / 闪电光束
    for (const bm of st.beams) {
      const alpha = Math.max(0, bm.life / bm.maxLife);
      c.save();
      c.globalAlpha = alpha;
      c.strokeStyle = bm.color;
      c.shadowColor = bm.color;
      c.shadowBlur = 14;
      c.lineWidth = bm.width * alpha + 1.5;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(bm.x1, bm.y1);
      c.lineTo(bm.x2, bm.y2);
      c.stroke();
      c.restore();
    }

    // 6. 瞄准阶段：2 次折射金色激光瞄准虚线
    if (st.phase === "aim") {
      const pts = computeAimPreview(st.launchX, LAUNCH_Y, st.aimAngle);
      c.save();
      c.setLineDash([6, 6]);
      c.strokeStyle = st.doubleVolleyQueued ? "rgba(251, 146, 60, 0.92)" : "rgba(245, 197, 66, 0.85)";
      c.lineWidth = st.isPointerAiming ? 2.6 : 1.8;
      c.beginPath();
      c.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
      c.stroke();

      // 落点预判光圈
      if (pts.length >= 2) {
        const tip = pts[pts.length - 1];
        c.setLineDash([]);
        c.strokeStyle = "#fde047";
        c.lineWidth = 2;
        c.beginPath();
        c.arc(tip.x, tip.y, 7, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
    }

    // 7. 发射底座（或下回合落点预览）
    const drawCanon = (x, label, faded = false) => {
      c.save();
      c.globalAlpha = faded ? 0.55 : 1;
      const g = c.createRadialGradient(x, LAUNCH_Y, 2, x, LAUNCH_Y, 15);
      g.addColorStop(0, "#fffbeb");
      g.addColorStop(0.55, st.doubleVolleyQueued ? "#fb923c" : "#f5c542");
      g.addColorStop(1, "rgba(245,197,66,0)");
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, LAUNCH_Y, 15, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = "#fff";
      c.beginPath();
      c.arc(x, LAUNCH_Y, 6.5, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = "#fde047";
      c.font = "900 12px system-ui, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "top";
      c.fillText(label, x, LAUNCH_Y + 14);
      c.restore();
    };

    if (st.phase === "aim") {
      const cntLabel = st.doubleVolleyQueued ? `×${st.ballCount * 2} 🔥` : `×${st.ballCount}`;
      drawCanon(st.launchX, cntLabel, false);
    } else if (st.nextLaunchX !== null) {
      drawCanon(st.nextLaunchX, zh ? "下发点" : "NEXT", true);
    } else {
      drawCanon(st.launchX, st.spawnQueue.length ? `×${st.spawnQueue.length}` : "", true);
    }

    // 8. 绘制飞行中的弹球（带渐变尾迹 + 棱镜/子球区分）
    for (const ball of st.balls) {
      const col = ball.pierce ? "#c084fc" : ball.mini ? "#2dd4bf" : st.furyActive ? "#fde047" : "#f8fafc";
      // 尾迹
      for (let i = 0; i < ball.trail.length; i++) {
        const t = ball.trail[i];
        const a = ((i + 1) / (ball.trail.length + 1)) * 0.35;
        c.fillStyle = col;
        c.globalAlpha = a;
        c.beginPath();
        c.arc(t.x, t.y, (ball.mini ? BALL_R * 0.65 : BALL_R) * ((i + 1) / ball.trail.length), 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
      c.fillStyle = col;
      c.beginPath();
      c.arc(ball.x, ball.y, ball.mini ? BALL_R * 0.72 : BALL_R, 0, Math.PI * 2);
      c.fill();
      if (ball.pierce) {
        c.strokeStyle = "#ffffff";
        c.lineWidth = 1.5;
        c.stroke();
      }
    }

    // 9. 碎裂粒子与飘字
    for (const pt of st.particles) {
      c.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      c.fillStyle = pt.color;
      c.beginPath();
      c.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;

    for (const f of st.floats) {
      c.globalAlpha = Math.max(0, f.life / f.maxLife);
      c.font = `900 ${f.size}px system-ui, sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineWidth = 3;
      c.strokeStyle = "rgba(4,7,15,0.85)";
      c.strokeText(f.text, f.x, f.y);
      c.fillStyle = f.color;
      c.fillText(f.text, f.x, f.y);
    }
    c.globalAlpha = 1;

    c.restore();
  };

  // 将指针坐标转换为逻辑画布坐标并更新瞄准角（向上指向=直接瞄准，向下拉=弹弓反向拉弓！）
  const updateAimFromEvent = (ev) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((ev.clientX - rect.left) / rect.width) * W;
    const y = ((ev.clientY - rect.top) / rect.height) * H;
    let dx = x - st.launchX;
    let dy = y - LAUNCH_Y;
    if (dy > 10) {
      // 向下拖拽时自动切换为「拉弓反向瞄准」，兼顾两派玩家手感！
      dx = -dx;
      dy = -dy;
    }
    if (Math.hypot(dx, dy) < 8) return;
    st.aimAngle = clampAngle(Math.atan2(dy, dx));
  };

  canvas.addEventListener("pointerdown", (ev) => {
    if (st.phase !== "aim") return;
    canvas.setPointerCapture?.(ev.pointerId);
    st.isPointerAiming = true;
    updateAimFromEvent(ev);
  });
  canvas.addEventListener("pointermove", (ev) => {
    if (st.phase !== "aim") return;
    if (st.isPointerAiming || ev.pointerType === "mouse") {
      updateAimFromEvent(ev);
    }
  });
  const handlePointerRelease = (ev) => {
    if (!st.isPointerAiming) return;
    st.isPointerAiming = false;
    if (st.phase === "aim") {
      updateAimFromEvent(ev);
      fireVolley();
    }
  };
  canvas.addEventListener("pointerup", handlePointerRelease);
  canvas.addEventListener("pointercancel", () => {
    st.isPointerAiming = false;
  });

  // 加速 / 收回 / 重开按钮
  btnSpeed.onclick = () => {
    st.speedMult = st.speedMult === 1 ? 2 : st.speedMult === 2 ? 3 : 1;
    updateHud();
  };
  btnRecall.onclick = () => recallBalls();
  mount.querySelector("#btnBrkRestart").onclick = () => restartRun();

  // 键盘快捷键（Q/E/R 道具、1/2/3 进化、Space 收回/发射、F 倍速）
  const onKeyDown = (ev) => {
    if (!document.body.contains(canvas) || disposed) return;
    if (ev.target && ["INPUT", "TEXTAREA", "SELECT"].includes(ev.target.tagName)) return;
    const k = ev.key.toLowerCase();
    if (st.phase === "upgrade" && ["1", "2", "3"].includes(k)) {
      ev.preventDefault();
      elOverlay._pickHandler?.(Number(k) - 1);
      return;
    }
    if (k === "q") {
      ev.preventDefault();
      triggerProp("clear_bottom");
    } else if (k === "e") {
      ev.preventDefault();
      triggerProp("freeze_turn");
    } else if (k === "r") {
      ev.preventDefault();
      triggerProp("double_volley");
    } else if (k === "f" && st.phase === "shooting") {
      ev.preventDefault();
      st.speedMult = st.speedMult === 1 ? 2 : st.speedMult === 2 ? 3 : 1;
      updateHud();
    } else if (k === " ") {
      ev.preventDefault();
      if (st.phase === "aim") fireVolley();
      else if (st.phase === "shooting") recallBalls();
    }
  };

  const onFlush = () => {
    persistCheckpoint();
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("cc-arcade-flush", onFlush);
  window.addEventListener("beforeunload", onFlush);

  // 主 60fps 循环（自动检测 DOM 卸载后安全释放）
  const loop = (ts) => {
    if (disposed || !document.body.contains(canvas)) {
      disposed = true;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("cc-arcade-flush", onFlush);
      window.removeEventListener("beforeunload", onFlush);
      cancelAnimationFrame(rafId);
      return;
    }
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    stepPhysics(dt);
    render();
    rafId = requestAnimationFrame(loop);
  };

  updateHud();
  renderPropBar();
  emitLiveScore();
  if (restoredFromCp) {
    ctx.toast(zh ? `⏸ 已无缝恢复《奇珍破壁》第 ${st.wave} 波进度！` : `⏸ Resumed Curio Breaker Wave ${st.wave}!`);
  }
  rafId = requestAnimationFrame(loop);
}
